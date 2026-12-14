'use strict';

const asyncHandler = require('../../utils/asyncHandler');
const { success, created } = require('../../utils/response');
const { parsePagination, buildMeta } = require('../../utils/pagination');
const { writeAudit } = require('../../utils/audit');
const { BadRequestError, NotFoundError } = require('../../utils/errors');
const XLSX = require('xlsx');
const service = require('./candidate.services');
const v = require('./candidate.validator');
const candidatePortalService = require('../candidate-portal/candidate-portal.service');

const candidateImportColumns = [
  ['Full Name', 'fullName'],
  ['Email', 'email'],
  ['Mobile', 'phone'],
  ['Gender', 'gender'],
  ['Date of Birth', 'dateOfBirth'],
];

const candidateImportAliases = {
  firstname: 'firstName',
  middlename: 'middleName',
  lastname: 'lastName',
  fullname: 'fullName',
  candidatename: 'fullName',
  candidatefullname: 'fullName',
  email: 'email',
  emailid: 'email',
  phone: 'phone',
  phonenumber: 'phone',
  contactnumber: 'phone',
  contactno: 'phone',
  mobile: 'phone',
  mobilenumber: 'phone',
  dateofbirth: 'dateOfBirth',
  dob: 'dateOfBirth',
  gender: 'gender',
  fathername: 'fatherName',
  mothername: 'motherName',
  aadharnumber: 'aadhaarNumber',
  aadhaarnumber: 'aadhaarNumber',
  pan: 'panNumber',
  pannumber: 'panNumber',
  uan: 'uanNumber',
  uannumber: 'uanNumber',
  passportnumber: 'passportNumber',
  drivinglicensenumber: 'drivingLicenseNumber',
  voteridnumber: 'voterIdNumber',
  highestqualification: 'highestQualification',
  coursename: 'courseName',
  institutionname: 'institutionName',
  universityname: 'universityName',
  yearofpassing: 'yearOfPassing',
  gradeorpercentage: 'gradeOrPercentage',
  employeeid: 'employeeId',
  designation: 'employeeDesignation',
  employeedesignation: 'employeeDesignation',
  department: 'employeeDepartment',
  employeedepartment: 'employeeDepartment',
  employmenttype: 'employmentType',
  joiningdate: 'joiningDate',
  worklocation: 'workLocation',
  currentemployer: 'currentEmployer',
  employerhrname: 'employerHrName',
  employerhrphone: 'employerHrPhone',
  employerhremail: 'employerHrEmail',
  currentaddress: 'currentAddress',
  permanentaddress: 'permanentAddress',
};

const normalizeImportDate = (value) => {
  if (value instanceof Date && !Number.isNaN(value.getTime()))
    return value.toISOString().slice(0, 10);
  if (typeof value === 'number' && Number.isFinite(value)) {
    const date = XLSX.SSF.parse_date_code(value);
    if (date) {
      const month = String(date.m).padStart(2, '0');
      const day = String(date.d).padStart(2, '0');
      return `${date.y}-${month}-${day}`;
    }
  }
  return String(value ?? '').trim();
};

const downloadCandidateImportTemplate = asyncHandler(async (_req, res) => {
  const workbook = XLSX.utils.book_new();
  const candidatesSheet = XLSX.utils.aoa_to_sheet([
    candidateImportColumns.map(([label]) => label),
  ]);
  candidatesSheet['!cols'] = candidateImportColumns.map(([label]) => ({
    wch: Math.min(Math.max(label.length + 2, 16), 32),
  }));
  XLSX.utils.book_append_sheet(workbook, candidatesSheet, 'Candidates');
  const instructions = [
    ['Candidate import instructions'],
    ['Required: Full Name. Email, Mobile, Gender, and Date of Birth are optional.'],
    ['Date of Birth is optional; when provided, use YYYY-MM-DD.'],
    ['Example Full Name: Achal. A single-word full name is accepted.'],
    ['The client is selected on the import form; do not add a Client ID column.'],
    ['Use one candidate per row. Date of Birth may be left blank.'],
    ['When provided, Date of Birth must use YYYY-MM-DD (for example, 1995-08-21).'],
    ['Format Mobile as Text to preserve leading zeroes.'],
    ['Invalid rows are flagged in preview and must be fixed before importing.'],
    ['Maximum: 500 candidate rows per spreadsheet; file size limit: 5 MB.'],
  ];
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.aoa_to_sheet(instructions),
    'Instructions',
  );
  const file = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
  res.setHeader(
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  );
  res.setHeader('Content-Disposition', 'attachment; filename="candidate-import-template.xlsx"');
  res.send(file);
});

