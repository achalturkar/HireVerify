import { candidateDocumentTypeLabel } from './candidate-portal-forms';
import type { CandidateCustomForm, CandidateFormConfig } from '../types/client';
import type { CandidateDynamicFormSubmission } from '../types/candidate';

type DocumentRecord = {
  documentType: string;
  documentNumber?: string | null;
  documentRequirementCode?: string | null;
};

type CandidateDocumentFormConfig = {
  customForms?: CandidateCustomForm[];
  dynamicForms?: CandidateFormConfig['dynamicForms'];
};

type CandidateDocumentContext = {
  client?: { candidateFormConfig?: CandidateDocumentFormConfig | null } | null;
  subclient?: { candidateFormConfig?: CandidateDocumentFormConfig | null } | null;
  educationHistory?: unknown;
  employmentHistory?: unknown;
  highestQualification?: unknown;
  currentEmployer?: unknown;
  candidateDynamicForm?: CandidateDynamicFormSubmission | null;
};

function records(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value)
    ? value.filter(
        (item): item is Record<string, unknown> =>
          Boolean(item) && typeof item === 'object' && !Array.isArray(item),
      )
    : [];
}

function configuredForms(candidate: CandidateDocumentContext): CandidateCustomForm[] {
  return (
    candidate.subclient?.candidateFormConfig?.customForms ??
    candidate.client?.candidateFormConfig?.customForms ??
    []
  );
}

function configuredDynamicForms(
  candidate: CandidateDocumentContext,
): CandidateFormConfig['dynamicForms'] | undefined {
  return (
    candidate.subclient?.candidateFormConfig?.dynamicForms ??
    candidate.client?.candidateFormConfig?.dynamicForms
  );
}

function caseDynamicDocumentLabel(
  document: DocumentRecord,
  candidate: CandidateDocumentContext,
): string | undefined {
  const requirementCode = document.documentRequirementCode;
  if (!requirementCode) return undefined;
  for (const form of candidate.candidateDynamicForm?.forms ?? []) {
    const templateCode = form.formKey.slice(form.checkType.length + 1);
    for (const section of form.definition.sections) {
      if (section.enabled === false) continue;
      const match = section.documents?.find(
        (item) =>
          item.enabled !== false &&
          `${form.checkType}:${templateCode}:${section.id}:${item.code}` === requirementCode,
      );
      if (match) return match.label;
    }
  }
  return undefined;
}

export function candidateDocumentDisplayName(
  document: DocumentRecord,
  candidate: CandidateDocumentContext,
): string {
  const caseDynamicLabel = caseDynamicDocumentLabel(document, candidate);
  const documentTypeLabel =
    caseDynamicLabel ??
    candidateDocumentTypeLabel(document, configuredForms(candidate), configuredDynamicForms(candidate));

  const supportingCategory = document.documentNumber?.startsWith('CHECK_SUPPORTING:')
    ? document.documentNumber.slice('CHECK_SUPPORTING:'.length)
    : null;
  const supportingCategoryLabels: Record<string, string> = {
    IDENTITY: 'Identity',
    BGV: 'BGV',
    POLICE_VERIFICATION: 'Police verification',
    REFERENCE: 'Reference check',
    COURT: 'Court check',
    CIBIL: 'CIBIL',
    WORLD: 'World check',
    SOCIAL_MEDIA: 'Social media',
    OTHER_CHECKS: 'Other checks',
  };
  if (supportingCategory && supportingCategoryLabels[supportingCategory]) {
    return `${supportingCategoryLabels[supportingCategory]} supporting document`;
  }

  const customFormLabel = document.documentNumber?.startsWith('CUSTOM_FORM:')
    ? candidateDocumentTypeLabel(
        document,
        configuredForms(candidate),
        configuredDynamicForms(candidate),
      )
    : null;
  if (customFormLabel && customFormLabel !== 'Other') return customFormLabel;

  if (document.documentRequirementCode?.startsWith('CLIENT_EDUCATION:')) {
    const educationRecord = records(candidate.educationHistory).find(
      (record) => record.id === document.documentNumber,
    );
    const courseType =
      educationRecord?.qualification ??
      educationRecord?.courseType ??
      educationRecord?.course_type ??
      candidate.highestQualification;
    return courseType ? `${String(courseType)} ${documentTypeLabel}` : documentTypeLabel;
  }
  if (
    document.documentType === 'OTHER' &&
    !caseDynamicLabel &&
    !document.documentRequirementCode?.startsWith('CLIENT_')
  ) {
    return 'Other document';
  }
  if (document.documentType === 'EDUCATION_CERTIFICATE') {
    const educationRecord =
      records(candidate.educationHistory).find((record) => record.id === document.documentNumber) ??
      (records(candidate.educationHistory).length === 1
        ? records(candidate.educationHistory)[0]
        : null);
    const qualification = educationRecord?.qualification || candidate.highestQualification;
    return qualification ? `${documentTypeLabel} — ${String(qualification)}` : documentTypeLabel;
  }

  const employerRecord = records(candidate.employmentHistory).find(
    (record) => record.id === document.documentNumber,
  );
  const employerName =
    employerRecord?.employerName ||
    (document.documentNumber === 'employment-current' ? candidate.currentEmployer : null);
  const employmentDocumentTypes = new Set([
    'SALARY_SLIP',
    'FORM_16',
    'EXPERIENCE_LETTER',
    'RELIEVING_LETTER',
    'OFFER_LETTER',
    'APPOINTMENT_LETTER',
    'INCREMENT_LETTER',
    'PROMOTION_LETTER',
    'PF_STATEMENT',
    'EMPLOYMENT_CONTRACT',
    'RESIGNATION_ACCEPTANCE',
    'FULL_FINAL_SETTLEMENT',
    'INTERNSHIP_EXPERIENCE_LETTER',
    'INTERNSHIP_OFFER_LETTER',
    'ARTICLESHIP_DOCUMENT',
    'FREELANCER_INVOICE',
    'CONTRACT_COMPLETION_LETTER',
    'TERMINATION_LETTER',
  ]);
  if (employerName && employmentDocumentTypes.has(document.documentType)) {
    return `${documentTypeLabel} — ${String(employerName)}`;
  }
  return documentTypeLabel;
}

export function candidateDocumentReviewLabel(status: string): string {
  const normalized = status.toUpperCase();
  if (normalized === 'PENDING' || normalized === 'REVIEW_PENDING') return 'Uploaded';
  return status
    .replaceAll('_', ' ')
    .toLowerCase()
    .replace(/^\w/, (letter) => letter.toUpperCase());
}

export function candidateDocumentReviewClass(status: string): string {
  const normalized = status.toUpperCase();
  if (normalized === 'PENDING' || normalized === 'REVIEW_PENDING')
    return 'bg-emerald-50 text-emerald-700';
  if (normalized === 'REQUIRES_REVIEW') return 'bg-amber-50 text-amber-800';
  if (/(REJECT|FAIL|INVALID)/.test(normalized)) return 'bg-rose-50 text-rose-700';
  if (/(VERIFIED|APPROVED|ACCEPTED|COMPLETED)/.test(normalized))
    return 'bg-emerald-50 text-emerald-700';
  return 'bg-[var(--surface-muted)] text-[var(--muted)]';
}

export function isDocumentRejected(status: string): boolean {
  return /(REJECT|FAIL|INVALID)/.test(status.toUpperCase());
}
