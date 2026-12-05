'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { buildInsufficiencyHistory } = require('./insufficiency-history');

test('builds a client-safe insufficiency history with its uploaded documents', () => {
  const documents = [
    {
      id: 'document-1',
      fileName: 'degree.pdf',
      fileUrl: '/uploads/degree.pdf',
      documentType: 'OTHER',
      mimeType: 'application/pdf',
      verificationId: null,
      uploadedAt: new Date('2026-12-03T08:00:00.000Z'),
      documentNumber: 'private-field-not-exposed',
    },
  ];
  const history = buildInsufficiencyHistory(
    [
      {
        id: 'reply-1',
        eventType: 'MANUAL_REVIEW',
        metadata: {
          kind: 'INSUFFICIENCY_REPLY',
          parentEventId: 'request-1',
          message: 'Uploaded the final certificate.',
          authorName: 'Client User',
          documentIds: ['document-1'],
        },
        createdAt: new Date('2026-12-03T08:00:00.000Z'),
      },
      {
        id: 'other-event',
        eventType: 'COMPLETED',
        metadata: { providerResponse: 'must not be shown' },
        createdAt: new Date('2026-12-03T07:00:00.000Z'),
      },
      {
        id: 'request-1',
        eventType: 'MANUAL_REVIEW',
        metadata: {
          kind: 'INSUFFICIENCY_REQUEST',
          provided: 'Only the fourth semester marksheet was shared.',
          needed: 'Please upload the degree certificate and all-year marksheets.',
          authorName: 'Verification Team',
          state: 'RESOLVED',
          resolvedAt: '2026-12-03T09:00:00.000Z',
          resolvedByName: 'Reviewer',
        },
        createdAt: new Date('2026-12-03T07:30:00.000Z'),
      },
    ],
    documents,
  );

  assert.equal(history.length, 1);
  assert.equal(history[0].status, 'RESOLVED');
  assert.equal(history[0].provided, 'Only the fourth semester marksheet was shared.');
  assert.equal(history[0].replies[0].message, 'Uploaded the final certificate.');
  assert.equal(history[0].replies[0].documents[0].fileName, 'degree.pdf');
  assert.equal(history[0].replies[0].reviewStatus, 'PENDING_REVIEW');
  assert.equal('documentNumber' in history[0].replies[0].documents[0], false);
});

test('exposes returned review decision and reason for a client reply', () => {
  const history = buildInsufficiencyHistory(
    [
      {
        id: 'request-1',
        metadata: { kind: 'INSUFFICIENCY_REQUEST', state: 'OPEN' },
        createdAt: new Date('2026-12-03T07:00:00.000Z'),
      },
      {
        id: 'reply-1',
        metadata: {
          kind: 'INSUFFICIENCY_REPLY',
          parentEventId: 'request-1',
          documentIds: [],
        },
        createdAt: new Date('2026-12-03T08:00:00.000Z'),
      },
      {
        id: 'review-1',
        metadata: {
          kind: 'INSUFFICIENCY_REVIEW',
          replyEventId: 'reply-1',
          decision: 'REJECT',
          reason: 'Upload a clearer copy.',
          authorName: 'Reviewer',
        },
        createdAt: new Date('2026-12-03T09:00:00.000Z'),
      },
    ],
    [],
  );

  assert.equal(history[0].replies[0].reviewStatus, 'REJECTED');
  assert.equal(history[0].replies[0].reviewReason, 'Upload a clearer copy.');
  assert.equal(history[0].replies[0].reviewedByName, 'Reviewer');
});

test('marks an approved reply as accepted and resolves the request', () => {
  const history = buildInsufficiencyHistory(
    [
      {
        id: 'request-1',
        metadata: { kind: 'INSUFFICIENCY_REQUEST', state: 'RESOLVED' },
        createdAt: new Date('2026-12-03T07:00:00.000Z'),
      },
      {
        id: 'reply-1',
        metadata: {
          kind: 'INSUFFICIENCY_REPLY',
          parentEventId: 'request-1',
          documentIds: [],
        },
        createdAt: new Date('2026-12-03T08:00:00.000Z'),
      },
      {
        id: 'review-1',
        metadata: {
          kind: 'INSUFFICIENCY_REVIEW',
          replyEventId: 'reply-1',
          decision: 'ACCEPT',
          authorName: 'Reviewer',
        },
        createdAt: new Date('2026-12-03T09:00:00.000Z'),
      },
    ],
    [],
  );

  assert.equal(history[0].status, 'RESOLVED');
  assert.equal(history[0].replies[0].reviewStatus, 'ACCEPTED');
});
