'use strict';

const { prisma } = require('../../common/prisma');
const { getOverallVerificationStatus } = require('./bgv-report.generator');

const create = (data) => prisma.bGVCase.create({ data });

const findById = (id, companyId) =>
  prisma.bGVCase.findFirst({
    where: { id, companyId },
    include: {
      candidate: {
        select: {
          id: true,
          candidateCode: true,
          fullName: true,
          firstName: true,
          middleName: true,
          lastName: true,
          email: true,
          phone: true,
          gender: true,
          dateOfBirth: true,
          fatherName: true,
          motherName: true,
          maritalStatus: true,
          spouseName: true,
          childrenCount: true,
          employeeId: true,
          currentEmployer: true,
          employeeDesignation: true,
          joiningDate: true,
          highestQualification: true,
          courseName: true,
          institutionName: true,
          universityName: true,
          yearOfPassing: true,
          currentAddress: true,
          permanentAddress: true,
          aadhaarNumber: true,
          panNumber: true,
          uanNumber: true,
          documents: {
            where: { verificationId: null },
            orderBy: { uploadedAt: 'desc' },
            select: {
              id: true,
              documentType: true,
              fileName: true,
              fileUrl: true,
              mimeType: true,
              verificationId: true,
              verificationStatus: true,
              uploadedAt: true,
            },
          },
        },
      },
      client: {
        select: {
          id: true,
          name: true,
          logoUrl: true,
          reportShowCompanyBranding: true,
          reportShowClientBranding: true,
          reportAttachmentsPerPage: true,
          clientCode: true,
          contactEmail: true,
          company: {
            select: {
              name: true,
              contactEmail: true,
              shortCode: true,
              primaryColor: true,
              logoUrl: true,
              signatureUrl: true,
              stampUrl: true,
              address: true,
            },
          },
        },
      },
      subclient: { select: { id: true, name: true, clientCode: true } },
      checks: { include: { documents: true, checkType: { select: { label: true } } } },
      consents: {
        where: { consentType: 'BGV_CONSENT' },
        select: {
          consentType: true,
          consentGiven: true,
          revokedAt: true,
          consentedAt: true,
          createdAt: true,
        },
        orderBy: { createdAt: 'desc' },
      },
      events: { orderBy: { createdAt: 'desc' }, take: 50 },
      report: { select: { id: true, reportNumber: true, status: true, overallResult: true } },
    },
  });

const findByCaseNumber = (caseNumber) => prisma.bGVCase.findUnique({ where: { caseNumber } });

const list = async ({
  companyId,
  clientId,
  subclientId,
  candidateId,
  status,
  overallResult,
  search,
  initiatedFrom,
  initiatedTo,
  completedFrom,
  completedTo,
  skip,
  limit,
  sortBy,
  sortOrder,
}) => {
  const where = {
    companyId,
    ...(clientId ? { clientId } : {}),
    ...(subclientId === 'none' ? { subclientId: null } : subclientId ? { subclientId } : {}),
    ...(candidateId ? { candidateId } : {}),
    ...(status ? { status } : {}),
    ...(overallResult ? { overallResult } : {}),
    ...(initiatedFrom || initiatedTo
      ? {
          initiatedAt: {
            ...(initiatedFrom ? { gte: new Date(initiatedFrom) } : {}),
            ...(initiatedTo
              ? { lt: new Date(new Date(initiatedTo).getTime() + 24 * 60 * 60 * 1000) }
              : {}),
          },
        }
      : {}),
    ...(completedFrom || completedTo
      ? {
          completedAt: {
            ...(completedFrom ? { gte: new Date(completedFrom) } : {}),
            ...(completedTo
              ? { lt: new Date(new Date(completedTo).getTime() + 24 * 60 * 60 * 1000) }
              : {}),
          },
        }
      : {}),
    ...(search
      ? {
          OR: [
            { caseNumber: { contains: search, mode: 'insensitive' } },
            { clientReference: { contains: search, mode: 'insensitive' } },
            { candidate: { firstName: { contains: search, mode: 'insensitive' } } },
            { candidate: { lastName: { contains: search, mode: 'insensitive' } } },
          ],
        }
      : {}),
  };
  const [items, total] = await Promise.all([
    prisma.bGVCase.findMany({
      where,
      skip,
      take: limit,
      orderBy: { [sortBy]: sortOrder },
      include: {
        candidate: {
          select: {
            id: true,
            candidateCode: true,
            fullName: true,
            firstName: true,
            middleName: true,
            lastName: true,
            email: true,
            phone: true,
          },
        },
        client: { select: { id: true, name: true, clientCode: true, contactEmail: true } },
        subclient: { select: { id: true, name: true, clientCode: true } },
        checks: {
          select: {
            type: true,
            status: true,
            checkType: { select: { label: true } },
            result: true,
            resultData: true,
            remarks: true,
            documents: { select: { id: true } },
            events: {
              where: {
                metadata: { path: ['kind'], equals: 'INSUFFICIENCY_REQUEST' },
              },
              select: { metadata: true },
            },
          },
        },
        consents: {
          where: { consentType: 'BGV_CONSENT' },
          select: {
            consentType: true,
            consentGiven: true,
            revokedAt: true,
            consentedAt: true,
            createdAt: true,
            consentVersion: true,
            consentText: true,
          },
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
        _count: { select: { checks: true } },
      },
    }),
    prisma.bGVCase.count({ where }),
  ]);
  return {
    items: items.map(({ checks, ...item }) => ({
      ...item,
      openInsufficiencyCount: checks.reduce(
        (count, check) =>
          count +
          (check.events || []).filter((event) => event.metadata?.state !== 'RESOLVED').length,
        0,
      ),
      verificationStatuses: checks.map((check) => check.status),
      verificationChecks: checks.map((check) => ({
        type: check.type,
        label: check.checkType?.label || check.type.replaceAll('_', ' '),
        status: check.status,
      })),
      reportVerificationStatus: getOverallVerificationStatus(checks, item.overallResult),
    })),
    total,
  };
};

const update = (id, data) => prisma.bGVCase.update({ where: { id }, data });
const updateMeta = (id, data) => prisma.bGVCase.update({ where: { id }, data });
const remove = (id) => prisma.bGVCase.delete({ where: { id } });

const createEvent = (data) => prisma.verificationEvent.create({ data });

module.exports = {
  create,
  findById,
  findByCaseNumber,
  list,
  update,
  updateMeta,
  remove,
  createEvent,
};
