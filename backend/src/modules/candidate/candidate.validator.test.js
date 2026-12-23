'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { formUpdateValidator } = require('./candidate.validator');

test('accepts configured candidate form fields in company form updates', () => {
  const { error } = formUpdateValidator.body.validate({
    candidateNotes: 'Updated by company admin',
    addressDetails: { current_city: 'Pune', current_location: { latitude: 18.5, longitude: 73.8 } },
    policeVerificationHistory: [{ police_station: 'Central', address_line: '1 Main Street' }],
    educationHistory: [{ id: 'education-1', qualification: 'Graduate', course_name: 'Commerce' }],
    employmentHistory: [
      {
        id: 'employment-current',
        isCurrent: true,
        employer_name: 'Example Company',
        custom_department: 'Operations',
      },
    ],
    referenceChecks: [{ id: 'reference-1', reference_name: 'Mahesh', custom_relationship: 'Manager' }],
  });

  assert.ifError(error);
});

test('continues rejecting unsupported top-level candidate form fields', () => {
  const { error } = formUpdateValidator.body.validate({
    candidateNotes: 'Updated by company admin',
    unexpectedField: 'not configured',
  });

  assert.ok(error);
});
