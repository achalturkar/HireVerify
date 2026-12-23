'use strict';

const crypto = require('crypto');
const fs = require('fs/promises');
const path = require('path');
const { prisma } = require('../../common/prisma');
const config = require('../../config');
const { sendMail, buildCandidatePortalEmail } = require('../../utils/mailer');
const {
  BadRequestError,
  ConflictError,
  NotFoundError,
  UnauthorizedError,
} = require('../../utils/errors');
const { parseDateValue } = require('../../utils/date');
const { normalizeCandidateName, hasCandidateName } = require('../../utils/candidate-name');
const {
  IDENTITY_FIELDS,
  EMPLOYMENT_DOCUMENT_TYPES,
  EDUCATION_DOCUMENT_TYPES,
  ADDRESS_DOCUMENT_TYPES,
  normalizeConfig,
  normalizeIdentityValue,
  validateIdentityValues,
} = require('../client/candidate-intake-config');
const { findTemplatePath } = require('../client/candidate-form-storage');
const { ensureCaseFormSnapshot } = require('../bgv-case/bgv-case.service');

const MAX_INVITATION_DAYS = 30;
const CURRENT_EMPLOYMENT_RECORD_ID = 'employment-current';
const POLICE_VERIFICATION_FORM_TYPES = new Set([
  'POLICE',
  'POLICE_VERIFICATION',
  'POLICE_RECORD',
]);
const portalTokenKey = crypto
  .createHash('sha256')
  .update(`candidate-portal:${config.jwt.accessSecret}`)
  .digest();
const DOCUMENT_TYPES = new Set([
  'PAN',
  'UAN',
  'AADHAAR',
  'PASSPORT',
  'DRIVING_LICENSE',
  'VOTER_ID',
  ...EDUCATION_DOCUMENT_TYPES,
  ...EMPLOYMENT_DOCUMENT_TYPES,
  ...ADDRESS_DOCUMENT_TYPES,
  'OTHER',
]);
const IDENTITY_DOCUMENT_TYPES = new Set(IDENTITY_FIELDS.map(({ documentType }) => documentType));
const EMPLOYMENT_HISTORY_FIELDS = {
  employerName: 255,
  employeeId: 100,
  designation: 150,
  department: 120,
  employmentType: 50,
  workLocation: 150,
  employerHrName: 255,
  employerHrPhone: 50,
  employerHrEmail: 255,
};
const EDUCATION_HISTORY_FIELDS = {
  qualification: 120,
  courseName: 180,
  institutionName: 255,
  universityName: 255,
  yearOfPassing: 4,
  gradeOrPercentage: 50,
};
const EDUCATION_FIELD_ALIASES = {
  qualification: ['qualification', 'education_level'],
  courseName: ['courseName', 'course_name', 'degree_name'],
  institutionName: ['institutionName', 'institution_name', 'school_name'],
  universityName: ['universityName', 'university_name', 'board_name'],
  yearOfPassing: ['yearOfPassing', 'year_of_passing', 'completion_year'],
  gradeOrPercentage: ['gradeOrPercentage', 'grade_or_percentage', 'percentage', 'cgpa'],
};
const hasEmploymentHistoryDetails = (record) =>
  Object.entries(record || {}).some(
    ([field, value]) =>
      field !== 'id' &&
      field !== 'isCurrent' &&
      value !== null &&
      value !== undefined &&
      value !== '',
  );
const employmentHistoryRecordId = (record, index) =>
  typeof record.id === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(record.id)
    ? record.id
    : `employment-past-${index + 1}`;
const policeVerificationRecordId = (record, index) =>
  typeof record.id === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(record.id)
    ? record.id
    : `police-address-${index + 1}`;
const CHECKS_FOR_FORM_CATEGORY = {
  IDENTITY: new Set([
    'IDENTITY',
    'IDENTITY_VERIFICATION',
    'PAN',
    'AADHAAR',
    'UAN',
    'PASSPORT',
    'DRIVING_LICENSE',
    'VOTER_ID',
    'DOCUMENT',
    'DOCUMENT_FORGERY',
  ]),
  EDUCATION: new Set(['EDUCATION', 'EDUCATION_VERIFICATION']),
  EMPLOYMENT: new Set(['EMPLOYMENT', 'EMPLOYMENT_VERIFICATION', 'UAN']),
  POLICE_VERIFICATION: new Set(['POLICE', 'POLICE_VERIFICATION', 'POLICE_RECORD', 'COURT']),
  REFERENCE: new Set(['REFERENCE', 'REFERENCE_CHECK']),
  COURT: new Set(['COURT', 'COURT_CHECK']),
  CIBIL: new Set(['CIBIL', 'CREDIT', 'CREDIT_CHECK']),
  WORLD: new Set(['WORLD', 'WORLD_CHECK', 'GLOBAL_DATABASE']),
  SOCIAL_MEDIA: new Set(['SOCIAL_MEDIA', 'SOCIAL_MEDIA_CHECK']),
};
const STANDARD_FORM_CHECKS = new Set([
  ...Object.values(CHECKS_FOR_FORM_CATEGORY).flatMap((types) => [...types]),
  'CIBIL',
]);
const FORM_CATEGORY_SECTIONS = {
  IDENTITY: 'identity',
  EDUCATION: 'education',
  EMPLOYMENT: 'employment',
  POLICE_VERIFICATION: 'policeVerification',
  BGV: 'bgv',
  REFERENCE: 'reference',
  COURT: 'court',
  CIBIL: 'cibil',
  WORLD: 'world',
  SOCIAL_MEDIA: 'socialMedia',
  OTHER_CHECKS: 'otherChecks',
};
const CHECK_SUPPORTING_DOCUMENT_PREFIX = 'CHECK_SUPPORTING:';
const ADDRESS_VERIFICATION_DOCUMENT_PREFIX = 'ADDRESS_VERIFICATION:';
const ADDRESS_FORM_DOCUMENT_PREFIX = 'CANDIDATE_ADDRESS_FORM:';
const LEGACY_ADDRESS_DEFINITION = {
  sections: [
    {
      id: 'address',
      fields: [
        { key: 'current_address_line', label: 'Address line', type: 'textarea', required: true },
        { key: 'current_city', label: 'City', type: 'text', required: true },
        { key: 'current_state', label: 'State', type: 'text', required: true },
        { key: 'current_postal_code', label: 'Postal code', type: 'text', required: true },
        {
          key: 'residence_type',
          label: 'Residence type',
          type: 'select',
          required: true,
          options: ['Own', 'Rented'],
        },
        {
          key: 'permanent_same_as_current',
          label: 'Permanent address same as current?',
          type: 'select',
          required: true,
          options: ['Yes', 'No'],
        },
        {
          key: 'permanent_address_line',
          label: 'Address line',
          type: 'textarea',
          required: true,
          visibleWhen: { field: 'permanent_same_as_current', equals: 'No' },
        },
        {
          key: 'permanent_city',
          label: 'City',
          type: 'text',
          required: true,
          visibleWhen: { field: 'permanent_same_as_current', equals: 'No' },
        },
        {
          key: 'permanent_state',
          label: 'State',
          type: 'text',
          required: true,
          visibleWhen: { field: 'permanent_same_as_current', equals: 'No' },
        },
        {
          key: 'permanent_postal_code',
          label: 'Postal code',
          type: 'text',
          required: true,
          visibleWhen: { field: 'permanent_same_as_current', equals: 'No' },
        },
        {
          key: 'permanent_residence_type',
          label: 'Residence type',
          type: 'select',
          required: true,
          options: ['Own', 'Rented'],
          visibleWhen: { field: 'permanent_same_as_current', equals: 'No' },
        },
      ],
      documents: [
        { code: 'CURRENT_ADDRESS_PROOF', label: 'Current address proof', required: true },
        {
          code: 'PERMANENT_ADDRESS_PROOF',
          label: 'Permanent address proof',
          required: true,
          visibleWhen: { field: 'permanent_same_as_current', equals: 'No' },
        },
      ],
    },
  ],
};

const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');
const createToken = () => crypto.randomBytes(32).toString('hex');
const rejectDocumentUpload = async (file, message) => {
  if (file?.path)
    await fs.unlink(file.path).catch((error) => {
      if (error.code !== 'ENOENT') throw error;
    });
  throw new BadRequestError(message);
};
const encryptToken = (token) => {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', portalTokenKey, iv);
  const encrypted = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
  return `${iv.toString('hex')}:${cipher.getAuthTag().toString('hex')}:${encrypted.toString('hex')}`;
};
const decryptToken = (encryptedToken) => {
  if (!encryptedToken) return null;
  try {
    const [ivHex, authTagHex, encryptedHex] = encryptedToken.split(':');
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      portalTokenKey,
      Buffer.from(ivHex, 'hex'),
    );
    decipher.setAuthTag(Buffer.from(authTagHex, 'hex'));
    return Buffer.concat([
      decipher.update(Buffer.from(encryptedHex, 'hex')),
      decipher.final(),
    ]).toString('utf8');
  } catch {
    return null;
  }
};
const portalUrlFor = (token) =>
  `${config.frontendUrl.replace(/\/$/, '')}/candidate-portal/${token}`;
const consentTextFor = (companyName, clientName) =>
  `I voluntarily authorize ${companyName}${clientName ? `, on behalf of ${clientName},` : ''} to collect and verify the information and documents I provide and to conduct the background verification checks requested for my application. I confirm that the information I have provided is accurate to the best of my knowledge. I understand that the verification results may be shared with ${clientName || companyName} and authorized personnel for this verification purpose. I have read and agree to this consent statement.`;
const toStaffStatus = (invitation) => {
  if (!invitation) return null;
  const token = decryptToken(invitation.encryptedToken);
  return {
    activatedAt: invitation.activatedAt,
    lastSentAt: invitation.lastSentAt,
    expiresAt: invitation.expiresAt,
    revokedAt: invitation.revokedAt,
    reminderCount: invitation.reminderCount,
    lastRemindedAt: invitation.lastRemindedAt,
    url: token ? portalUrlFor(token) : null,
  };
};

const invitationInclude = {
  candidate: {
    include: {
      company: { select: { name: true, primaryColor: true, logoUrl: true } },
      client: {
        select: {
          id: true,
          name: true,
          supportEmail: true,
          supportPhone: true,
          candidateFormConfig: true,
        },
      },
      subclient: {
        select: { id: true, supportEmail: true, supportPhone: true, candidateFormConfig: true },
      },
      documents: true,
      consents: {
        where: { consentType: 'BGV_CONSENT' },
        orderBy: { createdAt: 'desc' },
      },
      bgvCases: {
        orderBy: { createdAt: 'desc' },
        take: 1,
        include: {
          checks: { include: { documents: true } },
          consents: true,
          formSubmission: true,
        },
      },
    },
  },
};

const isCustomFormEnabled = (form, candidateFormConfig, activeCase) => {
  if (!form.enabled) return false;
  const section = FORM_CATEGORY_SECTIONS[form.category];
  if (section && !candidateFormConfig.sections[section].enabled) return false;
  if (
    form.category === 'IDENTITY' &&
    !IDENTITY_FIELDS.some(({ key }) => candidateFormConfig[key].enabled)
  )
    return false;
  const selectedChecks = activeCase?.checks?.map((check) => check.type) || [];
  if (['REFERENCE', 'COURT', 'WORLD', 'SOCIAL_MEDIA'].includes(form.category)) return true;
  if (form.category === 'OTHER_CHECKS') {
    return (
      selectedChecks.length === 0 || selectedChecks.some((type) => !STANDARD_FORM_CHECKS.has(type))
    );
  }
  const categoryChecks = CHECKS_FOR_FORM_CATEGORY[form.category];
  if (
    selectedChecks.length > 0 &&
    categoryChecks &&
    !selectedChecks.some((check) => categoryChecks.has(check))
  )
    return false;
  return true;
};

const isSupportingDocumentCategoryEnabled = (category, candidateFormConfig, activeCase) => {
  const section = FORM_CATEGORY_SECTIONS[category];
  if (!section || !candidateFormConfig.sections[section].enabled) return false;
  const forms = candidateFormConfig.customForms.filter(
    (form) =>
      form.category === category && isCustomFormEnabled(form, candidateFormConfig, activeCase),
  );
  if (forms.length) return true;
  const selectedChecks = activeCase?.checks?.map((check) => check.type) || [];
  if (
    category === 'IDENTITY' &&
    IDENTITY_FIELDS.some(({ key }) => candidateFormConfig[key].enabled) &&
    (selectedChecks.length === 0 ||
      IDENTITY_FIELDS.some(
        ({ key }) =>
          candidateFormConfig[key].enabled &&
          candidateFormConfig[key].required,
      ))
  ) {
    return true;
  }
  if (category === 'OTHER_CHECKS') {
    return selectedChecks.some((type) => !STANDARD_FORM_CHECKS.has(type));
  }
  const categoryChecks = CHECKS_FOR_FORM_CATEGORY[category];
  return Boolean(categoryChecks && selectedChecks.some((type) => categoryChecks.has(type)));
};

const findInvitation = async (token) => {
  if (!token || !/^[a-f0-9]{64}$/i.test(token))
    throw new UnauthorizedError('This portal link is invalid.');
  const invitation = await prisma.candidatePortalInvitation.findUnique({
    where: { tokenHash: hashToken(token) },
    include: invitationInclude,
  });
  if (
    !invitation ||
    invitation.revokedAt ||
    invitation.expiresAt <= new Date() ||
    invitation.candidate.isDeleted
  ) {
    throw new UnauthorizedError('This portal link has expired or is no longer active.');
  }
  return invitation;
};

const isPortalLocked = (candidate) => {
  const activeCase = candidate.bgvCases?.[0];
  const consents = [...(activeCase?.consents || []), ...(candidate.consents || [])];
  const consentGiven = consents.some(
    (consent) =>
      consent.consentType === 'BGV_CONSENT' && consent.consentGiven && !consent.revokedAt,
  );
  const consentRevoked = consents.some(
    (consent) => consent.consentType === 'BGV_CONSENT' && consent.consentGiven && consent.revokedAt,
  );
  return (
    consentGiven ||
    ['COMPLETED', 'CANCELLED'].includes(activeCase?.status) ||
    (!activeCase && candidate.status === 'VERIFICATION_IN_PROGRESS' && !consentRevoked)
  );
};
const areUploadsLocked = (candidate) => {
  const activeCase = candidate.bgvCases?.[0];
  const consentRevoked = [...(activeCase?.consents || []), ...(candidate.consents || [])].some(
    (consent) => consent.consentType === 'BGV_CONSENT' && consent.consentGiven && consent.revokedAt,
  );
  return (
    ['COMPLETED', 'CANCELLED'].includes(activeCase?.status) ||
    (!activeCase && candidate.status === 'VERIFICATION_IN_PROGRESS' && !consentRevoked)
  );
};

const getCandidateFormConfig = (candidate) =>
  normalizeConfig(
    candidate.subclient?.candidateFormConfig ?? candidate.client?.candidateFormConfig,
  );

const getLegacyAddressDefinition = (candidateFormConfig) =>
  candidateFormConfig.dynamicForms?.ADDRESS?.definition || LEGACY_ADDRESS_DEFINITION;

const addressDefinitionSections = (candidateFormConfig) =>
  getLegacyAddressDefinition(candidateFormConfig).sections.filter(
    (section) => section && section.enabled !== false,
  );

const isSameAddressSelection = (value) => {
  if (value === true) return true;
  const normalized = String(value ?? '').trim().toLowerCase();
  return (
    normalized === 'true' ||
    normalized === 'same' ||
    normalized.includes('same as current') ||
    normalized.startsWith('yes')
  );
};

const isDifferentAddressSelection = (value) => {
  if (value === false) return true;
  const normalized = String(value ?? '').trim().toLowerCase();
  return normalized === 'false' || normalized.startsWith('no') || normalized.startsWith('different');
};

const addressSameAsCurrent = (candidate, values) => {
  const selection = values?.permanent_same_as_current;
  if (selection !== undefined && selection !== null && String(selection).trim() !== '') {
    return isSameAddressSelection(selection);
  }
  const currentAddress = String(
    values?.current_address_line ?? candidate.currentAddress ?? '',
  ).trim().replace(/\s+/g, ' ');
  const permanentAddress = String(
    values?.permanent_address_line ?? candidate.permanentAddress ?? '',
  ).trim().replace(/\s+/g, ' ');
  return Boolean(
    currentAddress &&
      permanentAddress &&
      currentAddress.toLowerCase() === permanentAddress.toLowerCase(),
  );
};

const addressConditionMatches = (condition, values, candidateFormConfig, candidate) => {
  if (!condition) return true;
  if (
    condition.field === 'permanent_same_as_current' &&
    !addressDefinitionSections(candidateFormConfig).some((section) =>
      (section.fields || []).some(
        (field) => field.key === 'permanent_same_as_current' && field.enabled !== false,
      ),
    )
  ) {
    return true;
  }
  if (condition.field === 'permanent_same_as_current') {
    const sameAsCurrent = addressSameAsCurrent(candidate, values);
    if (isSameAddressSelection(condition.equals)) {
      return sameAsCurrent;
    }
    if (isDifferentAddressSelection(condition.equals)) {
      return !sameAsCurrent;
    }
  }
  return values?.[condition.field] === condition.equals;
};

const isAddressItemEnabled = (key, addressConfig, sameAsCurrent = false) => {
  if (
    sameAsCurrent &&
    key !== 'permanent_same_as_current' &&
    (key.startsWith('permanent_') || key === 'PERMANENT_ADDRESS_PROOF')
  ) {
    return false;
  }
  if (
    key === 'residence_type' ||
    key === 'CURRENT_ADDRESS_PROOF' ||
    key.startsWith('current_')
  ) {
    return addressConfig.currentAddressEnabled;
  }
  if (key === 'PERMANENT_ADDRESS_PROOF' || key.startsWith('permanent_')) {
    return addressConfig.permanentAddressEnabled;
  }
  return true;
};

const addressValueIsPresent = (value, type) =>
  type === 'checkbox' ? value === true : value !== null && value !== undefined && String(value).trim() !== '';

const addressFormDocumentNumber = (code) => {
  if (code === 'CURRENT_ADDRESS_PROOF')
    return `${ADDRESS_VERIFICATION_DOCUMENT_PREFIX}current`;
  if (code === 'PERMANENT_ADDRESS_PROOF')
    return `${ADDRESS_VERIFICATION_DOCUMENT_PREFIX}permanent`;
  return `${ADDRESS_FORM_DOCUMENT_PREFIX}${code}`;
};

const getDynamicRequirementCode = (form, section, document) =>
  `${form.checkType}:${form.templateCode}:${section.id}:${document.code}`;
const getClientReferenceRequirementCode = (section, document) =>
  `CLIENT_REFERENCE:${section.id}:${document.code}`;
const getClientEducationRequirementCode = (section, document) =>
  `CLIENT_EDUCATION:${section.id}:${document.code}`;
const getClientEmploymentRequirementCode = (section, document) =>
  `CLIENT_EMPLOYMENT:${section.id}:${document.code}`;
const getClientPoliceRequirementCode = (checkType, section, document) =>
  `CLIENT_POLICE:${checkType}:${section.id}:${document.code}`;
const hasCandidateFormValue = (value) =>
  value !== null &&
  value !== undefined &&
  !(typeof value === 'string' && value.trim() === '');
