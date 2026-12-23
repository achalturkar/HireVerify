'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const {
  getCandidateProgress,
  getPortal,
  addDocument,
  addDocumentByCompany,
  deletePortalDocument,
  markCandidateInvitedIfPending,
  saveDynamicResponsesByCompany,
  updateProfile,
  updateProfileByCompany,
} = require('./candidate-portal.service');
const { prisma } = require('../../common/prisma');

const addressDefinition = {
  sections: [
    {
      id: 'address_details',
      fields: [
        { key: 'current_address_line', label: 'Current address', type: 'textarea', required: true },
        { key: 'current_city', label: 'City', type: 'text', required: true },
        {
          key: 'permanent_same_as_current',
          label: 'Same as current?',
          type: 'select',
          required: true,
          options: ['Yes', 'No'],
        },
        {
          key: 'permanent_city',
          label: 'Permanent city',
          type: 'text',
          required: true,
          visibleWhen: { field: 'permanent_same_as_current', equals: 'No' },
        },
      ],
      documents: [
        { code: 'CURRENT_ADDRESS_PROOF', label: 'Current address proof', required: true },
        {
          code: 'PERMANENT_ADDRESS_PROOF',
          label: 'Permanent address proof',
          required: true,
          visibleWhen: { field: 'permanent_same_as_current', equals: 'No' },
        },
      ],
    },
  ],
};

const candidateWithAddress = (addressDetails = {}, documents = []) => ({
  firstName: 'Alex',
  lastName: 'Candidate',
  email: 'alex@example.com',
  status: 'PENDING',
  addressDetails,
  documents,
  consents: [],
  bgvCases: [],
  client: {
    candidateFormConfig: {
      sections: { address: { enabled: true } },
      address: {
        currentAddressEnabled: true,
        permanentAddressEnabled: true,
        documents: [{ type: 'ADDRESS_PROOF', enabled: true, required: false }],
      },
      dynamicForms: { ADDRESS: { enabled: true, definition: addressDefinition } },
    },
  },
});

test('transitions only pending candidates to invited', async () => {
  const originalUpdateMany = prisma.candidate.updateMany;
  const updates = [];
  prisma.candidate.updateMany = async (args) => {
    updates.push(args);
    return { count: 1 };
  };

  try {
    await markCandidateInvitedIfPending('candidate-id', 'PENDING');
    await markCandidateInvitedIfPending('candidate-id', 'IN_PROGRESS');

    assert.deepEqual(updates, [
      {
        where: { id: 'candidate-id', status: 'PENDING' },
        data: { status: 'INVITED' },
      },
    ]);
  } finally {
    prisma.candidate.updateMany = originalUpdateMany;
  }
});

test('prevents changing client-configured form uploads after consent', async () => {
  const originalFindUnique = prisma.candidatePortalInvitation.findUnique;
  const originalDocumentFindFirst = prisma.candidateDocument.findFirst;
  prisma.candidatePortalInvitation.findUnique = async () => ({
    revokedAt: null,
    expiresAt: new Date(Date.now() + 60_000),
    candidate: {
      id: 'candidate-id',
      isDeleted: false,
      consents: [],
      bgvCases: [
        {
          status: 'IN_PROGRESS',
          consents: [
            { consentType: 'BGV_CONSENT', consentGiven: true, revokedAt: null },
          ],
        },
      ],
    },
  });
  prisma.candidateDocument.findFirst = async () => ({
    id: '00000000-0000-4000-8000-000000000001',
    documentNumber: 'CUSTOM_FORM:custom-form-id',
  });

  try {
    await assert.rejects(
      addDocument('a'.repeat(64), {}, 'OTHER', undefined, 'custom-form-id'),
      /Client-configured forms cannot be changed after consent/,
    );
    await assert.rejects(
      deletePortalDocument('a'.repeat(64), '00000000-0000-4000-8000-000000000001'),
      /Client-configured forms cannot be changed after consent/,
    );
  } finally {
    prisma.candidatePortalInvitation.findUnique = originalFindUnique;
    prisma.candidateDocument.findFirst = originalDocumentFindFirst;
  }
});

test('preserves the saved ID of a dynamic current employer in the portal response', async () => {
  const originalFindUnique = prisma.candidatePortalInvitation.findUnique;
  const candidate = candidateWithAddress();
  candidate.isDeleted = false;
  candidate.client.candidateFormConfig.sections.employment = { enabled: true };
  candidate.client.candidateFormConfig.dynamicForms.EMPLOYMENT = {
    enabled: true,
    definition: {
      sections: [
        {
          id: 'employment_history',
          repeatable: true,
          fields: [{ key: 'employer_name', label: 'Employer name', type: 'text' }],
          documents: [{ code: 'PROOF', label: 'Employment proof' }],
        },
      ],
    },
  };
  candidate.employmentHistory = [
    { id: 'employer-record-1', isCurrent: true, employer_name: 'Current employer' },
  ];
  prisma.candidatePortalInvitation.findUnique = async () => ({
    revokedAt: null,
    expiresAt: new Date(Date.now() + 60_000),
    candidate,
  });

  try {
    const portal = await getPortal('a'.repeat(64));
    assert.equal(portal.candidate.employmentHistory[0].id, 'employer-record-1');
  } finally {
    prisma.candidatePortalInvitation.findUnique = originalFindUnique;
  }
});

