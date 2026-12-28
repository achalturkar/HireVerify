'use strict';

const { body, param, query } = require('express-validator');
const validatorLib = require('validator');
const { CLIENT_PERMISSIONS } = require('./client-access.service');

// logoUrl comes back from two different places: a user manually pasting an
// external image URL, OR our own service round-tripping the path it just
// wrote to disk (e.g. "/uploads/clients/xxx.png") when a client is edited
// without touching the logo. isURL() alone only accepts the first case —
// rejecting the second meant every edit of an existing client 400'd before
// reaching the controller, even if nothing about the logo changed.
const isLogoUrlValid = (value) => {
  if (typeof value !== 'string') return false;
  if (value.startsWith('/')) return true; // our own storage path
  return validatorLib.isURL(value);
};

const isTimeZoneValid = (value) => {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value });
    return true;
  } catch {
    return false;
  }
};
const isHexColor = (value) => typeof value === 'string' && /^#[0-9A-Fa-f]{6}$/.test(value);

/**
 * Create Client Validation
 */
const createValidator = [
  body('companyId').isUUID().withMessage('Valid companyId is required'),

  body('clientCode').trim().notEmpty().isLength({ min: 2, max: 50 }),

  body('name').trim().notEmpty().isLength({ min: 2, max: 255 }),

  body('logoUrl')
    .optional({ checkFalsy: true })
    .custom(isLogoUrlValid)
    .withMessage('logoUrl must be a valid URL'),
  body('reportShowCompanyBranding').optional().isBoolean(),
  body('reportShowClientBranding').optional().isBoolean(),
  body('primaryColor').optional({ values: 'falsy' }).custom(isHexColor),
  body('reportAttachmentsPerPage').optional().isInt({ min: 1, max: 2 }),
  body('candidateFormConfig').optional().isObject(),

  body('website').optional().isURL(),

  body('industry').optional().isLength({ max: 150 }),

  body('contactName').optional().isLength({ max: 150 }),

  body('contactEmail').optional().isEmail().normalizeEmail(),

  body('contactPhone').optional().isLength({ max: 50 }),

  body('supportEmail').optional({ values: 'falsy' }).isEmail().normalizeEmail(),

  body('supportPhone').optional().isLength({ max: 50 }),

  body('gstNumber').optional().isLength({ max: 30 }),

  body('panNumber').optional().isLength({ max: 20 }),

  body('addressLine1').optional().isLength({ max: 500 }),

  body('addressLine2').optional().isLength({ max: 500 }),

  body('city').optional().isLength({ max: 100 }),

  body('state').optional().isLength({ max: 100 }),

  body('country').optional().isLength({ max: 100 }),

  body('postalCode').optional().isLength({ max: 20 }),
];

/**
 * Update Client Validation
 */
