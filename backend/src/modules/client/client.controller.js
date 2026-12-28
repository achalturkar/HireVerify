'use strict';

const asyncHandler = require('../../utils/asyncHandler');
const { success, created } = require('../../utils/response');
const { parsePagination, buildMeta } = require('../../utils/pagination');
const { writeAudit } = require('../../utils/audit');

const service = require('./client.service');
const accessService = require('./client-access.service');
const governanceService = require('./client-governance.service');
const analyticsService = require('./client-analytics.service');

/**
 * Create Client
 */
const createClient = asyncHandler(async (req, res) => {
  const data = await service.create({
    payload: req.body,
    currentUser: req.user,
    req,
  });

  await writeAudit({
    req,
    action: 'client.create',
    entity: 'Client',
    entityId: data.id,
    metadata: {
      clientCode: data.clientCode,
      clientName: data.name,
    },
  });

  return created(res, {
    message: 'Client created successfully.',
    data,
  });
});

/**
 * Get Client By Id
 */
const getClient = asyncHandler(async (req, res) => {
  const data = await service.getById({
    id: req.params.id,
    companyId: req.user.companyId,
  });

  return success(res, {
    message: 'Client',
    data,
  });
});

const getClientAnalytics = asyncHandler(async (req, res) => {
  res.set('Cache-Control', 'private, no-store');
  const data = await analyticsService.getClientAnalytics({
    clientId: req.params.id,
    companyId: req.user.companyId,
    from: req.query.from,
    to: req.query.to,
    groupBy: req.query.groupBy || 'month',
  });
  return success(res, { message: 'Client analytics', data });
});