test('persists dynamic education details and preserves uploaded candidate documents after refresh', async () => {
  const originalFindUnique = prisma.candidatePortalInvitation.findUnique;
  const originalCandidateUpdate = prisma.candidate.update;
  const candidate = candidateWithAddress();
  candidate.id = 'candidate-id';
  candidate.isDeleted = false;
  candidate.status = 'ON_HOLD';
  candidate.client.candidateFormConfig.sections.education = { enabled: true };
  candidate.client.candidateFormConfig.dynamicForms.EDUCATION = {
    enabled: true,
    definition: {
      sections: [
        {
          id: 'education_history',
          label: 'Education',
          fields: [
            { key: 'education_level', label: 'Qualification', type: 'text', required: true },
            { key: 'course_name', label: 'Course name', type: 'text', required: true },
          ],
          documents: [],
        },
      ],
    },
  };
  candidate.documents = [
    { id: 'aadhaar-doc', documentType: 'AADHAAR', fileName: 'aadhaar.pdf' },
    { id: 'pan-doc', documentType: 'PAN', fileName: 'pan.pdf' },
    { id: 'employment-doc', documentType: 'OTHER', fileName: 'offer-letter.pdf' },
  ];
  prisma.candidatePortalInvitation.findUnique = async () => ({
    revokedAt: null,
    expiresAt: new Date(Date.now() + 60_000),
    candidateId: candidate.id,
    candidate,
  });
  prisma.candidate.update = async ({ data }) => Object.assign(candidate, data);

  try {
    const portal = await updateProfile('b'.repeat(64), {
      educationHistory: [
        {
          id: 'education-row-1',
          education_level: 'Graduate',
          course_name: 'B.Com',
        },
      ],
    });

    assert.equal(portal.candidate.educationHistory.length, 1);
    assert.equal(portal.candidate.educationHistory[0].id, 'education-row-1');
    assert.equal(portal.candidate.educationHistory[0].education_level, 'Graduate');
    assert.equal(portal.candidate.educationHistory[0].course_name, 'B.Com');
    assert.equal(portal.candidate.highestQualification, 'Graduate');
    assert.equal(portal.candidate.courseName, 'B.Com');
    assert.deepEqual(
      portal.documents.map((document) => document.fileName),
      ['aadhaar.pdf', 'pan.pdf', 'offer-letter.pdf'],
    );
  } finally {
    prisma.candidatePortalInvitation.findUnique = originalFindUnique;
    prisma.candidate.update = originalCandidateUpdate;
  }
});

test('saves configured police details before a verification case exists', async () => {
  const originalFindUnique = prisma.candidatePortalInvitation.findUnique;
  const originalCandidateFindUnique = prisma.candidate.findUnique;
  const originalCandidateUpdate = prisma.candidate.update;
  const candidate = candidateWithAddress();
  candidate.id = 'candidate-id';
  candidate.isDeleted = false;
  candidate.client.candidateFormConfig.dynamicForms.POLICE = {
    enabled: true,
    definition: {
      sections: [
        {
          id: 'police_verification',
          repeatable: true,
          minItems: 1,
          maxItems: 10,
          fields: [
            { key: 'police_address', label: 'Address', type: 'text', required: true },
          ],
          documents: [],
        },
      ],
    },
  };
  const policeHistory = [{ id: 'police-address-1', police_address: '10 Main Street' }];
  prisma.candidatePortalInvitation.findUnique = async () => ({
    revokedAt: null,
    expiresAt: new Date(Date.now() + 60_000),
    candidateId: candidate.id,
    candidate,
  });
  prisma.candidate.findUnique = async () => candidate;
  prisma.candidate.update = async ({ data }) => Object.assign(candidate, data);

  try {
    const portal = await updateProfile('b'.repeat(64), {
      policeVerificationHistory: policeHistory,
    });

    assert.deepEqual(portal.candidate.policeVerificationHistory, policeHistory);
  } finally {
    prisma.candidatePortalInvitation.findUnique = originalFindUnique;
    prisma.candidate.findUnique = originalCandidateFindUnique;
    prisma.candidate.update = originalCandidateUpdate;
  }
});

test('allows company-side form editing to save validated dynamic police responses', async () => {
  const originalFindFirst = prisma.candidate.findFirst;
  const originalUpsert = prisma.candidateFormSubmission.upsert;
  const companyId = 'company-id';
  const candidateId = 'candidate-id';
  const responses = {
    'POLICE_VERIFICATION:police-v1': {
      police_addresses: [
        { __recordId: 'police-row-1', police_address: '12 Main Street' },
      ],
    },
  };
  let query;
  let upsert;
  prisma.candidate.findFirst = async (args) => {
    query = args;
    return {
      id: candidateId,
      companyId,
      bgvCases: [
        {
          id: 'case-id',
          formSubmission: null,
          formConfigSnapshot: {
            forms: [
              {
                checkType: 'POLICE_VERIFICATION',
                formKey: 'POLICE_VERIFICATION:police-v1',
                definition: {
                  sections: [
                    {
                      id: 'police_addresses',
                      repeatable: true,
                      fields: [
                        {
                          key: 'police_address',
                          label: 'Police address',
                          type: 'text',
                          required: true,
                        },
                      ],
                    },
                  ],
                },
              },
            ],
          },
        },
      ],
    };
  };
  prisma.candidateFormSubmission.upsert = async (args) => {
    upsert = args;
    return args.create;
  };

  try {
    const updatedCompanyId = await saveDynamicResponsesByCompany({
      candidateId,
      companyId,
      responses,
    });

    assert.equal(updatedCompanyId, companyId);
    assert.deepEqual(query.where, { id: candidateId, companyId, isDeleted: false });
    assert.equal(upsert.where.caseId, 'case-id');
    assert.deepEqual(upsert.create.responses, responses);
  } finally {
    prisma.candidate.findFirst = originalFindFirst;
    prisma.candidateFormSubmission.upsert = originalUpsert;
  }
});

test('allows company-side personal and family edits with empty optional fields', async () => {
  const originalFindFirst = prisma.candidate.findFirst;
  const originalCandidateUpdate = prisma.candidate.update;
  const candidate = candidateWithAddress();
  candidate.id = 'candidate-id';
  candidate.companyId = 'company-id';
  candidate.isDeleted = false;
  candidate.client.candidateFormConfig.sections.family = { enabled: true };
  let savedData;
  prisma.candidate.findFirst = async () => candidate;
  prisma.candidate.update = async ({ data }) => {
    savedData = data;
    return Object.assign(candidate, data);
  };

  try {
    await updateProfileByCompany({
      candidateId: candidate.id,
      companyId: candidate.companyId,
      payload: {
        candidateNotes: null,
        fatherName: 'Updated father name',
        maritalStatus: 'MARRIED',
        spouseName: null,
      },
    });

    assert.equal(savedData.candidateNotes, null);
    assert.equal(savedData.fatherName, 'Updated father name');
    assert.equal(savedData.maritalStatus, 'MARRIED');
    assert.equal(savedData.spouseName, null);
  } finally {
    prisma.candidate.findFirst = originalFindFirst;
    prisma.candidate.update = originalCandidateUpdate;
  }
});