const updateValidator = [
  param('id').isUUID(),

  body('clientCode').optional().isLength({ min: 2, max: 50 }),

  body('name').optional().isLength({ min: 2, max: 255 }),

  body('logoUrl')
    .optional({ checkFalsy: true })
    .custom(isLogoUrlValid)
    .withMessage('logoUrl must be a valid URL'),
  body('reportShowCompanyBranding').optional().isBoolean(),
  body('reportShowClientBranding').optional().isBoolean(),
  body('primaryColor').optional({ values: 'falsy' }).custom(isHexColor),
  body('reportAttachmentsPerPage').optional().isInt({ min: 1, max: 2 }),
  body('retentionPeriodDays').optional().isInt({ min: 0, max: 36500 }),
  body('retentionStartEvent')
    .optional()
    .isIn(['candidate_created', 'case_created', 'case_completed']),
  body('slaBusinessDays').optional().isInt({ min: 0, max: 365 }),
  body('dailyStatusDigestEnabled').optional().isBoolean(),
  body('dailyStatusDigestTime')
    .optional()
    .matches(/^([01]\d|2[0-3]):[0-5]\d$/)
    .withMessage('Daily digest time must use 24-hour HH:mm format.'),
  body('dailyStatusDigestTimezone')
    .optional()
    .custom(isTimeZoneValid)
    .withMessage('Daily digest timezone must be a valid IANA timezone.'),
  body('candidateFormConfig').optional().isObject(),
  body('defaultCheckTypes').optional().isArray({ min: 1 }),
  body('defaultCheckTypes.*').isString().trim().notEmpty().isLength({ max: 100 }),

  body('website').optional({ values: 'falsy' }).isURL(),

  body('industry').optional({ values: 'falsy' }).isLength({ max: 150 }),

  body('contactName').optional({ values: 'falsy' }).isLength({ max: 150 }),

  body('contactEmail').optional({ values: 'falsy' }).isEmail().normalizeEmail(),

  body('contactPhone').optional({ values: 'falsy' }).isLength({ max: 50 }),

  body('supportEmail').optional({ values: 'falsy' }).isEmail().normalizeEmail(),

  body('supportPhone').optional({ values: 'falsy' }).isLength({ max: 50 }),

  body('gstNumber').optional({ values: 'falsy' }).isLength({ max: 30 }),

  body('panNumber').optional({ values: 'falsy' }).isLength({ max: 20 }),

  body('addressLine1').optional({ values: 'falsy' }).isLength({ max: 500 }),

  body('addressLine2').optional({ values: 'falsy' }).isLength({ max: 500 }),

  body('city').optional({ values: 'falsy' }).isLength({ max: 100 }),

  body('state').optional({ values: 'falsy' }).isLength({ max: 100 }),

  body('country').optional({ values: 'falsy' }).isLength({ max: 100 }),

  body('postalCode').optional({ values: 'falsy' }).isLength({ max: 20 }),

  body('status').optional().isIn(['ACTIVE', 'INACTIVE']),
];

const subclientFieldValidators = (isUpdate = false) => [
  body('name')
    .if(() => !isUpdate)
    .trim()
    .notEmpty()
    .isLength({ min: 2, max: 255 }),
  body('name')
    .if(() => isUpdate)
    .optional({ values: 'falsy' })
    .trim()
    .isLength({ min: 2, max: 255 }),
  body('clientCode')
    .if(() => !isUpdate)
    .trim()
    .notEmpty()
    .isLength({ min: 2, max: 50 }),
  body('clientCode')
    .if(() => isUpdate)
    .optional({ values: 'falsy' })
    .trim()
    .isLength({ min: 2, max: 50 }),
  body('industry').optional({ values: 'falsy' }).isLength({ max: 150 }),
  body('contactName').optional({ values: 'falsy' }).isLength({ max: 150 }),
  body('contactEmail').optional({ values: 'falsy' }).isEmail().normalizeEmail(),
  body('contactPhone').optional({ values: 'falsy' }).isLength({ max: 50 }),
  body('supportEmail').optional({ values: 'falsy' }).isEmail().normalizeEmail(),
  body('supportPhone').optional({ values: 'falsy' }).isLength({ max: 50 }),
  body('candidateFormConfig').optional().isObject(),
  body('gstNumber').optional({ values: 'falsy' }).isLength({ max: 30 }),
  body('panNumber').optional({ values: 'falsy' }).isLength({ max: 20 }),
  body('addressLine1').optional({ values: 'falsy' }).isLength({ max: 500 }),
  body('addressLine2').optional({ values: 'falsy' }).isLength({ max: 500 }),
  body('city').optional({ values: 'falsy' }).isLength({ max: 100 }),
  body('state').optional({ values: 'falsy' }).isLength({ max: 100 }),
  body('country').optional({ values: 'falsy' }).isLength({ max: 100 }),
  body('postalCode').optional({ values: 'falsy' }).isLength({ max: 20 }),
  body('serviceRates').optional().isArray(),
  body('packageRate').optional().isFloat({ min: 0, max: 100000000 }),
];
const createSubclientValidator = [param('id').isUUID(), ...subclientFieldValidators()];
const updateSubclientValidator = [
  param('id').isUUID(),
  param('subclientId').isUUID(),
  ...subclientFieldValidators(true),
  body('status').optional().isIn(['ACTIVE', 'INACTIVE']),
];
const subclientIdValidator = [param('id').isUUID(), param('subclientId').isUUID()];

/**
 * ID Validation
 */
