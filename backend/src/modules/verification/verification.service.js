'use strict';

const { prisma } = require('../../common/prisma');
const repo = require('./verification.repository');
const { NotFoundError, BadRequestError, ConflictError } = require('../../utils/errors');
const PDFDocument = require('pdfkit');
const surepass = require('./providers/surepass.provider');
const verifyAll = require('./providers/verifyall.provider');
const { buildInsufficiencyHistory } = require('./insufficiency-history');

const providerImages = (value) => {
  if (!value || typeof value !== 'object') return [];
  return Object.values(value).filter(
    (item) => typeof item === 'string' && /^(https?:|data:image\/)/i.test(item),
  );
};

const fetchImage = async (url) => {
  if (/^data:image\//i.test(url)) {
    const encoded = url.split(',')[1];
    return encoded ? Buffer.from(encoded, 'base64') : null;
  }
  try {
    const response = await fetch(url);
    return response.ok ? Buffer.from(await response.arrayBuffer()) : null;
  } catch {
    return null;
  }
};

const toDto = (check) => {
  const replyDocumentIds = new Set(
    (check.events || []).flatMap((event) =>
      event.metadata?.kind === 'INSUFFICIENCY_REPLY' && Array.isArray(event.metadata.documentIds)
        ? event.metadata.documentIds
        : [],
    ),
  );
  const replyDocuments = (check.case?.candidate?.documents || []).filter((document) =>
    replyDocumentIds.has(document.id),
  );
  const historyDocuments = [...(check.documents || []), ...replyDocuments];
  return {
    id: check.id,
    caseId: check.caseId,
    type: check.type,
    provider: check.provider,
    status: check.status,
    result: check.result,
    priority: check.priority,
    providerRequestId: check.providerRequestId,
    providerReferenceId: check.providerReferenceId,
    inputData: check.inputData,
    resultData: check.resultData,
    rawResponse: check.rawResponse,
    failureReason: check.failureReason,
    remarks: check.remarks,
    startedAt: check.startedAt,
    completedAt: check.completedAt,
    retryCount: check.retryCount,
    createdAt: check.createdAt,
    updatedAt: check.updatedAt,
    isLocked: check.isLocked,
    lockedAt: check.lockedAt,
    documents: check.documents || [],
    insufficiencies: buildInsufficiencyHistory(check.events || [], historyDocuments),
    checkType: check.checkType || undefined,
    case: check.case
      ? {
          id: check.case.id,
          caseNumber: check.case.caseNumber,
          companyId: check.case.companyId,
          candidateId: check.case.candidateId,
          clientId: check.case.clientId,
          status: check.case.status,
        }
      : undefined,
  };
};

const assertCaseEditable = (check) => {
  if (['COMPLETED', 'CANCELLED'].includes(check.case.status)) {
    throw new ConflictError(
      'This case is finalized and its verification details cannot be changed.',
    );
  }
};

const get = async ({ id, companyId }) => {
  const check = await repo.findById(id, companyId);
  if (!check) throw new NotFoundError('Verification check not found');
  return toDto(check);
};

const list = async ({ companyId, caseId, type, status }) => ({
  items: (await repo.list(companyId, { caseId, type, status })).map(toDto),
});

const listInsufficiencies = async ({
  companyId,
  page = 1,
  limit = 20,
  search = '',
  caseId,
  status = 'OPEN',
}) => {
  const normalizedSearch = String(search).trim();
  const skip = (page - 1) * limit;
  const where = {
    AND: [
      { metadata: { path: ['kind'], equals: 'INSUFFICIENCY_REQUEST' } },
      { case: { is: { companyId, ...(caseId ? { id: caseId } : {}) } } },
      ...(status === 'ALL' ? [] : [{ metadata: { path: ['state'], equals: status } }]),
      ...(normalizedSearch
        ? [
            {
              OR: [
                {
                  case: {
                    is: {
                      caseNumber: { contains: normalizedSearch, mode: 'insensitive' },
                    },
                  },
                },
                {
                  case: {
                    is: {
                      candidate: {
                        is: {
                          OR: [
                            { fullName: { contains: normalizedSearch, mode: 'insensitive' } },
                            { candidateCode: { contains: normalizedSearch, mode: 'insensitive' } },
                          ],
                        },
                      },
                    },
                  },
                },
                {
                  verification: {
                    is: { type: { contains: normalizedSearch, mode: 'insensitive' } },
                  },
                },
              ],
            },
          ]
        : []),
    ],
  };
  const [requests, total] = await Promise.all([
    prisma.verificationEvent.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        caseId: true,
        verificationId: true,
        metadata: true,
        createdAt: true,
        case: {
          select: {
            id: true,
            caseNumber: true,
            status: true,
            candidate: {
              select: { id: true, fullName: true, candidateCode: true },
            },
          },
        },
        verification: {
          select: {
            id: true,
            type: true,
            status: true,
            isLocked: true,
            checkType: { select: { label: true } },
          },
        },
      },
    }),
    prisma.verificationEvent.count({ where }),
  ]);
  const verificationIds = [...new Set(requests.map((request) => request.verificationId).filter(Boolean))];
  const relatedEvents = verificationIds.length
    ? await prisma.verificationEvent.findMany({
        where: {
          verificationId: { in: verificationIds },
          OR: [
            { metadata: { path: ['kind'], equals: 'INSUFFICIENCY_REQUEST' } },
            { metadata: { path: ['kind'], equals: 'INSUFFICIENCY_REPLY' } },
            { metadata: { path: ['kind'], equals: 'INSUFFICIENCY_REVIEW' } },
          ],
        },
        select: { id: true, verificationId: true, metadata: true, createdAt: true },
        orderBy: { createdAt: 'asc' },
      })
    : [];
  const documentIds = [
    ...new Set(
      relatedEvents.flatMap((event) =>
        event.metadata?.kind === 'INSUFFICIENCY_REPLY' &&
        Array.isArray(event.metadata.documentIds)
          ? event.metadata.documentIds
          : [],
      ),
    ),
  ];
  const documents = documentIds.length
    ? await prisma.candidateDocument.findMany({
        where: { id: { in: documentIds } },
        select: {
          id: true,
          fileName: true,
          fileUrl: true,
          documentType: true,
          mimeType: true,
          uploadedAt: true,
        },
      })
    : [];
  const eventsByVerification = new Map();
  relatedEvents.forEach((event) => {
    const events = eventsByVerification.get(event.verificationId) || [];
    events.push(event);
    eventsByVerification.set(event.verificationId, events);
  });
  const items = requests.map((request) => {
    const issue = buildInsufficiencyHistory(
      eventsByVerification.get(request.verificationId) || [],
      documents,
    ).find((entry) => entry.id === request.id);
    return {
      id: request.id,
      status: request.metadata?.state === 'RESOLVED' ? 'RESOLVED' : 'OPEN',
      provided: request.metadata?.provided || '',
      needed: request.metadata?.needed || '',
      authorName: request.metadata?.authorName || 'Verification team',
      createdAt: request.createdAt,
      resolvedAt: request.metadata?.resolvedAt || null,
      resolvedByName: request.metadata?.resolvedByName || null,
      replies: issue?.replies || [],
      case: {
        id: request.case.id,
        caseNumber: request.case.caseNumber,
        status: request.case.status,
      },
      candidate: request.case.candidate,
      check: request.verification
        ? {
            id: request.verification.id,
            type: request.verification.type,
            label:
              request.verification.checkType?.label ||
              request.verification.type.replaceAll('_', ' '),
            status: request.verification.status,
            isLocked: request.verification.isLocked,
          }
        : null,
    };
  });
  return {
    items,
    meta: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
};