test('allows company admins to save incomplete reference records while editing the candidate form', async () => {
  const originalFindFirst = prisma.candidate.findFirst;
  const originalCandidateUpdate = prisma.candidate.update;
  const candidate = candidateWithAddress();
  candidate.id = 'candidate-id';
  candidate.companyId = 'company-id';
  candidate.isDeleted = false;
  candidate.client.candidateFormConfig.sections.reference = { enabled: true };
  candidate.client.candidateFormConfig.dynamicForms.REFERENCE = {
    enabled: true,
    definition: {
      sections: [
        {
          id: 'professional-reference',
          fields: [
            { key: 'reference_name', type: 'text', required: true },
            { key: 'relationship', type: 'text', required: true },
          ],
        },
      ],
    },
  };
  let savedData;
  prisma.candidate.findFirst = async () => candidate;
  prisma.candidate.update = async ({ data }) => {
    savedData = data;
    return Object.assign(candidate, data);
  };

  try {
    await updateProfileByCompany({
      candidateId: candidate.id,
      companyId: candidate.companyId,
      payload: {
        candidateNotes: 'Updated by company admin',
        referenceChecks: [{ id: 'reference-1', reference_name: 'Mahesh' }],
      },
    });

    assert.equal(savedData.candidateNotes, 'Updated by company admin');
    assert.deepEqual(savedData.referenceChecks, [
      { id: 'reference-1', reference_name: 'Mahesh', relationship: null },
    ]);
    assert.ok(
      getCandidateProgress(candidate).pending.some(
        (item) =>
          item.key === 'client-reference-field:professional-reference:relationship:0',
      ),
    );
  } finally {
    prisma.candidate.findFirst = originalFindFirst;
    prisma.candidate.update = originalCandidateUpdate;
  }
});

test('requires structured address fields and location-specific proofs for legacy portal cases', () => {
  const pending = getCandidateProgress(candidateWithAddress()).pending;
  const pendingKeys = pending.map((item) => item.key);

  assert.ok(pendingKeys.includes('address-detail-current_city'));
  assert.ok(pendingKeys.includes('address-form-document-CURRENT_ADDRESS_PROOF'));
});

test('same-as-current skips permanent address fields and proof requirements', () => {
  const pending = getCandidateProgress(
    candidateWithAddress(
      {
        current_address_line: '1 Main Street',
        current_city: 'Pune',
        permanent_same_as_current: 'Yes',
      },
      [
        {
          documentType: 'ADDRESS_PROOF',
          documentNumber: 'ADDRESS_VERIFICATION:current',
        },
      ],
    ),
  ).pending;
  const pendingKeys = pending.map((item) => item.key);

  assert.ok(!pendingKeys.includes('address-detail-permanent_city'));
  assert.ok(!pendingKeys.includes('address-form-document-PERMANENT_ADDRESS_PROOF'));
});

test('treats a populated full name as complete when name parts are unavailable', () => {
  const candidate = candidateWithAddress(
    {
      current_address_line: '1 Main Street',
      current_city: 'Pune',
      permanent_same_as_current: 'Yes',
    },
    [
      {
        documentType: 'ADDRESS_PROOF',
        documentNumber: 'ADDRESS_VERIFICATION:current',
      },
    ],
  );
  candidate.fullName = 'Alex Candidate';
  candidate.firstName = '';
  candidate.lastName = '';
  for (const section of [
    'family',
    'education',
    'employment',
    'policeVerification',
    'identity',
    'bgv',
    'reference',
    'court',
    'cibil',
    'world',
    'socialMedia',
    'otherChecks',
  ]) {
    candidate.client.candidateFormConfig.sections[section] = { enabled: false };
  }

  const progress = getCandidateProgress(candidate);

  assert.equal(progress.profileComplete, true);
  assert.ok(!progress.pending.some((item) => item.key === 'profile'));
});

test('same-as-current excludes permanent address pending items but keeps other requirements', () => {
  const candidate = candidateWithAddress(
    {
      permanent_same_as_current: true,
    },
    [
      {
        documentType: 'ADDRESS_PROOF',
        documentNumber: 'ADDRESS_VERIFICATION:current',
      },
    ],
  );
  candidate.currentAddress = '1 Main Street';
  candidate.permanentAddress = '1 Main Street';
  candidate.client.candidateFormConfig.address.verificationLocations = ['current', 'permanent'];
  candidate.client.candidateFormConfig.sections.identity = { enabled: true };
  candidate.client.candidateFormConfig.aadhaarNumber = {
    enabled: true,
    required: true,
    documentRequired: false,
  };

  const pendingKeys = getCandidateProgress(candidate).pending.map((item) => item.key);

  assert.ok(!pendingKeys.includes('address-detail-permanent_city'));
  assert.ok(!pendingKeys.includes('address-detail-current_address_line'));
  assert.ok(!pendingKeys.includes('address-form-document-PERMANENT_ADDRESS_PROOF'));
  assert.ok(!pendingKeys.includes('address-verification-permanent'));
  assert.ok(pendingKeys.includes('address-detail-current_city'));
  assert.ok(pendingKeys.includes('field-aadhaarNumber'));
});

test('counts uploaded identity documents even when their recorded ID number differs', () => {
  const candidate = candidateWithAddress();
  candidate.client.candidateFormConfig.sections.identity = { enabled: true };
  candidate.client.candidateFormConfig.aadhaarNumber = {
    enabled: true,
    required: false,
    documentRequired: true,
  };
  candidate.client.candidateFormConfig.panNumber = {
    enabled: true,
    required: false,
    documentRequired: true,
  };
  candidate.aadhaarNumber = '123456789012';
  candidate.panNumber = 'ABCDE3026D';
  candidate.documents.push(
    { documentType: 'AADHAAR', documentNumber: '000000000000' },
    { documentType: 'PAN', documentNumber: 'ABCDE0000D' },
  );

  const pendingKeys = getCandidateProgress(candidate).pending.map((item) => item.key);

  assert.ok(!pendingKeys.includes('document-AADHAAR'));
  assert.ok(!pendingKeys.includes('document-PAN'));
});

test('requires enabled education fields for each education record', () => {
  const candidate = candidateWithAddress();
  candidate.educationHistory = [
    {
      id: 'education-1',
      qualification: '',
      courseName: 'Computer Science',
      institutionName: 'Example College',
    },
  ];
  candidate.client.candidateFormConfig.educationFields = {
    qualification: { enabled: true, required: true, label: 'Education' },
    courseName: { enabled: false, required: false, label: 'Course or degree' },
  };

  const pending = getCandidateProgress(candidate).pending;

  assert.ok(pending.some((item) => item.key === 'field-education-0-qualification'));
  assert.ok(!pending.some((item) => item.key.includes('courseName')));
});

