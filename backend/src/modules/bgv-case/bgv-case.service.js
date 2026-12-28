'use strict';

const { prisma } = require('../../common/prisma');
const repo = require('./bgv-case.repository');
const { NotFoundError, BadRequestError, ConflictError } = require('../../utils/errors');
const { buildReport } = require('./bgv-report.generator');
const { IDENTITY_FIELDS, normalizeConfig } = require('../client/candidate-intake-config');
const {
  SLA_PAUSED_STATUSES,
  addBusinessDays,
  addBusinessMilliseconds,
  businessMillisecondsBetween,
} = require('./sla');

const DEFAULT_CHECK_TYPES = ['PAN', 'UAN', 'COURT'];
const POLICE_FORM_TYPES = new Set(['POLICE', 'POLICE_VERIFICATION', 'POLICE_RECORD']);
const canonicalFormCheckType = (type) => (type === 'REFERENCE_CHECK' ? 'REFERENCE' : type);
const getPoliceFormTypes = (candidateFormConfig, selectedChecks = []) => {
  const selectedTypes = selectedChecks
    .map((check) => check.type)
    .filter((type) => POLICE_FORM_TYPES.has(type));
  if (!selectedTypes.length) return [];

  const configuredTypes = [...POLICE_FORM_TYPES].filter(
    (type) =>
      candidateFormConfig.dynamicForms[type]?.enabled !== false &&
      candidateFormConfig.dynamicForms[type]?.templateId,
  );
  const exactMatches = configuredTypes.filter((type) => selectedTypes.includes(type));
  if (exactMatches.length) return exactMatches;
  return configuredTypes.length ? [configuredTypes[0]] : selectedTypes;
};
const hasUnrequestedPoliceForm = (snapshot, candidateFormConfig, selectedChecks) => {
  const expectedTypes = new Set(getPoliceFormTypes(candidateFormConfig, selectedChecks));
  return (
    snapshot?.forms?.some(
      (form) => POLICE_FORM_TYPES.has(form.checkType) && !expectedTypes.has(form.checkType),
    ) === true
  );
};
const getSelectedFormTypes = (candidateFormConfig, selectedChecks) => [
  ...new Set([
    ...selectedChecks
      .map((check) => canonicalFormCheckType(check.type))
      .filter((type) => !POLICE_FORM_TYPES.has(type)),
    ...getPoliceFormTypes(candidateFormConfig, selectedChecks),
  ]),
];
const snapshotHasConfiguredForms = (snapshot, candidateFormConfig, selectedChecks) => {
  const expectedTypes = getSelectedFormTypes(candidateFormConfig, selectedChecks).filter(
    (type) =>
      candidateFormConfig.dynamicForms[type]?.enabled !== false &&
      candidateFormConfig.dynamicForms[type]?.templateId &&
      (type !== 'IDENTITY' || candidateFormConfig.sections.identity.enabled !== false),
  );
  return expectedTypes.every((type) =>
    snapshot?.forms?.some(
      (form) =>
        form.checkType === type &&
        form.templateId === candidateFormConfig.dynamicForms[type].templateId,
    ),
  );
};
const CASE_STATUSES = [
  'DRAFT',
  'INITIATED',
  'CONSENT_PENDING',
  'IN_PROGRESS',
  'UNDER_REVIEW',
  'COMPLETED',
  'ON_HOLD',
  'CANCELLED',
];
const TRANSITIONS = Object.fromEntries(
  CASE_STATUSES.map((status) => [
    status,
    status === 'CANCELLED' ? [] : CASE_STATUSES.filter((targetStatus) => targetStatus !== status),
  ]),
);

const toDto = (item) => item;
const IDENTITY_TEMPLATE_ONLY_FIELDS = new Set([
  'legal_name',
  'date_of_birth',
  'identity_document_type',
  'identity_document_number',
]);