const create = async ({ payload, companyId }) => {
  const caseItem = await repo.findCase(payload.caseId, companyId);
  if (!caseItem) throw new NotFoundError('BGV case not found');
  if (['COMPLETED', 'CANCELLED'].includes(caseItem.status))
    throw new ConflictError('This case is finalized and cannot be changed.');
  const checkType = await repo.findCheckType(payload.type);
  if (!checkType?.isActive) throw new BadRequestError('This verification check is unavailable.');
  const provider = payload.provider || checkType.defaultProvider;
  if (provider === 'VERIFYALL' && payload.type !== 'UAN')
    throw new BadRequestError('VerifyAll is currently available only for UAN verification.');
  const check = await repo.create({
    caseId: payload.caseId,
    type: payload.type,
    provider,
    priority: payload.priority || 0,
    inputData: payload.inputData || null,
  });
  await repo.event({
    caseId: check.caseId,
    verificationId: check.id,
    eventType: 'CREATED',
    message: 'Verification check created',
  });
  return toDto(check);
};

const update = async ({ id, companyId, payload }) => {
  const current = await repo.findById(id, companyId);
  if (!current) throw new NotFoundError('Verification check not found');
  assertCaseEditable(current);
  if (current.isLocked) throw new BadRequestError('This verification is locked');
  if (current.type === 'EMPLOYMENT' && payload.resultData !== undefined) {
    const resultData =
      payload.resultData &&
      typeof payload.resultData === 'object' &&
      !Array.isArray(payload.resultData)
        ? payload.resultData
        : {};
    const entries = Array.isArray(resultData.entries) ? resultData.entries : [];
    const retainedEntryIds = new Set(
      entries
        .filter((entry) => entry && typeof entry === 'object')
        .map((entry) => entry.id)
        .filter((entryId) => typeof entryId === 'string'),
    );
    if (
      (current.documents || []).some(
        (document) =>
          document.employmentEntryId && !retainedEntryIds.has(document.employmentEntryId),
      )
    ) {
      throw new BadRequestError(
        'Delete the employment record’s uploaded documents before removing that record.',
      );
    }
  }
  const data = {
    status: payload.status || current.status,
    ...(payload.result !== undefined ? { result: payload.result } : {}),
    ...(payload.resultData !== undefined ? { resultData: payload.resultData } : {}),
    ...(payload.failureReason !== undefined ? { failureReason: payload.failureReason } : {}),
    ...(payload.remarks !== undefined ? { remarks: payload.remarks } : {}),
  };
  if (data.status === 'IN_PROGRESS' && !current.startedAt) data.startedAt = new Date();
  if (data.status === 'COMPLETED' || data.status === 'FAILED') data.completedAt = new Date();
  else if (
    current.status === 'COMPLETED' ||
    current.status === 'FAILED' ||
    current.status === 'CANCELLED'
  )
    data.completedAt = null;
  const updated = await repo.update(id, data);
  await repo.event({
    caseId: updated.caseId,
    verificationId: id,
    eventType:
      data.status === 'COMPLETED'
        ? 'COMPLETED'
        : data.status === 'FAILED'
          ? 'FAILED'
          : 'STATUS_CHANGED',
    status: updated.status,
    message: `Verification status changed to ${updated.status}`,
  });
  return toDto(await repo.findById(id, companyId));
};

const lock = async ({ id, companyId, locked, userId }) => {
  const current = await repo.findById(id, companyId);
  if (!current) throw new NotFoundError('Verification check not found');
  assertCaseEditable(current);
  await repo.update(id, {
    isLocked: locked,
    lockedAt: locked ? new Date() : null,
    lockedById: locked ? userId : null,
  });
  return toDto(await repo.findById(id, companyId));
};

const addDocument = async ({
  id,
  companyId,
  employmentEntryId,
  documentType,
  fileName,
  fileUrl,
  mimeType,
  fileSize,
}) => {
  const current = await repo.findById(id, companyId);
  if (!current) throw new NotFoundError('Verification check not found');
  assertCaseEditable(current);
  if (current.isLocked) throw new BadRequestError('This verification is locked');
  if (employmentEntryId) {
    if (current.type !== 'EMPLOYMENT') {
      throw new BadRequestError('Employment record documents can only be attached to employment checks.');
    }
    const resultData =
      current.resultData && typeof current.resultData === 'object' && !Array.isArray(current.resultData)
        ? current.resultData
        : {};
    const entries = Array.isArray(resultData.entries) ? resultData.entries : [resultData];
    if (
      !entries.some(
        (entry) => entry && typeof entry === 'object' && entry.id === employmentEntryId,
      )
    ) {
      throw new BadRequestError('Save the employment record before uploading its documents.');
    }
  }
  await repo.addDocument({
    candidateId: current.case.candidateId,
    verificationId: id,
    employmentEntryId: employmentEntryId || null,
    documentType,
    fileName,
    fileUrl,
    mimeType,
    fileSize,
  });
  return toDto(await repo.findById(id, companyId));
};

