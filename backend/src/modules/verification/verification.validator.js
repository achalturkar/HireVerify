'use strict';

const Joi = require('joi');

const PROVIDERS = ['SUREPASS', 'VERIFYALL', 'MANUAL', 'INTERNAL'];
const CHECK_TYPE = Joi.string().pattern(/^[A-Z][A-Z0-9_]{1,59}$/);
const STATUSES = [
  'PENDING',
  'QUEUED',
  'IN_PROGRESS',
  'COMPLETED',
  'FAILED',
  'RETRYING',
  'CANCELLED',
];
const RESULTS = [
  'PENDING',
  'VERIFIED',
  'NOT_VERIFIED',
  'MATCH',
  'MISMATCH',
  'NO_RECORD_FOUND',
  'RECORD_FOUND',
  'REQUIRES_REVIEW',
  'UNABLE_TO_VERIFY',
];

const idParamValidator = { params: Joi.object({ id: Joi.string().uuid().required() }) };
const listValidator = {
  query: Joi.object({
    caseId: Joi.string().uuid(),
    status: Joi.string().valid(...STATUSES),
    type: CHECK_TYPE,
  }),
};
const createValidator = {
  body: Joi.object({
    caseId: Joi.string().uuid().required(),
    type: CHECK_TYPE.required(),
    provider: Joi.string().valid(...PROVIDERS),
    priority: Joi.number().integer().min(0).max(100),
    inputData: Joi.object().unknown(true),
  }),
};
const updateValidator = {
  params: Joi.object({ id: Joi.string().uuid().required() }),
  body: Joi.object({
    status: Joi.string()
      .valid(...STATUSES)
      .required(),
    result: Joi.string().valid(...RESULTS),
    resultData: Joi.object().unknown(true),
    failureReason: Joi.string().max(2000).allow(null, ''),
    remarks: Joi.string().max(2000).allow(null, ''),
  }).min(1),
};
const executePanValidator = {
  params: Joi.object({ id: Joi.string().uuid().required() }),
  body: Joi.object({
    pan: Joi.string()
      .pattern(/^[A-Za-z]{5}[0-9]{4}[A-Za-z]$/)
      .required(),
  }),
};
const executeCheckValidator = {
  params: Joi.object({ id: Joi.string().uuid().required() }),
  body: Joi.object({
    apiVersion: Joi.string().valid('v1', 'v2').default('v1'),
    inputData: Joi.object().unknown(true).required(),
  }).required(),
};
const providerValidator = {
  body: Joi.object({
    type: Joi.string()
      .valid('PAN', 'UAN', 'ADDRESS', 'COURT', 'POLICE_RECORD', 'DOCUMENT')
      .required(),
    provider: Joi.string().valid('SUREPASS', 'VERIFYALL').default('SUREPASS'),
    apiVersion: Joi.string().valid('v1', 'v2').default('v1'),
    inputData: Joi.object().unknown(true).required(),
    providerResponse: Joi.object().unknown(true),
  }).required(),
};
const providerHistoryIdValidator = {
  params: Joi.object({ id: Joi.string().uuid().required() }),
};
const lockValidator = {
  params: Joi.object({ id: Joi.string().uuid().required() }),
  body: Joi.object({ locked: Joi.boolean().required() }).required(),
};
const documentValidator = {
  params: Joi.object({ id: Joi.string().uuid().required() }),
  body: Joi.object({
    candidateId: Joi.string().uuid().required(),
    employmentEntryId: Joi.string().trim().min(1).max(100),
    documentType: Joi.string()
      .valid(
        'PAN',
        'AADHAAR',
        'PASSPORT',
        'DRIVING_LICENSE',
        'VOTER_ID',
        'EDUCATION_CERTIFICATE',
        'EXPERIENCE_LETTER',
        'SALARY_SLIP',
        'ADDRESS_PROOF',
        'GPS_ADDRESS_PHOTO',
        'ELECTRICITY_BILL',
        'UTILITY_BILL',
        'RENT_AGREEMENT',
        'BANK_STATEMENT',
        'OTHER',
      )
      .default('OTHER'),
  }).required(),
};
module.exports = {
  idParamValidator,
  listValidator,
  createValidator,
  updateValidator,
  executePanValidator,
  executeCheckValidator,
  providerValidator,
  providerHistoryIdValidator,
  lockValidator,
  documentValidator,
};
