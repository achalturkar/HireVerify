'use strict';

const asyncHandler = require('../../utils/asyncHandler');
const { success, created } = require('../../utils/response');
const service = require('./verifier.service');

const list = asyncHandler(async (req, res) =>
  success(res, {
    message: 'Company verifiers',
    data: await service.list({
      companyId: req.user.companyId,
      includeInactive: req.query.includeInactive,
    }),
  }),
);

const create = asyncHandler(async (req, res) =>
  created(res, {
    message: 'Verifier created.',
    data: await service.create({ ...req.body, companyId: req.user.companyId }),
  }),
);

const update = asyncHandler(async (req, res) =>
  success(res, {
    message: 'Verifier updated.',
    data: await service.update({
      companyId: req.user.companyId,
      id: req.params.id,
      payload: req.body,
    }),
  }),
);

module.exports = { list, create, update };
