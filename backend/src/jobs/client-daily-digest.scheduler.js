'use strict';

const logger = require('../common/logger');
const { sendClientDailyDigests } = require('./client-daily-digest');

const DEFAULT_INTERVAL_MS = 60 * 1000;

const startClientDailyDigestScheduler = ({
  intervalMs = DEFAULT_INTERVAL_MS,
  run = sendClientDailyDigests,
  log = logger,
  schedule = setInterval,
  cancel = clearInterval,
} = {}) => {
  let running = false;

  const runOnce = async () => {
    if (running) return;
    running = true;
    try {
      await run();
    } catch (error) {
      log.error(`Scheduled client daily digest run failed: ${error.stack || error.message}`);
    } finally {
      running = false;
    }
  };

  const timer = schedule(() => {
    void runOnce();
  }, intervalMs);
  if (typeof timer.unref === 'function') timer.unref();
  void runOnce();

  return () => cancel(timer);
};

module.exports = { startClientDailyDigestScheduler };
