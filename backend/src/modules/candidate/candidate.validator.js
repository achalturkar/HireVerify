'use strict';

const Joi = require('joi');

const STATUSES = [
  'PENDING',
  'INVITED',
  'IN_PROGRESS',
  'DETAILS_SUBMITTED',
  'VERIFICATION_IN_PROGRESS',
  'COMPLETED',
  'WITHDRAWN',
  'CANCELLED',
  'ON_HOLD',
];

const createValidator = {
  body: Joi.object({
    clientId: Joi.string().uuid().required(),
    subclientId: Joi.string().uuid().allow(null, ''),
    fullName: Joi.string().trim().max(255),
    firstName: Joi.string().trim().max(100),
    middleName: Joi.string().trim().max(100).allow(null, ''),
    lastName: Joi.string().trim().max(100),
    email: Joi.string().email().allow(null, ''),
    phone: Joi.string().max(50).allow(null, ''),
    dateOfBirth: Joi.date().iso().allow(null),
    gender: Joi.string().max(30).allow(null, ''),
    fatherName: Joi.string().max(255).allow(null, ''),
    motherName: Joi.string().max(255).allow(null, ''),
    maritalStatus: Joi.string()
      .valid('SINGLE', 'MARRIED', 'DIVORCED', 'WIDOWED', 'SEPARATED')
      .allow(null, ''),
    spouseName: Joi.string().max(255).allow(null, ''),
    childrenCount: Joi.number().integer().min(0).max(20).allow(null, ''),
    candidateNotes: Joi.string().max(2000).allow(null, ''),
    aadhaarNumber: Joi.string().max(20).allow(null, ''),
    panNumber: Joi.string().max(20).allow(null, ''),
    uanNumber: Joi.string().max(20).allow(null, ''),
    passportNumber: Joi.string().max(30).allow(null, ''),
    drivingLicenseNumber: Joi.string().max(40).allow(null, ''),
    voterIdNumber: Joi.string().max(30).allow(null, ''),
    highestQualification: Joi.string().max(120).allow(null, ''),
    courseName: Joi.string().max(180).allow(null, ''),
    institutionName: Joi.string().max(255).allow(null, ''),
    universityName: Joi.string().max(255).allow(null, ''),
    yearOfPassing: Joi.string().max(4).allow(null, ''),
    gradeOrPercentage: Joi.string().max(50).allow(null, ''),
    employeeId: Joi.string().max(100).allow(null, ''),
    employeeDesignation: Joi.string().max(150).allow(null, ''),
    employeeDepartment: Joi.string().max(120).allow(null, ''),
    employmentType: Joi.string().max(50).allow(null, ''),
    joiningDate: Joi.date().iso().allow(null),
    workLocation: Joi.string().max(150).allow(null, ''),
    currentEmployer: Joi.string().max(255).allow(null, ''),
    employerHrName: Joi.string().max(255).allow(null, ''),
    employerHrPhone: Joi.string().max(50).allow(null, ''),
    employerHrEmail: Joi.string().email().max(255).allow(null, ''),
    currentAddress: Joi.string().allow(null, ''),
    permanentAddress: Joi.string().allow(null, ''),
  }),
};

