'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { startClientDailyDigestScheduler } = require('./client-daily-digest.scheduler');

test('runs immediately and checks again every minute', async () => {
  let scheduledCallback;
  let scheduledInterval;
  let calls = 0;
  let cancelledTimer;
  const timer = { unref() {} };
  const stop = startClientDailyDigestScheduler({
    run: async () => {
      calls += 1;
    },
    schedule: (callback, intervalMs) => {
      scheduledCallback = callback;
      scheduledInterval = intervalMs;
      return timer;
    },
    cancel: (receivedTimer) => {
      cancelledTimer = receivedTimer;
    },
  });

  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(calls, 1);
  assert.equal(scheduledInterval, 60 * 1000);

  scheduledCallback();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(calls, 2);

  stop();
  assert.equal(cancelledTimer, timer);
});

test('does not overlap digest runs and logs failed runs', async () => {
  let scheduledCallback;
  let finishRun;
  let calls = 0;
  const errors = [];
  startClientDailyDigestScheduler({
    run: () => {
      calls += 1;
      return new Promise((resolve, reject) => {
        finishRun = () => reject(new Error('SMTP unavailable'));
      });
    },
    log: { error: (message) => errors.push(message) },
    schedule: (callback) => {
      scheduledCallback = callback;
      return { unref() {} };
    },
    cancel() {},
  });

  await new Promise((resolve) => setImmediate(resolve));
  scheduledCallback();
  assert.equal(calls, 1);
  finishRun();
  await new Promise((resolve) => setImmediate(resolve));

  assert.equal(errors.length, 1);
  assert.match(errors[0], /SMTP unavailable/);
});
