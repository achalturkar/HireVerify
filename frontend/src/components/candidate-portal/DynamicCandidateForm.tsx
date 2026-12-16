'use client';

import { useCallback, useEffect, useState } from 'react';
import type { CSSProperties } from 'react';
import Image from 'next/image';
import {
  Check,
  FileCheck,
  FileText,
  LayoutDashboard,
  Loader2,
  Lock,
  MapPin,
  ShieldCheck,
  Trash2,
  Upload,
  UserRound,
} from 'lucide-react';
import api from '@/services/api';
import CandidateFormTemplateUpload from '@/src/components/candidate-portal/CandidateFormTemplateUpload';
import { resolveLogoUrl } from '@/src/lib/logo';
import {
  candidatePortalFileUrl,
  getCandidateAccessibleCustomForms,
} from '@/src/lib/candidate-portal-forms';
import type { CandidateFormConfig } from '@/src/types/client';
import type {
  CandidateDynamicDocument,
  CandidateDynamicField,
  CandidateDynamicSection,
  CandidateFormDefinition,
} from '@/src/types/bgv';

type DynamicForm = {
  checkType: string;
  templateName: string;
  formKey: string;
  definition: CandidateFormDefinition;
};
type DynamicDocument = {
  id: string;
  caseId?: string | null;
  documentNumber?: string | null;
  documentRequirementCode?: string | null;
  fileName: string;
  fileUrl?: string;
  uploadedAt: string;
  verificationStatus: string;
};
type DynamicPortal = {
  company: { name: string; logoUrl?: string | null; primaryColor?: string | null };
  client?: { name: string; supportEmail?: string | null; supportPhone?: string | null } | null;
  candidate: { fullName?: string; firstName?: string | null; email?: string | null };
  case: {
    id: string;
    caseNumber: string;
    status: string;
    formConfigSnapshot: { forms: DynamicForm[]; selectedCheckTypes?: string[] };
    formSubmission?: {
      responses?: Record<string, Record<string, unknown>>;
      status?: string;
      referenceNumber?: string | null;
    } | null;
  };
  candidateFormConfig?: CandidateFormConfig;
  documents: DynamicDocument[];
  progress: {
    pending: { key: string; label: string; type: string; requirementCode?: string }[];
    consentReady: boolean;
    consentComplete: boolean;
    formLocked: boolean;
    uploadsLocked: boolean;
  };
  invitation: { expiresAt: string };
};
type Responses = Record<string, Record<string, unknown>>;
type RecordValues = Record<string, unknown>;

const POLICE_FORM_TYPES = new Set(['POLICE', 'POLICE_VERIFICATION', 'POLICE_RECORD']);
const createPoliceRecordId = () => {
  const randomId =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return `police-address-${randomId}`;
};
const isPoliceForm = (form: DynamicForm) => POLICE_FORM_TYPES.has(form.checkType);

const addPoliceRecordIds = (responses: Responses, forms: DynamicForm[]) => {
  let nextResponses = responses;
  for (const form of forms) {
    if (!isPoliceForm(form)) continue;
    for (const section of form.definition.sections) {
      if (section.repeatable !== true) continue;
      const currentForm = (nextResponses[form.formKey] || {}) as Record<string, unknown>;
      const currentRecords = currentForm[section.id];
      const records = Array.isArray(currentRecords) ? currentRecords : [];
      const needsUploadRecord = (section.documents || []).some(
        (document) => document.enabled !== false,
      );
      const minimumRecords = Math.max(
        section.minItems ?? 0,
        needsUploadRecord ? 1 : 0,
      );
      const usedIds = new Set<string>();
      let changed =
        records.length !== (Array.isArray(currentRecords) ? currentRecords.length : 0);
      const nextRecords = records.map((record) => {
        if (!record || typeof record !== 'object' || Array.isArray(record)) return record;
        const values = record as RecordValues;
        const recordId = values.__recordId;
        if (
          typeof recordId === 'string' &&
          /^[a-zA-Z0-9_-]{1,64}$/.test(recordId) &&
          !usedIds.has(recordId)
        ) {
          usedIds.add(recordId);
          return record;
        }
        changed = true;
        const nextId = createPoliceRecordId();
        usedIds.add(nextId);
        return { ...values, __recordId: nextId };
      });
      while (nextRecords.length < minimumRecords) {
        changed = true;
        nextRecords.push({ __recordId: createPoliceRecordId() });
      }
      if (changed) {
        if (nextResponses === responses) nextResponses = { ...responses };
        nextResponses[form.formKey] = { ...currentForm, [section.id]: nextRecords };
      }
    }
  }
  return nextResponses;
};

const IDENTITY_DOCUMENT_CODE_BY_FIELD: Record<string, string> = {
  aadhaarNumber: 'AADHAAR_COPY',
  panNumber: 'PAN_COPY',
  uanNumber: 'UAN_COPY',
  passportNumber: 'PASSPORT_COPY',
  drivingLicenseNumber: 'DRIVING_LICENSE_COPY',
  voterIdNumber: 'VOTER_ID_COPY',
};
const ADDRESS_DOCUMENT_CODES = {
  current: 'CURRENT_ADDRESS_PROOF',
  permanent: 'PERMANENT_ADDRESS_PROOF',
} as const;
const ADDRESS_FIELD_COPY_MAP = [
  ['current_address_line', 'permanent_address_line'],
  ['current_city', 'permanent_city'],
  ['current_state', 'permanent_state'],
  ['current_postal_code', 'permanent_postal_code'],
] as const;
const CURRENT_ADDRESS_FIELD_KEYS = [
  'current_address_line',
  'current_city',
  'current_state',
  'current_postal_code',
  'residence_type',
];
const PERMANENT_ADDRESS_FIELD_KEYS: string[] = ADDRESS_FIELD_COPY_MAP.map(
  ([, permanentKey]) => permanentKey,
);


