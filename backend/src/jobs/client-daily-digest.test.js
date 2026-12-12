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
  verification: {
    type: 'POLICE_CLEARANCE',
    checkType: { label: 'Police Clearance Certificate' },
  },
};

const insufficiencyRequest = {
  case: {
    caseNumber: 'BGV-002',
    candidate: { fullName: 'Candidate with an open issue' },
  },
  verification: {
    type: 'POLICE_CLEARANCE',
    checkType: { label: 'Police Clearance Certificate' },
    startedAt: new Date('2026-11-30T06:00:00.000Z'),
    completedAt: null,
    createdAt: new Date('2026-11-30T06:00:00.000Z'),
    remarks: 'Preparing to begin outreach.',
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
        if (query.where.eventType) {
          requestedEventClients.push(query.where.case.clientId);
          return query.where.case.clientId === 'send' ? [event] : [];
        }
        return [];
      },
    },
  };

  const result = await sendClientDailyDigests({
    now,
    database,
    deliver: async (email) => sentEmails.push(email),
    buildEmail: ({ updates }) => ({ subject: 'Daily update', html: updates[0].checkName }),
    log: { info() {}, error() {} },
  });

  assert.deepEqual(result, { sent: 1, skipped: 3 });
  assert.equal(sentEmails.length, 1);
  assert.equal(sentEmails[0].to, 'send@example.com');
  assert.equal(sentEmails[0].html, 'Police Clearance Certificate');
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

test('sends open insufficiencies with candidate and check names even without recent case events', async () => {
  const sentEmails = [];
  const updatedClients = [];
  const requestedInsufficiencyQuery = [];
  const database = {
    client: {
      findMany: async () => [client('open-issues')],
      update: async (query) => updatedClients.push(query),
    },
    verificationEvent: {
      findMany: async (query) => {
        if (query.where.eventType) return [];
        requestedInsufficiencyQuery.push(query);
        return [insufficiencyRequest];
      },
    },
  };

  await sendClientDailyDigests({
    now,
    database,
    deliver: async (email) => sentEmails.push(email),
    buildEmail: ({ updates, insufficiencies }) => ({
      subject: 'Daily update',
      html: JSON.stringify({ updates, insufficiencies }),
    }),
    log: { info() {}, error() {} },
  });

  assert.equal(sentEmails.length, 1);
  assert.deepEqual(JSON.parse(sentEmails[0].html), {
    updates: [],
    insufficiencies: [
      {
        candidateName: 'Candidate with an open issue',
        checkName: 'Police Clearance Certificate',
        netTatBusinessDays: 2,
        effortSummary: 'Preparing to begin outreach.',
      },
    ],
  });
  assert.equal(
    requestedInsufficiencyQuery[0].where.case.is.clientId,
    'open-issues',
  );
  assert.deepEqual(updatedClients[0].data, {
    dailyStatusDigestLastSentAt: now,
    dailyStatusDigestLastProcessedOn: new Date('2026-12-02T00:00:00.000Z'),
  });
});

test('calculates insufficiency TAT through completion and excludes weekends', async () => {
  const completedRequest = {
    ...insufficiencyRequest,
    verification: {
      ...insufficiencyRequest.verification,
      startedAt: new Date('2026-11-27T06:00:00.000Z'),
      completedAt: new Date('2026-11-30T06:00:00.000Z'),
    },
  };
  let emailPayload;
  const database = {
    client: {
      findMany: async () => [client('completed-check')],
      update: async () => undefined,
    },
    verificationEvent: {
      findMany: async (query) => (query.where.eventType ? [] : [completedRequest]),
    },
  };

  await sendClientDailyDigests({
    now,
    database,
    deliver: async () => undefined,
    buildEmail: (payload) => {
      emailPayload = payload;
      return { subject: 'Daily update', html: 'Updates' };
    },
    log: { info() {}, error() {} },
  });

  assert.equal(emailPayload.insufficiencies[0].netTatBusinessDays, 1);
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