const parseCandidateImportFile = (file) => {
  if (!file) throw new BadRequestError('Choose an .xlsx file.');
  let workbook;
  try {
    workbook = XLSX.read(file.buffer, { type: 'buffer', cellDates: true });
  } catch {
    throw new BadRequestError('The uploaded file is not a readable Excel workbook.');
  }
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const rows = sheet
    ? XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '', raw: true })
    : [];
  if (rows.length < 2)
    throw new BadRequestError(
      'The spreadsheet must include a header row and at least one candidate.',
    );

  const columnIndexes = new Map();
  rows[0].forEach((header, index) => {
    const normalized = String(header || '')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');
    const field = candidateImportAliases[normalized];
    if (field && !columnIndexes.has(field)) columnIndexes.set(field, index);
  });
  if (!columnIndexes.has('fullName')) {
    throw new BadRequestError(
      'The spreadsheet must contain a Full Name column.',
    );
  }
  const dataRows = rows.slice(1).map((cells, index) => ({ cells, row: index + 2 }));
  const nonEmptyRows = dataRows.filter(({ cells }) =>
    cells.some((value) => String(value ?? '').trim()),
  );
  if (nonEmptyRows.length > 500) {
    throw new BadRequestError('Import up to 500 candidate rows per spreadsheet.');
  }
  if (nonEmptyRows.length === 0)
    throw new BadRequestError('The spreadsheet does not contain any candidate rows.');

  return nonEmptyRows.map(({ cells, row }) => ({
    row,
    candidate: {
      fullName: String(cells[columnIndexes.get('fullName')] ?? '').trim(),
      email: String(cells[columnIndexes.get('email')] ?? '').trim(),
      phone: String(cells[columnIndexes.get('phone')] ?? '').trim(),
      gender: String(cells[columnIndexes.get('gender')] ?? '').trim(),
      dateOfBirth: normalizeImportDate(cells[columnIndexes.get('dateOfBirth')]),
    },
  }));
};

const validateCandidateImportRow = ({ clientId, candidate, sendInvites = false }) => {
  const missingRequiredValues = [
    [candidate.fullName, 'Full Name'],
  ]
    .filter(([value]) => !String(value ?? '').trim())
    .map(([, label]) => label);
  if (missingRequiredValues.length > 0) {
    return { errors: [`Missing required value(s): ${missingRequiredValues.join(', ')}.`] };
  }
  if (sendInvites && !String(candidate.email ?? '').trim()) {
    return { errors: ['Email is required when sending candidate invitations.'] };
  }

  const payload = {
    clientId,
    fullName: String(candidate.fullName).trim(),
    email: String(candidate.email).trim(),
    phone: String(candidate.phone).trim(),
    gender: String(candidate.gender).trim(),
    ...(String(candidate.dateOfBirth ?? '').trim()
      ? { dateOfBirth: String(candidate.dateOfBirth).trim() }
      : {}),
  };
  const { error, value } = v.createValidator.body.validate(payload, {
    abortEarly: false,
    stripUnknown: true,
  });
  if (error) {
    return { errors: error.details.map((detail) => detail.message) };
  }
  return { errors: [], payload: value };
};

const validateCandidateImportRows = async ({ rows, clientId, companyId, sendInvites = false }) => {
  const checkedRows = [];
  for (const { row, candidate } of rows) {
    const validation = validateCandidateImportRow({ clientId, candidate, sendInvites });
    const errors = [...validation.errors];
    if (errors.length === 0) {
      try {
        await service.validateCreate({ payload: validation.payload, companyId });
      } catch (error) {
        if (error.statusCode >= 400 && error.statusCode < 500) errors.push(error.message);
        else throw error;
      }
    }
    checkedRows.push({ row, errors });
  }
  return checkedRows;
};