const responseMessage = (error: unknown, fallback: string) => {
  if (
    typeof error === 'object' &&
    error !== null &&
    'response' in error &&
    typeof error.response === 'object' &&
    error.response !== null &&
    'data' in error.response &&
    typeof error.response.data === 'object' &&
    error.response.data !== null &&
    'message' in error.response.data &&
    typeof error.response.data.message === 'string'
  ) {
    return error.response.data.message;
  }
  return fallback;
};

const requirementCodeFor = (
  form: DynamicForm,
  section: CandidateDynamicSection,
  document: CandidateDynamicDocument,
) => `${form.checkType}:${form.formKey.slice(form.checkType.length + 1)}:${section.id}:${document.code}`;

const matchesCondition = (
  condition: CandidateDynamicField['visibleWhen'],
  record: RecordValues,
  formResponse: Record<string, unknown>,
) => {
  if (!condition) return true;
  let actual = record[condition.field];
  if (actual === undefined) {
    for (const sectionValue of Object.values(formResponse)) {
      const records = Array.isArray(sectionValue) ? sectionValue : [sectionValue];
      const source = records.find(
        (item) =>
          item &&
          typeof item === 'object' &&
          condition.field in item &&
          (item as RecordValues)[condition.field] !== undefined,
      );
      if (source && typeof source === 'object') {
        actual = (source as RecordValues)[condition.field];
        break;
      }
    }
  }
  return actual === condition.equals;
};

const displayValue = (value: unknown) => {
  if (value === undefined || value === null || value === '') return '—';
  if (typeof value === 'object') {
    if ('latitude' in value && 'longitude' in value) {
      return `${String(value.latitude)}, ${String(value.longitude)}`;
    }
    return JSON.stringify(value);
  }
  return String(value);
};