const buildIdentityDefinition = (definition, candidateFormConfig) => {
  const identityKeys = new Set(IDENTITY_FIELDS.map(({ key }) => key));
  const identityEnabled = candidateFormConfig.sections?.identity?.enabled !== false;
  const configuredFields = IDENTITY_FIELDS.filter(
    ({ key }) => identityEnabled && candidateFormConfig[key]?.enabled !== false,
  ).map(({ key, label }) => ({
    key,
    label: `${label} number`,
    type: 'text',
    required: candidateFormConfig[key]?.required === true,
    enabled: true,
  }));
  const templateFields = identityEnabled
    ? definition.sections
        .flatMap((section) => section.fields || [])
        .filter((field) => !identityKeys.has(field.key) && !IDENTITY_TEMPLATE_ONLY_FIELDS.has(field.key))
    : [];
  const documents = IDENTITY_FIELDS.filter(
    ({ key }) => identityEnabled && candidateFormConfig[key]?.enabled !== false,
  ).map(({ key, documentType, label }) => ({
    code: `${documentType}_COPY`,
    label: `${label} document copy`,
    required: candidateFormConfig[key]?.documentRequired === true,
    enabled: true,
    acceptedTypes: ['PDF', 'JPG'],
    maxFileSizeMb: 10,
  }));
  const [firstSection, ...otherSections] = definition.sections;
  const firstSectionConfig = { ...(firstSection || {}) };
  delete firstSectionConfig.minItems;
  delete firstSectionConfig.maxItems;
  return {
    ...definition,
    sections: [
      {
        ...firstSectionConfig,
        id: 'identity_numbers',
        label: 'Identity',
        enabled: true,
        repeatable: false,
        fields: [...configuredFields, ...templateFields],
        documents,
      },
      ...otherSections.map((section) => ({ ...section, documents: [] })),
    ],
  };
};

const buildAddressDefinition = (definition) => ({
  ...definition,
  sections: definition.sections.map((section) => {
    const sameAsCurrentField = (section.fields || []).find(
      (field) => field.key === 'permanent_same_as_current',
    );
    const sameAsCurrentDisabled = sameAsCurrentField?.enabled === false;
    const sectionDefinition = { ...section };
    delete sectionDefinition.minItems;
    delete sectionDefinition.maxItems;
    return {
      ...sectionDefinition,
      repeatable: false,
      fields: (section.fields || []).map((field) => {
        if (field.key === 'residence_type' && field.type === 'select') {
          return { ...field, options: ['Own', 'Rented'] };
        }
        if (sameAsCurrentDisabled && field.key.startsWith('permanent_')) {
          const visibleField = { ...field };
          delete visibleField.visibleWhen;
          return visibleField;
        }
        return field;
      }),
      documents: (section.documents || []).map((document) => {
        if (sameAsCurrentDisabled && document.code === 'PERMANENT_ADDRESS_PROOF') {
          const visibleDocument = { ...document };
          delete visibleDocument.visibleWhen;
          return visibleDocument;
        }
        return document;
      }),
    };
  }),
});

const getAvailableCheckTypes = async (types) =>
  prisma.verificationCheckType.findMany({
    where: { type: { in: types }, isActive: true },
    select: { type: true, defaultProvider: true },
  });