const normalizeCandidateFormKey = (key) => key.toLowerCase().replace(/[^a-z0-9]/g, '');
const CANDIDATE_FORM_FIELD_ALIASES = {
  address_line: ['currentAddress'],
  current_address_line: ['currentAddress'],
  permanent_address_line: ['permanentAddress'],
  qualification: ['highestQualification'],
  education_level: ['highestQualification', 'qualification'],
  course_name: ['courseName'],
  degree_name: ['courseName'],
  institution_name: ['institutionName'],
  school_name: ['institutionName'],
  university_name: ['universityName'],
  board_name: ['universityName'],
  year_of_passing: ['yearOfPassing'],
  completion_year: ['yearOfPassing'],
  grade_or_percentage: ['gradeOrPercentage'],
  percentage: ['gradeOrPercentage'],
  cgpa: ['gradeOrPercentage'],
  employer_name: ['employerName', 'currentEmployer'],
  company_name: ['employerName', 'currentEmployer'],
  job_title: ['designation', 'employeeDesignation'],
  employment_start_date: ['startDate', 'joiningDate'],
  employment_end_date: ['endDate'],
};
const candidateFormFallbackRecords = (checkType, candidate) => {
  const type = checkType.toUpperCase();
  if (POLICE_VERIFICATION_FORM_TYPES.has(type)) {
    const records = Array.isArray(candidate.policeVerificationHistory)
      ? candidate.policeVerificationHistory
      : [];
    return records.map((record, index) => ({
      ...record,
      __recordId:
        record.__recordId ||
        record.id ||
        (records.length === 1 ? 'police-1' : `police-${index + 1}`),
    }));
  }
  if (type.includes('ADDRESS')) {
    const addressDetails =
      candidate.addressDetails &&
      typeof candidate.addressDetails === 'object' &&
      !Array.isArray(candidate.addressDetails)
        ? candidate.addressDetails
        : {};
    return [{ ...candidate, ...addressDetails }];
  }
  if (type.includes('EDUCATION')) {
    const records = Array.isArray(candidate.educationHistory) ? candidate.educationHistory : [];
    return (records.length ? records : [candidate]).map(
      (record) => ({ ...candidate, ...record }),
    );
  }
  if (type.includes('EMPLOYMENT')) {
    const records = Array.isArray(candidate.employmentHistory) ? candidate.employmentHistory : [];
    return (records.length ? records : [candidate]).map(
      (record) => ({ ...candidate, ...record }),
    );
  }
  if (type.includes('REFERENCE')) {
    return (Array.isArray(candidate.referenceChecks) ? candidate.referenceChecks : []).map(
      (record) => ({ ...record }),
    );
  }
  return [{ ...candidate }];
};
const fallbackCandidateFormValue = (key, candidateRecord, sourceRecord) => {
  const keys = [key, ...(CANDIDATE_FORM_FIELD_ALIASES[key] || [])];
  for (const candidateKey of keys) {
    if (hasCandidateFormValue(sourceRecord[candidateKey])) return sourceRecord[candidateKey];
    if (hasCandidateFormValue(candidateRecord[candidateKey])) return candidateRecord[candidateKey];
  }
  const normalizedKey = normalizeCandidateFormKey(key);
  for (const record of [sourceRecord, candidateRecord]) {
    const matchedKey = Object.keys(record).find(
      (recordKey) =>
        normalizeCandidateFormKey(recordKey) === normalizedKey &&
        hasCandidateFormValue(record[recordKey]),
    );
    if (matchedKey) return record[matchedKey];
  }
  return undefined;
};
const responsesForCandidateFormSnapshot = (candidate, snapshot, savedResponses) => {
  const responses = { ...(savedResponses || {}) };
  const candidateRecord = Object.fromEntries(
    Object.entries(candidate).filter(([, value]) => value !== undefined),
  );
  for (const form of snapshot.forms || []) {
    const templateCode = form.formKey.slice(form.checkType.length + 1);
    const legacyKey = `${form.checkType}_${templateCode}`;
    const formResponse = {
      ...(responses[legacyKey] && typeof responses[legacyKey] === 'object'
        ? responses[legacyKey]
        : {}),
      ...(responses[form.formKey] && typeof responses[form.formKey] === 'object'
        ? responses[form.formKey]
        : {}),
    };
    const fallbackRecords = candidateFormFallbackRecords(form.checkType, candidate);
    for (const section of form.definition?.sections || []) {
      if (section.enabled === false) continue;
      const current = formResponse[section.id];
      const submittedRecords = section.repeatable
        ? Array.isArray(current)
          ? current.filter((record) => record && typeof record === 'object' && !Array.isArray(record))
          : []
        : [current && typeof current === 'object' && !Array.isArray(current) ? current : {}];
      const recordCount = section.repeatable
        ? Math.max(submittedRecords.length, fallbackRecords.length)
        : 1;
      const mergedRecords = Array.from({ length: recordCount }, (_, index) => {
        const submitted = submittedRecords[index] || {};
        const source = fallbackRecords[index] || fallbackRecords[0] || {};
        const merged = { ...submitted };
        for (const field of section.fields || []) {
          if (field.enabled === false || hasCandidateFormValue(submitted[field.key])) continue;
          const value = fallbackCandidateFormValue(field.key, candidateRecord, source);
          if (value !== undefined) merged[field.key] = value;
        }
        if (
          POLICE_VERIFICATION_FORM_TYPES.has(form.checkType.toUpperCase()) &&
          section.repeatable &&
          !merged.__recordId
        ) {
          merged.__recordId = source.__recordId;
        }
        return merged;
      });
      formResponse[section.id] = section.repeatable
        ? mergedRecords
        : mergedRecords[0] || {};
    }
    responses[form.formKey] = formResponse;
  }
  return responses;
};
const hasMatchingCandidateFormDocument = (
  item,
  form,
  section,
  document,
  record,
  policeRecordScoped,
) => {
  const type = form.checkType.toUpperCase();
  const documentSuffix = `:${section.id}:${document.code}`;
  if (
    type.includes('ADDRESS') &&
    item.documentNumber === addressFormDocumentNumber(document.code)
  ) {
    return (
      item.documentCategory === 'ADDRESS' ||
      ADDRESS_DOCUMENT_TYPES.includes(item.documentType)
    );
  }
  const legacyPrefix = type.includes('EDUCATION')
    ? 'CLIENT_EDUCATION:'
    : type.includes('EMPLOYMENT')
      ? 'CLIENT_EMPLOYMENT:'
      : type.includes('REFERENCE')
        ? 'CLIENT_REFERENCE:'
        : POLICE_VERIFICATION_FORM_TYPES.has(type)
          ? 'CLIENT_POLICE:'
          : null;
  return Boolean(
    legacyPrefix &&
      item.documentRequirementCode?.startsWith(legacyPrefix) &&
      item.documentRequirementCode.endsWith(documentSuffix) &&
      (!policeRecordScoped || item.documentNumber === record.__recordId),
  );
};
const getClientFormSections = (candidateFormConfig, checkType) => {
  const form = candidateFormConfig.dynamicForms?.[checkType];
  return form?.enabled !== false && Array.isArray(form?.definition?.sections)
    ? form.definition.sections.filter((section) => section && section.enabled !== false)
    : [];
};
const getClientPoliceForms = (
  candidateFormConfig,
  selectedChecks = [],
  includeUnselected = false,
) => {
  const policeCheckTypes = [...POLICE_VERIFICATION_FORM_TYPES];
  const selectedPoliceTypes = selectedChecks.filter((type) =>
    POLICE_VERIFICATION_FORM_TYPES.has(type),
  );
  const requestedTypes = selectedPoliceTypes.length
    ? selectedPoliceTypes
    : includeUnselected
      ? policeCheckTypes
      : [];
  const usedFormTypes = new Set();
  return requestedTypes.flatMap((requestedType) => {
    const formType =
      getClientFormSections(candidateFormConfig, requestedType).length > 0
        ? requestedType
        : policeCheckTypes.find(
            (type) =>
              !usedFormTypes.has(type) &&
              getClientFormSections(candidateFormConfig, type).length > 0,
          );
    if (!formType || usedFormTypes.has(formType)) return [];
    usedFormTypes.add(formType);
    return getClientFormSections(candidateFormConfig, formType).map((section) => ({
      checkType: formType,
      section,
    }));
  });
};
const hasFormValue = (value, type) => {
  if (type === 'gps') {
    return (
      value !== null &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      Number.isFinite(value.latitude) &&
      value.latitude >= -90 &&
      value.latitude <= 90 &&
      Number.isFinite(value.longitude) &&
      value.longitude >= -180 &&
      value.longitude <= 180
    );
  }
  return type === 'checkbox'
    ? value === true
    : typeof value === 'string'
      ? value.trim().length > 0
      : value !== null && value !== undefined && value !== '';
};
const conditionMatches = (condition, record, formResponse) => {
  if (!condition) return true;
  let actual = record?.[condition.field];
  if (actual === undefined) {
    for (const sectionResponse of Object.values(formResponse || {})) {
      const records = Array.isArray(sectionResponse) ? sectionResponse : [sectionResponse];
      const matchingRecord = records.find(
        (item) => item && typeof item === 'object' && item[condition.field] !== undefined,
      );
      if (matchingRecord) {
        actual = matchingRecord[condition.field];
        break;
      }
    }
  }
  return actual === condition.equals;
};