const createImportedCandidates = async ({ req, clientId, rows, sendInvites = false }) => {
  const failures = [];
  const invitationErrors = [];
  const createdIds = [];
  for (const { row, candidate } of rows) {
    const validation = validateCandidateImportRow({ clientId, candidate, sendInvites });
    if (validation.errors.length > 0) {
      failures.push({ row, message: validation.errors.join(' ') });
      continue;
    }
    try {
      const candidate = await service.create({
        payload: validation.payload,
        companyId: req.user.companyId,
        currentUser: req.user,
      });
      createdIds.push(candidate.id);
      if (sendInvites) {
        try {
          const invitation = await candidatePortalService.issue({
            candidateId: candidate.id,
            companyId: req.user.companyId,
          });
          if (!invitation.emailSent) {
            invitationErrors.push({ row, message: 'Invitation email could not be delivered.' });
          }
        } catch (error) {
          if (error.statusCode >= 400 && error.statusCode < 500) {
            invitationErrors.push({ row, message: error.message });
            continue;
          }
          throw error;
        }
      }
    } catch (error) {
      if (error.statusCode >= 400 && error.statusCode < 500) {
        failures.push({ row, message: error.message });
        continue;
      }
      throw error;
    }
  }

  if (createdIds.length > 0) {
    await writeAudit({
      req,
      action: 'CANDIDATES_BULK_CREATED',
      entity: 'Candidate',
      metadata: { count: createdIds.length, clientId },
    });
  }
  return {
    createdCount: createdIds.length,
    failedCount: failures.length,
    errors: failures,
    invitationsSent: sendInvites ? createdIds.length - invitationErrors.length : 0,
    invitationsFailed: invitationErrors.length,
    invitationErrors,
  };
};

const previewCandidateImport = asyncHandler(async (req, res) => {
  const rows = parseCandidateImportFile(req.file);
  const checkedRows = await validateCandidateImportRows({
    rows,
    clientId: req.body.clientId,
    companyId: req.user.companyId,
    sendInvites: req.body.sendInvites,
  });
  const errorsByRow = new Map(checkedRows.map((row) => [row.row, row.errors]));
  const previewRows = rows.map((row) => ({ ...row, errors: errorsByRow.get(row.row) || [] }));
  return success(res, {
    message: 'Candidate import preview.',
    data: { rows: previewRows },
  });
});

const validateCandidateImportEdits = asyncHandler(async (req, res) => {
  const rows = await validateCandidateImportRows({
    rows: req.body.rows,
    clientId: req.body.clientId,
    companyId: req.user.companyId,
    sendInvites: req.body.sendInvites,
  });
  return success(res, {
    message: 'Candidate rows validated.',
    data: { rows },
  });
});

const importCandidates = asyncHandler(async (req, res) => {
  const rows = parseCandidateImportFile(req.file);
  const result = await createImportedCandidates({
    req,
    clientId: req.body.clientId,
    rows,
    sendInvites: req.body.sendInvites,
  });
  return success(res, {
    message: 'Candidate import processed.',
    data: result,
  });
});

const commitCandidateImport = asyncHandler(async (req, res) => {
  const result = await createImportedCandidates({
    req,
    clientId: req.body.clientId,
    rows: req.body.rows,
    sendInvites: req.body.sendInvites,
  });
  return success(res, {
    message: 'Candidate import processed.',
    data: result,
  });
});

const createCandidate = asyncHandler(async (req, res) => {
  const data = await service.create({
    payload: req.body,
    companyId: req.user.companyId,
    currentUser: req.user,
  });
  await writeAudit({
    req,
    action: 'CANDIDATE_CREATED',
    entity: 'Candidate',
    entityId: data.id,
    metadata: { candidateCode: data.candidateCode },
  });
  return created(res, { message: 'Candidate created successfully.', data });
});