test('requires an education record when an enabled education field is required', () => {
  const candidate = candidateWithAddress();
  candidate.client.candidateFormConfig.educationFields = {
    qualification: { enabled: true, required: true, label: 'Education' },
  };

  const pending = getCandidateProgress(candidate).pending;

  assert.ok(pending.some((item) => item.key === 'field-education-record'));
});

test('requires client-configured reference fields and uploads before consent', () => {
  const candidate = candidateWithAddress();
  const section = {
    id: 'professional_reference',
    label: 'Professional reference',
    repeatable: true,
    minItems: 1,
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
        required: true,
        enabled: true,
        acceptedTypes: ['PDF'],
        maxFileSizeMb: 10,
      },
    ],
  };
  candidate.referenceChecks = [{ id: 'reference-1', reference_name: '' }];
  candidate.client.candidateFormConfig.sections.reference = { enabled: false };
  candidate.client.candidateFormConfig.dynamicForms.REFERENCE = {
    enabled: true,
    definition: { sections: [section] },
  };

  const pending = getCandidateProgress(candidate).pending;
  const pendingKeys = pending.map((item) => item.key);

  assert.ok(
    pendingKeys.includes('client-reference-field:professional_reference:reference_name:0'),
  );
  assert.ok(
    pendingKeys.includes(
      'client-reference-document:CLIENT_REFERENCE:professional_reference:REFERENCE_ID',
    ),
  );

  candidate.referenceChecks[0].reference_name = 'Jamie Manager';
  candidate.documents.push({
    documentType: 'OTHER',
    documentRequirementCode:
      'CLIENT_REFERENCE:professional_reference:REFERENCE_ID',
  });
  const completedPendingKeys = getCandidateProgress(candidate).pending.map((item) => item.key);
  assert.ok(
    !completedPendingKeys.includes(
      'client-reference-field:professional_reference:reference_name:0',
    ),
  );
  assert.ok(
    !completedPendingKeys.includes(
      'client-reference-document:CLIENT_REFERENCE:professional_reference:REFERENCE_ID',
    ),
  );
});

test('fresher candidates are exempt from client-configured reference fields and uploads', () => {
  const candidate = candidateWithAddress();
  candidate.client.candidateFormConfig.fresherOptionEnabled = true;
  candidate.client.candidateFormConfig.sections.reference = { enabled: false };
  candidate.client.candidateFormConfig.dynamicForms.REFERENCE = {
    enabled: true,
    definition: {
      sections: [
        {
          id: 'professional_reference',
          label: 'Professional reference',
          repeatable: true,
          minItems: 1,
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
              required: true,
              enabled: true,
              acceptedTypes: ['PDF'],
              maxFileSizeMb: 10,
            },
          ],
        },
      ],
    },
  };
  candidate.employmentHistory = [
    { id: 'employment-current', isCurrent: true, isFresher: true },
  ];

  const pending = getCandidateProgress(candidate).pending;

  assert.ok(!pending.some((item) => item.category === 'REFERENCE'));
});

test('saves client-configured reference fields when the legacy reference section is disabled', async () => {
  const originalFindUnique = prisma.candidatePortalInvitation.findUnique;
  const originalCandidateFindUnique = prisma.candidate.findUnique;
  const originalCandidateUpdate = prisma.candidate.update;
  const candidate = candidateWithAddress();
  candidate.id = 'candidate-id';
  candidate.isDeleted = false;
  candidate.client.candidateFormConfig.sections.reference = { enabled: false };
  candidate.client.candidateFormConfig.dynamicForms.REFERENCE = {
    enabled: true,
    definition: {
      sections: [
        {
          id: 'professional_reference',
          fields: [
            {
              key: 'reference_name',
              label: 'Reference name',
              type: 'text',
              required: true,
            },
          ],
          documents: [],
        },
      ],
    },
  };
  prisma.candidatePortalInvitation.findUnique = async () => ({
    revokedAt: null,
    expiresAt: new Date(Date.now() + 60_000),
    candidateId: candidate.id,
    candidate,
  });
  prisma.candidate.findUnique = async () => candidate;
  prisma.candidate.update = async ({ data }) => Object.assign(candidate, data);

  try {
    const portal = await updateProfile('b'.repeat(64), {
      referenceChecks: [{ id: 'reference-1', reference_name: 'Jamie Manager' }],
    });

    assert.deepEqual(portal.candidate.referenceChecks, [
      { id: 'reference-1', reference_name: 'Jamie Manager' },
    ]);
  } finally {
    prisma.candidatePortalInvitation.findUnique = originalFindUnique;
    prisma.candidate.findUnique = originalCandidateFindUnique;
    prisma.candidate.update = originalCandidateUpdate;
  }
});