const pendingFor = (candidate) => {
  const activeCase = candidate.bgvCases[0];
  const candidateFormConfig = getCandidateFormConfig(candidate);
  const isFresher =
    candidateFormConfig.fresherOptionEnabled &&
    (Array.isArray(candidate.employmentHistory) ? candidate.employmentHistory : []).some(
      (record) => record?.isCurrent === true && record.isFresher === true,
    );
  const existingDocuments = [
    ...(candidate.documents || []),
    ...(activeCase?.checks || []).flatMap((check) => check.documents || []),
  ];
  const consentComplete = Boolean(
    [...(activeCase?.consents || []), ...(candidate.consents || [])].some(
      (consent) =>
        consent.consentType === 'BGV_CONSENT' && consent.consentGiven && !consent.revokedAt,
    ),
  );
  const formLocked = isPortalLocked(candidate);
  const uploadsLocked = areUploadsLocked(candidate);
  const pending = [];
  const formSnapshot = activeCase?.formConfigSnapshot;
  if (formSnapshot && Array.isArray(formSnapshot.forms)) {
    const responses = responsesForCandidateFormSnapshot(
      candidate,
      formSnapshot,
      activeCase.formSubmission?.responses || {},
    );
    for (const form of formSnapshot.forms) {
      const formResponse = responses[form.formKey] || {};
      for (const section of form.definition?.sections || []) {
        if (section.enabled === false) continue;
        const sectionResponse = formResponse[section.id];
        const records = section.repeatable
          ? Array.isArray(sectionResponse)
            ? sectionResponse
            : []
          : sectionResponse && typeof sectionResponse === 'object'
            ? [sectionResponse]
            : [{}];
        const minimum = section.repeatable ? section.minItems ?? 0 : 1;
        if (section.repeatable && records.length < minimum) {
          pending.push({
            key: `dynamic-section:${form.formKey}:${section.id}`,
            label: `Add information for ${section.label}`,
            type: 'profile',
          });
        }
        records.forEach((record, recordIndex) => {
          for (const field of section.fields || []) {
            if (
              field.enabled === false ||
              !field.required ||
              !conditionMatches(field.visibleWhen, record, formResponse)
            ) {
              continue;
            }
            if (!hasFormValue(record?.[field.key], field.type)) {
              pending.push({
                key: `dynamic-field:${form.formKey}:${section.id}:${field.key}:${recordIndex}`,
                label: `Complete ${field.label}`,
                type: 'profile',
              });
            }
          }
          if (
            POLICE_VERIFICATION_FORM_TYPES.has(form.checkType) &&
            typeof record?.duration_from === 'string' &&
            typeof record?.duration_to === 'string' &&
            record.duration_from &&
            record.duration_to &&
            record.duration_to < record.duration_from
          ) {
            pending.push({
              key: `dynamic-police-duration:${form.formKey}:${section.id}:${recordIndex}`,
              label: `The duration end date for police verification address ${recordIndex + 1} must be on or after the start date`,
              type: 'profile',
            });
          }
        });
        for (const document of section.documents || []) {
          if (document.enabled === false || !document.required) continue;
          const requirementCode = getDynamicRequirementCode(form, section, document);
          const policeRecordScoped = POLICE_VERIFICATION_FORM_TYPES.has(form.checkType) &&
            section.repeatable === true;
          const documentRecords = policeRecordScoped ? records : [records[0] || {}];
          documentRecords.forEach((record, recordIndex) => {
            if (!conditionMatches(document.visibleWhen, record, formResponse)) return;
            const documentNumber = policeRecordScoped ? record.__recordId : undefined;
            if (
              !existingDocuments.some(
                (item) =>
                  (item.caseId === activeCase.id &&
                    item.documentRequirementCode === requirementCode &&
                    (!policeRecordScoped || item.documentNumber === documentNumber)) ||
                  hasMatchingCandidateFormDocument(
                    item,
                    form,
                    section,
                    document,
                    record,
                    policeRecordScoped,
                  ),
              )
            ) {
              pending.push({
                key: policeRecordScoped
                  ? `dynamic-document:${requirementCode}:${documentNumber || recordIndex}`
                  : `dynamic-document:${requirementCode}`,
                label: policeRecordScoped
                  ? `Upload ${document.label} for police verification address ${recordIndex + 1}`
                  : `Upload ${document.label}`,
                type: 'document',
                requirementCode,
                ...(policeRecordScoped ? { documentNumber } : {}),
                checkType: form.checkType,
                documentLabel: document.label,
              });
            }
          });
        }
      }
    }
    const profileComplete = !pending.some((item) => item.type === 'profile');
    const consentReady =
      !consentComplete &&
      pending.length === 0 &&
      !['COMPLETED', 'CANCELLED'].includes(activeCase.status);
    if (!consentComplete) {
      pending.push({
        key: 'consent',
        label: 'Review and submit your candidate form',
        type: 'consent',
      });
    }
    return {
      activeCase,
      pending,
      consentComplete,
      consentReady,
      formLocked,
      uploadsLocked,
      profileComplete,
    };
  }
  for (const check of activeCase?.checks || []) {
    if (DOCUMENT_TYPES.has(check.type) && !IDENTITY_DOCUMENT_TYPES.has(check.type)) {
      const uploaded = [...(candidate.documents || []), ...(check.documents || [])];
      if (!uploaded.some((document) => document.documentType === check.type)) {
        pending.push({
          key: `document-${check.id}`,
          label: `Upload documents for ${check.type.replaceAll('_', ' ').toLowerCase()}`,
          type: 'document',
          documentType: check.type,
          ...(ADDRESS_DOCUMENT_TYPES.includes(check.type) ? { category: 'ADDRESS' } : {}),
        });
      }
    }
  }

  for (const field of IDENTITY_FIELDS) {
    const config = candidateFormConfig[field.key];
    if (candidateFormConfig.sections.identity.enabled && config.required && !candidate[field.key]) {
      pending.push({
        key: `field-${field.key}`,
        label: `Provide your ${field.label} number`,
        type: 'profile',
      });
    }
    if (
      candidateFormConfig.sections.identity.enabled &&
      config.enabled &&
      config.documentRequired &&
      !existingDocuments.some(
        (document) => document.documentType === field.documentType,
      ) &&
      !pending.some((item) => item.documentType === field.documentType)
    ) {
      pending.push({
        key: `document-${field.documentType}`,
        label: `Upload your ${field.label} document`,
        type: 'document',
        documentType: field.documentType,
      });
    }
  }

  const addressConfig = candidateFormConfig.address;
  const requiredFields = candidateFormConfig.fields;
  const requiredProfileFields = [
    ['phone', 'phone', 'mobile number', 'details'],
    ['dateOfBirth', 'dateOfBirth', 'date of birth', 'details'],
    ['gender', 'gender', 'gender', 'details'],
    ['candidateNotes', 'candidateNotes', 'notes for the verification team', 'details'],
    ['fatherName', 'fatherName', "father's name", 'family'],
    ['motherName', 'motherName', "mother's name", 'family'],
    ['maritalStatus', 'maritalStatus', 'marital status', 'family'],
    ['spouseName', 'spouseName', 'husband / spouse name', 'family'],
    ['childrenCount', 'childrenCount', 'number of children', 'family'],
  ];
  for (const [configKey, candidateKey, label, section] of requiredProfileFields) {
    if (!requiredFields[configKey]?.required || !candidateFormConfig.sections[section]?.enabled)
      continue;
    if (configKey === 'spouseName' && candidate.maritalStatus !== 'MARRIED') continue;
    const value = candidate[candidateKey];
    if (value === null || value === undefined || value === '') {
      pending.push({
        key: `field-${candidateKey}`,
        label: `Provide your ${label}`,
        type: 'profile',
        category: section === 'family' ? 'FAMILY' : 'DETAILS',
      });
    }
  }
  if (candidateFormConfig.sections.address.enabled) {
    const enabledAddressDocumentTypes = addressConfig.documents
      .filter((document) => document.enabled)
      .map((document) => document.type);
    const addressDetails =
      candidate.addressDetails && typeof candidate.addressDetails === 'object'
        ? { ...candidate.addressDetails }
        : {};
    if (
      !addressValueIsPresent(addressDetails.current_address_line, 'text') &&
      candidate.currentAddress
    ) {
      addressDetails.current_address_line = candidate.currentAddress;
    }
    if (
      !addressValueIsPresent(addressDetails.permanent_address_line, 'text') &&
      candidate.permanentAddress
    ) {
      addressDetails.permanent_address_line = candidate.permanentAddress;
    }
    const sameAsCurrent = addressSameAsCurrent(candidate, addressDetails);
    for (const section of addressDefinitionSections(candidateFormConfig)) {
      for (const field of section.fields || []) {
        if (
          field.enabled === false ||
          !isAddressItemEnabled(field.key, addressConfig, sameAsCurrent) ||
          !field.required ||
          !addressConditionMatches(
            field.visibleWhen,
            addressDetails,
            candidateFormConfig,
            candidate,
          ) ||
          addressValueIsPresent(addressDetails[field.key], field.type)
        )
          continue;
        pending.push({
          key: `address-detail-${field.key}`,
          label: `Provide your ${String(field.label || field.key).toLowerCase()}`,
          type: 'profile',
          category: 'ADDRESS',
        });
      }
    }
    for (const section of addressDefinitionSections(candidateFormConfig)) {
      for (const document of section.documents || []) {
        if (
          document.enabled === false ||
          !isAddressItemEnabled(document.code, addressConfig, sameAsCurrent) ||
          !document.required ||
          !addressConditionMatches(
            document.visibleWhen,
            addressDetails,
            candidateFormConfig,
            candidate,
          )
        )
          continue;
        const documentNumber = addressFormDocumentNumber(document.code);
        if (
          existingDocuments.some(
            (item) =>
              item.documentNumber === documentNumber &&
              enabledAddressDocumentTypes.includes(item.documentType),
          )
        )
          continue;
        pending.push({
          key: `address-form-document-${document.code}`,
          label: `Upload your ${String(document.label || document.code).toLowerCase()}`,
          type: 'document',
          documentType: enabledAddressDocumentTypes[0],
          category: 'ADDRESS',
        });
      }
    }
    for (const location of addressConfig.verificationLocations || []) {
      if (location === 'permanent' && sameAsCurrent) continue;
      const documentNumber = `${ADDRESS_VERIFICATION_DOCUMENT_PREFIX}${location}`;
      if (
        !existingDocuments.some(
          (item) =>
            item.documentNumber === documentNumber &&
            enabledAddressDocumentTypes.includes(item.documentType),
        )
      ) {
        pending.push({
          key: `address-verification-${location}`,
          label: `Upload address proof for ${location} address`,
          type: 'document',
          documentType: enabledAddressDocumentTypes[0],
          category: 'ADDRESS',
        });
      }
    }
    for (const document of addressConfig.documents) {
      if (!document.enabled || !document.required) continue;
      if (!existingDocuments.some((item) => item.documentType === document.type)) {
        pending.push({
          key: `address-document-${document.type}`,
          label: `Upload your ${document.type.replaceAll('_', ' ').toLowerCase()}`,
          type: 'document',
          documentType: document.type,
          category: 'ADDRESS',
        });
      }
    }
    if (
      addressConfig.requireAnyDocument &&
      enabledAddressDocumentTypes.length > 0 &&
      !existingDocuments.some((item) => enabledAddressDocumentTypes.includes(item.documentType))
    ) {
      pending.push({
        key: 'address-document-any',
        label: 'Upload at least one enabled address document',
        type: 'document',
        documentType: enabledAddressDocumentTypes[0],
        category: 'ADDRESS',
      });
    }
  }

  if (
    !isFresher &&
    (candidateFormConfig.sections.reference.enabled ||
      getClientFormSections(candidateFormConfig, 'REFERENCE').length > 0)
  ) {
    const referenceSections = getClientFormSections(candidateFormConfig, 'REFERENCE');
    if (referenceSections.length > 0) {
      const references = Array.isArray(candidate.referenceChecks) ? candidate.referenceChecks : [];
      for (const section of referenceSections) {
        const records = section.repeatable ? references : references.slice(0, 1);
        const minimum = section.repeatable ? section.minItems ?? 0 : 1;
        if (records.length < minimum) {
          pending.push({
            key: `client-reference-section:${section.id}`,
            label: `Add information for ${section.label || 'the professional reference'}`,
            type: 'profile',
            category: 'REFERENCE',
          });
        }
        records.forEach((record, recordIndex) => {
          for (const field of section.fields || []) {
            if (
              field.enabled === false ||
              !field.required ||
              !conditionMatches(field.visibleWhen, record, {})
            ) {
              continue;
            }
            if (!hasFormValue(record?.[field.key], field.type)) {
              pending.push({
                key: `client-reference-field:${section.id}:${field.key}:${recordIndex}`,
                label: `Complete ${field.label || field.key}`,
                type: 'profile',
                category: 'REFERENCE',
              });
            }
          }
        });
        for (const document of section.documents || []) {
          if (
            document.enabled === false ||
            !document.required ||
            !conditionMatches(document.visibleWhen, references[0], {})
          ) {
            continue;
          }
          const requirementCode = getClientReferenceRequirementCode(section, document);
          if (
            !existingDocuments.some(
              (item) => item.documentRequirementCode === requirementCode,
            )
          ) {
            pending.push({
              key: `client-reference-document:${requirementCode}`,
              label: `Upload ${document.label || 'the required reference document'}`,
              type: 'document',
              requirementCode,
              category: 'REFERENCE',
            });
          }
        }
      }
    }
  }

  const selectedChecks = activeCase?.checks?.map((check) => check.type) || [];
  const employmentRequested =
    !activeCase ||
    selectedChecks.length === 0 ||
    selectedChecks.some((type) => CHECKS_FOR_FORM_CATEGORY.EMPLOYMENT.has(type));
  if (candidateFormConfig.sections.employment.enabled && employmentRequested) {
    const dynamicEmploymentSections = getClientFormSections(candidateFormConfig, 'EMPLOYMENT');
    const storedEmploymentHistory = Array.isArray(candidate.employmentHistory)
      ? candidate.employmentHistory
      : [];
    if (dynamicEmploymentSections.length > 0) {
      const currentStatusFields = dynamicEmploymentSections
        .flatMap((section) => section.fields || [])
        .filter((field) => ['currently_employed', 'currentlyEmployed'].includes(field.key));
      const records = storedEmploymentHistory
        .filter((record) => record && record.isFresher !== true)
        .map((record, index) => {
          const currentRecordId =
            typeof record.id === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(record.id)
              ? record.id
              : CURRENT_EMPLOYMENT_RECORD_ID;
          const normalized = {
            ...record,
            id: record.isCurrent === true
              ? currentRecordId
              : employmentHistoryRecordId(record, index),
          };
          const aliases = {
            employer_name: 'employerName',
            job_title: 'designation',
            employment_start_date: 'startDate',
            employment_end_date: 'endDate',
          };
          for (const [fieldKey, legacyKey] of Object.entries(aliases)) {
            if (
              normalized[fieldKey] === undefined &&
              normalized[legacyKey] !== undefined
            ) {
              normalized[fieldKey] = normalized[legacyKey];
            }
          }
          for (const field of currentStatusFields) {
            if (normalized[field.key] === undefined) {
              normalized[field.key] = record.isCurrent === true ? 'Yes' : 'No';
            }
          }
          return normalized;
        });
      const visibleRecords = records.filter((record) => {
        const isCurrentRecord = currentStatusFields.length
          ? currentStatusFields.some((field) => record[field.key] === 'Yes' || record[field.key] === true)
          : record.isCurrent === true;
        return isCurrentRecord
          ? candidateFormConfig.currentEmploymentEnabled
          : candidateFormConfig.pastEmploymentEnabled;
      });
      const documents = candidate.documents || [];
      const recordsWithDetails = visibleRecords.filter(
        (record) =>
          dynamicEmploymentSections.some((section) =>
            (section.fields || []).some(
              (field) =>
                !['currently_employed', 'currentlyEmployed'].includes(field.key) &&
                field.enabled !== false &&
                hasFormValue(record[field.key], field.type),
            ),
          ) || documents.some((document) => document.documentNumber === record.id),
      );
      for (const section of dynamicEmploymentSections) {
        const minimum = section.repeatable === true ? Math.max(0, section.minItems ?? 0) : 1;
        const maximum = section.repeatable === true ? Math.max(minimum, section.maxItems ?? 10) : 1;
        if (!isFresher && (candidateFormConfig.currentEmploymentEnabled || candidateFormConfig.pastEmploymentEnabled)) {
          if (recordsWithDetails.length < minimum) {
            pending.push({
              key: `client-employment-section:${section.id}`,
              label: `Add at least ${minimum} employer record${minimum === 1 ? '' : 's'} for ${section.label || 'employment history'}`,
              type: 'profile',
              category: 'EMPLOYMENT',
            });
          }
          if (recordsWithDetails.length > maximum) {
            pending.push({
              key: `client-employment-limit:${section.id}`,
              label: `Remove employer records so no more than ${maximum} remain`,
              type: 'profile',
              category: 'EMPLOYMENT',
            });
          }
        }
        recordsWithDetails.forEach((record, index) => {
          for (const field of section.fields || []) {
            if (
              field.enabled === false ||
              !field.required ||
              (!candidateFormConfig.currentEmploymentEnabled &&
                ['currently_employed', 'currentlyEmployed'].includes(field.key)) ||
              !conditionMatches(field.visibleWhen, record, {})
            ) {
              continue;
            }
            if (!hasFormValue(record?.[field.key], field.type)) {
              pending.push({
                key: `client-employment-field:${section.id}:${field.key}:${index}`,
                label: `Provide ${field.label || field.key} for employer ${index + 1}`,
                type: 'profile',
                category: 'EMPLOYMENT',
              });
            }
          }
        });
        for (const document of section.documents || []) {
          if (document.enabled === false || !document.required) continue;
          const requirementCode = getClientEmploymentRequirementCode(section, document);
          recordsWithDetails.forEach((record, recordIndex) => {
            if (!conditionMatches(document.visibleWhen, record, {})) return;
            if (
              !documents.some(
                (item) =>
                  item.documentRequirementCode === requirementCode &&
                  item.documentNumber === record.id,
              )
            ) {
              pending.push({
                key: `client-employment-document:${requirementCode}:${record.id}`,
                label: `Upload ${document.label || 'the required employment document'} for employer ${recordIndex + 1}`,
                type: 'document',
                requirementCode,
                documentNumber: record.id,
                category: 'EMPLOYMENT',
              });
            }
          });
        }
      }
    } else {
    const savedPastEmploymentRecords = storedEmploymentHistory.filter(
      (record) =>
        candidateFormConfig.pastEmploymentEnabled &&
        record &&
        record.isCurrent !== true &&
        hasEmploymentHistoryDetails(record),
    );
    if (
      candidateFormConfig.pastEmploymentEnabled &&
      savedPastEmploymentRecords.length > candidateFormConfig.maxPastEmploymentRecords
    ) {
      pending.push({
        key: 'employment-past-limit',
        label: `Remove past employer records so no more than ${candidateFormConfig.maxPastEmploymentRecords} remain`,
        type: 'profile',
        category: 'EMPLOYMENT',
      });
    }
    const currentEmploymentValues = {
      employerName: candidate.currentEmployer,
      employeeId: candidate.employeeId,
      designation: candidate.employeeDesignation,
      department: candidate.employeeDepartment,
      employmentType: candidate.employmentType,
      startDate: candidate.joiningDate,
      workLocation: candidate.workLocation,
      employerHrName: candidate.employerHrName,
      employerHrPhone: candidate.employerHrPhone,
      employerHrEmail: candidate.employerHrEmail,
    };
    if (candidateFormConfig.currentEmploymentEnabled && !isFresher) {
      for (const [field, value] of Object.entries(currentEmploymentValues)) {
        if (
          candidateFormConfig.employmentFieldRequirements.current[field] &&
          (value === null || value === undefined || value === '')
        ) {
          pending.push({
            key: `field-current-employment-${field}`,
            label: `Provide your current employer ${field.replaceAll(/([A-Z])/g, ' $1').toLowerCase()}`,
            type: 'profile',
            category: 'EMPLOYMENT',
          });
        }
      }
    }
    storedEmploymentHistory
      .filter(
        (record) =>
          candidateFormConfig.pastEmploymentEnabled &&
          !isFresher &&
          record &&
          record.isCurrent !== true &&
          hasEmploymentHistoryDetails(record),
      )
      .forEach((record, index) => {
        for (const [field, value] of Object.entries(record)) {
          if (
            field === 'isCurrent' ||
            field === 'id' ||
            !candidateFormConfig.employmentFieldRequirements.past[field] ||
            (value !== null && value !== undefined && value !== '')
          )
            continue;
          pending.push({
            key: `field-past-employment-${index}-${field}`,
            label: `Provide ${field.replaceAll(/([A-Z])/g, ' $1').toLowerCase()} for past employer ${index + 1}`,
            type: 'profile',
            category: 'EMPLOYMENT',
          });
        }
      });
    const requiredEmploymentDocumentTypes = isFresher
      ? []
      : candidateFormConfig.employmentDocuments
          .filter((document) => document.enabled && document.required)
          .map((document) => document.type);
    const enabledEmploymentDocumentTypes = isFresher
      ? []
      : candidateFormConfig.employmentDocuments
          .filter((document) => document.enabled)
          .map((document) => document.type);
    if (
      requiredEmploymentDocumentTypes.length > 0 ||
      (candidateFormConfig.requireEmploymentDocumentPerEmployer &&
        enabledEmploymentDocumentTypes.length > 0)
    ) {
      const employmentDocuments = candidate.documents || [];
      const pastEmployerRecords = storedEmploymentHistory
        .filter(
          (record) =>
            candidateFormConfig.pastEmploymentEnabled && record && record.isCurrent !== true,
        )
        .map((record, index) => ({ ...record, id: employmentHistoryRecordId(record, index) }))
        .filter(
          (record) =>
            hasEmploymentHistoryDetails(record) ||
            employmentDocuments.some((document) => document.documentNumber === record.id),
        );
      const includeCurrentEmployer =
        candidateFormConfig.currentEmploymentEnabled &&
        candidateFormConfig.includeCurrentEmployerInDocumentRequirements;
      const employerRecords = includeCurrentEmployer
        ? [
            {
              id: CURRENT_EMPLOYMENT_RECORD_ID,
              employerName: candidate.currentEmployer,
              isCurrent: true,
            },
            ...pastEmployerRecords,
          ].slice(0, candidateFormConfig.requiredEmploymentEmployerCount)
        : pastEmployerRecords.slice(0, candidateFormConfig.requiredEmploymentEmployerCount);
      for (const employer of employerRecords) {
        const employerLabel =
          employer.employerName ||
          (employer.isCurrent ? 'your current employer' : 'this past employer');
        for (const documentType of requiredEmploymentDocumentTypes) {
          const uploaded = employmentDocuments.some(
            (document) =>
              document.documentType === documentType &&
              (document.documentNumber === employer.id ||
                (employer.id === CURRENT_EMPLOYMENT_RECORD_ID && !document.documentNumber)),
          );
          if (!uploaded) {
            pending.push({
              key: `employment-document-${employer.id}-${documentType}`,
              label: `Upload ${documentType.replaceAll('_', ' ').toLowerCase()} for ${employerLabel}`,
              type: 'document',
              documentType,
              employerId: employer.id,
              category: 'EMPLOYMENT',
            });
          }
        }
        if (
          candidateFormConfig.requireEmploymentDocumentPerEmployer &&
          !employmentDocuments.some(
            (document) =>
              enabledEmploymentDocumentTypes.includes(document.documentType) &&
              (document.documentNumber === employer.id ||
                (employer.id === CURRENT_EMPLOYMENT_RECORD_ID && !document.documentNumber)),
          )
        ) {
          pending.push({
            key: `employment-document-any-${employer.id}`,
            label: `Upload at least one enabled employment document for ${employerLabel}`,
            type: 'document',
            documentType: enabledEmploymentDocumentTypes[0],
            employerId: employer.id,
            category: 'EMPLOYMENT',
          });
        }
      }
    }
    }
  }

  if (candidateFormConfig.sections.employment.enabled) {
    const dynamicEmploymentSections = getClientFormSections(candidateFormConfig, 'EMPLOYMENT');
    if (dynamicEmploymentSections.length === 0) {
    const storedEmploymentHistory = Array.isArray(candidate.employmentHistory)
      ? candidate.employmentHistory
      : [];
    const isFresher =
      candidateFormConfig.fresherOptionEnabled &&
      storedEmploymentHistory.some(
        (record) => record?.isCurrent === true && record.isFresher === true,
      );
    const pastEmployerCount = storedEmploymentHistory.filter(
      (record) =>
        candidateFormConfig.pastEmploymentEnabled &&
        record &&
        record.isCurrent !== true &&
        typeof record.employerName === 'string' &&
        record.employerName.trim() !== '',
    ).length;
    if (
      candidateFormConfig.pastEmploymentEnabled &&
      !isFresher &&
      pastEmployerCount < candidateFormConfig.minPastEmploymentRecords
    ) {
      pending.push({
        key: 'employment-past-required',
        label: `Add at least ${candidateFormConfig.minPastEmploymentRecords} past employer${candidateFormConfig.minPastEmploymentRecords === 1 ? '' : 's'}${candidateFormConfig.fresherOptionEnabled ? ' or select that you are a fresher' : ''}`,
        type: 'profile',
        category: 'EMPLOYMENT',
      });
    }
    }
  }

  if (candidateFormConfig.sections.education.enabled) {
    const dynamicEducationSections = getClientFormSections(candidateFormConfig, 'EDUCATION');
    const storedEducationHistory = Array.isArray(candidate.educationHistory)
      ? candidate.educationHistory
      : [];
    const legacyEducation = [
      candidate.highestQualification,
      candidate.courseName,
      candidate.institutionName,
      candidate.universityName,
      candidate.yearOfPassing,
      candidate.gradeOrPercentage,
    ].some(Boolean)
      ? [
          {
            qualification: candidate.highestQualification,
            courseName: candidate.courseName,
            institutionName: candidate.institutionName,
            universityName: candidate.universityName,
            yearOfPassing: candidate.yearOfPassing,
            gradeOrPercentage: candidate.gradeOrPercentage,
          },
        ]
      : [];
    const educationRecords = storedEducationHistory.length
      ? storedEducationHistory
      : legacyEducation.map((record) => {
          if (dynamicEducationSections.length === 0) return record;
          const mapped = { ...record };
          for (const section of dynamicEducationSections) {
            for (const field of section.fields || []) {
              const aliasKey = Object.entries(EDUCATION_FIELD_ALIASES).find(([, aliases]) =>
                aliases.includes(field.key),
              )?.[0];
              if (aliasKey && !mapped[field.key]) mapped[field.key] = mapped[aliasKey] || null;
            }
          }
          return mapped;
        });
    if (dynamicEducationSections.length > 0) {
      for (const section of dynamicEducationSections) {
        const records = section.repeatable ? educationRecords : educationRecords.slice(0, 1);
        const minimum = section.repeatable ? section.minItems ?? 0 : 1;
        if (records.length < minimum) {
          pending.push({
            key: `client-education-section:${section.id}`,
            label: `Add information for ${section.label || 'your education'}`,
            type: 'profile',
            category: 'EDUCATION',
          });
        }
        records.forEach((record, index) => {
          for (const field of section.fields || []) {
            if (
              field.enabled === false ||
              !field.required ||
              !conditionMatches(field.visibleWhen, record, {})
            ) {
              continue;
            }
            if (!hasFormValue(record?.[field.key], field.type)) {
              pending.push({
                key: `client-education-field:${section.id}:${field.key}:${index}`,
                label: `Provide ${field.label || field.key} for education record ${index + 1}`,
                type: 'profile',
                category: 'EDUCATION',
              });
            }
          }
        });
        for (const document of section.documents || []) {
          if (document.enabled === false || !document.required) continue;
          const requirementCode = getClientEducationRequirementCode(section, document);
          const recordsForDocument = educationRecords.length
            ? section.repeatable
              ? educationRecords
              : educationRecords.slice(0, 1)
            : [null];
          recordsForDocument.forEach((record, recordIndex) => {
            if (!conditionMatches(document.visibleWhen, record, {})) return;
            if (
              !existingDocuments.some(
                (item) =>
                  item.documentRequirementCode === requirementCode &&
                  (record
                    ? item.documentNumber === record.id
                    : Boolean(item.documentNumber)),
              )
            ) {
              pending.push({
                key: `client-education-document:${requirementCode}:${record?.id || recordIndex}`,
                label: `Upload ${document.label || 'the required education document'}${
                  record ? ` for education record ${recordIndex + 1}` : ''
                }`,
                type: 'document',
                requirementCode,
                ...(record?.id ? { documentNumber: record.id } : {}),
                category: 'EDUCATION',
              });
            }
          });
        }
      }
    } else {
    const requiredEducationDocuments = candidateFormConfig.educationDocuments.filter(
      (document) => document.enabled && document.required,
    );
    if (requiredEducationDocuments.length && educationRecords.length === 0) {
      for (const document of requiredEducationDocuments) {
        pending.push({
          key: `education-document-record-${document.type}`,
          label: `Add an education record and upload your ${document.label}`,
          type: 'document',
          documentType: document.type,
          category: 'EDUCATION',
        });
      }
    }
    educationRecords.forEach((record, index) => {
      for (const document of requiredEducationDocuments) {
        const recordId = record.id || (educationRecords.length === 1 ? 'legacy-education' : null);
        const uploaded = existingDocuments.some(
          (item) =>
            item.documentType === document.type &&
            (item.documentNumber === recordId ||
              (!item.documentNumber && educationRecords.length === 1)),
        );
        if (!uploaded) {
          pending.push({
            key: `education-document-${index}-${document.type}`,
            label: `Upload your ${document.label} for education record ${index + 1}`,
            type: 'document',
            documentType: document.type,
            category: 'EDUCATION',
          });
        }
      }
    });
    const requiredEducationFields = Object.entries(candidateFormConfig.educationFields || {}).filter(
      ([, field]) => field.enabled && field.required,
    );
    if (requiredEducationFields.length && educationRecords.length === 0) {
      pending.push({
        key: 'field-education-record',
        label: 'Add at least one education record',
        type: 'profile',
        category: 'EDUCATION',
      });
    }
    educationRecords.forEach((record, index) => {
      for (const [fieldKey, field] of requiredEducationFields) {
        if (!String(record[fieldKey] ?? '').trim()) {
          pending.push({
            key: `field-education-${index}-${fieldKey}`,
            label: `Provide ${field.label} for education record ${index + 1}`,
            type: 'profile',
            category: 'EDUCATION',
          });
        }
      }
    });
    }
  }

  const activePoliceChecks = activeCase?.checks?.map((check) => check.type) || [];
  const snapshotPoliceFormTypes = new Set(
    (formSnapshot?.forms || [])
      .filter((form) => POLICE_VERIFICATION_FORM_TYPES.has(form.checkType))
      .map((form) => form.checkType),
  );
  const policeForms = getClientPoliceForms(
    candidateFormConfig,
    activePoliceChecks,
    !activeCase,
  ).filter(({ checkType }) => !snapshotPoliceFormTypes.has(checkType));
  if (policeForms.length > 0) {
    const storedPoliceRecords = Array.isArray(candidate.policeVerificationHistory)
      ? candidate.policeVerificationHistory
      : [];
    const policeDocuments = existingDocuments.filter((document) =>
      document.documentRequirementCode?.startsWith('CLIENT_POLICE:'),
    );
    for (const { checkType, section } of policeForms) {
      const recordsWithDetails = storedPoliceRecords
        .filter((record) => record && typeof record === 'object')
        .map((record, index) => ({
          ...record,
          id: policeVerificationRecordId(record, index),
        }))
        .filter(
          (record) =>
            (section.fields || []).some(
              (field) =>
                field.enabled !== false &&
                hasFormValue(record[field.key], field.type),
            ) ||
            policeDocuments.some((document) => document.documentNumber === record.id),
        );
      const minimum = section.repeatable === true ? section.minItems ?? 0 : 1;
      const maximum = section.repeatable === true ? section.maxItems ?? 10 : 1;
      if (recordsWithDetails.length < minimum) {
        pending.push({
          key: `client-police-section:${checkType}:${section.id}`,
          label: `Add at least ${minimum} police verification record${minimum === 1 ? '' : 's'} for ${section.label || 'police verification'}`,
          type: 'profile',
          category: 'POLICE_VERIFICATION',
        });
      }
      if (recordsWithDetails.length > maximum) {
        pending.push({
          key: `client-police-limit:${checkType}:${section.id}`,
          label: `Remove police verification records so no more than ${maximum} remain`,
          type: 'profile',
          category: 'POLICE_VERIFICATION',
        });
      }
      recordsWithDetails.forEach((record, recordIndex) => {
        for (const field of section.fields || []) {
          if (
            field.enabled === false ||
            !field.required ||
            !conditionMatches(field.visibleWhen, record, {})
          ) {
            continue;
          }
          if (!hasFormValue(record[field.key], field.type)) {
            pending.push({
              key: `client-police-field:${checkType}:${section.id}:${field.key}:${recordIndex}`,
              label: `Provide ${field.label || field.key} for police verification address ${recordIndex + 1}`,
              type: 'profile',
              category: 'POLICE_VERIFICATION',
            });
          }
        }
        const from = record.duration_from;
        const to = record.duration_to;
        if (
          typeof from === 'string' &&
          typeof to === 'string' &&
          from &&
          to &&
          to < from
        ) {
          pending.push({
            key: `client-police-duration:${checkType}:${section.id}:${record.id}`,
            label: `The duration end date for police verification address ${recordIndex + 1} must be on or after the start date`,
            type: 'profile',
            category: 'POLICE_VERIFICATION',
          });
        }
        for (const document of section.documents || []) {
          if (
            document.enabled === false ||
            !document.required ||
            !conditionMatches(document.visibleWhen, record, {})
          ) {
            continue;
          }
          const requirementCode = getClientPoliceRequirementCode(
            checkType,
            section,
            document,
          );
          if (
            !policeDocuments.some(
              (item) =>
                item.documentRequirementCode === requirementCode &&
                item.documentNumber === record.id,
            )
          ) {
            pending.push({
              key: `client-police-document:${requirementCode}:${record.id}`,
              label: `Upload ${document.label || 'the required police verification document'} for address ${recordIndex + 1}`,
              type: 'document',
              requirementCode,
              documentNumber: record.id,
              category: 'POLICE_VERIFICATION',
            });
          }
        }
      });
    }
  }

  for (const form of candidateFormConfig.customForms) {
    if (!isCustomFormEnabled(form, candidateFormConfig, activeCase) || !form.required) continue;
    const uploaded = existingDocuments.some(
      (document) => document.documentNumber === `CUSTOM_FORM:${form.id}`,
    );
    if (!uploaded) {
      pending.push({
        key: `custom-form-${form.id}`,
        label: `Complete and upload ${form.name}`,
        type: 'document',
        customFormId: form.id,
        category: form.category,
      });
    }
  }

  const hasCandidateName =
    Boolean(
      typeof candidate.firstName === 'string' &&
        candidate.firstName.trim() &&
        typeof candidate.lastName === 'string' &&
        candidate.lastName.trim(),
    ) || Boolean(typeof candidate.fullName === 'string' && candidate.fullName.trim());
  const profileComplete =
    hasCandidateName &&
    typeof candidate.email === 'string' &&
    Boolean(candidate.email.trim()) &&
    !pending.some((item) => item.type === 'profile');
  const requiredDocumentsComplete = !pending.some((item) => item.type === 'document');
  if (!profileComplete && !pending.some((item) => item.type === 'profile'))
    pending.push({ key: 'profile', label: 'Review and complete your details', type: 'profile' });
  const consentReady =
    !consentComplete &&
    profileComplete &&
    requiredDocumentsComplete &&
    (!activeCase || !['COMPLETED', 'CANCELLED'].includes(activeCase.status));
  if (!consentComplete)
    pending.push({
      key: 'consent',
      label: 'Give background verification consent',
      type: 'consent',
    });
  return {
    activeCase,
    pending,
    consentComplete,
    consentReady,
    formLocked,
    uploadsLocked,
    profileComplete,
  };
};

