'use strict';

const asyncHandler = require('../../utils/asyncHandler');
const { success, created } = require('../../utils/response');
const service = require('./verification-form.service');

const list = asyncHandler(async (req, res) => {
  const includeDraft =
    req.query.includeDraft === 'true' && req.user?.role?.isSuperAdmin === true;
  const data = await service.list({ checkType: req.params.id, includeDraft });
  return success(res, { data }, 'Verification form templates');
});

const catalog = asyncHandler(async (_req, res) => {
  const data = await service.catalog();
  return success(res, { data }, 'Published candidate form catalog');
});

const create = asyncHandler(async (req, res) => {
  const data = await service.create({
    checkType: req.params.id,
    payload: req.body,
    userId: req.user?.id,
  });
  return created(res, { data }, 'Verification form draft created');
});

const saveDraft = asyncHandler(async (req, res) => {
  const data = await service.saveDraft({
    checkType: req.params.id,
    templateId: req.params.templateId,
    payload: req.body,
    userId: req.user?.id,
  });
  return success(res, { data }, 'Verification form draft saved');
});

const publish = asyncHandler(async (req, res) => {
  const data = await service.publish({
    checkType: req.params.id,
    templateId: req.params.templateId,
    userId: req.user?.id,
  });
  return success(res, { data }, 'Verification form published');
});

module.exports = { list, catalog, create, saveDraft, publish };
