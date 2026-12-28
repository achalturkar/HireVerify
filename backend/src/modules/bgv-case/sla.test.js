'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  addBusinessDays,
  addBusinessMilliseconds,
  businessMillisecondsBetween,
} = require('./sla');

test('adds configured SLA days without counting weekends', () => {
  assert.equal(
    addBusinessDays(new Date('2026-12-25T10:00:00Z'), 1).toISOString(),
    '2026-12-28T10:00:00.000Z',
  );
});

test('paused elapsed time excludes weekends and extends the due date', () => {
  const start = new Date('2026-12-25T10:00:00Z');
  const end = new Date('2026-12-28T10:00:00Z');
  const due = new Date('2026-12-29T10:00:00Z');
  const paused = businessMillisecondsBetween(start, end);
  assert.equal(paused, 24 * 60 * 60 * 1000);
  assert.equal(addBusinessMilliseconds(due, paused).toISOString(), '2026-12-30T10:00:00.000Z');
});

test('counts weekday pauses and carries them into the SLA due date', () => {
  const start = new Date('2026-12-25T10:00:00Z');
  const end = new Date('2026-12-28T12:00:00Z');
  const due = new Date('2026-12-29T10:00:00Z');
  const paused = businessMillisecondsBetween(start, end);
  assert.equal(paused, 26 * 60 * 60 * 1000);
  assert.equal(addBusinessMilliseconds(due, paused).toISOString(), '2026-12-30T12:00:00.000Z');
});