export default function DynamicCandidateForm({
  token,
  portal,
  accent,
  onRefresh,
}: {
  token: string;
  portal: DynamicPortal;
  accent: string;
  onRefresh: () => Promise<void>;
}) {
  const forms = portal.case.formConfigSnapshot.forms;
  const selectedCheckTypes = portal.case.formConfigSnapshot.selectedCheckTypes ?? [];
  const policeChecksRequested =
    selectedCheckTypes.length === 0 ||
    selectedCheckTypes.some((type) => POLICE_FORM_TYPES.has(type) || type === 'COURT');
  const policeCustomForms =
    portal.candidateFormConfig && policeChecksRequested
      ? getCandidateAccessibleCustomForms(
          portal.candidateFormConfig.customForms,
          portal.candidateFormConfig,
          selectedCheckTypes,
        ).filter((form) => form.category === 'POLICE_VERIFICATION')
      : [];
  const customPoliceTabKey = 'custom-police-forms';
  const formTabs = forms.map((form) => ({
    key: `form:${form.formKey}`,
    label: form.checkType.toUpperCase().includes('REFERENCE')
      ? 'Reference'
      : form.templateName || form.checkType.replaceAll('_', ' '),
    icon: isPoliceForm(form) ? ShieldCheck : UserRound,
    form,
  }));
  const [activeFormTab, setActiveFormTab] = useState('overview');
  const activeForm = formTabs.find((tab) => tab.key === activeFormTab)?.form;
  const visibleForms = activeForm ? [activeForm] : [];
  const showingCustomPoliceForms = activeFormTab === customPoliceTabKey;
  const initialResponses = portal.case.formSubmission?.responses ?? {};
  const [responses, setResponses] = useState<Responses>(() =>
    addPoliceRecordIds(initialResponses, forms),
  );
  const [lastSaved, setLastSaved] = useState(JSON.stringify(initialResponses));
  const [saving, setSaving] = useState(false);
  const [uploadingCode, setUploadingCode] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [consentChecked, setConsentChecked] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const saveResponses = useCallback(
    async (next: Responses): Promise<boolean> => {
      const serialized = JSON.stringify(next);
      if (serialized === lastSaved) return true;
      setSaving(true);
      setError('');
      try {
        await api.patch(`/candidate-portal/${token}/form-responses`, { responses: next });
        setLastSaved(serialized);
        return true;
      } catch (cause: unknown) {
        setError(responseMessage(cause, 'Could not save your progress. Please try again.'));
        return false;
      } finally {
        setSaving(false);
      }
    },
    [lastSaved, token],
  );

  useEffect(() => {
    if (portal.progress.formLocked || JSON.stringify(responses) === lastSaved) return;
    const timer = window.setTimeout(() => void saveResponses(responses), 700);
    return () => window.clearTimeout(timer);
  }, [lastSaved, portal.progress.formLocked, responses, saveResponses]);

  const setFieldValue = (
    form: DynamicForm,
    section: CandidateDynamicSection,
    recordIndex: number,
    field: CandidateDynamicField,
    value: unknown,
  ) => {
    setResponses((current) => {
      const formResponse = (current[form.formKey] || {}) as Record<string, unknown>;
      const updateRecord = (record: RecordValues): RecordValues => {
        const nextRecord = { ...record, [field.key]: value };
        if (form.checkType === 'ADDRESS' && record.permanent_same_as_current === 'Yes') {
          const matchingAddress = ADDRESS_FIELD_COPY_MAP.find(
            ([currentKey]) => currentKey === field.key,
          );
          if (matchingAddress) nextRecord[matchingAddress[1]] = value;
        }
        return nextRecord;
      };
      if (section.repeatable) {
        const records = Array.isArray(formResponse[section.id])
          ? [...(formResponse[section.id] as RecordValues[])]
          : [];
        records[recordIndex] = updateRecord(records[recordIndex] || {});
        return {
          ...current,
          [form.formKey]: { ...formResponse, [section.id]: records },
        };
      }
      const record = (formResponse[section.id] || {}) as RecordValues;
      return {
        ...current,
        [form.formKey]: {
          ...formResponse,
          [section.id]: updateRecord(record),
        },
      };
    });
  };

  const setAddressSameAsCurrent = (
    form: DynamicForm,
    section: CandidateDynamicSection,
    recordIndex: number,
    record: RecordValues,
  ) => {
    setResponses((current) => {
      const currentForm = (current[form.formKey] || {}) as Record<string, unknown>;
      const addressRecord: RecordValues = { ...record, permanent_same_as_current: 'Yes' };
      ADDRESS_FIELD_COPY_MAP.forEach(([currentKey, permanentKey]) => {
        addressRecord[permanentKey] = record[currentKey] ?? '';
      });
      if (section.repeatable) {
        const records = Array.isArray(currentForm[section.id])
          ? [...(currentForm[section.id] as RecordValues[])]
          : [];
        records[recordIndex] = addressRecord;
        return {
          ...current,
          [form.formKey]: { ...currentForm, [section.id]: records },
        };
      }
      return {
        ...current,
        [form.formKey]: { ...currentForm, [section.id]: addressRecord },
      };
    });
  };

  const uploadDocument = async (
    code: string,
    document: CandidateDynamicDocument,
    file: File | undefined,
    documentNumber?: string,
    uploadKey = code,
  ) => {
    if (!file) return;
    if (file.size > (document.maxFileSizeMb ?? 10) * 1024 * 1024) {
      setError(`Choose a file smaller than ${document.maxFileSizeMb ?? 10} MB.`);
      return;
    }
    if (documentNumber && !(await saveResponses(responses))) return;
    setUploadingCode(uploadKey);
    setError('');
    setNotice('');
    try {
      const body = new FormData();
      body.append('file', file);
      body.append('documentType', 'OTHER');
      body.append('documentRequirementCode', code);
      if (documentNumber) body.append('documentNumber', documentNumber);
      await api.post(`/candidate-portal/${token}/documents`, body);
      await onRefresh();
      setNotice(`${document.label} uploaded.`);
    } catch (cause: unknown) {
      setError(responseMessage(cause, `Could not upload ${document.label}.`));
    } finally {
      setUploadingCode(null);
    }
  };

  const deleteDocument = async (item: DynamicDocument) => {
    try {
      await api.delete(`/candidate-portal/${token}/documents/${encodeURIComponent(item.id)}`);
      await onRefresh();
    } catch (cause: unknown) {
      setError(responseMessage(cause, 'Could not delete the file.'));
    }
  };

  const renderInlineDocumentUpload = (
    form: DynamicForm,
    section: CandidateDynamicSection,
    document: CandidateDynamicDocument,
    record: RecordValues,
  ) => {
    const code = requirementCodeFor(form, section, document);
    if (
      document.enabled === false ||
      !matchesCondition(document.visibleWhen, record, responses[form.formKey] || {})
    ) {
      return null;
    }
    const policeRecordScoped = isPoliceForm(form) && section.repeatable === true;
    const documentNumber =
      policeRecordScoped && typeof record.__recordId === 'string'
        ? record.__recordId
        : undefined;
    const uploadKey = documentNumber ? `${code}:${documentNumber}` : code;
    const uploaded = portal.documents.filter(
      (item) =>
        item.caseId === portal.case.id &&
        item.documentRequirementCode === code &&
        (!policeRecordScoped || item.documentNumber === documentNumber),
    );
    const accept = document.acceptedTypes
      .flatMap((type) => (type === 'JPG' ? ['.jpg', '.jpeg'] : [`.${type.toLowerCase()}`]))
      .join(',');
    return (
      <div key={uploadKey} className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:col-span-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11px] font-semibold text-slate-700">
            {document.label}
            {document.required && <span className="ml-1 text-rose-600">*</span>}
          </p>
          <span className="text-[10px] text-slate-500">
            {document.required ? 'Required' : 'Optional'} · {document.acceptedTypes.join(', ')}
          </span>
        </div>
        {uploaded.length > 0 && (
          <ul className="mt-2 space-y-2">
            {uploaded.map((item) => (
              <li key={item.id} className="flex items-center justify-between gap-2 rounded-md bg-white px-2.5 py-2 text-xs">
                <a
                  href={item.fileUrl ? candidatePortalFileUrl(item.fileUrl) : '#'}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-w-0 items-center gap-2 font-medium text-slate-700 underline"
                >
                  <FileText size={14} />
                  <span className="truncate">{item.fileName}</span>
                  <span className="shrink-0 text-[10px]">Preview</span>
                </a>
                {!portal.progress.uploadsLocked && (
                  <button
                    type="button"
                    aria-label={`Delete ${item.fileName}`}
                    onClick={() => void deleteDocument(item)}
                    className="text-rose-600"
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        {!portal.progress.uploadsLocked && (
          <label className="mt-2 flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-dashed border-slate-300 bg-white px-3 py-2 text-left hover:bg-slate-100">
            {uploadingCode === uploadKey ? (
              <Loader2 size={14} className="shrink-0 animate-spin" />
            ) : (
              <Upload size={14} className="shrink-0 text-slate-500" />
            )}
            <span className="text-[11px] font-semibold text-slate-700">
              {uploadingCode === uploadKey ? 'Uploading…' : uploaded.length ? 'Replace or add proof' : 'Choose proof'}
            </span>
            <span className="text-[10px] text-slate-500">{document.acceptedTypes.join(', ')} · max {document.maxFileSizeMb ?? 10} MB</span>
            <input
              type="file"
              accept={accept}
              disabled={uploadingCode !== null || (policeRecordScoped && !documentNumber)}
              onChange={(event) => {
                const file = event.target.files?.[0];
                void uploadDocument(code, document, file, documentNumber, uploadKey);
                event.currentTarget.value = '';
              }}
              className="sr-only"
            />
          </label>
        )}
      </div>
    );
  };

  const submitForm = async () => {
    if (!consentChecked) {
      setError('Please accept the consent statement before submitting.');
      return;
    }
    setSubmitting(true);
    setError('');
    setNotice('');
    try {
      if (!(await saveResponses(responses))) return;
      await api.post(`/candidate-portal/${token}/consent`, { consentGiven: true });
      await onRefresh();
    } catch (cause: unknown) {
      setError(responseMessage(cause, 'Could not submit your form. Please review required fields.'));
    } finally {
      setSubmitting(false);
    }
  };

  const pending = portal.progress.pending.filter((item) => item.type !== 'consent');
  const companyLogo = resolveLogoUrl(portal.company.logoUrl);
  const companyMonogram =
    portal.company.name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((word) => word[0])
      .join('')
      .toUpperCase() || 'C';
  const firstName =
    portal.candidate.firstName ||
    portal.candidate.fullName?.trim().split(/\s+/)[0] ||
    'there';

  return (
    <main
      className="min-h-screen bg-[#f5f7f6] text-slate-900"
      style={{ '--dynamic-accent': accent } as CSSProperties}
    >
      <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6 sm:py-10">
        <header className="mb-6 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="h-1.5" style={{ backgroundColor: accent }} />
          <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-6 sm:py-5">
            <div className="flex min-w-0 items-center gap-4">
              <div className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-xl border border-slate-200 bg-slate-50 sm:h-16 sm:w-16">
                {companyLogo ? (
                  <Image
                    src={companyLogo}
                    alt={`${portal.company.name} logo`}
                    width={128}
                    height={72}
                    unoptimized
                    className="h-full w-full object-contain p-1.5"
                  />
                ) : (
                  <span
                    className="grid h-full w-full place-items-center text-lg font-bold tracking-wide text-white"
                    style={{ backgroundColor: accent }}
                  >
                    {companyMonogram}
                  </span>
                )}
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500">
                  Candidate verification portal
                </p>
                <p className="mt-1 truncate text-lg font-semibold text-slate-950 sm:text-xl">
                  {portal.company.name}
                </p>
                {portal.client?.name && (
                  <p className="mt-0.5 truncate text-sm text-slate-600">
                    On behalf of {portal.client.name}
                  </p>
                )}
              </div>
            </div>
            <span className="inline-flex w-fit shrink-0 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700">
              <Lock size={14} style={{ color: accent }} aria-hidden="true" />
              Private, secure link
            </span>
          </div>
        </header>

        <section className="mb-6 px-1 sm:px-2">
          <p className="text-xs font-semibold uppercase tracking-[0.1em]" style={{ color: accent }}>
            Verification request
          </p>
          <h1 className="mt-1 text-2xl font-semibold leading-tight tracking-tight text-slate-950 sm:text-3xl">
            Hello {firstName}, let&apos;s complete your verification
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
            {portal.client?.name
              ? `${portal.client.name} has asked ${portal.company.name} to verify your background.`
              : `${portal.company.name} needs a few details to verify your background.`}
          </p>
        </section>

        {(error || notice) && (
          <div
            role={error ? 'alert' : 'status'}
            className={`mb-5 flex items-center gap-2 rounded-lg border px-3 py-2.5 text-sm ${error ? 'border-rose-200 bg-rose-50 text-rose-700' : 'border-emerald-200 bg-emerald-50 text-emerald-700'}`}
          >
            {error || notice}
          </div>
        )}
        {portal.progress.formLocked && (
          <p className="mb-5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-800">
            Your form details are locked after submission. You can continue uploading requested
            documents if they are still outstanding.
          </p>
        )}

        <nav
          className="sticky top-0 z-10 -mx-1 mb-5 bg-[#f5f7f6]/95 px-1 py-2 backdrop-blur"
          aria-label="Portal sections"
        >
          <div
            role="tablist"
            className="flex gap-1 overflow-x-auto rounded-xl border border-slate-200 bg-white p-1 shadow-sm"
          >
            {[
              { key: 'overview', label: 'Overview', icon: LayoutDashboard },
              ...formTabs,
              ...(policeCustomForms.length > 0
                ? [
                    {
                      key: customPoliceTabKey,
                      label: 'Police forms',
                      icon: ShieldCheck,
                    },
                  ]
                : []),
              { key: 'documents', label: 'Documents', icon: FileCheck },
              { key: 'consent', label: 'Review & submit', icon: ShieldCheck },
            ].map(({ key, label, icon: Icon }) => {
              const selected = activeFormTab === key;
              return (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  id={`dynamic-tab-${key}`}
                  aria-selected={selected}
                  aria-controls={`dynamic-panel-${key}`}
                  onClick={() => setActiveFormTab(key)}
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

        {activeFormTab === 'overview' && (
          <div
            role="tabpanel"
            id="dynamic-panel-overview"
            aria-labelledby="dynamic-tab-overview"
            className="space-y-5"
          >
            <section className="rounded-xl border border-slate-200 bg-white p-4">
              <h2 className="text-sm font-semibold text-slate-900">Questions or corrections?</h2>
              <p className="mt-1 text-sm leading-5 text-slate-600">
                Contact the verification team if you have questions about the requested information.
              </p>
              <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2 text-sm text-slate-700">
                {portal.client?.supportEmail && <span>{portal.client.supportEmail}</span>}
                {portal.client?.supportPhone && <span>{portal.client.supportPhone}</span>}
                {!portal.client?.supportEmail && !portal.client?.supportPhone && (
                  <span>Contact the company that invited you for assistance.</span>
                )}
              </div>
            </section>
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
              <h2 className="text-lg font-semibold">
                {portal.progress.formLocked ? 'Submitted forms' : 'What to fill in'}
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                {portal.progress.formLocked
                  ? 'Open each form to review the information you submitted. Submitted forms are read-only.'
                  : 'Complete the forms configured for your background verification.'}
              </p>
              <ul className="mt-4 space-y-2">
                {formTabs.map(({ key, label }) => (
                  <li
                    key={key}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4"
                  >
                    <span className="text-sm font-semibold text-slate-900">{label}</span>
                    <button
                      type="button"
                      onClick={() => setActiveFormTab(key)}
                      className="text-xs font-semibold hover:underline"
                      style={{ color: accent }}
                    >
                      {portal.progress.formLocked ? 'View submitted form' : 'Open section'}
                    </button>
                  </li>
                ))}
                {policeCustomForms.length > 0 && (
                  <li className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
                    <span className="text-sm font-semibold text-slate-900">Police forms</span>
                    <button
                      type="button"
                      onClick={() => setActiveFormTab(customPoliceTabKey)}
                      className="text-xs font-semibold hover:underline"
                      style={{ color: accent }}
                    >
                      {portal.progress.formLocked ? 'View submitted forms' : 'Open section'}
                    </button>
                  </li>
                )}
              </ul>
              {pending.length > 0 && (
                <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4">
                  <p className="text-xs font-semibold text-amber-900">Still needed</p>
                  <ul className="mt-2 list-inside list-disc space-y-1 text-xs text-amber-900">
                    {pending.map((item) => <li key={item.key}>{item.label}</li>)}
                  </ul>
                </div>
              )}
            </section>
          </div>
        )}

        {(activeForm || showingCustomPoliceForms) && (
          <div
            role="tabpanel"
            id={`dynamic-panel-${activeFormTab}`}
            aria-labelledby={`dynamic-tab-${activeFormTab}`}
            className="space-y-5"
          >
        <div className="space-y-5">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold">
                  {activeForm?.templateName ||
                    (showingCustomPoliceForms ? 'Police forms' : activeForm?.checkType)}
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  {portal.progress.formLocked
                    ? 'Your submitted answers are shown below and cannot be edited.'
                    : 'Only the sections requested for your checks are shown. Changes save automatically.'}
                </p>
              </div>
              <span className="text-xs text-slate-500" aria-live="polite">
                {portal.progress.formLocked
                  ? 'Submitted'
                  : saving
                  ? 'Saving…'
                  : JSON.stringify(responses) !== lastSaved
                    ? 'Saving automatically…'
                    : 'Auto-saved'}
              </span>
            </div>
            {visibleForms.length === 0 &&
            !(showingCustomPoliceForms && policeCustomForms.length > 0) ? (
              <p className="rounded-lg bg-slate-50 p-4 text-sm text-slate-600">
                No additional details are required for the selected checks. Continue to document uploads.
              </p>
            ) : (
              <div className="space-y-4">
                {visibleForms.map((form) => (
                  <div key={form.formKey} className="rounded-xl border border-slate-200 p-4">
                    <div className="mb-3">
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">{form.checkType.replaceAll('_', ' ')}</p>
                      <h3 className="mt-1 text-sm font-semibold">{form.templateName}</h3>
                    </div>
                    <div className="space-y-4">
                      {form.definition.sections
                        .filter((section) => section.enabled !== false)
                        .map((section) => {
                          const formResponse = (responses[form.formKey] || {}) as Record<string, unknown>;
                          const raw = formResponse[section.id];
                          const records: RecordValues[] = section.repeatable
                            ? Array.isArray(raw)
                              ? (raw as RecordValues[])
                              : []
                            : [raw && typeof raw === 'object' ? (raw as RecordValues) : {}];
                          const maximum = section.maxItems ?? 10;
                          return (
                            <section key={section.id} className="rounded-lg bg-slate-50 p-3">
                              <div className="mb-3 flex items-center justify-between gap-2">
                                <h4 className="text-sm font-semibold">{section.label}</h4>
                                {section.repeatable && !portal.progress.formLocked && (
                                  <button
                                    type="button"
                                    disabled={records.length >= maximum}
                                    onClick={() =>
                                      setResponses((current) => {
                                        const currentForm = (current[form.formKey] || {}) as Record<string, unknown>;
                                        const list = Array.isArray(currentForm[section.id])
                                          ? [...(currentForm[section.id] as RecordValues[])]
                                          : [];
                                        return {
                                          ...current,
                                          [form.formKey]: {
                                            ...currentForm,
                                            [section.id]: [
                                              ...list,
                                              isPoliceForm(form) && section.repeatable
                                                ? { __recordId: createPoliceRecordId() }
                                                : {},
                                            ],
                                          },
                                        };
                                      })
                                    }
                                    className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-[10px] font-semibold disabled:opacity-40"
                                  >
                                    Add another
                                  </button>
                                )}
                              </div>
                              {records.map((record, recordIndex) => {
                                const policeRecordId =
                                  isPoliceForm(form) && section.repeatable === true &&
                                  typeof record.__recordId === 'string'
                                    ? record.__recordId
                                    : null;
                                const policeRecordUploads = policeRecordId
                                  ? portal.documents.filter(
                                      (item) =>
                                        item.caseId === portal.case.id &&
                                        item.documentNumber === policeRecordId,
                                    )
                                  : [];
                                const visibleFields = section.fields.filter(
                                  (field) =>
                                    field.enabled !== false &&
                                    matchesCondition(field.visibleWhen, record, formResponse),
                                );
                                const currentAddressFields = visibleFields.filter((field) =>
                                  CURRENT_ADDRESS_FIELD_KEYS.includes(field.key),
                                );
                                const permanentAddressFields = visibleFields.filter((field) =>
                                  PERMANENT_ADDRESS_FIELD_KEYS.includes(field.key),
                                );
                                const currentAddressEndKey =
                                  currentAddressFields[currentAddressFields.length - 1]?.key;
                                const permanentAddressEndKey =
                                  permanentAddressFields[permanentAddressFields.length - 1]?.key;
                                return (
                                <div key={`${section.id}-${policeRecordId || recordIndex}`} className="mb-3 grid gap-3 sm:grid-cols-2">
                                  {visibleFields.map((field) => {
                                      const value = record[field.key];
                                      const commonClass = 'mt-1 block w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm disabled:bg-slate-100';
                                      const addressSameAsCurrent =
                                        form.checkType === 'ADDRESS' &&
                                        field.key === 'permanent_same_as_current';
                                      const identityDocument =
                                        form.checkType === 'IDENTITY'
                                          ? (section.documents || []).find(
                                              (document) =>
                                                document.code === IDENTITY_DOCUMENT_CODE_BY_FIELD[field.key],
                                            )
                                          : undefined;
                                      const identityCode = identityDocument
                                        ? requirementCodeFor(form, section, identityDocument)
                                        : null;
                                      const identityUploads = identityCode
                                        ? portal.documents.filter(
                                            (item) =>
                                              item.caseId === portal.case.id &&
                                              item.documentRequirementCode === identityCode,
                                          )
                                        : [];
                                      const addressDocument =
                                        form.checkType === 'ADDRESS' &&
                                        (field.key === currentAddressEndKey ||
                                          field.key === permanentAddressEndKey)
                                          ? (section.documents || []).find(
                                              (document) =>
                                                document.enabled !== false &&
                                                document.code ===
                                                  (field.key === currentAddressEndKey
                                                    ? ADDRESS_DOCUMENT_CODES.current
                                                    : ADDRESS_DOCUMENT_CODES.permanent),
                                            )
                                          : undefined;
                                      return (
                                        <div key={field.key} className={field.type === 'textarea' || field.type === 'gps' ? 'sm:col-span-2' : ''}>
                                          <label className="text-xs font-medium text-slate-700">
                                            {field.label}{field.required && <span className="ml-1 text-rose-600">*</span>}
                                            {addressSameAsCurrent ? (
                                              <span className="mt-2 block text-[11px] font-normal text-slate-500">
                                                {value === 'Yes'
                                                  ? 'Your current address will be used as your permanent address.'
                                                  : value === 'No'
                                                    ? 'Enter your different permanent address below.'
                                                    : 'Choose whether to use your current or a different address.'}
                                              </span>
                                            ) : field.type === 'checkbox' ? (
                                              <span className="mt-2 flex items-center gap-2">
                                                <input
                                                  type="checkbox"
                                                  checked={value === true}
                                                  disabled={portal.progress.formLocked}
                                                  onChange={(event) => setFieldValue(form, section, recordIndex, field, event.target.checked)}
                                                />
                                                <span>{field.placeholder || 'Yes'}</span>
                                              </span>
                                            ) : field.type === 'gps' ? (
                                              <span className="mt-2 flex flex-wrap items-center gap-3">
                                                <button
                                                  type="button"
                                                  disabled={portal.progress.formLocked}
                                                  onClick={() => {
                                                    if (!navigator.geolocation) {
                                                      setError('Location access is not available in this browser.');
                                                      return;
                                                    }
                                                    navigator.geolocation.getCurrentPosition(
                                                      (position) => {
                                                        setFieldValue(form, section, recordIndex, field, {
                                                          latitude: position.coords.latitude,
                                                          longitude: position.coords.longitude,
                                                          accuracy: position.coords.accuracy,
                                                        });
                                                        setError('');
                                                      },
                                                      () => setError('Location permission was not granted. You can continue without GPS if this field is optional.'),
                                                      { enableHighAccuracy: true, timeout: 10000 },
                                                    );
                                                  }}
                                                  className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold disabled:opacity-50"
                                                >
                                                  <MapPin size={14} /> Share my location
                                                </button>
                                                <span className="text-xs text-slate-500">{displayValue(value)}</span>
                                              </span>
                                            ) : field.type === 'textarea' ? (
                                              <textarea
                                                value={typeof value === 'string' ? value : ''}
                                                placeholder={field.placeholder}
                                                rows={3}
                                                disabled={portal.progress.formLocked}
                                                onChange={(event) => setFieldValue(form, section, recordIndex, field, event.target.value)}
                                                className={commonClass}
                                              />
                                            ) : field.type === 'select' ? (
                                              <select
                                                value={typeof value === 'string' ? value : ''}
                                                disabled={portal.progress.formLocked}
                                                onChange={(event) => setFieldValue(form, section, recordIndex, field, event.target.value)}
                                                className={commonClass}
                                              >
                                                <option value="">Choose an option</option>
                                                {(field.options || []).map((option) => <option key={option} value={option}>{option}</option>)}
                                              </select>
                                            ) : (
                                              <input
                                                type={field.type === 'phone' ? 'tel' : field.type}
                                                value={typeof value === 'string' ? value : typeof value === 'number' ? String(value) : ''}
                                                placeholder={field.placeholder}
                                                disabled={portal.progress.formLocked}
                                                onChange={(event) =>
                                                  setFieldValue(
                                                    form,
                                                    section,
                                                    recordIndex,
                                                    field,
                                                    field.type === 'number' && event.target.value !== ''
                                                      ? Number(event.target.value)
                                                      : event.target.value,
                                                  )
                                                }
                                                className={commonClass}
                                              />
                                            )}
                                          </label>
                                          {addressSameAsCurrent && (
                                            <div className="mt-2 flex flex-wrap gap-2">
                                              {value === 'Yes' ? (
                                                <button
                                                  type="button"
                                                  disabled={portal.progress.formLocked}
                                                  onClick={() =>
                                                    setFieldValue(form, section, recordIndex, field, 'No')
                                                  }
                                                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-[11px] font-semibold text-slate-700 disabled:opacity-50"
                                                >
                                                  Enter a different permanent address
                                                </button>
                                              ) : value === 'No' ? (
                                                <button
                                                  type="button"
                                                  disabled={portal.progress.formLocked}
                                                  onClick={() =>
                                                    setAddressSameAsCurrent(form, section, recordIndex, record)
                                                  }
                                                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-[11px] font-semibold text-slate-700 disabled:opacity-50"
                                                >
                                                  Same as current
                                                </button>
                                              ) : (
                                                <>
                                                  <button
                                                    type="button"
                                                    disabled={portal.progress.formLocked}
                                                    onClick={() =>
                                                      setAddressSameAsCurrent(form, section, recordIndex, record)
                                                    }
                                                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-[11px] font-semibold text-slate-700 disabled:opacity-50"
                                                  >
                                                    Same as current
                                                  </button>
                                                  <button
                                                    type="button"
                                                    disabled={portal.progress.formLocked}
                                                    onClick={() =>
                                                      setFieldValue(form, section, recordIndex, field, 'No')
                                                    }
                                                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-[11px] font-semibold text-slate-700 disabled:opacity-50"
                                                  >
                                                    Enter different permanent address
                                                  </button>
                                                </>
                                              )}
                                            </div>
                                          )}
                                          {identityDocument && identityCode && (
                                            <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
                                              <p className="text-[11px] font-semibold text-slate-700">
                                                {identityDocument.label}
                                                {identityDocument.required && <span className="ml-1 text-rose-600">*</span>}
                                              </p>
                                              {identityUploads.length > 0 && (
                                                <ul className="mt-2 space-y-2">
                                                  {identityUploads.map((item) => (
                                                    <li key={item.id} className="flex items-center justify-between gap-2 rounded-md bg-white px-2.5 py-2 text-xs">
                                                      <a
                                                        href={item.fileUrl ? candidatePortalFileUrl(item.fileUrl) : '#'}
                                                        target="_blank"
                                                        rel="noreferrer"
                                                        className="inline-flex min-w-0 items-center gap-2 font-medium text-slate-700 underline"
                                                      >
                                                        <FileText size={14} />
                                                        <span className="truncate">{item.fileName}</span>
                                                        <span className="shrink-0 text-[10px]">Preview</span>
                                                      </a>
                                                      {!portal.progress.uploadsLocked && (
                                                        <button
                                                          type="button"
                                                          aria-label={`Delete ${item.fileName}`}
                                                          onClick={() => void deleteDocument(item)}
                                                          className="text-rose-600"
                                                        >
                                                          <Trash2 size={14} />
                                                        </button>
                                                      )}
                                                    </li>
                                                  ))}
                                                </ul>
                                              )}
                                              {!portal.progress.uploadsLocked && (
                                                <label className="mt-2 flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 bg-white px-3 py-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100">
                                                  {uploadingCode === identityCode ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />}
                                                  {uploadingCode === identityCode ? 'Uploading…' : identityUploads.length ? 'Add or replace file' : 'Choose PDF or JPG/JPEG'}
                                                  <input
                                                    type="file"
                                                    accept={identityDocument.acceptedTypes.flatMap((type) =>
                                                      type === 'JPG' ? ['.jpg', '.jpeg'] : [`.${type.toLowerCase()}`],
                                                    ).join(',')}
                                                    disabled={uploadingCode !== null}
                                                    onChange={(event) => {
                                                      const file = event.target.files?.[0];
                                                      void uploadDocument(identityCode, identityDocument, file);
                                                      event.currentTarget.value = '';
                                                    }}
                                                    className="sr-only"
                                                  />
                                                </label>
                                              )}
                                            </div>
                                          )}
                                          {addressDocument &&
                                            renderInlineDocumentUpload(
                                              form,
                                              section,
                                              addressDocument,
                                              record,
                                            )}
                                        </div>
                                      );
                                    })}
                                  {isPoliceForm(form) &&
                                    section.repeatable === true &&
                                    (section.documents || []).map((document) =>
                                      renderInlineDocumentUpload(
                                        form,
                                        section,
                                        document,
                                        record,
                                      ),
                                    )}
                                  {isPoliceForm(form) &&
                                    typeof record.duration_from === 'string' &&
                                    typeof record.duration_to === 'string' &&
                                    record.duration_from &&
                                    record.duration_to &&
                                    record.duration_to < record.duration_from && (
                                      <p className="text-xs text-rose-600 sm:col-span-2">
                                        The duration end date must be on or after the start date.
                                      </p>
                                    )}
                                  {section.repeatable && records.length > 1 && !portal.progress.formLocked && (
                                    <button
                                      type="button"
                                      disabled={policeRecordUploads.length > 0}
                                      onClick={() =>
                                        setResponses((current) => {
                                          const currentForm = (current[form.formKey] || {}) as Record<string, unknown>;
                                          const list = Array.isArray(currentForm[section.id])
                                            ? [...(currentForm[section.id] as RecordValues[])]
                                            : [];
                                          return {
                                            ...current,
                                            [form.formKey]: {
                                              ...currentForm,
                                              [section.id]: list.filter((_, index) => index !== recordIndex),
                                            },
                                          };
                                        })
                                      }
                                      className="text-left text-[10px] font-semibold text-rose-600 disabled:cursor-not-allowed disabled:opacity-50"
                                    >
                                      Remove this record
                                    </button>
                                  )}
                                  {policeRecordUploads.length > 0 && !portal.progress.formLocked && (
                                    <p className="text-[10px] text-slate-500 sm:col-span-2">
                                      Delete this address&apos;s uploaded documents before removing it.
                                    </p>
                                  )}
                                </div>
                                );
                              })}
                              {section.repeatable && records.length === 0 && (
                                <p className="text-xs text-slate-500">Add a record if this section applies to you.</p>
                              )}
                              {(section.documents || [])
                                .filter((document) => {
                                  if (isPoliceForm(form) && section.repeatable === true) return false;
                                  if (form.checkType === 'IDENTITY') return false;
                                  if (form.checkType !== 'ADDRESS') return true;
                                  const addressFields =
                                    document.code === ADDRESS_DOCUMENT_CODES.current
                                      ? CURRENT_ADDRESS_FIELD_KEYS
                                      : document.code === ADDRESS_DOCUMENT_CODES.permanent
                                        ? PERMANENT_ADDRESS_FIELD_KEYS
                                        : [];
                                  return !section.fields.some(
                                    (field) =>
                                      field.enabled !== false && addressFields.includes(field.key),
                                  );
                                })
                                .map((document) =>
                                  renderInlineDocumentUpload(
                                    form,
                                    section,
                                    document,
                                    records[0] || {},
                                  ),
                                )}
                            </section>
                          );
                        })}
                    </div>
                  </div>
                ))}
                {showingCustomPoliceForms && policeCustomForms.length > 0 && (
                  <div className="space-y-3">
                    <h3 className="text-sm font-semibold">Police verification forms</h3>
                    {policeCustomForms.map((form) => (
                      <CandidateFormTemplateUpload
                        key={form.id}
                        token={token}
                        accent={accent}
                        form={form}
                        documents={portal.documents}
                        onUploaded={onRefresh}
                        readOnly={portal.progress.formLocked || portal.progress.uploadsLocked}
                        downloadAvailable
                        uploadAvailable
                      />
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      </div>
      )}

      {activeFormTab === 'documents' && (
        <section
          role="tabpanel"
          id="dynamic-panel-documents"
          aria-labelledby="dynamic-tab-documents"
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
        >
          <h2 className="text-lg font-semibold">Uploaded documents</h2>
          <p className="mt-1 text-sm text-slate-600">
            Files you have submitted for this verification.
          </p>
          {portal.documents.length ? (
            <ul className="mt-4 divide-y divide-slate-200 rounded-xl border border-slate-200">
              {portal.documents.map((document) => (
                <li
                  key={document.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{document.fileName}</p>
                    <p className="mt-1 text-xs text-slate-500">
                      {document.documentRequirementCode?.replaceAll('_', ' ') ||
                        'Uploaded document'}{' '}
                      ·{' '}
                      {new Date(document.uploadedAt).toLocaleDateString()}
                    </p>
                  </div>
                  {document.fileUrl && (
                    <a
                      href={candidatePortalFileUrl(document.fileUrl)}
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs font-semibold hover:underline"
                      style={{ color: accent }}
                    >
                      Open file
                    </a>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-4 rounded-xl border border-dashed border-slate-200 px-4 py-8 text-center text-sm text-slate-500">
              No documents have been uploaded yet.
            </p>
          )}
        </section>
      )}

      {activeFormTab === 'consent' && portal.progress.formLocked && (
        <section
          role="tabpanel"
          id="dynamic-panel-consent"
          aria-labelledby="dynamic-tab-consent"
          className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 shadow-sm sm:p-6"
        >
          <h2 className="text-lg font-semibold text-emerald-900">Form submitted</h2>
          <p className="mt-1 text-sm text-emerald-800">
            Your information and consent have been submitted for verification.
          </p>
        </section>
      )}

      {activeFormTab === 'consent' && !portal.progress.formLocked && (
        <section
          role="tabpanel"
          id="dynamic-panel-consent"
          aria-labelledby="dynamic-tab-consent"
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
        >
          <h2 className="text-lg font-semibold">Review and submit</h2>
          <p className="mt-1 text-xs text-slate-500">
            Check your details and confirm consent to submit this candidate form.
          </p>
          {pending.length > 0 && (
            <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4">
              <p className="text-xs font-semibold text-amber-900">
                Still needed before submission
              </p>
              <ul className="mt-2 list-inside list-disc space-y-1 text-xs text-amber-900">
                {pending.map((item) => (
                  <li key={item.key}>{item.label}</li>
                ))}
              </ul>
            </div>
          )}
          <details className="mt-4 rounded-xl border border-slate-200 p-4">
            <summary className="cursor-pointer text-xs font-semibold">Review your answers</summary>
            <div className="mt-3 space-y-4">
              {forms.map((form) => (
                <div key={form.formKey}>
                  <p className="text-xs font-semibold">{form.templateName}</p>
                  {form.definition.sections
                    .filter((section) => section.enabled !== false)
                    .map((section) => {
                      const sectionValue = responses[form.formKey]?.[section.id];
                      const records = section.repeatable
                        ? Array.isArray(sectionValue)
                          ? (sectionValue as RecordValues[])
                          : []
                        : sectionValue && typeof sectionValue === 'object'
                          ? [sectionValue as RecordValues]
                          : [];
                      return (
                        <div key={section.id} className="mt-2 grid gap-1 sm:grid-cols-2">
                          {section.fields
                            .filter((field) => field.enabled !== false)
                            .map((field) => {
                              const values = records
                                .map((record) => record[field.key])
                                .filter(
                                  (value) => value !== undefined && value !== null && value !== '',
                                );
                              if (values.length === 0) return null;
                              return (
                                <p key={field.key} className="text-[11px] text-slate-600">
                                  <span className="font-medium text-slate-800">
                                    {field.label}:
                                  </span>{' '}
                                  {values.map(displayValue).join(', ')}
                                </p>
                              );
                            })}
                        </div>
                      );
                    })}
                </div>
              ))}
            </div>
          </details>
          <label className="mt-4 flex items-start gap-2 text-xs leading-5 text-slate-700">
            <input
              type="checkbox"
              checked={consentChecked}
              onChange={(event) => setConsentChecked(event.target.checked)}
              disabled={portal.progress.formLocked}
              className="mt-1"
            />
            I confirm that the information provided is accurate and consent to the requested
            background verification.
          </label>
          <button
            type="button"
            onClick={() => void submitForm()}
            disabled={
              !portal.progress.consentReady ||
              !consentChecked ||
              submitting ||
              portal.progress.formLocked
            }
            className="mt-4 inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
            style={{ backgroundColor: accent }}
          >
            {submitting && <Loader2 size={15} className="animate-spin" />}
            {submitting ? 'Submitting…' : 'Submit candidate form'}
          </button>
        </section>
      )}
      </div>
    </main>
  );
}