test('accepts client reference document uploads when an active case has a snapshot', async () => {
  const originalFindUnique = prisma.candidatePortalInvitation.findUnique;
  const originalDocumentCreate = prisma.candidateDocument.create;
  const candidate = candidateWithAddress();
  candidate.id = 'candidate-id';
  candidate.status = 'ON_HOLD';
  candidate.client.candidateFormConfig.sections.reference = { enabled: false };
  candidate.client.candidateFormConfig.dynamicForms.REFERENCE = {
    enabled: true,
    definition: {
      sections: [
        {
          id: 'professional_reference',
          fields: [],
          documents: [
            {
              code: 'REFERENCE_ID',
              label: 'Reference ID',
              enabled: true,
              required: true,
              acceptedTypes: ['PDF'],
            },
          ],
        },
      ],
    },
  };
  candidate.bgvCases = [
    {
      id: 'case-id',
      caseNumber: 'BGV-1',
      status: 'IN_PROGRESS',
      checks: [{ type: 'PAN', documents: [] }],
      documents: [],
      candidateDocuments: [],
      formConfigSnapshot: {
        candidateFormConfig: candidate.client.candidateFormConfig,
        selectedCheckTypes: ['PAN'],
        forms: [],
      },
      formSubmission: { status: 'SUBMITTED', responses: {} },
    },
  ];
  const filePath = path.join(os.tmpdir(), `candidate-reference-${process.pid}.pdf`);
  let createdDocument;
  await fs.writeFile(filePath, '%PDF-1.4\n%%EOF');
  prisma.candidatePortalInvitation.findUnique = async () => ({
    revokedAt: null,
    expiresAt: new Date(Date.now() + 60_000),
    candidateId: candidate.id,
    candidate,
  });
  prisma.candidateDocument.create = async ({ data }) => {
    createdDocument = data;
    return { id: 'reference-document', ...data };
  };

  try {
    await addDocument(
      'b'.repeat(64),
      {
        path: filePath,
        originalname: 'reference-id.pdf',
        filename: 'reference-id.pdf',
        mimetype: 'application/pdf',
        size: 15,
      },
      'OTHER',
      undefined,
      undefined,
      undefined,
      'CLIENT_REFERENCE:professional_reference:REFERENCE_ID',
    );

    assert.equal(
      createdDocument.documentRequirementCode,
      'CLIENT_REFERENCE:professional_reference:REFERENCE_ID',
    );
  } finally {
    prisma.candidatePortalInvitation.findUnique = originalFindUnique;
    prisma.candidateDocument.create = originalDocumentCreate;
    await fs.rm(filePath, { force: true });
  }
});

test('persists the selected address category for company-uploaded documents', async () => {
  const originalCandidateFindFirst = prisma.candidate.findFirst;
  const originalDocumentCreate = prisma.candidateDocument.create;
  const candidate = candidateWithAddress();
  candidate.id = 'candidate-id';
  candidate.companyId = 'company-id';
  candidate.isDeleted = false;
  const filePath = path.join(os.tmpdir(), `candidate-address-${process.pid}.pdf`);
  let createdDocument;
  await fs.writeFile(filePath, '%PDF-1.4\n%%EOF');
  prisma.candidate.findFirst = async () => candidate;
  prisma.candidateDocument.create = async ({ data }) => {
    createdDocument = data;
    return { id: 'address-document', ...data };
  };

  try {
    await addDocumentByCompany({
      candidateId: candidate.id,
      companyId: candidate.companyId,
      file: {
        path: filePath,
        originalname: 'address-proof.pdf',
        filename: 'address-proof.pdf',
        mimetype: 'application/pdf',
        size: 15,
      },
      documentType: 'ADDRESS_PROOF',
      documentCategory: 'ADDRESS',
    });

    assert.equal(createdDocument.documentCategory, 'ADDRESS');
  } finally {
    prisma.candidate.findFirst = originalCandidateFindFirst;
    prisma.candidateDocument.create = originalDocumentCreate;
    await fs.rm(filePath, { force: true });
  }
});

test('requires client-configured education fields and a matching upload for each record', () => {
  const candidate = candidateWithAddress();
  const section = {
    id: 'education_history',
    label: 'Education history',
    repeatable: true,
    minItems: 1,
    maxItems: 3,
    fields: [
      {
        key: 'qualification',
        label: 'Qualification',
        type: 'select',
        options: ['10th', '12th', 'Graduate'],
        required: true,
        enabled: true,
      },
    ],
    documents: [
      {
        code: 'EDUCATION_CERTIFICATE',
        label: 'Certificate',
        required: true,
        enabled: true,
        acceptedTypes: ['PDF'],
        maxFileSizeMb: 10,
      },
    ],
  };
  candidate.educationHistory = [
    { id: 'education-1', qualification: '' },
    { id: 'education-2', qualification: 'Graduate' },
  ];
  candidate.client.candidateFormConfig.sections.education = { enabled: true };
  candidate.client.candidateFormConfig.dynamicForms.EDUCATION = {
    enabled: true,
    definition: { sections: [section] },
  };

  const pending = getCandidateProgress(candidate).pending;
  assert.ok(
    pending.some(
      (item) =>
        item.key === 'client-education-field:education_history:qualification:0',
    ),
  );
  assert.equal(
    pending.filter((item) =>
      item.key.startsWith('client-education-document:CLIENT_EDUCATION:'),
    ).length,
    2,
  );

  candidate.educationHistory[0].qualification = '10th';
  candidate.documents.push(
    {
      documentType: 'OTHER',
      documentNumber: 'education-1',
      documentRequirementCode:
        'CLIENT_EDUCATION:education_history:EDUCATION_CERTIFICATE',
    },
    {
      documentType: 'OTHER',
      documentNumber: 'education-2',
      documentRequirementCode:
        'CLIENT_EDUCATION:education_history:EDUCATION_CERTIFICATE',
    },
  );
  const completedPending = getCandidateProgress(candidate).pending;
  assert.ok(
    !completedPending.some((item) =>
      item.key.startsWith('client-education-field:education_history:qualification:'),
    ),
  );
  assert.ok(
    !completedPending.some((item) =>
      item.key.startsWith('client-education-document:CLIENT_EDUCATION:'),
    ),
  );
});

test('requires the configured minimum number of past employers', () => {
  const candidate = candidateWithAddress();
  candidate.client.candidateFormConfig.sections.employment = { enabled: true };
  candidate.client.candidateFormConfig.minPastEmploymentRecords = 2;
  candidate.employmentHistory = [
    { id: 'employment-current', isCurrent: true, isFresher: false },
    { id: 'past-1', isCurrent: false, employerName: 'First Employer' },
  ];

  assert.ok(
    getCandidateProgress(candidate).pending.some(
      (item) => item.key === 'employment-past-required' && item.label.includes('2 past employers'),
    ),
  );

  candidate.employmentHistory.push({
    id: 'past-2',
    isCurrent: false,
    employerName: 'Second Employer',
  });
  assert.ok(
    !getCandidateProgress(candidate).pending.some(
      (item) => item.key === 'employment-past-required',
    ),
  );
});

test('Fresher selection bypasses employer requirements only when enabled', () => {
  const candidate = candidateWithAddress();
  candidate.client.candidateFormConfig.sections.employment = { enabled: true };
  candidate.client.candidateFormConfig.minPastEmploymentRecords = 2;
  candidate.client.candidateFormConfig.fresherOptionEnabled = true;
  candidate.employmentHistory = [
    { id: 'employment-current', isCurrent: true, isFresher: true },
  ];

  assert.ok(
    !getCandidateProgress(candidate).pending.some(
      (item) => item.key === 'employment-past-required',
    ),
  );

  candidate.client.candidateFormConfig.fresherOptionEnabled = false;
  assert.ok(
    getCandidateProgress(candidate).pending.some(
      (item) => item.key === 'employment-past-required',
    ),
  );
});

