'use client';

import { useRef, useState } from 'react';
import Image from 'next/image';
import {
  BriefcaseBusiness,
  Check,
  Download,
  FileCheck,
  FileText,
  GraduationCap,
  Hash,
  LayoutDashboard,
  Lock,
  MapPin,
  ShieldCheck,
  Upload,
  UserRound,
  Users,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import {
  CANDIDATE_ADDRESS_DOCUMENT_TYPES,
  CANDIDATE_EDUCATION_DOCUMENT_TYPES,
  CANDIDATE_EMPLOYMENT_DOCUMENT_TYPES,
  DEFAULT_CANDIDATE_FORM_CONFIG,
} from '@/src/types/client';
import type { CandidateCustomForm, CandidateFormConfig } from '@/src/types/client';
import type {
  Candidate,
  CandidateEducationRecord,
  CandidateEmploymentRecord,
  CandidateReferenceCheck,
} from '@/src/types/candidate';
import type { CandidateFormResponses, CandidateFormUpdate } from '@/src/lib/api/candidates';
import type {
  CandidateDynamicDocument,
  CandidateDynamicField,
  CandidateDynamicSection,
} from '@/src/types/bgv';
import type { CandidateDynamicFormSubmission } from '@/src/types/candidate';
import {
  candidatePortalFileUrl,
  getCandidateAccessibleCustomForms,
  isCandidateFormCategoryRequested,
} from '@/src/lib/candidate-portal-forms';
import {
  candidateDocumentDisplayName,
  candidateDocumentReviewClass,
  candidateDocumentReviewLabel,
} from '@/src/lib/candidate-document-display';
import { createCandidateFormPreviewResponses } from '@/src/lib/candidate-form-response-mapper';
import { formatCandidateName } from '@/src/lib/candidate-name';
import { resolveLogoUrl } from '@/src/lib/logo';

type PreviewDocument = {
  id: string;
  verificationId?: string | null;
  caseId?: string | null;
  documentRequirementCode?: string | null;
  documentType: string;
  documentCategory?: 'EMPLOYMENT' | 'ADDRESS' | 'EDUCATION' | null;
  documentNumber?: string | null;
  fileName: string;
  fileUrl: string;
  verificationStatus: string;
  uploadedAt: string;
};

type PreviewCandidate = Candidate & {
  company?: { name: string; logoUrl?: string | null; primaryColor?: string | null } | null;
  documents?: PreviewDocument[];
};
type CandidateDocumentUploadOptions = {
  documentType: string;
  documentNumber?: string;
  documentRequirementCode?: string;
  documentCategory?: 'EMPLOYMENT' | 'ADDRESS' | 'EDUCATION';
  customFormId?: string;
};
type CandidateDocumentOption = CandidateDocumentUploadOptions & { value: string; label: string };
const editableFieldKeys = [
  'fullName',
  'email',
  'phone',
  'dateOfBirth',
  'gender',
  'candidateNotes',
  'fatherName',
  'motherName',
  'maritalStatus',
  'spouseName',
  'childrenCount',
  'aadhaarNumber',
  'panNumber',
  'uanNumber',
  'passportNumber',
  'drivingLicenseNumber',
  'voterIdNumber',
  'currentAddress',
  'permanentAddress',
  'highestQualification',
  'courseName',
  'institutionName',
  'universityName',
  'yearOfPassing',
  'gradeOrPercentage',
  'employeeId',
  'employeeDesignation',
  'employeeDepartment',
  'employmentType',
  'joiningDate',
  'workLocation',
  'currentEmployer',
  'employerHrName',
  'employerHrPhone',
  'employerHrEmail',
] as const satisfies readonly (keyof Candidate)[];
type EditableFieldKey = (typeof editableFieldKeys)[number];
type CandidateFormDraft = Record<EditableFieldKey, string>;

export type CandidatePortalPreviewTab =
  | 'overview'
  | 'details'
  | 'family'
  | 'identity'
  | 'address'
  | 'bgv'
  | 'reference'
  | 'court'
  | 'cibil'
  | 'world'
  | 'socialMedia'
  | 'education'
  | 'employment'
  | 'police'
  | 'other'
  | 'documents'
  | 'consent';
type PreviewTab = CandidatePortalPreviewTab;
type LegacyClientFormType = 'EDUCATION' | 'EMPLOYMENT' | 'REFERENCE';
const ADDRESS_VERIFICATION_DOCUMENT_PREFIX = 'ADDRESS_VERIFICATION:';
const ADDRESS_FORM_DOCUMENT_PREFIX = 'CANDIDATE_ADDRESS_FORM:';
const addressFormDocumentNumber = (code: string) =>
  code === 'CURRENT_ADDRESS_PROOF'
    ? `${ADDRESS_VERIFICATION_DOCUMENT_PREFIX}current`
    : code === 'PERMANENT_ADDRESS_PROOF'
      ? `${ADDRESS_VERIFICATION_DOCUMENT_PREFIX}permanent`
      : `${ADDRESS_FORM_DOCUMENT_PREFIX}${code}`;

const IDENTITY_FIELDS = [
  { key: 'aadhaarNumber', label: 'Aadhaar number', documentType: 'AADHAAR' },
  { key: 'panNumber', label: 'PAN', documentType: 'PAN' },
  { key: 'uanNumber', label: 'UAN (EPFO)', documentType: 'UAN' },
  { key: 'passportNumber', label: 'Passport number', documentType: 'PASSPORT' },
  { key: 'drivingLicenseNumber', label: 'Driving licence number', documentType: 'DRIVING_LICENSE' },
  { key: 'voterIdNumber', label: 'Voter ID', documentType: 'VOTER_ID' },
] as const;

const allTabs: { key: PreviewTab; label: string; icon: LucideIcon }[] = [
  { key: 'overview', label: 'Overview', icon: LayoutDashboard },
  { key: 'details', label: 'Details', icon: UserRound },
  { key: 'family', label: 'Family', icon: Users },
  { key: 'identity', label: 'ID numbers', icon: Hash },
  { key: 'address', label: 'Address', icon: MapPin },
  { key: 'bgv', label: 'BGV forms', icon: FileText },
  { key: 'reference', label: 'Reference', icon: Users },
  { key: 'court', label: 'Court check', icon: ShieldCheck },
  { key: 'cibil', label: 'CIBIL', icon: FileCheck },
  { key: 'world', label: 'World check', icon: ShieldCheck },
  { key: 'socialMedia', label: 'Social media', icon: FileText },
  { key: 'education', label: 'Qualification', icon: GraduationCap },
  { key: 'employment', label: 'Employment', icon: BriefcaseBusiness },
  { key: 'police', label: 'Police verification', icon: ShieldCheck },
  { key: 'other', label: 'Other checks', icon: FileCheck },
  { key: 'documents', label: 'Documents', icon: FileCheck },
  { key: 'consent', label: 'Review & submit', icon: ShieldCheck },
];

function isFilled(value: unknown): boolean {
  if (value === null || value === undefined) return false;
  if (Array.isArray(value)) return value.length > 0;
  return String(value).trim() !== '';
}

function displayValue(value: unknown): string {
  if (!isFilled(value)) return '';
  if (Array.isArray(value))
    return value.map((item) => String(item).replaceAll('_', ' ')).join(', ');
  const text = String(value);
  const date = /^(\d{4})-(\d{2})-(\d{2})/.exec(text);
  if (date) return `${date[3]}/${date[2]}/${date[1]}`;
  if (
    [
      'MALE',
      'FEMALE',
      'NON_BINARY',
      'OTHER',
      'SINGLE',
      'MARRIED',
      'DIVORCED',
      'WIDOWED',
      'SEPARATED',
    ].includes(text)
  ) {
    return text
      .replaceAll('_', ' ')
      .toLowerCase()
      .replace(/^\w/, (letter) => letter.toUpperCase());
  }
  return text;
}

function ReadonlyField({
  label,
  value,
  required,
  wide = false,
  editing = false,
  type = 'text',
  onChange,
}: {
  label: string;
  value: unknown;
  required?: boolean;
  wide?: boolean;
  editing?: boolean;
  type?: 'text' | 'email' | 'date' | 'number' | 'textarea';
  onChange?: (value: string) => void;
}) {
  return (
    <div className={wide ? 'sm:col-span-2' : undefined}>
      <label className="mb-1.5 block text-sm font-medium text-slate-700">
        {label}
        {required && (
          <span className="ml-1 text-red-600" aria-hidden="true">
            *
          </span>
        )}
      </label>
      {editing ? (
        type === 'textarea' ? (
          <textarea
            value={String(value ?? '')}
            onChange={(event) => onChange?.(event.target.value)}
            rows={3}
            className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800"
          />
        ) : (
          <input
            type={type}
            value={type === 'date' ? String(value ?? '').slice(0, 10) : String(value ?? '')}
            onChange={(event) => onChange?.(event.target.value)}
            className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800"
          />
        )
      ) : (
        <div className="min-h-11 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-800">
          {isFilled(value) ? (
            <span className="whitespace-pre-wrap break-words">{displayValue(value)}</span>
          ) : (
            <span className="text-slate-400">Not provided</span>
          )}
        </div>
      )}
    </div>
  );
}

function DynamicFormField({
  field,
  value,
  editing,
  onChange,
}: {
  field: CandidateDynamicField;
  value: unknown;
  editing: boolean;
  onChange: (value: unknown) => void;
}) {
  const inputClass =
    'min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800';
  return (
    <div>
      <label className="mb-1.5 block text-sm font-medium text-slate-700">
        {field.label}
        {field.required && (
          <span className="ml-1 text-red-600" aria-hidden="true">
            *
          </span>
        )}
      </label>
      {editing && field.type === 'checkbox' ? (
        <label className="flex min-h-11 items-center gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={value === true}
            onChange={(event) => onChange(event.target.checked)}
            className="h-4 w-4 rounded border-slate-300"
          />
          {field.placeholder || field.label}
        </label>
      ) : editing && field.type === 'select' ? (
        <select
          value={String(value ?? '')}
          onChange={(event) => onChange(event.target.value)}
          className={inputClass}
        >
          <option value="">Select an option</option>
          {(field.options ?? []).map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      ) : editing && field.type === 'textarea' ? (
        <textarea
          value={String(value ?? '')}
          onChange={(event) => onChange(event.target.value)}
          rows={3}
          className={inputClass}
          placeholder={field.placeholder}
        />
      ) : editing && field.type === 'gps' ? (
        <div className="grid gap-2 sm:grid-cols-3">
          {(['latitude', 'longitude', 'accuracy'] as const).map((coordinate) => {
            const location =
              value && typeof value === 'object'
                ? (value as Record<string, unknown>)
                : {};
            return (
              <label key={coordinate} className="text-xs text-slate-500">
                {coordinate === 'accuracy' ? 'Accuracy (m)' : coordinate}
                <input
                  type="number"
                  step="any"
                  value={String(location[coordinate] ?? '')}
                  onChange={(event) =>
                    onChange({
                      ...location,
                      [coordinate]: event.target.value === '' ? '' : Number(event.target.value),
                    })
                  }
                  className={`${inputClass} mt-1`}
                />
              </label>
            );
          })}
        </div>
      ) : editing ? (
        <input
          type={
            field.type === 'email' || field.type === 'date' || field.type === 'number'
              ? field.type
              : field.type === 'phone'
                ? 'tel'
                : 'text'
          }
          value={String(value ?? '')}
          onChange={(event) =>
            onChange(field.type === 'number' && event.target.value ? Number(event.target.value) : event.target.value)
          }
          className={inputClass}
          placeholder={field.placeholder}
        />
      ) : (
        <div className="min-h-11 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-800">
          {field.type === 'checkbox' && typeof value === 'boolean'
            ? value
              ? 'Yes'
              : 'No'
            : field.type === 'gps' && isRecord(value)
              ? `${String(value.latitude ?? '')}, ${String(value.longitude ?? '')} (±${String(value.accuracy ?? '')} m)`
              : displayValue(value) || 'Not provided'}
        </div>
      )}
    </div>
  );
}

const createDraft = (candidate: PreviewCandidate): CandidateFormDraft =>
  Object.fromEntries(
    editableFieldKeys.map((key) => [key, String(candidate[key] ?? '')]),
  ) as CandidateFormDraft;

const createEducationHistory = (candidate: PreviewCandidate): CandidateEducationRecord[] => {
  if (candidate.educationHistory?.length) {
    return candidate.educationHistory.map((record, index) => ({
      ...record,
      id: record.id || `education-${index + 1}`,
    }));
  }
  if (
    ![
      candidate.highestQualification,
      candidate.courseName,
      candidate.institutionName,
      candidate.universityName,
      candidate.yearOfPassing,
      candidate.gradeOrPercentage,
    ].some(isFilled)
  )
    return [];
  return [
    {
      id: 'legacy-education',
      qualification: candidate.highestQualification ?? null,
      courseName: candidate.courseName ?? null,
      institutionName: candidate.institutionName ?? null,
      universityName: candidate.universityName ?? null,
      yearOfPassing: candidate.yearOfPassing ?? null,
      gradeOrPercentage: candidate.gradeOrPercentage ?? null,
    },
  ];
};

const createEmploymentHistory = (candidate: PreviewCandidate): CandidateEmploymentRecord[] => {
  const savedRecords = candidate.employmentHistory ?? [];
  const current = savedRecords.find((record) => record.isCurrent);
  const currentRecord: CandidateEmploymentRecord = {
    ...current,
    id: current?.id || 'employment-current',
    isCurrent: true,
    isFresher: current?.isFresher === true,
    employerName: current?.employerName ?? candidate.currentEmployer ?? null,
    employeeId: current?.employeeId ?? candidate.employeeId ?? null,
    designation: current?.designation ?? candidate.employeeDesignation ?? null,
    department: current?.department ?? candidate.employeeDepartment ?? null,
    employmentType: current?.employmentType ?? candidate.employmentType ?? null,
    startDate: current?.startDate ?? candidate.joiningDate ?? null,
    endDate: null,
    workLocation: current?.workLocation ?? candidate.workLocation ?? null,
    employerHrName: current?.employerHrName ?? candidate.employerHrName ?? null,
    employerHrPhone: current?.employerHrPhone ?? candidate.employerHrPhone ?? null,
    employerHrEmail: current?.employerHrEmail ?? candidate.employerHrEmail ?? null,
  };
  return [
    currentRecord,
    ...savedRecords
      .filter((record) => !record.isCurrent)
      .map((record, index) => ({ ...record, id: record.id || `employment-${index + 1}` })),
  ];
};

const createReferenceChecks = (candidate: PreviewCandidate): CandidateReferenceCheck[] =>
  (candidate.referenceChecks ?? []).map((reference, index) => ({
    ...reference,
    id: reference.id || `reference-${index + 1}`,
  }));
const newRecordId = (prefix: string) =>
  `${prefix}-${typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`}`;
const POLICE_FORM_TYPES = new Set(['POLICE', 'POLICE_VERIFICATION', 'POLICE_RECORD']);
const isPoliceForm = (form: CandidateDynamicFormSubmission['forms'][number]) =>
  POLICE_FORM_TYPES.has(form.checkType.toUpperCase());
const dynamicFormTabFor = (checkType: string): PreviewTab => {
  const type = checkType.toUpperCase();
  if (POLICE_FORM_TYPES.has(type)) return 'police';
  if (type.includes('PERSONAL')) return 'details';
  if (type.includes('FAMILY')) return 'family';
  if (
    type.includes('IDENTITY') ||
    ['AADHAAR', 'PAN', 'UAN', 'PASSPORT', 'DRIVING_LICENSE', 'VOTER_ID'].some((value) =>
      type.includes(value),
    )
  )
    return 'identity';
  if (type.includes('ADDRESS')) return 'address';
  if (type.includes('EDUCATION')) return 'education';
  if (type.includes('EMPLOYMENT')) return 'employment';
  if (type.includes('REFERENCE')) return 'reference';
  if (type.includes('COURT')) return 'court';
  if (type.includes('CIBIL') || type.includes('CREDIT')) return 'cibil';
  if (type.includes('WORLD') || type.includes('GLOBAL')) return 'world';
  if (type.includes('SOCIAL')) return 'socialMedia';
  if (type === 'BGV' || type.includes('BACKGROUND')) return 'bgv';
  return 'other';
};
const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);

const createPoliceFormResponses = (
  forms: CandidateDynamicFormSubmission['forms'],
  responses: CandidateFormResponses,
): CandidateFormResponses => {
  const next = { ...responses };
  forms.filter(isPoliceForm).forEach((form) => {
    const formResponse = { ...(next[form.formKey] ?? {}) };
    form.definition.sections
      .filter((section) => section.enabled !== false)
      .forEach((section) => {
        const current = formResponse[section.id];
        if (section.repeatable) {
          const records = Array.isArray(current) ? current.filter(isRecord) : [];
          const minimum = Math.max(
            section.minItems ?? 0,
            (section.documents ?? []).some((document) => document.enabled !== false) ? 1 : 0,
          );
          const normalized = records.map((record) =>
            typeof record.__recordId === 'string' &&
            /^[a-zA-Z0-9_-]{1,64}$/.test(record.__recordId)
              ? record
              : { ...record, __recordId: newRecordId('police-address') },
          );
          while (normalized.length < minimum)
            normalized.push({ __recordId: newRecordId('police-address') });
          formResponse[section.id] = normalized;
        } else {
          formResponse[section.id] = isRecord(current) ? current : {};
        }
      });
    next[form.formKey] = formResponse;
  });
  return next;
};

const createPoliceHistory = (candidate: PreviewCandidate): Record<string, unknown>[] => {
  const records = (candidate.policeVerificationHistory ?? []).map((record, index) => ({
    ...record,
    id:
      typeof record.id === 'string' && record.id
        ? record.id
        : `police-${index + 1}`,
  }));
  return records.length ? records : [{ id: newRecordId('police') }];
};
const updateRecordListValue = <T extends object>(
  records: T[],
  index: number,
  createRecord: (index: number) => T,
  key: string,
  value: unknown,
): T[] => {
  const updated = [...records];
  while (updated.length <= index) updated.push(createRecord(updated.length));
  updated[index] = Object.assign({}, updated[index], { [key]: value });
  return updated;
};

function PortalCard({
  icon: Icon,
  title,
  description,
  children,
}: {
  icon: LucideIcon;
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
      <div className="mb-5 flex items-start gap-3">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-slate-100 text-[#23477f]">
          <Icon size={18} aria-hidden="true" />
        </span>
        <div>
          <h2 className="text-base font-semibold text-slate-900">{title}</h2>
          {description && <p className="mt-0.5 text-sm text-slate-500">{description}</p>}
        </div>
      </div>
      {children}
    </section>
  );
}

function CandidateDocumentUploader({
  options,
  onUpload,
  accent,
  title,
  defaultValue,
  defaultDocumentNumber = '',
}: {
  options: CandidateDocumentOption[];
  onUpload: (file: File, options: CandidateDocumentUploadOptions) => Promise<void>;
  accent: string;
  title: string;
  defaultValue?: string;
  defaultDocumentNumber?: string;
}) {
  const [selectedValue, setSelectedValue] = useState(defaultValue ?? options[0]?.value ?? '');
  const [documentNumber, setDocumentNumber] = useState(defaultDocumentNumber);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const selectedOption = options.find((option) => option.value === selectedValue) ?? options[0];
  if (!selectedOption) return null;

  const submit = async () => {
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      await onUpload(file, {
        documentType: selectedOption.documentType,
        documentNumber:
          selectedOption.documentNumber ??
          (selectedOption.customFormId ? undefined : documentNumber.trim() || undefined),
        documentCategory: selectedOption.documentCategory,
        customFormId: selectedOption.customFormId,
      });
      setFile(null);
      setDocumentNumber(defaultDocumentNumber);
      if (fileInputRef.current) fileInputRef.current.value = '';
    } catch (uploadError) {
      setError(
        uploadError instanceof Error ? uploadError.message : 'Could not upload this document.',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
      <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {options.length > 1 && (
          <label className="text-xs font-medium text-slate-700">
            Document type
            <select
              value={selectedValue}
              onChange={(event) => setSelectedValue(event.target.value)}
              className="mt-1.5 block min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
            >
              {options.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        )}
        {!selectedOption.documentNumber && !selectedOption.customFormId && (
          <label className="text-xs font-medium text-slate-700">
            Link to a record (optional)
            <input
              value={documentNumber}
              onChange={(event) => setDocumentNumber(event.target.value)}
              maxLength={100}
              placeholder="e.g. employment-current or ADDRESS_VERIFICATION:current"
              className="mt-1.5 block min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
            />
          </label>
        )}
        <label className="text-xs font-medium text-slate-700 sm:col-span-2">
          File
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.doc,.docx,.jpg,.jpeg,.png"
            onChange={(event) => setFile(event.target.files?.[0] ?? null)}
            className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          />
        </label>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => void submit()}
          disabled={!file || busy}
          className="rounded-lg px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
          style={{ backgroundColor: accent }}
        >
          {busy ? 'Uploading…' : 'Upload document'}
        </button>
        <span className="text-xs text-slate-500">PDF, DOC, DOCX, JPG, or PNG · up to 10 MB</span>
      </div>
      {error && (
        <p role="alert" className="mt-3 text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

export default function CandidatePortalPreview({
  candidate,
  canEdit = false,
  initialTab = 'overview',
  hideNavigation = false,
  compact = false,
  onSave,
  onSaveDynamicResponses,
  onUploadDocument,
  onDeleteDocument,
}: {
  candidate: PreviewCandidate;
  canEdit?: boolean;
  initialTab?: CandidatePortalPreviewTab;
  hideNavigation?: boolean;
  compact?: boolean;
  onSave?: (
    payload: CandidateFormUpdate,
    dynamicResponses?: CandidateFormResponses,
  ) => Promise<void>;
  onSaveDynamicResponses?: (responses: CandidateFormResponses) => Promise<void>;
  onUploadDocument?: (file: File, options: CandidateDocumentUploadOptions) => Promise<void>;
  onDeleteDocument?: (documentId: string) => Promise<void>;
}) {
  const candidateDynamicForms = candidate.candidateDynamicForm?.forms ?? [];
  const policeSnapshotForms = candidateDynamicForms.filter(isPoliceForm);
  const snapshotFormsForTab = (tab: PreviewTab) =>
    candidateDynamicForms.filter((form) => dynamicFormTabFor(form.checkType) === tab);
  const hasSnapshotFormForTab = (tab: PreviewTab) => snapshotFormsForTab(tab).length > 0;
  const [activeTab, setActiveTab] = useState<PreviewTab>(initialTab);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [documentBusy, setDocumentBusy] = useState(false);
  const [documentError, setDocumentError] = useState('');
  const [downloadingDocumentId, setDownloadingDocumentId] = useState('');
  const [downloadError, setDownloadError] = useState('');
  const [dynamicUploadBusyKey, setDynamicUploadBusyKey] = useState('');
  const [draft, setDraft] = useState<CandidateFormDraft>(() => createDraft(candidate));
  const [educationHistory, setEducationHistory] = useState<CandidateEducationRecord[]>(() =>
    createEducationHistory(candidate),
  );
  const [employmentHistory, setEmploymentHistory] = useState<CandidateEmploymentRecord[]>(() =>
    createEmploymentHistory(candidate),
  );
  const [referenceChecks, setReferenceChecks] = useState<CandidateReferenceCheck[]>(() =>
    createReferenceChecks(candidate),
  );
  const [addressVerificationLocations, setAddressVerificationLocations] = useState<
    Array<'current' | 'permanent'>
  >(candidate.addressVerificationLocations ?? []);
  const [addressDetails, setAddressDetails] = useState<Record<string, unknown>>(
    () => candidate.addressDetails ?? {},
  );
  const [dynamicFormResponses, setDynamicFormResponses] = useState<CandidateFormResponses>(() =>
    createPoliceFormResponses(
      policeSnapshotForms,
      createCandidateFormPreviewResponses(candidate),
    ),
  );
  const [legacyPoliceHistory, setLegacyPoliceHistory] = useState<Record<string, unknown>[]>(
    () => createPoliceHistory(candidate),
  );
  const config: CandidateFormConfig =
    candidate.subclient?.candidateFormConfig ??
    candidate.client?.candidateFormConfig ??
    DEFAULT_CANDIDATE_FORM_CONFIG;
  const documents = candidate.documents ?? [];
  const configuredAddressSections = (
    config.dynamicForms?.ADDRESS?.definition?.sections ?? []
  ).filter((section) => section.enabled !== false);
  const usesConfiguredAddress =
    config.sections.address.enabled &&
    (hasSnapshotFormForTab('address') || configuredAddressSections.length > 0);
  const companyName = candidate.company?.name || 'Verification company';
  const clientName = candidate.subclient?.name || candidate.client?.name;
  const supportEmail = candidate.subclient?.supportEmail || candidate.client?.supportEmail;
  const supportPhone = candidate.subclient?.supportPhone || candidate.client?.supportPhone;
  const accent = candidate.company?.primaryColor || '#23477f';
  const logo = resolveLogoUrl(candidate.company?.logoUrl);
  const updateDraft = (key: EditableFieldKey, value: string) => {
    setDraft((current) => ({ ...current, [key]: value }));
  };
  const saveCandidateForm = async () => {
    if (!onSave) return;
    setSaving(true);
    setSaveError('');
    try {
      const familyFields = new Set<EditableFieldKey>([
        'fatherName',
        'motherName',
        'maritalStatus',
        'spouseName',
        'childrenCount',
      ]);
      const addressFields = new Set<EditableFieldKey>(['currentAddress', 'permanentAddress']);
      const educationFields = new Set<EditableFieldKey>([
        'highestQualification',
        'courseName',
        'institutionName',
        'universityName',
        'yearOfPassing',
        'gradeOrPercentage',
      ]);
      const employmentFields = new Set<EditableFieldKey>([
        'employeeId',
        'employeeDesignation',
        'employeeDepartment',
        'employmentType',
        'joiningDate',
        'workLocation',
        'currentEmployer',
        'employerHrName',
        'employerHrPhone',
        'employerHrEmail',
      ]);
      const fieldEnabled = (key: EditableFieldKey) => {
        if (familyFields.has(key)) return config.sections.family.enabled;
        const identityField = IDENTITY_FIELDS.find((field) => field.key === key);
        if (identityField)
          return config.sections.identity.enabled && config[identityField.key].enabled;
        if (addressFields.has(key)) return config.sections.address.enabled;
        if (educationFields.has(key)) return config.sections.education.enabled;
        if (employmentFields.has(key)) return config.sections.employment.enabled;
        return true;
      };
      const payload = Object.fromEntries(
        editableFieldKeys.filter(fieldEnabled).map((key) => {
          const value = draft[key].trim();
          return [key, key === 'childrenCount' ? (value ? Number(value) : null) : value || null];
        }),
      ) as CandidateFormUpdate;
      await onSave({
        ...payload,
        ...(config.sections.education.enabled ? { educationHistory } : {}),
        ...(config.sections.employment.enabled ? { employmentHistory } : {}),
        ...(config.sections.reference.enabled || usesConfiguredReference
          ? { referenceChecks }
          : {}),
        ...(usesConfiguredAddress ? { addressDetails } : {}),
        ...(legacyPoliceFormType && !candidate.candidateDynamicForm
          ? { policeVerificationHistory: legacyPoliceHistory }
          : {}),
        ...(config.sections.address.enabled &&
        !config.address.verificationLocations?.length &&
        config.address.showVerificationLocationSelector
          ? { addressVerificationLocations }
          : {}),
      }, candidateDynamicForms.length ? dynamicFormResponses : undefined);
      setEditing(false);
    } catch (error) {
      setSaveError(
        error instanceof Error ? error.message : 'Could not save candidate form changes.',
      );
    } finally {
      setSaving(false);
    }
  };
  const fieldProps = (
    key: EditableFieldKey,
    type: 'text' | 'email' | 'date' | 'number' | 'textarea' = 'text',
  ) => ({
    value: editing ? draft[key] : candidate[key],
    editing,
    type,
    onChange: (value: string) => updateDraft(key, value),
  });
  const updateEducationField = (
    index: number,
    key: keyof CandidateEducationRecord,
    value: string,
  ) => {
    setEducationHistory((current) =>
      current.map((record, row) => (row === index ? { ...record, [key]: value || null } : record)),
    );
  };
  const updateEmploymentField = (
    index: number,
    key: keyof CandidateEmploymentRecord,
    value: string,
  ) => {
    setEmploymentHistory((current) =>
      current.map((record, row) => (row === index ? { ...record, [key]: value || null } : record)),
    );
  };
  const updateReferenceField = (
    index: number,
    key: keyof CandidateReferenceCheck,
    value: string,
  ) => {
    setReferenceChecks((current) =>
      current.map((record, row) => (row === index ? { ...record, [key]: value || null } : record)),
    );
  };
  const deleteDocument = async (document: PreviewDocument) => {
    if (
      !onDeleteDocument ||
      document.verificationId ||
      !window.confirm(`Delete ${document.fileName}?`)
    )
      return;
    setDocumentBusy(true);
    setDocumentError('');
    try {
      await onDeleteDocument(document.id);
    } catch (error) {
      setDocumentError(error instanceof Error ? error.message : 'Could not delete this document.');
    } finally {
      setDocumentBusy(false);
    }
  };
  const enabledIdentity = IDENTITY_FIELDS.filter((field) => config[field.key]?.enabled !== false);
  const selectedCheckTypes = candidate.candidateFormCheckTypes;
  const hasDynamicCaseSnapshot = candidate.candidateDynamicForm != null;
  const requestedPoliceTypes =
    selectedCheckTypes?.filter((checkType) => POLICE_FORM_TYPES.has(checkType)) ?? [];
  const legacyPoliceTypeOrder = requestedPoliceTypes.length
    ? requestedPoliceTypes
    : ['POLICE', 'POLICE_VERIFICATION', 'POLICE_RECORD'];
  const legacyPoliceFormType = hasDynamicCaseSnapshot
    ? undefined
    : legacyPoliceTypeOrder.find((checkType) => {
        const form = config.dynamicForms?.[checkType];
        return (
          form?.enabled !== false &&
          form?.definition?.sections?.some((section) => section.enabled !== false)
        );
      });
  const legacyPoliceSections =
    legacyPoliceFormType && config.dynamicForms?.[legacyPoliceFormType]?.enabled !== false
      ? (config.dynamicForms[legacyPoliceFormType]?.definition?.sections ?? []).filter(
          (section) => section.enabled !== false,
        )
      : [];
  const legacyClientSectionsFor = (checkType: LegacyClientFormType) => {
    if (
      hasDynamicCaseSnapshot ||
      !isCandidateFormCategoryRequested(checkType, selectedCheckTypes)
    ) {
      return [];
    }
    const form = config.dynamicForms[checkType];
    return form?.enabled !== false
      ? (form?.definition?.sections ?? []).filter((section) => section.enabled !== false)
      : [];
  };
  const usesConfiguredEducation =
    hasSnapshotFormForTab('education') || legacyClientSectionsFor('EDUCATION').length > 0;
  const usesConfiguredEmployment =
    hasSnapshotFormForTab('employment') || legacyClientSectionsFor('EMPLOYMENT').length > 0;
  const usesConfiguredReference =
    hasSnapshotFormForTab('reference') || legacyClientSectionsFor('REFERENCE').length > 0;
  const customForms = getCandidateAccessibleCustomForms(
    config.customForms,
    config,
    selectedCheckTypes,
  );
  const hasConfiguredFormFor = (category: CandidateCustomForm['category']) =>
    config.customForms.some((form) => form.enabled && form.category === category);
  const isCheckRequested = (checkTypes: string[]) =>
    selectedCheckTypes == null || selectedCheckTypes.some((checkType) => checkTypes.includes(checkType));
  const identityFormAvailable =
    config.sections.identity.enabled &&
    isCandidateFormCategoryRequested('IDENTITY', selectedCheckTypes);
  const addressFormAvailable =
    (config.sections.address.enabled &&
      isCheckRequested(['ADDRESS', 'ADDRESS_VERIFICATION', 'ADDRESS_PHYSICAL', 'ADDRESS_DIGITAL'])) ||
    candidate.intakeProgress?.pending.some((item) => item.category === 'ADDRESS');
  const educationFormAvailable =
    config.sections.education.enabled &&
    isCandidateFormCategoryRequested('EDUCATION', selectedCheckTypes);
  const employmentFormAvailable =
    config.sections.employment.enabled &&
    isCandidateFormCategoryRequested('EMPLOYMENT', selectedCheckTypes);
  const updateLegacyPoliceField = (recordIndex: number, key: string, value: unknown) => {
    setLegacyPoliceHistory((current) =>
      current.map((record, index) =>
        index === recordIndex ? { ...record, [key]: value } : record,
      ),
    );
  };
  const updateSnapshotField = (
    form: CandidateDynamicFormSubmission['forms'][number],
    section: CandidateDynamicSection,
    recordIndex: number,
    field: CandidateDynamicField,
    value: unknown,
  ) => {
    setDynamicFormResponses((current) => {
      const currentFormResponse = current[form.formKey];
      const formResponse: Record<string, unknown> =
        currentFormResponse && typeof currentFormResponse === 'object'
          ? { ...currentFormResponse }
          : {};
      if (section.repeatable) {
        const records = Array.isArray(formResponse[section.id])
          ? [...(formResponse[section.id] as Record<string, unknown>[])]
          : [];
        records[recordIndex] = { ...(records[recordIndex] ?? {}), [field.key]: value };
        formResponse[section.id] = records;
      } else {
        const sectionValue = formResponse[section.id];
        const record: Record<string, unknown> = isRecord(sectionValue) ? sectionValue : {};
        formResponse[section.id] = { ...record, [field.key]: value };
      }
      return { ...current, [form.formKey]: formResponse };
    });
  };
  const matchesSnapshotCondition = (
    condition: CandidateDynamicField['visibleWhen'],
    record: Record<string, unknown>,
    formResponse: Record<string, unknown>,
  ) => {
    if (!condition) return true;
    let actual = record[condition.field];
    if (actual === undefined) {
      for (const sectionValue of Object.values(formResponse)) {
        const records = Array.isArray(sectionValue) ? sectionValue : [sectionValue];
        const source = records.find(
          (item) =>
            isRecord(item) &&
            condition.field in item &&
            item[condition.field] !== undefined,
        );
        if (isRecord(source)) {
          actual = source[condition.field];
          break;
        }
      }
    }
    return actual === condition.equals;
  };
  const uploadOptions: CandidateDocumentOption[] = [
    ...IDENTITY_FIELDS.filter(
      (field) => identityFormAvailable && config[field.key].enabled,
    ).map((field) => ({
      value: `IDENTITY:${field.documentType}`,
      label: `${field.label} document`,
      documentType: field.documentType,
    })),
    ...(addressFormAvailable
      ? config.address.documents
          .filter((item) => item.enabled)
          .map((item) => ({
            value: `ADDRESS:${item.type}`,
            label: `${CANDIDATE_ADDRESS_DOCUMENT_TYPES.find((document) => document.type === item.type)?.label ?? item.type} · Address`,
            documentType: item.type,
            documentCategory: 'ADDRESS' as const,
          }))
      : []),
    ...(educationFormAvailable
      ? config.educationDocuments
          .filter((item) => item.enabled)
          .map((item) => ({
            value: `EDUCATION:${item.type}`,
            label: `${item.label} · Education`,
            documentType: item.type,
            documentCategory: 'EDUCATION' as const,
          }))
      : []),
    ...(employmentFormAvailable
      ? config.employmentDocuments
          .filter((item) => item.enabled)
          .map((item) => ({
            value: `EMPLOYMENT:${item.type}`,
            label: `${CANDIDATE_EMPLOYMENT_DOCUMENT_TYPES.find((document) => document.type === item.type)?.label ?? item.type} · Employment`,
            documentType: item.type,
            documentCategory: 'EMPLOYMENT' as const,
          }))
      : []),
    ...customForms.map((form) => ({
      value: `CUSTOM_FORM:${form.id}`,
      label: `${form.name} · Form`,
      documentType: 'OTHER',
      customFormId: form.id,
    })),
    { value: 'OTHER:OTHER', label: 'Other document', documentType: 'OTHER' },
  ];
  const educationUploadOptions = uploadOptions.filter(
    (option) => option.documentCategory === 'EDUCATION',
  );
  const employmentUploadOptions = uploadOptions.filter(
    (option) => option.documentCategory === 'EMPLOYMENT',
  );
  const otherCheckUploadOptions: CandidateDocumentOption[] = [
    {
      value: 'OTHER_CHECKS_SUPPORT',
      label: 'Other checks supporting document',
      documentType: 'OTHER',
      documentNumber: 'CHECK_SUPPORTING:OTHER_CHECKS',
    },
    ...uploadOptions.filter((option) => {
      if (!option.customFormId) return false;
      const form = customForms.find((item) => item.id === option.customFormId);
      return form?.category === 'OTHER_CHECKS' || form?.category === 'OTHER';
    }),
  ];
  const visibleTabs = allTabs.filter(({ key }) => {
    if (key === 'family') return config.sections.family.enabled;
    if (key === 'education') return config.sections.education.enabled;
    if (key === 'employment') return config.sections.employment.enabled;
    if (key === 'address') return config.sections.address.enabled;
    if (key === 'identity') return config.sections.identity.enabled;
    if (key === 'bgv')
      return (
        config.sections.bgv.enabled &&
        (hasConfiguredFormFor('BGV') || hasSnapshotFormForTab('bgv'))
      );
    if (key === 'reference')
      return config.sections.reference.enabled || usesConfiguredReference;
    if (key === 'court')
      return (
        config.sections.court.enabled &&
        (hasConfiguredFormFor('COURT') || hasSnapshotFormForTab('court'))
      );
    if (key === 'cibil')
      return (
        config.sections.cibil.enabled &&
        (hasConfiguredFormFor('CIBIL') || hasSnapshotFormForTab('cibil'))
      );
    if (key === 'world')
      return (
        config.sections.world.enabled &&
        (hasConfiguredFormFor('WORLD') || hasSnapshotFormForTab('world'))
      );
    if (key === 'socialMedia')
      return (
        config.sections.socialMedia.enabled &&
        (hasConfiguredFormFor('SOCIAL_MEDIA') || hasSnapshotFormForTab('socialMedia'))
      );
    if (key === 'police') return config.sections.policeVerification.enabled;
    if (key === 'other')
      return (
        config.sections.otherChecks.enabled &&
        (hasConfiguredFormFor('OTHER_CHECKS') ||
          hasConfiguredFormFor('OTHER') ||
          hasSnapshotFormForTab('other'))
      );
    return true;
  });
  const isTabVisible = (key: PreviewTab) => visibleTabs.some((tab) => tab.key === key);
   const currentTab = isTabVisible(activeTab)
    ? activeTab
    : isTabVisible(initialTab)
      ? initialTab
      : 'overview';

  const documentsFor = (types: string[], number?: string) =>
    documents.filter(
      (document) =>
        types.includes(document.documentType) &&
        (number === undefined || document.documentNumber === number),
    );
  const employmentDocumentsForPreview = (types: string[]) =>
    documents.filter(
      (document) =>
        types.includes(document.documentType) &&
        (config.currentEmploymentEnabled ||
          (document.documentNumber !== 'employment-current' &&
            document.documentNumber !== null &&
            document.documentNumber !== undefined)),
    );
  const visibleEducationHistory = editing ? educationHistory : createEducationHistory(candidate);
  const educationDocumentsForPreview = documents.filter(
    (document) =>
      CANDIDATE_EDUCATION_DOCUMENT_TYPES.some(({ type }) => type === document.documentType) &&
      !visibleEducationHistory.some((record) => record.id && record.id === document.documentNumber),
  );
  const visibleEmploymentHistory = (
    editing ? employmentHistory : (candidate.employmentHistory ?? [])
  )
    .map((record, index) => ({ record, index }))
    .filter(({ record }) => config.currentEmploymentEnabled || !record.isCurrent);
  const legacyClientRecordCountFor = (checkType: LegacyClientFormType) => {
    if (checkType === 'EDUCATION')
      return (editing ? educationHistory : createEducationHistory(candidate)).length;
    if (checkType === 'EMPLOYMENT')
      return (editing ? employmentHistory : createEmploymentHistory(candidate)).length;
    return (editing ? referenceChecks : createReferenceChecks(candidate)).length;
  };
  const legacyClientRecordsFor = (checkType: LegacyClientFormType) => {
    if (checkType === 'EDUCATION') {
      return (editing ? educationHistory : createEducationHistory(candidate)).map(
        (record, index) => ({
          index,
          record: record as CandidateEducationRecord & Record<string, unknown>,
        }),
      );
    }
    if (checkType === 'EMPLOYMENT') {
      return (editing ? employmentHistory : createEmploymentHistory(candidate))
        .map((record, index) => ({ index, record }))
        .filter(
          ({ record }) =>
            record.isFresher !== true &&
            (record.isCurrent
              ? config.currentEmploymentEnabled
              : config.pastEmploymentEnabled),
        )
        .map(({ index, record }) => ({
          index,
          record: record as CandidateEmploymentRecord & Record<string, unknown>,
        }));
    }
    return (editing ? referenceChecks : createReferenceChecks(candidate)).map(
      (record, index) => ({
        index,
        record: record as CandidateReferenceCheck & Record<string, unknown>,
      }),
    );
  };
  const updateLegacyClientField = (
    checkType: LegacyClientFormType,
    index: number,
    key: string,
    value: unknown,
  ) => {
    if (checkType === 'EDUCATION') {
      setEducationHistory((current) =>
        updateRecordListValue(
          current,
          index,
          (recordIndex) => ({ id: newRecordId(`education-${recordIndex + 1}`) }) as CandidateEducationRecord,
          key,
          value,
        ),
      );
    } else if (checkType === 'EMPLOYMENT') {
      setEmploymentHistory((current) =>
        updateRecordListValue(
          current,
          index,
          (recordIndex) => ({
            id: newRecordId(`employment-${recordIndex + 1}`),
            isCurrent: config.currentEmploymentEnabled &&
              recordIndex === 0 &&
              !current.some((record) => record.isCurrent),
            employerName: null,
            employeeId: null,
            designation: null,
            department: null,
            employmentType: null,
            startDate: null,
            endDate: null,
            workLocation: null,
            employerHrName: null,
            employerHrPhone: null,
            employerHrEmail: null,
          }),
          key,
          value,
        ),
      );
    } else {
      setReferenceChecks((current) =>
        updateRecordListValue(
          current,
          index,
          () => ({ id: newRecordId('reference') }) as CandidateReferenceCheck,
          key,
          value,
        ),
      );
    }
  };
  const addLegacyClientRecord = (checkType: LegacyClientFormType) => {
    if (checkType === 'EDUCATION') {
      setEducationHistory((current) => [
        ...current,
        { id: newRecordId('education') } as CandidateEducationRecord,
      ]);
    } else if (checkType === 'EMPLOYMENT') {
      setEmploymentHistory((current) => [
        ...current,
        {
          id: newRecordId('employment'),
          isCurrent:
            config.currentEmploymentEnabled && !current.some((record) => record.isCurrent),
          employerName: null,
          employeeId: null,
          designation: null,
          department: null,
          employmentType: null,
          startDate: null,
          endDate: null,
          workLocation: null,
          employerHrName: null,
          employerHrPhone: null,
          employerHrEmail: null,
        },
      ]);
    } else {
      setReferenceChecks((current) => [
        ...current,
        { id: newRecordId('reference') } as CandidateReferenceCheck,
      ]);
    }
  };
  const removeLegacyClientRecord = (checkType: LegacyClientFormType, index: number) => {
    if (checkType === 'EDUCATION')
      setEducationHistory((current) => current.filter((_record, row) => row !== index));
    else if (checkType === 'EMPLOYMENT')
      setEmploymentHistory((current) => current.filter((_record, row) => row !== index));
    else setReferenceChecks((current) => current.filter((_record, row) => row !== index));
  };
  const isCandidateOwnedDocument = (document: PreviewDocument) => {
    if (document.verificationId) return false;
    const portalUpload = /^\/uploads\/candidate-documents\/portal\/[a-f0-9]{64}\/[^/\\]+$/i.test(
      document.fileUrl,
    );
    const companyUpload = new RegExp(
      `^/uploads/candidate-documents/company/${candidate.id}/[^/\\\\]+$`,
      'i',
    ).test(document.fileUrl);
    return portalUpload || companyUpload;
  };

  const downloadDocument = async (document: PreviewDocument) => {
    setDownloadingDocumentId(document.id);
    setDownloadError('');
    try {
      const response = await fetch(candidatePortalFileUrl(document.fileUrl));
      if (!response.ok) throw new Error(`Could not download ${document.fileName}.`);
      const objectUrl = URL.createObjectURL(await response.blob());
      const link = globalThis.document.createElement('a');
      link.href = objectUrl;
      link.download = document.fileName;
      globalThis.document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    } catch (error) {
      setDownloadError(
        error instanceof Error ? error.message : `Could not download ${document.fileName}.`,
      );
    } finally {
      setDownloadingDocumentId('');
    }
  };

  const renderDocuments = (items: PreviewDocument[], emptyText: string, allowManagement = false) =>
    items.length ? (
      <div>
        {downloadError && (
          <p role="alert" className="mb-2 text-sm text-red-700">
            {downloadError}
          </p>
        )}
        <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200">
          {items.map((document) => (
            <li
              key={document.id}
              className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-3"
            >
              <div className="min-w-0">
                <p className="text-sm font-medium text-slate-900">
                  {candidateDocumentDisplayName(document, candidate)}
                </p>
                <p className="mt-0.5 truncate text-xs text-slate-500">
                  {document.fileName} · Uploaded{' '}
                  {new Date(document.uploadedAt).toLocaleDateString('en-IN')}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-3">
                <span
                  className={`rounded-full px-2.5 py-1 text-xs font-medium ${candidateDocumentReviewClass(document.verificationStatus)}`}
                >
                  {candidateDocumentReviewLabel(document.verificationStatus)}
                </span>
                <a
                  href={candidatePortalFileUrl(document.fileUrl)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs font-semibold text-[#23477f] hover:underline"
                >
                  View
                </a>
                <button
                  type="button"
                  onClick={() => void downloadDocument(document)}
                  disabled={Boolean(downloadingDocumentId)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#23477f] hover:underline disabled:opacity-50"
                >
                  <Download size={13} aria-hidden="true" />
                  {downloadingDocumentId === document.id ? 'Downloading…' : 'Download'}
                </button>
                {allowManagement && onDeleteDocument && isCandidateOwnedDocument(document) && (
                  <button
                    type="button"
                    onClick={() => void deleteDocument(document)}
                    disabled={documentBusy}
                    className="text-xs font-semibold text-red-700 hover:underline disabled:opacity-50"
                  >
                    Delete
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      </div>
    ) : (
      <p className="rounded-xl border border-dashed border-slate-200 px-4 py-6 text-center text-sm text-slate-500">
        {emptyText}
      </p>
    );

  const supportingDocumentsFor = (category: string) =>
    documents.filter((document) => document.documentNumber === `CHECK_SUPPORTING:${category}`);
  const renderSupportingDocuments = (category: string) => (
    <PortalCard icon={FileCheck} title={`${category.replaceAll('_', ' ')} supporting documents`}>
      {renderDocuments(supportingDocumentsFor(category), 'No supporting documents uploaded.')}
    </PortalCard>
  );

  const renderCustomForms = (category: string) => {
    const forms = config.customForms.filter(
      (form) => form.enabled && form.category === category,
    );
    if (!forms.length)
      return <p className="text-sm text-slate-500">No forms configured for this section.</p>;
    return (
      <div className="space-y-4">
        {forms.map((form) => {
          const uploaded = documents.filter(
            (document) => document.documentNumber === `CUSTOM_FORM:${form.id}`,
          );
          return (
            <div key={form.id} className="rounded-xl border border-slate-200 p-4">
              <h3 className="text-sm font-semibold text-slate-900">
                {form.name}
                {form.required && <span className="ml-1 text-red-600">*</span>}
              </h3>
              <p className="mt-1 text-xs text-slate-500">Form instructions: {form.fileName}</p>
              <div className="mt-3">{renderDocuments(uploaded, 'No completed form uploaded.')}</div>
              {category === 'BGV' && editing && onUploadDocument && (
                <div className="mt-4">
                  <CandidateDocumentUploader
                    options={[
                      {
                        value: `CUSTOM_FORM:${form.id}`,
                        label: `${form.name} · Form`,
                        documentType: 'OTHER',
                        customFormId: form.id,
                      },
                    ]}
                    onUpload={onUploadDocument}
                    accent={accent}
                    title={`Upload completed ${form.name}`}
                    defaultValue={`CUSTOM_FORM:${form.id}`}
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  };

  const uploadDynamicDocument = async (
    file: File,
    document: CandidateDynamicDocument,
    requirementCode: string,
    documentNumber: string | undefined,
    uploadKey: string,
  ) => {
    if (!onUploadDocument) return;
    const extension = file.name.split('.').pop()?.toUpperCase() ?? '';
    const fileType = extension === 'JPEG' ? 'JPG' : extension;
    if (!document.acceptedTypes.includes(fileType as (typeof document.acceptedTypes)[number])) {
      setDocumentError(
        `${document.label} accepts ${document.acceptedTypes.join(', ')} files only.`,
      );
      return;
    }
    if (file.size > (document.maxFileSizeMb ?? 10) * 1024 * 1024) {
      setDocumentError(
        `${document.label} must be ${document.maxFileSizeMb ?? 10} MB or smaller.`,
      );
      return;
    }
    setDynamicUploadBusyKey(uploadKey);
    setDocumentError('');
    try {
      if (hasDynamicCaseSnapshot && onSaveDynamicResponses) {
        await onSaveDynamicResponses(dynamicFormResponses);
      }
      await onUploadDocument(file, {
        documentType: 'OTHER',
        documentNumber,
        documentRequirementCode: requirementCode,
      });
    } catch (error) {
      setDocumentError(
        error instanceof Error ? error.message : `Could not upload ${document.label}.`,
      );
    } finally {
      setDynamicUploadBusyKey('');
    }
  };

  const renderDynamicDocument = (
    document: NonNullable<CandidateDynamicSection['documents']>[number],
    requirementCode: string,
    documentNumber: string | undefined,
    caseId: string | undefined,
    uploadKey: string,
    uploadEnabled = true,
  ) => {
    const uploaded = documents.filter(
      (item) =>
        item.documentRequirementCode === requirementCode &&
        (caseId === undefined || item.caseId === caseId) &&
        (documentNumber === undefined || item.documentNumber === documentNumber),
    );
    const accept = document.acceptedTypes
      .flatMap((type) => (type === 'JPG' ? ['.jpg', '.jpeg'] : [`.${type.toLowerCase()}`]))
      .join(',');
    return (
      <div key={uploadKey} className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-semibold text-slate-800">
            {document.label}
            {document.required && <span className="ml-1 text-red-600">*</span>}
          </h4>
          <span className="text-xs text-slate-500">
            {document.acceptedTypes.join(', ')} · max {document.maxFileSizeMb ?? 10} MB
          </span>
        </div>
        {document.instructions && (
          <p className="mt-1 text-xs text-slate-600">{document.instructions}</p>
        )}
        <div className="mt-2">
          {renderDocuments(uploaded, 'No document uploaded for this requirement.', canEdit)}
        </div>
        {canEdit && onUploadDocument && uploadEnabled && (
          <label className="mt-3 flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-slate-300 bg-white px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-100">
            <Upload size={15} aria-hidden="true" />
            {dynamicUploadBusyKey === uploadKey ? 'Uploading…' : uploaded.length ? 'Add or replace file' : 'Choose file'}
            <input
              type="file"
              accept={accept}
              disabled={dynamicUploadBusyKey !== ''}
              onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = '';
                if (file)
                  void uploadDynamicDocument(
                    file,
                    document,
                    requirementCode,
                    documentNumber,
                    uploadKey,
                  );
              }}
              className="sr-only"
            />
          </label>
        )}
        {canEdit && onUploadDocument && !uploadEnabled && (
          <p className="mt-2 text-xs text-slate-500">Save this record before uploading.</p>
        )}
      </div>
    );
  };

  const renderSnapshotForms = (
    forms: CandidateDynamicFormSubmission['forms'],
  ) => (
    <div className="space-y-4">
      {forms.map((form) => (
        <section key={form.formKey} className="rounded-xl border border-slate-200 p-4">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
            {form.checkType.replaceAll('_', ' ')}
          </p>
          <h3 className="mt-1 text-sm font-semibold text-slate-900">{form.templateName}</h3>
          <div className="mt-4 space-y-4">
            {form.definition.sections
              .filter((section) => section.enabled !== false)
              .map((section) => {
                const formResponse = dynamicFormResponses[form.formKey] ?? {};
                const raw = formResponse[section.id];
                const records = section.repeatable
                  ? Array.isArray(raw)
                    ? raw.filter(isRecord)
                    : []
                  : [isRecord(raw) ? raw : {}];
                const displayedRecords = records.length ? records : [{}];
                const templateCode = form.formKey.slice(form.checkType.length + 1);
                return (
                  <section key={section.id} className="rounded-lg bg-slate-50 p-3">
                    <h4 className="mb-3 text-sm font-semibold text-slate-800">{section.label}</h4>
                    <div className="space-y-3">
                      {displayedRecords.map((record, recordIndex) => {
                        const recordId =
                          section.repeatable && typeof record.__recordId === 'string'
                            ? record.__recordId
                            : undefined;
                        const linkedDocuments = (section.documents ?? []).some((document) =>
                          documents.some(
                            (item) =>
                              item.caseId === candidate.candidateDynamicForm?.caseId &&
                              item.documentRequirementCode ===
                                `${form.checkType}:${templateCode}:${section.id}:${document.code}` &&
                                (!isPoliceForm(form) ||
                                  !section.repeatable ||
                                  item.documentNumber === recordId),
                          ),
                        );
                        return (
                          <div
                            key={recordId ?? `${form.formKey}-${section.id}-${recordIndex}`}
                            className="rounded-lg border border-slate-200 bg-white p-3"
                          >
                            <div className="mb-3 flex items-center justify-between gap-2">
                              <p className="text-xs font-semibold text-slate-600">
                                {section.repeatable ? `${section.label} ${recordIndex + 1}` : section.label}
                              </p>
                              {editing && section.repeatable && records.length > (section.minItems ?? 0) && (
                                <button
                                  type="button"
                                  disabled={linkedDocuments}
                                  onClick={() =>
                                    setDynamicFormResponses((current) => {
                                      const currentForm = { ...(current[form.formKey] ?? {}) };
                                      const list = Array.isArray(currentForm[section.id])
                                        ? [...(currentForm[section.id] as Record<string, unknown>[])]
                                        : [];
                                      currentForm[section.id] = list.filter(
                                        (_, index) => index !== recordIndex,
                                      );
                                      return { ...current, [form.formKey]: currentForm };
                                    })
                                  }
                                  className="text-xs font-semibold text-red-700 disabled:opacity-40"
                                >
                                  Remove
                                </button>
                              )}
                            </div>
                            <div className="grid gap-3 sm:grid-cols-2">
                              {section.fields
                                .filter(
                                  (field) =>
                                    field.enabled !== false &&
                                    matchesSnapshotCondition(
                                      field.visibleWhen,
                                      record,
                                      formResponse,
                                    ),
                                )
                                .map((field) => (
                                  <DynamicFormField
                                    key={field.key}
                                    field={field}
                                    value={record[field.key]}
                                    editing={editing}
                                    onChange={(value) =>
                                      updateSnapshotField(
                                        form,
                                        section,
                                        recordIndex,
                                        field,
                                        value,
                                      )
                                    }
                                  />
                                ))}
                            </div>
                            {(section.documents ?? [])
                              .filter(
                                (document) =>
                                  document.enabled !== false &&
                                  matchesSnapshotCondition(
                                    document.visibleWhen,
                                    record,
                                    formResponse,
                                  ),
                              )
                              .map((document) => {
                                const requirementCode = `${form.checkType}:${templateCode}:${section.id}:${document.code}`;
                                const uploadKey = `${requirementCode}:${recordId ?? 'form'}`;
                                return renderDynamicDocument(
                                  document,
                                  requirementCode,
                                  isPoliceForm(form) && section.repeatable ? recordId : undefined,
                                  candidate.candidateDynamicForm?.caseId,
                                  uploadKey,
                                );
                              })}
                          </div>
                        );
                      })}
                    </div>
                    {editing &&
                      section.repeatable &&
                      records.length > 0 &&
                      records.length < (section.maxItems ?? 10) && (
                      <button
                        type="button"
                        onClick={() =>
                          setDynamicFormResponses((current) => {
                            const currentForm = { ...(current[form.formKey] ?? {}) };
                            const list = Array.isArray(currentForm[section.id])
                              ? [...(currentForm[section.id] as Record<string, unknown>[])]
                              : [];
                            currentForm[section.id] = [
                              ...list,
                              isPoliceForm(form)
                                ? { __recordId: newRecordId('police-address') }
                                : {},
                            ];
                            return { ...current, [form.formKey]: currentForm };
                          })
                        }
                        className="mt-3 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-white"
                      >
                        Add {section.label.toLowerCase()}
                      </button>
                    )}
                  </section>
                );
              })}
          </div>
        </section>
      ))}
    </div>
  );

  const renderSnapshotFormTab = (tab: PreviewTab) => {
    const forms = snapshotFormsForTab(tab);
    if (!forms.length) return null;
    const title =
      tab === 'details'
        ? 'Additional candidate details'
        : tab === 'family'
          ? 'Additional family details'
          : tab === 'reference'
            ? 'Client-configured reference fields'
          : `Additional ${allTabs.find((item) => item.key === tab)?.label.toLowerCase() ?? 'candidate'} details`;
    return (
      <PortalCard icon={FileText} title={title}>
        {renderSnapshotForms(forms)}
      </PortalCard>
    );
  };

  const renderConfiguredAddressForm = () => {
    const enabledDocumentTypes = config.address.documents
      .filter((document) => document.enabled)
      .map((document) => document.type);
    const fieldIsEnabled = (key: string) => {
      if (key.startsWith('current_') || key === 'residence_type')
        return config.address.currentAddressEnabled;
      if (key.startsWith('permanent_'))
        return config.address.permanentAddressEnabled;
      return true;
    };
    const fieldIsVisible = (field: CandidateDynamicField) =>
      fieldIsEnabled(field.key) &&
      (!field.visibleWhen ||
        (field.visibleWhen.field === 'permanent_same_as_current' &&
          !configuredAddressSections.some((section) =>
            section.fields.some(
              (item) =>
                item.key === 'permanent_same_as_current' && item.enabled !== false,
            ),
          )) ||
        addressDetails[field.visibleWhen.field] === field.visibleWhen.equals);
    const documentIsVisible = (document: CandidateDynamicDocument) =>
      document.enabled !== false &&
      (document.code !== 'CURRENT_ADDRESS_PROOF' ||
        config.address.currentAddressEnabled) &&
      (document.code !== 'PERMANENT_ADDRESS_PROOF' ||
        config.address.permanentAddressEnabled) &&
      (!document.visibleWhen ||
        (document.visibleWhen.field === 'permanent_same_as_current' &&
          !configuredAddressSections.some((section) =>
            section.fields.some(
              (item) =>
                item.key === 'permanent_same_as_current' && item.enabled !== false,
            ),
          )) ||
        addressDetails[document.visibleWhen.field] === document.visibleWhen.equals);

    return (
      <div className="space-y-5">
        {configuredAddressSections.map((section) => (
          <PortalCard
            key={section.id}
            icon={MapPin}
            title={section.label || 'Address details'}
          >
            <div className="grid gap-4 sm:grid-cols-2">
              {section.fields
                .filter((field) => field.enabled !== false && fieldIsVisible(field))
                .map((field) => (
                  <DynamicFormField
                    key={field.key}
                    field={field}
                    value={addressDetails[field.key]}
                    editing={editing}
                    onChange={(value) =>
                      setAddressDetails((current) => ({
                        ...current,
                        [field.key]: value,
                      }))
                    }
                  />
                ))}
            </div>
            {(section.documents ?? [])
              .filter(documentIsVisible)
              .map((document) => {
                const marker = addressFormDocumentNumber(document.code);
                const uploaded = documents.filter(
                  (item) =>
                    item.documentNumber === marker &&
                    enabledDocumentTypes.includes(
                      item.documentType as (typeof enabledDocumentTypes)[number],
                    ),
                );
                return (
                  <div key={document.code} className="mt-4">
                    <h3 className="mb-2 text-sm font-medium text-slate-700">
                      {document.label}
                      {document.required && (
                        <span className="ml-1 text-red-600" aria-hidden="true">
                          *
                        </span>
                      )}
                    </h3>
                    {document.instructions && (
                      <p className="mb-2 text-xs text-slate-500">{document.instructions}</p>
                    )}
                    {renderDocuments(
                      uploaded,
                      `No ${document.label.toLowerCase()} uploaded.`,
                      canEdit,
                    )}
                  </div>
                );
              })}
          </PortalCard>
        ))}
        {config.address.showVerificationLocationSelector &&
          !config.address.verificationLocations.length && (
            <PortalCard icon={MapPin} title="Addresses selected for verification">
              <p className="text-sm text-slate-800">
                {candidate.addressVerificationLocations?.length
                  ? candidate.addressVerificationLocations
                      .map((location) =>
                        location === 'current' ? 'Current address' : 'Permanent address',
                      )
                      .join(', ')
                  : 'Not provided'}
              </p>
            </PortalCard>
          )}
      </div>
    );
  };

  const renderLegacyClientFormTab = (tab: PreviewTab) => {
    const checkType =
      tab === 'education'
        ? 'EDUCATION'
        : tab === 'employment'
          ? 'EMPLOYMENT'
          : tab === 'reference'
            ? 'REFERENCE'
            : null;
    if (!checkType) return null;
    const sections = legacyClientSectionsFor(checkType);
    if (!sections.length) return null;
    const title =
      checkType === 'EDUCATION'
        ? 'Client-configured education fields'
        : checkType === 'EMPLOYMENT'
          ? 'Client-configured employment fields'
          : 'Client-configured reference fields';
    const recordScopedDocuments = checkType === 'EDUCATION' || checkType === 'EMPLOYMENT';
    return (
      <PortalCard icon={FileText} title={title}>
        <div className="space-y-4">
          {sections.map((section) => {
            const availableRecords = legacyClientRecordsFor(checkType);
            const records = section.repeatable
              ? availableRecords
              : availableRecords.slice(0, 1);
            const displayedRecords: {
              index: number;
              record: Record<string, unknown>;
            }[] = records.length
              ? records
              : [{ index: legacyClientRecordCountFor(checkType), record: {} }];
            return (
              <section key={section.id} className="rounded-lg bg-slate-50 p-3">
                <h3 className="mb-3 text-sm font-semibold text-slate-800">{section.label}</h3>
                <div className="space-y-3">
                  {displayedRecords.map(({ index, record }, recordIndex) => {
                    const recordId =
                      typeof record.id === 'string' ? record.id : undefined;
                    const linkedDocuments = (section.documents ?? []).some((document) =>
                      documents.some(
                        (item) =>
                          item.documentRequirementCode ===
                            `${checkType === 'REFERENCE' ? 'CLIENT_REFERENCE' : `CLIENT_${checkType}`}:${section.id}:${document.code}` &&
                          (!recordScopedDocuments || item.documentNumber === recordId),
                      ),
                    );
                    return (
                      <div
                        key={recordId ?? `${section.id}-${index}`}
                        className="rounded-lg border border-slate-200 bg-white p-3"
                      >
                        {section.repeatable && (
                          <div className="mb-3 flex items-center justify-between gap-2">
                            <p className="text-xs font-semibold text-slate-600">
                              {section.label} {recordIndex + 1}
                            </p>
                            {editing && records.length > (section.minItems ?? 0) && (
                              <button
                                type="button"
                                disabled={linkedDocuments}
                                onClick={() => removeLegacyClientRecord(checkType, index)}
                                className="text-xs font-semibold text-red-700 disabled:opacity-40"
                              >
                                Remove
                              </button>
                            )}
                          </div>
                        )}
                        <div className="grid gap-3 sm:grid-cols-2">
                          {section.fields
                            .filter(
                              (field) =>
                                field.enabled !== false &&
                                matchesSnapshotCondition(
                                  field.visibleWhen,
                                  record,
                                  {},
                                ),
                            )
                            .map((field) => (
                              <DynamicFormField
                                key={field.key}
                                field={field}
                                value={record[field.key]}
                                editing={editing}
                                onChange={(value) =>
                                  updateLegacyClientField(
                                    checkType,
                                    index,
                                    field.key,
                                    field.type === 'number' && typeof value === 'number'
                                      ? String(value)
                                      : value,
                                  )
                                }
                              />
                            ))}
                        </div>
                        {(section.documents ?? [])
                          .filter(
                            (document) =>
                              document.enabled !== false &&
                              matchesSnapshotCondition(
                                document.visibleWhen,
                                record,
                                {},
                              ),
                          )
                          .map((document) => {
                            const requirementCode =
                              `${checkType === 'REFERENCE' ? 'CLIENT_REFERENCE' : `CLIENT_${checkType}`}:${section.id}:${document.code}`;
                            const documentNumber =
                              recordScopedDocuments ? recordId : undefined;
                            return renderDynamicDocument(
                              document,
                              requirementCode,
                              documentNumber,
                              undefined,
                              `${requirementCode}:${documentNumber ?? 'form'}`,
                              !editing,
                            );
                          })}
                      </div>
                    );
                  })}
                </div>
                {editing &&
                  section.repeatable &&
                  records.length > 0 &&
                  records.length < (section.maxItems ?? 10) && (
                    <button
                      type="button"
                      onClick={() => addLegacyClientRecord(checkType)}
                      className="mt-3 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-white"
                    >
                      Add {section.label.toLowerCase()}
                    </button>
                  )}
              </section>
            );
          })}
        </div>
      </PortalCard>
    );
  };

  const renderLegacyPoliceForm = () => {
    const records = legacyPoliceHistory;
    const minRecords = legacyPoliceSections.length
      ? Math.max(
          ...legacyPoliceSections.map((section) =>
            section.repeatable === true ? section.minItems ?? 0 : 1,
          ),
        )
      : 0;
    const maxRecords = legacyPoliceSections.length
      ? Math.min(
          50,
          ...legacyPoliceSections.map((section) =>
            section.repeatable === true ? section.maxItems ?? 10 : 1,
          ),
        )
      : 0;
    return (
      <div className="space-y-4">
        {records.map((record, recordIndex) => (
          <section
            key={String(record.id)}
            className="rounded-xl border border-slate-200 bg-white p-4"
          >
            <div className="mb-4 flex items-center justify-between gap-3">
              <h3 className="text-sm font-semibold text-slate-900">
                Police verification address {recordIndex + 1}
              </h3>
              {editing && records.length > minRecords && (
                <button
                  type="button"
                  onClick={() =>
                    setLegacyPoliceHistory((current) =>
                      current.filter((_item, index) => index !== recordIndex),
                    )
                  }
                  className="text-xs font-semibold text-red-700 hover:underline"
                >
                  Remove
                </button>
              )}
            </div>
            <div className="space-y-4">
              {legacyPoliceSections.map((section) => (
                <section key={section.id}>
                  <h4 className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    {section.label}
                  </h4>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {section.fields
                      .filter(
                        (field) =>
                          field.enabled !== false &&
                          (!field.visibleWhen ||
                            record[field.visibleWhen.field] === field.visibleWhen.equals),
                      )
                      .map((field) => (
                        <DynamicFormField
                          key={field.key}
                          field={field}
                          value={record[field.key]}
                          editing={editing}
                          onChange={(value) =>
                            updateLegacyPoliceField(recordIndex, field.key, value)
                          }
                        />
                      ))}
                  </div>
                  {(section.documents ?? [])
                    .filter(
                      (document) =>
                        document.enabled !== false &&
                        (!document.visibleWhen ||
                          record[document.visibleWhen.field] === document.visibleWhen.equals),
                    )
                    .map((document) => {
                      const recordId = String(record.id);
                      const requirementCode =
                        `CLIENT_POLICE:${legacyPoliceFormType}:${section.id}:${document.code}`;
                      return renderDynamicDocument(
                        document,
                        requirementCode,
                        recordId,
                        undefined,
                        `${requirementCode}:${recordId}`,
                        candidate.policeVerificationHistory?.some(
                          (savedRecord) => savedRecord.id === recordId,
                        ) === true,
                      );
                    })}
                </section>
              ))}
            </div>
          </section>
        ))}
        {editing && legacyPoliceFormType && records.length < maxRecords && (
          <button
            type="button"
            onClick={() =>
              setLegacyPoliceHistory((current) => [
                ...current,
                { id: newRecordId('police') },
              ])
            }
            className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Add police verification address
          </button>
        )}
      </div>
    );
  };

  const formSections: Record<
    'details' | 'family' | 'identity' | 'address' | 'education' | 'employment',
    React.ReactNode
  > = {
    details: (
      <PortalCard
        icon={UserRound}
        title="Your details"
        description="Personal information submitted for this verification."
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <ReadonlyField
            label="Full name"
            value={editing ? draft.fullName : formatCandidateName(candidate)}
            required
            wide
            editing={editing}
            onChange={(value) => updateDraft('fullName', value)}
          />
          <ReadonlyField label="Email address" required {...fieldProps('email', 'email')} />
          <ReadonlyField label="Mobile number" required {...fieldProps('phone')} />
          <ReadonlyField label="Date of birth" required {...fieldProps('dateOfBirth', 'date')} />
          <ReadonlyField label="Gender" {...fieldProps('gender')} />
          <ReadonlyField
            label="Notes for the verification team"
            wide
            {...fieldProps('candidateNotes', 'textarea')}
          />
        </div>
      </PortalCard>
    ),
    family: (
      <PortalCard
        icon={Users}
        title="Family details"
        description="Family information supplied by the candidate."
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <ReadonlyField label="Father's name" {...fieldProps('fatherName')} />
          <ReadonlyField label="Mother's name" {...fieldProps('motherName')} />
          <ReadonlyField label="Marital status" {...fieldProps('maritalStatus')} />
          <ReadonlyField label="Husband / spouse name" {...fieldProps('spouseName')} />
          <ReadonlyField label="Number of children" {...fieldProps('childrenCount', 'number')} />
        </div>
      </PortalCard>
    ),
    identity: (
      <div className="space-y-4">
        <div className="px-1">
          <h2 className="text-lg font-semibold">ID numbers and documents</h2>
          <p className="mt-1 text-sm text-slate-600">
            Identity details and uploaded copies saved from the candidate portal.
          </p>
          <p className="mt-2 flex items-center gap-1.5 text-xs text-slate-500">
            <Lock size={13} aria-hidden="true" />
            Private candidate information. Access is limited to authorized staff.
          </p>
        </div>
        {enabledIdentity.map((field) => (
          <PortalCard key={field.key} icon={Hash} title={field.label}>
            <div className="grid gap-4 sm:grid-cols-2">
              <ReadonlyField
                label="Number"
                required={config[field.key].required}
                {...fieldProps(field.key)}
              />
              <div className="sm:col-span-2">
                <h3 className="mb-2 text-sm font-medium text-slate-700">
                  Uploaded identity document
                </h3>
                {renderDocuments(
                  documentsFor([field.documentType]),
                  'No identity document uploaded.',
                )}
              </div>
              {editing && onUploadDocument && (
                <div className="sm:col-span-2">
                  <CandidateDocumentUploader
                    options={[
                      {
                        value: field.documentType,
                        label: field.label,
                        documentType: field.documentType,
                      },
                    ]}
                    onUpload={onUploadDocument}
                    accent={accent}
                    title={`Upload ${field.label} document`}
                    defaultValue={field.documentType}
                  />
                </div>
              )}
            </div>
          </PortalCard>
        ))}
        {customForms.some((form) => form.category === 'IDENTITY') && (
          <PortalCard icon={FileText} title="Additional identity forms">
            {renderCustomForms('IDENTITY')}
          </PortalCard>
        )}
        {renderSupportingDocuments('IDENTITY')}
      </div>
    ),
    address: (
      <div className="space-y-5">
        <PortalCard
          icon={MapPin}
          title="Current and permanent address"
          description="Addresses supplied for this verification."
        >
          <div className="grid gap-4 sm:grid-cols-2">
            {config.address.currentAddressEnabled && (
              <ReadonlyField
                label="Current address"
                required={config.address.currentAddressRequired}
                wide
                {...fieldProps('currentAddress', 'textarea')}
              />
            )}
            {config.address.permanentAddressEnabled && (
              <ReadonlyField
                label="Permanent address"
                required={config.address.permanentAddressRequired}
                wide
                {...fieldProps('permanentAddress', 'textarea')}
              />
            )}
            {!(config.address.verificationLocations ?? []).length &&
              config.address.showVerificationLocationSelector && (
                <div className="sm:col-span-2">
                  <p className="mb-2 text-sm font-medium text-slate-700">
                    Addresses selected for verification
                  </p>
                  {editing ? (
                    <div className="flex flex-wrap gap-4">
                      {(['current', 'permanent'] as const).map((location) => (
                        <label
                          key={location}
                          className="flex items-center gap-2 text-sm text-slate-700"
                        >
                          <input
                            type="checkbox"
                            checked={addressVerificationLocations.includes(location)}
                            onChange={(event) =>
                              setAddressVerificationLocations((current) =>
                                event.target.checked
                                  ? [...current, location]
                                  : current.filter((value) => value !== location),
                              )
                            }
                          />
                          {location === 'current' ? 'Current address' : 'Permanent address'}
                        </label>
                      ))}
                    </div>
                  ) : (
                    <p className="text-sm text-slate-800">
                      {candidate.addressVerificationLocations?.length
                        ? candidate.addressVerificationLocations
                            .map((location) =>
                              location === 'current' ? 'Current address' : 'Permanent address',
                            )
                            .join(', ')
                        : 'Not provided'}
                    </p>
                  )}
                </div>
              )}
          </div>
        </PortalCard>
        <PortalCard icon={FileCheck} title="Address verification documents">
          {(config.address.verificationLocations ?? []).map((location) => (
            <div key={location} className="mb-4">
              <h3 className="mb-2 text-sm font-semibold">Address proof for {location} address</h3>
              <p className="mb-2 text-xs text-slate-600">
                Candidate must upload at least one enabled address proof for this location.
              </p>
              {renderDocuments(
                documentsFor(
                  CANDIDATE_ADDRESS_DOCUMENT_TYPES.map(({ type }) => type),
                  `ADDRESS_VERIFICATION:${location}`,
                ),
                `No ${location} address proof uploaded.`,
              )}
            </div>
          ))}
          {config.address.requireAnyDocument && (
            <p className="mb-3 text-xs font-medium text-slate-700">
              At least one enabled address document is required.
            </p>
          )}
          {renderDocuments(
            documents.filter(
              (document) =>
                CANDIDATE_ADDRESS_DOCUMENT_TYPES.some(
                  ({ type }) => type === document.documentType,
                ) && !document.documentNumber?.startsWith('ADDRESS_VERIFICATION:'),
            ),
            'No unassigned address documents uploaded.',
          )}
        </PortalCard>
      </div>
    ),
    education: (
      <div className="space-y-5">
        <PortalCard
          icon={GraduationCap}
          title="Qualification"
          description="Education details submitted by the candidate."
        >
          {visibleEducationHistory.length > 0 ? (
            <div className="space-y-4">
              {visibleEducationHistory.map((record, index) => {
                const linkedDocuments = record.id
                  ? documents.filter((document) => document.documentNumber === record.id)
                  : [];
                return (
                  <div
                    key={record.id ?? `${record.qualification}-${index}`}
                    className="rounded-xl border border-slate-200 p-4"
                  >
                    <div className="mb-3 flex items-center justify-between gap-3">
                      <h3 className="text-sm font-semibold">
                        {record.qualification || `Qualification ${index + 1}`}
                      </h3>
                      {editing && (
                        <button
                          type="button"
                          onClick={() =>
                            setEducationHistory((current) =>
                              current.filter((_item, row) => row !== index),
                            )
                          }
                          className="text-xs font-semibold text-red-700 hover:underline"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <ReadonlyField
                        label="Qualification"
                        value={record.qualification}
                        editing={editing}
                        onChange={(value) => updateEducationField(index, 'qualification', value)}
                      />
                      <ReadonlyField
                        label="Course or degree"
                        value={record.courseName}
                        editing={editing}
                        onChange={(value) => updateEducationField(index, 'courseName', value)}
                      />
                      <ReadonlyField
                        label="Institution"
                        value={record.institutionName}
                        editing={editing}
                        onChange={(value) => updateEducationField(index, 'institutionName', value)}
                      />
                      <ReadonlyField
                        label="University or board"
                        value={record.universityName}
                        editing={editing}
                        onChange={(value) => updateEducationField(index, 'universityName', value)}
                      />
                      <ReadonlyField
                        label="Year of passing"
                        value={record.yearOfPassing}
                        editing={editing}
                        onChange={(value) => updateEducationField(index, 'yearOfPassing', value)}
                      />
                      <ReadonlyField
                        label="Grade or percentage"
                        value={record.gradeOrPercentage}
                        editing={editing}
                        onChange={(value) =>
                          updateEducationField(index, 'gradeOrPercentage', value)
                        }
                      />
                    </div>
                    <div className="mt-4">
                      {renderDocuments(
                        linkedDocuments,
                        'No certificate uploaded for this qualification.',
                        canEdit,
                      )}
                    </div>
                    {canEdit && onUploadDocument && educationUploadOptions.length > 0 && (
                      <div className="mt-4">
                        <CandidateDocumentUploader
                          options={educationUploadOptions}
                          onUpload={onUploadDocument}
                          accent={accent}
                          title={`Add document for ${record.qualification || `Qualification ${index + 1}`}`}
                          defaultDocumentNumber={record.id ?? `education-${index + 1}`}
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : editing ? (
            <p className="text-sm text-slate-500">
              No education records. Add one to edit the candidate’s education details.
            </p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              <ReadonlyField label="Highest qualification" value={candidate.highestQualification} />
              <ReadonlyField label="Course or degree" value={candidate.courseName} />
              <ReadonlyField label="Institution" value={candidate.institutionName} />
              <ReadonlyField label="University or board" value={candidate.universityName} />
              <ReadonlyField label="Year of passing" value={candidate.yearOfPassing} />
              <ReadonlyField label="Grade or percentage" value={candidate.gradeOrPercentage} />
            </div>
          )}
          {editing && educationHistory.length < 5 && (
            <button
              type="button"
              onClick={() =>
                setEducationHistory((current) => [
                  ...current,
                  {
                    id: newRecordId('education'),
                    qualification: null,
                    courseName: null,
                    institutionName: null,
                    universityName: null,
                    yearOfPassing: null,
                    gradeOrPercentage: null,
                  },
                ])
              }
              className="mt-4 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Add education record
            </button>
          )}
        </PortalCard>
        <PortalCard icon={FileCheck} title="Unassigned education documents">
          {renderDocuments(
            educationDocumentsForPreview,
            'No unassigned education documents uploaded.',
          )}
        </PortalCard>
      </div>
    ),
    employment: (
      <div className="space-y-5">
        <PortalCard
          icon={BriefcaseBusiness}
          title="Employment history"
          description="Employment details submitted by the candidate."
        >
          {visibleEmploymentHistory.length > 0 ? (
            <div className="space-y-4">
              {visibleEmploymentHistory.map(({ record, index }) => (
                <div
                  key={`${record.employerName}-${index}`}
                  className="rounded-xl border border-slate-200 p-4"
                >
                  <div className="mb-3 flex items-center justify-between gap-3">
                    <h3 className="text-sm font-semibold">
                      {record.isFresher
                        ? 'Candidate marked as fresher'
                        : record.employerName || `Employment ${index + 1}`}
                    </h3>
                    {editing && !record.isCurrent && (
                      <button
                        type="button"
                        onClick={() =>
                          setEmploymentHistory((current) =>
                            current.filter((_item, row) => row !== index),
                          )
                        }
                        className="text-xs font-semibold text-red-700 hover:underline"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                  {!record.isFresher && (
                    <div className="grid gap-4 sm:grid-cols-2">
                      <ReadonlyField
                        label="Employer"
                        value={record.employerName}
                        editing={editing}
                        onChange={(value) => updateEmploymentField(index, 'employerName', value)}
                      />
                      <ReadonlyField
                        label="Employee ID"
                        value={record.employeeId}
                        editing={editing}
                        onChange={(value) => updateEmploymentField(index, 'employeeId', value)}
                      />
                      <ReadonlyField
                        label="Designation"
                        value={record.designation}
                        editing={editing}
                        onChange={(value) => updateEmploymentField(index, 'designation', value)}
                      />
                      <ReadonlyField
                        label="Department"
                        value={record.department}
                        editing={editing}
                        onChange={(value) => updateEmploymentField(index, 'department', value)}
                      />
                      <ReadonlyField
                        label="Employment type"
                        value={record.employmentType}
                        editing={editing}
                        onChange={(value) => updateEmploymentField(index, 'employmentType', value)}
                      />
                      <ReadonlyField
                        label="Joining date"
                        value={record.startDate}
                        editing={editing}
                        type="date"
                        onChange={(value) => updateEmploymentField(index, 'startDate', value)}
                      />
                      <ReadonlyField
                        label="End date"
                        value={record.endDate}
                        editing={editing && !record.isCurrent}
                        type="date"
                        onChange={(value) => updateEmploymentField(index, 'endDate', value)}
                      />
                      <ReadonlyField
                        label="Work location"
                        value={record.workLocation}
                        editing={editing}
                        onChange={(value) => updateEmploymentField(index, 'workLocation', value)}
                      />
                      <ReadonlyField
                        label="Employer HR contact name"
                        value={record.employerHrName}
                        editing={editing}
                        onChange={(value) => updateEmploymentField(index, 'employerHrName', value)}
                      />
                      <ReadonlyField
                        label="Employer HR contact number"
                        value={record.employerHrPhone}
                        editing={editing}
                        onChange={(value) => updateEmploymentField(index, 'employerHrPhone', value)}
                      />
                      <ReadonlyField
                        label="Employer HR email"
                        value={record.employerHrEmail}
                        editing={editing}
                        type="email"
                        onChange={(value) => updateEmploymentField(index, 'employerHrEmail', value)}
                      />
                    </div>
                  )}
                  {editing && record.isCurrent && (
                    <label className="mb-3 flex items-center gap-2 text-sm text-slate-700">
                      <input
                        type="checkbox"
                        checked={record.isFresher === true}
                        onChange={(event) =>
                          setEmploymentHistory((current) =>
                            current.map((item, row) =>
                              row === index ? { ...item, isFresher: event.target.checked } : item,
                            ),
                          )
                        }
                      />
                      Candidate marked as fresher
                    </label>
                  )}
                  <div className="mt-4">
                    {renderDocuments(
                      record.id
                        ? documents.filter((document) => document.documentNumber === record.id)
                        : documentsFor(['SALARY_SLIP', 'EXPERIENCE_LETTER']),
                      'No documents uploaded for this employment record.',
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : config.currentEmploymentEnabled ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <ReadonlyField label="Current employer" value={candidate.currentEmployer} />
              <ReadonlyField label="Employee ID" value={candidate.employeeId} />
              <ReadonlyField label="Designation" value={candidate.employeeDesignation} />
              <ReadonlyField label="Department" value={candidate.employeeDepartment} />
              <ReadonlyField label="Employment type" value={candidate.employmentType} />
              <ReadonlyField label="Joining date" value={candidate.joiningDate} />
              <ReadonlyField label="Work location" value={candidate.workLocation} />
              <ReadonlyField label="Employer HR contact name" value={candidate.employerHrName} />
              <ReadonlyField label="Employer HR contact number" value={candidate.employerHrPhone} />
              <ReadonlyField label="Employer HR email" value={candidate.employerHrEmail} />
            </div>
          ) : (
            <p className="text-sm text-slate-500">No past employment details submitted.</p>
          )}
          {editing && employmentHistory.length < config.maxPastEmploymentRecords + 1 && (
            <button
              type="button"
              onClick={() =>
                setEmploymentHistory((current) => [
                  ...current,
                  {
                    id: newRecordId('employment-past'),
                    isCurrent: false,
                    employerName: null,
                    employeeId: null,
                    designation: null,
                    department: null,
                    employmentType: null,
                    startDate: null,
                    endDate: null,
                    workLocation: null,
                    employerHrName: null,
                    employerHrPhone: null,
                    employerHrEmail: null,
                  },
                ])
              }
              className="mt-4 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Add past employment
            </button>
          )}
        </PortalCard>
        <PortalCard icon={FileCheck} title="Employment documents">
          {renderDocuments(
            employmentDocumentsForPreview(
              CANDIDATE_EMPLOYMENT_DOCUMENT_TYPES.map(({ type }) => type),
            ),
            'No employment documents uploaded.',
          )}
          {canEdit && onUploadDocument && employmentUploadOptions.length > 0 && (
            <div className="mt-4">
              <CandidateDocumentUploader
                options={employmentUploadOptions}
                onUpload={onUploadDocument}
                accent={accent}
                title="Add employment document"
                defaultDocumentNumber="employment-current"
              />
            </div>
          )}
        </PortalCard>
      </div>
    ),
  };

  const overviewItems = [
    {
      key: 'details' as const,
      label: 'Your details',
      description: 'Personal and contact information',
      enabled: true,
    },
    {
      key: 'family' as const,
      label: 'Family details',
      description: 'Parent, spouse and dependent information',
      enabled: isTabVisible('family'),
    },
    {
      key: 'identity' as const,
      label: 'ID numbers',
      description: 'Identity values and document copies',
      enabled: isTabVisible('identity'),
    },
    {
      key: 'address' as const,
      label: 'Address',
      description: 'Current and permanent address details',
      enabled: isTabVisible('address'),
    },
    {
      key: 'education' as const,
      label: 'Qualification',
      description: 'Education history and certificates',
      enabled: isTabVisible('education'),
    },
    {
      key: 'employment' as const,
      label: 'Employment',
      description: 'Current and past employment records',
      enabled: isTabVisible('employment'),
    },
    {
      key: 'police' as const,
      label: 'Police verification',
      description: 'Police verification details and supporting documents',
      enabled: isTabVisible('police'),
    },
  ].filter((item) => item.enabled);

  const fullName = formatCandidateName(candidate);
  const consent = [...(candidate.consents ?? [])].sort(
    (a, b) =>
      new Date(b.consentedAt ?? b.createdAt).getTime() -
      new Date(a.consentedAt ?? a.createdAt).getTime(),
  )[0];

  return (
    <main
      className={
        compact
          ? 'space-y-5 text-slate-900'
          : 'rounded-2xl bg-[#f5f7f6] p-3 text-slate-900 sm:p-5'
      }
    >
      <div className={compact ? 'space-y-5' : 'mx-auto max-w-4xl space-y-5'}>
        <header className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="h-1.5" style={{ backgroundColor: accent }} />
          <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-6 sm:py-5">
            <div className={compact ? 'hidden' : 'flex min-w-0 items-center gap-4'}>
              <div className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-xl border border-slate-200 bg-slate-50 sm:h-16 sm:w-16">
                {logo ? (
                  <Image
                    src={logo}
                    alt={`${companyName} logo`}
                    width={128}
                    height={72}
                    unoptimized
                    className="h-full w-full object-contain p-1.5"
                  />
                ) : (
                  <span
                    className="text-lg font-bold text-white"
                    style={{ backgroundColor: accent }}
                  >
                    {companyName.slice(0, 2).toUpperCase()}
                  </span>
                )}
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500">
                  Candidate verification portal
                </p>
                <p className="mt-1 truncate text-lg font-semibold text-slate-950 sm:text-xl">
                  {companyName}
                </p>
                {clientName && (
                  <p className="mt-0.5 truncate text-sm text-slate-600">
                    On behalf of {clientName}
                  </p>
                )}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {canEdit &&
                onSave &&
                (editing ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setDraft(createDraft(candidate));
                        setEducationHistory(createEducationHistory(candidate));
                        setEmploymentHistory(createEmploymentHistory(candidate));
                        setReferenceChecks(createReferenceChecks(candidate));
                        setAddressVerificationLocations(
                          candidate.addressVerificationLocations ?? [],
                        );
                        setAddressDetails(candidate.addressDetails ?? {});
                        setDynamicFormResponses(
                          createPoliceFormResponses(
                            policeSnapshotForms,
                            candidate.candidateDynamicForm?.responses ?? {},
                          ),
                        );
                        setLegacyPoliceHistory(createPoliceHistory(candidate));
                        setEditing(false);
                        setSaveError('');
                      }}
                      disabled={saving}
                      className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 disabled:opacity-50"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => void saveCandidateForm()}
                      disabled={saving}
                      className="rounded-lg px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
                      style={{ backgroundColor: accent }}
                    >
                      {saving ? 'Saving…' : 'Save changes'}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setEditing(true);
                      setSaveError('');
                    }}
                    className="rounded-lg px-3 py-2 text-xs font-semibold text-white"
                    style={{ backgroundColor: accent }}
                  >
                    Edit candidate form
                  </button>
                ))}
              <span className="inline-flex w-fit shrink-0 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700">
                <Lock size={14} style={{ color: accent }} aria-hidden="true" />
                {canEdit ? 'Company access · Saved answers' : 'Company-only preview · Read only'}
              </span>
            </div>
          </div>
        </header>

        <section className={compact ? 'hidden' : 'px-1 sm:px-2'}>
          <p className="text-xs font-semibold uppercase tracking-[0.1em]" style={{ color: accent }}>
            Verification request
          </p>
          <h2 className="mt-1 text-2xl font-semibold leading-tight tracking-tight text-slate-950 sm:text-3xl">
            Candidate form for {fullName}
          </h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
            This is the saved form data from the candidate portal. Company access remains available
            even when the candidate&apos;s portal link has expired.
          </p>
        </section>

        {saveError && (
          <p
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            {saveError}
          </p>
        )}

        {!hideNavigation && (
          <nav
            className="sticky top-0 z-10 -mx-1 bg-[#f5f7f6]/95 px-1 py-2 backdrop-blur"
            aria-label="Candidate form sections"
          >
            <div
              role="tablist"
              className="flex gap-1 overflow-x-auto rounded-xl border border-slate-200 bg-white p-1 shadow-sm"
            >
              {visibleTabs.map(({ key, label, icon: Icon }) => {
                const selected = currentTab === key;
                return (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    id={`candidate-preview-tab-${key}`}
                    aria-selected={selected}
                    aria-controls={`candidate-preview-panel-${key}`}
                    onClick={() => setActiveTab(key)}
                    className={`flex shrink-0 items-center justify-center gap-1.5 rounded-lg px-3 py-2.5 text-sm font-semibold transition ${selected ? 'text-white shadow-sm' : 'text-slate-600 hover:bg-slate-50'}`}
                    style={selected ? { backgroundColor: accent } : undefined}
                  >
                    <Icon size={15} aria-hidden="true" />
                    <span className="whitespace-nowrap">{label}</span>
                    {key !== 'overview' && (
                      <Check
                        size={12}
                        className={selected ? 'text-white' : 'text-emerald-600'}
                        aria-hidden="true"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </nav>
        )}

        <div
          role="tabpanel"
          id={`candidate-preview-panel-${currentTab}`}
          aria-labelledby={hideNavigation ? undefined : `candidate-preview-tab-${currentTab}`}
          className="space-y-5"
        >
          {currentTab === 'overview' && (
            <>
              <section className="rounded-xl border border-slate-200 bg-white p-4">
                <h3 className="text-sm font-semibold text-slate-900">Questions or corrections?</h3>
                <p className="mt-1 text-sm leading-5 text-slate-600">
                  {canEdit
                    ? 'Edit saved form answers and manage candidate-submitted documents here. Consent and verification checks remain read only.'
                    : 'This company preview is read only. The information shown below is saved from the candidate&apos;s portal submission.'}
                </p>
                <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2 text-sm text-slate-700">
                  {supportEmail && <span>{supportEmail}</span>}
                  {supportPhone && <span>{supportPhone}</span>}
                  {!supportEmail && !supportPhone && (
                    <span>
                      Contact the candidate or your verification support team for corrections.
                    </span>
                  )}
                </div>
              </section>
              <PortalCard
                icon={FileCheck}
                title="What to fill in"
                description={`Form sections and requirements configured${clientName ? ` for ${clientName}` : ' for this verification'}.`}
              >
                <ol className="space-y-3">
                  {overviewItems.map((item, index) => (
                    <li
                      key={item.key}
                      className="rounded-xl border border-slate-200 bg-slate-50 p-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <h3 className="text-sm font-semibold">
                            {index + 1}. {item.label}
                          </h3>
                          <p className="mt-1 text-sm text-slate-600">{item.description}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setActiveTab(item.key)}
                          className="text-xs font-semibold hover:underline"
                          style={{ color: accent }}
                        >
                          Open section
                        </button>
                      </div>
                    </li>
                  ))}
                  {customForms.map((form) => (
                    <li
                      key={form.id}
                      className="rounded-xl border border-slate-200 bg-slate-50 p-4"
                    >
                      <h3 className="text-sm font-semibold">
                        {form.name}
                        {form.required && <span className="ml-1 text-red-600">*</span>}
                      </h3>
                      <p className="mt-1 text-sm text-slate-600">
                        Configured form · {form.category.replaceAll('_', ' ')}
                      </p>
                    </li>
                  ))}
                </ol>
              </PortalCard>
              {candidate.intakeProgress?.pending?.length ? (
                <PortalCard icon={FileCheck} title="Information still required">
                  <ul className="list-inside list-disc space-y-1 text-sm text-slate-700">
                    {candidate.intakeProgress.pending.map((item) => (
                      <li key={item.key}>{item.label}</li>
                    ))}
                  </ul>
                </PortalCard>
              ) : null}
            </>
          )}

          {(
            ['details', 'family', 'identity', 'address', 'education', 'employment'] as const
          ).includes(
            currentTab as 'details' | 'family' | 'identity' | 'address' | 'education' | 'employment',
          ) &&
            !(currentTab === 'education' && usesConfiguredEducation) &&
            !(currentTab === 'employment' && usesConfiguredEmployment) &&
            !(currentTab === 'address' && usesConfiguredAddress) &&
            formSections[currentTab as keyof typeof formSections]}
          {currentTab === 'address' &&
            usesConfiguredAddress &&
            !hasSnapshotFormForTab('address') &&
            renderConfiguredAddressForm()}
          {currentTab === 'bgv' && (
            <PortalCard icon={FileText} title="BGV forms">
              {renderCustomForms('BGV')}
            </PortalCard>
          )}
          {currentTab === 'reference' && (
            <>
              {!usesConfiguredReference && (
                <PortalCard icon={Users} title="Professional references">
                {referenceChecks.length ? (
                  <div className="space-y-4">
                    {referenceChecks.map((reference, index) => (
                      <section
                        key={reference.id}
                        className="rounded-xl border border-slate-200 p-4"
                      >
                        <div className="mb-3 flex items-center justify-between gap-3">
                          <h3 className="text-sm font-semibold">Reference {index + 1}</h3>
                          {editing && (
                            <button
                              type="button"
                              onClick={() =>
                                setReferenceChecks((current) =>
                                  current.filter((_item, row) => row !== index),
                                )
                              }
                              className="text-xs font-semibold text-red-700 hover:underline"
                            >
                              Remove
                            </button>
                          )}
                        </div>
                        <div className="grid gap-4 sm:grid-cols-2">
                          <ReadonlyField
                            label="Full name"
                            value={reference.name}
                            editing={editing}
                            onChange={(value) => updateReferenceField(index, 'name', value)}
                          />
                          <ReadonlyField
                            label="Relationship"
                            value={reference.relationship}
                            editing={editing}
                            onChange={(value) => updateReferenceField(index, 'relationship', value)}
                          />
                          <ReadonlyField
                            label="Designation"
                            value={reference.designation}
                            editing={editing}
                            onChange={(value) => updateReferenceField(index, 'designation', value)}
                          />
                          <ReadonlyField
                            label="Company name"
                            value={reference.organization}
                            editing={editing}
                            onChange={(value) => updateReferenceField(index, 'organization', value)}
                          />
                          <ReadonlyField
                            label="Official email ID"
                            value={reference.email}
                            editing={editing}
                            type="email"
                            onChange={(value) => updateReferenceField(index, 'email', value)}
                          />
                          <ReadonlyField
                            label="Contact number"
                            value={reference.phone}
                            editing={editing}
                            onChange={(value) => updateReferenceField(index, 'phone', value)}
                          />
                          <ReadonlyField
                            label="Working period from"
                            value={reference.workingPeriodFrom}
                            editing={editing}
                            onChange={(value) =>
                              updateReferenceField(index, 'workingPeriodFrom', value)
                            }
                          />
                          <ReadonlyField
                            label="Working period to"
                            value={reference.workingPeriodTo}
                            editing={editing}
                            onChange={(value) =>
                              updateReferenceField(index, 'workingPeriodTo', value)
                            }
                          />
                          <ReadonlyField
                            label="Candidate's designation"
                            value={reference.candidateDesignation}
                            editing={editing}
                            onChange={(value) =>
                              updateReferenceField(index, 'candidateDesignation', value)
                            }
                          />
                          <ReadonlyField
                            label="Candidate's department"
                            value={reference.candidateDepartment}
                            editing={editing}
                            onChange={(value) =>
                              updateReferenceField(index, 'candidateDepartment', value)
                            }
                          />
                          <ReadonlyField
                            label="LinkedIn profile"
                            value={reference.linkedInProfile}
                            editing={editing}
                            onChange={(value) =>
                              updateReferenceField(index, 'linkedInProfile', value)
                            }
                          />
                        </div>
                      </section>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-slate-500">No professional references submitted.</p>
                )}
                {editing && referenceChecks.length < 5 && (
                  <button
                    type="button"
                    onClick={() =>
                      setReferenceChecks((current) => [
                        ...current,
                        {
                          id: newRecordId('reference'),
                          name: null,
                          relationship: null,
                          designation: null,
                          organization: null,
                          email: null,
                          phone: null,
                          workingPeriodFrom: null,
                          workingPeriodTo: null,
                          candidateDesignation: null,
                          candidateDepartment: null,
                          linkedInProfile: null,
                        },
                      ])
                    }
                    className="mt-4 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Add reference
                  </button>
                )}
                </PortalCard>
              )}
              {hasConfiguredFormFor('REFERENCE') && (
                <PortalCard icon={Users} title="Reference check forms">
                  {renderCustomForms('REFERENCE')}
                </PortalCard>
              )}
            </>
          )}
          {currentTab === 'court' && (
            <>
              <PortalCard icon={ShieldCheck} title="Court check">
                {renderCustomForms('COURT')}
              </PortalCard>
              {renderSupportingDocuments('COURT')}
            </>
          )}
          {currentTab === 'cibil' && (
            <>
              <PortalCard icon={FileCheck} title="CIBIL forms">
                {renderCustomForms('CIBIL')}
              </PortalCard>
              {renderSupportingDocuments('CIBIL')}
            </>
          )}
          {currentTab === 'world' && (
            <>
              <PortalCard icon={ShieldCheck} title="World check">
                {renderCustomForms('WORLD')}
              </PortalCard>
              {renderSupportingDocuments('WORLD')}
            </>
          )}
          {currentTab === 'socialMedia' && (
            <>
              <PortalCard icon={FileText} title="Social media check">
                {renderCustomForms('SOCIAL_MEDIA')}
              </PortalCard>
              {renderSupportingDocuments('SOCIAL_MEDIA')}
            </>
          )}
          {currentTab === 'police' && (
            <div className="space-y-4">
              {hasDynamicCaseSnapshot ? (
                <PortalCard
                  icon={ShieldCheck}
                  title="Police verification"
                  description="Police verification details captured for this candidate's selected checks."
                >
                  {policeSnapshotForms.length ? (
                    renderSnapshotForms(policeSnapshotForms)
                  ) : (
                    <p className="text-sm text-slate-500">
                      No police verification details are configured for this case.
                    </p>
                  )}
                  {documentError && (
                    <p role="alert" className="mt-3 text-sm text-red-700">
                      {documentError}
                    </p>
                  )}
                </PortalCard>
              ) : legacyPoliceSections.length ? (
                <PortalCard
                  icon={ShieldCheck}
                  title="Police verification"
                  description="Police verification details captured from the client-configured form."
                >
                  {renderLegacyPoliceForm()}
                  {documentError && (
                    <p role="alert" className="mt-3 text-sm text-red-700">
                      {documentError}
                    </p>
                  )}
                </PortalCard>
              ) : null}
              {hasConfiguredFormFor('POLICE_VERIFICATION') && (
                <PortalCard icon={ShieldCheck} title="Police verification documents">
                  {renderCustomForms('POLICE_VERIFICATION')}
                </PortalCard>
              )}
              {!hasDynamicCaseSnapshot &&
                !legacyPoliceSections.length &&
                !hasConfiguredFormFor('POLICE_VERIFICATION') && (
                  <PortalCard icon={ShieldCheck} title="Police verification">
                    <p className="text-sm text-slate-500">
                      No police verification information has been submitted.
                    </p>
                  </PortalCard>
                )}
            </div>
          )}
          {currentTab === 'other' && (
            <>
              <PortalCard icon={FileCheck} title="Other checks">
                <div className="space-y-5">
                  {renderCustomForms('OTHER_CHECKS')}
                  {renderCustomForms('OTHER')}
                </div>
                {canEdit && onUploadDocument && otherCheckUploadOptions.length > 0 && (
                  <div className="mt-4">
                    <CandidateDocumentUploader
                      options={otherCheckUploadOptions}
                      onUpload={onUploadDocument}
                      accent={accent}
                      title="Add other-check document"
                      defaultValue="OTHER_CHECKS_SUPPORT"
                    />
                  </div>
                )}
              </PortalCard>
              {renderSupportingDocuments('OTHER_CHECKS')}
            </>
          )}
          {currentTab === 'documents' && (
            <PortalCard
              icon={FileCheck}
              title="Uploaded documents"
              description="Candidate-submitted files. Verification-check documents are managed separately."
            >
              {canEdit && onUploadDocument && (
                <div className="mb-5">
                  <CandidateDocumentUploader
                    options={uploadOptions}
                    onUpload={onUploadDocument}
                    accent={accent}
                    title="Add a document"
                    defaultValue="OTHER:OTHER"
                  />
                </div>
              )}
              {documentError && !(canEdit && onUploadDocument) && (
                <p role="alert" className="mb-3 text-sm text-red-700">
                  {documentError}
                </p>
              )}
              {renderDocuments(
                documents,
                'No candidate documents have been uploaded yet.',
                canEdit,
              )}
            </PortalCard>
          )}
          {currentTab === 'consent' && (
            <PortalCard
              icon={ShieldCheck}
              title="Review & submit"
              description="Consent status recorded for this candidate."
            >
              {consent ? (
                <dl className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <dt className="text-xs font-medium text-slate-500">Consent status</dt>
                    <dd className="mt-1 text-sm font-medium">
                      {consent.revokedAt ? 'Revoked' : consent.consentGiven ? 'Given' : 'Not given'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-medium text-slate-500">Submitted</dt>
                    <dd className="mt-1 text-sm">
                      {consent.consentedAt
                        ? (
                            <time dateTime={consent.consentedAt}>
                              {new Date(consent.consentedAt).toLocaleString('en-IN')}
                            </time>
                          )
                        : consent.consentGiven
                          ? 'Consent time was not recorded.'
                          : 'Not submitted'}
                    </dd>
                  </div>
                  {consent.revokedAt && (
                    <div>
                      <dt className="text-xs font-medium text-slate-500">Revoked</dt>
                      <dd className="mt-1 text-sm">
                        <time dateTime={consent.revokedAt}>
                          {new Date(consent.revokedAt).toLocaleString('en-IN')}
                        </time>
                      </dd>
                    </div>
                  )}
                  {consent.consentVersion && (
                    <div>
                      <dt className="text-xs font-medium text-slate-500">Consent version</dt>
                      <dd className="mt-1 text-sm">{consent.consentVersion}</dd>
                    </div>
                  )}
                  <div className="sm:col-span-2">
                    <dt className="text-xs font-medium text-slate-500">Full consent message</dt>
                    <dd className="mt-1 whitespace-pre-wrap break-words rounded-lg bg-slate-50 p-3 text-sm leading-6 text-slate-700">
                      {consent.consentText || 'Consent message was not recorded.'}
                    </dd>
                  </div>
                </dl>
              ) : (
                <p className="text-sm text-slate-600">No consent submission is recorded.</p>
              )}
            </PortalCard>
          )}
          {currentTab !== 'police' && renderSnapshotFormTab(currentTab)}
          {currentTab !== 'police' && renderLegacyClientFormTab(currentTab)}
          {currentTab === 'reference' && renderSupportingDocuments('REFERENCE')}
        </div>
        <p className="px-1 pb-1 text-center text-xs text-slate-500">
          {editing
            ? 'Edit saved candidate answers. Verification-check documents, consent, and check results remain read only.'
            : 'Company access to this saved form is available regardless of candidate portal status.'}
        </p>
      </div>
    </main>
  );
}