const removeDocument = async ({ id, companyId, documentId }) => {
  const current = await repo.findById(id, companyId);
  if (!current) throw new NotFoundError('Verification check not found');
  assertCaseEditable(current);
  if (current.isLocked) throw new BadRequestError('This verification is locked');
  await repo.deleteDocument(documentId, id);
  return toDto(await repo.findById(id, companyId));
};

const getInsufficiencyRequest = (check, insufficiencyId) =>
  (check.events || []).find(
    (event) => event.id === insufficiencyId && event.metadata?.kind === 'INSUFFICIENCY_REQUEST',
  );

const createInsufficiency = async ({ id, companyId, provided, needed, authorName, userId }) => {
  const current = await repo.findById(id, companyId);
  if (!current) throw new NotFoundError('Verification check not found');
  assertCaseEditable(current);
  if (current.isLocked) throw new BadRequestError('This verification is locked');
  const providedText = String(provided || '').trim();
  const neededText = String(needed || '').trim();
  if (!providedText || providedText.length > 4000)
    throw new BadRequestError('Provided details must be between 1 and 4000 characters.');
  if (!neededText || neededText.length > 4000)
    throw new BadRequestError('Required details must be between 1 and 4000 characters.');

  await repo.event({
    caseId: current.caseId,
    verificationId: id,
    eventType: 'MANUAL_REVIEW',
    status: current.status,
    message: 'Insufficiency requested',
    metadata: {
      kind: 'INSUFFICIENCY_REQUEST',
      provided: providedText,
      needed: neededText,
      authorName,
      authorId: userId || null,
      authorType: 'STAFF',
      state: 'OPEN',
    },
  });
  return toDto(await repo.findById(id, companyId));
};

const resolveInsufficiency = async ({ id, companyId, insufficiencyId, authorName, userId }) => {
  const current = await repo.findById(id, companyId);
  if (!current) throw new NotFoundError('Verification check not found');
  assertCaseEditable(current);
  if (current.isLocked) throw new BadRequestError('This verification is locked');
  const request = getInsufficiencyRequest(current, insufficiencyId);
  if (!request) throw new NotFoundError('Insufficiency request not found');
  if (request.metadata?.state === 'RESOLVED')
    throw new ConflictError('This insufficiency request is already resolved.');

  await repo.updateEvent(insufficiencyId, {
    metadata: {
      ...request.metadata,
      state: 'RESOLVED',
      resolvedAt: new Date().toISOString(),
      resolvedByName: authorName,
      resolvedById: userId || null,
    },
  });
  return toDto(await repo.findById(id, companyId));
};

const replyToInsufficiency = async ({
  id,
  caseId,
  companyId,
  clientId,
  insufficiencyId,
  message,
  files = [],
  authorName,
  userId,
}) => {
  const current = await repo.findById(id, companyId);
  if (!current || current.caseId !== caseId || current.case.clientId !== clientId)
    throw new NotFoundError('BGV case or verification check not found.');
  if (['COMPLETED', 'CANCELLED'].includes(current.case.status))
    throw new ConflictError('This BGV case no longer accepts client responses.');
  const request = getInsufficiencyRequest(current, insufficiencyId);
  if (!request) throw new NotFoundError('Insufficiency request not found.');
  if (request.metadata?.state === 'RESOLVED')
    throw new ConflictError('This insufficiency request is already resolved.');
  const priorReplies = (current.events || []).filter(
    (event) =>
      event.metadata?.kind === 'INSUFFICIENCY_REPLY' &&
      event.metadata.parentEventId === insufficiencyId,
  );
  const reviewedReplyIds = new Set(
    (current.events || [])
      .filter((event) => event.metadata?.kind === 'INSUFFICIENCY_REVIEW')
      .map((event) => event.metadata.replyEventId),
  );
  if (priorReplies.some((reply) => !reviewedReplyIds.has(reply.id)))
    throw new ConflictError('Your previous response is still waiting for review.');
  const replyMessage = String(message || '').trim();
  if (replyMessage.length > 2000) throw new BadRequestError('Replies cannot exceed 2000 characters.');
  if (!replyMessage && !files.length) throw new BadRequestError('Add a reply or upload at least one document.');
  if (files.length > 10) throw new BadRequestError('Upload no more than 10 documents per reply.');

  await prisma.$transaction(async (tx) => {
    const documents = [];
    for (const file of files) {
      documents.push(
        await tx.candidateDocument.create({
          data: {
            candidateId: current.case.candidateId,
            verificationId: null,
            documentType: 'OTHER',
            fileName: file.fileName,
            fileUrl: file.fileUrl,
            mimeType: file.mimeType,
            fileSize: file.fileSize,
          },
          select: { id: true },
        }),
      );
    }
    await tx.verificationEvent.create({
      data: {
        caseId,
        verificationId: id,
        eventType: 'MANUAL_REVIEW',
        status: current.status,
        message: 'Client replied to an insufficiency request',
        metadata: {
          kind: 'INSUFFICIENCY_REPLY',
          parentEventId: insufficiencyId,
          message: replyMessage,
          authorName,
          authorId: userId || null,
          authorType: 'CLIENT',
          documentIds: documents.map((document) => document.id),
        },
      },
    });
  });
  return toDto(await repo.findById(id, companyId));
};

