'use strict';

const { prisma } = require('../../common/prisma');
const repo = require('./bgv-case.repository');
const { NotFoundError, BadRequestError, ConflictError } = require('../../utils/errors');
const { buildReport } = require('./bgv-report.generator');

const DEFAULT_CHECK_TYPES = ['PAN', 'UAN', 'COURT'];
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

const getAvailableCheckTypes = async (types) =>
  prisma.verificationCheckType.findMany({
    where: { type: { in: types }, isActive: true },
    select: { type: true, defaultProvider: true },
  });

const assertOwnership = async ({ companyId, clientId, candidateId }) => {
  const [client, candidate] = await Promise.all([
    prisma.client.findFirst({
      where: { id: clientId, companyId, parentClientId: null, isDeleted: false },
      select: { id: true, defaultCheckTypes: true },
    }),
    prisma.candidate.findFirst({
      where: { id: candidateId, companyId, clientId, isDeleted: false },
      select: { id: true, subclientId: true, subclient: { select: { serviceRates: true } } },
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
            status: payload.status || 'DRAFT',
            initiatedAt: payload.status === 'INITIATED' ? new Date() : null,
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
  TRANSITIONS,
};
