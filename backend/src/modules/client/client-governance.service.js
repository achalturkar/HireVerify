'use strict';

const fs = require('fs/promises');
const path = require('path');
const { prisma } = require('../../common/prisma');
const { BadRequestError, ConflictError, NotFoundError } = require('../../utils/errors');

const DAY_MS = 24 * 60 * 60 * 1000;
const FINAL_CASE_STATUSES = new Set(['COMPLETED', 'CANCELLED']);

const assertClient = async (clientId, companyId) => {
  const client = await prisma.client.findFirst({
    where: { id: clientId, companyId, isDeleted: false },
    select: { id: true, retentionPeriodDays: true, retentionStartEvent: true },
  });
  if (!client) throw new NotFoundError('Client not found.');
  return client;
};

const getRetentionDate = (candidate, startEvent) => {
  if (startEvent === 'candidate_created') return candidate.createdAt;
  const latestCase = candidate.bgvCases[0];
  if (!latestCase) return null;
  if (startEvent === 'case_created') return latestCase.createdAt;
  return latestCase.completedAt;
};

const listRetentionReview = async ({ clientId, companyId }) => {
  const client = await assertClient(clientId, companyId);
  if (!client.retentionPeriodDays) {
    return { configured: false, retentionPeriodDays: null, startEvent: null, items: [] };
  }
  const candidates = await prisma.candidate.findMany({
    where: {
      clientId,
      companyId,
      isDeleted: false,
      retentionAnonymizedAt: null,
    },
    select: {
      id: true,
      candidateCode: true,
      fullName: true,
      createdAt: true,
      retentionLegalHold: true,
      retentionLegalHoldReason: true,
      bgvCases: {
        orderBy: { createdAt: 'desc' },
        select: { id: true, status: true, createdAt: true, completedAt: true },
      },
    },
  });
  const now = Date.now();
  const items = candidates.flatMap((candidate) => {
    const eligibleAt = getRetentionDate(candidate, client.retentionStartEvent || 'case_completed');
    if (!eligibleAt || candidate.bgvCases.some((item) => !FINAL_CASE_STATUSES.has(item.status)))
      return [];
    const reviewAt = new Date(eligibleAt.getTime() + client.retentionPeriodDays * DAY_MS);
    if (reviewAt.getTime() > now) return [];
    return [
      {
        id: candidate.id,
        candidateCode: candidate.candidateCode,
        fullName: candidate.fullName,
        eligibleAt,
        reviewAt,
        legalHold: candidate.retentionLegalHold,
        legalHoldReason: candidate.retentionLegalHoldReason,
        caseCount: candidate.bgvCases.length,
      },
    ];
  });
  return {
    configured: true,
    retentionPeriodDays: client.retentionPeriodDays,
    startEvent: client.retentionStartEvent || 'case_completed',
    items,
  };
};

const setLegalHold = async ({ clientId, companyId, candidateId, legalHold, reason }) => {
  await assertClient(clientId, companyId);
  const candidate = await prisma.candidate.findFirst({
    where: { id: candidateId, clientId, companyId, isDeleted: false, retentionAnonymizedAt: null },
    select: { id: true },
  });
  if (!candidate) throw new NotFoundError('Candidate not found in this retention review.');
  if (legalHold && !String(reason || '').trim()) {
    throw new BadRequestError('Provide a reason when placing a legal hold.');
  }
  const result = await prisma.candidate.updateMany({
    where: {
      id: candidateId,
      isDeleted: false,
      retentionAnonymizedAt: null,
    },
    data: {
      retentionLegalHold: legalHold,
      retentionLegalHoldReason: legalHold ? String(reason).trim() : null,
    },
  });
  if (!result.count) throw new ConflictError('Candidate data has already been anonymized.');
  return { id: candidateId, retentionLegalHold: legalHold, retentionLegalHoldReason: legalHold ? String(reason).trim() : null };
};

const localUploadPath = (fileUrl) => {
  if (typeof fileUrl !== 'string' || !fileUrl.startsWith('/uploads/')) return null;
  const uploadRoot = path.resolve(process.cwd(), 'uploads');
  const filePath = path.resolve(process.cwd(), `.${fileUrl}`);
  const relative = path.relative(uploadRoot, filePath);
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new BadRequestError('A stored upload path is invalid; anonymization was stopped.');
  }
  return filePath;
};

