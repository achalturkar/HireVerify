'use strict';

const { prisma } = require('../../common/prisma');

const findCase = (caseId, companyId) =>
  prisma.bGVCase.findFirst({
    where: { id: caseId, companyId },
    select: { id: true, status: true },
  });
const findCheckType = (type) => prisma.verificationCheckType.findUnique({ where: { type } });
const findById = (id, companyId) =>
  prisma.verificationCheck.findFirst({
    where: { id, case: { companyId } },
    include: {
      case: {
        select: {
          id: true,
          caseNumber: true,
          companyId: true,
          candidateId: true,
          clientId: true,
          status: true,
          candidate: {
            select: {
              documents: {
                where: { verificationId: null },
                select: {
                  id: true,
                  fileName: true,
                  fileUrl: true,
                  documentType: true,
                  mimeType: true,
                  uploadedAt: true,
                  verificationId: true,
                },
              },
            },
          },
        },
      },
      documents: true,
      events: { orderBy: { createdAt: 'asc' } },
      checkType: { select: { label: true } },
    },
  });
const create = (data) =>
  prisma.verificationCheck.create({
    data,
    include: {
      documents: true,
      events: { orderBy: { createdAt: 'asc' } },
      checkType: { select: { label: true } },
    },
  });
const update = (id, data) => prisma.verificationCheck.update({ where: { id }, data });
const list = (companyId, { caseId, type, status } = {}) =>
  prisma.verificationCheck.findMany({
    where: {
      case: { companyId, ...(caseId ? { id: caseId } : {}) },
      ...(type ? { type } : {}),
      ...(status ? { status } : {}),
    },
    include: {
      ...(caseId
        ? {
            case: {
              select: {
                id: true,
                caseNumber: true,
                companyId: true,
                candidateId: true,
                clientId: true,
                status: true,
                candidate: {
                  select: {
                    documents: {
                      where: { verificationId: null },
                      select: {
                        id: true,
                        fileName: true,
                        fileUrl: true,
                        documentType: true,
                        mimeType: true,
                        uploadedAt: true,
                        verificationId: true,
                      },
                    },
                  },
                },
              },
            },
            events: { orderBy: { createdAt: 'asc' } },
          }
        : {}),
      documents: true,
      checkType: { select: { label: true } },
    },
    orderBy: [{ priority: 'desc' }, { createdAt: 'asc' }],
  });
const event = (data) => prisma.verificationEvent.create({ data });
const updateEvent = (id, data) => prisma.verificationEvent.update({ where: { id }, data });
const addDocument = (data) => prisma.candidateDocument.create({ data });
const reviewDocuments = (tx, { candidateId, verificationId, documentIds, decision, reason }) =>
  tx.candidateDocument.updateMany({
    where: {
      id: { in: documentIds },
      candidateId,
      OR: [{ verificationId: null }, { verificationId }],
    },
    data:
      decision === 'ACCEPT'
        ? {
            verificationId,
            verificationStatus: 'VERIFIED',
            verifiedAt: new Date(),
            remarks: null,
          }
        : {
            verificationId: null,
            verificationStatus: 'REJECTED',
            verifiedAt: null,
            remarks: reason,
          },
  });
const deleteDocument = (id, verificationId) =>
  prisma.candidateDocument.deleteMany({ where: { id, verificationId } });

module.exports = {
  findCase,
  findCheckType,
  findById,
  create,
  update,
  list,
  event,
  updateEvent,
  addDocument,
  reviewDocuments,
  deleteDocument,
};