const getCandidateIntakeStatus = (candidate) => {
  const latestCase = candidate.bgvCases?.[0];
  if (latestCase?.status === 'COMPLETED') return 'COMPLETED';
  if (latestCase?.status === 'CANCELLED') return 'CANCELLED';
  if (latestCase) {
    return candidate.status === 'ON_HOLD' || latestCase.status === 'ON_HOLD'
      ? 'ON_HOLD'
      : 'VERIFICATION_IN_PROGRESS';
  }
  if (candidate.status === 'COMPLETED') return 'IN_PROGRESS';
  if (
    ['INVITED', 'IN_PROGRESS', 'DETAILS_SUBMITTED'].includes(candidate.status) &&
    pendingFor(candidate).pending.length === 0
  ) {
    return 'DETAILS_SUBMITTED';
  }
  return candidate.status === 'DETAILS_SUBMITTED' ? 'IN_PROGRESS' : candidate.status;
};

const syncCandidateIntakeStatus = async (candidateId, currentStatus) => {
  if (!['PENDING', 'INVITED', 'IN_PROGRESS', 'DETAILS_SUBMITTED'].includes(currentStatus)) return;
  const candidate = await prisma.candidate.findUnique({
    where: { id: candidateId },
    include: {
      client: { select: { candidateFormConfig: true } },
      subclient: { select: { candidateFormConfig: true } },
      documents: true,
      consents: {
        where: { consentType: 'BGV_CONSENT' },
        orderBy: { createdAt: 'desc' },
      },
      bgvCases: {
        orderBy: { createdAt: 'desc' },
        take: 1,
        include: { checks: { include: { documents: true } }, consents: true },
      },
    },
  });
  if (!candidate) throw new NotFoundError('Candidate not found');
  if (candidate.bgvCases.length > 0) return;
  const status = pendingFor(candidate).pending.length === 0 ? 'DETAILS_SUBMITTED' : 'IN_PROGRESS';
  if (status !== candidate.status) {
    await prisma.candidate.update({ where: { id: candidateId }, data: { status } });
  }
};

const toDto = (invitation) => {
  const candidate = invitation.candidate;
  const candidateFormConfig = getCandidateFormConfig(candidate);
  const {
    activeCase,
    pending,
    consentComplete,
    consentReady,
    formLocked,
    uploadsLocked,
    profileComplete,
  } = pendingFor(candidate);
  const storedEmploymentHistory = Array.isArray(candidate.employmentHistory)
    ? candidate.employmentHistory
    : [];
  const storedCurrentEmployment = storedEmploymentHistory.find(
    (record) => record && record.isCurrent === true,
  );
  const dynamicEmploymentForm =
    getClientFormSections(candidateFormConfig, 'EMPLOYMENT').length > 0;
  const currentEmployment = {
    ...(storedCurrentEmployment || {}),
    id:
      dynamicEmploymentForm && typeof storedCurrentEmployment?.id === 'string'
        ? storedCurrentEmployment.id
        : CURRENT_EMPLOYMENT_RECORD_ID,
    isCurrent: true,
    isFresher:
      candidateFormConfig.fresherOptionEnabled &&
      storedEmploymentHistory.some(
        (record) => record?.isCurrent === true && record.isFresher === true,
      ),
    employerName: candidate.currentEmployer,
    employeeId: candidate.employeeId,
    designation: candidate.employeeDesignation,
    department: candidate.employeeDepartment,
    employmentType: candidate.employmentType,
    startDate: candidate.joiningDate,
    endDate: null,
    workLocation: candidate.workLocation,
    employerHrName: candidate.employerHrName,
    employerHrPhone: candidate.employerHrPhone,
    employerHrEmail: candidate.employerHrEmail,
  };
  const storedEducationHistory = Array.isArray(candidate.educationHistory)
    ? candidate.educationHistory
    : [];
  const educationHistory =
    storedEducationHistory.length > 0
      ? storedEducationHistory
      : [
            candidate.highestQualification,
            candidate.courseName,
            candidate.institutionName,
            candidate.universityName,
            candidate.yearOfPassing,
            candidate.gradeOrPercentage,
          ].some(Boolean)
        ? [
            {
              id: 'legacy-education',
              qualification: candidate.highestQualification,
              courseName: candidate.courseName,
              institutionName: candidate.institutionName,
              universityName: candidate.universityName,
              yearOfPassing: candidate.yearOfPassing,
              gradeOrPercentage: candidate.gradeOrPercentage,
            },
          ]
        : [];
  const hasLegacyCurrentEmployment = [
    candidate.currentEmployer,
    candidate.employeeId,
    candidate.employeeDesignation,
    candidate.employeeDepartment,
    candidate.employmentType,
    candidate.joiningDate,
    candidate.workLocation,
    candidate.employerHrName,
    candidate.employerHrPhone,
    candidate.employerHrEmail,
  ].some(Boolean);
  const employmentHistory = [
    ...(!dynamicEmploymentForm ||
    storedCurrentEmployment ||
    hasLegacyCurrentEmployment ||
    currentEmployment.isFresher
      ? [currentEmployment]
      : []),
    ...storedEmploymentHistory
      .filter((item) => item && item.isCurrent !== true)
      .map((item, index) => ({ ...item, id: employmentHistoryRecordId(item, index) })),
  ];
  return {
    candidate: {
      id: candidate.id,
      status: getCandidateIntakeStatus(candidate),
      fullName: candidate.fullName,
      firstName: candidate.firstName,
      middleName: candidate.middleName,
      lastName: candidate.lastName,
      email: candidate.email,
      phone: candidate.phone,
      dateOfBirth: candidate.dateOfBirth,
      gender: candidate.gender,
      fatherName: candidate.fatherName,
      motherName: candidate.motherName,
      maritalStatus: candidate.maritalStatus,
      spouseName: candidate.spouseName,
      childrenCount: candidate.childrenCount,
      candidateNotes: candidate.candidateNotes,
      aadhaarNumber: candidate.aadhaarNumber,
      panNumber: candidate.panNumber,
      uanNumber: candidate.uanNumber,
      passportNumber: candidate.passportNumber,
      drivingLicenseNumber: candidate.drivingLicenseNumber,
      voterIdNumber: candidate.voterIdNumber,
      highestQualification: candidate.highestQualification,
      courseName: candidate.courseName,
      institutionName: candidate.institutionName,
      universityName: candidate.universityName,
      yearOfPassing: candidate.yearOfPassing,
      gradeOrPercentage: candidate.gradeOrPercentage,
      educationHistory,
      employeeId: candidate.employeeId,
      employeeDesignation: candidate.employeeDesignation,
      employeeDepartment: candidate.employeeDepartment,
      employmentType: candidate.employmentType,
      joiningDate: candidate.joiningDate,
      workLocation: candidate.workLocation,
      currentEmployer: candidate.currentEmployer,
      employerHrName: candidate.employerHrName,
      employerHrPhone: candidate.employerHrPhone,
      employmentHistory,
      referenceChecks: Array.isArray(candidate.referenceChecks) ? candidate.referenceChecks : [],
      policeVerificationHistory: Array.isArray(candidate.policeVerificationHistory)
        ? candidate.policeVerificationHistory.map((record, index) => ({
            ...record,
            id: policeVerificationRecordId(record, index),
          }))
        : [],
      currentAddress: candidate.currentAddress,
      permanentAddress: candidate.permanentAddress,
      addressDetails:
        candidate.addressDetails && typeof candidate.addressDetails === 'object'
          ? candidate.addressDetails
          : {},
      addressVerificationLocations: candidateFormConfig.address.verificationLocations?.length
        ? candidateFormConfig.address.verificationLocations
        : candidate.addressVerificationLocations || [],
    },
    company: candidate.company,
    client: candidate.client
      ? {
          name: candidate.client.name,
          supportEmail: candidate.subclient?.supportEmail || candidate.client.supportEmail,
          supportPhone: candidate.subclient?.supportPhone || candidate.client.supportPhone,
        }
      : null,
    candidateFormConfig,
    case: activeCase
      ? {
          id: activeCase.id,
          caseNumber: activeCase.caseNumber,
          status: activeCase.status,
          checks: activeCase.checks.map((check) => check.type),
          formConfigSnapshot: activeCase.formConfigSnapshot,
          formSubmission: activeCase.formSubmission
            ? {
                responses: activeCase.formSubmission.responses,
                status: activeCase.formSubmission.status,
                referenceNumber: activeCase.formSubmission.referenceNumber,
                submittedAt: activeCase.formSubmission.submittedAt,
              }
            : null,
        }
      : null,
    documents: (candidate.documents || []).map((document) => ({
      id: document.id,
      documentType: document.documentType,
      documentCategory: document.documentCategory,
      documentNumber: document.documentNumber,
      caseId: document.caseId,
      documentRequirementCode: document.documentRequirementCode,
      fileName: document.fileName,
      fileUrl: document.fileUrl,
      verificationStatus: document.verificationStatus,
      uploadedAt: document.uploadedAt,
    })),
    progress: {
      pending,
      pendingCount: pending.length,
      consentComplete,
      consentReady,
      formLocked,
      uploadsLocked,
      profileComplete,
    },
    invitation: { expiresAt: invitation.expiresAt },
  };
};

const sendInvitationEmail = async ({ candidate, token, reminder, pendingCount }) => {
  if (!candidate.email) return false;
  const portalUrl = `${config.frontendUrl.replace(/\/$/, '')}/candidate-portal/${token}`;
  const mail = buildCandidatePortalEmail({
    candidateName:
      candidate.fullName ||
      [candidate.firstName, candidate.middleName, candidate.lastName].filter(Boolean).join(' '),
    companyName: candidate.company.name,
    clientName: candidate.client?.name,
    portalUrl,
    reminder,
    pendingCount,
  });
  try {
    await sendMail({ to: candidate.email, ...mail });
    return true;
  } catch (_error) {
    return false;
  }
};

const markCandidateInvitedIfPending = async (candidateId, currentStatus) => {
  if (currentStatus !== 'PENDING') return;
  await prisma.candidate.updateMany({
    where: { id: candidateId, status: 'PENDING' },
    data: { status: 'INVITED' },
  });
};

const issue = async ({ candidateId, companyId, expiresInDays }) => {
  const candidate = await prisma.candidate.findFirst({
    where: { id: candidateId, ...(companyId ? { companyId } : {}), isDeleted: false },
    include: {
      company: true,
      client: {
        select: {
          id: true,
          name: true,
          supportEmail: true,
          supportPhone: true,
          candidateFormConfig: true,
        },
      },
      subclient: {
        select: { id: true, supportEmail: true, supportPhone: true, candidateFormConfig: true },
      },
      bgvCases: {
        orderBy: { createdAt: 'desc' },
        take: 1,
        include: { checks: { include: { documents: true } }, consents: true },
      },
    },
  });
  if (!candidate) throw new NotFoundError('Candidate not found');
  if (!candidate.email)
    throw new BadRequestError('Candidate email is required before sending a portal link.');
  const clientExpiryDays = getCandidateFormConfig(candidate).invitationExpiryDays;
  const days = Number(expiresInDays ?? clientExpiryDays);
  if (!Number.isInteger(days) || days < 1 || days > MAX_INVITATION_DAYS)
    throw new BadRequestError(`Link expiry must be between 1 and ${MAX_INVITATION_DAYS} days.`);

  const token = createToken();
  const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  const invitation = await prisma.candidatePortalInvitation.upsert({
    where: { candidateId },
    create: {
      candidateId,
      tokenHash: hashToken(token),
      encryptedToken: encryptToken(token),
      expiresAt,
    },
    update: {
      tokenHash: hashToken(token),
      encryptedToken: encryptToken(token),
      expiresAt,
      revokedAt: null,
    },
    include: invitationInclude,
  });
  const status = pendingFor(invitation.candidate);
  const emailSent = await sendInvitationEmail({
    candidate: invitation.candidate,
    token,
    reminder: false,
    pendingCount: status.pending.length,
  });
  const lastSentAt = emailSent ? new Date() : invitation.lastSentAt;
  if (emailSent)
    await prisma.candidatePortalInvitation.update({ where: { candidateId }, data: { lastSentAt } });
  if (emailSent)
    await markCandidateInvitedIfPending(candidateId, invitation.candidate.status);
  return { ...toStaffStatus({ ...invitation, lastSentAt }), emailSent, status: toDto(invitation) };
};

const extend = async ({ candidateId, companyId, expiresInDays, sendEmail = false }) => {
  const candidate = await prisma.candidate.findFirst({
    where: { id: candidateId, ...(companyId ? { companyId } : {}), isDeleted: false },
    include: {
      company: true,
      client: {
        select: {
          id: true,
          name: true,
          supportEmail: true,
          supportPhone: true,
          candidateFormConfig: true,
        },
      },
      subclient: {
        select: { id: true, supportEmail: true, supportPhone: true, candidateFormConfig: true },
      },
      bgvCases: {
        orderBy: { createdAt: 'desc' },
        take: 1,
        include: { checks: { include: { documents: true } }, consents: true },
      },
    },
  });
  if (!candidate) throw new NotFoundError('Candidate not found');

  const invitation = await prisma.candidatePortalInvitation.findUnique({ where: { candidateId } });
  if (!invitation) throw new NotFoundError('Candidate portal has not been activated.');
  if (invitation.revokedAt)
    throw new BadRequestError('This portal link is locked. Unlock it before extending.');
  const token = decryptToken(invitation.encryptedToken);
  if (!token) {
    throw new BadRequestError(
      'This link cannot be extended because it predates secure link storage. Resend the invitation to create a new link.',
    );
  }
  const clientExpiryDays = getCandidateFormConfig(candidate).invitationExpiryDays;
  const days = Number(expiresInDays ?? clientExpiryDays);
  if (!Number.isInteger(days) || days < 1 || days > MAX_INVITATION_DAYS) {
    throw new BadRequestError(`Link expiry must be between 1 and ${MAX_INVITATION_DAYS} days.`);
  }

  const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  const updatedInvitation = await prisma.candidatePortalInvitation.update({
    where: { candidateId },
    data: { expiresAt },
  });
  let finalInvitation = {
    ...invitation,
    ...updatedInvitation,
    encryptedToken: invitation.encryptedToken,
  };
  let emailSent = false;
  if (sendEmail) {
    const status = pendingFor(candidate);
    emailSent = await sendInvitationEmail({
      candidate,
      token,
      reminder: true,
      pendingCount: status.pending.length,
    });
    if (emailSent) {
      finalInvitation = await prisma.candidatePortalInvitation.update({
        where: { candidateId },
        data: {
          lastSentAt: new Date(),
          lastRemindedAt: new Date(),
          reminderCount: { increment: 1 },
        },
      });
      await markCandidateInvitedIfPending(candidateId, candidate.status);
    }
  }
  return { ...toStaffStatus(finalInvitation), emailSent };
};

