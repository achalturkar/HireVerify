'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const {
  DEFAULT_CANDIDATE_FORM_CONFIG,
  normalizeConfig,
  validateConfig,
} = require('./candidate-intake-config');

test('normalizes default reference placeholders and relationship choices', () => {
  const config = normalizeConfig({});

  assert.equal(config.sections.bgv.enabled, false);
  assert.deepEqual(config.referenceFields.relationship.options, [
    'Reporting Manager',
    'Team Leader',
    'Colleague',
  ]);
  assert.equal(
    config.referenceFields.candidateDepartment.placeholder,
    'IT, HR, Finance, Sales, etc.',
  );
  assert.equal(
    config.referenceFields.linkedInProfile.placeholder,
    'https://www.linkedin.com/in/...',
  );
});

test('preserves editable reference placeholders and relationship choices', () => {
  const candidateFormConfig = JSON.parse(JSON.stringify(DEFAULT_CANDIDATE_FORM_CONFIG));
  candidateFormConfig.referenceFields.relationship.options = ['Former manager', 'Peer'];
  candidateFormConfig.referenceFields.linkedInProfile.placeholder = 'Paste profile URL';

  const config = validateConfig(candidateFormConfig);

  assert.deepEqual(config.referenceFields.relationship.options, ['Former manager', 'Peer']);
  assert.equal(config.referenceFields.linkedInProfile.placeholder, 'Paste profile URL');
});

test('rejects empty or duplicate relationship choices', () => {
  const candidateFormConfig = JSON.parse(JSON.stringify(DEFAULT_CANDIDATE_FORM_CONFIG));
  candidateFormConfig.referenceFields.relationship.options = [];
  assert.throws(() => validateConfig(candidateFormConfig), /reference check field settings/i);

  candidateFormConfig.referenceFields.relationship.options = ['Manager', ' manager '];
  assert.throws(() => validateConfig(candidateFormConfig), /reference check field settings/i);
});

test('preserves editable education fields and document type labels', () => {
  const candidateFormConfig = JSON.parse(JSON.stringify(DEFAULT_CANDIDATE_FORM_CONFIG));
  candidateFormConfig.educationFields.qualification = {
    enabled: true,
    required: true,
    label: 'Education',
    placeholder: 'Choose your level',
    options: ['Secondary', 'Higher secondary'],
  };
  candidateFormConfig.educationDocuments.find(
    (document) => document.type === 'DEGREE_CERTIFICATE',
  ).label = 'Degree or diploma certificate';

  const config = validateConfig(candidateFormConfig);

  assert.deepEqual(config.educationFields.qualification, {
    enabled: true,
    required: true,
    label: 'Education',
    placeholder: 'Choose your level',
    options: ['Secondary', 'Higher secondary'],
  });
  assert.equal(
    config.educationDocuments.find((document) => document.type === 'DEGREE_CERTIFICATE').label,
    'Degree or diploma certificate',
  );
});

test('provides default education dropdown choices and rejects invalid custom choices', () => {
  const config = normalizeConfig({});

  assert.ok(config.educationFields.qualification.options.includes('10th'));
  assert.ok(config.educationFields.qualification.options.includes('12th'));
  assert.ok(config.educationFields.courseName.options.includes('BCA'));
  assert.ok(config.educationFields.courseName.options.includes('B.Sc'));

  const candidateFormConfig = JSON.parse(JSON.stringify(DEFAULT_CANDIDATE_FORM_CONFIG));
  candidateFormConfig.educationFields.courseName.options = ['BCA', ' bca '];
  assert.throws(() => validateConfig(candidateFormConfig), /education field settings are invalid/i);
});