const updateValidator = {
  params: Joi.object({ id: Joi.string().uuid().required() }),
  body: Joi.object({
    clientId: Joi.string().uuid(),
    subclientId: Joi.string().uuid().allow(null, ''),
    fullName: Joi.string().trim().max(255),
    firstName: Joi.string().trim().max(100),
    middleName: Joi.string().trim().max(100).allow(null, ''),
    lastName: Joi.string().trim().max(100),
    email: Joi.string().email().allow(null, ''),
    phone: Joi.string().max(50).allow(null, ''),
    dateOfBirth: Joi.date().iso().allow(null),
    gender: Joi.string().max(30).allow(null, ''),
    fatherName: Joi.string().max(255).allow(null, ''),
    motherName: Joi.string().max(255).allow(null, ''),
    maritalStatus: Joi.string()
      .valid('SINGLE', 'MARRIED', 'DIVORCED', 'WIDOWED', 'SEPARATED')
      .allow(null, ''),
    spouseName: Joi.string().max(255).allow(null, ''),
    childrenCount: Joi.number().integer().min(0).max(20).allow(null, ''),
    candidateNotes: Joi.string().max(2000).allow(null, ''),
    companyRemark: Joi.string().max(5000).allow(null, ''),
    aadhaarNumber: Joi.string().max(20).allow(null, ''),
    panNumber: Joi.string().max(20).allow(null, ''),
    uanNumber: Joi.string().max(20).allow(null, ''),
    passportNumber: Joi.string().max(30).allow(null, ''),
    drivingLicenseNumber: Joi.string().max(40).allow(null, ''),
    voterIdNumber: Joi.string().max(30).allow(null, ''),
    highestQualification: Joi.string().max(120).allow(null, ''),
    courseName: Joi.string().max(180).allow(null, ''),
    institutionName: Joi.string().max(255).allow(null, ''),
    universityName: Joi.string().max(255).allow(null, ''),
    yearOfPassing: Joi.string().max(4).allow(null, ''),
    gradeOrPercentage: Joi.string().max(50).allow(null, ''),
    employeeId: Joi.string().max(100).allow(null, ''),
    employeeDesignation: Joi.string().max(150).allow(null, ''),
    employeeDepartment: Joi.string().max(120).allow(null, ''),
    employmentType: Joi.string().max(50).allow(null, ''),
    joiningDate: Joi.date().iso().allow(null),
    workLocation: Joi.string().max(150).allow(null, ''),
    currentEmployer: Joi.string().max(255).allow(null, ''),
    employerHrName: Joi.string().max(255).allow(null, ''),
    employerHrPhone: Joi.string().max(50).allow(null, ''),
    employerHrEmail: Joi.string().email().max(255).allow(null, ''),
    currentAddress: Joi.string().allow(null, ''),
    permanentAddress: Joi.string().allow(null, ''),
    status: Joi.string().valid(...STATUSES),
  }).min(1),
};

const formUpdateValidator = {
  params: Joi.object({ id: Joi.string().uuid().required() }),
  body: updateValidator.body
    .fork(
      ['clientId', 'subclientId', 'firstName', 'middleName', 'lastName', 'companyRemark', 'status'],
      (schema) => schema.forbidden(),
    )
    .keys({
      addressVerificationLocations: Joi.array()
        .items(Joi.string().valid('current', 'permanent'))
        .unique(),
      addressDetails: Joi.object().unknown(true),
      policeVerificationHistory: Joi.array()
        .max(50)
        .items(Joi.object().unknown(true)),
      educationHistory: Joi.array()
        .max(50)
        .items(
          Joi.object({
            id: Joi.string().max(64),
            qualification: Joi.string().allow(null, ''),
            courseName: Joi.string().allow(null, ''),
            institutionName: Joi.string().allow(null, ''),
            universityName: Joi.string().allow(null, ''),
            yearOfPassing: Joi.alternatives().try(Joi.string(), Joi.number()).allow(null, ''),
            gradeOrPercentage: Joi.string().allow(null, ''),
          }).unknown(true),
        ),
      employmentHistory: Joi.array()
        .min(1)
        .max(50)
        .items(
          Joi.object({
            id: Joi.string().max(64),
            isCurrent: Joi.boolean().required(),
            isFresher: Joi.boolean(),
            employerName: Joi.string().allow(null, ''),
            employeeId: Joi.string().allow(null, ''),
            designation: Joi.string().allow(null, ''),
            department: Joi.string().allow(null, ''),
            employmentType: Joi.string().allow(null, ''),
            startDate: Joi.alternatives().try(Joi.string(), Joi.date()).allow(null, ''),
            endDate: Joi.alternatives().try(Joi.string(), Joi.date()).allow(null, ''),
            workLocation: Joi.string().allow(null, ''),
            employerHrName: Joi.string().allow(null, ''),
            employerHrPhone: Joi.string().allow(null, ''),
            employerHrEmail: Joi.string().allow(null, ''),
          }).unknown(true),
        ),
      referenceChecks: Joi.array()
        .max(5)
        .items(
          Joi.object({
            id: Joi.string().max(64).required(),
            name: Joi.string().allow(null, ''),
            relationship: Joi.string().allow(null, ''),
            designation: Joi.string().allow(null, ''),
            organization: Joi.string().allow(null, ''),
            email: Joi.string().allow(null, ''),
            phone: Joi.string().allow(null, ''),
            workingPeriodFrom: Joi.string().allow(null, ''),
            workingPeriodTo: Joi.string().allow(null, ''),
            candidateDesignation: Joi.string().allow(null, ''),
            candidateDepartment: Joi.string().allow(null, ''),
            linkedInProfile: Joi.string().allow(null, ''),
          }).unknown(true),
        ),
    })
    .min(1),
};

