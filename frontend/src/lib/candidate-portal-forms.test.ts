import { describe, expect, it } from 'vitest';
import {
  candidateDynamicDocumentLabel,
  candidateDocumentTypeLabel,
  candidatePortalFileUrl,
  getCandidateAccessibleCustomForms,
  getDisplayableCustomForms,
} from './candidate-portal-forms';
import { DEFAULT_CANDIDATE_FORM_CONFIG } from '../types/client';

const forms = [
  {
    id: 'bgv-required',
    name: 'BGV form',
    category: 'BGV',
    enabled: false,
    required: true,
    fileName: 'bgv.pdf',
  },
  {
    id: 'bgv-optional',
    name: 'Optional BGV form',
    category: 'BGV',
    enabled: true,
    required: false,
    fileName: 'optional.pdf',
  },
  {
    id: 'identity',
    name: 'Identity form',
    category: 'IDENTITY',
    enabled: true,
    required: false,
    fileName: 'identity.pdf',
  },
] as const;

describe('displayable custom forms', () => {
  it('hides BGV forms when the client disables the BGV portal section', () => {
    const config = {
      ...DEFAULT_CANDIDATE_FORM_CONFIG,
      sections: {
        ...DEFAULT_CANDIDATE_FORM_CONFIG.sections,
        bgv: { enabled: false },
      },
    };

    expect(
      getCandidateAccessibleCustomForms(
        [{ ...forms[1] }],
        config,
        null,
      ),
    ).toEqual([]);
  });

  it('hides police verification forms when the client disables the police portal section', () => {
    const config = {
      ...DEFAULT_CANDIDATE_FORM_CONFIG,
      sections: {
        ...DEFAULT_CANDIDATE_FORM_CONFIG.sections,
        policeVerification: { enabled: false },
      },
    };

    expect(
      getCandidateAccessibleCustomForms(
        [{ ...forms[1], id: 'police-form', category: 'POLICE_VERIFICATION' as const }],
        config,
        null,
      ),
    ).toEqual([]);
  });

  it('shows police verification forms when enabled for the portal', () => {
    const config = {
      ...DEFAULT_CANDIDATE_FORM_CONFIG,
      sections: {
        ...DEFAULT_CANDIDATE_FORM_CONFIG.sections,
        policeVerification: { enabled: true },
      },
    };

    expect(
      getCandidateAccessibleCustomForms(
        [{ ...forms[1], id: 'police-form', category: 'POLICE_VERIFICATION' as const }],
        config,
        null,
      ).map((form) => form.id),
    ).toEqual(['police-form']);
  });

  it('only exposes enabled forms for checks selected on the candidate case', () => {
    const configuredForms = [
      { ...forms[1], category: 'CIBIL' as const },
      { ...forms[1], id: 'court', category: 'COURT' as const },
      { ...forms[1], id: 'disabled', category: 'CIBIL' as const, enabled: false },
    ];

    expect(
      getCandidateAccessibleCustomForms(
        configuredForms,
        DEFAULT_CANDIDATE_FORM_CONFIG,
        ['CIBIL'],
      ).map((form) => form.id),
    ).toEqual(['bgv-optional']);
  });

  it('keeps configured forms available when no case check list exists', () => {
    const configuredForms = [
      { ...forms[1], category: 'CIBIL' as const },
      { ...forms[1], id: 'court', category: 'COURT' as const },
    ];

    expect(
      getCandidateAccessibleCustomForms(
        configuredForms,
        DEFAULT_CANDIDATE_FORM_CONFIG,
        null,
      ).map((form) => form.id),
    ).toEqual(['bgv-optional', 'court']);
  });

  it('labels uploaded custom forms by category instead of OTHER', () => {
    expect(
      candidateDocumentTypeLabel(
        { documentType: 'OTHER', documentNumber: 'CUSTOM_FORM:bgv-required' },
        [...forms],
      ),
    ).toBe('BGV form');
    expect(
      candidateDocumentTypeLabel(
        { documentType: 'OTHER', documentNumber: 'CUSTOM_FORM:police-form' },
        [
          {
            id: 'police-form',
            name: 'Police clearance',
            category: 'POLICE_VERIFICATION',
            enabled: true,
            required: false,
            fileName: 'pcc.pdf',
          },
        ],
      ),
    ).toBe('PCC form');
  });

  it('uses readable labels for expanded candidate document types', () => {
    expect(candidateDocumentTypeLabel({ documentType: 'GAS_BILL' }, [])).toBe('Gas bill');
    expect(
      candidateDocumentTypeLabel(
        { documentType: 'AADHAAR', documentNumber: 'ADDRESS_VERIFICATION:current' },
        [],
      ),
    ).toBe('Aadhaar card (address proof) — current address');
    expect(
      candidateDocumentTypeLabel(
        { documentType: 'ELECTRICITY_BILL', documentNumber: 'ADDRESS_VERIFICATION:permanent' },
        [],
      ),
    ).toBe('Electricity bill — permanent address');
    expect(candidateDocumentTypeLabel({ documentType: 'ARTICLESHIP_DOCUMENT' }, [])).toBe(
      'Articleship document',
    );
    expect(candidateDocumentTypeLabel({ documentType: 'CONSOLIDATED_MARKSHEET' }, [])).toBe(
      'Consolidated marksheet',
    );
    expect(
      candidateDocumentTypeLabel(
        { documentType: 'OTHER', documentNumber: 'CHECK_SUPPORTING:CIBIL' },
        [],
      ),
    ).toBe('CIBIL supporting document');
  });

  it('labels dynamic uploads by their configured form category', () => {
    expect(
      candidateDocumentTypeLabel(
        {
          documentType: 'OTHER',
          documentRequirementCode: 'CLIENT_EDUCATION:education:certificate',
        },
        [],
      ),
    ).toBe('Education document');
    expect(
      candidateDocumentTypeLabel(
        {
          documentType: 'OTHER',
          documentRequirementCode: 'CLIENT_EMPLOYMENT:current:proof',
        },
        [],
      ),
    ).toBe('Employment document');
    expect(
      candidateDocumentTypeLabel(
        {
          documentType: 'OTHER',
          documentRequirementCode: 'CLIENT_POLICE:police:address:proof',
        },
        [],
      ),
    ).toBe('Police verification document');
  });

  it('uses the configured name for dynamic employment documents', () => {
    const dynamicForms = {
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

    expect(
      candidateDynamicDocumentLabel(
        {
          documentRequirementCode:
            'CLIENT_EMPLOYMENT:employment_history:RELIEVING_LETTER',
        },
        dynamicForms,
      ),
    ).toBe('Relieving Letter');
    expect(
      candidateDocumentTypeLabel(
        {
          documentType: 'OTHER',
          documentRequirementCode: 'CLIENT_EMPLOYMENT:employment_history:OFFER_LETTER',
        },
        [],
        dynamicForms,
      ),
    ).toBe('Offer Letter');
  });

  it('resolves uploaded document URLs against the API origin', () => {
    expect(candidatePortalFileUrl('/uploads/candidate-form.pdf', '/api/v1')).toBe(
      '/uploads/candidate-form.pdf',
    );
    expect(
      candidatePortalFileUrl('/uploads/candidate-form.pdf', 'https://api.example.test/api/v1'),
    ).toBe('https://api.example.test/uploads/candidate-form.pdf');
    expect(candidatePortalFileUrl('https://files.example.test/candidate-form.pdf')).toBe(
      'https://files.example.test/candidate-form.pdf',
    );
  });

  it('shows all configured BGV forms, including disabled forms', () => {
    const result = getDisplayableCustomForms('BGV', [...forms]);

    expect(result.map((form) => form.id)).toEqual(['bgv-required', 'bgv-optional']);
  });

  it('shows all configured police verification forms', () => {
    const policeForm = {
      id: 'police-form',
      name: 'Police clearance form',
      category: 'POLICE_VERIFICATION',
      enabled: false,
      required: true,
      fileName: 'police.pdf',
    } as const;

    const result = getDisplayableCustomForms('POLICE_VERIFICATION', [policeForm]);

    expect(result.map((form) => form.id)).toEqual(['police-form']);
  });
});
