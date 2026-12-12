'use strict';

const { prisma } = require('../common/prisma');
const logger = require('../common/logger');

const DAY_MS = 24 * 60 * 60 * 1000;
const DIGEST_EVENT_TYPES = [
  'CREATED',
  'QUEUED',
  'STARTED',
  'RETRY',
  'COMPLETED',
  'FAILED',
  'MANUAL_REVIEW',
  'STATUS_CHANGED',
];

const localDateTimeParts = (date, timeZone) => {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  return Object.fromEntries(parts.map(({ type, value }) => [type, value]));
};

const dateKeyInTimeZone = (date, timeZone) => {
  const parts = localDateTimeParts(date, timeZone);
  return `${parts.year}-${parts.month}-${parts.day}`;
};

const dateOnlyKey = (date) => new Date(date).toISOString().slice(0, 10);

const candidateName = (candidate) =>
  candidate?.fullName ||
  [candidate?.firstName, candidate?.middleName, candidate?.lastName].filter(Boolean).join(' ') ||
  'Candidate';

const formatDateTime = (date, timeZone) =>
  new Intl.DateTimeFormat('en-IN', {
    timeZone,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date);

const businessDaysBetween = (startDate, endDate, timeZone) => {
  if (!startDate || !endDate) return null;
  const toLocalDay = (date) => {
    const parts = localDateTimeParts(new Date(date), timeZone);
    return Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day));
  };
  const startDay = toLocalDay(startDate);
  const endDay = toLocalDay(endDate);
  if (!Number.isFinite(startDay) || !Number.isFinite(endDay)) return null;
  if (endDay <= startDay) return 0;

  let businessDays = 0;
  for (let day = startDay + DAY_MS; day <= endDay; day += DAY_MS) {
    const dayOfWeek = new Date(day).getUTCDay();
    if (dayOfWeek !== 0 && dayOfWeek !== 6) businessDays += 1;
  }
  return businessDays;
};