const exportClientAnalytics = asyncHandler(async (req, res) => {
  res.set('Cache-Control', 'private, no-store');
  const csv = await analyticsService.exportClientAnalytics({
    clientId: req.params.id,
    companyId: req.user.companyId,
    from: req.query.from,
    to: req.query.to,
  });
  const safeRange = `${req.query.from}-to-${req.query.to}`.replace(/[^0-9a-zA-Z_-]/g, '_');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="client-analytics-${safeRange}.csv"`);
  res.send(`\uFEFF${csv}`);
});

/**
 * List Clients
 */
const listClients = asyncHandler(async (req, res) => {
  const pagination = parsePagination(req.query);

  const { items, total } = await service.list({
    companyId: req.user.companyId,
    query: {
      ...pagination,
      status: req.query.status,
      includeDeleted: req.query.includeDeleted,
      deletedOnly: req.query.deletedOnly,
    },
  });

  return success(res, {
    message: 'Clients',
    data: items,
    meta: buildMeta({
      page: pagination.page,
      limit: pagination.limit,
      total,
    }),
  });
});

const listSubclients = asyncHandler(async (req, res) => {
  const data = await service.getSubclients({
    parentClientId: req.params.id,
    companyId: req.user.companyId,
  });
  return success(res, { message: 'Subclients', data });
});

const createSubclient = asyncHandler(async (req, res) => {
  const data = await service.createSubclient({
    parentClientId: req.params.id,
    companyId: req.user.companyId,
    payload: req.body,
    currentUser: req.user,
  });
  await writeAudit({
    req,
    action: 'client.subclient.create',
    entity: 'Client',
    entityId: data.id,
    metadata: { parentClientId: req.params.id, clientCode: data.clientCode },
  });
  return created(res, { message: 'Subclient created successfully.', data });
});

const updateSubclient = asyncHandler(async (req, res) => {
  const data = await service.updateSubclient({
    parentClientId: req.params.id,
    subclientId: req.params.subclientId,
    companyId: req.user.companyId,
    payload: req.body,
  });
  await writeAudit({ req, action: 'client.subclient.update', entity: 'Client', entityId: data.id });
  return success(res, { message: 'Subclient updated successfully.', data });
});

const deleteSubclient = asyncHandler(async (req, res) => {
  await service.removeSubclient({
    parentClientId: req.params.id,
    subclientId: req.params.subclientId,
    companyId: req.user.companyId,
  });
  await writeAudit({
    req,
    action: 'client.subclient.delete',
    entity: 'Client',
    entityId: req.params.subclientId,
  });
  return success(res, { message: 'Subclient deactivated successfully.' });
});

/**
 * Update Client
 */
const updateClient = asyncHandler(async (req, res) => {
  const data = await service.update({
    id: req.params.id,
    companyId: req.user.companyId,
    payload: req.body,
    currentUser: req.user,
    req,
  });

  await writeAudit({
    req,
    action: 'client.update',
    entity: 'Client',
    entityId: req.params.id,
  });

  return success(res, {
    message: 'Client updated successfully.',
    data,
  });
});

const addCandidateFormTemplate = asyncHandler(async (req, res) => {
  const data = await service.addCandidateFormTemplate({
    id: req.params.id,
    companyId: req.user.companyId,
    userId: req.user.id,
    file: req.file,
    name: req.body.name,
    category: req.body.category,
    required: req.body.required,
  });
  const formId = data.candidateFormConfig.customForms.at(-1)?.id;
  await writeAudit({
    req,
    action: 'client.candidate_form_template.create',
    entity: 'Client',
    entityId: req.params.id,
    metadata: { formId },
  });
  return created(res, { message: 'Candidate form template uploaded.', data });
});

const updateCandidateFormTemplate = asyncHandler(async (req, res) => {
  const data = await service.updateCandidateFormTemplate({
    id: req.params.id,
    companyId: req.user.companyId,
    userId: req.user.id,
    formId: req.params.formId,
    file: req.file,
    name: req.body.name,
    category: req.body.category,
  });
  await writeAudit({
    req,
    action: 'client.candidate_form_template.update',
    entity: 'Client',
    entityId: req.params.id,
    metadata: { formId: req.params.formId, fileReplaced: Boolean(req.file) },
  });
  return success(res, { message: 'Candidate form template updated.', data });
});

const verifyCandidateFormTemplateClient = asyncHandler(async (req, _res, next) => {
  await service.getById({ id: req.params.id, companyId: req.user.companyId });
  next();
});

const removeCandidateFormTemplate = asyncHandler(async (req, res) => {
  const data = await service.removeCandidateFormTemplate({
    id: req.params.id,
    companyId: req.user.companyId,
    userId: req.user.id,
    formId: req.params.formId,
  });
  await writeAudit({
    req,
    action: 'client.candidate_form_template.delete',
    entity: 'Client',
    entityId: req.params.id,
    metadata: { formId: req.params.formId },
  });
  return success(res, { message: 'Candidate form template removed.', data });
});

const downloadCandidateFormTemplate = asyncHandler(async (req, res, next) => {
  const { filePath, fileName } = await service.getCandidateFormTemplate({
    id: req.params.id,
    companyId: req.user.companyId,
    formId: req.params.formId,
  });
  res.set({
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.download(filePath, fileName, (error) => {
    if (error) next(error);
  });
});

/**
 * Soft Delete Client
 */
const deleteClient = asyncHandler(async (req, res) => {
  await service.remove({
    id: req.params.id,
    companyId: req.user.companyId,
  });

  await writeAudit({
    req,
    action: 'client.delete',
    entity: 'Client',
    entityId: req.params.id,
  });

  return success(res, {
    message: 'Client deleted successfully.',
  });
});

/**
 * Activate Client
 */
const activateClient = asyncHandler(async (req, res) => {
  const data = await service.activate({
    id: req.params.id,
    companyId: req.user.companyId,
  });

  await writeAudit({
    req,
    action: 'client.activate',
    entity: 'Client',
    entityId: req.params.id,
  });

  return success(res, {
    message: 'Client activated successfully.',
    data,
  });
});

/**
 * Inactivate Client
 */
const inactivateClient = asyncHandler(async (req, res) => {
  const data = await service.inactivate({
    id: req.params.id,
    companyId: req.user.companyId,
  });

  await writeAudit({
    req,
    action: 'client.inactivate',
    entity: 'Client',
    entityId: req.params.id,
  });

  return success(res, {
    message: 'Client inactivated successfully.',
    data,
  });
});

const restoreClient = asyncHandler(async (req, res) => {
  const data = await service.restore({ id: req.params.id, companyId: req.user.companyId });
  await writeAudit({ req, action: 'client.restore', entity: 'Client', entityId: req.params.id });
  return success(res, { message: 'Client restored successfully.', data });
});

const listPortalUsers = asyncHandler(async (req, res) => {
  const data = await accessService.list({ clientId: req.params.id, companyId: req.user.companyId });
  return success(res, { message: 'Client portal users', data });
});

const listPortalRoles = asyncHandler(async (req, res) => {
  const data = await accessService.listRoles({
    clientId: req.params.id,
    companyId: req.user.companyId,
  });
  return success(res, { message: 'Client portal roles', data });
});

const savePortalRole = asyncHandler(async (req, res) => {
  const data = await accessService.saveRole({
    clientId: req.params.id,
    companyId: req.user.companyId,
    roleId: req.params.roleId,
    payload: req.body,
  });
  await writeAudit({
    req,
    action: req.params.roleId ? 'client.portal_role.update' : 'client.portal_role.create',
    entity: 'Client',
    entityId: req.params.id,
    metadata: { roleId: data.id },
  });
  return success(res, { message: 'Client portal role saved.', data });
});

const removePortalRole = asyncHandler(async (req, res) => {
  await accessService.removeRole({
    clientId: req.params.id,
    companyId: req.user.companyId,
    roleId: req.params.roleId,
  });
  await writeAudit({
    req,
    action: 'client.portal_role.delete',
    entity: 'Client',
    entityId: req.params.id,
    metadata: { roleId: req.params.roleId },
  });
  return success(res, { message: 'Client portal role removed.' });
});

const listRetentionReview = asyncHandler(async (req, res) => {
  const data = await governanceService.listRetentionReview({
    clientId: req.params.id,
    companyId: req.user.companyId,
  });
  return success(res, { message: 'Retention review candidates', data });
});

const setRetentionLegalHold = asyncHandler(async (req, res) => {
  const data = await governanceService.setLegalHold({
    clientId: req.params.id,
    companyId: req.user.companyId,
    candidateId: req.params.candidateId,
    legalHold: req.body.legalHold,
    reason: req.body.reason,
  });
  await writeAudit({
    req,
    action: req.body.legalHold ? 'candidate.retention.legal_hold' : 'candidate.retention.release_hold',
    entity: 'Candidate',
    entityId: req.params.candidateId,
    metadata: { clientId: req.params.id },
  });
  return success(res, { message: 'Retention legal hold updated.', data });
});

const anonymizeRetentionCandidate = asyncHandler(async (req, res) => {
  const data = await governanceService.anonymizeExpiredCandidate({
    clientId: req.params.id,
    companyId: req.user.companyId,
    candidateId: req.params.candidateId,
    currentUserId: req.user.id,
  });
  await writeAudit({
    req,
    action: 'candidate.retention.anonymize',
    entity: 'Candidate',
    entityId: req.params.candidateId,
    metadata: { clientId: req.params.id },
  });
  return success(res, { message: 'Candidate data anonymized under retention policy.', data });
});

const invitePortalUser = asyncHandler(async (req, res) => {
  const data = await accessService.invite({
    clientId: req.params.id,
    companyId: req.user.companyId,
    payload: req.body,
  });
  const isPasswordAccount = req.body.accountMethod === 'PASSWORD';
  await writeAudit({
    req,
    action: isPasswordAccount ? 'client.portal_user.create' : 'client.portal_user.invite',
    entity: 'Client',
    entityId: req.params.id,
    metadata: { userId: data.id, accountMethod: isPasswordAccount ? 'PASSWORD' : 'INVITATION' },
  });
  return created(res, {
    message: isPasswordAccount
      ? 'Client portal account created.'
      : 'Client portal invitation sent.',
    data,
  });
});

const updatePortalUser = asyncHandler(async (req, res) => {
  const data = await accessService.update({
    clientId: req.params.id,
    companyId: req.user.companyId,
    userId: req.params.userId,
    payload: req.body,
  });
  await writeAudit({
    req,
    action: 'client.portal_user.update',
    entity: 'Client',
    entityId: req.params.id,
    metadata: { userId: data.id },
  });
  return success(res, { message: 'Client portal access updated.', data });
});

const removePortalUser = asyncHandler(async (req, res) => {
  await accessService.remove({
    clientId: req.params.id,
    companyId: req.user.companyId,
    userId: req.params.userId,
  });
  await writeAudit({
    req,
    action: 'client.portal_user.remove',
    entity: 'Client',
    entityId: req.params.id,
    metadata: { userId: req.params.userId },
  });
  return success(res, { message: 'Client portal access revoked.' });
});

module.exports = {
  createClient,
  getClient,
  getClientAnalytics,
  exportClientAnalytics,
  listClients,
  listSubclients,
  createSubclient,
  updateSubclient,
  deleteSubclient,
  updateClient,
  addCandidateFormTemplate,
  updateCandidateFormTemplate,
  verifyCandidateFormTemplateClient,
  removeCandidateFormTemplate,
  downloadCandidateFormTemplate,
  deleteClient,
  activateClient,
  inactivateClient,
  restoreClient,
  listPortalUsers,
  listPortalRoles,
  savePortalRole,
  removePortalRole,
  listRetentionReview,
  setRetentionLegalHold,
  anonymizeRetentionCandidate,
  invitePortalUser,
  updatePortalUser,
  removePortalUser,
};
