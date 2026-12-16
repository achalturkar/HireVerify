'use strict';

const express = require('express');
const { body, param, query } = require('express-validator');
const controller = require('./verification.controller');
const { authenticate } = require('../../middleware/auth.middleware');
const { authorize } = require('../../middleware/authorize.middleware');
const { validate } = require('../../middleware/validate.middleware');
const v = require('./verification.validator');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const uploadRoot = path.resolve(process.cwd(), 'uploads', 'candidate-documents');
const documentUpload = multer({
  storage: multer.diskStorage({
    destination: (req, _file, cb) => {
      const dir = path.join(uploadRoot, req.params.id);
      fs.mkdirSync(dir, { recursive: true });
      cb(null, dir);
    },
    filename: (_req, file, cb) =>
      cb(
        null,
        `${Date.now()}-${Math.round(Math.random() * 1e9)}${path.extname(file.originalname)}`,
      ),
  }),
  limits: { fileSize: 15 * 1024 * 1024 },
});
const createInsufficiencyValidation = [
  param('id').isUUID(),
  body('provided').isString().trim().isLength({ min: 1, max: 4000 }),
  body('needed').isString().trim().isLength({ min: 1, max: 4000 }),
];
const resolveInsufficiencyValidation = [
  param('id').isUUID(),
  param('eventId').isUUID(),
];
const reviewInsufficiencyReplyValidation = [
  param('id').isUUID(),
  param('eventId').isUUID(),
  param('replyId').isUUID(),
  body('decision').isIn(['ACCEPT', 'REJECT']),
  body('reason').optional({ values: 'falsy' }).isString().isLength({ max: 2000 }),
];
const listInsufficienciesValidation = [
  query('page').optional().isInt({ min: 1 }),
  query('limit').optional().isInt({ min: 1, max: 100 }),
  query('search').optional().isString().isLength({ max: 100 }),
  query('caseId').optional().isUUID(),
  query('status').optional().isIn(['OPEN', 'RESOLVED', 'ALL']),
];
const providerHistoryValidation = [
  query('page').optional().isInt({ min: 1 }),
  query('limit').optional().isInt({ min: 1, max: 100 }),
  query('search').optional().isString().trim().isLength({ max: 100 }),
];

const router = express.Router();
router.use(authenticate);
router.get('/', authorize('bgv.verification.view'), validate(v.listValidator), controller.list);
router.get(
  '/insufficiencies',
  authorize('bgv.verification.view'),
  validate(listInsufficienciesValidation),
  controller.listInsufficiencies,
);
router.post(
  '/',
  authorize('bgv.verification.create'),
  validate(v.createValidator),
  controller.create,
);
router.get(
  '/:id',
  authorize('bgv.verification.view'),
  validate(v.idParamValidator),
  controller.get,
);
router.patch(
  '/:id',
  authorize('bgv.verification.review'),
  validate(v.updateValidator),
  controller.update,
);
router.post(
  '/:id/retry',
  authorize('bgv.verification.retry'),
  validate(v.idParamValidator),
  controller.retry,
);
router.post(
  '/:id/execute-pan',
  authorize('bgv.verification.create'),
  validate(v.executePanValidator),
  controller.executePan,
);
router.post(
  '/:id/execute',
  authorize('bgv.verification.create'),
  validate(v.executeCheckValidator),
  controller.executeCheck,
);
router.post(
  '/provider/verify',
  authorize('bgv.provider.view'),
  validate(v.providerValidator),
  controller.providerVerify,
);
router.get(
  '/provider/history',
  authorize('bgv.provider.view'),
  validate(providerHistoryValidation),
  controller.providerHistory,
);
router.get(
  '/provider/history/:id/pdf',
  authorize('bgv.provider.view'),
  validate(v.providerHistoryIdValidator),
  controller.providerHistoryPdf,
);
router.post(
  '/provider/pdf',
  authorize('bgv.provider.view'),
  validate(v.providerValidator),
  controller.providerPdf,
);
router.get(
  '/:id/pdf',
  authorize('bgv.verification.view'),
  validate(v.idParamValidator),
  controller.downloadPdf,
);
router.patch(
  '/:id/lock',
  authorize('bgv.verification.review'),
  validate(v.lockValidator),
  controller.lock,
);
router.post(
  '/:id/insufficiencies',
  authorize('bgv.verification.review'),
  validate(createInsufficiencyValidation),
  controller.createInsufficiency,
);
router.post(
  '/:id/insufficiencies/:eventId/resolve',
  authorize('bgv.verification.review'),
  validate(resolveInsufficiencyValidation),
  controller.resolveInsufficiency,
);
router.post(
  '/:id/insufficiencies/:eventId/replies/:replyId/review',
  authorize('bgv.verification.review'),
  validate(reviewInsufficiencyReplyValidation),
  controller.reviewInsufficiencyReply,
);
router.post(
  '/:id/documents',
  authorize('bgv.document.upload'),
  validate(v.documentValidator),
  documentUpload.single('file'),
  controller.uploadDocument,
);
router.delete(
  '/:id/documents/:documentId',
  authorize('bgv.document.delete'),
  controller.deleteDocument,
);
module.exports = router;
