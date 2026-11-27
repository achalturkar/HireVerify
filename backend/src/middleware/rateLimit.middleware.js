'use strict';

const rateLimit = require('express-rate-limit');
const config = require('../config');

const fifteenMinutesMs = 15 * 60 * 1000;
const commonOptions = {
  standardHeaders: true,
  legacyHeaders: false,
};

const generalLimiter = rateLimit({
  ...commonOptions,
  windowMs: config.rateLimit.windowMs,
  max: config.rateLimit.max,
  message: {
    success: false,
    message: 'Too many requests. Please try again later.',
  },
});

const authLimiter = rateLimit({
  ...commonOptions,
  windowMs: fifteenMinutesMs,
  max: 10,
  skipSuccessfulRequests: true,
  message: {
    success: false,
    message: 'Too many authentication requests. Please wait 15 minutes and try again.',
  },
});

module.exports = { generalLimiter, authLimiter };