const anonymizeExpiredCandidate = async ({ clientId, companyId, candidateId, currentUserId }) => {
  const review = await listRetentionReview({ clientId, companyId });
  const item = review.items.find((candidate) => candidate.id === candidateId);
  if (!item) throw new ConflictError('Candidate is not currently eligible for retention review.');
  if (item.legalHold) throw new ConflictError('Remove the legal hold before approving anonymization.');

  const candidate = await prisma.candidate.findFirst({
    where: { id: candidateId, clientId, companyId, isDeleted: false, retentionAnonymizedAt: null },
    select: {
      id: true,
      documents: { select: { fileUrl: true } },
      bgvCases: {
        select: {
          id: true,
          report: { select: { pdfUrl: true } },
        },
      },
    },
  });
  if (!candidate) throw new NotFoundError('Candidate not found in this retention review.');
  const filePaths = [
    ...candidate.documents.map((document) => document.fileUrl),
    ...candidate.bgvCases.map((item) => item.report?.pdfUrl).filter(Boolean),
  ]
    .map(localUploadPath)
    .filter(Boolean);
  const caseIds = candidate.bgvCases.map((item) => item.id);
  const now = new Date();

  for (const filePath of new Set(filePaths)) {
    await fs.unlink(filePath).catch((error) => {
      if (error.code !== 'ENOENT') throw error;
    });
  }

  await prisma.$transaction(async (tx) => {
    await tx.candidateDocument.deleteMany({ where: { candidateId } });
    await tx.candidateFormSubmission.updateMany({
      where: { candidateId },
      data: { responses: {} },
    });
    if (caseIds.length) {
      await tx.verificationCheck.updateMany({
        where: { caseId: { in: caseIds } },
        data: { resultData: {}, remarks: null },
      });
      await tx.verificationEvent.updateMany({
        where: { caseId: { in: caseIds } },
        data: {
          message: 'Details removed under the configured data-retention policy.',
          metadata: {},
        },
      });
      await tx.bGVCase.updateMany({
        where: { id: { in: caseIds } },
        data: { remarks: null, clientReference: null },
      });
      await tx.bGVReport.updateMany({
        where: { candidateId },
        data: { reportData: {}, summary: null, pdfUrl: null },
      });
    }
    await tx.candidatePortalInvitation.updateMany({
      where: { candidateId },
      data: { revokedAt: now, encryptedToken: null },
    });
    const anonymized = await tx.candidate.updateMany({
      where: {
        id: candidateId,
        retentionLegalHold: false,
        retentionAnonymizedAt: null,
        isDeleted: false,
      },
      data: {
        isDeleted: true,
        deletedAt: now,
        candidateCode: `ANON-${candidateId.replace(/-/g, '').slice(0, 20)}`,
        fullName: '[Redacted]',
        firstName: '[Redacted]',
        middleName: null,
        lastName: '[Redacted]',
        email: null,
        phone: null,
        dateOfBirth: null,
        gender: null,
        fatherName: null,
        motherName: null,
        maritalStatus: null,
        spouseName: null,
        childrenCount: null,
        candidateNotes: null,
        companyRemark: null,
        aadhaarNumber: null,
        panNumber: null,
        uanNumber: null,
        passportNumber: null,
        drivingLicenseNumber: null,
        voterIdNumber: null,
        highestQualification: null,
        courseName: null,
        institutionName: null,
        universityName: null,
        yearOfPassing: null,
        gradeOrPercentage: null,
        educationHistory: [],
        employeeId: null,
        employeeDesignation: null,
        employeeDepartment: null,
        employmentType: null,
        joiningDate: null,
        workLocation: null,
        currentEmployer: null,
        employerHrName: null,
        employerHrPhone: null,
        employerHrEmail: null,
        employmentHistory: [],
        referenceChecks: [],
        currentAddress: null,
        permanentAddress: null,
        addressDetails: {},
        addressVerificationLocations: [],
        policeVerificationHistory: [],
        retentionAnonymizedAt: now,
        updatedById: currentUserId || null,
      },
    });
    if (!anonymized.count)
      throw new ConflictError('A legal hold was added or this record was already anonymized.');
  });

  return { id: candidateId, anonymizedAt: now };
};

module.exports = { listRetentionReview, setLegalHold, anonymizeExpiredCandidate };
