'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const {
  buildAddressDefinition,
  ensureCaseFormSnapshot,
  refreshCandidateFormSnapshots,
} = require('./bgv-case.service');
const { normalizeConfig } = require('../client/candidate-intake-config');

const addressDefinition = (sameAsCurrentEnabled) => ({
  sections: [
    {
      id: 'address_details',
      label: 'Address details',
      repeatable: true,
      minItems: 1,
      maxItems: 5,
      fields: [
        {
          key: 'residence_type',
          label: 'Current residence type',
          type: 'select',
          required: true,
          enabled: true,
          options: ['Owned', 'Rented', 'Family', 'Other'],
        },
        {
          key: 'permanent_same_as_current',
          label: 'Same as current?',
          type: 'select',
          required: true,
          enabled: sameAsCurrentEnabled,
          options: ['Yes', 'No'],
        },
        {
          key: 'permanent_city',
          label: 'Permanent city',
          type: 'text',
          required: true,
          enabled: true,
          visibleWhen: { field: 'permanent_same_as_current', equals: 'No' },
        },
      ],
      documents: [
        {
          code: 'PERMANENT_ADDRESS_PROOF',
          label: 'Permanent address proof',
          required: true,
          enabled: true,
          acceptedTypes: ['PDF'],
          visibleWhen: { field: 'permanent_same_as_current', equals: 'No' },
        },
      ],
    },
  ],
});

test('builds a one-time address form with own/rented residence choices', () => {
  const definition = buildAddressDefinition(addressDefinition(true));
  const [section] = definition.sections;

  assert.equal(section.repeatable, false);
  assert.equal(section.minItems, undefined);
  assert.equal(section.maxItems, undefined);
  assert.deepEqual(section.fields[0].options, ['Own', 'Rented']);
  assert.deepEqual(section.fields[2].visibleWhen, {
    field: 'permanent_same_as_current',
    equals: 'No',
  });
});

test('shows permanent address fields and proof when same-as-current is disabled', () => {
  const definition = buildAddressDefinition(addressDefinition(false));
  const [section] = definition.sections;

  assert.equal(section.fields[2].visibleWhen, undefined);
  assert.equal(section.documents[0].visibleWhen, undefined);
});

test('refreshes active inherited case forms while preserving submitted and overridden cases', async () => {
  const definition = {
    sections: [
      {
        id: 'education_details',
        label: 'Education',
        enabled: true,
        fields: [
          {
            key: 'degree_name',
            label: 'Degree',
            type: 'text',
            required: true,
            enabled: true,
          },
        ],
        documents: [
          {
            code: 'DEGREE_CERTIFICATE',
            label: 'Degree certificate',
            required: true,
            enabled: true,
            acceptedTypes: ['PDF'],
            maxFileSizeMb: 10,
          },
        ],
      },
    ],
  };
  const candidateFormConfig = normalizeConfig({
    dynamicForms: {
      EDUCATION: {
        enabled: true,
        templateId: 'education-template',
        definition,
      },
    },
  });
  const cases = [
    {
      id: 'active-root',
      subclientId: null,
      formConfigSnapshot: { candidateFormConfig: { version: 'old' } },
      checks: [{ type: 'EDUCATION' }],
      formSubmission: { status: 'DRAFT', submittedAt: null },
      subclient: null,
    },
    {
      id: 'submitted-root',
      subclientId: null,
      formConfigSnapshot: { candidateFormConfig: { version: 'old' } },
      checks: [{ type: 'EDUCATION' }],
      formSubmission: { status: 'SUBMITTED', submittedAt: new Date() },
      subclient: null,
    },
    {
      id: 'inherited-subclient',
      subclientId: 'subclient-inherited',
      formConfigSnapshot: { candidateFormConfig: { version: 'old' } },
      checks: [{ type: 'EDUCATION' }],
      formSubmission: { status: 'DRAFT', submittedAt: null },
      subclient: { candidateFormConfig: null },
    },
    {
      id: 'overridden-subclient',
      subclientId: 'subclient-overridden',
      formConfigSnapshot: { candidateFormConfig: { version: 'old' } },
      checks: [{ type: 'EDUCATION' }],
      formSubmission: { status: 'DRAFT', submittedAt: null },
      subclient: { candidateFormConfig: { sections: {} } },
    },
  ];
  const updatedSnapshots = new Map();
  const database = {
    bGVCase: {
      findMany: async () => cases,
      update: async ({ where, data }) => {
        updatedSnapshots.set(where.id, data.formConfigSnapshot);
      },
    },
    verificationFormTemplate: {
      findMany: async () => [
        {
          id: 'education-template',
          checkType: 'EDUCATION',
          code: 'EDUCATION',
          name: 'Education verification',
          versions: [{ version: 1, definition: { sections: [] } }],
        },
      ],
    },
  };

  const refreshedCount = await refreshCandidateFormSnapshots({
    database,
    clientId: 'client-1',
    candidateFormConfig,
    includeInheritedSubclients: true,
  });

  assert.equal(refreshedCount, 2);
  assert.deepEqual([...updatedSnapshots.keys()].sort(), ['active-root', 'inherited-subclient']);
  const form = updatedSnapshots.get('active-root').forms[0];
  assert.equal(form.definition.sections[0].fields[0].label, 'Degree');
  assert.equal(form.definition.sections[0].documents[0].label, 'Degree certificate');
});

