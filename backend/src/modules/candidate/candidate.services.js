'use strict';

const { prisma } = require('../../common/prisma');
const repo = require('./candidate.repository');

const { NotFoundError, ConflictError, BadRequestError } = require('../../utils/errors');
const { parseDateValue } = require('../../utils/date');
const {
  IDENTITY_FIELDS,
  normalizeConfig,
  normalizeIdentityValue,
  validateIdentityValues,
} = require('../client/candidate-intake-config');
const { normalizeCandidateName, hasCandidateName } = require('../../utils/candidate-name');
const { createCandidateFormPdf } = require('./candidate-form.pdf');
const candidatePortalService = require('../candidate-portal/candidate-portal.service');

const dynamicFormDto = (bgvCase) => {
  const snapshot = bgvCase?.formConfigSnapshot;
  if (!snapshot || !Array.isArray(snapshot.forms)) return null;
  return {
    caseId: bgvCase.id,
    forms: snapshot.forms,
    responses: bgvCase.formSubmission?.responses || {},
  };
};

const toDto = (candidate) => ({
  id: candidate.id,
  companyId: candidate.companyId,
  clientId: candidate.clientId,
  client: candidate.client
    ? {
        id: candidate.client.id,
        name: candidate.client.name,
        clientCode: candidate.client.clientCode,
        contactEmail: candidate.client.contactEmail,
        contactPhone: candidate.client.contactPhone,
        supportEmail: candidate.client.supportEmail,
        supportPhone: candidate.client.supportPhone,
        logoUrl: candidate.client.logoUrl,
        candidateFormConfig: normalizeConfig(candidate.client.candidateFormConfig),
      }
    : null,
  company: candidate.company
    ? {
        name: candidate.company.name,
        logoUrl: candidate.company.logoUrl,
        primaryColor: candidate.company.primaryColor,
      }
    : null,
  subclientId: candidate.subclientId || null,
  subclient: candidate.subclient
    ? {
        id: candidate.subclient.id,
        name: candidate.subclient.name,
        clientCode: candidate.subclient.clientCode,
        supportEmail: candidate.subclient.supportEmail,
        supportPhone: candidate.subclient.supportPhone,
        serviceRates: candidate.subclient.serviceRates,
        candidateFormConfig: normalizeConfig(candidate.subclient.candidateFormConfig),
      }
    : null,
  candidateCode: candidate.candidateCode,
  portalLinkExpiryDays: normalizeConfig(candidate.client?.candidateFormConfig).invitationExpiryDays,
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
  companyRemark: candidate.companyRemark,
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
  educationHistory: candidate.educationHistory || [],
  employeeId: candidate.employeeId,
  employeeDesignation: candidate.employeeDesignation,
  employeeDepartment: candidate.employeeDepartment,
  employmentType: candidate.employmentType,
  joiningDate: candidate.joiningDate,
  workLocation: candidate.workLocation,
  currentEmployer: candidate.currentEmployer,
  employerHrName: candidate.employerHrName,
  employerHrPhone: candidate.employerHrPhone,
  employerHrEmail: candidate.employerHrEmail,
  employmentHistory: candidate.employmentHistory || [],
  referenceChecks: candidate.referenceChecks || [],
  currentAddress: candidate.currentAddress,
  permanentAddress: candidate.permanentAddress,
  addressDetails:
    candidate.addressDetails && typeof candidate.addressDetails === 'object'
      ? candidate.addressDetails
      : {},
  addressVerificationLocations: candidate.addressVerificationLocations || [],
  policeVerificationHistory: Array.isArray(candidate.policeVerificationHistory)
    ? candidate.policeVerificationHistory
    : [],
  status: candidatePortalService.getCandidateIntakeStatus(candidate),
  createdById: candidate.createdById,
  updatedById: candidate.updatedById,
  createdAt: candidate.createdAt,
  updatedAt: candidate.updatedAt,
  bgvCaseCount: candidate._count?.bgvCases,
  openInsufficiencyCount: candidate.openInsufficiencyCount,
  documents:
    candidate.documents?.map((document) => ({
      id: document.id,
      verificationId: document.verificationId,
      documentType: document.documentType,
      documentCategory: document.documentCategory,
      documentNumber: document.documentNumber,
      fileName: document.fileName,
      fileUrl: document.fileUrl,
      verificationStatus: document.verificationStatus,
      uploadedAt: document.uploadedAt,
      caseId: document.caseId,
      documentRequirementCode: document.documentRequirementCode,
    })) || [],
  consents: candidate.consents || [],
  portalInvitation: candidate.portalInvitation || null,
  intakeProgress: candidatePortalService.getCandidateProgress(candidate),
  candidateFormCheckTypes: candidate.bgvCases?.length
    ? candidate.bgvCases[0].checks?.map(({ type }) => type) || []
    : null,
  candidateDynamicForm: dynamicFormDto(candidate.bgvCases?.[0]),
});