const getCandidate = asyncHandler(async (req, res) => {
  const data = await service.getById({ id: req.params.id, companyId: req.user.companyId });
  return success(res, { message: 'Candidate', data });
});

const downloadCandidateFormPdf = asyncHandler(async (req, res) => {
  const doc = await service.buildFormPdf({ id: req.params.id, companyId: req.user.companyId });
  const safeCode = req.params.id.replace(/[^a-zA-Z0-9_-]/g, '_');
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="candidate-form-${safeCode}.pdf"`);
  doc.pipe(res);
  doc.end();
});

const listCandidates = asyncHandler(async (req, res) => {
  const pagination = parsePagination(req.query);
  const { items, total } = await service.list({
    companyId: req.user.companyId,
    query: {
      ...pagination,
      search: req.query.search,
      clientId: req.query.clientId,
      subclientId: req.query.subclientId,
      status: req.query.status,
      dateFrom: req.query.dateFrom,
      dateTo: req.query.dateTo,
      includeDeleted: req.query.includeDeleted,
      sortBy: req.query.sortBy,
      sortOrder: req.query.sortOrder,
    },
  });
  return success(res, {
    message: 'Candidates',
    data: items,
    meta: buildMeta({ page: pagination.page, limit: pagination.limit, total }),
  });
});

const exportCandidates = asyncHandler(async (req, res) => {
  const items = await service.listForExport({
    companyId: req.user.companyId,
    query: {
      candidateId: req.params.id,
      search: req.query.search,
      clientId: req.query.clientId,
      subclientId: req.query.subclientId,
      status: req.query.status,
      dateFrom: req.query.dateFrom,
      dateTo: req.query.dateTo,
      sortBy: req.query.sortBy,
      sortOrder: req.query.sortOrder,
    },
  });
  if (req.params.id && items.length === 0) throw new NotFoundError('Candidate not found');
  const columns = [
    ['Candidate ID', (item) => item.id],
    ['Candidate Code', (item) => item.candidateCode],
    ['Candidate Name', (item) => item.fullName],
    ['Client', (item) => item.client?.name],
    ['Subclient', (item) => item.subclient?.name],
    ['Email', (item) => item.email],
    ['Mobile', (item) => item.phone],
    ['Date of Birth', (item) => item.dateOfBirth],
    ['Gender', (item) => item.gender],
    ['Father Name', (item) => item.fatherName],
    ['Mother Name', (item) => item.motherName],
    ['Aadhaar Number', (item) => item.aadhaarNumber],
    ['PAN Number', (item) => item.panNumber],
    ['UAN Number', (item) => item.uanNumber],
    ['Passport Number', (item) => item.passportNumber],
    ['Driving License Number', (item) => item.drivingLicenseNumber],
    ['Voter ID Number', (item) => item.voterIdNumber],
    ['Highest Qualification', (item) => item.highestQualification],
    ['Course Name', (item) => item.courseName],
    ['Institution Name', (item) => item.institutionName],
    ['University Name', (item) => item.universityName],
    ['Year of Passing', (item) => item.yearOfPassing],
    ['Grade or Percentage', (item) => item.gradeOrPercentage],
    ['Employee ID', (item) => item.employeeId],
    ['Designation', (item) => item.employeeDesignation],
    ['Department', (item) => item.employeeDepartment],
    ['Employment Type', (item) => item.employmentType],
    ['Joining Date', (item) => item.joiningDate],
    ['Work Location', (item) => item.workLocation],
    ['Current Employer', (item) => item.currentEmployer],
    ['Current Address', (item) => item.currentAddress],
    ['Permanent Address', (item) => item.permanentAddress],
    ['Status', (item) => item.status],
    ['BGV Case Count', (item) => item._count?.bgvCases ?? 0],
    [
      'Consent Given',
      (item) =>
        item.consents?.[0]?.consentGiven == null
          ? ''
          : item.consents[0].consentGiven
            ? 'Yes'
            : 'No',
    ],
    ['Consent Date', (item) => item.consents?.[0]?.consentedAt],
    ['Consent Revoked At', (item) => item.consents?.[0]?.revokedAt],
    ['Added On', (item) => item.createdAt],
    ['Last Updated', (item) => item.updatedAt],
  ];
  const rows = items.map((item) =>
    columns.map(([, value]) => {
      const cellValue = value(item);
      if (cellValue instanceof Date) return cellValue.toISOString().slice(0, 10);
      return cellValue ?? '';
    }),
  );
  const worksheet = XLSX.utils.aoa_to_sheet([columns.map(([label]) => label), ...rows]);
  worksheet['!cols'] = columns.map(([label]) => ({
    wch: Math.min(Math.max(label.length + 2, 16), 32),
  }));
  if (worksheet['!ref']) {
    worksheet['!autofilter'] = { ref: worksheet['!ref'] };
    worksheet['!freeze'] = {
      xSplit: 0,
      ySplit: 1,
      topLeftCell: 'A2',
      activePane: 'bottomLeft',
      state: 'frozen',
    };
  }
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Candidates');
  const employmentRows = items.flatMap((item) =>
    (Array.isArray(item.employmentHistory) ? item.employmentHistory : []).map((history) => ({
      'Candidate ID': item.id,
      'Candidate Code': item.candidateCode,
      'Candidate Name': item.fullName,
      'Current Employment': history.isCurrent ? 'Yes' : 'No',
      'Employer Name': history.employerName || '',
      'Employee ID': history.employeeId || '',
      Designation: history.designation || '',
      Department: history.department || '',
      'Employment Type': history.employmentType || '',
      'Start Date': history.startDate || '',
      'End Date': history.endDate || '',
      'Work Location': history.workLocation || '',
      'Employer HR email': history.employerHrEmail || '',
    })),
  );
  const employmentHeaders = [
    'Candidate ID',
    'Candidate Code',
    'Candidate Name',
    'Current Employment',
    'Employer Name',
    'Employee ID',
    'Designation',
    'Department',
    'Employment Type',
    'Start Date',
    'End Date',
    'Work Location',
    'Employer HR email',
  ];
  const employmentWorksheet = XLSX.utils.aoa_to_sheet([
    employmentHeaders,
    ...employmentRows.map((row) => employmentHeaders.map((header) => row[header])),
  ]);
  employmentWorksheet['!cols'] = [
    { wch: 38 },
    { wch: 22 },
    { wch: 30 },
    ...Array(10).fill({ wch: 22 }),
  ];
  if (employmentWorksheet['!ref'])
    employmentWorksheet['!autofilter'] = { ref: employmentWorksheet['!ref'] };
  XLSX.utils.book_append_sheet(workbook, employmentWorksheet, 'Employment History');
  const documentRows = items.flatMap((item) =>
    (item.documents || []).map((document) => ({
      'Candidate ID': item.id,
      'Candidate Code': item.candidateCode,
      'Candidate Name': item.fullName,
      'Document Type': document.documentType,
      'Document Number': document.documentNumber || '',
      'File Name': document.fileName,
      'Verification Status': document.verificationStatus,
      'Uploaded On':
        document.uploadedAt instanceof Date
          ? document.uploadedAt.toISOString().slice(0, 10)
          : document.uploadedAt,
    })),
  );
  const documentHeaders = [
    'Candidate ID',
    'Candidate Code',
    'Candidate Name',
    'Document Type',
    'Document Number',
    'File Name',
    'Verification Status',
    'Uploaded On',
  ];
  const documentWorksheet = XLSX.utils.aoa_to_sheet([
    documentHeaders,
    ...documentRows.map((row) => documentHeaders.map((header) => row[header])),
  ]);
  documentWorksheet['!cols'] = [
    { wch: 38 },
    { wch: 22 },
    { wch: 30 },
    { wch: 24 },
    { wch: 24 },
    { wch: 32 },
    { wch: 24 },
    { wch: 18 },
  ];
  if (documentWorksheet['!ref'])
    documentWorksheet['!autofilter'] = { ref: documentWorksheet['!ref'] };
  XLSX.utils.book_append_sheet(workbook, documentWorksheet, 'Documents');
  const file = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
  await writeAudit({
    req,
    action: req.params.id ? 'CANDIDATE_EXPORTED' : 'CANDIDATES_EXPORTED',
    entity: 'Candidate',
    entityId: req.params.id || null,
    metadata: { count: items.length },
  });
  res.setHeader(
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  );
  const candidateFilePart = String(items[0]?.candidateCode || 'candidate').replace(
    /[^a-zA-Z0-9_-]/g,
    '_',
  );
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="${req.params.id ? `candidate-${candidateFilePart}` : 'candidates-export'}.xlsx"`,
  );
  res.send(file);
});

