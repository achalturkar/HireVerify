'use strict';

const repo = require('./verification-check-type.repository');
const { prisma } = require('../../common/prisma');
const { BadRequestError, ConflictError, NotFoundError } = require('../../utils/errors');
const { validateFormDefinition } = require('./verification-form-definition');

const starterFormDefinition = (label) =>
  validateFormDefinition({
    description: `Provide information needed for the ${label} check.`,
    sections: [
      {
        id: 'check_details',
        label: 'Candidate information',
        repeatable: false,
        fields: [
          {
            key: 'check_details',
            label: 'Additional check details',
            type: 'textarea',
            required: false,
            enabled: true,
          },
        ],
        documents: [
          {
            code: 'SUPPORTING_DOCUMENT',
            label: 'Supporting document',
            required: false,
            enabled: true,
            acceptedTypes: ['PDF', 'JPG', 'PNG'],
            maxFileSizeMb: 10,
          },
        ],
      },
    ],
  });

const toTypeKey = (label) => {
  const normalized = label.normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
  let type = normalized
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (/^[0-9]/.test(type)) type = `CHECK_${type}`;
  if (!/^[A-Z][A-Z0-9_]{1,59}$/.test(type)) {
    throw new BadRequestError(
      'The check name must produce a key with at least two letters or numbers.',
    );
  }
  return type;
};

const list = async ({ includeInactive = false } = {}) => repo.list({ includeInactive });

const create = async ({ label, description }) => {
  const type = toTypeKey(label);
  if (await repo.findByType(type))
    throw new ConflictError('A verification check with this name or key already exists.');
  try {
    return await prisma.$transaction(async (tx) => {
      const checkType = await tx.verificationCheckType.create({
        data: {
          type,
          label,
          description: description || null,
          defaultProvider: 'MANUAL',
        },
      });
      await tx.verificationFormTemplate.create({
        data: {
          checkType: type,
          code: 'CLIENT_STARTER',
          name: `${label} candidate form`,
          description: `Starter client-specific form for ${label}.`,
          versions: {
            create: {
              version: 1,
              status: 'PUBLISHED',
              definition: starterFormDefinition(label),
              publishedAt: new Date(),
            },
          },
        },
      });
      return checkType;
    });
  } catch (error) {
    if (error.code === 'P2002')
      throw new ConflictError('A verification check with this name or key already exists.');
    throw error;
  }
};

const update = async ({ type, payload }) => {
  const current = await repo.findByType(type);
  if (!current) throw new NotFoundError('Verification check type not found.');
  if (current.type !== type)
    throw new BadRequestError('Verification check keys cannot be changed.');
  try {
    return await repo.update(type, {
      ...(payload.label !== undefined ? { label: payload.label } : {}),
      ...(payload.description !== undefined ? { description: payload.description || null } : {}),
      ...(payload.isActive !== undefined ? { isActive: payload.isActive } : {}),
    });
  } catch (error) {
    if (error.code === 'P2002')
      throw new ConflictError('A verification check with this name already exists.');
    throw error;
  }
};

module.exports = { list, create, update };