const reviewInsufficiencyReply = async ({
  id,
  companyId,
  insufficiencyId,
  replyId,
  decision,
  reason,
  authorName,
  userId,
}) => {
  if (!['ACCEPT', 'REJECT'].includes(decision))
    throw new BadRequestError('Choose whether to accept or return the client response.');
  const current = await repo.findById(id, companyId);
  if (!current) throw new NotFoundError('Verification check not found');
  assertCaseEditable(current);
  if (current.isLocked) throw new BadRequestError('This verification is locked');
  const request = getInsufficiencyRequest(current, insufficiencyId);
  const reply = (current.events || []).find(
    (event) =>
      event.id === replyId &&
      event.metadata?.kind === 'INSUFFICIENCY_REPLY' &&
      event.metadata.parentEventId === insufficiencyId,
  );
  if (!request || !reply) throw new NotFoundError('Insufficiency reply not found');
  if (request.metadata?.state === 'RESOLVED')
    throw new ConflictError('This insufficiency request is already resolved.');
  if ((current.events || []).some(
    (event) =>
      event.metadata?.kind === 'INSUFFICIENCY_REVIEW' &&
      event.metadata.replyEventId === replyId,
  ))
    throw new ConflictError('This response has already been reviewed.');
  const reviewReason = String(reason || '').trim();
  if (decision === 'REJECT' && !reviewReason)
    throw new BadRequestError('Provide a reason when returning a response to the client.');
  if (reviewReason.length > 2000)
    throw new BadRequestError('The review note cannot exceed 2000 characters.');

  const documentIds = Array.isArray(reply.metadata.documentIds) ? reply.metadata.documentIds : [];
  await prisma.$transaction(async (tx) => {
    if (documentIds.length) {
      const updated = await repo.reviewDocuments(tx, {
        candidateId: current.case.candidateId,
        verificationId: id,
        documentIds,
        decision,
        reason: reviewReason,
      });
      if (updated.count !== documentIds.length)
        throw new ConflictError('One or more submitted documents are no longer available for review.');
    }

    if (decision === 'ACCEPT') {
      await tx.verificationEvent.update({
        where: { id: insufficiencyId },
        data: {
          metadata: {
            ...request.metadata,
            state: 'RESOLVED',
            resolvedAt: new Date().toISOString(),
            resolvedByName: authorName,
            resolvedById: userId || null,
          },
        },
      });
    }
    await tx.verificationEvent.create({
      data: {
        caseId: current.caseId,
        verificationId: id,
        eventType: 'MANUAL_REVIEW',
        status: current.status,
        message:
          decision === 'ACCEPT'
            ? 'Client insufficiency response accepted'
            : 'Client insufficiency response returned for correction',
        metadata: {
          kind: 'INSUFFICIENCY_REVIEW',
          parentEventId: insufficiencyId,
          replyEventId: replyId,
          decision,
          reason: reviewReason || null,
          authorName,
          authorId: userId || null,
          reviewedAt: new Date().toISOString(),
        },
      },
    });
  });
  return toDto(await repo.findById(id, companyId));
};

const retry = async ({ id, companyId }) =>
  update({ id, companyId, payload: { status: 'RETRYING' } });

const executePan = async ({ id, companyId, pan: submittedPan }) => {
  const current = await repo.findById(id, companyId);
  if (!current) throw new NotFoundError('Verification check not found');
  assertCaseEditable(current);
  if (current.type !== 'PAN')
    throw new BadRequestError('This verification check is not a PAN check');

  const pan = String(submittedPan || '')
    .trim()
    .toUpperCase();
  if (!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(pan))
    throw new BadRequestError('A valid PAN number is required');

  await repo.update(id, {
    status: 'IN_PROGRESS',
    startedAt: new Date(),
    inputData: { ...current.inputData, pan: 'REDACTED' },
  });
  await repo.event({
    caseId: current.caseId,
    verificationId: id,
    eventType: 'API_REQUEST',
    message: 'PAN verification request sent',
  });
  try {
    const result = await surepass.verifyPan({ pan });
    const updated = await repo.update(id, {
      status: 'COMPLETED',
      result: result.result,
      resultData: result.resultData,
      providerRequestId: result.providerRequestId,
      providerReferenceId: result.providerReferenceId,
      rawResponse: result.rawResponse,
      completedAt: new Date(),
      failureReason: null,
    });
    await repo.event({
      caseId: current.caseId,
      verificationId: id,
      eventType: 'COMPLETED',
      status: 'COMPLETED',
      message: 'PAN verification completed',
    });
    return toDto(updated);
  } catch (error) {
    await repo.update(id, {
      status: 'FAILED',
      result: 'UNABLE_TO_VERIFY',
      failureReason: error.message,
      completedAt: new Date(),
    });
    await repo.event({
      caseId: current.caseId,
      verificationId: id,
      eventType: 'FAILED',
      status: 'FAILED',
      message: 'PAN verification failed',
    });
    throw error;
  }
};

const executeCheck = async ({ id, companyId, inputData, apiVersion }) => {
  const current = await repo.findById(id, companyId);
  if (!current) throw new NotFoundError('Verification check not found');
  assertCaseEditable(current);
  if (!['UAN', 'ADDRESS', 'ADDRESS_PHYSICAL', 'COURT', 'POLICE_RECORD'].includes(current.type))
    throw new BadRequestError('This check is not configured for Surepass execution');
  if (current.provider === 'VERIFYALL' && current.type !== 'UAN')
    throw new BadRequestError('VerifyAll is currently available only for UAN verification.');
  await repo.update(id, { status: 'IN_PROGRESS', startedAt: new Date(), inputData });
  await repo.event({
    caseId: current.caseId,
    verificationId: id,
    eventType: 'API_REQUEST',
    message: `${current.type} verification request sent`,
  });
  try {
    const result =
      current.provider === 'VERIFYALL'
        ? await verifyAll.verifyUan(inputData)
        : await surepass.verifyCheck({ type: current.type, inputData, apiVersion });
    const updated = await repo.update(id, {
      status: 'COMPLETED',
      result: result.result,
      resultData: result.resultData,
      providerRequestId: result.providerRequestId,
      providerReferenceId: result.providerReferenceId,
      rawResponse: result.rawResponse,
      completedAt: new Date(),
      failureReason: null,
    });
    await repo.event({
      caseId: current.caseId,
      verificationId: id,
      eventType: 'COMPLETED',
      status: 'COMPLETED',
      message: `${current.type} verification completed`,
    });
    return toDto(updated);
  } catch (error) {
    await repo.update(id, {
      status: 'FAILED',
      result: 'UNABLE_TO_VERIFY',
      failureReason: error.message,
      completedAt: new Date(),
    });
    await repo.event({
      caseId: current.caseId,
      verificationId: id,
      eventType: 'FAILED',
      status: 'FAILED',
      message: `${current.type} verification failed`,
    });
    throw error;
  }
};

