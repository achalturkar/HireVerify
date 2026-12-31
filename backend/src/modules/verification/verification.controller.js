'use strict';

const asyncHandler = require('../../utils/asyncHandler');
const { success, created } = require('../../utils/response');
const { writeAudit } = require('../../utils/audit');
const service = require('./verification.service');

const userDisplayName = (user, fallback) =>
  [user.firstName, user.middleName, user.lastName].filter(Boolean).join(' ') ||
  user.name ||
  user.email ||
  fallback;

const list = asyncHandler(async (req, res) =>
  success(res, {
    message: 'Verification checks',
    data: (
      await service.list({
        companyId: req.user.companyId,
        caseId: req.query.caseId,
        type: req.query.type,
        status: req.query.status,
      })
    ).items,
  }),
);
const listInsufficiencies = asyncHandler(async (req, res) => {
  const result = await service.listInsufficiencies({
    companyId: req.user.companyId,
    page: Number(req.query.page) || 1,
    limit: Number(req.query.limit) || 20,
    search: req.query.search,
    caseId: req.query.caseId,
    status: req.query.status || 'OPEN',
  });
  return success(res, {
    message: 'Company insufficiency requests',
    data: result.items,
    meta: result.meta,
  });
});
const get = asyncHandler(async (req, res) =>
  success(res, {
    message: 'Verification check',
    data: await service.get({ id: req.params.id, companyId: req.user.companyId }),
  }),
);
const create = asyncHandler(async (req, res) => {
  const data = await service.create({ payload: req.body, companyId: req.user.companyId });
  await writeAudit({
    req,
    action: 'VERIFICATION_STARTED',
    entity: 'VerificationCheck',
    entityId: data.id,
  });
  return created(res, { message: 'Verification check created.', data });
});
const update = asyncHandler(async (req, res) => {
  const data = await service.update({
    id: req.params.id,
    companyId: req.user.companyId,
    payload: req.body,
  });
  await writeAudit({
    req,
    action: 'VERIFICATION_REVIEWED',
    entity: 'VerificationCheck',
    entityId: data.id,
  });
  return success(res, { message: 'Verification check updated.', data });
});
const retry = asyncHandler(async (req, res) => {
  const data = await service.retry({ id: req.params.id, companyId: req.user.companyId });
  await writeAudit({
    req,
    action: 'VERIFICATION_RETRIED',
    entity: 'VerificationCheck',
    entityId: data.id,
  });
  return success(res, { message: 'Verification check queued for retry.', data });
});
const executePan = asyncHandler(async (req, res) => {
  const data = await service.executePan({
    id: req.params.id,
    companyId: req.user.companyId,
    pan: req.body.pan,
  });
  await writeAudit({
    req,
    action: 'VERIFICATION_STARTED',
    entity: 'VerificationCheck',
    entityId: data.id,
  });
  return success(res, { message: 'PAN verification completed.', data });
});
const executeCheck = asyncHandler(async (req, res) => {
  const data = await service.executeCheck({
    id: req.params.id,
    companyId: req.user.companyId,
    inputData: req.body.inputData,
    apiVersion: req.body.apiVersion,
  });
  await writeAudit({
    req,
    action: 'VERIFICATION_STARTED',
    entity: 'VerificationCheck',
    entityId: data.id,
  });
  return success(res, { message: `${data.type} verification completed.`, data });
});
const downloadPdf = asyncHandler(async (req, res) => {
  const doc = await service.buildPdf({ id: req.params.id, companyId: req.user.companyId });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="verification-${req.params.id}.pdf"`);
  doc.pipe(res);
  doc.end();
});
const providerVerify = asyncHandler(async (req, res) =>
  success(res, {
    message: `${req.body.type} provider verification completed.`,
    data: await service.executeStandaloneAndSave({
      payload: req.body,
      companyId: req.user.companyId,
      userId: req.user.id,
    }),
  }),
);
const providerHistory = asyncHandler(async (req, res) =>
  success(res, {
    message: 'UAN provider search history.',
    data: await service.listStandaloneUanSearches({
      companyId: req.user.companyId,
      userId: req.user.id,
      page: Number(req.query.page) || 1,
      limit: Number(req.query.limit) || 20,
      search: req.query.search,
    }),
  }),
);
const providerHistoryPdf = asyncHandler(async (req, res) => {
  const doc = await service.buildStandaloneUanSearchPdf({
    id: req.params.id,
    companyId: req.user.companyId,
    userId: req.user.id,
  });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="uan-verification-${req.params.id}.pdf"`,
  );
  doc.pipe(res);
  doc.end();
});
const providerPdf = asyncHandler(async (req, res) => {
  const doc = await service.buildStandalonePdf(req.body);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="${req.body.type.toLowerCase()}-verification.pdf"`,
  );
  doc.pipe(res);
  doc.end();
});
const lock = asyncHandler(async (req, res) =>
  success(res, {
    message: 'Verification lock updated.',
    data: await service.lock({
      id: req.params.id,
      companyId: req.user.companyId,
      locked: req.body.locked,
      userId: req.user.id,
    }),
  }),
);
const uploadDocument = asyncHandler(async (req, res) => {
  if (!req.file) return res.status(400).json({ success: false, message: 'A file is required.' });
  const data = await service.addDocument({
    id: req.params.id,
    companyId: req.user.companyId,
    employmentEntryId: req.body.employmentEntryId,
    documentType: req.body.documentType || 'OTHER',
    fileName: req.file.originalname,
    fileUrl: `/uploads/candidate-documents/${req.params.id}/${req.file.filename}`,
    mimeType: req.file.mimetype,
    fileSize: req.file.size,
  });
  return success(res, { message: 'Document uploaded.', data });
});
const deleteDocument = asyncHandler(async (req, res) =>
  success(res, {
    message: 'Document deleted.',
    data: await service.removeDocument({
      id: req.params.id,
      companyId: req.user.companyId,
      documentId: req.params.documentId,
    }),
  }),
);
const createInsufficiency = asyncHandler(async (req, res) =>
  created(res, {
    message: 'Insufficiency request created.',
    data: await service.createInsufficiency({
      id: req.params.id,
      companyId: req.user.companyId,
      provided: req.body.provided,
      needed: req.body.needed,
      authorName: userDisplayName(req.user, 'Verification team'),
      userId: req.user.id,
    }),
  }),
);
const resolveInsufficiency = asyncHandler(async (req, res) =>
  success(res, {
    message: 'Insufficiency request resolved.',
    data: await service.resolveInsufficiency({
      id: req.params.id,
      companyId: req.user.companyId,
      insufficiencyId: req.params.eventId,
      authorName: userDisplayName(req.user, 'Verification team'),
      userId: req.user.id,
    }),
  }),
);
const reviewInsufficiencyReply = asyncHandler(async (req, res) =>
  success(res, {
    message:
      req.body.decision === 'ACCEPT'
        ? 'Client documents were approved and attached to the verification.'
        : 'Client response was returned for correction.',
    data: await service.reviewInsufficiencyReply({
      id: req.params.id,
      companyId: req.user.companyId,
      insufficiencyId: req.params.eventId,
      replyId: req.params.replyId,
      decision: req.body.decision,
      reason: req.body.reason,
      authorName: userDisplayName(req.user, 'Verification team'),
      userId: req.user.id,
    }),
  }),
);
module.exports = {
  list,
  listInsufficiencies,
  get,
  create,
  update,
  retry,
  executePan,
  executeCheck,
  providerVerify,
  providerHistory,
  providerHistoryPdf,
  providerPdf,
  downloadPdf,
  lock,
  uploadDocument,
  deleteDocument,
  createInsufficiency,
  resolveInsufficiency,
  reviewInsufficiencyReply,
};
