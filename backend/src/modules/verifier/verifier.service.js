'use strict';

const repo = require('./verifier.repository');
const { ConflictError, ForbiddenError, NotFoundError } = require('../../utils/errors');

const requireCompany = (companyId) => {
  if (!companyId) throw new ForbiddenError('A company account is required to manage verifiers.');
};

const list = async ({ companyId, includeInactive = false }) => {
  requireCompany(companyId);
  return repo.list(companyId, includeInactive);
};

const create = async ({ companyId, name, hrName, contactEmail, designation }) => {
  requireCompany(companyId);
  const normalizedName = name.trim();
  if (await repo.findByName(companyId, normalizedName))
    throw new ConflictError('A verifier with this name already exists.');
  return repo.create({
    companyId,
    name: normalizedName,
    hrName: hrName?.trim() || null,
    contactEmail: contactEmail?.trim().toLowerCase() || null,
    designation: designation?.trim() || null,
  });
};

const update = async ({ companyId, id, payload }) => {
  requireCompany(companyId);
  const current = await repo.findById(companyId, id);
  if (!current) throw new NotFoundError('Verifier not found.');
  const data = {};
  if (payload.name !== undefined) {
    const name = payload.name.trim();
    if (await repo.findByName(companyId, name, id))
      throw new ConflictError('A verifier with this name already exists.');
    data.name = name;
  }
  if (payload.isActive !== undefined) data.isActive = payload.isActive;
  if (payload.hrName !== undefined) data.hrName = payload.hrName?.trim() || null;
  if (payload.contactEmail !== undefined)
    data.contactEmail = payload.contactEmail?.trim().toLowerCase() || null;
  if (payload.designation !== undefined) data.designation = payload.designation?.trim() || null;
  return repo.update(id, data);
};

module.exports = { list, create, update };