const unlockForCorrections = async ({ candidateId, companyId, clientId, expiresInDays }) => {
  const candidate = await prisma.candidate.findFirst({
    where: { id: candidateId, companyId, ...(clientId ? { clientId } : {}), isDeleted: false },
    include: {
      company: true,
      client: {
        select: {
          id: true,
          name: true,
          supportEmail: true,
          supportPhone: true,
          candidateFormConfig: true,
        },
      },
      subclient: {
        select: { id: true, supportEmail: true, supportPhone: true, candidateFormConfig: true },
      },
      consents: { where: { consentType: 'BGV_CONSENT' }, orderBy: { createdAt: 'desc' } },
      bgvCases: {
        orderBy: { createdAt: 'desc' },
        take: 1,
        include: { checks: { include: { documents: true } }, consents: true },
      },
    },
  });
  if (!candidate) throw new NotFoundError('Candidate not found');
  if (!candidate.email)
    throw new BadRequestError('Candidate email is required before activating a correction link.');

  const activeCase = candidate.bgvCases[0];
  if (activeCase && ['COMPLETED', 'CANCELLED'].includes(activeCase.status)) {
    throw new ConflictError(
      'A completed or cancelled BGV case cannot be reopened for corrections.',
    );
  }
  const days = Number(expiresInDays ?? getCandidateFormConfig(candidate).invitationExpiryDays);
  if (!Number.isInteger(days) || days < 1 || days > MAX_INVITATION_DAYS) {
    throw new BadRequestError(`Link expiry must be between 1 and ${MAX_INVITATION_DAYS} days.`);
  }

  const token = createToken();
  const activatedAt = new Date();
  const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  const invitation = await prisma.$transaction(async (transaction) => {
    await transaction.candidateConsent.updateMany({
      where: { candidateId, consentType: 'BGV_CONSENT', consentGiven: true, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return transaction.candidatePortalInvitation.upsert({
      where: { candidateId },
      create: {
        candidateId,
        tokenHash: hashToken(token),
        encryptedToken: encryptToken(token),
        activatedAt,
        expiresAt,
      },
      update: {
        tokenHash: hashToken(token),
        encryptedToken: encryptToken(token),
        activatedAt,
        expiresAt,
        revokedAt: null,
        lastSentAt: null,
        lastRemindedAt: null,
        reminderCount: 0,
      },
    });
  });

  const emailSent = await sendInvitationEmail({
    candidate,
    token,
    reminder: false,
    pendingCount: pendingFor(candidate).pending.length,
  });
  const lastSentAt = emailSent ? new Date() : invitation.lastSentAt;
  if (emailSent) {
    await prisma.candidatePortalInvitation.update({ where: { candidateId }, data: { lastSentAt } });
    await markCandidateInvitedIfPending(candidateId, candidate.status);
  }
  return { ...toStaffStatus({ ...invitation, lastSentAt }), emailSent };
};

const remind = async ({ candidateId, companyId, clientId }) => {
  const candidate = await prisma.candidate.findFirst({
    where: { id: candidateId, companyId, ...(clientId ? { clientId } : {}), isDeleted: false },
    include: {
      company: true,
      client: {
        select: {
          id: true,
          name: true,
          supportEmail: true,
          supportPhone: true,
          candidateFormConfig: true,
        },
      },
      subclient: {
        select: { id: true, supportEmail: true, supportPhone: true, candidateFormConfig: true },
      },
      bgvCases: {
        orderBy: { createdAt: 'desc' },
        take: 1,
        include: { checks: { include: { documents: true } }, consents: true },
      },
    },
  });
  if (!candidate) throw new NotFoundError('Candidate not found');
  if (!candidate.email)
    throw new BadRequestError('Candidate email is required before sending a reminder.');

  const invitation = await prisma.candidatePortalInvitation.findUnique({ where: { candidateId } });
  if (!invitation) throw new NotFoundError('Candidate portal has not been activated.');
  if (invitation.revokedAt || invitation.expiresAt <= new Date()) {
    throw new BadRequestError(
      'This portal link is no longer active. Resend the invitation to create a new link.',
    );
  }
  const token = decryptToken(invitation.encryptedToken);
  if (!token)
    throw new BadRequestError(
      'This link cannot be resent because it predates secure link storage. Extend the link to create a new one first.',
    );

  const status = pendingFor(candidate);
  const emailSent = await sendInvitationEmail({
    candidate,
    token,
    reminder: true,
    pendingCount: status.pending.length,
  });
  let updatedInvitation = invitation;
  if (emailSent) {
    updatedInvitation = await prisma.candidatePortalInvitation.update({
      where: { candidateId },
      data: { lastSentAt: new Date(), lastRemindedAt: new Date(), reminderCount: { increment: 1 } },
    });
    await markCandidateInvitedIfPending(candidateId, candidate.status);
  }
  return { ...toStaffStatus(updatedInvitation), emailSent };
};

const getStaffStatus = async ({ candidateId, companyId, clientId }) => {
  const candidate = await prisma.candidate.findFirst({
    where: { id: candidateId, companyId, ...(clientId ? { clientId } : {}), isDeleted: false },
    select: { id: true },
  });
  if (!candidate) throw new NotFoundError('Candidate not found');
  const invitation = await prisma.candidatePortalInvitation.findUnique({
    where: { candidateId },
    select: {
      activatedAt: true,
      lastSentAt: true,
      expiresAt: true,
      revokedAt: true,
      reminderCount: true,
      lastRemindedAt: true,
      encryptedToken: true,
    },
  });
  if (!invitation) return null;
  const formSubmission = await prisma.candidateFormSubmission.findFirst({
    where: { candidateId },
    orderBy: { updatedAt: 'desc' },
    select: {
      status: true,
      referenceNumber: true,
      submittedAt: true,
      case: { select: { caseNumber: true } },
    },
  });
  const activeCase = await prisma.bGVCase.findFirst({
    where: { candidateId },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      caseNumber: true,
      formConfigSnapshot: true,
      candidateDocuments: {
        where: { documentRequirementCode: { not: null } },
        select: {
          documentRequirementCode: true,
          documentNumber: true,
          fileName: true,
          uploadedAt: true,
        },
        orderBy: { uploadedAt: 'desc' },
      },
    },
  });
  const submissionResponses = formSubmission
    ? await prisma.candidateFormSubmission.findFirst({
        where: { candidateId, caseId: activeCase?.id },
        select: { responses: true },
      })
    : null;
  const dynamicDocuments = [];
  for (const form of activeCase?.formConfigSnapshot?.forms || []) {
    const formResponse = submissionResponses?.responses?.[form.formKey] || {};
    for (const section of form.definition?.sections || []) {
      if (section.enabled === false) continue;
      const sectionResponse = formResponse[section.id];
      const records = section.repeatable
        ? Array.isArray(sectionResponse)
          ? sectionResponse
          : []
        : [sectionResponse && typeof sectionResponse === 'object' ? sectionResponse : {}];
      for (const document of section.documents || []) {
        if (document.enabled === false) continue;
        const requirementCode = getDynamicRequirementCode(form, section, document);
        const policeRecordScoped =
          POLICE_VERIFICATION_FORM_TYPES.has(form.checkType) && section.repeatable === true;
        const documentRecords = policeRecordScoped ? records : [records[0] || {}];
        documentRecords.forEach((record, recordIndex) => {
          if (!conditionMatches(document.visibleWhen, record, formResponse)) return;
          const documentNumber = policeRecordScoped ? record.__recordId : undefined;
          const uploaded = activeCase.candidateDocuments.find(
            (item) =>
              item.documentRequirementCode === requirementCode &&
              (!policeRecordScoped || item.documentNumber === documentNumber),
          );
          dynamicDocuments.push({
            code: policeRecordScoped
              ? `${requirementCode}:${documentNumber || recordIndex}`
              : requirementCode,
            label: policeRecordScoped
              ? `${document.label} · Address ${recordIndex + 1}`
              : document.label,
            checkType: form.checkType,
            required: document.required,
            uploaded: Boolean(uploaded),
            fileName: uploaded?.fileName || null,
            uploadedAt: uploaded?.uploadedAt || null,
          });
        });
      }
    }
  }
  return {
    ...toStaffStatus(invitation),
    formSubmission: activeCase && (activeCase.formConfigSnapshot || formSubmission)
      ? {
          status: formSubmission?.status || 'DRAFT',
          referenceNumber: formSubmission?.referenceNumber || null,
          submittedAt: formSubmission?.submittedAt || null,
          caseNumber: activeCase.caseNumber,
          documents: dynamicDocuments,
        }
      : null,
  };
};

const lock = async ({ candidateId, companyId, clientId, locked }) => {
  const candidate = await prisma.candidate.findFirst({
    where: { id: candidateId, companyId, ...(clientId ? { clientId } : {}), isDeleted: false },
    select: { id: true },
  });
  if (!candidate) throw new NotFoundError('Candidate not found');
  const invitation = await prisma.candidatePortalInvitation.findUnique({ where: { candidateId } });
  if (!invitation) throw new NotFoundError('Candidate portal has not been activated.');
  const updated = await prisma.candidatePortalInvitation.update({
    where: { candidateId },
    data: { revokedAt: locked ? new Date() : null },
    select: {
      activatedAt: true,
      lastSentAt: true,
      expiresAt: true,
      revokedAt: true,
      reminderCount: true,
      lastRemindedAt: true,
      encryptedToken: true,
    },
  });
  return toStaffStatus(updated);
};

const getPortal = async (token) => {
  const invitation = await findInvitation(token);
  const candidate = invitation.candidate;
  const activeCase = candidate.bgvCases?.[0];
  if (activeCase) {
    await ensureCaseFormSnapshot({
      activeCase,
      candidate,
      client: candidate.client,
    });
  }
  return toDto(invitation);
};
const getCandidateProgress = (candidate) => {
  const progress = pendingFor({
    ...candidate,
    client: candidate.client || null,
    subclient: candidate.subclient || null,
    documents: candidate.documents || [],
    consents: candidate.consents || [],
    bgvCases: candidate.bgvCases || [],
  });
  return {
    pending: progress.pending,
    pendingCount: progress.pending.length,
    profileComplete: progress.profileComplete,
  };
};
const getCandidateFormTemplate = async (token, formId) => {
  const invitation = await findInvitation(token);
  if (!/^[0-9a-f-]{36}$/i.test(formId || ''))
    throw new NotFoundError('Form template is not available.');
  const candidateFormConfig = getCandidateFormConfig(invitation.candidate);
  const form = candidateFormConfig.customForms.find(
    (item) =>
      item.id === formId &&
      isCustomFormEnabled(item, candidateFormConfig, invitation.candidate.bgvCases[0]),
  );
  if (!form) throw new NotFoundError('Form template is not available.');
  const formOwner = invitation.candidate.subclient || invitation.candidate.client;
  const legacyFileUrl = formOwner.candidateFormConfig?.customForms?.find(
    (item) => item.id === formId,
  )?.fileUrl;
  const filePath = await findTemplatePath(formOwner.id, formId, legacyFileUrl, form.fileName);
  if (!filePath) throw new NotFoundError('Form template is not available.');
  return { filePath, fileName: form.fileName };
};
const assertPortalEditable = async (token) => {
  const invitation = await findInvitation(token);
  if (areUploadsLocked(invitation.candidate)) {
    throw new ConflictError(
      'Document uploads are locked after the verification case is completed or cancelled.',
    );
  }
};

const updateProfileData = async (
  invitation,
  payload,
  {
    allowLocked = false,
    updateStatus = true,
    currentUser,
    allowPartialReferenceSave = false,
  } = {},
) => {
  if (!allowLocked && isPortalLocked(invitation.candidate)) {
    throw new ConflictError(
      'Candidate details cannot be changed after consent or case completion.',
    );
  }
  const immutableFields = ['fullName', 'firstName', 'middleName', 'lastName', 'email'];
  if (
    !allowLocked &&
    immutableFields.some((field) => Object.prototype.hasOwnProperty.call(payload, field))
  ) {
    throw new BadRequestError(
      'Name and email address cannot be changed from the candidate portal. Contact the inviting company to request a correction.',
    );
  }
  const allowed = [
    'fullName',
    'email',
    'phone',
    'dateOfBirth',
    'gender',
    'fatherName',
    'motherName',
    'maritalStatus',
    'spouseName',
    'childrenCount',
    'candidateNotes',
    'aadhaarNumber',
    'panNumber',
    'uanNumber',
    'passportNumber',
    'drivingLicenseNumber',
    'voterIdNumber',
    'highestQualification',
    'courseName',
    'institutionName',
    'universityName',
    'yearOfPassing',
    'gradeOrPercentage',
    'educationHistory',
    'employmentHistory',
    'employeeId',
    'employeeDesignation',
    'employeeDepartment',
    'employmentType',
    'joiningDate',
    'workLocation',
    'currentEmployer',
    'employerHrName',
    'employerHrPhone',
    'employerHrEmail',
    'currentAddress',
    'permanentAddress',
    'addressDetails',
    'addressVerificationLocations',
    'referenceChecks',
    'policeVerificationHistory',
    'allowPartialReferenceChecks',
  ];
  const unsupportedFields = allowLocked
    ? Object.keys(payload).filter((field) => !allowed.includes(field))
    : [];
  if (unsupportedFields.length > 0) {
    throw new BadRequestError(
      `The candidate form contains unsupported field(s): ${unsupportedFields.join(', ')}.`,
    );
  }
  const data = {};
  for (const field of allowed) {
    if (payload[field] !== undefined) data[field] = payload[field];
  }
  if (
    data.allowPartialReferenceChecks !== undefined &&
    typeof data.allowPartialReferenceChecks !== 'boolean'
  ) {
    throw new BadRequestError('The partial reference save option must be a boolean.');
  }
  if (data.allowPartialReferenceChecks === true && data.referenceChecks === undefined) {
    throw new BadRequestError('Reference details are required for a partial reference save.');
  }
  const allowPartialReferenceChecks =
    data.referenceChecks !== undefined &&
    (allowPartialReferenceSave || data.allowPartialReferenceChecks === true);
  delete data.allowPartialReferenceChecks;
  if (allowLocked && hasCandidateName(payload))
    Object.assign(data, normalizeCandidateName(payload, invitation.candidate));
  if (data.email !== undefined) {
    if (data.email !== null && typeof data.email !== 'string')
      throw new BadRequestError('Email address must be text.');
    data.email = typeof data.email === 'string' ? data.email.trim().toLowerCase() || null : null;
    if (data.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) {
      throw new BadRequestError('Email address must be valid.');
    }
  }
  const candidateFormConfig = getCandidateFormConfig(invitation.candidate);
  const addressConfig = candidateFormConfig.address;
  if (data.policeVerificationHistory !== undefined) {
    const activeCase = invitation.candidate.bgvCases?.[0];
    const activePoliceChecks = activeCase?.checks?.map((check) => check.type) || [];
    const policeForms = getClientPoliceForms(
      candidateFormConfig,
      activePoliceChecks,
      !activeCase,
    );
    if (policeForms.length === 0) {
      throw new BadRequestError(
        'Police verification fields are not enabled. In the client editor, open Candidate form settings, select a published Police form under “Choose what candidates need to provide,” then enable “Available for this client.”',
      );
    }
    if (
      !Array.isArray(data.policeVerificationHistory) ||
      data.policeVerificationHistory.length > 50
    ) {
      throw new BadRequestError('Provide no more than 50 police verification records.');
    }
    const policeFields = new Map(
      policeForms.flatMap(({ section }) =>
        (section.fields || [])
          .filter((field) => field.enabled !== false)
          .map((field) => [field.key, field]),
      ),
    );
    const seenPoliceRecordIds = new Set();
    data.policeVerificationHistory = data.policeVerificationHistory.map((record) => {
      if (!record || typeof record !== 'object' || Array.isArray(record)) {
        throw new BadRequestError('Each police verification record must be an object.');
      }
      const id = typeof record.id === 'string' ? record.id.trim() : '';
      if (!/^[a-zA-Z0-9_-]{1,64}$/.test(id) || seenPoliceRecordIds.has(id)) {
        throw new BadRequestError(
          'Each police verification record must have a unique, valid ID.',
        );
      }
      seenPoliceRecordIds.add(id);
      if (Object.keys(record).some((key) => key !== 'id' && !policeFields.has(key))) {
        throw new BadRequestError('A police verification record contains an unsupported field.');
      }
      const normalized = { id };
      for (const [fieldKey, field] of policeFields) {
        const value = record[fieldKey];
        if (value === undefined || value === null || value === '') {
          normalized[fieldKey] = null;
          continue;
        }
        if (field.type === 'checkbox') {
          if (typeof value !== 'boolean') {
            throw new BadRequestError(`${field.label || fieldKey} must be a checkbox value.`);
          }
          normalized[fieldKey] = value;
          continue;
        }
        if (field.type === 'gps') {
          if (
            typeof value !== 'object' ||
            Array.isArray(value) ||
            !Number.isFinite(value.latitude) ||
            value.latitude < -90 ||
            value.latitude > 90 ||
            !Number.isFinite(value.longitude) ||
            value.longitude < -180 ||
            value.longitude > 180 ||
            (value.accuracy !== undefined &&
              (!Number.isFinite(value.accuracy) || value.accuracy < 0))
          ) {
            throw new BadRequestError(`${field.label || fieldKey} must be a valid location.`);
          }
          normalized[fieldKey] = {
            latitude: value.latitude,
            longitude: value.longitude,
            ...(value.accuracy !== undefined ? { accuracy: value.accuracy } : {}),
          };
          continue;
        }
        if (field.type === 'number') {
          if (typeof value !== 'number' || !Number.isFinite(value)) {
            throw new BadRequestError(`${field.label || fieldKey} must be a number.`);
          }
          normalized[fieldKey] = value;
          continue;
        }
        if (typeof value !== 'string') {
          throw new BadRequestError(`${field.label || fieldKey} must be text.`);
        }
        const text = value.trim();
        if (text.length > 5000) {
          throw new BadRequestError(`${field.label || fieldKey} cannot exceed 5,000 characters.`);
        }
        if (field.type === 'select' && !field.options?.includes(text)) {
          throw new BadRequestError(`Select a valid option for ${field.label || fieldKey}.`);
        }
        if (field.type === 'email' && text && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) {
          throw new BadRequestError(`Enter a valid ${field.label || fieldKey.toLowerCase()}.`);
        }
        if (field.type === 'date' && text) {
          if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) {
            throw new BadRequestError(`${field.label || fieldKey} must be a valid date.`);
          }
          normalized[fieldKey] = parseDateValue(text, field.label || fieldKey)
            .toISOString()
            .slice(0, 10);
        } else {
          normalized[fieldKey] = text || null;
        }
      }
      if (
        typeof normalized.duration_from === 'string' &&
        typeof normalized.duration_to === 'string' &&
        normalized.duration_to < normalized.duration_from
      ) {
        throw new BadRequestError(
          'The police verification duration end date must be on or after the start date.',
        );
      }
      return normalized;
    });
    for (const { section } of policeForms) {
      const maximum = section.repeatable === true ? section.maxItems ?? 10 : 1;
      if (data.policeVerificationHistory.length > maximum) {
        throw new BadRequestError(
          `Provide no more than ${maximum} police verification record${maximum === 1 ? '' : 's'} for ${section.label || 'this section'}.`,
        );
      }
    }
  }
  if (data.referenceChecks !== undefined) {
    if (
      !candidateFormConfig.sections.reference.enabled &&
      getClientFormSections(candidateFormConfig, 'REFERENCE').length === 0
    ) {
      throw new BadRequestError(
        'Reference checks are not enabled for this client’s candidate form.',
      );
    }
    if (!Array.isArray(data.referenceChecks) || data.referenceChecks.length > 5) {
      throw new BadRequestError('Provide no more than 5 professional references.');
    }
    const dynamicReferenceSections = getClientFormSections(candidateFormConfig, 'REFERENCE');
    if (dynamicReferenceSections.length > 0) {
      const dynamicFields = new Map(
        dynamicReferenceSections.flatMap((section) =>
          (section.fields || [])
            .filter((field) => field.enabled !== false)
            .map((field) => [field.key, field]),
        ),
      );
      const referenceIds = new Set();
      data.referenceChecks = data.referenceChecks.map((reference) => {
        if (!reference || typeof reference !== 'object' || Array.isArray(reference)) {
          throw new BadRequestError('Each professional reference must contain valid details.');
        }
        const id = typeof reference.id === 'string' ? reference.id.trim() : '';
        if (!/^[a-zA-Z0-9_-]{1,64}$/.test(id) || referenceIds.has(id)) {
          throw new BadRequestError('Each professional reference must have a unique, valid ID.');
        }
        referenceIds.add(id);
        if (
          Object.keys(reference).some((key) => key !== 'id' && !dynamicFields.has(key))
        ) {
          throw new BadRequestError('A professional reference contains an unsupported field.');
        }
        const normalized = { id };
        for (const field of dynamicFields.values()) {
          const value = reference[field.key];
          if (field.type === 'checkbox') {
            if (value !== undefined && typeof value !== 'boolean') {
              throw new BadRequestError(`${field.label || field.key} must be selected as true or false.`);
            }
            normalized[field.key] = value === true;
          } else if (field.type === 'gps') {
            if (value !== undefined && value !== null) {
              if (
                typeof value !== 'object' ||
                Array.isArray(value) ||
                !Number.isFinite(value.latitude) ||
                !Number.isFinite(value.longitude) ||
                value.latitude < -90 ||
                value.latitude > 90 ||
                value.longitude < -180 ||
                value.longitude > 180
              ) {
                throw new BadRequestError(`${field.label || field.key} must contain valid coordinates.`);
              }
              normalized[field.key] = {
                latitude: value.latitude,
                longitude: value.longitude,
                ...(Number.isFinite(value.accuracy) ? { accuracy: value.accuracy } : {}),
              };
            } else {
              normalized[field.key] = null;
            }
          } else {
            if (value !== undefined && value !== null && typeof value !== 'string') {
              throw new BadRequestError(`${field.label || field.key} must be text.`);
            }
            const text = typeof value === 'string' ? value.trim() : '';
            if (text.length > 5000) {
              throw new BadRequestError(`${field.label || field.key} cannot exceed 5,000 characters.`);
            }
            if (
              field.type === 'email' &&
              text &&
              !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)
            ) {
              throw new BadRequestError(`Enter a valid ${String(field.label || field.key).toLowerCase()}.`);
            }
            if (
              field.type === 'select' &&
              text &&
              Array.isArray(field.options) &&
              !field.options.includes(text)
            ) {
              throw new BadRequestError(`Select a valid option for ${field.label || field.key}.`);
            }
            if (
              field.type === 'date' &&
              text &&
              !/^\d{4}-\d{2}-\d{2}$/.test(text)
            ) {
              throw new BadRequestError(`${field.label || field.key} must be a valid date.`);
            }
            if (field.type === 'number' && text && !Number.isFinite(Number(text))) {
              throw new BadRequestError(`${field.label || field.key} must be a valid number.`);
            }
            normalized[field.key] = text || null;
          }
          if (
            !allowPartialReferenceChecks &&
            field.required &&
            !hasFormValue(normalized[field.key], field.type)
          ) {
            throw new BadRequestError(
              `Provide the required professional reference field: ${field.label || field.key}.`,
            );
          }
        }
        return normalized;
      });
    } else {
    const referenceIds = new Set();
    data.referenceChecks = data.referenceChecks.map((reference) => {
      if (!reference || typeof reference !== 'object' || Array.isArray(reference)) {
        throw new BadRequestError('Each professional reference must contain valid details.');
      }
      const allowedReferenceFields = [
        'id',
        'name',
        'relationship',
        'designation',
        'organization',
        'email',
        'phone',
        'workingPeriodFrom',
        'workingPeriodTo',
        'candidateDesignation',
        'candidateDepartment',
        'linkedInProfile',
      ];
      if (Object.keys(reference).some((key) => !allowedReferenceFields.includes(key))) {
        throw new BadRequestError('A professional reference contains an unsupported field.');
      }
      const id = typeof reference.id === 'string' ? reference.id.trim() : '';
      if (!/^[a-zA-Z0-9_-]{1,64}$/.test(id) || referenceIds.has(id)) {
        throw new BadRequestError('Each professional reference must have a unique, valid ID.');
      }
      referenceIds.add(id);
      const fields = {
        name: 255,
        relationship: 100,
        designation: 150,
        organization: 255,
        email: 255,
        phone: 50,
        workingPeriodFrom: 7,
        workingPeriodTo: 7,
        candidateDesignation: 150,
        candidateDepartment: 120,
        linkedInProfile: 500,
      };
      const referenceFieldConfig = candidateFormConfig.referenceFields;
      const normalized = { id };
      for (const [field, maxLength] of Object.entries(fields)) {
        const value = reference[field];
        if (value !== undefined && value !== null && typeof value !== 'string') {
          throw new BadRequestError(`Reference ${field} must be text.`);
        }
        const text = typeof value === 'string' ? value.trim() : '';
        if (text.length > maxLength)
          throw new BadRequestError(`Reference ${field} cannot exceed ${maxLength} characters.`);
        normalized[field] = field === 'email' ? text.toLowerCase() || null : text || null;
      }
      if (!allowPartialReferenceChecks) {
        for (const { key, label } of [
          { key: 'name', label: 'Full Name' },
          { key: 'designation', label: 'Designation' },
          { key: 'organization', label: 'Company Name' },
          { key: 'email', label: 'Official Email ID' },
          { key: 'phone', label: 'Contact Number' },
          { key: 'relationship', label: 'Relationship' },
          { key: 'workingPeriodFrom', label: 'Working Period – From' },
          { key: 'workingPeriodTo', label: 'Working Period – To' },
          { key: 'candidateDesignation', label: "Candidate's Designation" },
          { key: 'candidateDepartment', label: "Candidate's Department" },
          { key: 'linkedInProfile', label: 'LinkedIn Profile' },
        ]) {
        if (
          referenceFieldConfig[key]?.enabled &&
          referenceFieldConfig[key]?.required &&
          !normalized[key]
        ) {
          throw new BadRequestError(
            `Provide the required professional reference field: ${referenceFieldConfig[key].label || label}.`,
          );
        }
        }
        if (
          referenceFieldConfig.email?.enabled &&
          normalized.email &&
          !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized.email)
        ) {
          throw new BadRequestError('Enter a valid professional reference email address.');
        }
        if (
          referenceFieldConfig.phone?.enabled &&
          normalized.phone &&
          !/^[+()\-\s\d]{7,18}$/.test(normalized.phone)
        ) {
          throw new BadRequestError('Enter a valid professional reference phone number.');
        }
        const validMonth = (value) => /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
        if (
          (referenceFieldConfig.workingPeriodFrom?.enabled &&
            normalized.workingPeriodFrom &&
            !validMonth(normalized.workingPeriodFrom)) ||
          (referenceFieldConfig.workingPeriodTo?.enabled &&
            normalized.workingPeriodTo &&
            !validMonth(normalized.workingPeriodTo)) ||
          (referenceFieldConfig.workingPeriodFrom?.enabled &&
            referenceFieldConfig.workingPeriodTo?.enabled &&
            normalized.workingPeriodFrom &&
            normalized.workingPeriodTo &&
            normalized.workingPeriodFrom > normalized.workingPeriodTo)
        ) {
          throw new BadRequestError(
            'Enter a valid working period with an end month on or after the start month.',
          );
        }
        if (referenceFieldConfig.linkedInProfile?.enabled && normalized.linkedInProfile) {
          let linkedInUrl;
          try {
            linkedInUrl = new URL(normalized.linkedInProfile);
          } catch {
            throw new BadRequestError('Enter a valid LinkedIn profile URL.');
          }
          if (
            linkedInUrl.protocol !== 'https:' ||
            !['linkedin.com', 'www.linkedin.com'].includes(linkedInUrl.hostname) ||
            !linkedInUrl.pathname.startsWith('/in/')
          ) {
            throw new BadRequestError(
              'Enter a valid LinkedIn profile URL beginning with https://www.linkedin.com/in/.',
            );
          }
        }
      }
      return normalized;
    });
    }
  }
  if (
    !candidateFormConfig.sections.address.enabled &&
    (data.currentAddress !== undefined ||
      data.permanentAddress !== undefined ||
      data.addressDetails !== undefined)
  ) {
    throw new BadRequestError('Address details are not enabled for this client’s candidate form.');
  }
  if (data.addressDetails !== undefined) {
    if (
      !data.addressDetails ||
      typeof data.addressDetails !== 'object' ||
      Array.isArray(data.addressDetails)
    ) {
      throw new BadRequestError('Address details must be an object.');
    }
    const definitions = addressDefinitionSections(candidateFormConfig);
    const fields = new Map(
      definitions.flatMap((section) => (section.fields || []).map((field) => [field.key, field])),
    );
    const entries = Object.entries(data.addressDetails);
    if (entries.length > 100) throw new BadRequestError('Too many address fields were submitted.');
    const normalized = {};
    for (const [key, value] of entries) {
      if (!/^[a-zA-Z0-9_-]{1,80}$/.test(key)) {
        throw new BadRequestError('An address field key is invalid.');
      }
      const field = fields.get(key);
      if (!field) {
        throw new BadRequestError('An address field is not configured for this client.');
      }
      if (field.type === 'checkbox') {
        if (typeof value !== 'boolean') {
          throw new BadRequestError(`${field.label || key} must be selected as true or false.`);
        }
        normalized[key] = value;
        continue;
      }
      if (typeof value !== 'string' && typeof value !== 'number') {
        throw new BadRequestError(`${field?.label || key} must be text.`);
      }
      const text = String(value).trim();
      if (text.length > 5000) {
        throw new BadRequestError(`${field?.label || key} cannot exceed 5,000 characters.`);
      }
      if (
        field.type === 'select' &&
        Array.isArray(field.options) &&
        text &&
        !(field.key === 'residence_type' ? ['Own', 'Rented'] : field.options).includes(text)
      ) {
        throw new BadRequestError(`${field.label || key} has an invalid selection.`);
      }
      normalized[key] = text;
    }
    data.addressDetails = normalized;
    if (
      addressConfig.currentAddressEnabled &&
      Object.prototype.hasOwnProperty.call(normalized, 'current_address_line')
    ) {
      data.currentAddress = normalized.current_address_line || null;
    }
    if (
      addressConfig.permanentAddressEnabled &&
      (Object.prototype.hasOwnProperty.call(normalized, 'permanent_address_line') ||
        normalized.permanent_same_as_current === 'Yes')
    ) {
      data.permanentAddress =
        normalized.permanent_same_as_current === 'Yes'
          ? normalized.current_address_line || null
          : normalized.permanent_address_line || null;
    }
  }
  if (data.currentAddress !== undefined && !addressConfig.currentAddressEnabled) {
    throw new BadRequestError('Current address is not enabled for this client’s candidate form.');
  }
  if (data.permanentAddress !== undefined && !addressConfig.permanentAddressEnabled) {
    throw new BadRequestError('Permanent address is not enabled for this client’s candidate form.');
  }
  if (data.addressVerificationLocations !== undefined) {
    if (!candidateFormConfig.sections.address.enabled) {
      throw new BadRequestError(
        'Address details are not enabled for this client’s candidate form.',
      );
    }
    const availableLocations = new Set([
      ...(addressConfig.currentAddressEnabled ? ['current'] : []),
      ...(addressConfig.permanentAddressEnabled ? ['permanent'] : []),
    ]);
    if (
      !Array.isArray(data.addressVerificationLocations) ||
      data.addressVerificationLocations.some(
        (location) => typeof location !== 'string' || !availableLocations.has(location),
      ) ||
      new Set(data.addressVerificationLocations).size !== data.addressVerificationLocations.length
    ) {
      throw new BadRequestError('Select only enabled address locations for verification.');
    }
    if (
      addressConfig.verificationLocations?.length &&
      (data.addressVerificationLocations.length !== addressConfig.verificationLocations.length ||
        addressConfig.verificationLocations.some(
          (location) => !data.addressVerificationLocations.includes(location),
        ))
    ) {
      throw new BadRequestError(
        'Address verification locations are set by the client and cannot be changed.',
      );
    }
  }
  for (const field of IDENTITY_FIELDS) {
    if (data[field.key] !== undefined && !candidateFormConfig.sections.identity.enabled) {
      throw new BadRequestError(
        'Identity details are not enabled for this client’s candidate form.',
      );
    }
    if (data[field.key] !== undefined && !candidateFormConfig[field.key].enabled) {
      throw new BadRequestError(`${field.label} is not enabled for this client’s candidate form.`);
    }
  }
  const disabledSectionFields = {
    family: ['fatherName', 'motherName', 'maritalStatus', 'spouseName', 'childrenCount'],
    education: [
      'highestQualification',
      'courseName',
      'institutionName',
      'universityName',
      'yearOfPassing',
      'gradeOrPercentage',
    ],
    employment: [
      'employeeId',
      'employeeDesignation',
      'employeeDepartment',
      'employmentType',
      'joiningDate',
      'workLocation',
      'currentEmployer',
      'employerHrName',
      'employerHrPhone',
      'employerHrEmail',
    ],
  };
  for (const [section, fields] of Object.entries(disabledSectionFields)) {
    if (
      !candidateFormConfig.sections[section].enabled &&
      fields.some((field) => data[field] !== undefined)
    ) {
      throw new BadRequestError(
        `${section} details are not enabled for this client’s candidate form.`,
      );
    }
  }
  if (data.maritalStatus !== undefined) {
    const allowedStatuses = new Set(['SINGLE', 'MARRIED', 'DIVORCED', 'WIDOWED', 'SEPARATED']);
    data.maritalStatus =
      typeof data.maritalStatus === 'string' ? data.maritalStatus.trim().toUpperCase() : '';
    if (data.maritalStatus && !allowedStatuses.has(data.maritalStatus)) {
      throw new BadRequestError('Marital status is invalid.');
    }
    if (!data.maritalStatus) data.maritalStatus = null;
  }
  if (data.spouseName !== undefined) {
    if (data.spouseName !== null && typeof data.spouseName !== 'string') {
      throw new BadRequestError('Spouse name must be text.');
    }
    data.spouseName = typeof data.spouseName === 'string' ? data.spouseName.trim() || null : null;
    if (data.spouseName?.length > 255)
      throw new BadRequestError('Spouse name cannot exceed 255 characters.');
  }
  if (
    (data.maritalStatus ?? invitation.candidate.maritalStatus) !== 'MARRIED' &&
    data.spouseName !== undefined
  ) {
    data.spouseName = null;
  }
  if (data.childrenCount !== undefined) {
    if (data.childrenCount === '' || data.childrenCount === null) {
      data.childrenCount = null;
    } else if (
      !Number.isInteger(data.childrenCount) ||
      data.childrenCount < 0 ||
      data.childrenCount > 20
    ) {
      throw new BadRequestError('Number of children must be between 0 and 20.');
    }
  }
  if (data.candidateNotes !== undefined) {
    if (data.candidateNotes !== null && typeof data.candidateNotes !== 'string') {
      throw new BadRequestError('Notes must be text.');
    }
    data.candidateNotes =
      typeof data.candidateNotes === 'string' ? data.candidateNotes.trim() || null : null;
    if (data.candidateNotes?.length > 2000)
      throw new BadRequestError('Notes cannot exceed 2,000 characters.');
  }
  if (payload.educationHistory !== undefined) {
    if (!candidateFormConfig.sections.education.enabled) {
      throw new BadRequestError(
        'Education details are not enabled for this client’s candidate form.',
      );
    }
    const dynamicEducationSections = getClientFormSections(candidateFormConfig, 'EDUCATION');
    const maximumEducationRecords =
      dynamicEducationSections.length > 0
        ? Math.min(
            50,
            ...dynamicEducationSections.map((section) =>
              section.repeatable === true ? section.maxItems ?? 10 : 1,
            ),
          )
        : 5;
    if (
      !Array.isArray(payload.educationHistory) ||
      payload.educationHistory.length > maximumEducationRecords
    ) {
      throw new BadRequestError(
        `Provide no more than ${maximumEducationRecords} education records.`,
      );
    }
    if (dynamicEducationSections.length > 0) {
      const previousEducationRecords = new Map(
        (Array.isArray(invitation.candidate.educationHistory)
          ? invitation.candidate.educationHistory
          : []
        )
          .filter((record) => record && typeof record === 'object')
          .map((record) => [record.id, record]),
      );
      const dynamicFields = new Map(
        dynamicEducationSections.flatMap((section) =>
          (section.fields || [])
            .filter((field) => field.enabled !== false)
            .map((field) => [field.key, field]),
        ),
      );
      data.educationHistory = payload.educationHistory.map((record) => {
        if (!record || typeof record !== 'object' || Array.isArray(record)) {
          throw new BadRequestError('Each education record must be an object.');
        }
        const id = typeof record.id === 'string' ? record.id.trim() : '';
        if (!/^[a-zA-Z0-9_-]{1,64}$/.test(id)) {
          throw new BadRequestError('Each education record must have a valid ID.');
        }
        if (Object.keys(record).some((key) => key !== 'id' && !dynamicFields.has(key))) {
          throw new BadRequestError('An education record contains an unsupported field.');
        }
        const normalized = { id };
        for (const field of dynamicFields.values()) {
          const value = record[field.key];
          if (field.type === 'checkbox') {
            if (value !== undefined && typeof value !== 'boolean') {
              throw new BadRequestError(
                `${field.label || field.key} must be selected as true or false.`,
              );
            }
            normalized[field.key] = value === true;
          } else if (field.type === 'gps') {
            if (value !== undefined && value !== null) {
              if (
                typeof value !== 'object' ||
                Array.isArray(value) ||
                !Number.isFinite(value.latitude) ||
                !Number.isFinite(value.longitude) ||
                value.latitude < -90 ||
                value.latitude > 90 ||
                value.longitude < -180 ||
                value.longitude > 180
              ) {
                throw new BadRequestError(
                  `${field.label || field.key} must contain valid coordinates.`,
                );
              }
              normalized[field.key] = {
                latitude: value.latitude,
                longitude: value.longitude,
                ...(Number.isFinite(value.accuracy) ? { accuracy: value.accuracy } : {}),
              };
            } else {
              normalized[field.key] = null;
            }
          } else {
            if (value !== undefined && value !== null && typeof value !== 'string') {
              throw new BadRequestError(`${field.label || field.key} must be text.`);
            }
            const text = typeof value === 'string' ? value.trim() : '';
            if (text.length > 5000) {
              throw new BadRequestError(
                `${field.label || field.key} cannot exceed 5,000 characters.`,
              );
            }
            if (
              field.type === 'email' &&
              text &&
              !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)
            ) {
              throw new BadRequestError(
                `Enter a valid ${String(field.label || field.key).toLowerCase()}.`,
              );
            }
            if (
              field.type === 'select' &&
              text &&
              Array.isArray(field.options) &&
              !field.options.includes(text) &&
              previousEducationRecords.get(id)?.[field.key] !== text
            ) {
              throw new BadRequestError(`Select a valid option for ${field.label || field.key}.`);
            }
            if (field.type === 'date' && text && !/^\d{4}-\d{2}-\d{2}$/.test(text)) {
              throw new BadRequestError(`${field.label || field.key} must be a valid date.`);
            }
            if (field.type === 'number' && text && !Number.isFinite(Number(text))) {
              throw new BadRequestError(`${field.label || field.key} must be a valid number.`);
            }
            normalized[field.key] = text || null;
          }
        }
        return normalized;
      });
    } else {
    data.educationHistory = payload.educationHistory.map((record) => {
      if (!record || typeof record !== 'object' || Array.isArray(record)) {
        throw new BadRequestError('Each education record must be an object.');
      }
      const allowedFields = new Set(['id', ...Object.keys(EDUCATION_HISTORY_FIELDS)]);
      if (Object.keys(record).some((key) => !allowedFields.has(key))) {
        throw new BadRequestError('An education record contains an unsupported field.');
      }
      const id = typeof record.id === 'string' ? record.id.trim() : '';
      if (!/^[a-zA-Z0-9_-]{1,64}$/.test(id))
        throw new BadRequestError('Each education record must have a valid ID.');
      const normalized = { id };
      for (const [field, maxLength] of Object.entries(EDUCATION_HISTORY_FIELDS)) {
        const value = record[field];
        if (value !== undefined && value !== null && typeof value !== 'string') {
          throw new BadRequestError(`${field} must be text.`);
        }
        const text = typeof value === 'string' ? value.trim() : '';
        if (text.length > maxLength)
          throw new BadRequestError(`${field} cannot exceed ${maxLength} characters.`);
        normalized[field] = field === 'employerHrEmail' ? text.toLowerCase() || null : text || null;
      }
      if (normalized.yearOfPassing) {
        const year = Number(normalized.yearOfPassing);
        if (
          !/^\d{4}$/.test(normalized.yearOfPassing) ||
          year < 1950 ||
          year > new Date().getFullYear() + 1
        ) {
          throw new BadRequestError('Enter a valid 4-digit year of passing.');
        }
      }
      return normalized;
    });
    }
    if (
      new Set(data.educationHistory.map((record) => record.id)).size !==
      data.educationHistory.length
    ) {
      throw new BadRequestError('Education record IDs must be unique.');
    }
    const highest = data.educationHistory[0] || {};
    const legacyValue = (key) => {
      if (dynamicEducationSections.length === 0) return highest[key] || null;
      const aliases = EDUCATION_FIELD_ALIASES[key] || [key];
      const field = dynamicEducationSections
        .flatMap((section) => section.fields || [])
        .find((item) => aliases.includes(item.key));
      const value = field ? highest[field.key] : null;
      return typeof value === 'string' ? value || null : null;
    };
    data.highestQualification = legacyValue('qualification');
    data.courseName = legacyValue('courseName');
    data.institutionName = legacyValue('institutionName');
    data.universityName = legacyValue('universityName');
    data.yearOfPassing = legacyValue('yearOfPassing');
    data.gradeOrPercentage = legacyValue('gradeOrPercentage');
  }
  if (payload.employmentHistory !== undefined) {
    if (!candidateFormConfig.sections.employment.enabled) {
      throw new BadRequestError(
        'employment details are not enabled for this client’s candidate form.',
      );
    }
    const dynamicEmploymentSections = getClientFormSections(candidateFormConfig, 'EMPLOYMENT');
    if (dynamicEmploymentSections.length > 0) {
      if (!Array.isArray(payload.employmentHistory)) {
        throw new BadRequestError('Provide valid employment records.');
      }
      const requestedFresher = payload.employmentHistory.some(
        (record) => record && record.isFresher === true,
      );
      if (requestedFresher && !candidateFormConfig.fresherOptionEnabled) {
        throw new BadRequestError('The fresher option is not enabled for this client’s candidate form.');
      }
      const existingHistory = Array.isArray(invitation.candidate.employmentHistory)
        ? invitation.candidate.employmentHistory.filter((record) => record && typeof record === 'object')
        : [];
      const dynamicFields = dynamicEmploymentSections
        .flatMap((section) => section.fields || [])
        .filter((field) => field.enabled !== false);
      const currentStatusFields = dynamicFields.filter((field) =>
        ['currently_employed', 'currentlyEmployed'].includes(field.key),
      );
      const dynamicFieldByKey = new Map(dynamicFields.map((field) => [field.key, field]));
      const allowedRecordFields = new Set([
        'id',
        'isCurrent',
        'isFresher',
        'startDate',
        'endDate',
        ...Object.keys(EMPLOYMENT_HISTORY_FIELDS),
        ...dynamicFieldByKey.keys(),
      ]);
      for (const record of payload.employmentHistory) {
        if (!record || typeof record !== 'object' || Array.isArray(record)) {
          throw new BadRequestError('Each employment record must be an object.');
        }
        if (Object.keys(record).some((key) => !allowedRecordFields.has(key))) {
          throw new BadRequestError('An employment record contains an unsupported field.');
        }
      }
      let normalizedRecords;
      if (requestedFresher) {
        normalizedRecords = existingHistory.map((record) => ({ ...record }));
      } else {
        normalizedRecords = payload.employmentHistory.map((record, index) => {
          if (!record || typeof record !== 'object' || Array.isArray(record)) {
            throw new BadRequestError('Each employment record must be an object.');
          }
          const suppliedId = typeof record.id === 'string' ? record.id.trim() : '';
          if (
            record.id !== undefined &&
            (typeof record.id !== 'string' || !/^[a-zA-Z0-9_-]{1,64}$/.test(suppliedId))
          ) {
            throw new BadRequestError('Each employment record must have a valid ID.');
          }
          const normalized = {
            id: suppliedId || `employment-record-${index + 1}`,
            isCurrent: false,
          };
          for (const [field, maxLength] of Object.entries(EMPLOYMENT_HISTORY_FIELDS)) {
            const value = record[field];
            if (value !== undefined && value !== null && typeof value !== 'string') {
              throw new BadRequestError(`${field} must be text.`);
            }
            const text = typeof value === 'string' ? value.trim() : '';
            if (text.length > maxLength)
              throw new BadRequestError(`${field} cannot exceed ${maxLength} characters.`);
            normalized[field] = field === 'employerHrEmail' ? text.toLowerCase() || null : text || null;
          }
          for (const [fieldKey, field] of dynamicFieldByKey) {
            const value = record[fieldKey];
            if (value === undefined || value === null || value === '') continue;
            if (field.type === 'gps') {
              if (
                typeof value !== 'object' ||
                Array.isArray(value) ||
                !Number.isFinite(value.latitude) ||
                value.latitude < -90 ||
                value.latitude > 90 ||
                !Number.isFinite(value.longitude) ||
                value.longitude < -180 ||
                value.longitude > 180 ||
                (value.accuracy !== undefined &&
                  (!Number.isFinite(value.accuracy) || value.accuracy < 0))
              ) {
                throw new BadRequestError(`${field.label || fieldKey} must be a valid location.`);
              }
              normalized[fieldKey] = {
                latitude: value.latitude,
                longitude: value.longitude,
                ...(value.accuracy !== undefined ? { accuracy: value.accuracy } : {}),
              };
              continue;
            }
            if (field.type === 'checkbox') {
              if (typeof value !== 'boolean') {
                throw new BadRequestError(`${field.label || fieldKey} must be a boolean.`);
              }
              normalized[fieldKey] = value;
              continue;
            }
            if (typeof value !== 'string' && typeof value !== 'number') {
              throw new BadRequestError(`${field.label || fieldKey} must be text.`);
            }
            const text = String(value).trim();
            if (text.length > 2000) {
              throw new BadRequestError(`${field.label || fieldKey} cannot exceed 2000 characters.`);
            }
            if (field.type === 'select' && field.options?.length && !field.options.includes(text)) {
              throw new BadRequestError(`Choose a valid ${field.label || fieldKey}.`);
            }
            normalized[fieldKey] = text || null;
          }
          const currentValue = currentStatusFields
            .map((field) => normalized[field.key])
            .find((value) => value !== undefined);
          const isCurrent =
            candidateFormConfig.currentEmploymentEnabled &&
            (currentValue !== undefined ? currentValue === 'Yes' || currentValue === true : index === 0);
          if (isCurrent && !candidateFormConfig.currentEmploymentEnabled) {
            throw new BadRequestError('Current employment is not enabled for this client’s candidate form.');
          }
          if (!isCurrent && !candidateFormConfig.pastEmploymentEnabled) {
            throw new BadRequestError('Past employment is not enabled for this client’s candidate form.');
          }
          normalized.isCurrent = isCurrent;
          const aliases = {
            employer_name: 'employerName',
            job_title: 'designation',
            employment_start_date: 'startDate',
            employment_end_date: 'endDate',
          };
          for (const [fieldKey, legacyKey] of Object.entries(aliases)) {
            if (normalized[fieldKey] !== undefined) {
              normalized[legacyKey] =
                typeof normalized[fieldKey] === 'string'
                  ? normalized[fieldKey].trim() || null
                  : normalized[fieldKey];
            }
          }
          for (const dateField of ['startDate', 'endDate']) {
            if (normalized[dateField]) {
              const date = parseDateValue(normalized[dateField], `Employment ${dateField === 'startDate' ? 'start' : 'end'} date`);
              normalized[dateField] = date.toISOString().slice(0, 10);
            }
          }
          if (normalized.startDate && normalized.endDate && normalized.endDate < normalized.startDate) {
            throw new BadRequestError('Employment end date cannot be before the start date.');
          }
          if (isCurrent && normalized.endDate) {
            throw new BadRequestError('Current employment cannot have an end date.');
          }
          return normalized;
        });
      }
      const preservedHiddenRecords = requestedFresher
        ? []
        : existingHistory.filter((record) =>
            record.isCurrent === true
              ? !candidateFormConfig.currentEmploymentEnabled
              : !candidateFormConfig.pastEmploymentEnabled,
          );
      const knownIds = new Set(normalizedRecords.map((record) => record.id));
      normalizedRecords.push(
        ...preservedHiddenRecords.filter((record) => !knownIds.has(record.id)),
      );
      if (
        normalizedRecords.filter((record) => record.isCurrent === true).length > 1
      ) {
        throw new BadRequestError('Only one employer can be marked as current.');
      }
      if (
        new Set(normalizedRecords.map((record) => record.id)).size !== normalizedRecords.length
      ) {
        throw new BadRequestError('Employment record IDs must be unique.');
      }
      if (requestedFresher && normalizedRecords.length > 0) {
        const currentRecord = normalizedRecords.find((record) => record.isCurrent === true);
        if (currentRecord) currentRecord.isFresher = true;
        else {
          normalizedRecords.push({
            id: CURRENT_EMPLOYMENT_RECORD_ID,
            isCurrent: true,
            isFresher: true,
          });
        }
      } else if (requestedFresher) {
        normalizedRecords.push({
          id: CURRENT_EMPLOYMENT_RECORD_ID,
          isCurrent: true,
          isFresher: true,
        });
      }
      for (const section of dynamicEmploymentSections) {
        const activeRecords = normalizedRecords.filter((record) =>
          record.isCurrent === true
            ? candidateFormConfig.currentEmploymentEnabled
            : candidateFormConfig.pastEmploymentEnabled,
        );
        if (
          !requestedFresher &&
          (candidateFormConfig.currentEmploymentEnabled || candidateFormConfig.pastEmploymentEnabled) &&
          activeRecords.length >
            (section.repeatable === true ? section.maxItems ?? 10 : 1)
        ) {
          throw new BadRequestError(
            `Provide no more than ${section.repeatable === true ? section.maxItems ?? 10 : 1} employer records.`,
          );
        }
      }
      data.employmentHistory = normalizedRecords;
      if (!requestedFresher && candidateFormConfig.currentEmploymentEnabled) {
        const current = normalizedRecords.find((record) => record.isCurrent === true);
        if (current) {
          const currentValue = (dynamicKey, legacyKey) => {
            const value = current[dynamicKey] ?? current[legacyKey];
            return typeof value === 'string' ? value.trim() || null : null;
          };
          data.currentEmployer = currentValue('employer_name', 'employerName');
          data.employeeId = current.employeeId ?? null;
          data.employeeDesignation = currentValue('job_title', 'designation');
          data.employeeDepartment = current.department ?? null;
          data.employmentType = current.employmentType ?? null;
          data.joiningDate = currentValue('employment_start_date', 'startDate')
            ? parseDateValue(currentValue('employment_start_date', 'startDate'), 'Employment start date')
            : null;
          data.workLocation = current.workLocation ?? null;
          data.employerHrName = current.employerHrName ?? null;
          data.employerHrPhone = current.employerHrPhone ?? null;
          data.employerHrEmail = current.employerHrEmail ?? null;
        } else {
          data.currentEmployer = null;
          data.employeeId = null;
          data.employeeDesignation = null;
          data.employeeDepartment = null;
          data.employmentType = null;
          data.joiningDate = null;
          data.workLocation = null;
          data.employerHrName = null;
          data.employerHrPhone = null;
          data.employerHrEmail = null;
        }
      }
    } else {
    if (
      !Array.isArray(payload.employmentHistory) ||
      payload.employmentHistory.length < 1 ||
      !payload.employmentHistory[0] ||
      typeof payload.employmentHistory[0] !== 'object' ||
      Array.isArray(payload.employmentHistory[0])
    ) {
      throw new BadRequestError('Provide a current employment record.');
    }
    const requestedFresher = payload.employmentHistory[0].isFresher === true;
    if (requestedFresher && !candidateFormConfig.fresherOptionEnabled) {
      throw new BadRequestError('The fresher option is not enabled for this client’s candidate form.');
    }
    const shouldPreservePastRecords =
      !candidateFormConfig.pastEmploymentEnabled || requestedFresher;
    const existingPastRecords = Array.isArray(invitation.candidate.employmentHistory)
      ? invitation.candidate.employmentHistory.filter((record) => record && record.isCurrent !== true)
      : [];
    const employmentRecords = shouldPreservePastRecords
      ? [payload.employmentHistory[0], ...existingPastRecords]
      : payload.employmentHistory;
    if (
      candidateFormConfig.pastEmploymentEnabled &&
      !requestedFresher &&
      employmentRecords.length > candidateFormConfig.maxPastEmploymentRecords + 1
    ) {
      throw new BadRequestError(
        `Provide no more than ${candidateFormConfig.maxPastEmploymentRecords} past employer records.`,
      );
    }
    data.employmentHistory = employmentRecords.map((record, index) => {
      if (
        !record ||
        typeof record !== 'object' ||
        Array.isArray(record) ||
        record.isCurrent !== (index === 0)
      ) {
        throw new BadRequestError(
          'The first employment record must be current and all other records must be past employment.',
        );
      }
      const allowedRecordFields = new Set([
        'id',
        'isCurrent',
        'isFresher',
        'startDate',
        'endDate',
        ...Object.keys(EMPLOYMENT_HISTORY_FIELDS),
      ]);
      if (Object.keys(record).some((field) => !allowedRecordFields.has(field))) {
        throw new BadRequestError('An employment record contains an unsupported field.');
      }
      const suppliedId = typeof record.id === 'string' ? record.id.trim() : '';
      if (
        record.id !== undefined &&
        (typeof record.id !== 'string' || !/^[a-zA-Z0-9_-]{1,64}$/.test(suppliedId))
      ) {
        throw new BadRequestError('Each employment record must have a valid ID.');
      }
      const normalized = {
        id: index === 0 ? CURRENT_EMPLOYMENT_RECORD_ID : suppliedId || `employment-past-${index}`,
        isCurrent: index === 0,
      };
      if (index === 0) {
        if (record.isFresher !== undefined && typeof record.isFresher !== 'boolean') {
          throw new BadRequestError('The fresher selection must be a boolean.');
        }
        normalized.isFresher = record.isFresher === true;
      }
      for (const [field, maxLength] of Object.entries(EMPLOYMENT_HISTORY_FIELDS)) {
        const value = record[field];
        if (value !== undefined && value !== null && typeof value !== 'string') {
          throw new BadRequestError(`${field} must be text.`);
        }
        const text = typeof value === 'string' ? value.trim() : '';
        if (text.length > maxLength)
          throw new BadRequestError(`${field} cannot exceed ${maxLength} characters.`);
        normalized[field] = text || null;
      }
      const startDate = record.startDate
        ? parseDateValue(record.startDate, 'Employment start date')
        : null;
      const endDate = record.endDate ? parseDateValue(record.endDate, 'Employment end date') : null;
      if (normalized.employerHrPhone && !/^[+()\-\s\d]{7,18}$/.test(normalized.employerHrPhone)) {
        throw new BadRequestError('Enter a valid employer HR contact number.');
      }
      if (
        normalized.employerHrEmail &&
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized.employerHrEmail)
      ) {
        throw new BadRequestError('Enter a valid employer HR email address.');
      }
      if (index === 0 && endDate)
        throw new BadRequestError('Current employment cannot have an end date.');
      if (startDate && endDate && endDate < startDate) {
        throw new BadRequestError('Employment end date cannot be before the start date.');
      }
      normalized.startDate = startDate ? startDate.toISOString().slice(0, 10) : null;
      normalized.endDate = endDate ? endDate.toISOString().slice(0, 10) : null;
      return normalized;
    });
    if (
      new Set(data.employmentHistory.map((record) => record.id)).size !==
      data.employmentHistory.length
    ) {
      throw new BadRequestError('Employment record IDs must be unique.');
    }
    const current = data.employmentHistory[0];
    data.currentEmployer = current.employerName;
    data.employeeId = current.employeeId;
    data.employeeDesignation = current.designation;
    data.employeeDepartment = current.department;
    data.employmentType = current.employmentType;
    data.joiningDate = current.startDate
      ? parseDateValue(current.startDate, 'Employment start date')
      : null;
    data.workLocation = current.workLocation;
    data.employerHrName = current.employerHrName;
    data.employerHrPhone = current.employerHrPhone;
    data.employerHrEmail = current.employerHrEmail;
    }
  }
  validateIdentityValues(data);
  for (const field of IDENTITY_FIELDS) {
    if (data[field.key] !== undefined)
      data[field.key] = normalizeIdentityValue(field.key, data[field.key]) || null;
  }
  if (data.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email))
    throw new BadRequestError('Email address must be valid.');
  if (data.employerHrEmail !== undefined) {
    data.employerHrEmail =
      typeof data.employerHrEmail === 'string'
        ? data.employerHrEmail.trim().toLowerCase() || null
        : data.employerHrEmail;
    if (data.employerHrEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.employerHrEmail)) {
      throw new BadRequestError('Enter a valid employer HR email address.');
    }
  }
  for (const dateField of ['dateOfBirth', 'joiningDate']) {
    if (data[dateField] === '') {
      data[dateField] = null;
    } else if (data[dateField]) {
      data[dateField] = parseDateValue(data[dateField], dateField);
    }
  }
  if (!Object.keys(data).length)
    throw new BadRequestError('Provide at least one detail to update.');
  const nextStatus =
    updateStatus &&
    ['PENDING', 'INVITED', 'IN_PROGRESS', 'DETAILS_SUBMITTED', 'COMPLETED'].includes(
      invitation.candidate.status,
    )
      ? 'IN_PROGRESS'
      : invitation.candidate.status;
  await prisma.candidate.update({
    where: { id: invitation.candidateId },
    data: {
      ...data,
      status: nextStatus,
      ...(currentUser?.id ? { updatedById: currentUser.id } : {}),
    },
  });
  if (updateStatus) await syncCandidateIntakeStatus(invitation.candidateId, nextStatus);
};

