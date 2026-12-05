'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { sendClientDailyDigests } = require('./client-daily-digest');

const now = new Date('2026-12-02T03:30:00.000Z');

const client = (id, lastSentAt = null, overrides = {}) => ({
  id,
  name: `Client ${id}`,
  contactEmail: `${id}@example.com`,
  dailyStatusDigestTime: '09:00',
  dailyStatusDigestTimezone: 'Asia/Kolkata',
  dailyStatusDigestLastSentAt: lastSentAt,
  dailyStatusDigestLastProcessedOn: null,
  company: { name: 'Test Company' },
  ...overrides,
});

const event = {
  eventType: 'COMPLETED',
  status: 'COMPLETED',
  message: 'Verification completed',
  createdAt: new Date('2026-12-02T03:00:00.000Z'),
  case: {
    caseNumber: 'BGV-001',
    status: 'IN_PROGRESS',
    overallResult: 'CLEAR',
    candidate: { fullName: 'Test Candidate' },
  },
};

test('sends a digest for recent events and skips clients already sent today or without updates', async () => {
  const clients = [
    client('send'),
    client('already-sent', new Date('2026-12-02T01:00:00.000Z')),
    client('no-updates'),
    client('too-early', null, { dailyStatusDigestTime: '10:00' }),
  ];
  const sentEmails = [];
  const updatedClients = [];
  const requestedEventClients = [];
  const database = {
    client: {
      findMany: async () => clients,
      update: async (query) => updatedClients.push(query),
    },
    verificationEvent: {
      findMany: async (query) => {
        requestedEventClients.push(query.where.case.clientId);
        return query.where.case.clientId === 'send' ? [event] : [];
      },
    },
  };

  const result = await sendClientDailyDigests({
    now,
    database,
    deliver: async (email) => sentEmails.push(email),
    buildEmail: ({ updates }) => ({ subject: 'Daily update', html: updates[0].message }),
    log: { info() {}, error() {} },
  });

  assert.deepEqual(result, { sent: 1, skipped: 3 });
  assert.equal(sentEmails.length, 1);
  assert.equal(sentEmails[0].to, 'send@example.com');
  assert.equal(sentEmails[0].html, 'Verification completed');
  assert.deepEqual(updatedClients, [
    {
      where: { id: 'send' },
      data: {
        dailyStatusDigestLastSentAt: now,
        dailyStatusDigestLastProcessedOn: new Date('2026-12-02T00:00:00.000Z'),
      },
    },
    {
      where: { id: 'no-updates' },
      data: { dailyStatusDigestLastProcessedOn: new Date('2026-12-02T00:00:00.000Z') },
    },
  ]);
  assert.deepEqual(requestedEventClients, ['send', 'no-updates']);
});

test('uses each client timezone when checking its scheduled time', async () => {
  const clientNow = new Date('2026-12-02T15:00:00.000Z');
  const scheduledClient = client('new-york', null, {
    dailyStatusDigestTime: '09:00',
    dailyStatusDigestTimezone: 'America/New_York',
  });
  const emails = [];
  const database = {
    client: {
      findMany: async () => [scheduledClient],
      update: async () => undefined,
    },
    verificationEvent: {
      findMany: async () => [event],
    },
  };

  await sendClientDailyDigests({
    now: clientNow,
    database,
    deliver: async (email) => emails.push(email),
    buildEmail: ({ periodLabel }) => ({ subject: periodLabel, html: periodLabel }),
    log: { info() {}, error() {} },
  });

  assert.equal(emails.length, 1);
  assert.match(emails[0].subject, /America\/New_York/);
});

test('continues processing other clients when one delivery fails and reports job failure', async () => {
  const clients = [client('failure'), client('success')];
  const delivered = [];
  const database = {
    client: {
      findMany: async () => clients,
      update: async () => undefined,
    },
    verificationEvent: {
      findMany: async () => [event],
    },
  };

  await assert.rejects(
    sendClientDailyDigests({
      now,
      database,
      deliver: async ({ to }) => {
        if (to === 'failure@example.com') throw new Error('SMTP unavailable');
        delivered.push(to);
      },
      buildEmail: () => ({ subject: 'Daily update', html: 'Updates' }),
      log: { info() {}, error() {} },
    }),
    /1 client daily digest failed/,
  );
  assert.deepEqual(delivered, ['success@example.com']);
});