const formDocumentUploadValidator = {
  params: Joi.object({ id: Joi.string().uuid().required() }),
  body: Joi.object({
    documentType: Joi.string().required(),
    documentNumber: Joi.string().max(100).allow(''),
    documentRequirementCode: Joi.string().max(300),
    customFormId: Joi.string().uuid(),
    documentCategory: Joi.string().valid('EMPLOYMENT', 'ADDRESS', 'EDUCATION'),
  })
    .unknown(false)
    .required(),
};

const formResponsesValidator = {
  params: Joi.object({ id: Joi.string().uuid().required() }),
  body: Joi.object({
    responses: Joi.object().unknown(true).required(),
  })
    .unknown(false)
    .required(),
};

const formDocumentDeleteValidator = {
  params: Joi.object({
    id: Joi.string().uuid().required(),
    documentId: Joi.string().uuid().required(),
  }),
};

const listValidator = {
  query: Joi.object({
    page: Joi.number().integer().min(1),
    limit: Joi.number().integer().min(1).max(200),
    search: Joi.string().allow(''),
    clientId: Joi.string().uuid(),
    subclientId: Joi.alternatives().try(Joi.string().uuid(), Joi.string().valid('none')),
    status: Joi.string().valid(...STATUSES),
    dateFrom: Joi.string().isoDate(),
    dateTo: Joi.string().isoDate(),
    sortBy: Joi.string().valid(
      'candidateCode',
      'firstName',
      'lastName',
      'email',
      'status',
      'createdAt',
      'updatedAt',
    ),
    sortOrder: Joi.string().valid('asc', 'desc'),
    includeDeleted: Joi.string().valid('true', 'false'),
  })
    .custom((query, helpers) => {
      if (query.dateFrom && query.dateTo && query.dateFrom > query.dateTo) {
        return helpers.error('date.range');
      }
      return query;
    })
    .messages({ 'date.range': '"dateFrom" must be on or before "dateTo"' }),
};

const bulkImportValidator = {
  body: Joi.object({
    clientId: Joi.string().uuid().required(),
    sendInvites: Joi.boolean().default(false),
  }),
};

const bulkImportCommitValidator = {
  body: Joi.object({
    clientId: Joi.string().uuid().required(),
    sendInvites: Joi.boolean().default(false),
    rows: Joi.array()
      .min(1)
      .max(500)
      .items(
        Joi.object({
          row: Joi.number().integer().min(2).required(),
          candidate: Joi.object().unknown(true).required(),
        }).unknown(false),
      )
      .required(),
  }),
};

const idParamValidator = { params: Joi.object({ id: Joi.string().uuid().required() }) };

module.exports = {
  createValidator,
  updateValidator,
  formUpdateValidator,
  formDocumentUploadValidator,
  formResponsesValidator,
  formDocumentDeleteValidator,
  listValidator,
  bulkImportValidator,
  bulkImportCommitValidator,
  idParamValidator,
};
