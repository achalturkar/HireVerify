'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { validateFormDefinition } = require('./verification-form-definition');

const validDefinition = () => ({
  description: 'Education verification',
  sections: [
    {
      id: 'education',
      label: 'Education',
      repeatable: true,
      minItems: 1,
      maxItems: 5,
      fields: [
        {
          key: 'institution',
          label: 'Institution',
          type: 'text',
          required: true,
        },
        {
          key: 'graduated',
          label: 'Graduated',
          type: 'checkbox',
          required: false,
        },
      ],
      documents: [
        {
          code: 'DEGREE_CERTIFICATE',
          label: 'Degree certificate',
          required: true,
          acceptedTypes: ['PDF', 'JPG'],
          visibleWhen: { field: 'graduated', equals: true },
        },
      ],
    },
  ],
});

test('accepts repeatable sections, conditional fields and document requirements', () => {
  const definition = validDefinition();

  assert.equal(validateFormDefinition(definition), definition);
});

test('rejects duplicate field keys and unsupported upload types', () => {
  const duplicateField = validDefinition();
  duplicateField.sections[0].fields[1].key = 'institution';
  assert.throws(() => validateFormDefinition(duplicateField), /field keys must be unique/i);

  const unsupportedUpload = validDefinition();
  unsupportedUpload.sections[0].documents[0].acceptedTypes = ['EXE'];
  assert.throws(() => validateFormDefinition(unsupportedUpload), /document requirement has invalid details/i);
});
