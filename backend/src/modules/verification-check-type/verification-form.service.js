'use strict';

const { prisma } = require('../../common/prisma');
const { BadRequestError, NotFoundError } = require('../../utils/errors');
const { validateFormDefinition } = require('./verification-form-definition');

const templateInclude = {
  versions: { orderBy: { version: 'desc' } },
};

const assertCheckType = async (checkType) => {
  const found = await prisma.verificationCheckType.findUnique({
    where: { type: checkType },
    select: { type: true },
  });
  if (!found) throw new NotFoundError('Verification check type not found.');
};

const list = async ({ checkType, includeDraft = false } = {}) => {
  const templates = await prisma.verificationFormTemplate.findMany({
    where: {
      checkType,
      isActive: true,
      ...(includeDraft ? {} : { versions: { some: { status: 'PUBLISHED' } } }),
    },
    include: templateInclude,
    orderBy: [{ name: 'asc' }, { code: 'asc' }],
  });
  return templates.map((template) => ({
    ...template,
    versions: includeDraft
      ? template.versions
      : template.versions.filter((version) => version.status === 'PUBLISHED').slice(0, 1),
  }));
};

const catalog = async () => {
  const templates = await prisma.verificationFormTemplate.findMany({
    where: {
      isActive: true,
      checkTypeDefinition: { isActive: true },
      versions: { some: { status: 'PUBLISHED' } },
    },
    include: {
      checkTypeDefinition: { select: { label: true } },
      versions: {
        where: { status: 'PUBLISHED' },
        orderBy: { version: 'desc' },
        take: 1,
      },
    },
    orderBy: [{ checkType: 'asc' }, { name: 'asc' }],
  });
  return templates.filter((template) => template.versions.length > 0);
};

const create = async ({ checkType, payload, userId }) => {
  await assertCheckType(checkType);
  const definition = validateFormDefinition(payload.definition);
  try {
    return await prisma.verificationFormTemplate.create({
      data: {
        checkType,
        code: payload.code,
        name: payload.name,
        description: payload.description || null,
        createdById: userId || null,
        updatedById: userId || null,
        versions: {
          create: {
            version: 1,
            definition,
            createdById: userId || null,
            updatedById: userId || null,
          },
        },
      },
      include: templateInclude,
    });
  } catch (error) {
    if (error.code === 'P2002')
      throw new BadRequestError('A form with this code already exists for the check type.');
    throw error;
  }
};

const saveDraft = async ({ checkType, templateId, payload, userId }) => {
  const template = await prisma.verificationFormTemplate.findFirst({
    where: { id: templateId, checkType },
    include: templateInclude,
  });
  if (!template) throw new NotFoundError('Verification form template not found.');
  const definition = validateFormDefinition(payload.definition);
  const currentDraft = template.versions.find((version) => version.status === 'DRAFT');
  if (currentDraft) {
    await prisma.verificationFormVersion.update({
      where: { id: currentDraft.id },
      data: {
        definition,
        updatedById: userId || null,
        template: {
          update: {
            ...(payload.name !== undefined ? { name: payload.name } : {}),
            ...(payload.description !== undefined
              ? { description: payload.description || null }
              : {}),
            updatedById: userId || null,
          },
        },
      },
      include: { template: true },
    });
  } else {
    const version = Math.max(0, ...template.versions.map((item) => item.version)) + 1;
    await prisma.verificationFormVersion.create({
      data: {
        templateId,
        version,
        definition,
        createdById: userId || null,
        updatedById: userId || null,
        template: {
          update: {
            ...(payload.name !== undefined ? { name: payload.name } : {}),
            ...(payload.description !== undefined
              ? { description: payload.description || null }
              : {}),
            updatedById: userId || null,
          },
        },
      },
      include: { template: true },
    });
  }
  return prisma.verificationFormTemplate.findUnique({
    where: { id: templateId },
    include: templateInclude,
  });
};

const publish = async ({ checkType, templateId, userId }) => {
  const template = await prisma.verificationFormTemplate.findFirst({
    where: { id: templateId, checkType, isActive: true },
    include: templateInclude,
  });
  if (!template) throw new NotFoundError('Verification form template not found.');
  const draft = template.versions.find((version) => version.status === 'DRAFT');
  if (!draft) throw new BadRequestError('Save a draft before publishing this form.');
  validateFormDefinition(draft.definition);
  return prisma.$transaction(async (tx) => {
    const version = await tx.verificationFormVersion.update({
      where: { id: draft.id },
      data: {
        status: 'PUBLISHED',
        publishedById: userId || null,
        publishedAt: new Date(),
        updatedById: userId || null,
      },
    });
    await tx.verificationFormTemplate.update({
      where: { id: templateId },
      data: { updatedById: userId || null },
    });
    return version;
  });
};

module.exports = { list, catalog, create, saveDraft, publish };