test('builds a candidate portal snapshot from client-specific fields for existing cases', async () => {
  const definition = {
    sections: [
      {
        id: 'professional_references',
        label: 'Professional references',
        repeatable: true,
        minItems: 1,
        maxItems: 5,
        fields: [
          {
            key: 'reference_name',
            label: 'Reference name',
            type: 'text',
            required: true,
            enabled: true,
          },
        ],
        documents: [
          {
            code: 'REFERENCE_ID',
            label: 'Reference ID',
            required: false,
            enabled: true,
            acceptedTypes: ['PDF'],
            maxFileSizeMb: 10,
          },
        ],
      },
    ],
  };
  const candidateFormConfig = normalizeConfig({
    dynamicForms: {
      REFERENCE: {
        enabled: true,
        templateId: 'reference-template',
        definition,
      },
    },
  });
  const activeCase = {
    id: 'legacy-case',
    status: 'IN_PROGRESS',
    checks: [{ type: 'REFERENCE' }],
    formConfigSnapshot: null,
    formSubmission: { status: 'DRAFT' },
  };
  let persistedSnapshot;
  const database = {
    bGVCase: {
      update: async ({ data }) => {
        persistedSnapshot = data.formConfigSnapshot;
      },
    },
    verificationFormTemplate: {
      findMany: async () => [
        {
          id: 'reference-template',
          checkType: 'REFERENCE',
          code: 'REFERENCE_STARTER',
          name: 'Professional references',
          versions: [{ version: 1, definition: { sections: [] } }],
        },
      ],
    },
  };

  await ensureCaseFormSnapshot({
    database,
    activeCase,
    candidate: { subclient: null },
    client: { candidateFormConfig },
  });

  assert.equal(persistedSnapshot.forms[0].definition.sections[0].fields[0].label, 'Reference name');
  assert.equal(
    persistedSnapshot.forms[0].definition.sections[0].documents[0].label,
    'Reference ID',
  );
  assert.equal(activeCase.formConfigSnapshot, persistedSnapshot);
});

test('builds and refreshes the configured reference form for the REFERENCE_CHECK alias', async () => {
  const candidateFormConfig = normalizeConfig({
    dynamicForms: {
      REFERENCE: {
        enabled: true,
        templateId: 'reference-template',
        definition: { sections: [{ id: 'professional_references', fields: [], documents: [] }] },
      },
    },
  });
  const activeCase = {
    id: 'reference-alias-case',
    status: 'IN_PROGRESS',
    checks: [{ type: 'REFERENCE_CHECK' }],
    formConfigSnapshot: {
      candidateFormConfig,
      selectedCheckTypes: ['REFERENCE_CHECK'],
      forms: [],
    },
    formSubmission: { status: 'DRAFT' },
  };
  let persistedSnapshot;
  let requestedTypes;
  const database = {
    bGVCase: {
      update: async ({ data }) => {
        persistedSnapshot = data.formConfigSnapshot;
      },
    },
    verificationFormTemplate: {
      findMany: async ({ where }) => {
        requestedTypes = where.checkType.in;
        return [
          {
            id: 'reference-template',
            checkType: 'REFERENCE',
            code: 'REFERENCE_STARTER',
            name: 'Professional references',
            versions: [{ version: 1, definition: { sections: [] } }],
          },
        ];
      },
    },
  };

  await ensureCaseFormSnapshot({
    database,
    activeCase,
    candidate: { subclient: null },
    client: { candidateFormConfig },
  });

  assert.deepEqual(requestedTypes, ['REFERENCE']);
  assert.equal(persistedSnapshot.forms[0].checkType, 'REFERENCE');
  assert.equal(persistedSnapshot.forms[0].templateId, 'reference-template');
  assert.equal(activeCase.formConfigSnapshot, persistedSnapshot);
});

