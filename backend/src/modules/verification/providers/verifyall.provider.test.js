'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const config = require('../../../config');
const { normalizeResponse, verifyUan } = require('./verifyall.provider');

test('VerifyAll UAN response uses a stable, complete result schema', () => {
  const result = normalizeResponse({
    success: true,
    status_code: 200,
    checkResultId: 'result-123',
    outcome: 'success',
    uan: '100512345678',
    name: 'RAJESH KUMAR',
    name_match: { result: 'exact', score: 100 },
    employers: [
      {
        name: 'ACME TECH',
        establishment_id: 'EST-1',
        member_id: 'MEM-1',
        from: '2019-06',
        to: null,
        months: 5,
        status: 'employment_period_found',
        exit_reason: null,
        address: { city: 'MUMBAI' },
      },
    ],
    summary: { employer_count: 1, total_experience_months: 5 },
  });

  assert.equal(result.result, 'VERIFIED');
  assert.equal(result.providerRequestId, 'result-123');
  assert.deepEqual(result.resultData, {
    uan: '100512345678',
    name: 'RAJESH KUMAR',
    name_match: { result: 'exact', score: 100 },
    relation_name: null,
    contact_number_masked: null,
    employers: [
      {
        name: 'ACME TECH',
        establishment_id: 'EST-1',
        member_id: 'MEM-1',
        from: '2019-06',
        to: null,
        months: 5,
        status: 'employment_period_found',
        exit_reason: null,
        address: {
          line: null,
          city: 'MUMBAI',
          district: null,
          state: null,
          pincode: null,
        },
      },
    ],
    summary: {
      employer_count: 1,
      total_experience_months: 5,
      last_employer: null,
    },
    remark: null,
  });
});

test('normalizes numeric provider identifiers to strings', () => {
  const result = normalizeResponse({
    success: true,
    checkResultId: 886,
    data: { uan: '100512345678' },
  });

  assert.equal(result.providerRequestId, '886');
  assert.equal(result.providerReferenceId, '886');
});

test('VerifyAll request sends consent and an idempotency key with the configured API key', async (t) => {
  const previousFetch = global.fetch;
  const previousApiKey = config.verifyAll.apiKey;
  let request;
  t.after(() => {
    global.fetch = previousFetch;
    config.verifyAll.apiKey = previousApiKey;
  });
  config.verifyAll.apiKey = 'test-api-key';
  global.fetch = async (url, options) => {
    request = { url, options };
    return {
      ok: true,
      json: async () => ({ success: true, uan: '100512345678', name_match: { result: 'exact' } }),
    };
  };

  await verifyUan({
    uan: '100512345678',
    name: 'Rajesh Kumar',
    consent: { obtained: true, purpose: 'Customer onboarding (KYC)' },
  });

  assert.equal(
    request.url,
    'https://api.verifyall.ai/universal/epf-uan-validation',
  );
  assert.equal(request.options.headers['X-API-Key'], 'test-api-key');
  assert.match(request.options.headers['Idempotency-Key'], /^[0-9a-f-]{36}$/i);
  assert.deepEqual(JSON.parse(request.options.body), {
    uan: '100512345678',
    name: 'Rajesh Kumar',
    consent: { obtained: true, purpose: 'Customer onboarding (KYC)' },
  });
});

test('VerifyAll UAN request rejects missing consent before contacting the provider', async (t) => {
  const previousApiKey = config.verifyAll.apiKey;
  const previousFetch = global.fetch;
  t.after(() => {
    config.verifyAll.apiKey = previousApiKey;
    global.fetch = previousFetch;
  });
  config.verifyAll.apiKey = 'test-api-key';
  global.fetch = async () => {
    throw new Error('Fetch must not be called for invalid consent');
  };

  await assert.rejects(
    verifyUan({ uan: '100512345678', name: 'Rajesh Kumar', consent: { obtained: false } }),
    /Affirmative consent and its purpose are required/,
  );
});

test('VerifyAll upstream server errors are reported as gateway failures', async (t) => {
  const previousFetch = global.fetch;
  const previousApiKey = config.verifyAll.apiKey;
  t.after(() => {
    global.fetch = previousFetch;
    config.verifyAll.apiKey = previousApiKey;
  });
  config.verifyAll.apiKey = 'test-api-key';
  global.fetch = async () => ({
    ok: false,
    status: 503,
    json: async () => ({
      message:
        'The EPFO records are temporarily unavailable. Please try again in a few minutes. You have not been charged for this check.',
    }),
  });

  await assert.rejects(
    verifyUan({
      uan: '100512345678',
      name: 'Rajesh Kumar',
      consent: { obtained: true, purpose: 'Customer onboarding (KYC)' },
    }),
    (error) => {
      assert.equal(error.statusCode, 502);
      assert.match(error.message, /HTTP 503/);
      assert.match(error.message, /EPFO records are temporarily unavailable/);
      return true;
    },
  );
});
