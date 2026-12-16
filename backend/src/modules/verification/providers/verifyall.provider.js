'use strict';

const { randomUUID } = require('crypto');
const config = require('../../../config');
const { AppError, BadRequestError, UnprocessableEntityError } = require('../../../utils/errors');

const nullableString = (value) => (typeof value === 'string' ? value : null);
const nullableIdentifier = (value) =>
  typeof value === 'string'
    ? value || null
    : typeof value === 'number' && Number.isFinite(value)
      ? String(value)
      : null;
const nullableInteger = (value) =>
  Number.isInteger(Number(value)) && value !== null && value !== '' ? Number(value) : null;
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const normalizeAddress = (address) => {
  if (!isObject(address)) return null;
  return {
    line: nullableString(address.line),
    city: nullableString(address.city),
    district: nullableString(address.district),
    state: nullableString(address.state),
    pincode: nullableString(address.pincode),
  };
};
const normalizeEmployer = (employer) => ({
  name: nullableString(employer?.name),
  establishment_id: nullableString(employer?.establishment_id),
  member_id: nullableString(employer?.member_id),
  from: nullableString(employer?.from),
  to: nullableString(employer?.to),
  months: nullableInteger(employer?.months),
  status: nullableString(employer?.status),
  exit_reason: nullableString(employer?.exit_reason),
  address: normalizeAddress(employer?.address),
});
const normalizeLastEmployer = (employer) =>
  isObject(employer)
    ? {
        name: nullableString(employer.name),
        from: nullableString(employer.from),
        to: nullableString(employer.to),
        months: nullableInteger(employer.months),
      }
    : null;

const normalizeResponse = (payload) => {
  const data = isObject(payload?.data)
    ? payload.data
    : isObject(payload?.result)
      ? payload.result
      : payload;
  const employers = Array.isArray(data?.employers) ? data.employers.map(normalizeEmployer) : [];
  const nameMatch = isObject(data?.name_match) ? data.name_match : {};
  const summary = isObject(data?.summary) ? data.summary : {};
  const nameMatchResult = String(nameMatch.result || '').toLowerCase();
  const normalized = {
    uan: nullableString(data?.uan),
    name: nullableString(data?.name),
    name_match: {
      result: ['exact', 'partial', 'mismatch', 'not_checked'].includes(nameMatchResult)
        ? nameMatchResult
        : 'not_checked',
      score: nullableInteger(nameMatch.score),
    },
    relation_name: nullableString(data?.relation_name),
    contact_number_masked: nullableString(data?.contact_number_masked),
    employers,
    summary: {
      employer_count: nullableInteger(summary.employer_count) ?? employers.length,
      total_experience_months: nullableInteger(summary.total_experience_months),
      last_employer: normalizeLastEmployer(summary.last_employer),
    },
    remark: nullableString(data?.remark),
  };
  const statusCode = Number(payload?.status_code);
  const outcome = String(payload?.outcome || '').toLowerCase();
  const unsuccessfulOutcome = /not[_ -]?found|no[_ -]?record|fail|error/.test(outcome);
  const result =
    payload?.success === false ||
    (Number.isFinite(statusCode) && statusCode >= 400) ||
    unsuccessfulOutcome ||
    normalized.name_match.result === 'mismatch'
      ? 'NOT_VERIFIED'
      : normalized.uan
        ? 'VERIFIED'
        : 'REQUIRES_REVIEW';
  const providerId = nullableIdentifier(payload?.checkResultId);

  return {
    result,
    resultData: normalized,
    providerRequestId: providerId,
    providerReferenceId: providerId,
    rawResponse: payload,
  };
};

const verifyUan = async ({ uan, name, consent }) => {
  const normalizedUan = String(uan || '').trim();
  const normalizedName = String(name || '').trim();
  const purpose = String(consent?.purpose || '').trim();
  if (!/^\d{12}$/.test(normalizedUan))
    throw new BadRequestError('A valid 12 digit UAN number is required');
  if (!normalizedName) throw new BadRequestError('Name is required for VerifyAll UAN verification');
  if (consent?.obtained !== true || !purpose)
    throw new BadRequestError('Affirmative consent and its purpose are required for VerifyAll UAN verification');
  if (!config.verifyAll.baseUrl || !config.verifyAll.apiKey)
    throw new BadRequestError('VerifyAll UAN verification is not configured');

  const url = `${config.verifyAll.baseUrl.replace(/\/$/, '')}/${config.verifyAll.uanEndpoint.replace(/^\//, '')}`;
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'X-API-Key': config.verifyAll.apiKey,
      'Content-Type': 'application/json',
      'Idempotency-Key': randomUUID(),
    },
    body: JSON.stringify({
      uan: normalizedUan,
      name: normalizedName,
      consent: { obtained: true, purpose },
    }),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const message =
      (typeof payload?.message === 'string' && payload.message) ||
      (typeof payload?.detail === 'string' && payload.detail) ||
      'VerifyAll UAN verification request failed';
    const errorMessage = `VerifyAll UAN verification failed (HTTP ${response.status}): ${message}`;
    if (response.status >= 500)
      throw new AppError(errorMessage, 502);
    throw new UnprocessableEntityError(errorMessage);
  }
  if (!isObject(payload))
    throw new UnprocessableEntityError('VerifyAll UAN verification returned an invalid response.');
  return normalizeResponse(payload);
};

module.exports = { verifyUan, normalizeResponse };