test('hiding past employment removes its minimum-record requirement', () => {
  const candidate = candidateWithAddress();
  candidate.client.candidateFormConfig.sections.employment = { enabled: true };
  candidate.client.candidateFormConfig.pastEmploymentEnabled = false;
  candidate.client.candidateFormConfig.fresherOptionEnabled = false;
  candidate.client.candidateFormConfig.minPastEmploymentRecords = 2;
  candidate.employmentHistory = [
    { id: 'employment-current', isCurrent: true, isFresher: false },
  ];

  assert.ok(
    !getCandidateProgress(candidate).pending.some(
      (item) => item.key === 'employment-past-required',
    ),
  );
});

test('requires dynamic employment fields and documents for each configured employer record', () => {
  const candidate = candidateWithAddress();
  const section = {
    id: 'employment_history',
    label: 'Employer details',
    repeatable: true,
    minItems: 1,
    maxItems: 3,
    fields: [
      { key: 'employer_name', label: 'Employer name', type: 'text', required: true },
      { key: 'job_title', label: 'Job title', type: 'text', required: true },
      { key: 'work_location_gps', label: 'Work location', type: 'gps', required: true },
    ],
    documents: [
      { code: 'EMPLOYMENT_PROOF', label: 'Employment proof', required: true },
    ],
  };
  candidate.client.candidateFormConfig.sections.employment = { enabled: true };
  candidate.client.candidateFormConfig.dynamicForms.EMPLOYMENT = {
    enabled: true,
    definition: { sections: [section] },
  };
  candidate.employmentHistory = [
    {
      id: 'employment-current',
      isCurrent: true,
      employer_name: 'Current employer',
      job_title: '',
    },
    {
      id: 'past-employer-1',
      isCurrent: false,
      employer_name: 'Previous employer',
      job_title: 'Analyst',
    },
  ];

  const pending = getCandidateProgress(candidate).pending;
  const pendingKeys = pending.map((item) => item.key);

  assert.ok(
    pendingKeys.includes('client-employment-field:employment_history:job_title:0'),
  );
  assert.ok(
    pendingKeys.includes('client-employment-field:employment_history:work_location_gps:0'),
  );
  assert.ok(
    pendingKeys.includes(
      'client-employment-document:CLIENT_EMPLOYMENT:employment_history:EMPLOYMENT_PROOF:employment-current',
    ),
  );
  assert.ok(
    pendingKeys.includes(
      'client-employment-document:CLIENT_EMPLOYMENT:employment_history:EMPLOYMENT_PROOF:past-employer-1',
    ),
  );
});

test('matches uploaded dynamic employment documents to the saved current employer ID', () => {
  const candidate = candidateWithAddress();
  candidate.client.candidateFormConfig.sections.employment = { enabled: true };
  candidate.client.candidateFormConfig.dynamicForms.EMPLOYMENT = {
    enabled: true,
    definition: {
      sections: [
        {
          id: 'employment_history',
          repeatable: true,
          fields: [{ key: 'employer_name', label: 'Employer name', type: 'text', required: true }],
          documents: [{ code: 'OFFER_LETTER', label: 'Offer Letter', required: true }],
        },
      ],
    },
  };
  candidate.employmentHistory = [
    { id: 'current-employer-record', isCurrent: true, employer_name: 'Current employer' },
  ];
  candidate.documents.push({
    documentType: 'OTHER',
    documentNumber: 'current-employer-record',
    documentRequirementCode: 'CLIENT_EMPLOYMENT:employment_history:OFFER_LETTER',
  });

  const pendingKeys = getCandidateProgress(candidate).pending.map((item) => item.key);

  assert.ok(
    !pendingKeys.includes(
      'client-employment-document:CLIENT_EMPLOYMENT:employment_history:OFFER_LETTER:current-employer-record',
    ),
  );
});

test('dynamic employment form respects hidden current and past employer settings', () => {
  const candidate = candidateWithAddress();
  candidate.client.candidateFormConfig.sections.employment = { enabled: true };
  candidate.client.candidateFormConfig.currentEmploymentEnabled = false;
  candidate.client.candidateFormConfig.pastEmploymentEnabled = true;
  candidate.client.candidateFormConfig.dynamicForms.EMPLOYMENT = {
    enabled: true,
    definition: {
      sections: [
        {
          id: 'employment_history',
          repeatable: true,
          minItems: 1,
          maxItems: 3,
          fields: [
            { key: 'employer_name', label: 'Employer name', type: 'text', required: true },
          ],
          documents: [],
        },
      ],
    },
  };
  candidate.employmentHistory = [
    { id: 'employment-current', isCurrent: true, employer_name: '' },
    { id: 'past-employer-1', isCurrent: false, employer_name: 'Visible employer' },
  ];

  const pendingKeys = getCandidateProgress(candidate).pending.map((item) => item.key);

  assert.ok(
    !pendingKeys.includes('client-employment-field:employment_history:employer_name:0'),
  );
});