const updateProfile = async (token, payload) => {
  const invitation = await findInvitation(token);
  await updateProfileData(invitation, payload);
  return getPortal(token);
};

const validateDynamicResponses = (snapshot, responses) => {
  if (!responses || typeof responses !== 'object' || Array.isArray(responses)) {
    throw new BadRequestError('Candidate form responses must be an object.');
  }
  if (Buffer.byteLength(JSON.stringify(responses), 'utf8') > 1024 * 1024) {
    throw new BadRequestError('Candidate form responses cannot exceed 1 MB.');
  }
  const forms = new Map((snapshot.forms || []).map((form) => [form.formKey, form]));
  if (Object.keys(responses).some((formKey) => !forms.has(formKey))) {
    throw new BadRequestError('Candidate form responses contain an unknown form.');
  }
  for (const [formKey, formResponse] of Object.entries(responses)) {
    if (!formResponse || typeof formResponse !== 'object' || Array.isArray(formResponse)) {
      throw new BadRequestError(`Responses for ${formKey} must be an object.`);
    }
    const form = forms.get(formKey);
    const sections = new Map((form.definition?.sections || []).map((section) => [section.id, section]));
    if (Object.keys(formResponse).some((sectionId) => !sections.has(sectionId))) {
      throw new BadRequestError(`Responses for ${formKey} contain an unknown section.`);
    }
    for (const [sectionId, sectionResponse] of Object.entries(formResponse)) {
      const section = sections.get(sectionId);
      const records = section.repeatable
        ? sectionResponse
        : [sectionResponse];
      if (
        !Array.isArray(records) ||
        (section.repeatable
          ? records.length > (section.maxItems ?? 10)
          : records.length !== 1) ||
        records.some((record) => !record || typeof record !== 'object' || Array.isArray(record))
      ) {
        throw new BadRequestError(`Responses for ${section.label} have an invalid shape.`);
      }
      const fields = new Map((section.fields || []).map((field) => [field.key, field]));
      const policeRecordIds = new Set();
      const policeRecordIdsEnabled =
        POLICE_VERIFICATION_FORM_TYPES.has(form.checkType) && section.repeatable === true;
      for (const record of records) {
        if (
          Object.keys(record).some(
            (key) =>
              (key !== '__recordId' || !policeRecordIdsEnabled) &&
              (!fields.has(key) || fields.get(key).enabled === false),
          )
        ) {
          throw new BadRequestError(`Responses for ${section.label} contain an unsupported field.`);
        }
        if (policeRecordIdsEnabled) {
          const recordId = record.__recordId;
          if (
            typeof recordId !== 'string' ||
            !/^[a-zA-Z0-9_-]{1,64}$/.test(recordId) ||
            policeRecordIds.has(recordId)
          ) {
            throw new BadRequestError(
              `Each ${section.label} record must have a unique, valid identifier.`,
            );
          }
          policeRecordIds.add(recordId);
        }
        for (const [key, value] of Object.entries(record)) {
          if (key === '__recordId') continue;
          const field = fields.get(key);
          if (value === null || value === '') continue;
          if (field.type === 'checkbox' && typeof value !== 'boolean') {
            throw new BadRequestError(`${field.label} must be a checkbox value.`);
          }
          if (
            field.type === 'gps' &&
            (!value ||
              typeof value !== 'object' ||
              Array.isArray(value) ||
              !Number.isFinite(value.latitude) ||
              value.latitude < -90 ||
              value.latitude > 90 ||
              !Number.isFinite(value.longitude) ||
              value.longitude < -180 ||
              value.longitude > 180 ||
              !Number.isFinite(value.accuracy) ||
              value.accuracy < 0 ||
              Object.keys(value).some(
                (property) => !['latitude', 'longitude', 'accuracy'].includes(property),
              ))
          ) {
            throw new BadRequestError(`${field.label} must be a valid GPS location.`);
          }
          if (field.type === 'number' && (typeof value !== 'number' || !Number.isFinite(value))) {
            throw new BadRequestError(`${field.label} must be a number.`);
          }
          if (
            !['checkbox', 'number', 'gps'].includes(field.type) &&
            typeof value !== 'string'
          ) {
            throw new BadRequestError(`${field.label} must be text.`);
          }
          if (typeof value === 'string' && value.length > 5000) {
            throw new BadRequestError(`${field.label} cannot exceed 5,000 characters.`);
          }
          if (
            field.type === 'email' &&
            value &&
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
          ) {
            throw new BadRequestError(`Enter a valid ${field.label.toLowerCase()}.`);
          }
          if (field.type === 'select' && !field.options.includes(value)) {
            throw new BadRequestError(`Select a valid option for ${field.label}.`);
          }
          if (field.type === 'date' && value && !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
            throw new BadRequestError(`${field.label} must be a valid date.`);
          }
        }
        if (form.checkType === 'IDENTITY') validateIdentityValues(record);
        if (
          POLICE_VERIFICATION_FORM_TYPES.has(form.checkType) &&
          typeof record.duration_from === 'string' &&
          typeof record.duration_to === 'string' &&
          record.duration_from &&
          record.duration_to &&
          record.duration_to < record.duration_from
        ) {
          throw new BadRequestError(
            'The police verification duration end date must be on or after the start date.',
          );
        }
      }
    }
  }
  return responses;
};

