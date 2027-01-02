'use strict';

const { body, param, query } = require('express-validator');

const createValidator = [
  body('name').isString().trim().isLength({ min: 2, max: 255 }),
  body('slug').optional().isString().trim().isLength({ min: 2, max: 255 }),
  body('contactEmail').optional().isEmail().normalizeEmail(),
  body('contactPhone').optional().isString().isLength({ max: 50 }),
  body('logoUrl').optional().isURL(),
  body('signatureUrl').optional().isURL(),
  body('stampUrl').optional().isURL(),
  body('primaryColor')
    .optional()
    .isString()
    .matches(/^#[0-9a-fA-F]{3,6}$/),
  body('address').optional().isString().isLength({ max: 1000 }),
  body('gstNumber').optional({ values: 'falsy' }).isString().trim().isLength({ max: 30 }),
  body('panNumber').optional({ values: 'falsy' }).isString().trim().isLength({ max: 20 }),
  body('city').optional({ values: 'falsy' }).isString().trim().isLength({ max: 120 }),
  body('country').optional({ values: 'falsy' }).isString().trim().isLength({ max: 120 }),
  body('state').optional({ values: 'falsy' }).isString().trim().isLength({ max: 120 }),
  body('postalCode').optional({ values: 'falsy' }).isString().trim().isLength({ max: 20 }),
  body('bankAccountName').optional({ values: 'falsy' }).isString().trim().isLength({ max: 255 }),
  body('bankName').optional({ values: 'falsy' }).isString().trim().isLength({ max: 255 }),
  body('bankAccountNumber').optional({ values: 'falsy' }).isString().trim().isLength({ max: 80 }),
  body('bankIfscCode').optional({ values: 'falsy' }).isString().trim().isLength({ max: 20 }),
  body('bankSwiftCode').optional({ values: 'falsy' }).isString().trim().isLength({ max: 20 }),
  body('bankBranch').optional({ values: 'falsy' }).isString().trim().isLength({ max: 255 }),
  body('upiId').optional({ values: 'falsy' }).isString().trim().isLength({ max: 100 }),
  body('settings').optional().isObject(),

  body('adminFirstName').isString().trim().isLength({ min: 1, max: 100 }),
  body('adminLastName').isString().trim().isLength({ min: 1, max: 100 }),
  body('adminEmail').isEmail().normalizeEmail(),
  body('adminPassword').optional().isString().isLength({ min: 8, max: 128 }),
];
const updateValidator = [
  param('id').isUUID(),
  body('name').optional().isString().trim().isLength({ min: 2, max: 255 }),
  body('shortCode')
    .optional({ values: 'falsy' })
    .isString()
    .trim()
    .isLength({ min: 2, max: 10 })
    .matches(/^[A-Za-z0-9]+$/),
  body('slug').optional().isString().trim().isLength({ min: 2, max: 255 }),
  body('contactEmail').optional().isEmail().normalizeEmail(),
  body('contactPhone').optional().isString().isLength({ max: 50 }),
  body('logoUrl').optional().isURL(),
  body('signatureUrl').optional().isURL(),
  body('stampUrl').optional().isURL(),
  body('removeLogo').optional().isBoolean(),
  body('removeSignature').optional().isBoolean(),
  body('removeStamp').optional().isBoolean(),
  body('primaryColor')
    .optional()
    .isString()
    .matches(/^#[0-9a-fA-F]{3,6}$/),
  body('address').optional().isString().isLength({ max: 1000 }),
  body('gstNumber').optional({ values: 'falsy' }).isString().trim().isLength({ max: 30 }),
  body('panNumber').optional({ values: 'falsy' }).isString().trim().isLength({ max: 20 }),
  body('city').optional({ values: 'falsy' }).isString().trim().isLength({ max: 120 }),
  body('country').optional({ values: 'falsy' }).isString().trim().isLength({ max: 120 }),
  body('state').optional({ values: 'falsy' }).isString().trim().isLength({ max: 120 }),
  body('postalCode').optional({ values: 'falsy' }).isString().trim().isLength({ max: 20 }),
  body('bankAccountName').optional().isString().trim().isLength({ max: 255 }),
  body('bankName').optional().isString().trim().isLength({ max: 255 }),
  body('bankAccountNumber').optional().isString().trim().isLength({ max: 80 }),
  body('bankIfscCode').optional().isString().trim().isLength({ max: 20 }),
  body('bankSwiftCode').optional().isString().trim().isLength({ max: 20 }),
  body('bankBranch').optional().isString().trim().isLength({ max: 255 }),
  body('upiId').optional().isString().trim().isLength({ max: 100 }),
  body('settings').optional().isObject(),
];

const idParamValidator = [param('id').isUUID()];
const clientCaseSummaryValidator = [
  ...idParamValidator,
  query('addedFrom').optional().isISO8601({ strict: true, strictSeparator: true }),
  query('addedTo').optional().isISO8601({ strict: true, strictSeparator: true }),
];

const listValidator = [
  query('page').optional().isInt({ min: 1 }),
  query('limit').optional().isInt({ min: 1, max: 100 }),
  query('search').optional().isString(),
  query('status').optional().isIn(['ACTIVE', 'SUSPENDED', 'INACTIVE']),
  query('includeDeleted').optional().isBoolean(),
  query('sortBy').optional().isString(),
  query('sortOrder').optional().isIn(['asc', 'desc']),
];

module.exports = {
  createValidator,
  updateValidator,
  idParamValidator,
  clientCaseSummaryValidator,
  listValidator,
};