const createCandidateCode = async (clientId, companyId) => {
  const client = await prisma.client.findFirst({
    where: { id: clientId, companyId, isDeleted: false },
    select: { clientCode: true },
  });
  if (!client) throw new NotFoundError('Client not found');

  const year = new Date().getFullYear();
  const startOfYear = new Date(Date.UTC(year, 0, 1));
  const startOfNextYear = new Date(Date.UTC(year + 1, 0, 1));
  const count = await prisma.candidate.count({
    where: { companyId, clientId, createdAt: { gte: startOfYear, lt: startOfNextYear } },
  });

  return `${client.clientCode}-${year}-${String(count + 1).padStart(4, '0')}`;
};

const normalizeDateOfBirth = (value) => parseDateValue(value, 'Date of birth');

const assertClientBelongsToCompany = async (clientId, companyId) => {
  const client = await prisma.client.findFirst({
    where: { id: clientId, companyId, parentClientId: null, isDeleted: false },
    select: { id: true, candidateFormConfig: true },
  });

  return client;
};

const assertSubclientBelongsToClient = async (subclientId, clientId, companyId) => {
  if (!subclientId) return null;
  const subclient = await prisma.client.findFirst({
    where: {
      id: subclientId,
      parentClientId: clientId,
      companyId,
      isDeleted: false,
      status: 'ACTIVE',
    },
    select: { id: true },
  });
  if (!subclient)
    throw new BadRequestError('Select an active subclient under the selected client.');
  return subclient;
};

const validateCreate = async ({ payload, companyId }) => {
  const { clientId, subclientId, email, phone } = payload;

  if (!clientId) throw new BadRequestError('Client is required');
  const candidateName = normalizeCandidateName(payload);
  const normalizedEmail = email?.trim().toLowerCase() || null;

  const client = await assertClientBelongsToCompany(clientId, companyId);
  if (!client) throw new NotFoundError('Client not found');
  await assertSubclientBelongsToClient(subclientId, clientId, companyId);
  validateIdentityValues(payload);
  const intakeConfig = normalizeConfig(client.candidateFormConfig);
  for (const { key, label } of IDENTITY_FIELDS) {
    const value = payload[key];
    if (value && !intakeConfig[key].enabled) {
      throw new BadRequestError(`${label} is not enabled for this client’s candidate form.`);
    }
  }

  return {
    candidateName,
    normalizedEmail,
    dateOfBirth: normalizeDateOfBirth(payload.dateOfBirth) ?? null,
    joiningDate: normalizeDateOfBirth(payload.joiningDate) ?? null,
  };
};

const create = async ({ payload, companyId, currentUser }) => {
  const { clientId, subclientId, phone } = payload;
  const validated = await validateCreate({ payload, companyId });

  const candidate = await repo.create({
    companyId,
    clientId,
    subclientId: subclientId || null,
    candidateCode: await createCandidateCode(clientId, companyId),
    ...validated.candidateName,
    email: validated.normalizedEmail,
    phone: phone || null,
    dateOfBirth: validated.dateOfBirth,
    gender: payload.gender || null,
    fatherName: payload.fatherName || null,
    motherName: payload.motherName || null,
    maritalStatus: payload.maritalStatus || null,
    spouseName: payload.spouseName || null,
    childrenCount: payload.childrenCount ?? null,
    candidateNotes: payload.candidateNotes || null,
    aadhaarNumber: normalizeIdentityValue('aadhaarNumber', payload.aadhaarNumber) || null,
    panNumber: normalizeIdentityValue('panNumber', payload.panNumber) || null,
    uanNumber: normalizeIdentityValue('uanNumber', payload.uanNumber) || null,
    passportNumber: normalizeIdentityValue('passportNumber', payload.passportNumber) || null,
    drivingLicenseNumber:
      normalizeIdentityValue('drivingLicenseNumber', payload.drivingLicenseNumber) || null,
    voterIdNumber: normalizeIdentityValue('voterIdNumber', payload.voterIdNumber) || null,
    highestQualification: payload.highestQualification || null,
    courseName: payload.courseName || null,
    institutionName: payload.institutionName || null,
    universityName: payload.universityName || null,
    yearOfPassing: payload.yearOfPassing || null,
    gradeOrPercentage: payload.gradeOrPercentage || null,
    employeeId: payload.employeeId || null,
    employeeDesignation: payload.employeeDesignation || null,
    employeeDepartment: payload.employeeDepartment || null,
    employmentType: payload.employmentType || null,
    joiningDate: validated.joiningDate,
    workLocation: payload.workLocation || null,
    currentEmployer: payload.currentEmployer || null,
    employerHrName: payload.employerHrName || null,
    employerHrPhone: payload.employerHrPhone || null,
    employerHrEmail: payload.employerHrEmail?.trim().toLowerCase() || null,
    currentAddress: payload.currentAddress || null,
    permanentAddress: payload.permanentAddress || null,
    status: 'PENDING',
    createdById: currentUser?.id || null,
  });

  return toDto(candidate);
};