const createFormConfigSnapshot = async ({
  candidate,
  client,
  selectedChecks,
  candidateFormConfigOverride,
  database = prisma,
  allowDisabledTypes = false,
}) => {
  const checkTypes = selectedChecks.map((check) => check.type);
  const candidateFormConfig =
    candidateFormConfigOverride ??
    normalizeConfig(candidate.subclient?.candidateFormConfig ?? client.candidateFormConfig);
  const formTypes = getSelectedFormTypes(candidateFormConfig, selectedChecks);
  const disabledTypes = checkTypes.filter(
    (type) => candidateFormConfig.dynamicForms[canonicalFormCheckType(type)]?.enabled === false,
  );
  if (disabledTypes.length && !allowDisabledTypes) {
    throw new BadRequestError(
      `The following verification checks are disabled for this candidate form: ${disabledTypes.join(', ')}.`,
    );
  }
  const templates = formTypes.length
    ? await database.verificationFormTemplate.findMany({
        where: {
          checkType: { in: formTypes },
          isActive: true,
          versions: { some: { status: 'PUBLISHED' } },
        },
        include: {
          versions: {
            where: { status: 'PUBLISHED' },
            orderBy: { version: 'desc' },
            take: 1,
          },
        },
        orderBy: [{ checkType: 'asc' }, { code: 'asc' }],
      })
    : [];
  const forms = [];
  for (const template of templates) {
    const version = template.versions[0];
    if (!version) continue;
    if (!formTypes.includes(template.checkType)) continue;
    if (candidateFormConfig.dynamicForms[template.checkType]?.enabled === false) continue;
    if (
      template.checkType === 'IDENTITY' &&
      candidateFormConfig.sections.identity.enabled === false
    ) {
      continue;
    }
    const clientOverride = candidateFormConfig.dynamicForms[template.checkType];
    if (clientOverride?.templateId && clientOverride.templateId !== template.id) continue;
    const definition =
      clientOverride?.templateId === template.id && clientOverride.definition
        ? clientOverride.definition
        : version.definition;
    const formDefinition =
      template.checkType === 'IDENTITY'
        ? buildIdentityDefinition(definition, candidateFormConfig)
        : template.checkType === 'ADDRESS'
          ? buildAddressDefinition(definition)
        : definition;
    forms.push({
      checkType: template.checkType,
      templateId: template.id,
      templateCode: template.code,
      templateName: template.checkType === 'IDENTITY' ? 'Identity' : template.name,
      formKey: `${template.checkType}:${template.code}`,
      version: version.version,
      definition: formDefinition,
    });
  }
  for (const [checkType, clientOverride] of Object.entries(candidateFormConfig.dynamicForms)) {
    if (
      clientOverride?.enabled !== false &&
      clientOverride?.templateId &&
      formTypes.includes(checkType) &&
      !templates.some((template) => template.id === clientOverride.templateId)
    ) {
      throw new BadRequestError(
        `The selected candidate form template for ${checkType} is no longer available.`,
      );
    }
  }
  return {
    version: 1,
    capturedAt: new Date().toISOString(),
    selectedCheckTypes: checkTypes,
    candidateFormConfig,
    forms,
  };
};

const ensureCaseFormSnapshot = async ({
  database = prisma,
  activeCase,
  candidate,
  client,
}) => {
  if (
    !activeCase ||
    !activeCase.checks?.length ||
    ['COMPLETED', 'CANCELLED'].includes(activeCase.status) ||
    activeCase.formSubmission?.status === 'SUBMITTED'
  ) {
    return activeCase?.formConfigSnapshot ?? null;
  }

  const candidateFormConfig = normalizeConfig(
    candidate.subclient?.candidateFormConfig ?? client.candidateFormConfig,
  );
  const missingConfiguredForm = !snapshotHasConfiguredForms(
    activeCase.formConfigSnapshot,
    candidateFormConfig,
    activeCase.checks,
  );
  const unrequestedPoliceForm = hasUnrequestedPoliceForm(
    activeCase.formConfigSnapshot,
    candidateFormConfig,
    activeCase.checks,
  );
  if (
    activeCase.formConfigSnapshot &&
    JSON.stringify(activeCase.formConfigSnapshot.candidateFormConfig) ===
      JSON.stringify(candidateFormConfig) &&
    !missingConfiguredForm &&
    !unrequestedPoliceForm
  ) {
    return activeCase.formConfigSnapshot;
  }

  const snapshot = await createFormConfigSnapshot({
    candidate,
    client,
    candidateFormConfigOverride: candidateFormConfig,
    selectedChecks: activeCase.checks,
    database,
    allowDisabledTypes: true,
  });
  await database.bGVCase.update({
    where: { id: activeCase.id },
    data: { formConfigSnapshot: snapshot },
  });
  activeCase.formConfigSnapshot = snapshot;
  return snapshot;
};

