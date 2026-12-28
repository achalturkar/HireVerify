'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { ForbiddenError } = require('../../utils/errors');
const { validateDelegatedPermissions } = require('./client-access.service');

test('allows a client portal user to delegate a subset of their permissions', () => {
  const actorPermissions = new Set([
    'clientportal.cases.view',
    'clientportal.reports.view',
    'clientportal.reports.download',
  ]);

  assert.deepEqual(
    validateDelegatedPermissions(
      ['clientportal.reports.view', 'clientportal.reports.download'],
      actorPermissions,
    ),
    ['clientportal.reports.view', 'clientportal.reports.download'],
  );
});

test('allows delegating the exact permission set the client portal user has', () => {
  const actorPermissions = new Set(['clientportal.cases.view', 'clientportal.invoices.view']);

  assert.deepEqual(
    validateDelegatedPermissions([...actorPermissions], actorPermissions),
    [...actorPermissions],
  );
});

test('rejects permissions the client portal user does not have', () => {
  const actorPermissions = new Set(['clientportal.cases.view']);

  assert.throws(
    () =>
      validateDelegatedPermissions(
        ['clientportal.cases.view', 'clientportal.users.manage'],
        actorPermissions,
      ),
    ForbiddenError,
  );
});
