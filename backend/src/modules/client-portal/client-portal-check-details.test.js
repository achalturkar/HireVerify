'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { buildClientPortalCheckDetails } = require('./client-portal-check-details');

test('returns only client-facing allowlisted check details and masks identity numbers', () => {
  const details = buildClientPortalCheckDetails('PAN', {
    panNumber: 'ABCDE1234F',
    fullName: 'Rekha Rawat',
    remarks: 'Name matched.',
    rawPanDetails: { pan_number: 'ABCDE1234F', phone_number: 'private' },
    rawResponse: { secret: 'private' },
    providerRequestId: 'private',
  });

  assert.deepEqual(details.fields, [
    { label: 'PAN number', value: '****234F' },
    { label: 'Name on PAN record', value: 'Rekha Rawat' },
  ]);
  assert.deepEqual(details.records, []);
});

test('maps employment record aliases without returning unapproved provider fields', () => {
  const details = buildClientPortalCheckDetails('EMPLOYMENT', {
    entries: [
      {
        companyName: 'Example Ltd',
        periodFrom: '2021-01',
        periodTo: '2024-01',
        reportingManagerPhone: '+910000000000',
        internalToken: 'must not be returned',
      },
    ],
  });

  assert.deepEqual(details.records, [
    {
      fields: [
        { label: 'Company name', value: 'Example Ltd' },
        { label: 'Date of joining', value: '2021-01' },
        { label: 'Last working date', value: '2024-01' },
        { label: 'Reporting manager phone', value: '+910000000000' },
      ],
    },
  ]);
});