const sendClientDailyDigests = async ({
  now = new Date(),
  database = prisma,
  deliver,
  buildEmail,
  log = logger,
} = {}) => {
  const mailer = deliver && buildEmail ? null : require('../utils/mailer');
  const send = deliver || mailer.sendMail;
  const createEmail = buildEmail || mailer.buildClientDailyDigestEmail;
  const since = new Date(now.getTime() - DAY_MS);
  const clients = await database.client.findMany({
    where: {
      dailyStatusDigestEnabled: true,
      status: 'ACTIVE',
      isDeleted: false,
      parentClientId: null,
      contactEmail: { not: null },
    },
    select: {
      id: true,
      name: true,
      contactEmail: true,
      dailyStatusDigestTime: true,
      dailyStatusDigestTimezone: true,
      dailyStatusDigestLastSentAt: true,
      dailyStatusDigestLastProcessedOn: true,
      company: { select: { name: true } },
    },
  });

  let sent = 0;
  let skipped = 0;
  const failures = [];

  for (const client of clients) {
    if (!client.contactEmail?.trim()) {
      skipped += 1;
      log.info(`Daily BGV digest skipped for client ${client.id}: no contact email.`);
      continue;
    }

    try {
      const timeZone = client.dailyStatusDigestTimezone;
      const localNow = localDateTimeParts(now, timeZone);
      const localDate = `${localNow.year}-${localNow.month}-${localNow.day}`;
      const localTime = `${localNow.hour}:${localNow.minute}`;
      const wasProcessedToday =
        client.dailyStatusDigestLastProcessedOn &&
        dateOnlyKey(client.dailyStatusDigestLastProcessedOn) === localDate;
      const wasSentToday =
        client.dailyStatusDigestLastSentAt &&
        dateKeyInTimeZone(client.dailyStatusDigestLastSentAt, timeZone) === localDate;

      if (localTime < client.dailyStatusDigestTime || wasProcessedToday || wasSentToday) {
        skipped += 1;
        continue;
      }

      const events = await database.verificationEvent.findMany({
        where: {
          createdAt: { gte: since, lte: now },
          eventType: { in: DIGEST_EVENT_TYPES },
          case: { clientId: client.id },
        },
        orderBy: { createdAt: 'asc' },
        select: {
          case: {
            select: {
              caseNumber: true,
              status: true,
              overallResult: true,
              candidate: {
                select: {
                  fullName: true,
                  firstName: true,
                  middleName: true,
                  lastName: true,
                },
              },
            },
          },
          verification: {
            select: {
              type: true,
              checkType: { select: { label: true } },
            },
          },
        },
      });

      const insufficiencyRequests = await database.verificationEvent.findMany({
        where: {
          metadata: {
            path: ['kind'],
            equals: 'INSUFFICIENCY_REQUEST',
          },
          AND: [{ metadata: { path: ['state'], equals: 'OPEN' } }],
          case: {
            is: {
              clientId: client.id,
              candidate: { is: { isDeleted: false } },
            },
          },
        },
        orderBy: { createdAt: 'asc' },
        select: {
          case: {
            select: {
              caseNumber: true,
              candidate: {
                select: {
                  fullName: true,
                  firstName: true,
                  middleName: true,
                  lastName: true,
                },
              },
            },
          },
          verification: {
            select: {
              type: true,
              remarks: true,
              startedAt: true,
              completedAt: true,
              createdAt: true,
              checkType: { select: { label: true } },
            },
          },
        },
      });

      if (!events.length && !insufficiencyRequests.length) {
        await database.client.update({
          where: { id: client.id },
          data: {
            dailyStatusDigestLastProcessedOn: new Date(`${localDate}T00:00:00.000Z`),
          },
        });
        skipped += 1;
        continue;
      }

      const updates = events.map((event) => ({
        candidateName: candidateName(event.case?.candidate),
        caseNumber: event.case?.caseNumber || '—',
        checkName:
          event.verification?.checkType?.label ||
          event.verification?.type ||
          'Background check',
        status: [
          event.case?.status,
          event.case?.overallResult && event.case.overallResult !== 'PENDING'
            ? event.case.overallResult
            : null,
        ]
          .filter(Boolean)
          .map((value) => value.replaceAll('_', ' '))
          .join(' · '),
      }));
      const insufficiencies = insufficiencyRequests.map((request) => ({
        candidateName: candidateName(request.case?.candidate),
        checkName:
          request.verification?.checkType?.label ||
          request.verification?.type ||
          'Background check',
        netTatBusinessDays: businessDaysBetween(
          request.verification?.startedAt || request.verification?.createdAt,
          request.verification?.completedAt || now,
          timeZone,
        ),
        effortSummary: request.verification?.remarks?.trim() || 'No effort summary recorded',
      }));
      const companyName = client.company?.name || 'HireVerify';
      const periodLabel = `${formatDateTime(since, timeZone)}–${formatDateTime(now, timeZone)} ${timeZone}`;
      const email = createEmail({
        clientName: client.name,
        companyName,
        updates,
        insufficiencies,
        periodLabel,
      });

      await send({ to: client.contactEmail.trim(), ...email });
      await database.client.update({
        where: { id: client.id },
        data: {
          dailyStatusDigestLastSentAt: now,
          dailyStatusDigestLastProcessedOn: new Date(`${localDate}T00:00:00.000Z`),
        },
      });
      sent += 1;
      log.info(
        `Daily BGV digest sent for client ${client.id} (${events.length} updates, ${insufficiencies.length} open insufficiencies).`,
      );
    } catch (error) {
      failures.push({ clientId: client.id, message: error.message });
      log.error(`Daily BGV digest failed for client ${client.id}: ${error.message}`);
    }
  }

  log.info(`Daily BGV digest job finished: ${sent} sent, ${skipped} skipped.`);
  if (failures.length) {
    throw new Error(
      `${failures.length} client daily digest${failures.length === 1 ? '' : 's'} failed.`,
    );
  }
  return { sent, skipped };
};

if (require.main === module) {
  sendClientDailyDigests()
    .catch((error) => {
      logger.error(`Daily BGV digest job failed: ${error.stack || error.message}`);
      process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
}

module.exports = { sendClientDailyDigests };
