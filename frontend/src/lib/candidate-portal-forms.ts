import {
  CANDIDATE_ADDRESS_DOCUMENT_TYPES,
  CANDIDATE_EDUCATION_DOCUMENT_TYPES,
  CANDIDATE_EMPLOYMENT_DOCUMENT_TYPES,
  CANDIDATE_IDENTITY_FIELDS,
} from '../types/client';
import type { CandidateCustomForm, CandidateFormConfig } from '@/src/types/client';

const FORM_CHECKS: Record<CandidateCustomForm['category'], readonly string[]> = {
  BGV: [],
  IDENTITY: [
    'IDENTITY',
    'IDENTITY_VERIFICATION',
    'PAN',
    'AADHAAR',
    'UAN',
    'PASSPORT',
    'DRIVING_LICENSE',
    'VOTER_ID',
    'DOCUMENT',
    'DOCUMENT_FORGERY',
  ],
  EDUCATION: ['EDUCATION', 'EDUCATION_VERIFICATION'],
  EMPLOYMENT: ['EMPLOYMENT', 'EMPLOYMENT_VERIFICATION', 'UAN'],
  POLICE_VERIFICATION: ['POLICE', 'POLICE_VERIFICATION', 'POLICE_RECORD', 'COURT'],
  REFERENCE: ['REFERENCE', 'REFERENCE_CHECK'],
  COURT: ['COURT', 'COURT_CHECK'],
  CIBIL: ['CIBIL', 'CREDIT', 'CREDIT_CHECK'],
  WORLD: ['WORLD', 'WORLD_CHECK', 'GLOBAL_DATABASE'],
  SOCIAL_MEDIA: ['SOCIAL_MEDIA', 'SOCIAL_MEDIA_CHECK'],
  OTHER_CHECKS: [],
  OTHER: [],
};

const FORM_CATEGORY_SECTIONS: Partial<
  Record<CandidateCustomForm['category'], keyof CandidateFormConfig['sections']>
> = {
  BGV: 'bgv',
  IDENTITY: 'identity',
  EDUCATION: 'education',
  EMPLOYMENT: 'employment',
  POLICE_VERIFICATION: 'policeVerification',
  REFERENCE: 'reference',
  COURT: 'court',
  CIBIL: 'cibil',
  WORLD: 'world',
  SOCIAL_MEDIA: 'socialMedia',
  OTHER_CHECKS: 'otherChecks',
};

const STANDARD_FORM_CHECKS = new Set([...Object.values(FORM_CHECKS).flat(), 'CIBIL']);

type CandidateFormDocument = {
  documentNumber?: string | null;
  documentRequirementCode?: string | null;
};

export function isCandidateFormCategoryRequested(
  category: CandidateCustomForm['category'],
  selectedCheckTypes?: readonly string[] | null,
): boolean {
  if (selectedCheckTypes == null) return true;
  if (category === 'OTHER_CHECKS') {
    return selectedCheckTypes.some((checkType) => !STANDARD_FORM_CHECKS.has(checkType));
  }
  const checkTypes = FORM_CHECKS[category];
  return (
    checkTypes.length === 0 || selectedCheckTypes.some((checkType) => checkTypes.includes(checkType))
  );
}

export function getCandidateAccessibleCustomForms(
  forms: CandidateCustomForm[],
  config: CandidateFormConfig,
  selectedCheckTypes?: readonly string[] | null,
): CandidateCustomForm[] {
  return forms.filter((form) => {
    if (!form.enabled) return false;
    if (
      form.category !== 'POLICE_VERIFICATION' &&
      !isCandidateFormCategoryRequested(form.category, selectedCheckTypes)
    ) {
      return false;
    }

    const section = FORM_CATEGORY_SECTIONS[form.category];
    if (section && form.category !== 'POLICE_VERIFICATION' && !config.sections[section].enabled) {
      return false;
    }
    if (
      form.category === 'IDENTITY' &&
      !CANDIDATE_IDENTITY_FIELDS.some(({ key }) => config[key]?.enabled !== false)
    ) {
      return false;
    }
    return true;
  });
}