const refreshCandidateFormSnapshots = async ({
  database = prisma,
  clientId,
  subclientId = null,
  candidateFormConfig,
  includeInheritedSubclients = false,
}) => {
  const cases = await database.bGVCase.findMany({
    where: {
      clientId,
      status: { notIn: ['COMPLETED', 'CANCELLED'] },
      ...(includeInheritedSubclients ? {} : { subclientId }),
    },
    select: {
      id: true,
      subclientId: true,
      formConfigSnapshot: true,
      checks: { select: { type: true } },
      formSubmission: { select: { status: true } },
      subclient: { select: { candidateFormConfig: true } },
    },
  });
  let refreshedCount = 0;

  for (const item of cases) {
    if (
      !item.checks.length ||
      item.formSubmission?.status === 'SUBMITTED'
    ) {
      continue;
    }

    if (
      includeInheritedSubclients &&
      item.subclientId &&
      item.subclient?.candidateFormConfig != null
    ) {
      continue;
    }

    const effectiveConfig = candidateFormConfig;
    const selectedFormTypes = getSelectedFormTypes(effectiveConfig, item.checks);
    const missingConfiguredForm = !snapshotHasConfiguredForms(
      item.formConfigSnapshot,
      effectiveConfig,
      item.checks,
    );
    const unrequestedPoliceForm = hasUnrequestedPoliceForm(
      item.formConfigSnapshot,
      effectiveConfig,
      item.checks,
    );
    if (
      !item.formConfigSnapshot &&
      !selectedFormTypes.some(
        (type) =>
          effectiveConfig.dynamicForms[type]?.templateId ||
          effectiveConfig.dynamicForms[type]?.definition,
      )
    ) {
      continue;
    }
    const currentConfig = item.formConfigSnapshot?.candidateFormConfig;
    if (
      item.formConfigSnapshot &&
      JSON.stringify(currentConfig) === JSON.stringify(effectiveConfig) &&
      !missingConfiguredForm &&
      !unrequestedPoliceForm
    ) {
      continue;
    }

    const snapshot = await createFormConfigSnapshot({
      candidate: { subclient: null },
      client: { candidateFormConfig: effectiveConfig },
      candidateFormConfigOverride: effectiveConfig,
      selectedChecks: item.checks,
      database,
      allowDisabledTypes: true,
    });
    if (!item.formConfigSnapshot && snapshot.forms.length === 0) continue;
    await database.bGVCase.update({
      where: { id: item.id },
      data: { formConfigSnapshot: snapshot },
    });
    refreshedCount += 1;
  }

  return refreshedCount;
};

const assertOwnership = async ({ companyId, clientId, candidateId }) => {
  const [client, candidate] = await Promise.all([
    prisma.client.findFirst({
      where: { id: clientId, companyId, parentClientId: null, isDeleted: false },
      select: {
        id: true,
        defaultCheckTypes: true,
        candidateFormConfig: true,
        slaBusinessDays: true,
      },
    }),
    prisma.candidate.findFirst({
      where: { id: candidateId, companyId, clientId, isDeleted: false },
      select: {
        id: true,
        subclientId: true,
        subclient: {
          select: { serviceRates: true, candidateFormConfig: true },
        },
      },
    }),
  ]);
  if (!client) throw new NotFoundError('Client not found');
  if (!candidate) throw new NotFoundError('Candidate not found for this client');
  return { client, candidate };
};