const idParamValidator = [param('id').isUUID()];

const portalUsersValidator = [param('id').isUUID()];
const portalUserIdValidator = [param('id').isUUID(), param('userId').isUUID()];
const portalRoleParamsValidator = [param('id').isUUID()];
const portalRoleIdValidator = [param('id').isUUID(), param('roleId').isUUID()];
const portalRoleValidator = [
  ...portalRoleParamsValidator,
  body('name').isString().trim().isLength({ min: 1, max: 100 }),
  body('description').optional({ values: 'falsy' }).isString().isLength({ max: 1000 }),
  body('permissions')
    .isArray({ min: 1 })
    .custom((values) => values.every((value) => CLIENT_PERMISSIONS.includes(value))),
];
const updatePortalRoleValidator = [
  ...portalRoleIdValidator,
  body('name').optional().isString().trim().isLength({ min: 1, max: 100 }),
  body('description').optional({ values: 'falsy' }).isString().isLength({ max: 1000 }),
  body('permissions')
    .optional()
    .isArray({ min: 1 })
    .custom((values) => values.every((value) => CLIENT_PERMISSIONS.includes(value))),
];
const invitePortalUserValidator = [
  ...portalUsersValidator,
  body('firstName').isString().trim().isLength({ min: 1, max: 100 }),
  body('lastName').isString().trim().isLength({ min: 1, max: 100 }),
  body('email').isEmail().normalizeEmail(),
  body('accountMethod').optional().isIn(['INVITATION', 'PASSWORD']),
  body('password')
    .if(body('accountMethod').equals('PASSWORD'))
    .isString()
    .isLength({ min: 8, max: 128 }),
  body('permissions')
    .optional()
    .isArray({ min: 1 })
    .custom((values) => values.every((value) => CLIENT_PERMISSIONS.includes(value))),
  body('roleId').optional().isUUID(),
  body().custom((value) => Boolean(value.roleId || value.permissions?.length)),
];
const updatePortalUserValidator = [
  ...portalUserIdValidator,
  body('firstName').optional().isString().trim().isLength({ min: 1, max: 100 }),
  body('lastName').optional().isString().trim().isLength({ min: 1, max: 100 }),
  body('email').optional().isEmail().normalizeEmail(),
  body('password').optional().isString().isLength({ min: 8, max: 128 }),
  body('permissions')
    .optional()
    .isArray()
    .custom((values) => values.every((value) => CLIENT_PERMISSIONS.includes(value))),
  body('roleId').optional({ values: 'null' }).isUUID(),
  body().custom((value) => value.permissions === undefined || Array.isArray(value.permissions)),
  body('status').optional().isIn(['ACTIVE', 'INACTIVE']),
];
const retentionCandidateParamValidator = [
  param('id').isUUID(),
  param('candidateId').isUUID(),
];
const retentionLegalHoldValidator = [
  ...retentionCandidateParamValidator,
  body('legalHold').isBoolean(),
  body('reason').optional({ values: 'falsy' }).isString().isLength({ max: 1000 }),
];

/**
 * List Validation
 */
const listValidator = [
  query('page').optional().isInt({ min: 1 }),

  query('limit').optional().isInt({ min: 1, max: 500 }),

  query('search').optional().isString(),

  query('status').optional().isIn(['ACTIVE', 'INACTIVE']),

  query('includeDeleted').optional().isBoolean(),

  query('deletedOnly').optional().isBoolean(),

  query('sortBy').optional().isIn(['name', 'clientCode', 'createdAt', 'updatedAt', 'status']),

  query('sortOrder').optional().isIn(['asc', 'desc']),
];

module.exports = {
  createValidator,
  updateValidator,
  createSubclientValidator,
  updateSubclientValidator,
  subclientIdValidator,
  idParamValidator,
  portalUsersValidator,
  portalUserIdValidator,
  portalRoleParamsValidator,
  portalRoleIdValidator,
  portalRoleValidator,
  updatePortalRoleValidator,
  invitePortalUserValidator,
  updatePortalUserValidator,
  retentionCandidateParamValidator,
  retentionLegalHoldValidator,
  listValidator,
};
