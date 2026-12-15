import { expect, it } from 'vitest';
import type { Candidate, CandidateDynamicFormSubmission } from '@/src/types/candidate';
import { createCandidateFormPreviewResponses } from './candidate-form-response-mapper';

const field = (key: string) => ({ key, label: key, type: 'text' as const, required: false });

const forms: CandidateDynamicFormSubmission['forms'] = [
  {
    checkType: 'POLICE',
    templateName: 'Police verification',
    formKey: 'POLICE:POLICE_STARTER',
    definition: {
      sections: [
        {
          id: 'police_verification',
          label: 'Police verification',
          repeatable: true,
          fields: [field('police_address'), field('police_station')],
        },
      ],
    },
  },
  {
    checkType: 'ADDRESS',
    templateName: 'Address',
    formKey: 'ADDRESS:ADDRESS_STARTER',
    definition: {
      sections: [
        {
          id: 'address_details',
          label: 'Address details',
          fields: [field('current_address_line'), field('current_city')],
        },
      ],
    },
  },
  {
    checkType: 'EDUCATION',
    templateName: 'Education',
    formKey: 'EDUCATION:EDUCATION_STARTER',
    definition: {
      sections: [
        {
          id: 'education_history',
          label: 'Education history',
          repeatable: true,
          fields: [field('qualification'), field('institution_name')],
        },
      ],
    },
  },
];

it('uses legacy form keys and candidate records to fill saved form previews', () => {
  const candidate = {
    candidateDynamicForm: {
      caseId: 'case-id',
      forms,
      responses: {
        POLICE_POLICE_STARTER: {
          police_verification: [{ police_address: 'Saved police address' }],
        },
      },
    },
    policeVerificationHistory: [
      { id: 'police-1', police_address: 'Candidate police address', police_station: 'Central' },
    ],
    addressDetails: { current_address_line: '12 Main Road', current_city: 'Pune' },
    educationHistory: [
      {
        id: 'education-1',
        qualification: 'Bachelors',
        courseName: null,
        institutionName: 'Example College',
        universityName: null,
        yearOfPassing: null,
        gradeOrPercentage: null,
      },
    ],
  } satisfies Partial<Candidate>;

  const responses = createCandidateFormPreviewResponses(candidate);

  expect(
    responses['POLICE:POLICE_STARTER'].police_verification,
  ).toEqual([
    {
      police_address: 'Saved police address',
      police_station: 'Central',
    },
  ]);
  expect(responses['ADDRESS:ADDRESS_STARTER'].address_details).toEqual({
    current_address_line: '12 Main Road',
    current_city: 'Pune',
  });
  expect(responses['EDUCATION:EDUCATION_STARTER'].education_history).toEqual([
    {
      qualification: 'Bachelors',
      institution_name: 'Example College',
    },
  ]);
});