export function candidatePortalFileUrl(
  fileUrl: string,
  apiBase = process.env.NEXT_PUBLIC_API ?? '',
): string {
  if (/^https?:\/\//i.test(fileUrl)) return fileUrl;
  const fileOrigin = apiBase.replace(/\/api\/v1\/?$/, '');
  return `${fileOrigin}${fileUrl}`;
}

export function getDisplayableCustomForms(
  category: CandidateCustomForm['category'],
  configuredForms: CandidateCustomForm[],
): CandidateCustomForm[] {
  return configuredForms.filter((form) => form.category === category);
}

export function candidateDynamicDocumentLabel(
  document: { documentRequirementCode?: string | null },
  dynamicForms: CandidateFormConfig['dynamicForms'] | null | undefined,
): string | undefined {
  const [prefix, ...parts] = (document.documentRequirementCode ?? '').split(':');
  const checkTypeByPrefix: Record<string, string> = {
    CLIENT_EDUCATION: 'EDUCATION',
    CLIENT_EMPLOYMENT: 'EMPLOYMENT',
    CLIENT_REFERENCE: 'REFERENCE',
  };
  const checkType = prefix === 'CLIENT_POLICE' ? parts.shift() : checkTypeByPrefix[prefix];
  const sectionId = parts.shift();
  const documentCode = parts.join(':');
  if (!checkType || !sectionId || !documentCode) return undefined;

  const section = dynamicForms?.[checkType]?.definition?.sections?.find(
    (item) => item.id === sectionId,
  );
  return section?.documents?.find((item) => item.code === documentCode)?.label;
}

export function candidateDocumentTypeLabel(
  document: CandidateFormDocument & { documentType: string },
  configuredForms: CandidateCustomForm[],
  dynamicForms?: CandidateFormConfig['dynamicForms'],
): string {
  const dynamicDocumentLabel = candidateDynamicDocumentLabel(document, dynamicForms);
  if (dynamicDocumentLabel) return dynamicDocumentLabel;

  const dynamicDocumentCategories: Record<string, string> = {
    CLIENT_EDUCATION: 'Education document',
    CLIENT_EMPLOYMENT: 'Employment document',
    CLIENT_POLICE: 'Police verification document',
    CLIENT_REFERENCE: 'Reference document',
  };
  const requirementCategory = document.documentRequirementCode?.split(':', 1)[0];
  if (requirementCategory && dynamicDocumentCategories[requirementCategory]) {
    return dynamicDocumentCategories[requirementCategory];
  }

  const addressVerificationLocation = document.documentNumber?.startsWith('ADDRESS_VERIFICATION:')
    ? document.documentNumber.slice('ADDRESS_VERIFICATION:'.length)
    : null;
  const addressLocationLabel =
    addressVerificationLocation === 'current'
      ? 'current address'
      : addressVerificationLocation === 'permanent'
        ? 'permanent address'
        : null;

  const supportingCategory = document.documentNumber?.startsWith('CHECK_SUPPORTING:')
    ? document.documentNumber.slice('CHECK_SUPPORTING:'.length)
    : null;
  const supportingCategoryLabels: Record<string, string> = {
    IDENTITY: 'Identity supporting document',
    BGV: 'BGV supporting document',
    POLICE_VERIFICATION: 'Police verification supporting document',
    REFERENCE: 'Reference check supporting document',
    COURT: 'Court check supporting document',
    CIBIL: 'CIBIL supporting document',
    WORLD: 'World check supporting document',
    SOCIAL_MEDIA: 'Social media supporting document',
    OTHER_CHECKS: 'Other check supporting document',
  };
  if (supportingCategory && supportingCategoryLabels[supportingCategory]) {
    return supportingCategoryLabels[supportingCategory];
  }
  if (addressLocationLabel) {
    const typeLabel =
      CANDIDATE_ADDRESS_DOCUMENT_TYPES.find((item) => item.type === document.documentType)?.label ??
      document.documentType
        .replaceAll('_', ' ')
        .toLowerCase()
        .replace(/^\w/, (letter) => letter.toUpperCase());
    return `${typeLabel} — ${addressLocationLabel}`;
  }

  const formId = document.documentNumber?.startsWith('CUSTOM_FORM:')
    ? document.documentNumber.slice('CUSTOM_FORM:'.length)
    : null;
  const form = formId ? configuredForms.find((item) => item.id === formId) : null;
  if (!form) {
    const configuredDocument = [
      ...CANDIDATE_ADDRESS_DOCUMENT_TYPES,
      ...CANDIDATE_EDUCATION_DOCUMENT_TYPES,
      ...CANDIDATE_EMPLOYMENT_DOCUMENT_TYPES,
    ].find((item) => item.type === document.documentType);
    return (
      configuredDocument?.label ??
      document.documentType
        .replaceAll('_', ' ')
        .toLowerCase()
        .replace(/^\w/, (letter) => letter.toUpperCase())
    );
  }
  if (form.category === 'BGV') return 'BGV form';
  if (form.category === 'POLICE_VERIFICATION') return 'PCC form';
  return `${form.name} form`;
}
