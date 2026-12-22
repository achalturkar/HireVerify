import { describe, expect, it } from 'vitest';
import {
  candidateDocumentCategory,
  candidateDocumentDisplayName,
  candidateDocumentReviewClass,
  candidateDocumentReviewLabel,
  isDocumentRejected,
  isDocumentVerified,
} from './candidate-document-display';
import type { CandidateCustomForm } from '../types/client';
import type { CandidateDynamicFormSubmission } from '../types/candidate';

const customForms: CandidateCustomForm[] = [
  {
    id: 'bgv',
    name: 'Background verification',
    category: 'BGV',
    enabled: true,
    required: true,
    fileName: 'bgv.pdf',
  },
  {
    id: 'pcc',
    name: 'Police clearance',
    category: 'POLICE_VERIFICATION',
    enabled: true,
    required: true,
    fileName: 'pcc.pdf',
  },
];
const candidate = {
  client: { candidateFormConfig: { customForms } },
  educationHistory: [{ id: 'education-1', qualification: 'Bachelor of Commerce' }],
  employmentHistory: [{ id: 'employer-1', employerName: 'Acme Services' }],
};

describe('candidate document display', () => {
  it('uses persisted categories and dynamic requirement codes for document filters', () => {
    expect(
      candidateDocumentCategory({
        documentType: 'AADHAAR',
        documentCategory: 'ADDRESS',
      }),
    ).toBe('address');
    expect(
      candidateDocumentCategory({
        documentType: 'OTHER',
        documentRequirementCode: 'CLIENT_EDUCATION:education_history:MARKSHEET',
      }),
    ).toBe('education');
  });

  it('recognizes education record links and unnumbered configured address proofs', () => {
    const candidateWithAddressProof = {
      ...candidate,
      client: {
        candidateFormConfig: {
          customForms,
          address: {
            documents: [{ type: 'AADHAAR', enabled: true, required: true }],
          },
        },
      },
    };

    expect(
      candidateDocumentCategory(
        { documentType: 'OTHER', documentNumber: 'education-1' },
        candidate,
      ),
    ).toBe('education');
    expect(
      candidateDocumentCategory(
        { documentType: 'AADHAAR' },
        candidateWithAddressProof,
      ),
    ).toBe('address');
    expect(
      candidateDocumentCategory(
        { documentType: 'AADHAAR', documentNumber: '123456789012' },
        candidateWithAddressProof,
      ),
    ).toBe('identity');
  });

  it('uses configured names for BGV and PCC form uploads', () => {
    expect(
      candidateDocumentDisplayName(
        { documentType: 'OTHER', documentNumber: 'CUSTOM_FORM:bgv' },
        candidate,
      ),
    ).toBe('BGV form');
    expect(
      candidateDocumentDisplayName(
        { documentType: 'OTHER', documentNumber: 'CUSTOM_FORM:pcc' },
        candidate,
      ),
    ).toBe('PCC form');
    expect(candidateDocumentDisplayName({ documentType: 'OTHER' }, candidate)).toBe(
      'Other document',
    );
  });

  it('labels supporting documents by verification check', () => {
    expect(
      candidateDocumentDisplayName(
        { documentType: 'OTHER', documentNumber: 'CHECK_SUPPORTING:CIBIL' },
        candidate,
      ),
    ).toBe('CIBIL supporting document');
    expect(
      candidateDocumentDisplayName(
        { documentType: 'OTHER', documentNumber: 'CHECK_SUPPORTING:REFERENCE' },
        candidate,
      ),
    ).toBe('Reference check supporting document');
  });

  it('adds the employer or qualification to related documents', () => {
    expect(
      candidateDocumentDisplayName(
        { documentType: 'SALARY_SLIP', documentNumber: 'employer-1' },
        candidate,
      ),
    ).toBe('Salary slip — Acme Services');
    expect(
      candidateDocumentDisplayName(
        { documentType: 'EDUCATION_CERTIFICATE', documentNumber: 'education-1' },
        candidate,
      ),
    ).toBe('Education certificate — Bachelor of Commerce');
  });

  it('uses configured employment and education names for dynamic uploads', () => {
    const dynamicForms = {
      EDUCATION: {
        enabled: true,
        templateId: null,
        definition: {
          sections: [
            {
              id: 'education_history',
              fields: [],
              documents: [
                {
                  code: 'MARKSHEET',
                  label: 'Marksheet',
                  required: true,
                  acceptedTypes: ['PDF'],
                },
              ],
            },
          ],
        },
      },
      EMPLOYMENT: {
        enabled: true,
        templateId: null,
        definition: {
          sections: [
            {
              id: 'employment_history',
              fields: [],
              documents: [
                {
                  code: 'OFFER_LETTER',
                  label: 'Offer Letter',
                  required: true,
                  acceptedTypes: ['PDF'],
                },
                {
                  code: 'RELIEVING_LETTER',
                  label: 'Relieving Letter',
                  required: false,
                  acceptedTypes: ['PDF'],
                },
              ],
            },
          ],
        },
      },
    } as const;
    const candidateWithDynamicForms = {
      ...candidate,
      client: { candidateFormConfig: { customForms, dynamicForms } },
    };

    expect(
      candidateDocumentDisplayName(
        {
          documentType: 'OTHER',
          documentNumber: 'employer-1',
          documentRequirementCode:
            'CLIENT_EMPLOYMENT:employment_history:RELIEVING_LETTER',
        },
        candidateWithDynamicForms,
      ),
    ).toBe('Relieving Letter');
    expect(
      candidateDocumentDisplayName(
        {
          documentType: 'OTHER',
          documentNumber: 'education-1',
          documentRequirementCode: 'CLIENT_EDUCATION:education_history:MARKSHEET',
        },
        candidateWithDynamicForms,
      ),
    ).toBe('Bachelor of Commerce Marksheet');
  });

  it('uses the case form definition to label dynamic police documents', () => {
    const candidateDynamicForm: CandidateDynamicFormSubmission = {
      caseId: 'case-1',
      forms: [
        {
          checkType: 'POLICE_VERIFICATION',
          templateName: 'Police verification',
          formKey: 'POLICE_VERIFICATION:police-template',
          definition: {
            sections: [
              {
                id: 'police_address',
                label: 'Police address',
                fields: [],
                documents: [
                  {
                    code: 'POLICE_REPORT',
                    label: 'Police report',
                    required: true,
                    acceptedTypes: ['PDF'],
                  },
                ],
              },
            ],
          },
        },
      ],
      responses: {},
    };
    const candidateWithCaseForm = {
      ...candidate,
      candidateDynamicForm,
    };

    expect(
      candidateDocumentDisplayName(
        {
          documentType: 'OTHER',
          documentNumber: 'police-row-1',
          documentRequirementCode:
            'POLICE_VERIFICATION:police-template:police_address:POLICE_REPORT',
        },
        candidateWithCaseForm,
      ),
    ).toBe('Police report');
  });

  it('distinguishes an uploaded file from its review status', () => {
    expect(isDocumentRejected('REJECTED')).toBe(true);
    expect(isDocumentRejected('VERIFIED')).toBe(false);
    expect(isDocumentVerified('VERIFIED')).toBe(true);
    expect(isDocumentVerified('NOT_VERIFIED')).toBe(false);
    expect(isDocumentVerified('REQUIRES_REVIEW')).toBe(false);
    expect(candidateDocumentReviewLabel('PENDING')).toBe('Uploaded');
    expect(candidateDocumentReviewLabel('VERIFIED')).toBe('Verified');
    expect(candidateDocumentReviewClass('PENDING')).toContain('text-emerald');
    expect(candidateDocumentReviewClass('REJECTED')).toContain('text-rose');
  });
});
