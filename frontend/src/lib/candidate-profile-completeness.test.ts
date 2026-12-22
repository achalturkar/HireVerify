import { describe, expect, it } from 'vitest';
import { CANDIDATE_IDENTITY_FIELDS, DEFAULT_CANDIDATE_FORM_CONFIG } from '../types/client';
import type { CandidateFormConfig } from '../types/client';
import type { Candidate } from '../types/candidate';
import { getCandidateProfileCompleteness } from './candidate-profile-completeness';

const createCandidate = (overrides: Partial<Candidate> = {}): Candidate => ({
  id: 'candidate-id',
  companyId: 'company-id',
  clientId: 'client-id',
  candidateCode: 'CAND-001',
  fullName: 'Alex Candidate',
  firstName: 'Alex',
  middleName: null,
  lastName: 'Candidate',
  email: 'alex@example.com',
  phone: null,
  status: 'PENDING',
  createdById: null,
  updatedById: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...overrides,
});

const createConfig = (): CandidateFormConfig => structuredClone(DEFAULT_CANDIDATE_FORM_CONFIG);

describe('getCandidateProfileCompleteness', () => {
  it('excludes disabled sections and fields and counts spouse details only when applicable', () => {
    const config = createConfig();
    config.sections.education.enabled = false;
    config.sections.employment.enabled = false;
    config.sections.address.enabled = false;
    config.sections.reference.enabled = false;
    config.sections.family.enabled = true;
    config.sections.identity.enabled = true;
    for (const { key } of CANDIDATE_IDENTITY_FIELDS) config[key].enabled = false;
    config.aadhaarNumber.enabled = true;

    const sections = getCandidateProfileCompleteness(
      createCandidate({
        maritalStatus: 'SINGLE',
        fatherName: 'Father',
        aadhaarNumber: '1234',
      }),
      config,
    );

    expect(sections.map(({ label }) => label)).toEqual(['Personal', 'Family', 'Identity']);
    expect(sections.find(({ label }) => label === 'Family')).toMatchObject({
      filled: 2,
      total: 4,
    });
    expect(sections.find(({ label }) => label === 'Identity')).toMatchObject({
      filled: 1,
      total: 1,
    });
  });

  it('uses configured dynamic education and address fields and respects visibility conditions', () => {
    const config = createConfig();
    config.sections.family.enabled = false;
    config.sections.identity.enabled = false;
    config.sections.employment.enabled = false;
    config.dynamicForms.EDUCATION = {
      enabled: true,
      templateId: null,
      definition: {
        sections: [
          {
            id: 'education_history',
            label: 'Education',
            fields: [
              { key: 'qualification', label: 'Qualification', type: 'text', required: true },
              { key: 'institution', label: 'Institution', type: 'text', required: true },
            ],
          },
        ],
      },
    };
    config.dynamicForms.ADDRESS = {
      enabled: true,
      templateId: null,
      definition: {
        sections: [
          {
            id: 'address_details',
            label: 'Address',
            fields: [
              { key: 'current_city', label: 'Current city', type: 'text', required: true },
              {
                key: 'permanent_city',
                label: 'Permanent city',
                type: 'text',
                required: true,
                visibleWhen: { field: 'permanent_same_as_current', equals: 'No' },
              },
              { key: 'permanent_line', label: 'Permanent address', type: 'text', required: true },
            ],
          },
        ],
      },
    };

    const sections = getCandidateProfileCompleteness(
      createCandidate({
        educationHistory: [
          {
            qualification: 'Graduate',
            courseName: null,
            institutionName: '',
            universityName: null,
            yearOfPassing: null,
            gradeOrPercentage: null,
          },
        ],
        addressDetails: {
          current_city: 'Pune',
          permanent_city: '',
          permanent_same_as_current: 'Yes',
        },
      }),
      config,
    );

    expect(sections.find(({ label }) => label === 'Education')).toMatchObject({
      filled: 1,
      total: 2,
    });
    expect(sections.find(({ label }) => label === 'Addresses')).toMatchObject({
      filled: 1,
      total: 1,
    });
  });

  it('omits employment completeness when the candidate selected the enabled fresher option', () => {
    const config = createConfig();
    config.sections.family.enabled = false;
    config.sections.identity.enabled = false;
    config.sections.education.enabled = false;
    config.sections.address.enabled = false;
    config.sections.employment.enabled = true;

    const sections = getCandidateProfileCompleteness(
      createCandidate({
        employmentHistory: [
          {
            id: 'current',
            isCurrent: true,
            isFresher: true,
            employerName: null,
            employeeId: null,
            designation: null,
            department: null,
            employmentType: null,
            startDate: null,
            endDate: null,
            workLocation: null,
          },
        ],
      }),
      config,
    );

    expect(sections.map(({ label }) => label)).toEqual(['Personal']);
  });

  it('includes configured reference and police form fields for enabled tabs', () => {
    const config = createConfig();
    config.sections.family.enabled = false;
    config.sections.identity.enabled = false;
    config.sections.education.enabled = false;
    config.sections.employment.enabled = false;
    config.sections.address.enabled = false;
    config.sections.reference.enabled = true;
    config.sections.policeVerification.enabled = true;
    config.dynamicForms.REFERENCE = {
      enabled: true,
      templateId: null,
      definition: {
        sections: [
          {
            id: 'professional_references',
            label: 'Professional references',
            repeatable: true,
            minItems: 1,
            fields: [
              { key: 'name', label: 'Reference name', type: 'text', required: true },
              { key: 'organization', label: 'Company', type: 'text', required: true },
            ],
          },
        ],
      },
    };
    config.dynamicForms.POLICE = {
      enabled: true,
      templateId: null,
      definition: {
        sections: [
          {
            id: 'police_address',
            label: 'Police address',
            fields: [
              { key: 'police_address', label: 'Address', type: 'text', required: true },
              { key: 'police_station', label: 'Police station', type: 'text', required: true },
            ],
          },
        ],
      },
    };

    const sections = getCandidateProfileCompleteness(
      createCandidate({
        referenceChecks: [
          {
            id: 'reference-1',
            name: 'Rita',
            relationship: null,
            designation: null,
            organization: '',
            email: null,
            phone: null,
            workingPeriodFrom: null,
            workingPeriodTo: null,
            candidateDesignation: null,
            candidateDepartment: null,
            linkedInProfile: null,
          },
        ],
        policeVerificationHistory: [{ police_address: 'North Avenue' }],
      }),
      config,
    );

    expect(sections.find(({ label }) => label === 'Reference')).toMatchObject({
      filled: 1,
      total: 2,
    });
    expect(sections.find(({ label }) => label === 'Police verification')).toMatchObject({
      filled: 1,
      total: 2,
    });
  });

  it('uses submitted dynamic check responses when a case form snapshot exists', () => {
    const config = createConfig();
    config.sections.family.enabled = false;
    config.sections.identity.enabled = false;
    config.sections.education.enabled = false;
    config.sections.employment.enabled = false;
    config.sections.address.enabled = false;

    const sections = getCandidateProfileCompleteness(
      createCandidate({
        candidateDynamicForm: {
          caseId: 'case-1',
          forms: [
            {
              checkType: 'CIBIL',
              templateName: 'Credit verification',
              formKey: 'CIBIL:v1',
              definition: {
                sections: [
                  {
                    id: 'credit_details',
                    label: 'Credit details',
                    fields: [
                      { key: 'account_number', label: 'Account number', type: 'text', required: true },
                      { key: 'bank_name', label: 'Bank name', type: 'text', required: true },
                    ],
                  },
                ],
              },
            },
          ],
          responses: {
            'CIBIL:v1': {
              credit_details: { account_number: '12345', bank_name: '' },
            },
          },
        },
      }),
      config,
    );

    expect(sections.find(({ label }) => label === 'CIBIL')).toMatchObject({
      filled: 1,
      total: 2,
    });
  });
});