const getById = async ({ id, companyId }) => {
  const candidate = await repo.findById(id, companyId);
  if (!candidate) throw new NotFoundError('Candidate not found');
  return toDto(candidate);
};

const buildFormPdf = async ({ id, companyId, clientId }) => {
  const candidate = await repo.findById(id, companyId);
  if (!candidate || (clientId && candidate.clientId !== clientId))
    throw new NotFoundError('Candidate not found');
  return createCandidateFormPdf(toDto(candidate));
};

const list = async ({ companyId, query }) => {
  const derivedStatusFilter = ['IN_PROGRESS', 'DETAILS_SUBMITTED'].includes(query.status);
  const result = await repo.list({
    companyId,
    skip: derivedStatusFilter ? 0 : query.skip,
    limit: derivedStatusFilter ? undefined : query.limit,
    search: query.search,
    clientId: query.clientId,
    subclientId: query.subclientId,
    status: derivedStatusFilter ? ['INVITED', 'IN_PROGRESS', 'DETAILS_SUBMITTED'] : query.status,
    dateFrom: query.dateFrom,
    dateTo: query.dateTo,
    sortBy: [
      'candidateCode',
      'firstName',
      'lastName',
      'email',
      'status',
      'createdAt',
      'updatedAt',
    ].includes(query.sortBy)
      ? query.sortBy
      : 'createdAt',
    sortOrder: ['asc', 'desc'].includes(query.sortOrder) ? query.sortOrder : 'desc',
    includeDeleted: query.includeDeleted === 'true',
  });

  const items = result.items.map((candidate) => {
    const openInsufficiencyCount = (candidate.bgvCases || []).reduce(
      (count, bgvCase) =>
        count +
        (bgvCase.checks || []).reduce(
          (checkCount, check) =>
            checkCount +
            (check.events || []).filter((event) => event.metadata?.state !== 'RESOLVED').length,
          0,
        ),
      0,
    );
    return toDto({
      ...candidate,
      status: candidatePortalService.getCandidateIntakeStatus(candidate),
      openInsufficiencyCount,
    });
  });
  const matchingItems = derivedStatusFilter
    ? items.filter((candidate) => candidate.status === query.status)
    : items;

  return {
    items: derivedStatusFilter
      ? matchingItems.slice(query.skip, query.skip + query.limit)
      : matchingItems,
    total: derivedStatusFilter ? matchingItems.length : result.total,
  };
};

const listForExport = async ({ companyId, query }) => {
  const derivedStatusFilter = ['IN_PROGRESS', 'DETAILS_SUBMITTED'].includes(query.status);
  const candidates = await repo.listForExport({
    companyId,
    candidateId: query.candidateId,
    search: query.search,
    clientId: query.clientId,
    subclientId: query.subclientId,
    status: derivedStatusFilter ? ['IN_PROGRESS', 'DETAILS_SUBMITTED', 'INVITED'] : query.status,
    dateFrom: query.dateFrom,
    dateTo: query.dateTo,
    sortBy: [
      'candidateCode',
      'firstName',
      'lastName',
      'email',
      'status',
      'createdAt',
      'updatedAt',
    ].includes(query.sortBy)
      ? query.sortBy
      : 'createdAt',
    sortOrder: ['asc', 'desc'].includes(query.sortOrder) ? query.sortOrder : 'desc',
  });
  const matchingCandidates = candidates.filter(
    (candidate) =>
      !derivedStatusFilter ||
      candidatePortalService.getCandidateIntakeStatus(candidate) === query.status,
  );
  return matchingCandidates.map((candidate) => {
    const status = candidatePortalService.getCandidateIntakeStatus(candidate);
    const { client, subclient, ...details } = candidate;
    delete details.bgvCases;
    return {
      ...details,
      status,
      client: client ? { name: client.name } : null,
      subclient: subclient ? { name: subclient.name } : null,
    };
  });
};

