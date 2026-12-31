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
    hrName: 'Anita Rao',
    hrContactEmail: 'anita@example.com',
    hrDesignation: 'HR Manager',
    entries: [
      {
        companyName: 'Example Ltd',
        periodFrom: '2021-01',
        periodTo: '2024-01',
        employerHrName: 'Anita Rao',
        employerHrEmail: 'anita@example.com',
        employerHrPhone: '+911234567890',
        employerHrDesignation: 'HR Manager',
        reportingManagerFullName: 'Vikram Shah',
        reportingManagerPhone: '+910000000000',
        internalToken: 'must not be returned',
      },
    ],
  });

  assert.deepEqual(details.fields, []);
  assert.deepEqual(details.records, [
    {
      fields: [
        { label: 'Name of company', value: 'Example Ltd' },
        { label: 'Employer HR contact name', value: 'Anita Rao' },
        { label: 'Employer HR contact email', value: 'anita@example.com' },
        { label: 'Employer HR contact phone', value: '+911234567890' },
        { label: 'Employer HR designation', value: 'HR Manager' },
        { label: 'Period of employment - start date', value: '2021-01' },
        { label: 'Period of employment - end date', value: '2024-01' },
        { label: 'Reporting Manager Full Name', value: 'Vikram Shah' },
        { label: "Reporting manager's contact number", value: '+910000000000' },
      ],
    },
  ]);
});

test('keeps each employment record and its HR contact values separate', () => {
  const details = buildClientPortalCheckDetails('EMPLOYMENT', {
    entries: [
      { companyName: 'First Employer', employeeId: 'E-1', employerHrName: 'HR One' },
      { companyName: 'Second Employer', employeeId: 'E-2', employerHrName: 'HR Two' },
    ],
  });

  assert.equal(details.records.length, 2);
  assert.deepEqual(
    details.records.map((record) =>
      record.fields.filter((field) =>
        ['Name of company', 'Employee ID', 'Employer HR contact name'].includes(field.label),
      ),
    ),
    [
      [
        { label: 'Name of company', value: 'First Employer' },
        { label: 'Employee ID', value: 'E-1' },
        { label: 'Employer HR contact name', value: 'HR One' },
      ],
      [
        { label: 'Name of company', value: 'Second Employer' },
        { label: 'Employee ID', value: 'E-2' },
        { label: 'Employer HR contact name', value: 'HR Two' },
      ],
    ],
  );
});