const buildPdf = async ({ id, companyId }) => {
  const check = await repo.findById(id, companyId);
  if (!check) throw new NotFoundError('Verification check not found');
  if (check.type === 'UAN' && check.provider === 'VERIFYALL') {
    return buildStandalonePdf({
      type: 'UAN',
      inputData: check.inputData,
      provider: 'VERIFYALL',
      providerResponse: check,
    });
  }
  const doc = new PDFDocument({ size: 'A4', margin: 48 });
  doc
    .fillColor('#0B3B66')
    .fontSize(22)
    .font('Helvetica-Bold')
    .text('HireVerify', { continued: true })
    .fillColor('#0E7C6B')
    .text(' Verification Report');
  doc
    .moveDown(0.5)
    .fillColor('#667085')
    .fontSize(10)
    .font('Helvetica')
    .text(`Generated ${new Date().toLocaleString()}`);
  doc.moveDown().strokeColor('#D0D5DD').moveTo(48, doc.y).lineTo(547, doc.y).stroke();
  doc
    .moveDown()
    .fillColor('#101828')
    .fontSize(15)
    .font('Helvetica-Bold')
    .text(`${check.type} Verification`);
  doc.moveDown(0.6).fontSize(10).font('Helvetica');
  const rows = [
    ['Check ID', check.id],
    ['Case', check.case?.caseNumber || check.caseId],
    ['Provider', check.provider],
    ['Status', check.status],
    ['Result', check.result],
    ['Started', check.startedAt ? new Date(check.startedAt).toLocaleString() : 'Not started'],
    [
      'Completed',
      check.completedAt ? new Date(check.completedAt).toLocaleString() : 'Not completed',
    ],
  ];
  rows.forEach(([label, value]) => {
    doc.fillColor('#667085').text(`${label}:`, { continued: true, width: 100 });
    doc.fillColor('#101828').text(` ${value}`);
    doc.moveDown(0.25);
  });
  doc
    .moveDown()
    .fillColor('#101828')
    .fontSize(13)
    .font('Helvetica-Bold')
    .text('Normalized findings');
  doc.moveDown(0.4).fontSize(10).font('Helvetica');
  const findings = check.resultData || {};
  Object.entries(findings)
    .filter(([, value]) => !providerImages(findings).includes(value))
    .forEach(([key, value]) =>
      doc
        .fillColor('#344054')
        .text(
          `${key}: ${value === null || value === undefined ? 'Not available' : typeof value === 'object' ? JSON.stringify(value) : String(value)}`,
        ),
    );
  const images = providerImages(findings);
  if (images.length) {
    doc.moveDown().fillColor('#101828').fontSize(13).font('Helvetica-Bold').text('Provider images');
    for (const imageUrl of images) {
      const image = await fetchImage(imageUrl);
      if (image) doc.moveDown(0.5).image(image, { fit: [499, 260], align: 'center' });
    }
  }
  doc
    .moveDown(2)
    .fillColor('#667085')
    .fontSize(9)
    .text(
      'Confidential verification document. This report contains normalized findings for authorized users only.',
    );
  return doc;
};

const executeStandalone = async ({ type, inputData, apiVersion, provider = 'SUREPASS' }) => {
  if (provider === 'VERIFYALL' && type !== 'UAN')
    throw new BadRequestError('VerifyAll is currently available only for UAN verification.');
  if (type === 'PAN' && !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(String(inputData.pan || '').toUpperCase()))
    throw new BadRequestError('A valid PAN number is required');
  if (type === 'UAN' && !/^\d{12}$/.test(String(inputData.uan || '')))
    throw new BadRequestError('A valid 12 digit UAN number is required');
  if (provider === 'VERIFYALL') return verifyAll.verifyUan(inputData);
  return surepass.verifyStandalone({
    type,
    inputData: {
      ...inputData,
      ...(inputData.pan ? { pan: String(inputData.pan).toUpperCase() } : {}),
    },
    apiVersion,
  });
};

const uanSearchRetentionCutoff = () => {
  const cutoff = new Date();
  cutoff.setFullYear(cutoff.getFullYear() - 1);
  return cutoff;
};

const uanSearchOwner = ({ companyId, userId }) => {
  if (companyId) return { companyId };
  if (!userId) throw new BadRequestError('A user is required to access UAN search history.');
  return { companyId: null, createdById: userId };
};

const deleteExpiredUanSearches = async (owner) =>
  prisma.standaloneUanSearch.deleteMany({
    where: { ...owner, createdAt: { lt: uanSearchRetentionCutoff() } },
  });

const executeStandaloneAndSave = async ({ payload, companyId, userId }) => {
  const response = await executeStandalone(payload);
  if (payload.type !== 'UAN') return response;

  const uanNumber = String(payload.inputData?.uan || '').trim();
  const providedName =
    payload.inputData?.name || payload.inputData?.candidateName || null;
  const responseData =
    response.resultData?.data && typeof response.resultData.data === 'object'
      ? response.resultData.data
      : response.resultData;
  const candidateName =
    (typeof providedName === 'string' && providedName.trim()) ||
    responseData?.name ||
    responseData?.full_name ||
    responseData?.employment_history?.[0]?.name ||
    responseData?.employers?.[0]?.name ||
    null;
  const owner = uanSearchOwner({ companyId, userId });
  const providerRequestId =
    response.providerRequestId == null ? null : String(response.providerRequestId);
  const providerReferenceId =
    response.providerReferenceId == null ? null : String(response.providerReferenceId);
  await deleteExpiredUanSearches(owner);
  const search = await prisma.standaloneUanSearch.create({
    data: {
      ...owner,
      createdById: userId || null,
      uanNumber,
      candidateName: typeof candidateName === 'string' ? candidateName.slice(0, 255) : null,
      provider: payload.provider || 'SUREPASS',
      result: response.result,
      apiVersion: payload.apiVersion || 'v1',
      providerRequestId,
      providerReferenceId,
      inputData: {
        uan: uanNumber,
        ...(typeof providedName === 'string' && providedName.trim()
          ? { name: providedName.trim() }
          : {}),
        ...(payload.inputData?.consent
          ? {
              consent: {
                obtained: payload.inputData.consent.obtained === true,
                purpose: String(payload.inputData.consent.purpose || '').trim(),
              },
            }
          : {}),
      },
      resultData: response.resultData,
      rawResponse: response.rawResponse ?? undefined,
    },
  });
  return { ...response, providerRequestId, providerReferenceId, historyId: search.id };
};