const updateCandidate = asyncHandler(async (req, res) => {
  const data = await service.update({
    id: req.params.id,
    companyId: req.user.companyId,
    payload: req.body,
    currentUser: req.user,
  });
  await writeAudit({
    req,
    action: 'CANDIDATE_UPDATED',
    entity: 'Candidate',
    entityId: req.params.id,
  });
  return success(res, { message: 'Candidate updated successfully.', data });
});

const updateCandidateForm = asyncHandler(async (req, res) => {
  const data = await service.updateForm({
    id: req.params.id,
    companyId: req.user.companyId,
    payload: req.body,
    currentUser: req.user,
  });
  await writeAudit({
    req,
    action: 'CANDIDATE_FORM_UPDATED',
    entity: 'Candidate',
    entityId: req.params.id,
  });
  return success(res, { message: 'Candidate form updated successfully.', data });
});

const updateCandidateFormResponses = asyncHandler(async (req, res) => {
  const data = await service.updateFormResponses({
    id: req.params.id,
    companyId: req.user.companyId,
    currentUser: req.user,
    responses: req.body.responses,
  });
  await writeAudit({
    req,
    action: 'CANDIDATE_FORM_UPDATED',
    entity: 'Candidate',
    entityId: req.params.id,
    metadata: { dynamicFormResponses: true },
  });
  return success(res, { message: 'Candidate form answers saved.', data });
});

