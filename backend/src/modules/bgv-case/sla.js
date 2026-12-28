'use strict';

const DAY_MS = 24 * 60 * 60 * 1000;
const isBusinessDay = (date) => {
  const day = date.getUTCDay();
  return day !== 0 && day !== 6;
};

const addBusinessDays = (date, businessDays) => {
  const result = new Date(date);
  let remaining = businessDays;
  while (remaining > 0) {
    result.setUTCDate(result.getUTCDate() + 1);
    if (isBusinessDay(result)) remaining -= 1;
  }
  return result;
};

const businessMillisecondsBetween = (start, end) => {
  let cursor = new Date(start);
  const finish = new Date(end);
  let elapsed = 0;
  while (cursor < finish) {
    const nextDay = new Date(cursor);
    nextDay.setUTCHours(24, 0, 0, 0);
    const segmentEnd = nextDay < finish ? nextDay : finish;
    if (isBusinessDay(cursor)) elapsed += segmentEnd.getTime() - cursor.getTime();
    cursor = segmentEnd;
  }
  return elapsed;
};

const addBusinessMilliseconds = (date, milliseconds) => {
  let result = new Date(date);
  let remaining = milliseconds;
  while (remaining > 0) {
    if (!isBusinessDay(result)) {
      result.setUTCDate(result.getUTCDate() + 1);
      result.setUTCHours(0, 0, 0, 0);
      continue;
    }
    const endOfDay = new Date(result);
    endOfDay.setUTCHours(24, 0, 0, 0);
    const available = endOfDay.getTime() - result.getTime();
    if (remaining <= available) {
      result = new Date(result.getTime() + remaining);
      remaining = 0;
    } else {
      remaining -= available;
      result = endOfDay;
    }
  }
  return result;
};

const SLA_PAUSED_STATUSES = new Set(['CONSENT_PENDING', 'ON_HOLD']);

module.exports = {
  DAY_MS,
  SLA_PAUSED_STATUSES,
  addBusinessDays,
  addBusinessMilliseconds,
  businessMillisecondsBetween,
};