const listStandaloneUanSearches = async ({ companyId, userId, page = 1, limit = 20, search }) => {
  const owner = uanSearchOwner({ companyId, userId });
  const cutoff = uanSearchRetentionCutoff();
  await deleteExpiredUanSearches(owner);
  const where = {
    ...owner,
    createdAt: { gte: cutoff },
    ...(search
      ? {
          OR: [
            { uanNumber: { contains: search.trim() } },
            { candidateName: { contains: search.trim(), mode: 'insensitive' } },
          ],
        }
      : {}),
  };
  const [items, total] = await Promise.all([
    prisma.standaloneUanSearch.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
      select: {
        id: true,
        uanNumber: true,
        candidateName: true,
        provider: true,
        result: true,
        apiVersion: true,
        providerRequestId: true,
        providerReferenceId: true,
        inputData: true,
        resultData: true,
        rawResponse: true,
        createdAt: true,
      },
    }),
    prisma.standaloneUanSearch.count({ where }),
  ]);
  return {
    items,
    meta: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
};

const buildStandalonePdf = async ({
  type,
  inputData,
  apiVersion,
  provider = 'SUREPASS',
  providerResponse,
}) => {
  const initiatedAt = inputData?.initiatedAt ? new Date(inputData.initiatedAt) : new Date();
  const response =
    providerResponse && typeof providerResponse === 'object' && !Array.isArray(providerResponse)
      ? providerResponse
      : await executeStandalone({ type, inputData, apiVersion, provider });
  const completedAt = new Date();
  const doc = new PDFDocument({
    size: 'A4',
    margin: 0,
    layout: 'portrait',
  });
  const pageMargin = 24;
  const data = response?.resultData || {};
  const rawPanDetails = data.rawPanDetails || {};
  const address = data.address || rawPanDetails.address || {};
  const addressText =
    typeof address === 'string'
      ? address
      : String(
          address.full ||
            [
              address.line1,
              address.line2,
              address.streetName || address.street_name,
              address.city,
              address.state,
              address.zip || address.postalCode,
              address.country,
            ]
              .filter(Boolean)
              .join(' ') ||
            'Not available',
        );

  const toDisplay = (value) =>
    value === null || value === undefined || value === ''
      ? '—'
      : typeof value === 'boolean'
        ? value
          ? 'True'
          : 'False'
        : String(value);
  const formatDateTime = (date) =>
    Number.isNaN(date.getTime())
      ? '—'
      : date
          .toLocaleString('en-GB', {
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            hour12: true,
          })
          .replace(/\//g, '-')
          .replace(',', '')
          .toLowerCase();
  const flattenNameSplit = () => {
    const split = rawPanDetails.full_name_split || data.fullNameSplit || [];
    return Array.isArray(split) ? split.join(' | ') : '—';
  };

  const pageTitle = type === 'PAN' ? 'PAN Verification' : `${type} Verification`;
  const rows = [
    [
      'PAN Number',
      toDisplay(data.panNumber || rawPanDetails.pan_number || inputData?.pan || 'Not available'),
    ],
    ['Name', toDisplay(data.fullName || rawPanDetails.full_name || 'Not available')],
    ['Father Name', toDisplay(rawPanDetails.father_name || rawPanDetails.fatherName || '—')],
    [
      'Verification Date',
      toDisplay(
        new Date()
          .toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' })
          .replace(/\//g, '-'),
      ),
    ],
    ['Verification Source', 'https://www.incometax.gov.in'],
    ['Name Split', flattenNameSplit()],
    ['Masked Aadhaar', toDisplay(rawPanDetails.masked_aadhaar || data.maskedAadhaar || '—')],
    ['Aadhaar Linked', toDisplay(rawPanDetails.aadhaar_linked ?? data.aadhaarLinked ?? '—')],
    ['Email', toDisplay(rawPanDetails.email || data.email || '—')],
    ['Phone Number', toDisplay(rawPanDetails.phone_number || data.phoneNumber || '—')],
    ['Gender', toDisplay(rawPanDetails.gender || data.gender || '—')],
    ['Date of Birth', toDisplay(rawPanDetails.dob || data.dob || '—')],
    ['Input DOB', toDisplay(rawPanDetails.input_dob || data.inputDob || '—')],
    ['DOB Verified', toDisplay(rawPanDetails.dob_verified ?? data.dobVerified ?? '—')],
    ['DOB Check', toDisplay(rawPanDetails.dob_check ?? data.dobCheck ?? '—')],
    ['Category', toDisplay(rawPanDetails.category || data.category || '—')],
    ['Less Info', toDisplay(rawPanDetails.less_info ?? data.lessInfo ?? '—')],
    ['Address', addressText],
    ['Client ID', toDisplay(data.clientId || rawPanDetails.client_id || '—')],
  ];

  const tableX = pageMargin;
  const tableW = doc.page.width - pageMargin * 2;
  const labelW = tableW * 0.4;
  const valueW = tableW - labelW;
  const borderColor = '#C5CEDB';
  const labelFill = '#E8EDF5';
  const navy = '#1F417A';
  const textInset = 7;
  const drawCell = (
    x,
    y,
    width,
    height,
    text,
    { fill, bold = false, centered = false, italic = false } = {},
  ) => {
    doc.fillColor(fill).rect(x, y, width, height).fill();
    doc.strokeColor(borderColor).lineWidth(0.55).rect(x, y, width, height).stroke();
    doc
      .fillColor(navy)
      .font(italic ? 'Helvetica-Oblique' : bold ? 'Helvetica-Bold' : 'Helvetica')
      .fontSize(9)
      .text(toDisplay(text), x + textInset, y + Math.max(6, (height - 10) / 2), {
        width: width - textInset * 2,
        height: height - 4,
        align: centered ? 'center' : 'left',
        ellipsis: true,
      });
  };

  if (type === 'UAN') {
    const envelope = data;
    const verifyAllResponse = provider === 'VERIFYALL';
    const uanData =
      verifyAllResponse || !envelope.data || typeof envelope.data !== 'object'
        ? envelope
        : envelope.data;
    const history = Array.isArray(
      verifyAllResponse ? uanData.employers : uanData.employment_history,
    )
      ? verifyAllResponse
        ? uanData.employers
        : uanData.employment_history
      : [];
    const uanValue = uanData.uan || inputData?.uan;
    const pageTitle = 'UAN Verification';
    const summaryRows = [
      ['UAN Number', uanValue || '—'],
      [
        verifyAllResponse ? 'EPF Record Name' : 'Name',
        verifyAllResponse
          ? uanData.name || '—'
          : uanData.name || inputData?.name || history[0]?.name || '—',
      ],
      [
        verifyAllResponse ? 'Relation Name' : 'Father Name',
        uanData.relation_name || uanData.father_name || history[0]?.guardian_name || '—',
      ],
      ...(verifyAllResponse
        ? [
            ['Name Match', uanData.name_match?.result || 'not_checked'],
            ['Name Match Score', uanData.name_match?.score ?? '—'],
            ['Masked Contact Number', uanData.contact_number_masked || '—'],
            ['Employer Count', uanData.summary?.employer_count ?? history.length],
            ['Total Experience (months)', uanData.summary?.total_experience_months ?? '—'],
            ['Remark', uanData.remark || '—'],
          ]
        : []),
      [
        'Verification Date',
        completedAt
          .toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' })
          .replace(/\//g, '-'),
      ],
      ['Verification Source', 'https://www.epfindia.gov.in/site_en/index.php'],
    ];
    const tableX = pageMargin;
    const tableW = doc.page.width - pageMargin * 2;
    const labelW = tableW * 0.4;
    const valueW = tableW - labelW;
    const navy = '#1F417A';
    const borderColor = '#C5CEDB';
    const labelFill = '#E8EDF5';
    const dateColumnW = tableW / 2;
    const footerY = doc.page.height - pageMargin - 12;
    const contentBottom = footerY - 52;
    let y = 0;

    const drawTitle = (title) => {
      doc.fillColor('#FFFFFF').rect(0, 0, doc.page.width, doc.page.height).fill();
      doc.fillColor('#EEF2F8').rect(tableX, pageMargin, tableW, 36).fill();
      doc
        .fillColor(navy)
        .font('Helvetica-Bold')
        .fontSize(15)
        .text(title, tableX, pageMargin + 11, { align: 'center', width: tableW });
      doc
        .fillColor(navy)
        .rect(tableX, pageMargin + 41, tableW, 27)
        .fill();
      doc
        .fillColor('#FFFFFF')
        .font('Helvetica-Bold')
        .fontSize(10)
        .text(title, tableX, pageMargin + 49, { align: 'center', width: tableW });
    };

    const drawDateHeader = () => {
      const dates = [
        ['Initiated Date', formatDateTime(initiatedAt)],
        ['Completed Date', formatDateTime(completedAt)],
      ];
      dates.forEach(([label], index) =>
        drawCell(tableX + dateColumnW * index, y, dateColumnW, 22, label, {
          fill: labelFill,
          bold: true,
        }),
      );
      y += 22;
      dates.forEach(([, value], index) =>
        drawCell(tableX + dateColumnW * index, y, dateColumnW, 24, value, { fill: '#FFFFFF' }),
      );
      y += 24;
    };

    const employmentColumns = verifyAllResponse
      ? [
          { key: 'name', label: 'Employer', width: 0.24 },
          { key: 'establishment_id', label: 'Establishment ID', width: 0.18 },
          { key: 'member_id', label: 'Member ID', width: 0.18 },
          { key: 'from', label: 'From', width: 0.1 },
          { key: 'to', label: 'To', width: 0.1 },
          { key: 'months', label: 'Months', width: 0.08 },
          { key: 'status', label: 'Status', width: 0.12 },
        ]
      : [
          { key: 'member_id', label: 'Member ID', width: 0.26 },
          { key: 'establishment_name', label: 'Establishment Name', width: 0.42 },
          { key: 'date_of_joining', label: 'Joining', width: 0.16 },
          { key: 'date_of_exit', label: 'Exit', width: 0.16 },
        ];
    const drawEmploymentHeader = () => {
      const widths = employmentColumns.map((column) => tableW * column.width);
      let x = tableX;
      employmentColumns.forEach((column, index) => {
        doc.fillColor('#4E73A6').rect(x, y, widths[index], 21).fill();
        doc.strokeColor(borderColor).lineWidth(0.55).rect(x, y, widths[index], 21).stroke();
        doc
          .fillColor('#FFFFFF')
          .font('Helvetica-Bold')
          .fontSize(8)
          .text(column.label, x + 5, y + 6, { width: widths[index] - 10, ellipsis: true });
        x += widths[index];
      });
      y += 21;
      return widths;
    };

    drawTitle(pageTitle);
    y = pageMargin + 75;
    drawDateHeader();
    summaryRows.forEach(([label, value]) => {
      const displayValue = toDisplay(value);
      doc.font('Helvetica').fontSize(8);
      const rowHeight = Math.min(
        28,
        Math.max(22, Math.ceil(doc.heightOfString(displayValue, { width: valueW - textInset * 2 }) + 10)),
      );
      drawCell(tableX, y, labelW, rowHeight, label, { fill: labelFill, bold: true });
      drawCell(tableX + labelW, y, valueW, rowHeight, displayValue, { fill: '#FFFFFF' });
      y += rowHeight;
    });

    y += 8;
    let employmentWidths = drawEmploymentHeader();
    let displayedEmployerCount = 0;
    for (const entry of history) {
      const values = employmentColumns.map((column) =>
        toDisplay(
          column.key === 'establishment_name'
            ? entry?.establishment_name || entry?.name
            : column.key === 'date_of_joining'
              ? entry?.date_of_joining || entry?.from
              : column.key === 'date_of_exit'
                ? entry?.date_of_exit || entry?.to
                : entry?.[column.key],
        ),
      );
      doc.font('Helvetica').fontSize(7.5);
      const rowHeight = Math.max(
        21,
        ...values.map((value, index) =>
          Math.ceil(doc.heightOfString(value, { width: employmentWidths[index] - 10 }) + 9),
        ),
      );
      const boundedRowHeight = Math.min(rowHeight, 28);
      if (y + boundedRowHeight > contentBottom - 28) break;
      let x = tableX;
      values.forEach((value, index) => {
        doc.fillColor('#FFFFFF').rect(x, y, employmentWidths[index], boundedRowHeight).fill();
        doc
          .strokeColor(borderColor)
          .lineWidth(0.55)
          .rect(x, y, employmentWidths[index], boundedRowHeight)
          .stroke();
        doc
          .fillColor(navy)
          .font('Helvetica')
          .fontSize(7.5)
          .text(value, x + 5, y + 6, {
            width: employmentWidths[index] - 10,
            height: boundedRowHeight - 3,
            ellipsis: true,
          });
        x += employmentWidths[index];
      });
      y += boundedRowHeight;
      displayedEmployerCount += 1;
    }

    if (displayedEmployerCount < history.length) {
      doc
        .fillColor('#667085')
        .font('Helvetica-Oblique')
        .fontSize(7)
        .text(
          `Showing ${displayedEmployerCount} of ${history.length} employer records to fit this one-page report.`,
          tableX,
          y + 4,
          { width: tableW },
        );
      y += 16;
    }
    const disclaimer =
      'Disclaimer: The content of this report has been sourced from the Employees’ Provident Fund Organisation (EPFO) verification response and is accurate as of the verification date. The data may be changed, deleted or modified thereafter.';
    doc
      .fillColor('#667085')
      .font('Helvetica-Oblique')
      .fontSize(7)
      .text(disclaimer, tableX, Math.min(y + 10, contentBottom), {
        width: tableW,
        height: footerY - Math.min(y + 10, contentBottom) - 8,
        align: 'left',
        ellipsis: true,
      });
    doc
      .strokeColor(navy)
      .lineWidth(0.7)
      .moveTo(tableX, footerY)
      .lineTo(tableX + tableW, footerY)
      .stroke();
    doc
      .fillColor('#667085')
      .font('Helvetica')
      .fontSize(7)
      .text('Confidential . © Brainhunt Ventures Pvt Ltd', tableX, footerY + 6, {
        width: tableW / 2,
      });
    doc.text('Page 1 / 1', tableX + tableW / 2, footerY + 6, {
      width: tableW / 2,
      align: 'right',
    });
    return doc;
  }

  doc.fillColor('#FFFFFF').rect(0, 0, doc.page.width, doc.page.height).fill();
  doc.fillColor('#EEF2F8').rect(tableX, pageMargin, tableW, 41).fill();
  doc
    .fillColor(navy)
    .font('Helvetica-Bold')
    .fontSize(16)
    .text(pageTitle, tableX, pageMargin + 13, { align: 'center', width: tableW });

  doc
    .fillColor(navy)
    .rect(tableX, pageMargin + 49, tableW, 32)
    .fill();
  doc
    .fillColor('#FFFFFF')
    .font('Helvetica-Bold')
    .fontSize(11)
    .text(pageTitle, tableX, pageMargin + 59, { align: 'center', width: tableW });

  let y = pageMargin + 91;
  const dateColumnW = tableW / 2;
  const dateLabels = [
    ['Initiated Date', formatDateTime(initiatedAt)],
    ['Completed Date', formatDateTime(completedAt)],
  ];
  dateLabels.forEach(([label], index) =>
    drawCell(tableX + dateColumnW * index, y, dateColumnW, 24, label, {
      fill: labelFill,
      bold: true,
    }),
  );
  y += 24;
  dateLabels.forEach(([, value], index) =>
    drawCell(tableX + dateColumnW * index, y, dateColumnW, 26, value, { fill: '#FFFFFF' }),
  );
  y += 26;

  rows.forEach(([label, value]) => {
    const displayValue = toDisplay(value);
    doc.font('Helvetica').fontSize(9);
    const textHeight = doc.heightOfString(displayValue, { width: valueW - textInset * 2 });
    const rowHeight = Math.max(25, Math.ceil(textHeight + 12));
    drawCell(tableX, y, labelW, rowHeight, label, { fill: labelFill, bold: true });
    drawCell(tableX + labelW, y, valueW, rowHeight, displayValue, { fill: '#FFFFFF' });
    y += rowHeight;
  });

  const disclaimerY = y + 13;
  const disclaimer =
    'Disclaimer: The content of this report has been sourced from the government of India websites & this report has been updated on the date of verification. The data might have been changed, deleted or modified from thereon.';
  doc
    .fillColor('#667085')
    .font('Helvetica-Oblique')
    .fontSize(8)
    .text(disclaimer, tableX, disclaimerY, { width: tableW, align: 'left' });

  const footerY = doc.page.height - pageMargin - 12;
  doc
    .strokeColor(navy)
    .lineWidth(0.7)
    .moveTo(tableX, footerY)
    .lineTo(tableX + tableW, footerY)
    .stroke();
  doc
    .fillColor('#667085')
    .font('Helvetica')
    .fontSize(7)
    .text('Confidential . © Brainhunt Ventures Pvt Ltd', tableX, footerY + 6, {
      width: tableW / 2,
    });
  doc.text('Page 1 / 1', tableX + tableW / 2, footerY + 6, { width: tableW / 2, align: 'right' });

  return doc;
};

const buildStandaloneUanSearchPdf = async ({ id, companyId, userId }) => {
  const owner = uanSearchOwner({ companyId, userId });
  const cutoff = uanSearchRetentionCutoff();
  await deleteExpiredUanSearches(owner);
  const search = await prisma.standaloneUanSearch.findFirst({
    where: { id, ...owner, createdAt: { gte: cutoff } },
  });
  if (!search) throw new NotFoundError('UAN search report not found.');
  return buildStandalonePdf({
    type: 'UAN',
    inputData: {
      ...search.inputData,
      initiatedAt: search.createdAt.toISOString(),
    },
    apiVersion: search.apiVersion,
    provider: search.provider,
    providerResponse: {
      result: search.result,
      resultData: search.resultData,
      rawResponse: search.rawResponse,
      providerRequestId: search.providerRequestId,
      providerReferenceId: search.providerReferenceId,
    },
  });
};

module.exports = {
  get,
  list,
  listInsufficiencies,
  create,
  update,
  retry,
  executePan,
  executeCheck,
  executeStandalone,
  executeStandaloneAndSave,
  listStandaloneUanSearches,
  buildStandaloneUanSearchPdf,
  buildStandalonePdf,
  lock,
  addDocument,
  removeDocument,
  createInsufficiency,
  resolveInsufficiency,
  replyToInsufficiency,
  reviewInsufficiencyReply,
  buildPdf,
};