const saveDynamicResponses = async (token, payload) => {
  const invitation = await findInvitation(token);
  const activeCase = invitation.candidate.bgvCases[0];
  if (!activeCase?.formConfigSnapshot || !Array.isArray(activeCase.formConfigSnapshot.forms)) {
    throw new ConflictError('This case does not use a dynamic candidate form.');
  }
  if (isPortalLocked(invitation.candidate)) {
    throw new ConflictError('Candidate form responses are locked after consent or case completion.');
  }
  const responses = validateDynamicResponses(activeCase.formConfigSnapshot, payload.responses);
  await prisma.candidateFormSubmission.upsert({
    where: { caseId: activeCase.id },
    create: {
      caseId: activeCase.id,
      candidateId: invitation.candidateId,
      responses,
    },
    update: { responses },
  });
  return getPortal(token);
};

const saveDynamicResponsesByCompany = async ({
  candidateId,
  companyId,
  currentUser,
  responses,
}) => {
  if (!companyId && currentUser?.role?.isSuperAdmin !== true)
    throw new NotFoundError('Candidate not found.');
  const candidate = await prisma.candidate.findFirst({
    where: { id: candidateId, ...(companyId ? { companyId } : {}), isDeleted: false },
    include: {
      bgvCases: {
        orderBy: { createdAt: 'desc' },
        take: 1,
        include: { formSubmission: true },
      },
    },
  });
  if (!candidate) throw new NotFoundError('Candidate not found.');
  const activeCase = candidate.bgvCases[0];
  if (!activeCase?.formConfigSnapshot || !Array.isArray(activeCase.formConfigSnapshot.forms)) {
    throw new ConflictError('This case does not use a dynamic candidate form.');
  }
  const validatedResponses = validateDynamicResponses(activeCase.formConfigSnapshot, responses);
  await prisma.candidateFormSubmission.upsert({
    where: { caseId: activeCase.id },
    create: {
      caseId: activeCase.id,
      candidateId,
      responses: validatedResponses,
    },
    update: { responses: validatedResponses },
  });
  return candidate.companyId;
};

const updateProfileByCompany = async ({ candidateId, companyId, payload, currentUser }) => {
  if (!companyId && currentUser?.role?.isSuperAdmin !== true)
    throw new NotFoundError('Candidate not found.');
  const candidate = await prisma.candidate.findFirst({
    where: { id: candidateId, ...(companyId ? { companyId } : {}), isDeleted: false },
    include: invitationInclude.candidate.include,
  });
  if (!candidate) throw new NotFoundError('Candidate not found.');
  await updateProfileData({ candidate, candidateId }, payload, {
    allowLocked: true,
    updateStatus: false,
    currentUser,
    allowPartialReferenceSave: true,
  });
  return candidate.companyId;
};

const recordConsent = async (token, payload, request) => {
  const invitation = await findInvitation(token);
  const activeCase = invitation.candidate.bgvCases[0];
  if (activeCase && ['COMPLETED', 'CANCELLED'].includes(activeCase.status))
    throw new ConflictError('This candidate form is locked because the BGV case is finalized.');
  if (payload.consentGiven !== true)
    throw new BadRequestError('Consent must be explicitly accepted.');
  const existingConsents = [
    ...(activeCase?.consents || []),
    ...(invitation.candidate.consents || []),
  ];
  if (
    existingConsents.some(
      (consent) =>
        consent.consentType === 'BGV_CONSENT' && consent.consentGiven && !consent.revokedAt,
    )
  ) {
    throw new ConflictError('Consent has already been recorded.');
  }
  const progress = pendingFor(invitation.candidate);
  if (!progress.consentReady) {
    throw new BadRequestError(
      'Complete all required candidate form fields and uploads before submitting consent.',
    );
  }
  const data = {
    consentGiven: true,
    consentVersion: '1.1',
    consentText: consentTextFor(
      invitation.candidate.company.name,
      invitation.candidate.client?.name,
    ),
    ipAddress: request.ip,
    userAgent: request.get('user-agent'),
    consentedAt: new Date(),
    revokedAt: null,
  };
  await prisma.$transaction(async (tx) => {
    await tx.candidateConsent.create({
      data: {
        candidateId: invitation.candidateId,
        caseId: activeCase?.id || null,
        consentType: 'BGV_CONSENT',
        ...data,
      },
    });
    if (activeCase?.formConfigSnapshot) {
      await tx.candidateFormSubmission.upsert({
        where: { caseId: activeCase.id },
        create: {
          caseId: activeCase.id,
          candidateId: invitation.candidateId,
          responses: {},
          status: 'SUBMITTED',
          referenceNumber: `CFS-${activeCase.id.toUpperCase()}`,
          submittedAt: data.consentedAt,
        },
        update: {
          status: 'SUBMITTED',
          referenceNumber: `CFS-${activeCase.id.toUpperCase()}`,
          submittedAt: data.consentedAt,
        },
      });
    }
  });
  await syncCandidateIntakeStatus(invitation.candidateId, invitation.candidate.status);
  return getPortal(token);
};

