'use strict';

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const safeDocument = (document) => ({
  id: document.id,
  fileName: document.fileName,
  fileUrl: document.fileUrl,
  documentType: document.documentType,
  mimeType: document.mimeType,
  uploadedAt: document.uploadedAt,
});

const buildInsufficiencyHistory = (events = [], documents = []) => {
  const documentsById = new Map(documents.map((document) => [document.id, document]));
  const insufficiencyEvents = events
    .map((event) => ({
      ...event,
      metadata: isRecord(event.metadata) ? event.metadata : {},
    }))
    .filter((event) =>
      ['INSUFFICIENCY_REQUEST', 'INSUFFICIENCY_REPLY', 'INSUFFICIENCY_REVIEW'].includes(
        event.metadata.kind,
      ),
    )
    .sort((left, right) => new Date(left.createdAt) - new Date(right.createdAt));
  const requests = insufficiencyEvents.filter((event) => event.metadata.kind === 'INSUFFICIENCY_REQUEST');
  const repliesByRequest = new Map();
  const reviewsByReply = new Map();

  for (const event of insufficiencyEvents) {
    if (event.metadata.kind === 'INSUFFICIENCY_REVIEW') {
      const reviews = reviewsByReply.get(event.metadata.replyEventId) || [];
      reviews.push(event);
      reviewsByReply.set(event.metadata.replyEventId, reviews);
    }
  }

  for (const event of insufficiencyEvents) {
    if (event.metadata.kind !== 'INSUFFICIENCY_REPLY') continue;
    const replies = repliesByRequest.get(event.metadata.parentEventId) || [];
    const latestReview = (reviewsByReply.get(event.id) || []).slice(-1)[0];
    const documentIds = Array.isArray(event.metadata.documentIds) ? event.metadata.documentIds : [];
    const documents = documentIds.map((id) => documentsById.get(id)).filter(Boolean);
    const reviewStatus = latestReview?.metadata.decision || 'PENDING';
    replies.push({
      id: event.id,
      message: event.metadata.message || '',
      authorName: event.metadata.authorName || 'Portal user',
      createdAt: event.createdAt,
      documents: documents.map(safeDocument),
      reviewStatus:
        reviewStatus === 'ACCEPT'
          ? 'ACCEPTED'
          : reviewStatus === 'REJECT'
            ? 'REJECTED'
            : 'PENDING_REVIEW',
      reviewReason: latestReview?.metadata.reason || null,
      reviewedByName: latestReview?.metadata.authorName || null,
      reviewedAt: latestReview?.createdAt || null,
    });
    repliesByRequest.set(event.metadata.parentEventId, replies);
  }

  return requests.map((event) => ({
    id: event.id,
    provided: event.metadata.provided || '',
    needed: event.metadata.needed || '',
    authorName: event.metadata.authorName || 'Verification team',
    createdAt: event.createdAt,
    status: event.metadata.state === 'RESOLVED' ? 'RESOLVED' : 'OPEN',
    resolvedAt: event.metadata.resolvedAt || null,
    resolvedByName: event.metadata.resolvedByName || null,
    replies: repliesByRequest.get(event.id) || [],
    documents: (Array.isArray(event.metadata.documentIds) ? event.metadata.documentIds : [])
      .map((id) => documentsById.get(id))
      .filter(Boolean)
      .map(safeDocument),
  }));
};

module.exports = { buildInsufficiencyHistory };
