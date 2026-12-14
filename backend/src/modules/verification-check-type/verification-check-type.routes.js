'use strict';

const express = require('express');
const controller = require('./verification-check-type.controller');
const { authenticate } = require('../../middleware/auth.middleware');
const { requireRole } = require('../../middleware/authorize.middleware');
const { validate } = require('../../middleware/validate.middleware');
const v = require('./verification-check-type.validator');
const formController = require('./verification-form.controller');
const formValidator = require('./verification-form.validator');

const router = express.Router();
router.use(authenticate);
router.get('/', validate(v.listValidator), controller.list);
router.get('/forms/catalog', formController.catalog);
router.get('/:id/forms', validate(formValidator.listValidator), formController.list);
router.post(
  '/:id/forms',
  requireRole({ superAdmin: true }),
  validate(formValidator.createValidator),
  formController.create,
);
router.put(
  '/:id/forms/:templateId/draft',
  requireRole({ superAdmin: true }),
  validate(formValidator.draftValidator),
  formController.saveDraft,
);
router.post(
  '/:id/forms/:templateId/publish',
  requireRole({ superAdmin: true }),
  validate(formValidator.publishValidator),
  formController.publish,
);
router.post('/', requireRole({ superAdmin: true }), validate(v.createValidator), controller.create);
router.patch(
  '/:id',
  requireRole({ superAdmin: true }),
  validate(v.updateValidator),
  controller.update,
);

module.exports = router;