const persistCandidateDocument = async ({
  invitation,
  file,
  documentType,
  documentNumber,
  customFormId,
  documentCategory,
  documentRequirementCode,
  fileUrl,
}) => {
  if (!file) throw new BadRequestError('Choose a document to upload.');
  const activeCase = invitation.candidate.bgvCases[0];
  const candidateFormConfig = getCandidateFormConfig(invitation.candidate);
  let dynamicUpload = null;
  let dynamicDocumentNumber = null;
  let clientFormUpload = false;
  if (documentRequirementCode !== undefined) {
    const form = activeCase?.formConfigSnapshot?.forms?.find((item) =>
      (item.definition?.sections || []).some((section) =>
        section.enabled !== false &&
        (section.documents || []).some(
          (document) =>
            getDynamicRequirementCode(item, section, document) === documentRequirementCode &&
            document.enabled !== false,
        ),
      ),
    );
    const section = form?.definition?.sections?.find((item) =>
      item.enabled !== false &&
      (item.documents || []).some(
        (document) =>
          getDynamicRequirementCode(form, item, document) === documentRequirementCode &&
          document.enabled !== false,
      ),
    );
    const requirement = section?.documents?.find(
      (document) => getDynamicRequirementCode(form, section, document) === documentRequirementCode,
    );
    const activePoliceCheckTypes = activeCase?.checks?.map((check) => check.type) || [];
    const clientFormRequirements = [
      ...getClientFormSections(candidateFormConfig, 'REFERENCE').flatMap((clientSection) =>
        (clientSection.documents || []).map((document) => ({
          checkType: 'REFERENCE',
          section: clientSection,
          document,
        })),
      ),
    ];
    if (!activeCase?.formConfigSnapshot) {
      clientFormRequirements.push(
        ...['EDUCATION', 'EMPLOYMENT'].flatMap((checkType) =>
          getClientFormSections(candidateFormConfig, checkType).flatMap((clientSection) =>
            (clientSection.documents || []).map((document) => ({
              checkType,
              section: clientSection,
              document,
            })),
          ),
        ),
        ...getClientPoliceForms(
          candidateFormConfig,
          activePoliceCheckTypes,
          !activeCase,
        ).flatMap(({ checkType, section: clientSection }) =>
          (clientSection.documents || []).map((document) => ({
            checkType,
            section: clientSection,
            document,
          })),
        ),
      );
    }
    const clientFormRequirement = clientFormRequirements.find(
      ({ checkType, section: clientSection, document }) =>
        (checkType === 'REFERENCE'
          ? getClientReferenceRequirementCode(clientSection, document)
          : checkType === 'EDUCATION'
            ? getClientEducationRequirementCode(clientSection, document)
            : POLICE_VERIFICATION_FORM_TYPES.has(checkType)
              ? getClientPoliceRequirementCode(checkType, clientSection, document)
              : getClientEmploymentRequirementCode(clientSection, document)) ===
          documentRequirementCode && document.enabled !== false,
    );
    const requestedRequirement = requirement || clientFormRequirement?.document;
    const extension = path.extname(file.originalname).toLowerCase();
    const extensionType = extension === '.jpeg' ? 'JPG' : extension.slice(1).toUpperCase();
    if (
      !requestedRequirement ||
      documentCategory !== undefined ||
      customFormId !== undefined ||
      !requestedRequirement.acceptedTypes?.includes(extensionType) ||
      file.size > (requestedRequirement.maxFileSizeMb ?? 10) * 1024 * 1024
    ) {
      await rejectDocumentUpload(file, 'This file does not match the requested document upload.');
    }
    if (requirement) {
      const check = activeCase.checks.find((item) => item.type === form.checkType);
      const clientEnabledPoliceForm =
        POLICE_VERIFICATION_FORM_TYPES.has(form.checkType) &&
        activeCase.formConfigSnapshot.selectedCheckTypes?.includes(form.checkType) !== true;
      if (!check && !clientEnabledPoliceForm) {
        await rejectDocumentUpload(file, 'This verification check is not active for this case.');
      }
      if (
        POLICE_VERIFICATION_FORM_TYPES.has(form.checkType) &&
        section.repeatable === true
      ) {
        const recordId = typeof documentNumber === 'string' ? documentNumber.trim() : '';
        const records =
          activeCase.formSubmission?.responses?.[form.formKey]?.[section.id];
        if (
          !/^[a-zA-Z0-9_-]{1,64}$/.test(recordId) ||
          !Array.isArray(records) ||
          !records.some((record) => record?.__recordId === recordId)
        ) {
          await rejectDocumentUpload(
            file,
            'Save the police verification address before uploading its document.',
          );
        }
        dynamicDocumentNumber = recordId;
      } else if (documentNumber !== undefined && documentNumber !== null && documentNumber !== '') {
        await rejectDocumentUpload(file, 'This document upload is not linked to a valid record.');
      }
      dynamicUpload = {
        caseId: activeCase.id,
        verificationId: check?.id ?? null,
        documentRequirementCode,
        documentNumber: dynamicDocumentNumber,
      };
    } else {
      clientFormUpload = true;
      if (
        (['EDUCATION', 'EMPLOYMENT'].includes(clientFormRequirement.checkType) ||
          POLICE_VERIFICATION_FORM_TYPES.has(clientFormRequirement.checkType)) &&
        documentNumber !== undefined &&
        (typeof documentNumber !== 'string' ||
          !/^[a-zA-Z0-9_-]{1,64}$/.test(documentNumber))
      ) {
        await rejectDocumentUpload(file, 'The record for this upload is invalid.');
      }
      if (clientFormRequirement.checkType === 'EMPLOYMENT') {
        const employmentRecords = Array.isArray(invitation.candidate.employmentHistory)
          ? invitation.candidate.employmentHistory
          : [];
        if (
          !employmentRecords.some(
            (record) =>
              record?.id === documentNumber &&
              record.isFresher !== true &&
              (record.isCurrent === true
                ? candidateFormConfig.currentEmploymentEnabled
                : candidateFormConfig.pastEmploymentEnabled),
          )
        ) {
          await rejectDocumentUpload(file, 'The employer record for this upload is unavailable.');
        }
      }
      if (POLICE_VERIFICATION_FORM_TYPES.has(clientFormRequirement.checkType)) {
        const policeRecords = Array.isArray(invitation.candidate.policeVerificationHistory)
          ? invitation.candidate.policeVerificationHistory
          : [];
        if (!policeRecords.some((record) => record?.id === documentNumber)) {
          await rejectDocumentUpload(
            file,
            'The police verification address for this upload is unavailable.',
          );
        }
      }
    }
    documentType = 'OTHER';
  }
  if (!DOCUMENT_TYPES.has(documentType))
    await rejectDocumentUpload(file, 'Document type is invalid.');
  if (
    documentCategory !== undefined &&
    !['EMPLOYMENT', 'ADDRESS', 'EDUCATION'].includes(documentCategory)
  ) {
    await rejectDocumentUpload(file, 'Document category is invalid.');
  }
  const addressVerificationLocation = documentNumber?.startsWith(
    ADDRESS_VERIFICATION_DOCUMENT_PREFIX,
  )
    ? documentNumber.slice(ADDRESS_VERIFICATION_DOCUMENT_PREFIX.length)
    : null;
  const addressLocationEnabled =
    candidateFormConfig.sections.address.enabled &&
    (addressVerificationLocation === 'current'
      ? candidateFormConfig.address.currentAddressEnabled
      : addressVerificationLocation === 'permanent'
        ? candidateFormConfig.address.permanentAddressEnabled
        : false);
  if (
    addressVerificationLocation &&
    (documentCategory !== 'ADDRESS' ||
      !['current', 'permanent'].includes(addressVerificationLocation) ||
      !addressLocationEnabled)
  ) {
    await rejectDocumentUpload(
      file,
      'This address verification location is not requested by the client.',
    );
  }
  if (documentNumber?.startsWith(CHECK_SUPPORTING_DOCUMENT_PREFIX)) {
    const category = documentNumber.slice(CHECK_SUPPORTING_DOCUMENT_PREFIX.length);
    const candidateFormConfig = getCandidateFormConfig(invitation.candidate);
    if (
      documentType !== 'OTHER' ||
      documentCategory ||
      customFormId ||
      !Object.prototype.hasOwnProperty.call(FORM_CATEGORY_SECTIONS, category) ||
      !isSupportingDocumentCategoryEnabled(
        category,
        candidateFormConfig,
        invitation.candidate.bgvCases[0],
      )
    ) {
      await rejectDocumentUpload(
        file,
        'Supporting documents are not enabled for this verification check.',
      );
    }
  }
  if (documentCategory === 'ADDRESS') {
    const addressDocument = candidateFormConfig.address.documents.find(
      (item) => item.type === documentType && item.enabled,
    );
    const requestedByCase = invitation.candidate.bgvCases[0]?.checks.some(
      (check) => check.type === documentType,
    );
    if ((!candidateFormConfig.sections.address.enabled || !addressDocument) && !requestedByCase) {
      await rejectDocumentUpload(
        file,
        'This address document type is not enabled for this client.',
      );
    }
  } else if (documentCategory === 'EMPLOYMENT') {
    const candidateFormConfig = getCandidateFormConfig(invitation.candidate);
    const employmentDocument = candidateFormConfig.employmentDocuments.find(
      (item) => item.type === documentType && item.enabled,
    );
    if (!candidateFormConfig.sections.employment.enabled || !employmentDocument) {
      await rejectDocumentUpload(
        file,
        'This employment document type is not enabled for this client.',
      );
    }
  } else if (documentCategory === 'EDUCATION') {
    const candidateFormConfig = getCandidateFormConfig(invitation.candidate);
    const educationDocument = candidateFormConfig.educationDocuments.find(
      (item) => item.type === documentType && item.enabled,
    );
    if (!candidateFormConfig.sections.education.enabled || !educationDocument) {
      await rejectDocumentUpload(
        file,
        'This education document type is not enabled for this client.',
      );
    }
  } else if (ADDRESS_DOCUMENT_TYPES.includes(documentType)) {
    const candidateFormConfig = getCandidateFormConfig(invitation.candidate);
    const addressDocument = candidateFormConfig.address.documents.find(
      (item) => item.type === documentType && item.enabled,
    );
    const requestedByCase = invitation.candidate.bgvCases[0]?.checks.some(
      (check) => check.type === documentType,
    );
    if ((!candidateFormConfig.sections.address.enabled || !addressDocument) && !requestedByCase) {
      await rejectDocumentUpload(
        file,
        'This address document type is not enabled for this client.',
      );
    }
  } else if (EMPLOYMENT_DOCUMENT_TYPES.includes(documentType) && documentType !== 'OTHER') {
    const candidateFormConfig = getCandidateFormConfig(invitation.candidate);
    if (
      !candidateFormConfig.employmentDocuments.some(
        (item) => item.type === documentType && item.enabled,
      )
    ) {
      await rejectDocumentUpload(
        file,
        'This employment document type is not enabled for this client.',
      );
    }
  }
  let storedDocumentNumber = dynamicUpload
    ? dynamicUpload.documentNumber
    : documentNumber?.trim() || null;
  let customForm = null;
  if (customFormId) {
    const candidateFormConfig = getCandidateFormConfig(invitation.candidate);
    customForm = candidateFormConfig.customForms.find(
      (item) =>
        item.id === customFormId &&
        isCustomFormEnabled(item, candidateFormConfig, invitation.candidate.bgvCases[0]),
    );
    if (!customForm) await rejectDocumentUpload(file, 'This form is not enabled for this client.');
    documentType = 'OTHER';
    storedDocumentNumber = `CUSTOM_FORM:${customForm.id}`;
  }
  const extension = path.extname(file.originalname).toLowerCase();
  if (
    ['.doc', '.docx'].includes(extension) &&
    !customForm &&
    !dynamicUpload &&
    !clientFormUpload
  ) {
    await rejectDocumentUpload(
      file,
      'Word documents can only be uploaded as completed BGV/PCC forms.',
    );
  }
  const identityField = IDENTITY_FIELDS.find((field) => field.documentType === documentType);
  if (
    identityField &&
    !dynamicUpload &&
    documentCategory === undefined &&
    !['.pdf', '.jpg', '.jpeg'].includes(extension)
  ) {
    await rejectDocumentUpload(file, 'Identity documents must be PDF, JPG or JPEG files.');
  }
  const requestedIdentityCheck = invitation.candidate.bgvCases[0]?.checks.some(
    (check) => check.type === documentType,
  );
  if (
    identityField &&
    documentCategory !== 'ADDRESS' &&
    !ADDRESS_DOCUMENT_TYPES.includes(documentType) &&
    (!candidateFormConfig.sections.identity.enabled ||
      !candidateFormConfig[identityField.key].enabled) &&
    !requestedIdentityCheck
  ) {
    await rejectDocumentUpload(
      file,
      `${identityField.label} documents are not enabled for this client’s candidate form.`,
    );
  }
  const signature = await fs.readFile(file.path);
  const mimeType = file.mimetype.toLowerCase();
  const genericMime = mimeType === 'application/octet-stream';
  const validSignature =
    extension === '.pdf'
      ? signature.subarray(0, 1024).includes(Buffer.from('%PDF-')) &&
        (mimeType === 'application/pdf' || genericMime)
      : extension === '.doc'
        ? signature
            .subarray(0, 8)
            .equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) &&
          (['application/msword', 'application/vnd.ms-word'].includes(mimeType) || genericMime)
        : extension === '.docx'
          ? signature.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04])) &&
            (mimeType ===
              'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
              genericMime)
          : ['.jpg', '.jpeg'].includes(extension)
            ? signature[0] === 0xff &&
              signature[1] === 0xd8 &&
              signature[2] === 0xff &&
              (mimeType === 'image/jpeg' || genericMime)
            : extension === '.png'
              ? signature
                  .subarray(0, 8)
                  .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) &&
                (mimeType === 'image/png' || genericMime)
              : false;
  if (
    !validSignature ||
    (documentType === 'GPS_ADDRESS_PHOTO' && !['image/jpeg', 'image/png'].includes(file.mimetype))
  ) {
    await rejectDocumentUpload(
      file,
      documentType === 'GPS_ADDRESS_PHOTO'
        ? 'GPS address photos must be valid JPG or PNG images.'
        : 'The uploaded file content does not match its file type.',
    );
  }
  const fileName =
    path
      .basename(file.originalname)
      .replace(/[\u0000-\u001f\u007f]/g, '')
      .slice(0, 255) || 'document';
  const requirementCategory =
    documentRequirementCode?.split(':', 1)[0].replace(/^CLIENT_/, '') ?? '';
  const storedDocumentCategory =
    documentCategory ??
    (['EMPLOYMENT', 'ADDRESS', 'EDUCATION'].includes(requirementCategory)
      ? requirementCategory
      : documentNumber?.startsWith(ADDRESS_VERIFICATION_DOCUMENT_PREFIX) ||
          documentNumber?.startsWith(ADDRESS_FORM_DOCUMENT_PREFIX)
        ? 'ADDRESS'
        : documentNumber?.startsWith('education-')
          ? 'EDUCATION'
          : documentNumber?.startsWith('employment-')
            ? 'EMPLOYMENT'
            : null);
  return prisma.candidateDocument.create({
    data: {
      candidateId: invitation.candidateId,
      documentType,
      documentCategory: storedDocumentCategory,
      ...(dynamicUpload
        ? {
            caseId: dynamicUpload.caseId,
            verificationId: dynamicUpload.verificationId,
            documentRequirementCode: dynamicUpload.documentRequirementCode,
          }
        : clientFormUpload
          ? { documentRequirementCode }
        : {}),
      documentNumber: storedDocumentNumber,
      fileName,
      fileUrl,
      mimeType: file.mimetype,
      fileSize: file.size,
    },
  });
};

const addDocument = async (
  token,
  file,
  documentType,
  documentNumber,
  customFormId,
  documentCategory,
  documentRequirementCode,
) => {
  const invitation = await findInvitation(token);
  if (areUploadsLocked(invitation.candidate)) {
    if (file?.path)
      await fs.unlink(file.path).catch((error) => {
        if (error.code !== 'ENOENT') throw error;
      });
    throw new ConflictError(
      'Document uploads are locked after the verification case is completed or cancelled.',
    );
  }
  if (customFormId && isPortalLocked(invitation.candidate)) {
    if (file?.path)
      await fs.unlink(file.path).catch((error) => {
        if (error.code !== 'ENOENT') throw error;
      });
    throw new ConflictError('Client-configured forms cannot be changed after consent.');
  }
  const document = await persistCandidateDocument({
    invitation,
    file,
    documentType,
    documentNumber,
    customFormId,
    documentCategory,
    documentRequirementCode,
    fileUrl: `/uploads/candidate-documents/portal/${token}/${path.basename(file?.filename || '')}`,
  });
  const status = await getPortal(token);
  await syncCandidateIntakeStatus(invitation.candidateId, invitation.candidate.status);
  return { document, status };
};

const addDocumentByCompany = async ({
  candidateId,
  companyId,
  file,
  documentType,
  documentNumber,
  customFormId,
  documentCategory,
  documentRequirementCode,
}) => {
  const candidate = await prisma.candidate.findFirst({
    where: { id: candidateId, ...(companyId ? { companyId } : {}), isDeleted: false },
    include: invitationInclude.candidate.include,
  });
  if (!candidate) {
    if (file?.path)
      await fs.unlink(file.path).catch((error) => {
        if (error.code !== 'ENOENT') throw error;
      });
    throw new NotFoundError('Candidate not found.');
  }
  const document = await persistCandidateDocument({
    invitation: { candidate, candidateId },
    file,
    documentType,
    documentNumber,
    customFormId,
    documentCategory,
    documentRequirementCode,
    fileUrl: `/uploads/candidate-documents/company/${candidateId}/${path.basename(file?.filename || '')}`,
  });
  return { document, companyId: candidate.companyId };
};

const deletePortalDocument = async (token, documentId) => {
  const invitation = await findInvitation(token);
  if (areUploadsLocked(invitation.candidate)) {
    throw new ConflictError(
      'Document uploads are locked after the verification case is completed or cancelled.',
    );
  }
  if (!/^[0-9a-f-]{36}$/i.test(documentId || ''))
    throw new NotFoundError('Uploaded form not found.');

  const document = await prisma.candidateDocument.findFirst({
    where: { id: documentId, candidateId: invitation.candidateId },
    select: { id: true, fileUrl: true, documentNumber: true },
  });
  if (!document) {
    throw new NotFoundError('Uploaded form not found.');
  }
  if (
    document.documentNumber?.startsWith('CUSTOM_FORM:') &&
    isPortalLocked(invitation.candidate)
  ) {
    throw new ConflictError('Client-configured forms cannot be changed after consent.');
  }

  const portalFileMatch =
    /^\/uploads\/candidate-documents\/portal\/([a-f0-9]{64})\/([^/\\]+)$/i.exec(document.fileUrl);
  if (!portalFileMatch)
    throw new BadRequestError(
      'Only documents uploaded through this candidate portal can be deleted here.',
    );
  const [, uploadToken, fileName] = portalFileMatch;
  if (!fileName || path.basename(fileName) !== fileName || fileName === '.' || fileName === '..') {
    throw new BadRequestError('Uploaded form file path is invalid.');
  }

  const portalUploadDirectory = path.resolve(
    process.cwd(),
    'uploads',
    'candidate-documents',
    'portal',
    uploadToken,
  );
  const filePath = path.resolve(portalUploadDirectory, fileName);
  if (path.dirname(filePath) !== portalUploadDirectory)
    throw new BadRequestError('Uploaded form file path is invalid.');

  const deleted = await prisma.candidateDocument.deleteMany({
    where: { id: document.id, candidateId: invitation.candidateId },
  });
  if (!deleted.count) throw new NotFoundError('Uploaded form not found.');
  await fs.unlink(filePath).catch((error) => {
    if (error.code !== 'ENOENT') throw error;
  });
  const status = await getPortal(token);
  await syncCandidateIntakeStatus(invitation.candidateId, invitation.candidate.status);
  return status;
};

const deleteCandidateDocumentByCompany = async ({ candidateId, companyId, documentId }) => {
  const document = await prisma.candidateDocument.findFirst({
    where: {
      id: documentId,
      candidateId,
      candidate: { ...(companyId ? { companyId } : {}), isDeleted: false },
      verificationId: null,
    },
    select: { id: true, fileUrl: true, candidate: { select: { companyId: true } } },
  });
  if (!document) throw new NotFoundError('Candidate document not found.');

  const portalFileMatch =
    /^\/uploads\/candidate-documents\/portal\/([a-f0-9]{64})\/([^/\\]+)$/i.exec(document.fileUrl);
  const companyFileMatch = new RegExp(
    `^/uploads/candidate-documents/company/${candidateId}/([^/\\\\]+)$`,
    'i',
  ).exec(document.fileUrl);
  let filePath;
  if (portalFileMatch) {
    const [, uploadToken, fileName] = portalFileMatch;
    if (
      !fileName ||
      path.basename(fileName) !== fileName ||
      fileName === '.' ||
      fileName === '..'
    ) {
      throw new BadRequestError('Uploaded form file path is invalid.');
    }
    const directory = path.resolve(
      process.cwd(),
      'uploads',
      'candidate-documents',
      'portal',
      uploadToken,
    );
    filePath = path.resolve(directory, fileName);
    if (path.dirname(filePath) !== directory)
      throw new BadRequestError('Uploaded form file path is invalid.');
  } else if (companyFileMatch) {
    const fileName = companyFileMatch[1];
    if (
      !fileName ||
      path.basename(fileName) !== fileName ||
      fileName === '.' ||
      fileName === '..'
    ) {
      throw new BadRequestError('Uploaded form file path is invalid.');
    }
    const directory = path.resolve(
      process.cwd(),
      'uploads',
      'candidate-documents',
      'company',
      candidateId,
    );
    filePath = path.resolve(directory, fileName);
    if (path.dirname(filePath) !== directory)
      throw new BadRequestError('Uploaded form file path is invalid.');
  } else {
    throw new BadRequestError('Only candidate-submitted documents can be deleted here.');
  }

  const deleted = await prisma.candidateDocument.deleteMany({
    where: { id: document.id, candidateId, verificationId: null },
  });
  if (!deleted.count) throw new NotFoundError('Candidate document not found.');
  await fs.unlink(filePath).catch((error) => {
    if (error.code !== 'ENOENT') throw error;
  });
  return document.candidate.companyId;
};

module.exports = {
  issue,
  extend,
  unlockForCorrections,
  remind,
  markCandidateInvitedIfPending,
  getPortal,
  getCandidateFormTemplate,
  getStaffStatus,
  lock,
  getCandidateIntakeStatus,
  getCandidateProgress,
  updateProfile,
  saveDynamicResponses,
  saveDynamicResponsesByCompany,
  updateProfileByCompany,
  recordConsent,
  assertPortalEditable,
  addDocument,
  addDocumentByCompany,
  deletePortalDocument,
  deleteCandidateDocumentByCompany,
};