const uploadCandidateFormDocument = asyncHandler(async (req, res) => {
  const { candidate, document } = await service.addFormDocument({
    id: req.params.id,
    companyId: req.user.companyId,
    file: req.file,
    documentType: req.body.documentType,
    documentNumber: req.body.documentNumber,
    documentRequirementCode: req.body.documentRequirementCode,
    customFormId: req.body.customFormId,
    documentCategory: req.body.documentCategory,
  });
  await writeAudit({
    req,
    action: 'CANDIDATE_DOCUMENT_UPLOADED',
    entity: 'Candidate',
    entityId: req.params.id,
    metadata: { documentId: document.id, documentType: document.documentType },
  });
  return success(res, { message: 'Candidate document uploaded.', data: candidate });
});

const deleteCandidateFormDocument = asyncHandler(async (req, res) => {
  const data = await service.deleteFormDocument({
    id: req.params.id,
    companyId: req.user.companyId,
    documentId: req.params.documentId,
  });
  await writeAudit({
    req,
    action: 'CANDIDATE_DOCUMENT_DELETED',
    entity: 'Candidate',
    entityId: req.params.id,
    metadata: { documentId: req.params.documentId },
  });
  return success(res, { message: 'Candidate document deleted.', data });
});

const deleteCandidate = asyncHandler(async (req, res) => {
  await service.remove({ id: req.params.id, companyId: req.user.companyId });
  await writeAudit({
    req,
    action: 'CANDIDATE_DELETED',
    entity: 'Candidate',
    entityId: req.params.id,
  });
  return success(res, { message: 'Candidate deleted successfully.' });
});

module.exports = {
  downloadCandidateImportTemplate,
  previewCandidateImport,
  validateCandidateImportEdits,
  importCandidates,
  commitCandidateImport,
  createCandidate,
  getCandidate,
  downloadCandidateFormPdf,
  listCandidates,
  exportCandidates,
  updateCandidate,
  updateCandidateForm,
  updateCandidateFormResponses,
  uploadCandidateFormDocument,
  deleteCandidateFormDocument,
  deleteCandidate,
};
