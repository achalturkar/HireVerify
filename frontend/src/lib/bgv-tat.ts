const MILLISECONDS_PER_DAY = 24 * 60 * 60 * 1000;

export function getBGVTatDays(
  startedAt: string | null | undefined,
  completedAt: string | null | undefined,
  now = Date.now(),
): number | null {
  if (!startedAt) return null;

  const start = new Date(startedAt).getTime();
  const end = completedAt ? new Date(completedAt).getTime() : now;
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return null;

  let businessMilliseconds = 0;
  let dayStart = Date.UTC(
    new Date(start).getUTCFullYear(),
    new Date(start).getUTCMonth(),
    new Date(start).getUTCDate(),
  );

  while (dayStart < end) {
    const dayOfWeek = new Date(dayStart).getUTCDay();
    if (dayOfWeek !== 0 && dayOfWeek !== 6) {
      businessMilliseconds += Math.max(0, Math.min(end, dayStart + MILLISECONDS_PER_DAY) - Math.max(start, dayStart));
    }
    dayStart += MILLISECONDS_PER_DAY;
  }

  return businessMilliseconds / MILLISECONDS_PER_DAY;
}

export function formatBGVTat(
  startedAt: string | null | undefined,
  completedAt: string | null | undefined,
  now = Date.now(),
): string {
  const days = getBGVTatDays(startedAt, completedAt, now);
  return days === null ? '—' : `${days.toFixed(1)} business days`;
}

export function getBGVHoldDays(
  events: {
    eventType: string;
    metadata?: Record<string, unknown> | null;
    createdAt: string;
  }[],
  startedAt: string | null | undefined,
  completedAt: string | null | undefined,
  now = Date.now(),
): number {
  const caseStart = startedAt ? new Date(startedAt).getTime() : Number.NaN;
  if (!Number.isFinite(caseStart)) return 0;
  const caseEnd = completedAt ? new Date(completedAt).getTime() : now;
  if (!Number.isFinite(caseEnd) || caseEnd < caseStart) return 0;

  const statusEvents = events
    .filter((event) => event.eventType === 'STATUS_CHANGED')
    .sort((left, right) => new Date(left.createdAt).getTime() - new Date(right.createdAt).getTime());
  let holdStartedAt: number | null = null;
  const holdIntervals: [number, number][] = [];

  for (const event of statusEvents) {
    const metadata = event.metadata || {};
    const at = new Date(event.createdAt).getTime();
    if (!Number.isFinite(at) || at < caseStart || at > caseEnd) continue;
    if (metadata.to === 'ON_HOLD') holdStartedAt = at;
    else if (metadata.from === 'ON_HOLD' && holdStartedAt !== null) {
      holdIntervals.push([holdStartedAt, at]);
      holdStartedAt = null;
    }
  }

  if (holdStartedAt !== null) holdIntervals.push([holdStartedAt, caseEnd]);
  return holdIntervals.reduce(
    (total, [start, end]) =>
      total + (getBGVTatDays(new Date(start).toISOString(), new Date(end).toISOString(), now) ?? 0),
    0,
  );
}

export function getEffectiveBGVTatDays(
  startedAt: string | null | undefined,
  completedAt: string | null | undefined,
  events: {
    eventType: string;
    metadata?: Record<string, unknown> | null;
    createdAt: string;
  }[],
  now = Date.now(),
): number | null {
  const total = getBGVTatDays(startedAt, completedAt, now);
  if (total === null) return null;
  return Math.max(0, total - getBGVHoldDays(events, startedAt, completedAt, now));
}
