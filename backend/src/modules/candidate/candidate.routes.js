'use strict';

const express = require('express');
const crypto = require('crypto');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const controller = require('./candidate.controller');
const { authenticate } = require('../../middleware/auth.middleware');
const { authorize, requireRole } = require('../../middleware/authorize.middleware');
const { validate } = require('../../middleware/validate.middleware');
const { BadRequestError, ForbiddenError, UnprocessableEntityError } = require('../../utils/errors');
const v = require('./candidate.validator');

const router = express.Router();
router.use(authenticate);

const uploadRoot = path.resolve(process.cwd(), 'uploads', 'candidate-documents', 'company');
const documentUpload = multer({
  storage: multer.diskStorage({
    destination: (req, _file, cb) => {
      const directory = path.join(uploadRoot, req.params.id);
      fs.mkdirSync(directory, { recursive: true });
      cb(null, directory);
    },
    filename: (_req, file, cb) =>
      cb(
        null,
        `${crypto.randomBytes(16).toString('hex')}${path.extname(file.originalname).toLowerCase()}`,
      ),
  }),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    const extension = path.extname(file.originalname).toLowerCase();
    const mimeType = file.mimetype.toLowerCase();
    const genericMime = mimeType === 'application/octet-stream';
    const validType =
      (extension === '.pdf' && (mimeType === 'application/pdf' || genericMime)) ||
      (extension === '.doc' &&
        (mimeType === 'application/msword' ||
          mimeType === 'application/vnd.ms-word' ||
          genericMime)) ||
      (extension === '.docx' &&
        (mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
          genericMime)) ||
      (['.jpg', '.jpeg'].includes(extension) && (mimeType === 'image/jpeg' || genericMime)) ||
      (extension === '.png' && (mimeType === 'image/png' || genericMime));
    if (!validType)
      return cb(
        new BadRequestError('Use a PDF, DOC, DOCX, JPG, or PNG file with a matching extension.'),
      );
    return cb(null, true);
  },
});
const uploadCandidateDocument = (req, res, next) => {
  documentUpload.single('file')(req, res, (error) => {
    if (error instanceof multer.MulterError) {
      return next(
        new BadRequestError(
          error.code === 'LIMIT_FILE_SIZE' ? 'Documents must be 10 MB or smaller.' : error.message,
        ),
      );
    }
    if (error) return next(error);
    next();
  });
};
const candidateSpreadsheetUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 2 },
  fileFilter: (_req, file, cb) =>
    path.extname(file.originalname).toLowerCase() === '.xlsx'
      ? cb(null, true)
      : cb(new BadRequestError('Upload an .xlsx file.')),
});
const uploadCandidateSpreadsheet = (req, res, next) => {
  candidateSpreadsheetUpload.single('file')(req, res, (error) => {
    if (error instanceof multer.MulterError) {
      return next(
        new BadRequestError(
          error.code === 'LIMIT_FILE_SIZE'
            ? 'The spreadsheet must be 5 MB or smaller.'
            : error.message,
        ),
      );
    }
    if (error) return next(error);
    next();
  });
};

const validateJoi = (schemas) => (req, _res, next) => {
  for (const [part, schema] of Object.entries(schemas)) {
    const { error, value } = schema.validate(req[part], { abortEarly: false, stripUnknown: true });
    if (error) {
      const validationError = new UnprocessableEntityError(
        'Validation failed',
        error.details.map((detail) => ({ field: detail.path.join('.'), message: detail.message })),
      );
      if (req.file?.path) {
        return fs.unlink(req.file.path, (unlinkError) => next(unlinkError || validationError));
      }
      return next(validationError);
    }
    if (part !== 'query') req[part] = value;
  }
  return next();
};
const requireBulkInviteRole = (req, _res, next) => {
  if (!req.body.sendInvites) return next();
  if (req.user.role?.isCompanyAdmin || req.user.role?.isSuperAdmin) return next();
  return next(new ForbiddenError('Only company admins can send bulk candidate invitations.'));
};

router
  .route('/')
  .get(authorize('candidate.view'), validate(v.listValidator), controller.listCandidates)
  .post(authorize('candidate.create'), validate(v.createValidator), controller.createCandidate);

router.get(
  '/import/template',
  authorize('candidate.create'),
  controller.downloadCandidateImportTemplate,
);
router.post(
  '/import/preview',
  authorize('candidate.create'),
  uploadCandidateSpreadsheet,
  validateJoi({ body: v.bulkImportValidator.body }),
  requireBulkInviteRole,
  controller.previewCandidateImport,
);
router.post(
  '/import/validate',
  authorize('candidate.create'),
  validateJoi({ body: v.bulkImportCommitValidator.body }),
  requireBulkInviteRole,
  controller.validateCandidateImportEdits,
);
router.post(
  '/import/commit',
  authorize('candidate.create'),
  validateJoi({ body: v.bulkImportCommitValidator.body }),
  requireBulkInviteRole,
  controller.commitCandidateImport,
);
router.post(
  '/import',
  authorize('candidate.create'),
  uploadCandidateSpreadsheet,
  validateJoi({ body: v.bulkImportValidator.body }),
  controller.importCandidates,
);
router.get(
  '/export',
  authorize('candidate.export'),
  validate(v.listValidator),
  controller.exportCandidates,
);
router.get(
  '/:id/export',
  authorize('candidate.export'),
  validate(v.idParamValidator),
  controller.exportCandidates,
);
router.get(
  '/:id/form-pdf',
  authorize('candidate.view'),
  validate(v.idParamValidator),
  controller.downloadCandidateFormPdf,
);
router.patch(
  '/:id/form',
  requireRole({ companyAdmin: true, superAdmin: true }),
  authorize('candidate.update'),
  validateJoi(v.formUpdateValidator),
  controller.updateCandidateForm,
);
router.patch(
  '/:id/form-responses',
  requireRole({ companyAdmin: true, superAdmin: true }),
  authorize('candidate.update'),
  validateJoi(v.formResponsesValidator),
  controller.updateCandidateFormResponses,
);
router.post(
  '/:id/documents',
  requireRole({ companyAdmin: true, superAdmin: true }),
  authorize('candidate.update'),
  validateJoi({ params: v.formDocumentUploadValidator.params }),
  uploadCandidateDocument,
  validateJoi({ body: v.formDocumentUploadValidator.body }),
  controller.uploadCandidateFormDocument,
);
router.delete(
  '/:id/documents/:documentId',
  requireRole({ companyAdmin: true, superAdmin: true }),
  authorize('candidate.update'),
  validateJoi(v.formDocumentDeleteValidator),
  controller.deleteCandidateFormDocument,
);

router
  .route('/:id')
  .get(authorize('candidate.view'), validate(v.idParamValidator), controller.getCandidate)
  .put(authorize('candidate.update'), validate(v.updateValidator), controller.updateCandidate)
  .delete(authorize('candidate.delete'), validate(v.idParamValidator), controller.deleteCandidate);

module.exports = router;