test('does not add an unrequested reference form to the active case snapshot', async () => {
  const candidateFormConfig = normalizeConfig({
    dynamicForms: {
      REFERENCE: {
        enabled: true,
        templateId: 'reference-template',
        definition: {
          sections: [
            {
              id: 'professional_references',
              label: 'Professional references',
              repeatable: true,
              fields: [
                {
                  key: 'reference_name',
                  label: 'Reference name',
                  type: 'text',
                  required: true,
                },
              ],
              documents: [
                {
                  code: 'REFERENCE_ID',
                  label: 'Reference ID',
                  required: true,
                  acceptedTypes: ['PDF'],
                },
              ],
            },
          ],
        },
      },
    },
  });
  const activeCase = {
    id: 'reference-enabled-case',
    status: 'IN_PROGRESS',
    checks: [{ type: 'PAN' }],
    formConfigSnapshot: {
      candidateFormConfig,
      selectedCheckTypes: ['PAN'],
      forms: [],
    },
  };
  const existingSnapshot = activeCase.formConfigSnapshot;
  let templateLookupCalled = false;
  const database = {
    bGVCase: {
      update: async () => assert.fail('An unrequested form must not refresh the case snapshot.'),
    },
    verificationFormTemplate: {
      findMany: async () => {
        templateLookupCalled = true;
        return [];
      },
    },
  };

  const result = await ensureCaseFormSnapshot({
    database,
    activeCase,
    candidate: { subclient: null },
    client: { candidateFormConfig },
  });

  assert.equal(result, existingSnapshot);
  assert.equal(templateLookupCalled, false);
  assert.equal(activeCase.formConfigSnapshot, existingSnapshot);
});

test('does not include client-enabled police forms when the case has no police check', async () => {
  const definition = {
    sections: [
      {
        id: 'police_verification',
        label: 'Police verification',
        fields: [
          {
            key: 'police_address',
            label: 'Address',
            type: 'textarea',
            required: true,
            enabled: true,
          },
        ],
        documents: [],
      },
    ],
  };
  const candidateFormConfig = normalizeConfig({
    dynamicForms: {
      POLICE: {
        enabled: true,
        templateId: 'police-template',
        definition,
      },
    },
  });
  let persistedSnapshot;
  const database = {
    bGVCase: {
      update: async ({ data }) => {
        persistedSnapshot = data.formConfigSnapshot;
      },
    },
    verificationFormTemplate: {
      findMany: async () => [
        {
          id: 'police-template',
          checkType: 'POLICE',
          code: 'POLICE_STARTER',
          name: 'Police verification',
          versions: [{ version: 1, definition: { sections: [] } }],
        },
      ],
    },
  };

  await ensureCaseFormSnapshot({
    database,
    activeCase: {
      id: 'employment-case',
      status: 'IN_PROGRESS',
      checks: [{ type: 'EMPLOYMENT' }],
      formSubmission: { status: 'DRAFT' },
      formConfigSnapshot: null,
    },
    candidate: { subclient: null },
    client: { candidateFormConfig },
  });

  assert.deepEqual(persistedSnapshot.selectedCheckTypes, ['EMPLOYMENT']);
  assert.equal(persistedSnapshot.forms.length, 0);
});

test('uses the client police form when the selected check uses a different police alias', async () => {
  const definition = {
    sections: [
      {
        id: 'police_verification',
        label: 'Client police fields',
        fields: [],
        documents: [],
      },
    ],
  };
  const candidateFormConfig = normalizeConfig({
    dynamicForms: {
      POLICE: {
        enabled: true,
        templateId: 'police-template',
        definition,
      },
    },
  });
  let persistedSnapshot;
  const database = {
    bGVCase: {
      update: async ({ data }) => {
        persistedSnapshot = data.formConfigSnapshot;
      },
    },
    verificationFormTemplate: {
      findMany: async () => [
        {
          id: 'police-template',
          checkType: 'POLICE',
          code: 'POLICE_STARTER',
          name: 'Police verification',
          versions: [{ version: 1, definition: { sections: [] } }],
        },
      ],
    },
  };

  await ensureCaseFormSnapshot({
    database,
    activeCase: {
      id: 'police-case',
      status: 'IN_PROGRESS',
      checks: [{ type: 'POLICE_VERIFICATION' }],
      formSubmission: { status: 'DRAFT' },
      formConfigSnapshot: null,
    },
    candidate: { subclient: null },
    client: { candidateFormConfig },
  });

  assert.deepEqual(persistedSnapshot.selectedCheckTypes, ['POLICE_VERIFICATION']);
  assert.equal(persistedSnapshot.forms.length, 1);
  assert.equal(persistedSnapshot.forms[0].checkType, 'POLICE');
  assert.deepEqual(persistedSnapshot.forms[0].definition, definition);
});