test('orders standard fields and adds missing education dropdowns to dynamic forms', () => {
  const config = normalizeConfig({
    dynamicForms: {
      EDUCATION: {
        enabled: true,
        definition: {
          sections: [
            {
              id: 'education_history',
              label: 'Education history',
              fields: [
                { key: 'custom_notes', label: 'Additional details', type: 'textarea', required: false },
                { key: 'qualification', label: 'Qualification', type: 'text', required: false },
              ],
            },
          ],
        },
      },
    },
  });
  const fields = config.dynamicForms.EDUCATION.definition.sections[0].fields;

  assert.deepEqual(
    fields.map((field) => field.key),
    [
      'qualification',
      'course_name',
      'institution_name',
      'attendance_type',
      'start_date',
      'completion_date',
      'custom_notes',
    ],
  );
  assert.equal(fields[0].label, 'Course Type (Qualification)');
  assert.equal(fields[0].type, 'select');
  assert.ok(fields[0].options.includes('10th'));
  assert.equal(fields[1].type, 'select');
  assert.ok(fields[1].options.includes('BCA'));
  assert.equal(fields[3].type, 'select');
  assert.ok(fields[3].options.includes('Regular'));
});

test('preserves client-defined education dropdown choices when normalizing form order', () => {
  const config = normalizeConfig({
    dynamicForms: {
      EDUCATION: {
        enabled: true,
        definition: {
          sections: [
            {
              id: 'education_history',
              label: 'Education history',
              fields: [
                {
                  key: 'qualification',
                  label: 'Course Type',
                  type: 'select',
                  required: false,
                  options: ['Matric', 'Master'],
                },
              ],
            },
          ],
        },
      },
    },
  });
  const fields = config.dynamicForms.EDUCATION.definition.sections[0].fields;

  assert.deepEqual(fields[0].options, ['Matric', 'Master']);
});

test('uses client education choices for dropdowns added to dynamic forms', () => {
  const config = normalizeConfig({
    educationFields: {
      courseName: {
        enabled: true,
        required: false,
        label: 'Course or degree',
        options: ['BCA Specialization', 'B.Sc'],
      },
    },
    dynamicForms: {
      EDUCATION: {
        enabled: true,
        definition: {
          sections: [
            {
              id: 'education_history',
              label: 'Education history',
              fields: [],
            },
          ],
        },
      },
    },
  });
  const fields = config.dynamicForms.EDUCATION.definition.sections[0].fields;
  const courseField = fields.find((field) => field.key === 'course_name');

  assert.deepEqual(courseField.options, ['BCA Specialization', 'B.Sc']);
});

test('rejects a required education field when it is hidden', () => {
  const candidateFormConfig = JSON.parse(JSON.stringify(DEFAULT_CANDIDATE_FORM_CONFIG));
  candidateFormConfig.educationFields.qualification.enabled = false;
  candidateFormConfig.educationFields.qualification.required = true;

  assert.throws(() => validateConfig(candidateFormConfig), /education field settings are invalid/i);
});

test('normalizes and validates past employment limits and Fresher visibility settings', () => {
  const config = normalizeConfig({});
  assert.equal(config.currentEmploymentEnabled, true);
  assert.equal(config.pastEmploymentEnabled, true);
  assert.equal(config.fresherOptionEnabled, true);
  assert.equal(config.minPastEmploymentRecords, 1);

  const candidateFormConfig = JSON.parse(JSON.stringify(DEFAULT_CANDIDATE_FORM_CONFIG));
  candidateFormConfig.minPastEmploymentRecords = 2;
  candidateFormConfig.maxPastEmploymentRecords = 4;
  candidateFormConfig.pastEmploymentEnabled = false;
  candidateFormConfig.fresherOptionEnabled = false;
  const validated = validateConfig(candidateFormConfig);
  assert.equal(validated.minPastEmploymentRecords, 2);
  assert.equal(validated.maxPastEmploymentRecords, 4);
  assert.equal(validated.pastEmploymentEnabled, false);
  assert.equal(validated.fresherOptionEnabled, false);

  candidateFormConfig.maxPastEmploymentRecords = 1;
  assert.throws(() => validateConfig(candidateFormConfig), /minimum.*cannot exceed the maximum/i);
});