const update = async ({ id, companyId, payload, currentUser }) => {
  const existing = await repo.findById(id, companyId);
  if (!existing) throw new NotFoundError('Candidate not found');
  const completedCase = await prisma.bGVCase.findFirst({
    where: { candidateId: id, companyId, status: 'COMPLETED' },
    select: { id: true },
  });
  if (payload.status === 'COMPLETED' && !completedCase) {
    throw new BadRequestError(
      'A candidate can be marked completed only after a BGV case is completed.',
    );
  }
  if (
    payload.status === 'DETAILS_SUBMITTED' &&
    ((existing.bgvCases?.length || 0) > 0 ||
      candidatePortalService.getCandidateProgress(existing).pendingCount > 0)
  ) {
    throw new BadRequestError(
      'Candidate details can be marked submitted only after all required form details, documents, and consent are complete.',
    );
  }
  const isCompanyRemarkOnly =
    Object.keys(payload).length === 1 &&
    Object.prototype.hasOwnProperty.call(payload, 'companyRemark');
  if (completedCase && !isCompanyRemarkOnly)
    throw new ConflictError('Candidate details cannot be changed after the BGV case is completed.');

  if (payload.clientId && payload.clientId !== existing.clientId) {
    await assertClientBelongsToCompany(payload.clientId, companyId);
  }
  if (payload.subclientId !== undefined) {
    await assertSubclientBelongsToClient(
      payload.subclientId,
      payload.clientId || existing.clientId,
      companyId,
    );
  } else if (payload.clientId && payload.clientId !== existing.clientId && existing.subclientId) {
    await assertSubclientBelongsToClient(existing.subclientId, payload.clientId, companyId);
  }
  validateIdentityValues(payload);

  const normalizedEmail = payload.email?.trim().toLowerCase() || null;

  const data = {};
  if (hasCandidateName(payload)) Object.assign(data, normalizeCandidateName(payload, existing));
  [
    'clientId',
    'subclientId',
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
    'companyRemark',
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
    'status',
  ].forEach((field) => {
    if (payload[field] !== undefined) {
      if (field === 'clientId' && !payload[field]) return;
      data[field] =
        field === 'subclientId'
          ? payload[field] || null
          : IDENTITY_FIELDS.some((identityField) => identityField.key === field)
            ? normalizeIdentityValue(field, payload[field]) || null
            : field === 'email'
              ? payload[field]?.trim().toLowerCase() || null
              : field === 'employerHrEmail'
                ? payload[field]?.trim().toLowerCase() || null
                : ['dateOfBirth', 'joiningDate'].includes(field)
                  ? normalizeDateOfBirth(payload[field])
                  : payload[field];
    }
  });
  data.updatedById = currentUser?.id || null;

  await repo.update(id, data);
  return toDto(await repo.findById(id, companyId));
};

const updateForm = async ({ id, companyId, payload, currentUser }) => {
  const updatedCompanyId = await candidatePortalService.updateProfileByCompany({
    candidateId: id,
    companyId,
    payload,
    currentUser,
  });
  return getById({ id, companyId: updatedCompanyId });
};

const updateFormResponses = async ({ id, companyId, currentUser, responses }) => {
  const updatedCompanyId = await candidatePortalService.saveDynamicResponsesByCompany({
    candidateId: id,
    companyId,
    currentUser,
    responses,
  });
  return getById({ id, companyId: companyId || updatedCompanyId });
};

const addFormDocument = async ({
  id,
  companyId,
  file,
  documentType,
  documentNumber,
  documentRequirementCode,
  customFormId,
  documentCategory,
}) => {
  const { companyId: candidateCompanyId, document } =
    await candidatePortalService.addDocumentByCompany({
      candidateId: id,
      companyId,
      file,
      documentType,
      documentNumber,
      documentRequirementCode,
      customFormId,
      documentCategory,
    });
  return { candidate: await getById({ id, companyId: companyId || candidateCompanyId }), document };
};

const deleteFormDocument = async ({ id, companyId, documentId }) => {
  const candidateCompanyId = await candidatePortalService.deleteCandidateDocumentByCompany({
    candidateId: id,
    companyId,
    documentId,
  });
  return getById({ id, companyId: companyId || candidateCompanyId });
};

const remove = async ({ id, companyId }) => {
  const existing = await repo.findById(id, companyId);
  if (!existing) throw new NotFoundError('Candidate not found');
  if ((existing._count?.bgvCases || 0) > 0) {
    throw new ConflictError('Candidates with BGV cases cannot be deleted.');
  }
  await repo.softDelete(id);
};

module.exports = {
  validateCreate,
  create,
  getById,
  buildFormPdf,
  list,
  listForExport,
  update,
  updateForm,
  updateFormResponses,
  addFormDocument,
  deleteFormDocument,
  remove,
};