test('refreshes an existing snapshot that is missing the selected police form', async () => {
  const definition = {
    sections: [
      {
        id: 'police_verification',
        label: 'Police verification',
        fields: [],
        documents: [],
      },
    ],
  };
  const candidateFormConfig = normalizeConfig({
    dynamicForms: {
      POLICE: {
        enabled: true,
        templateId: 'police-template',
        definition,
      },
    },
  });
  let persistedSnapshot;
  const database = {
    bGVCase: {
      update: async ({ data }) => {
        persistedSnapshot = data.formConfigSnapshot;
      },
    },
    verificationFormTemplate: {
      findMany: async () => [
        {
          id: 'police-template',
          checkType: 'POLICE',
          code: 'POLICE_STARTER',
          name: 'Police verification',
          versions: [{ version: 1, definition: { sections: [] } }],
        },
      ],
    },
  };
  const activeCase = {
    id: 'police-case',
    status: 'IN_PROGRESS',
    checks: [{ type: 'POLICE' }],
    formSubmission: { status: 'DRAFT' },
    formConfigSnapshot: {
      candidateFormConfig,
      forms: [{ checkType: 'EMPLOYMENT', templateId: 'employment-template' }],
    },
  };

  const snapshot = await ensureCaseFormSnapshot({
    database,
    activeCase,
    candidate: { subclient: null },
    client: { candidateFormConfig },
  });

  assert.equal(persistedSnapshot, snapshot);
  assert.ok(snapshot.forms.some((form) => form.checkType === 'POLICE'));
});

test('removes a police form from a snapshot when the case did not select police', async () => {
  const candidateFormConfig = normalizeConfig({
    dynamicForms: {
      POLICE: { enabled: true, templateId: 'police-template' },
    },
  });
  let persistedSnapshot;
  const database = {
    bGVCase: {
      findMany: async () => [
        {
          id: 'employment-case',
          subclientId: null,
          formConfigSnapshot: {
            candidateFormConfig,
            forms: [{ checkType: 'POLICE', templateId: 'police-template' }],
          },
          checks: [{ type: 'EMPLOYMENT' }],
          formSubmission: { status: 'DRAFT' },
          subclient: null,
        },
      ],
      update: async ({ data }) => {
        persistedSnapshot = data.formConfigSnapshot;
      },
    },
    verificationFormTemplate: {
      findMany: async () => [
        {
          id: 'police-template',
          checkType: 'POLICE',
          code: 'POLICE_STARTER',
          name: 'Police verification',
          versions: [{ version: 1, definition: { sections: [] } }],
        },
      ],
    },
  };

  const refreshedCount = await refreshCandidateFormSnapshots({
    database,
    clientId: 'client-1',
    candidateFormConfig,
  });

  assert.equal(refreshedCount, 1);
  assert.ok(!persistedSnapshot.forms.some((form) => form.checkType === 'POLICE'));
});

test('does not create a police form snapshot for an unrelated unsnapshotted case', async () => {
  const definition = {
    sections: [
      {
        id: 'police_verification',
        label: 'Police verification',
        fields: [],
        documents: [],
      },
    ],
  };
  const candidateFormConfig = normalizeConfig({
    dynamicForms: {
      POLICE: {
        enabled: true,
        templateId: 'police-template',
        definition,
      },
    },
  });
  let persistedSnapshot;
  const database = {
    bGVCase: {
      findMany: async () => [
        {
          id: 'employment-case',
          subclientId: null,
          formConfigSnapshot: null,
          checks: [{ type: 'EMPLOYMENT' }],
          formSubmission: { status: 'DRAFT' },
          subclient: null,
        },
      ],
      update: async ({ data }) => {
        persistedSnapshot = data.formConfigSnapshot;
      },
    },
    verificationFormTemplate: {
      findMany: async () => [
        {
          id: 'police-template',
          checkType: 'POLICE',
          code: 'POLICE_STARTER',
          name: 'Police verification',
          versions: [{ version: 1, definition: { sections: [] } }],
        },
      ],
    },
  };

  const refreshedCount = await refreshCandidateFormSnapshots({
    database,
    clientId: 'client-1',
    candidateFormConfig,
  });

  assert.equal(refreshedCount, 0);
  assert.equal(persistedSnapshot, undefined);
});