test('requires client-configured police verification fields and uploads per address record', () => {
  const candidate = candidateWithAddress();
  candidate.bgvCases = [{ checks: [{ type: 'POLICE' }] }];
  const section = {
    id: 'police_verification',
    label: 'Police verification address',
    repeatable: true,
    minItems: 1,
    maxItems: 3,
    fields: [
      { key: 'police_address', label: 'Address', type: 'textarea', required: true },
      { key: 'police_station', label: 'Police station', type: 'text', required: true },
      { key: 'district', label: 'District', type: 'text', required: true },
      { key: 'duration_from', label: 'Duration from', type: 'date', required: true },
      { key: 'duration_to', label: 'Duration to', type: 'date', required: true },
    ],
    documents: [
      { code: 'ADDRESS_PROOF', label: 'Address proof', required: true, acceptedTypes: ['PDF'] },
    ],
  };
  candidate.client.candidateFormConfig.dynamicForms.POLICE = {
    enabled: true,
    definition: { sections: [section] },
  };
  candidate.policeVerificationHistory = [
    {
      id: 'police-address-1',
      police_address: '10 Main Street',
      police_station: '',
      district: 'Central',
      duration_from: '2022-01-01',
      duration_to: '2021-12-31',
    },
    {
      id: 'police-address-2',
      police_address: '20 Park Road',
      police_station: 'Central Station',
      district: 'Central',
      duration_from: '2020-01-01',
      duration_to: '2021-01-01',
    },
  ];

  const pending = getCandidateProgress(candidate).pending;
  const pendingKeys = pending.map((item) => item.key);

  assert.ok(
    pendingKeys.includes(
      'client-police-field:POLICE:police_verification:police_station:0',
    ),
  );
  assert.ok(
    pendingKeys.includes(
      'client-police-duration:POLICE:police_verification:police-address-1',
    ),
  );
  assert.ok(
    pendingKeys.includes(
      'client-police-document:CLIENT_POLICE:POLICE:police_verification:ADDRESS_PROOF:police-address-1',
    ),
  );
  assert.ok(
    pendingKeys.includes(
      'client-police-document:CLIENT_POLICE:POLICE:police_verification:ADDRESS_PROOF:police-address-2',
    ),
  );

  candidate.policeVerificationHistory[0].police_station = 'Central Station';
  candidate.policeVerificationHistory[0].duration_to = '2023-01-01';
  candidate.documents.push(
    {
      documentType: 'OTHER',
      documentNumber: 'police-address-1',
      documentRequirementCode:
        'CLIENT_POLICE:POLICE:police_verification:ADDRESS_PROOF',
    },
    {
      documentType: 'OTHER',
      documentNumber: 'police-address-2',
      documentRequirementCode:
        'CLIENT_POLICE:POLICE:police_verification:ADDRESS_PROOF',
    },
  );
  const completedPendingKeys = getCandidateProgress(candidate).pending.map((item) => item.key);

  assert.ok(
    !completedPendingKeys.some((key) => key.startsWith('client-police-')),
  );
});

test('does not show police requirements when the case selected other checks', () => {
  const candidate = candidateWithAddress();
  candidate.client.candidateFormConfig.dynamicForms.POLICE = {
    enabled: true,
    definition: {
      sections: [
        {
          id: 'police_verification',
          label: 'Police verification address',
          repeatable: true,
          minItems: 1,
          fields: [
            { key: 'police_address', label: 'Address', type: 'textarea', required: true },
          ],
          documents: [],
        },
      ],
    },
  };
  candidate.bgvCases = [
    {
      checks: [{ type: 'EMPLOYMENT' }],
      formConfigSnapshot: null,
      formSubmission: { status: 'DRAFT' },
    },
  ];

  const pending = getCandidateProgress(candidate).pending;

  assert.ok(!pending.some((item) => item.key.startsWith('client-police-')));
});

test('resolves a selected police check to the configured police form alias', () => {
  const candidate = candidateWithAddress();
  candidate.client.candidateFormConfig.dynamicForms.POLICE = {
    enabled: true,
    definition: {
      sections: [
        {
          id: 'police_verification',
          label: 'Police verification',
          repeatable: true,
          minItems: 1,
          fields: [],
          documents: [],
        },
      ],
    },
  };
  candidate.bgvCases = [{ checks: [{ type: 'POLICE_VERIFICATION' }] }];

  const pending = getCandidateProgress(candidate).pending;

  assert.ok(
    pending.some(
      (item) => item.key === 'client-police-section:POLICE:police_verification',
    ),
  );
});

test('requires dynamic police documents for each saved address record', () => {
  const candidate = candidateWithAddress();
  const caseId = 'police-case';
  const requirementCode = 'POLICE:POLICE_STARTER:police_verification:ADDRESS_PROOF';
  const section = {
    id: 'police_verification',
    label: 'Police verification address',
    repeatable: true,
    minItems: 1,
    maxItems: 3,
    fields: [
      { key: 'police_address', label: 'Address', type: 'textarea', required: true },
      { key: 'police_station', label: 'Police station', type: 'text', required: true },
      { key: 'district', label: 'District', type: 'text', required: true },
      { key: 'duration_from', label: 'Duration from', type: 'date', required: true },
      { key: 'duration_to', label: 'Duration to', type: 'date', required: true },
    ],
    documents: [
      { code: 'ADDRESS_PROOF', label: 'Address proof', required: true },
    ],
  };
  candidate.documents.push({
    caseId,
    documentType: 'OTHER',
    documentNumber: 'police-address-1',
    documentRequirementCode: requirementCode,
  });
  candidate.bgvCases = [
    {
      id: caseId,
      status: 'IN_PROGRESS',
      checks: [{ type: 'POLICE_VERIFICATION', documents: [] }],
      formConfigSnapshot: {
        forms: [
          {
            formKey: 'POLICE_POLICE_STARTER',
            checkType: 'POLICE',
            templateCode: 'POLICE_STARTER',
            definition: { sections: [section] },
          },
        ],
      },
      formSubmission: {
        responses: {
          POLICE_POLICE_STARTER: {
            police_verification: [
              {
                __recordId: 'police-address-1',
                police_address: '10 Main Street',
                police_station: 'Central Station',
                district: 'Central',
                duration_from: '2022-01-01',
                duration_to: '2023-01-01',
              },
              {
                __recordId: 'police-address-2',
                police_address: '20 Park Road',
                police_station: 'West Station',
                district: 'West',
                duration_from: '2024-01-01',
                duration_to: '2023-12-31',
              },
            ],
          },
        },
      },
    },
  ];

  const pending = getCandidateProgress(candidate).pending;

  assert.ok(
    !pending.some(
      (item) =>
        item.key === `dynamic-document:${requirementCode}:police-address-1`,
    ),
  );
  assert.ok(
    pending.some(
      (item) =>
        item.key === `dynamic-document:${requirementCode}:police-address-2` &&
        item.documentNumber === 'police-address-2',
    ),
  );
});