const create = async ({ payload, companyId, currentUser }) => {
  const { client, candidate } = await assertOwnership({
    companyId,
    clientId: payload.clientId,
    candidateId: payload.candidateId,
  });
  const selectedChecks = payload.checks || [];
  const formConfigSnapshot = await createFormConfigSnapshot({ candidate, client, selectedChecks });
  const availableCheckTypes = await getAvailableCheckTypes(
    selectedChecks.map((check) => check.type),
  );
  if (availableCheckTypes.length !== selectedChecks.length) {
    throw new BadRequestError('One or more selected verification checks are unavailable.');
  }
  const checkTypeMap = new Map(availableCheckTypes.map((checkType) => [checkType.type, checkType]));
  if (candidate.subclientId && selectedChecks.length) {
    const subclientChecks = (candidate.subclient.serviceRates || []).map(
      (entry) => entry.checkType,
    );
    const clientDefaultChecks = client.defaultCheckTypes?.length
      ? client.defaultCheckTypes
      : DEFAULT_CHECK_TYPES;
    const allowedChecks = new Set(
      subclientChecks.length ? subclientChecks : clientDefaultChecks,
    );
    if (selectedChecks.some((check) => !allowedChecks.has(check.type))) {
      throw new BadRequestError('Selected checks must be enabled for the candidate’s subclient.');
    }
  }
  const company = await prisma.company.findUnique({
    where: { id: companyId },
    select: { shortCode: true },
  });
  const numberPrefix = `${company?.shortCode || 'BGV'}-${new Date().getFullYear()}`;
  const now = new Date();
  const initialStatus = payload.status || 'DRAFT';
  const initiatedAt =
    initialStatus !== 'DRAFT' && initialStatus !== 'CANCELLED' ? now : null;
  const slaTargetBusinessDays = client.slaBusinessDays || null;
  const slaDueAt =
    initiatedAt && slaTargetBusinessDays
      ? addBusinessDays(initiatedAt, slaTargetBusinessDays)
      : null;
  let created;
  try {
    created = await prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtext(${numberPrefix}))`;

        const existingCase = await tx.bGVCase.findFirst({
          where: { companyId, candidateId: payload.candidateId },
          select: { id: true },
        });
        if (existingCase) throw new ConflictError('This candidate already has a BGV case.');

        const existingNumbers = await tx.bGVCase.findMany({
          where: { caseNumber: { startsWith: `${numberPrefix}-` } },
          select: { caseNumber: true },
        });
        const highestSequence = existingNumbers.reduce((highest, item) => {
          const suffix = item.caseNumber.slice(numberPrefix.length + 1);
          if (!/^\d+$/.test(suffix)) return highest;
          return Math.max(highest, Number(suffix));
        }, 0);
        const caseNumber = `${numberPrefix}-${String(highestSequence + 1).padStart(4, '0')}`;

        const item = await tx.bGVCase.create({
          data: {
            companyId,
            clientId: payload.clientId,
            subclientId: candidate.subclientId,
            candidateId: payload.candidateId,
            caseNumber,
            formConfigSnapshot,
            status: initialStatus,
            initiatedAt,
            slaTargetBusinessDays,
            slaDueAt,
            slaPausedAt:
              slaDueAt && SLA_PAUSED_STATUSES.has(initialStatus) ? initiatedAt : null,
            clientReference: payload.clientReference || null,
            packageName: payload.packageName || null,
            remarks: payload.remarks || null,
            createdById: currentUser?.id || null,
          },
        });
        await tx.candidateConsent.updateMany({
          where: { candidateId: payload.candidateId, caseId: null, consentType: 'BGV_CONSENT' },
          data: { caseId: item.id },
        });
        if (selectedChecks.length)
          await tx.verificationCheck.createMany({
            data: selectedChecks.map((check) => ({
              caseId: item.id,
              type: check.type,
              provider: check.provider || checkTypeMap.get(check.type).defaultProvider,
              priority: check.priority || 0,
            })),
          });
        await tx.candidate.update({
          where: { id: payload.candidateId },
          data: { status: 'VERIFICATION_IN_PROGRESS', updatedById: currentUser?.id || null },
        });
        await tx.verificationEvent.create({
          data: { caseId: item.id, eventType: 'CREATED', message: 'BGV case created' },
        });
        return item;
      },
      { isolationLevel: 'Serializable' },
    );
  } catch (error) {
    if (error.code === 'P2034')
      throw new ConflictError(
        'A BGV case was just created for this candidate. Refresh and try again.',
      );
    throw error;
  }
  return repo.findById(created.id, companyId);
};

const getById = async ({ id, companyId }) => {
  const item = await repo.findById(id, companyId);
  if (!item) throw new NotFoundError('BGV case not found');
  return toDto(item);
};

const list = async ({ companyId, query }) => {
  const result = await repo.list({
    companyId,
    ...query,
    sortBy: ['caseNumber', 'status', 'overallResult', 'createdAt', 'updatedAt'].includes(
      query.sortBy,
    )
      ? query.sortBy
      : 'createdAt',
    sortOrder: query.sortOrder === 'asc' ? 'asc' : 'desc',
  });
  return { items: result.items.map(toDto), total: result.total };
};

const transition = async ({ id, companyId, status, remarks, currentUser }) => {
  const current = await repo.findById(id, companyId);
  if (!current) throw new NotFoundError('BGV case not found');
  if (!TRANSITIONS[current.status]?.includes(status))
    throw new BadRequestError(`Cannot move case from ${current.status} to ${status}`);
  const data = {
    status,
    updatedById: currentUser?.id || null,
    ...(remarks !== undefined ? { remarks } : {}),
  };
  if (status === 'INITIATED' && !current.initiatedAt) data.initiatedAt = new Date();
  const now = new Date();
  const startsSla = !current.initiatedAt && status !== 'DRAFT' && status !== 'CANCELLED';
  if (startsSla) {
    data.initiatedAt = now;
    if (current.slaTargetBusinessDays) {
      data.slaDueAt = addBusinessDays(now, current.slaTargetBusinessDays);
      if (SLA_PAUSED_STATUSES.has(status)) data.slaPausedAt = now;
    }
  } else if (current.slaDueAt) {
    const wasPaused = Boolean(current.slaPausedAt);
    const shouldPause = SLA_PAUSED_STATUSES.has(status);
    if (!wasPaused && shouldPause) {
      data.slaPausedAt = now;
    } else if (wasPaused && !shouldPause) {
      data.slaDueAt = addBusinessMilliseconds(
        current.slaDueAt,
        businessMillisecondsBetween(current.slaPausedAt, now),
      );
      data.slaPausedAt = null;
    }
  }
  if (status === 'COMPLETED') data.completedAt = new Date();
  else if (current.status === 'COMPLETED') data.completedAt = null;
  const candidateStatus =
    status === 'COMPLETED'
      ? 'COMPLETED'
      : status === 'ON_HOLD'
        ? 'ON_HOLD'
        : status === 'CANCELLED'
          ? 'CANCELLED'
          : 'VERIFICATION_IN_PROGRESS';
  await prisma.$transaction(async (tx) => {
    await tx.bGVCase.update({ where: { id }, data });
    await tx.candidate.update({
      where: { id: current.candidateId },
      data: { status: candidateStatus, updatedById: currentUser?.id || null },
    });
    await tx.verificationEvent.create({
      data: {
        caseId: id,
        eventType: 'STATUS_CHANGED',
        status: null,
        message: `${current.status} -> ${status}`,
        metadata: { from: current.status, to: status, userId: currentUser?.id || null },
      },
    });
    if (status === 'COMPLETED') await recordReportGenerated({ ...current, ...data }, tx);
  });
  return getById({ id, companyId });
};

const updateMeta = async ({ id, companyId, payload, currentUser }) => {
  const current = await repo.findById(id, companyId);
  if (!current) throw new NotFoundError('BGV case not found');
  if (current.status === 'COMPLETED' || current.status === 'CANCELLED')
    throw new ConflictError('This case is finalized and cannot be edited.');
  await repo.updateMeta(id, {
    clientReference: payload.clientReference,
    packageName: payload.packageName,
    initiatedAt: payload.initiatedAt ? new Date(payload.initiatedAt) : undefined,
    completedAt: payload.completedAt ? new Date(payload.completedAt) : undefined,
    remarks: payload.remarks,
    updatedById: currentUser?.id || null,
  });
  return getById({ id, companyId });
};

const updateChecks = async ({ id, companyId, checks, currentUser }) => {
  const current = await repo.findById(id, companyId);
  if (!current) throw new NotFoundError('BGV case not found');
  if (current.status === 'COMPLETED' || current.status === 'CANCELLED')
    throw new ConflictError('This case is finalized and cannot be edited.');
  if (current.subclientId) {
    const [subclient, parentClient] = await Promise.all([
      prisma.client.findUnique({
        where: { id: current.subclientId },
        select: { serviceRates: true },
      }),
      prisma.client.findUnique({
        where: { id: current.clientId },
        select: { defaultCheckTypes: true },
      }),
    ]);
    const subclientChecks = (subclient?.serviceRates || []).map((entry) => entry.checkType);
    const clientDefaultChecks = parentClient?.defaultCheckTypes?.length
      ? parentClient.defaultCheckTypes
      : DEFAULT_CHECK_TYPES;
    const allowedChecks = new Set(
      subclientChecks.length ? subclientChecks : clientDefaultChecks,
    );
    if (checks.some((check) => !allowedChecks.has(check.type))) {
      throw new BadRequestError('Selected checks must be enabled for the case’s subclient.');
    }
  }

  const requested = new Map(checks.map((check) => [check.type, check]));
  const existing = new Map((current.checks || []).map((check) => [check.type, check]));
  const registeredTypes = await prisma.verificationCheckType.findMany({
    where: { type: { in: checks.map((check) => check.type) } },
    select: { type: true, isActive: true, defaultProvider: true },
  });
  const typeDefinitions = new Map(registeredTypes.map((checkType) => [checkType.type, checkType]));
  if (
    checks.some((check) => {
      const definition = typeDefinitions.get(check.type);
      return !definition || (!definition.isActive && !existing.has(check.type));
    })
  ) {
    throw new BadRequestError('One or more selected verification checks are unavailable.');
  }

  await prisma.$transaction(async (tx) => {
    const removeIds = (current.checks || [])
      .filter((check) => !requested.has(check.type))
      .map((check) => check.id);
    if (removeIds.length)
      await tx.verificationCheck.deleteMany({ where: { id: { in: removeIds }, caseId: id } });
    const addChecks = [...requested.entries()]
      .filter(([type]) => !existing.has(type))
      .map(([, check]) => ({
        caseId: id,
        type: check.type,
        provider: check.provider || typeDefinitions.get(check.type).defaultProvider,
        priority: check.priority || 0,
      }));
    if (addChecks.length) await tx.verificationCheck.createMany({ data: addChecks });
    await tx.bGVCase.update({ where: { id }, data: { updatedById: currentUser?.id || null } });
  });
  return getById({ id, companyId });
};

const remove = async ({ id, companyId }) => {
  const current = await repo.findById(id, companyId);
  if (!current) throw new NotFoundError('BGV case not found');
  if (current.status !== 'CANCELLED') {
    throw new ConflictError('Only cancelled BGV cases can be deleted.');
  }
  await repo.remove(id);
};

const generateReport = async ({ id, companyId }) => {
  const item = await getById({ id, companyId });
  return buildReport(item);
};

const recordReportGenerated = async (item, database = prisma) => {
  const generatedAt = new Date();
  return database.bGVReport.upsert({
    where: { caseId: item.id },
    create: {
      companyId: item.companyId,
      clientId: item.clientId,
      candidateId: item.candidateId,
      caseId: item.id,
      reportNumber: item.report?.reportNumber || `${item.caseNumber}-RPT`,
      status: 'GENERATED',
      overallResult: item.overallResult,
      reportData: { generatedAt: generatedAt.toISOString() },
      generatedAt,
    },
    update: { status: 'GENERATED', overallResult: item.overallResult, generatedAt },
  });
};

module.exports = {
  create,
  getById,
  list,
  transition,
  updateMeta,
  updateChecks,
  remove,
  buildReport: generateReport,
  recordReportGenerated,
  buildAddressDefinition,
  createFormConfigSnapshot,
  ensureCaseFormSnapshot,
  refreshCandidateFormSnapshots,
  TRANSITIONS,
};