test('uses snapshot police fields and documents without adding duplicate client-form requirements', () => {
  const candidate = candidateWithAddress();
  const section = {
    id: 'police_verification',
    label: 'Police verification address',
    repeatable: true,
    minItems: 1,
    maxItems: 3,
    fields: [{ key: 'police_address', label: 'Address', type: 'text', required: true }],
    documents: [{ code: 'ADDRESS_PROOF', label: 'Address proof', required: true }],
  };
  candidate.client.candidateFormConfig.dynamicForms.POLICE = {
    enabled: true,
    templateId: 'police-template',
    definition: { sections: [section] },
  };
  candidate.bgvCases = [
    {
      id: 'police-case',
      status: 'IN_PROGRESS',
      checks: [{ type: 'POLICE', documents: [] }],
      formConfigSnapshot: {
        forms: [
          {
            checkType: 'POLICE',
            templateCode: 'POLICE_STARTER',
            formKey: 'POLICE:POLICE_STARTER',
            definition: { sections: [section] },
          },
        ],
      },
      formSubmission: {
        responses: {
          'POLICE:POLICE_STARTER': {
            police_verification: [{ __recordId: 'police-address-1', police_address: '' }],
          },
        },
      },
    },
  ];

  const pending = getCandidateProgress(candidate).pending;

  assert.ok(pending.some((item) => item.key.startsWith('dynamic-field:POLICE:POLICE_STARTER:')));
  assert.ok(
    pending.some((item) => item.key ===
      'dynamic-document:POLICE:POLICE_STARTER:police_verification:ADDRESS_PROOF:police-address-1'),
  );
  assert.ok(!pending.some((item) => item.key.startsWith('client-police-')));
});

test('uses saved candidate profile data and client uploads to satisfy snapshot requirements', () => {
  const candidate = candidateWithAddress({
    current_address_line: '12 Main Road',
    current_city: 'Pune',
    current_state: 'Maharashtra',
    current_postal_code: '411001',
    residence_type: 'Owned',
    permanent_same_as_current: 'Yes',
  });
  candidate.educationHistory = [
    {
      id: 'education-1',
      institution_name: 'Example College',
      qualification: 'Graduate',
      start_date: '2018-06-01',
      completion_date: '2021-05-31',
    },
  ];
  candidate.employmentHistory = [
    {
      id: 'employment-1',
      employer_name: 'Example Company',
      job_title: 'Analyst',
      employment_start_date: '2021-06-01',
      currently_employed: 'Yes',
    },
  ];
  candidate.policeVerificationHistory = [
    { id: 'police-1', police_address: '12 Main Road, Pune' },
  ];
  candidate.consents = [
    { consentType: 'BGV_CONSENT', consentGiven: true, revokedAt: null },
  ];
  candidate.documents.push(
    {
      documentType: 'ADDRESS_PROOF',
      documentCategory: 'ADDRESS',
      documentNumber: 'ADDRESS_VERIFICATION:current',
      documentRequirementCode: null,
    },
    {
      documentType: 'OTHER',
      documentCategory: 'EDUCATION',
      documentNumber: 'education-1',
      documentRequirementCode: 'CLIENT_EDUCATION:education_history:EDUCATION_CERTIFICATE',
    },
    {
      documentType: 'OTHER',
      documentCategory: 'EMPLOYMENT',
      documentNumber: 'employment-1',
      documentRequirementCode: 'CLIENT_EMPLOYMENT:employment_history:OFFER_LETTER',
    },
  );
  candidate.bgvCases = [
    {
      id: 'case-1',
      status: 'IN_PROGRESS',
      checks: [],
      formConfigSnapshot: {
        forms: [
          {
            checkType: 'ADDRESS',
            templateCode: 'ADDRESS_STARTER',
            formKey: 'ADDRESS:ADDRESS_STARTER',
            definition: {
              sections: [
                {
                  id: 'address_details',
                  fields: [
                    { key: 'current_address_line', label: 'Current address', type: 'text', required: true },
                    { key: 'current_city', label: 'City', type: 'text', required: true },
                    { key: 'current_state', label: 'State', type: 'text', required: true },
                    { key: 'current_postal_code', label: 'Postal code', type: 'text', required: true },
                    { key: 'residence_type', label: 'Residence type', type: 'text', required: true },
                    { key: 'permanent_same_as_current', label: 'Same address', type: 'text', required: true },
                  ],
                  documents: [
                    { code: 'CURRENT_ADDRESS_PROOF', label: 'Current address proof', required: true },
                  ],
                },
              ],
            },
          },
          {
            checkType: 'EDUCATION',
            templateCode: 'EDUCATION_STARTER',
            formKey: 'EDUCATION:EDUCATION_STARTER',
            definition: {
              sections: [
                {
                  id: 'education_history',
                  label: 'Education history',
                  repeatable: true,
                  minItems: 1,
                  fields: [
                    { key: 'institution_name', label: 'Institution', type: 'text', required: true },
                    { key: 'qualification', label: 'Qualification', type: 'text', required: true },
                    { key: 'start_date', label: 'Start date', type: 'date', required: true },
                    { key: 'completion_date', label: 'Completion date', type: 'date', required: true },
                  ],
                  documents: [
                    { code: 'EDUCATION_CERTIFICATE', label: 'Certificate', required: true },
                  ],
                },
              ],
            },
          },
          {
            checkType: 'EMPLOYMENT',
            templateCode: 'EMPLOYMENT_STARTER',
            formKey: 'EMPLOYMENT:EMPLOYMENT_STARTER',
            definition: {
              sections: [
                {
                  id: 'employment_history',
                  label: 'Employment history',
                  repeatable: true,
                  minItems: 1,
                  fields: [
                    { key: 'employer_name', label: 'Employer', type: 'text', required: true },
                    { key: 'job_title', label: 'Job title', type: 'text', required: true },
                    { key: 'employment_start_date', label: 'Start date', type: 'date', required: true },
                    { key: 'currently_employed', label: 'Current employer', type: 'text', required: true },
                  ],
                  documents: [{ code: 'OFFER_LETTER', label: 'Offer Letter', required: true }],
                },
              ],
            },
          },
          {
            checkType: 'POLICE',
            templateCode: 'POLICE_STARTER',
            formKey: 'POLICE:POLICE_STARTER',
            definition: {
              sections: [
                {
                  id: 'police_verification',
                  label: 'Police verification address',
                  repeatable: true,
                  minItems: 1,
                  fields: [
                    { key: 'police_address', label: 'Police address', type: 'text', required: true },
                  ],
                },
              ],
            },
          },
        ],
      },
      formSubmission: { responses: {} },
    },
  ];

  assert.deepEqual(getCandidateProgress(candidate).pending, []);
});

