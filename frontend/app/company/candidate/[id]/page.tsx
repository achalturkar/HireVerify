'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { useParams, useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowLeft,
  BriefcaseBusiness,
  CheckCircle2,
  ClipboardList,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  GraduationCap,
  Hash,
  Home,
  LayoutDashboard,
  Link2,
  Loader2,
  Lock,
  Mail,
  MessageCircle,
  Pencil,
  Save,
  Send,
  ShieldCheck,
  Unlock,
  UserRound,
  Users,
  X,
  XCircle,
  ArrowRight,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useAuth } from '@/src/auth/AuthProvider';
import {
  ApiError,
  activateCandidatePortal,
  deleteCandidateFormDocument,
  downloadCandidateExcel,
  downloadCandidateFormPdf,
  extendCandidatePortal,
  getCandidate,
  getCandidatePortalStatus,
  sendCandidatePortalReminder,
  setCandidatePortalLocked,
  unlockCandidatePortalForCorrections,
  updateCandidate,
  updateCandidateForm,
  updateCandidateFormResponses,
  uploadCandidateFormDocument,
  type CandidateFormUpdate,
  type CandidatePortalStatus,
} from '@/src/lib/api/candidates';
import { formatCandidateName } from '@/src/lib/candidate-name';
import { candidateStatusLabel } from '@/src/lib/candidate-status';
import CandidateSubmittedDetails from '@/src/components/CandidateSubmittedDetails';
import CandidatePortalPreview, {
  type CandidatePortalPreviewTab,
} from '@/src/components/CandidatePortalPreview';
import CandidatePendingItems from '@/src/components/CandidatePendingItems';
import { listBGVCases } from '@/src/lib/api/bgv';
import {
  candidateDocumentDisplayName,
  candidateDocumentReviewLabel,
  isDocumentRejected,
} from '@/src/lib/candidate-document-display';
import type { BGVCase } from '@/src/types/bgv';
import type { Candidate } from '@/src/types/candidate';
import {
  CANDIDATE_EDUCATION_DOCUMENT_TYPES,
  CANDIDATE_EMPLOYMENT_DOCUMENT_TYPES,
  DEFAULT_CANDIDATE_FORM_CONFIG,
  DEFAULT_REFERENCE_DESCRIPTION,
  type CandidateReferenceFieldKey,
} from '@/src/types/client';

/* ------------------------------------------------------------------ */
/* Types and configuration                                             */
/* ------------------------------------------------------------------ */
type CandidateDocument = {
  id: string;
  caseId?: string | null;
  documentType: string;
  documentNumber?: string | null;
  documentRequirementCode?: string | null;
  fileName: string;
  fileUrl: string;
  verificationStatus: string;
  uploadedAt: string;
  displayName?: string;
};
type CandidateDetail = Candidate & { documents?: CandidateDocument[] };
type Tab =
  | 'summary'
  | 'submitted'
  | 'pending'
  | 'personal'
  | 'family'
  | 'identity'
  | 'education'
  | 'employment'
  | 'reference'
  | 'bgv'
  | 'court'
  | 'cibil'
  | 'world'
  | 'socialMedia'
  | 'police'
  | 'otherChecks'
  | 'addresses'
  | 'documents'
  | 'consent'
  | 'portal'
  | 'full-form';

const PREVIEW_TAB_BY_PROFILE_TAB: Partial<Record<Tab, CandidatePortalPreviewTab>> = {
  personal: 'details',
  family: 'family',
  identity: 'identity',
  education: 'education',
  employment: 'employment',
  reference: 'reference',
  bgv: 'bgv',
  court: 'court',
  cibil: 'cibil',
  world: 'world',
  socialMedia: 'socialMedia',
  police: 'police',
  otherChecks: 'other',
  addresses: 'address',
  consent: 'consent',
};
type ProfileKey = keyof Pick<
  Candidate,
  | 'fullName'
  | 'firstName'
  | 'middleName'
  | 'lastName'
  | 'email'
  | 'phone'
  | 'dateOfBirth'
  | 'gender'
  | 'fatherName'
  | 'motherName'
  | 'maritalStatus'
  | 'spouseName'
  | 'childrenCount'
  | 'candidateNotes'
  | 'aadhaarNumber'
  | 'panNumber'
  | 'uanNumber'
  | 'passportNumber'
  | 'drivingLicenseNumber'
  | 'voterIdNumber'
  | 'highestQualification'
  | 'courseName'
  | 'institutionName'
  | 'universityName'
  | 'yearOfPassing'
  | 'gradeOrPercentage'
  | 'employeeId'
  | 'employeeDesignation'
  | 'employeeDepartment'
  | 'employmentType'
  | 'joiningDate'
  | 'workLocation'
  | 'currentEmployer'
  | 'employerHrName'
  | 'employerHrPhone'
  | 'employerHrEmail'
  | 'currentAddress'
  | 'permanentAddress'
>;
type ProfileDraft = Record<ProfileKey, string>;
type PortalState = 'none' | 'active' | 'expiring' | 'expired' | 'locked';
type Category = 'identity' | 'education' | 'employment' | 'address' | 'other';

/** The longest link lifetime the admin UI offers. Keep this in line with the limit your API enforces. */
const MAX_PORTAL_DAYS = 30;
const DAY_PRESETS = [1, 2, 3, 7, 14, 30];
const EXPIRING_SOON_MS = 24 * 60 * 60 * 1000;

const IDENTITY_ITEMS = [
  { title: 'Aadhaar card', docType: 'AADHAAR', fieldKey: 'aadhaarNumber' },
  { title: 'PAN card', docType: 'PAN', fieldKey: 'panNumber' },
  { title: 'UAN (EPFO)', docType: 'UAN', fieldKey: 'uanNumber' },
  { title: 'Passport', docType: 'PASSPORT', fieldKey: 'passportNumber' },
  { title: 'Driving licence', docType: 'DRIVING_LICENSE', fieldKey: 'drivingLicenseNumber' },
  { title: 'Voter ID', docType: 'VOTER_ID', fieldKey: 'voterIdNumber' },
] as const;

const CATEGORY_TYPES: Record<Exclude<Category, 'other'>, string[]> = {
  identity: IDENTITY_ITEMS.map((item) => item.docType),
  education: CANDIDATE_EDUCATION_DOCUMENT_TYPES.map(({ type }) => type),
  employment: CANDIDATE_EMPLOYMENT_DOCUMENT_TYPES.filter(({ type }) => type !== 'OTHER').map(
    ({ type }) => type,
  ),
  address: ['ADDRESS_PROOF'],
};
const CATEGORY_LABEL: Record<Category, string> = {
  identity: 'Identity',
  education: 'Education',
  employment: 'Employment',
  address: 'Address',
  other: 'Other',
};

const PROFILE_SECTIONS: { label: string; fields: string[] }[] = [
  {
    label: 'Personal',
    fields: ['fullName', 'email', 'phone', 'dateOfBirth', 'gender', 'candidateNotes'],
  },
  {
    label: 'Family',
    fields: ['fatherName', 'motherName', 'maritalStatus', 'spouseName', 'childrenCount'],
  },
  { label: 'Identity', fields: IDENTITY_ITEMS.map((item) => item.fieldKey) },
  {
    label: 'Education',
    fields: [
      'highestQualification',
      'courseName',
      'institutionName',
      'universityName',
      'yearOfPassing',
      'gradeOrPercentage',
    ],
  },
  {
    label: 'Employment',
    fields: [
      'employeeId',
      'currentEmployer',
      'employeeDesignation',
      'employeeDepartment',
      'employmentType',
      'joiningDate',
      'workLocation',
      'employerHrName',
      'employerHrPhone',
    ],
  },
  { label: 'Addresses', fields: ['currentAddress', 'permanentAddress'] },
];

const PORTAL_STATES: Record<
  PortalState,
  { label: string; badge: string; panel: string; icon: LucideIcon }
> = {
  none: {
    label: 'Not activated',
    badge: 'bg-slate-100 text-slate-700 ring-slate-200',
    panel: 'border-slate-200 bg-slate-50',
    icon: Link2,
  },
  active: {
    label: 'Active',
    badge: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
    panel: 'border-emerald-200 bg-emerald-50',
    icon: CheckCircle2,
  },
  expiring: {
    label: 'Active (expires soon)',
    badge: 'bg-amber-50 text-amber-800 ring-amber-200',
    panel: 'border-amber-200 bg-amber-50',
    icon: Clock,
  },
  expired: {
    label: 'Expired',
    badge: 'bg-red-50 text-red-700 ring-red-200',
    panel: 'border-red-200 bg-red-50',
    icon: AlertTriangle,
  },
  locked: {
    label: 'Locked',
    badge: 'bg-slate-800 text-white ring-slate-800',
    panel: 'border-slate-300 bg-slate-100',
    icon: Lock,
  },
};

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */
const humanize = (value: string) =>
  value
    .replaceAll('_', ' ')
    .toLowerCase()
    .replace(/^\w/, (letter) => letter.toUpperCase());
const isFilled = (value: unknown) =>
  value !== null && value !== undefined && String(value).trim() !== '';
const valueOrDash = (value: unknown) => (isFilled(value) ? String(value) : 'Not provided');
const editableProfileFields: ProfileKey[] = [
  'fullName',
  'firstName',
  'middleName',
  'lastName',
  'email',
  'phone',
  'dateOfBirth',
  'gender',
  'fatherName',
  'motherName',
  'maritalStatus',
  'spouseName',
  'childrenCount',
  'candidateNotes',
  'aadhaarNumber',
  'panNumber',
  'uanNumber',
  'passportNumber',
  'drivingLicenseNumber',
  'voterIdNumber',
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
  'employerHrName',
  'employerHrPhone',
  'employerHrEmail',
  'currentEmployer',
  'currentAddress',
  'permanentAddress',
];
const toProfileDraft = (candidate: CandidateDetail): ProfileDraft =>
  Object.fromEntries(
    editableProfileFields.map((key) => [
      key,
      key === 'fullName'
        ? formatCandidateName(candidate)
        : ['dateOfBirth', 'joiningDate'].includes(key)
          ? String(candidate[key] || '').slice(0, 10)
          : String(candidate[key] ?? ''),
    ]),
  ) as ProfileDraft;

const parseDate = (value: unknown): Date | null => {
  if (!value) return null;
  const parsed = value instanceof Date ? value : new Date(value as string | number);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};
const formatDate = (value: unknown) =>
  parseDate(value)?.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }) ?? null;
const formatDateTime = (value: unknown) =>
  parseDate(value)?.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }) ?? null;

const copyTextToClipboard = async (text: string) => {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {
      // Fall back when clipboard access is unavailable or denied.
    }
  }

  const textArea = document.createElement('textarea');
  textArea.value = text;
  textArea.setAttribute('readonly', '');
  textArea.style.position = 'fixed';
  textArea.style.left = '-9999px';
  document.body.appendChild(textArea);
  textArea.focus();
  textArea.select();
  textArea.setSelectionRange(0, textArea.value.length);
  let copied = false;
  try {
    copied = document.execCommand('copy');
  } finally {
    textArea.remove();
  }
  if (!copied) throw new Error('Clipboard copy was blocked.');
};

const formatDuration = (ms: number) => {
  const minutes = Math.max(1, Math.round(Math.abs(ms) / 60000));
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  if (days > 0) return `${days} day${days === 1 ? '' : 's'}${hours ? ` ${hours} hr` : ''}`;
  if (hours > 0) return `${hours} hr ${minutes % 60} min`;
  return `${minutes} min`;
};

const getPortalState = (portal: CandidatePortalStatus | null, now: number): PortalState => {
  if (!portal) return 'none';
  if (portal.revokedAt) return 'locked';
  const remaining = new Date(portal.expiresAt).getTime() - now;
  if (remaining <= 0) return 'expired';
  return remaining < EXPIRING_SOON_MS ? 'expiring' : 'active';
};

const categoryOf = (
  document: Pick<CandidateDocument, 'documentType' | 'documentNumber'>,
): Category => {
  const match = (Object.keys(CATEGORY_TYPES) as Exclude<Category, 'other'>[]).find((key) =>
    CATEGORY_TYPES[key].includes(document.documentType),
  );
  if (match) return match;
  if (document.documentType === 'OTHER') {
    if (
      document.documentNumber === 'employment-current' ||
      document.documentNumber?.startsWith('employment-')
    )
      return 'employment';
    if (document.documentNumber?.startsWith('education-')) return 'education';
  }
  return 'other';
};

const statusStyle = (status: string): { className: string; icon: LucideIcon } => {
  const value = status.toUpperCase();
  if (/(VERIFIED|APPROVED|ACCEPTED|COMPLETED)/.test(value))
    return { className: 'bg-emerald-50 text-emerald-700 ring-emerald-200', icon: CheckCircle2 };
  if (/(REJECT|FAIL|INVALID)/.test(value))
    return { className: 'bg-red-50 text-red-700 ring-red-200', icon: XCircle };
  if (value === 'UPLOADED')
    return { className: 'bg-emerald-50 text-emerald-700 ring-emerald-200', icon: CheckCircle2 };
  return { className: 'bg-amber-50 text-amber-700 ring-amber-200', icon: Clock };
};

const maskValue = (value: string) =>
  value.length <= 4 ? value : `${'•'.repeat(value.length - 4)}${value.slice(-4)}`;
const fileHref = (url: string, origin: string) =>
  /^https?:\/\//i.test(url) ? url : `${origin}${url}`;

/* ------------------------------------------------------------------ */
/* Small components                                                    */
/* ------------------------------------------------------------------ */
function Pill({
  className,
  icon: Icon,
  children,
}: {
  className: string;
  icon?: LucideIcon;
  children: ReactNode;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${className}`}
    >
      {Icon && <Icon size={12} aria-hidden="true" />}
      {children}
    </span>
  );
}

function DocStatus({ status }: { status: string }) {
  const style = statusStyle(status);
  return (
    <Pill className={style.className} icon={style.icon}>
      {humanize(status)}
    </Pill>
  );
}

function Panel({
  title,
  description,
  action,
  children,
}: {
  title: string;
  description: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">{title}</h2>
          <p className="mt-1 text-sm text-[var(--muted)]">{description}</p>
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function InfoGrid({ rows }: { rows: [string, unknown][] }) {
  return (
    <dl className="grid gap-x-6 gap-y-5 sm:grid-cols-2 lg:grid-cols-3">
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt className="text-xs font-medium text-[var(--muted)]">{label}</dt>
          <dd className={`mt-1 text-sm ${isFilled(value) ? 'font-medium' : 'text-[var(--muted)]'}`}>
            {valueOrDash(value)}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function EditableFields({
  rows,
  editing,
  values,
  onChange,
}: {
  rows: {
    key: ProfileKey;
    label: string;
    type?: 'text' | 'email' | 'date' | 'number' | 'textarea' | 'gender' | 'maritalStatus';
  }[];
  editing: boolean;
  values: ProfileDraft;
  onChange: (key: ProfileKey, value: string) => void;
}) {
  return (
    <dl className="grid gap-x-5 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
      {rows.map(({ key, label, type = 'text' }) => (
        <div key={key} className={type === 'textarea' ? 'sm:col-span-2 lg:col-span-3' : ''}>
          {editing ? (
            <label className="block text-xs font-medium text-[var(--muted)]">
              {label}
              {type === 'textarea' ? (
                <textarea
                  rows={3}
                  value={values[key]}
                  onChange={(event) => onChange(key, event.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2.5 text-sm text-[var(--foreground)]"
                />
              ) : type === 'gender' ? (
                <select
                  value={values[key]}
                  onChange={(event) => onChange(key, event.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2.5 text-sm text-[var(--foreground)]"
                >
                  <option value="">Prefer not to say</option>
                  <option value="FEMALE">Female</option>
                  <option value="MALE">Male</option>
                  <option value="NON_BINARY">Non-binary</option>
                  <option value="OTHER">Other</option>
                </select>
              ) : type === 'maritalStatus' ? (
                <select
                  value={values[key]}
                  onChange={(event) => onChange(key, event.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2.5 text-sm text-[var(--foreground)]"
                >
                  <option value="">Select marital status</option>
                  <option value="SINGLE">Single</option>
                  <option value="MARRIED">Married</option>
                  <option value="DIVORCED">Divorced</option>
                  <option value="WIDOWED">Widowed</option>
                  <option value="SEPARATED">Separated</option>
                </select>
              ) : (
                <input
                  type={type}
                  value={values[key]}
                  onChange={(event) => onChange(key, event.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2.5 text-sm text-[var(--foreground)]"
                />
              )}
            </label>
          ) : (
            <>
              <dt className="text-xs font-medium text-[var(--muted)]">{label}</dt>
              <dd className="mt-1 break-words text-sm">
                {type === 'date'
                  ? formatDate(values[key]) || 'Not provided'
                  : valueOrDash(values[key])}
              </dd>
            </>
          )}
        </div>
      ))}
    </dl>
  );
}

function ProgressBar({ percent }: { percent: number }) {
  return (
    <div
      className="h-2 overflow-hidden rounded-full bg-[var(--surface-muted)]"
      role="progressbar"
      aria-valuenow={percent}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div
        className="h-full rounded-full bg-[var(--primary)] transition-all"
        style={{ width: `${percent}%` }}
      />
    </div>
  );
}

function DocumentRow({
  document,
  origin,
  candidate,
  showCategory = false,
}: {
  document: CandidateDocument;
  origin: string;
  candidate?: CandidateDetail;
  showCategory?: boolean;
}) {
  const rejected = /(REJECT|FAIL|INVALID)/i.test(document.verificationStatus);
  return (
    <li className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 items-start gap-3">
        <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-[var(--surface-muted)] text-[var(--muted)]">
          <FileText size={17} aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-semibold">
            {document.displayName ||
              (candidate
                ? candidateDocumentDisplayName(document, candidate)
                : humanize(document.documentType))}
            {showCategory && (
              <span className="ml-2 text-xs font-medium text-[var(--muted)]">
                {CATEGORY_LABEL[categoryOf(document)]}
              </span>
            )}
          </p>
          <p className="truncate text-sm text-[var(--muted)]">{document.fileName}</p>
          <p className="mt-0.5 text-xs text-[var(--muted)]">
            {document.documentNumber ? `Number ${document.documentNumber}, ` : ''}uploaded{' '}
            {formatDateTime(document.uploadedAt) ?? '-'}
          </p>
          {rejected && (
            <p className="mt-1 text-xs text-red-600">
              Rejected. Ask the candidate for a clearer copy.
            </p>
          )}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-3 sm:flex-col sm:items-end sm:gap-1.5">
        <DocStatus status={candidateDocumentReviewLabel(document.verificationStatus)} />
        <a
          href={fileHref(document.fileUrl, origin)}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--primary)] hover:underline"
        >
          Open file <ExternalLink size={12} aria-hidden="true" />
        </a>
      </div>
    </li>
  );
}

function DocumentList({
  documents,
  origin,
  emptyText,
  candidate,
  showCategory,
}: {
  documents: CandidateDocument[];
  origin: string;
  emptyText: string;
  candidate?: CandidateDetail;
  showCategory?: boolean;
}) {
  if (!documents.length) {
    return (
      <p className="rounded-xl border border-dashed border-[var(--border)] px-4 py-8 text-center text-sm text-[var(--muted)]">
        {emptyText}
      </p>
    );
  }
  return (
    <ul className="divide-y divide-[var(--border)] overflow-hidden rounded-xl border border-[var(--border)]">
      {documents.map((document) => (
        <DocumentRow
          key={document.id}
          document={document}
          origin={origin}
          candidate={candidate}
          showCategory={showCategory}
        />
      ))}
    </ul>
  );
}

function IdentityCard({
  title,
  value,
  documents,
  origin,
  candidate,
  editing,
  onChange,
}: {
  title: string;
  value: unknown;
  documents: CandidateDocument[];
  origin: string;
  candidate?: CandidateDetail;
  editing?: boolean;
  onChange?: (value: string) => void;
}) {
  const [revealed, setRevealed] = useState(false);
  const [copied, setCopied] = useState(false);
  const text = isFilled(value) ? String(value) : '';
  const latest = [...documents].sort(
    (a, b) => new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime(),
  )[0];

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard access can be blocked; the value stays selectable on screen.
    }
  };

  return (
    <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="grid h-9 w-9 place-items-center rounded-lg bg-[var(--surface-muted)] text-[var(--primary)]">
            <Hash size={18} aria-hidden="true" />
          </span>
          <h3 className="font-semibold">{title}</h3>
        </div>
        {latest ? (
          <DocStatus status={candidateDocumentReviewLabel(latest.verificationStatus)} />
        ) : (
          <Pill className="bg-slate-100 text-slate-600 ring-slate-200">No file</Pill>
        )}
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-[var(--surface-muted)] px-4 py-3">
        <div>
          <p className="text-xs text-[var(--muted)]">Number</p>
          {editing ? (
            <input
              aria-label={`${title} number`}
              value={text}
              onChange={(event) => onChange?.(event.target.value)}
              className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 font-mono text-sm"
            />
          ) : (
            <p
              className={`mt-0.5 font-mono text-sm ${text ? 'font-semibold tracking-wide' : 'font-sans text-[var(--muted)]'}`}
            >
              {text ? (revealed ? text : maskValue(text)) : 'Not provided'}
            </p>
          )}
        </div>
        {!editing && text && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setRevealed((previous) => !previous)}
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[var(--muted)] hover:bg-[var(--surface)]"
              aria-pressed={revealed}
            >
              {revealed ? (
                <EyeOff size={14} aria-hidden="true" />
              ) : (
                <Eye size={14} aria-hidden="true" />
              )}
              {revealed ? 'Hide' : 'Show'}
            </button>
            <button
              type="button"
              onClick={copy}
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[var(--muted)] hover:bg-[var(--surface)]"
            >
              {copied ? (
                <CheckCircle2 size={14} className="text-emerald-600" aria-hidden="true" />
              ) : (
                <Copy size={14} aria-hidden="true" />
              )}
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
        )}
      </div>
      {documents.length > 0 && (
        <div className="mt-3">
          <DocumentList documents={documents} origin={origin} emptyText="" candidate={candidate} />
        </div>
      )}
    </section>
  );
}

function DurationPicker({
  value,
  onChange,
  valid,
}: {
  value: string;
  onChange: (value: string) => void;
  valid: boolean;
}) {
  return (
    <div>
      <p className="text-sm font-medium">Link stays active for</p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {DAY_PRESETS.map((preset) => (
          <button
            key={preset}
            type="button"
            onClick={() => onChange(String(preset))}
            aria-pressed={value === String(preset)}
            className={`rounded-lg border px-3 py-2 text-sm font-semibold transition ${value === String(preset) ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--primary-foreground)]' : 'border-[var(--border)] hover:bg-[var(--surface-muted)]'}`}
          >
            {preset} {preset === 1 ? 'day' : 'days'}
          </button>
        ))}
        <label className="flex items-center gap-2 text-sm">
          <span className="sr-only">Custom number of days</span>
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={MAX_PORTAL_DAYS}
            value={value}
            onChange={(event) => onChange(event.target.value)}
            aria-invalid={!valid}
            className={`w-20 rounded-lg border bg-[var(--surface)] px-3 py-2 text-sm ${valid ? 'border-[var(--border)]' : 'border-red-300'}`}
          />
          <span className="text-[var(--muted)]">days</span>
        </label>
      </div>
      {!valid && (
        <p className="mt-1.5 text-xs text-red-600">
          Enter a whole number from 1 to {MAX_PORTAL_DAYS}.
        </p>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */
export default function CandidateDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { accessToken, permissions, user } = useAuth();
  const canUpdateCandidate = permissions.includes('candidate.update');
  const canEditFullCandidateForm = Boolean(
    user?.role.isSuperAdmin || (user?.role.isCompanyAdmin && canUpdateCandidate),
  );
  const canExportCandidate = permissions.includes('candidate.export');
  const [candidate, setCandidate] = useState<CandidateDetail | null>(null);
  const [bgvCases, setBgvCases] = useState<BGVCase[]>([]);
  const [casesLoading, setCasesLoading] = useState(false);
  const [casesError, setCasesError] = useState('');
  const [portal, setPortal] = useState<CandidatePortalStatus | null>(null);
  const [profileValues, setProfileValues] = useState<ProfileDraft | null>(null);
  const [editingProfile, setEditingProfile] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [companyRemarkDraft, setCompanyRemarkDraft] = useState('');
  const [savingCompanyRemark, setSavingCompanyRemark] = useState(false);
  const [downloadingForm, setDownloadingForm] = useState(false);
  const [downloadingCandidateExcel, setDownloadingCandidateExcel] = useState(false);
  const [daysInput, setDaysInput] = useState('2');
  const [tab, setTab] = useState<Tab>('summary');
  const [docFilter, setDocFilter] = useState<Category | 'all'>('all');
  const [confirmLock, setConfirmLock] = useState(false);
  const [confirmReplace, setConfirmReplace] = useState(false);
  const [confirmCorrectionsUnlock, setConfirmCorrectionsUnlock] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [portalLinkCopied, setPortalLinkCopied] = useState(false);
  const [whatsappMessageCopied, setWhatsappMessageCopied] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const load = useCallback(async () => {
    setLoading(true);
    setCasesLoading(true);
    setCasesError('');
    setError('');
    try {
      const casesRequest = listBGVCases({ page: 1, limit: 100, candidateId: id }, accessToken)
        .then(({ items }) => ({ items, error: '' }))
        .catch((requestError: unknown) => ({
          items: [],
          error:
            requestError instanceof Error
              ? requestError.message
              : 'Could not load this candidate’s BGV cases.',
        }));
      const [detail, status, casesResult] = await Promise.all([
        getCandidate(id, accessToken),
        getCandidatePortalStatus(id, accessToken),
        casesRequest,
      ]);
      const candidateDetail = detail as CandidateDetail;
      setCandidate(candidateDetail);
      setCompanyRemarkDraft(candidateDetail.companyRemark || '');
      setDaysInput(String(candidateDetail.portalLinkExpiryDays ?? 2));
      setProfileValues(toProfileDraft(candidateDetail));
      setPortal(
        status ?? (detail.portalInvitation ? { ...detail.portalInvitation, url: null } : null),
      );
      setBgvCases(casesResult.items);
      setCasesError(casesResult.error);
    } catch (requestError) {
      setError(
        requestError instanceof ApiError
          ? requestError.message
          : 'Could not load candidate details.',
      );
    } finally {
      setLoading(false);
      setCasesLoading(false);
    }
  }, [id, accessToken]);

  const saveProfile = async () => {
    if (!profileValues) return;
    setSavingProfile(true);
    setError('');
    setNotice('');
    try {
      const payload = Object.fromEntries(
        editableProfileFields.map((key) => [
          key,
          key === 'childrenCount'
            ? profileValues[key]
              ? Number(profileValues[key])
              : null
            : profileValues[key].trim() || null,
        ]),
      );
      await updateCandidate(id, payload, accessToken);
      setEditingProfile(false);
      setNotice('Candidate details saved.');
      await load();
    } catch (saveError) {
      setError(
        saveError instanceof ApiError ? saveError.message : 'Could not save candidate details.',
      );
    } finally {
      setSavingProfile(false);
    }
  };

  const saveFullCandidateForm = async (
    payload: CandidateFormUpdate,
    dynamicResponses?: Record<string, Record<string, unknown>>,
  ) => {
    setError('');
    setNotice('');
    try {
      let updated = await updateCandidateForm(id, payload, accessToken);
      if (dynamicResponses) {
        updated = await updateCandidateFormResponses(id, dynamicResponses, accessToken);
      }
      setCandidate(updated as CandidateDetail);
      setProfileValues(toProfileDraft(updated as CandidateDetail));
      setNotice('Candidate form answers saved.');
    } catch (saveError) {
      const message =
        saveError instanceof ApiError
          ? saveError.message
          : 'Could not save candidate form answers.';
      setError(message);
      throw new Error(message);
    }
  };

  const saveFullCandidateFormResponses = async (
    responses: Record<string, Record<string, unknown>>,
  ) => {
    setError('');
    setNotice('');
    try {
      const updated = await updateCandidateFormResponses(id, responses, accessToken);
      setCandidate(updated as CandidateDetail);
      setProfileValues(toProfileDraft(updated as CandidateDetail));
      setNotice('Candidate form answers saved.');
    } catch (saveError) {
      const message =
        saveError instanceof ApiError
          ? saveError.message
          : 'Could not save candidate form answers.';
      setError(message);
      throw new Error(message);
    }
  };

  const uploadFullCandidateDocument = async (
    file: File,
    options: {
      documentType: string;
      documentNumber?: string;
      documentRequirementCode?: string;
      documentCategory?: 'EMPLOYMENT' | 'ADDRESS' | 'EDUCATION';
      customFormId?: string;
    },
  ) => {
    try {
      const updated = await uploadCandidateFormDocument(id, file, options, accessToken);
      setCandidate(updated as CandidateDetail);
      setNotice('Candidate document uploaded.');
    } catch (uploadError) {
      const message =
        uploadError instanceof ApiError
          ? uploadError.message
          : 'Could not upload candidate document.';
      setError(message);
      throw new Error(message);
    }
  };

  const deleteFullCandidateDocument = async (documentId: string) => {
    try {
      const updated = await deleteCandidateFormDocument(id, documentId, accessToken);
      setCandidate(updated as CandidateDetail);
      setNotice('Candidate document deleted.');
    } catch (deleteError) {
      const message =
        deleteError instanceof ApiError
          ? deleteError.message
          : 'Could not delete candidate document.';
      setError(message);
      throw new Error(message);
    }
  };

  const saveCompanyRemark = async () => {
    setSavingCompanyRemark(true);
    setError('');
    setNotice('');
    try {
      const updated = await updateCandidate(
        id,
        { companyRemark: companyRemarkDraft.trim() || null },
        accessToken,
      );
      setCandidate((current) =>
        current ? { ...current, companyRemark: updated.companyRemark } : current,
      );
      setCompanyRemarkDraft(updated.companyRemark || '');
      setNotice('Candidate remark saved and shared with the client.');
    } catch (saveError) {
      setError(
        saveError instanceof ApiError ? saveError.message : 'Could not save candidate remark.',
      );
    } finally {
      setSavingCompanyRemark(false);
    }
  };

  useEffect(() => {
    if (!id) return;
    const timer = window.setTimeout(() => {
      void load();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [id, load]);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    const refreshCandidateDetails = () => {
      if (document.visibilityState !== 'visible' || editingProfile || busy) return;
      void getCandidate(id, accessToken)
        .then((detail) => {
          if (cancelled) return;
          const candidateDetail = detail as CandidateDetail;
          setCandidate(candidateDetail);
          setProfileValues(toProfileDraft(candidateDetail));
        })
        .catch(() => undefined);
    };
    const refreshPortalStatus = () => {
      if (document.visibilityState !== 'visible') return;
      void getCandidatePortalStatus(id, accessToken)
        .then((status) => {
          if (!cancelled && status) setPortal(status);
        })
        .catch(() => undefined);
    };
    const intervalId = window.setInterval(() => {
      refreshPortalStatus();
      refreshCandidateDetails();
    }, 15000);
    const refreshVisiblePage = () => {
      refreshPortalStatus();
      refreshCandidateDetails();
    };
    window.addEventListener('focus', refreshVisiblePage);
    document.addEventListener('visibilitychange', refreshVisiblePage);
    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
      window.removeEventListener('focus', refreshVisiblePage);
      document.removeEventListener('visibilitychange', refreshVisiblePage);
    };
  }, [id, accessToken, editingProfile, busy]);

  // Keeps the "expires in" countdown and the expired state current without a refresh.
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);

  const parsedDays = Number(daysInput);
  const daysValid =
    daysInput.trim() !== '' &&
    Number.isInteger(parsedDays) &&
    parsedDays >= 1 &&
    parsedDays <= MAX_PORTAL_DAYS;
  const newExpiry = daysValid ? new Date(now + parsedDays * 86400000) : null;

  const state = getPortalState(portal, now);
  const expired = portal ? new Date(portal.expiresAt).getTime() <= now : false;
  const needsResend = state === 'expired' || (state === 'locked' && expired);

  const documents = useMemo(() => candidate?.documents ?? [], [candidate]);
  const origin = (process.env.NEXT_PUBLIC_API ?? '').replace(/\/api\/v1\/?$/, '');
  const docsOf = useCallback(
    (category: Category) => documents.filter((document) => categoryOf(document) === category),
    [documents],
  );

  const field = useCallback(
    (key: string): unknown =>
      candidate ? (candidate as unknown as Record<string, unknown>)[key] : undefined,
    [candidate],
  );

  const completeness = useMemo(
    () =>
      PROFILE_SECTIONS.map((section) => {
        const filled = section.fields.filter((key) => isFilled(field(key))).length;
        return {
          label: section.label,
          filled,
          total: section.fields.length,
          percent: Math.round((filled / section.fields.length) * 100),
        };
      }),
    [field],
  );
  const overallPercent = completeness.length
    ? Math.round(
        completeness.reduce((sum, section) => sum + section.percent, 0) / completeness.length,
      )
    : 0;

  const verifiedCount = documents.filter((document) =>
    /(VERIFIED|APPROVED|ACCEPTED|COMPLETED)/i.test(document.verificationStatus),
  ).length;
  const rejectedCount = documents.filter((document) =>
    /(REJECT|FAIL|INVALID)/i.test(document.verificationStatus),
  ).length;
  const reviewCount = documents.length - verifiedCount - rejectedCount;
  const pendingItems = candidate?.intakeProgress?.pending ?? [];
  const rejectedDocuments = documents.filter((document) =>
    isDocumentRejected(document.verificationStatus),
  );
  const consentHistory = [
    ...bgvCases.flatMap((bgvCase) =>
      (bgvCase.consents ?? []).map((consent) => ({ ...consent, caseNumber: bgvCase.caseNumber })),
    ),
    ...(candidate?.consents ?? []).map((consent) => ({
      ...consent,
      caseNumber: null as string | null,
    })),
  ].sort(
    (a, b) =>
      new Date(b.consentedAt || b.createdAt || 0).getTime() -
      new Date(a.consentedAt || a.createdAt || 0).getTime(),
  );
  const latestConsent = consentHistory[0];
  const consentStatus =
    latestConsent?.consentGiven && !latestConsent.revokedAt
      ? 'Yes'
      : latestConsent?.revokedAt
        ? 'Revoked'
        : 'No';
  const visiblePendingItems =
    consentStatus === 'Yes' ? pendingItems.filter((item) => item.type !== 'consent') : pendingItems;
  const correctionUnlockAvailable =
    canUpdateCandidate &&
    consentStatus === 'Yes' &&
    !['COMPLETED', 'CANCELLED'].includes(bgvCases[0]?.status ?? '');

  const run = async (action: () => Promise<void>, fallback: string) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await action();
    } catch (requestError) {
      setError(
        requestError instanceof ApiError
          ? requestError.message
          : requestError instanceof TypeError
            ? `Could not reach the API server: ${requestError.message}`
            : requestError instanceof Error
              ? requestError.message
              : fallback,
      );
    } finally {
      setBusy(false);
    }
  };

  const issueLink = (mode: 'activate' | 'extend' | 'extend-email' | 'resend') => {
    if (!daysValid) return;
    void run(async () => {
      const result =
        mode === 'extend'
          ? await extendCandidatePortal(id, parsedDays, accessToken)
          : mode === 'extend-email'
            ? await extendCandidatePortal(id, parsedDays, accessToken, true)
            : await activateCandidatePortal(id, parsedDays, accessToken);
      setPortal({
        ...result,
        revokedAt: null,
        reminderCount:
          'reminderCount' in result ? result.reminderCount : portal?.reminderCount || 0,
        lastRemindedAt:
          'lastRemindedAt' in result ? result.lastRemindedAt : portal?.lastRemindedAt || null,
      });
      const until = formatDateTime(result.expiresAt) ?? '';
      const emailSent = 'emailSent' in result && result.emailSent;
      if (mode === 'extend' || mode === 'extend-email') {
        setNotice(
          mode === 'extend-email'
            ? emailSent
              ? `Link extended until ${until}. The existing link is unchanged, and an email was sent.`
              : `Link extended until ${until}, but the email could not be delivered. The existing link is still active.`
            : `Link extended until ${until}. The existing link is unchanged, and no email was sent.`,
        );
      } else {
        setNotice(
          emailSent
            ? mode === 'resend'
              ? `Invitation sent. A new link is active until ${until}.`
              : `Portal link activated until ${until}.`
            : `Portal access is active until ${until}, but the email could not be delivered. Use the active link below to share it with the candidate.`,
        );
      }
    }, 'Could not update portal access.');
  };

  const sendPortalReminder = () => {
    void run(async () => {
      const result = await sendCandidatePortalReminder(id, accessToken);
      setPortal(result);
      setNotice(
        result.emailSent
          ? `Reminder sent using the same portal link. Expiry remains ${formatDateTime(result.expiresAt)}.`
          : 'The portal link is still active, but the reminder email could not be delivered.',
      );
    }, 'Could not send portal reminder.');
  };

  const changeCandidateStatus = (status: Candidate['status']) => {
    if (!candidate || status === candidate.status) return;
    void run(async () => {
      const updated = await updateCandidate(id, { status }, accessToken);
      setCandidate((current) =>
        current ? { ...current, status: updated.status, updatedAt: updated.updatedAt } : current,
      );
      setNotice(`Candidate status changed to ${humanize(status)}.`);
    }, 'Could not update candidate status.');
  };

  const replacePortalLink = () => {
    setConfirmReplace(false);
    issueLink('resend');
  };

  const setLocked = (locked: boolean) => {
    setConfirmLock(false);
    void run(async () => {
      const result = await setCandidatePortalLocked(id, locked, accessToken);
      setPortal(result);
      setNotice(
        locked
          ? 'Portal link locked. The candidate can no longer open it.'
          : 'Portal link unlocked.',
      );
    }, 'Could not update portal access.');
  };

  const unlockPortalForCorrections = () => {
    setConfirmCorrectionsUnlock(false);
    if (!daysValid) return;
    void run(async () => {
      const result = await unlockCandidatePortalForCorrections(id, parsedDays, accessToken);
      setPortal({ ...result, revokedAt: null, reminderCount: 0, lastRemindedAt: null });
      await load();
      const until = formatDateTime(result.expiresAt) ?? '';
      setNotice(
        result.emailSent
          ? `Existing consent revoked. The correction link is active until ${until}, and the candidate must consent again.`
          : `Existing consent revoked and the correction link is active until ${until}, but the email could not be delivered. Share the active link below; the candidate must consent again.`,
      );
    }, 'Could not unlock the candidate portal for corrections.');
  };

  const copyActivePortalLink = async () => {
    if (!portal?.url) return;
    setPortalLinkCopied(false);
    try {
      await copyTextToClipboard(portal.url);
      setPortalLinkCopied(true);
      window.setTimeout(() => setPortalLinkCopied(false), 2000);
      setNotice('Portal link copied.');
    } catch {
      setPortalLinkCopied(false);
      setError('Could not copy the link. Check clipboard permissions and try again.');
    }
  };

  const getPortalWhatsAppMessage = () => {
    if (!candidate || !portal?.url) return null;
    const companyName = candidate.company?.name || 'Candidate Verification Team';
    const clientName = candidate.client?.name;
    return [
      `Hello ${formatCandidateName(candidate)},`,
      '',
      `${companyName}${clientName ? `, on behalf of ${clientName},` : ''} has invited you to complete your background verification.`,
      'Please use the secure candidate portal link below to submit your details and required documents:',
      portal.url,
      '',
      `Please complete the form before the link expires on ${formatDateTime(portal.expiresAt)}.`,
      '',
      'Regards,',
      companyName,
      ...(clientName ? [`On behalf of ${clientName}`] : []),
    ].join('\n');
  };

  const copyPortalWhatsAppMessage = async () => {
    const message = getPortalWhatsAppMessage();
    if (!message) return;
    setWhatsappMessageCopied(false);
    setError('');
    try {
      await copyTextToClipboard(message);
      setWhatsappMessageCopied(true);
      window.setTimeout(() => setWhatsappMessageCopied(false), 2000);
      setNotice('Full WhatsApp message copied, including the portal link and expiry.');
    } catch {
      setError('Could not copy the WhatsApp message. Check clipboard permissions and try again.');
    }
  };

  const sharePortalViaWhatsApp = () => {
    if (
      !candidate ||
      !portal?.url ||
      !whatsappNumber ||
      !['active', 'expiring'].includes(state)
    )
      return;
    const message = getPortalWhatsAppMessage();
    if (!message) return;
    const url = `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(message)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
    setNotice('WhatsApp opened with the candidate message ready. Review it and tap Send.');
  };

  const downloadForm = async () => {
    if (!candidate) return;
    setDownloadingForm(true);
    setError('');
    setNotice('');
    try {
      await downloadCandidateFormPdf(id, candidate.candidateCode, accessToken);
      setNotice('Candidate form PDF downloaded.');
    } catch (downloadError) {
      setError(
        downloadError instanceof ApiError
          ? downloadError.message
          : 'Could not download the candidate form PDF.',
      );
    } finally {
      setDownloadingForm(false);
    }
  };

  const downloadCandidateDetails = async () => {
    if (!candidate) return;
    setDownloadingCandidateExcel(true);
    setError('');
    setNotice('');
    try {
      await downloadCandidateExcel(id, candidate.candidateCode, accessToken);
      setNotice('Candidate information Excel downloaded.');
    } catch (downloadError) {
      setError(
        downloadError instanceof ApiError
          ? downloadError.message
          : 'Could not download candidate information.',
      );
    } finally {
      setDownloadingCandidateExcel(false);
    }
  };

  if (loading && !candidate)
    return (
      <div className="grid min-h-[50vh] place-items-center text-[var(--muted)]">
        <Loader2 className="animate-spin" aria-label="Loading" />
      </div>
    );
  if (!candidate)
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-700">
        {error || 'Candidate not found.'}
      </div>
    );

  const stateInfo = PORTAL_STATES[state];
  const StateIcon = stateInfo.icon;
  const candidateFormConfig =
    candidate.subclient?.candidateFormConfig ??
    candidate.client?.candidateFormConfig ??
    DEFAULT_CANDIDATE_FORM_CONFIG;
  const configuredReferenceSections =
    candidateFormConfig.dynamicForms?.REFERENCE?.enabled !== false &&
    (candidateFormConfig.dynamicForms?.REFERENCE?.definition?.sections ?? []).some(
      (section) => section.enabled !== false,
    );
  const hasReferenceSnapshotForm =
    candidate.candidateDynamicForm?.forms.some((form) =>
      form.checkType.toUpperCase().includes('REFERENCE'),
    ) ?? false;
  const referenceTabEnabled =
    candidateFormConfig.sections.reference.enabled ||
    configuredReferenceSections ||
    hasReferenceSnapshotForm;
  const educationFormConfig = candidateFormConfig;
  const educationDynamicSections =
    educationFormConfig?.dynamicForms?.EDUCATION?.enabled !== false
      ? (educationFormConfig?.dynamicForms?.EDUCATION?.definition?.sections ?? []).filter(
          (section) => section.enabled !== false,
        )
      : [];
  const educationDocumentLabels = Object.fromEntries(
    educationDynamicSections.flatMap((section) =>
      (section.documents ?? [])
        .filter((document) => document.enabled !== false)
        .map((document) => [
          `CLIENT_EDUCATION:${section.id}:${document.code}`,
          document.label,
        ]),
    ),
  ) as Record<string, string>;
  const expiresAt = portal ? new Date(portal.expiresAt) : null;
  const remainingMs = expiresAt ? expiresAt.getTime() - now : 0;
  const initials =
    `${candidate.firstName?.[0] ?? ''}${candidate.lastName?.[0] ?? ''}`.toUpperCase() || '?';
  const phoneDigits = candidate.phone?.replace(/\D/g, '') ?? '';
  const whatsappNumber =
    phoneDigits.length === 10
      ? `91${phoneDigits}`
      : phoneDigits.startsWith('0') && phoneDigits.length === 11
        ? `91${phoneDigits.slice(1)}`
        : phoneDigits;

  const tabs: { key: Tab; label: string; icon: LucideIcon; count?: number }[] = [
    { key: 'summary', label: 'Summary', icon: LayoutDashboard },
    { key: 'submitted', label: 'Submitted details', icon: FileText },
    {
      key: 'pending',
      label: 'Pending items',
      icon: ClipboardList,
      count: visiblePendingItems.length + rejectedDocuments.length,
    },
    { key: 'personal', label: 'Personal', icon: UserRound },
    ...(candidateFormConfig.sections.family.enabled
      ? [{ key: 'family' as const, label: 'Family', icon: Users }]
      : []),
    ...(candidateFormConfig.sections.identity.enabled &&
    IDENTITY_ITEMS.some((item) => candidateFormConfig[item.fieldKey].enabled)
      ? [
          {
            key: 'identity' as const,
            label: 'Identity',
            icon: Hash,
            count: docsOf('identity').length,
          },
        ]
      : []),
    ...(candidateFormConfig.sections.education.enabled
      ? [
          {
            key: 'education' as const,
            label: 'Education',
            icon: GraduationCap,
            count: docsOf('education').length,
          },
        ]
      : []),
    ...(candidateFormConfig.sections.employment.enabled
      ? [
          {
            key: 'employment' as const,
            label: 'Employment',
            icon: BriefcaseBusiness,
            count: docsOf('employment').length,
          },
        ]
      : []),
    ...(referenceTabEnabled
      ? [
          {
            key: 'reference' as const,
            label: 'Reference check',
            icon: Users,
            count: candidate.referenceChecks?.length ?? 0,
          },
        ]
      : []),
    ...(candidateFormConfig.sections.bgv.enabled &&
    candidateFormConfig.customForms.some((form) => form.enabled && form.category === 'BGV')
      ? [{ key: 'bgv' as const, label: 'BGV forms', icon: FileText }]
      : []),
    ...(candidateFormConfig.sections.court.enabled &&
    candidateFormConfig.customForms.some((form) => form.enabled && form.category === 'COURT')
      ? [{ key: 'court' as const, label: 'Court check', icon: ShieldCheck }]
      : []),
    ...(candidateFormConfig.sections.cibil.enabled &&
    candidateFormConfig.customForms.some((form) => form.enabled && form.category === 'CIBIL')
      ? [{ key: 'cibil' as const, label: 'CIBIL', icon: Hash }]
      : []),
    ...(candidateFormConfig.sections.world.enabled &&
    candidateFormConfig.customForms.some((form) => form.enabled && form.category === 'WORLD')
      ? [{ key: 'world' as const, label: 'World check', icon: ShieldCheck }]
      : []),
    ...(candidateFormConfig.sections.socialMedia.enabled &&
    candidateFormConfig.customForms.some((form) => form.enabled && form.category === 'SOCIAL_MEDIA')
      ? [{ key: 'socialMedia' as const, label: 'Social media', icon: Users }]
      : []),
    ...(candidateFormConfig.sections.policeVerification.enabled
      ? [{ key: 'police' as const, label: 'Police verification', icon: ShieldCheck }]
      : []),
    ...(candidateFormConfig.sections.otherChecks.enabled &&
    candidateFormConfig.customForms.some((form) => form.enabled && form.category === 'OTHER_CHECKS')
      ? [{ key: 'otherChecks' as const, label: 'Other checks', icon: FileText }]
      : []),
    ...(candidateFormConfig.sections.address.enabled
      ? [{ key: 'addresses' as const, label: 'Addresses', icon: Home }]
      : []),
    { key: 'documents', label: 'Documents', icon: FileText, count: documents.length },
    { key: 'consent', label: 'Consent', icon: ShieldCheck },
    { key: 'portal', label: 'Portal access', icon: ShieldCheck },
    { key: 'full-form', label: 'Full candidate form', icon: FileText },
  ];

  const attention: { text: string; tab: Tab; tone: 'red' | 'amber' }[] = [];
  if (needsResend)
    attention.push({
      text: 'The portal link has expired. Resend the invitation so the candidate can continue.',
      tab: 'portal',
      tone: 'red',
    });
  else if (state === 'expiring')
    attention.push({
      text: `The portal link is active and expires in ${formatDuration(remainingMs)}, on ${formatDateTime(expiresAt)}.`,
      tab: 'portal',
      tone: 'amber',
    });
  if (state === 'locked' && !expired)
    attention.push({
      text: 'The portal link is locked, so the candidate cannot submit anything.',
      tab: 'portal',
      tone: 'amber',
    });
  if (rejectedCount > 0)
    attention.push({
      text: `${rejectedCount} document${rejectedCount === 1 ? ' was' : 's were'} rejected and may need a new upload.`,
      tab: 'documents',
      tone: 'red',
    });
  if (reviewCount > 0)
    attention.push({
      text: `${reviewCount} document${reviewCount === 1 ? ' is' : 's are'} waiting for review.`,
      tab: 'documents',
      tone: 'amber',
    });
  if (!isFilled(field('aadhaarNumber')) || !isFilled(field('panNumber')))
    attention.push({ text: 'Aadhaar or PAN number is missing.', tab: 'identity', tone: 'amber' });
  if (documents.length === 0)
    attention.push({
      text: 'The candidate has not uploaded any documents yet.',
      tab: 'documents',
      tone: 'amber',
    });

  const filteredDocuments = docFilter === 'all' ? documents : docsOf(docFilter);
  const selectedFormTab = PREVIEW_TAB_BY_PROFILE_TAB[tab];

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <button
        type="button"
        onClick={() => router.push('/company/candidates')}
        className="inline-flex items-center gap-2 text-sm text-[var(--muted)] hover:text-[var(--foreground)]"
      >
        <ArrowLeft size={15} aria-hidden="true" />
        Back to candidates
      </button>

      <header className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <span
              className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-[var(--surface-muted)] text-lg font-semibold text-[var(--primary)]"
              aria-hidden="true"
            >
              {initials}
            </span>
            <div className="min-w-0">
              <h1 className="truncate text-2xl font-semibold">{formatCandidateName(candidate)}</h1>
              <p className="mt-0.5 text-sm text-[var(--muted)]">
                {candidate.candidateCode}
                {candidate.email ? `, ${candidate.email}` : ''}
              </p>
              {candidate.phone && whatsappNumber && (
                <a
                  href={`https://wa.me/${whatsappNumber}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-1 inline-flex items-center gap-1.5 text-sm text-emerald-700 hover:underline"
                  aria-label={`Message ${formatCandidateName(candidate)} on WhatsApp`}
                >
                  <MessageCircle size={14} aria-hidden="true" />
                  {candidate.phone}
                </a>
              )}
              {candidate.client && (
                <p className="mt-0.5 text-xs text-[var(--muted)]">
                  Client: {candidate.client.name}
                  {candidate.subclient?.name ? ` · Subclient: ${candidate.subclient.name}` : ''}
                </p>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void downloadForm()}
              disabled={downloadingForm}
              className="inline-flex items-center gap-2 rounded-lg border border-[var(--border)] px-3 py-2 text-sm font-semibold transition hover:bg-[var(--surface-muted)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {downloadingForm ? (
                <Loader2 size={15} className="animate-spin" aria-hidden="true" />
              ) : (
                <Download size={15} aria-hidden="true" />
              )}
              Download form PDF
            </button>
            {canExportCandidate && (
              <button
                type="button"
                onClick={() => void downloadCandidateDetails()}
                disabled={downloadingCandidateExcel}
                className="inline-flex items-center gap-2 rounded-lg border border-[var(--border)] px-3 py-2 text-sm font-semibold transition hover:bg-[var(--surface-muted)] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {downloadingCandidateExcel ? (
                  <Loader2 size={15} className="animate-spin" aria-hidden="true" />
                ) : (
                  <Download size={15} aria-hidden="true" />
                )}
                Download Excel
              </button>
            )}
            {canUpdateCandidate ? (
              <label className="sr-only" htmlFor="candidate-status">
                Candidate status
              </label>
            ) : null}
            {canUpdateCandidate ? (
              <select
                id="candidate-status"
                aria-label="Candidate status"
                value={candidate.status}
                onChange={(event) =>
                  changeCandidateStatus(event.target.value as Candidate['status'])
                }
                disabled={busy}
                className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm font-medium disabled:opacity-50"
              >
                {candidate.status === 'COMPLETED' && (
                  <option value="COMPLETED" disabled>
                    {candidateStatusLabel('COMPLETED')}
                  </option>
                )}
                {(
                  [
                    'PENDING',
                    'INVITED',
                    'IN_PROGRESS',
                    'DETAILS_SUBMITTED',
                    'WITHDRAWN',
                    'CANCELLED',
                    'ON_HOLD',
                  ] as Candidate['status'][]
                ).map((status) => (
                  <option key={status} value={status}>
                    {candidateStatusLabel(status)}
                  </option>
                ))}
              </select>
            ) : (
              <Pill className="bg-[var(--surface-muted)] text-[var(--muted)] ring-[var(--border)]">
                {candidateStatusLabel(candidate.status)}
              </Pill>
            )}
            <button
              type="button"
              onClick={() => setTab('portal')}
              className="rounded-full"
              aria-label={`Portal link ${stateInfo.label}. Open portal access`}
            >
              <Pill className={stateInfo.badge} icon={StateIcon}>
                Portal {stateInfo.label.toLowerCase()}
              </Pill>
            </button>
          </div>
        </div>
      </header>

      <div aria-live="polite">
        {(error || notice) && (
          <div
            role={error ? 'alert' : 'status'}
            className={`flex items-center gap-2 rounded-lg border px-3 py-2.5 text-sm ${error ? 'border-red-200 bg-red-50 text-red-700' : 'border-emerald-200 bg-emerald-50 text-emerald-700'}`}
          >
            {error ? (
              <AlertTriangle size={16} aria-hidden="true" />
            ) : (
              <CheckCircle2 size={16} aria-hidden="true" />
            )}
            {error || notice}
          </div>
        )}
      </div>

      <Panel
        title="BGV cases"
        description="Open a case directly from this candidate profile."
        action={
          bgvCases.length > 0 ? (
            <span className="text-xs font-semibold text-[var(--muted)]">
              {bgvCases.length} found
            </span>
          ) : undefined
        }
      >
        {casesLoading ? (
          <p className="text-sm text-[var(--muted)]">Loading candidate cases…</p>
        ) : casesError ? (
          <p role="alert" className="text-sm text-red-700">
            {casesError}
          </p>
        ) : bgvCases.length > 0 ? (
          <div className="space-y-2">
            {bgvCases.map((bgvCase) => (
              <div
                key={bgvCase.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border)] p-3"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{bgvCase.caseNumber}</p>
                  <p className="mt-1 text-xs text-[var(--muted)]">
                    {bgvCase.client?.name || candidate.client?.name || 'Client'}
                    {bgvCase.subclient?.name ? ` · ${bgvCase.subclient.name}` : ''} ·{' '}
                    {humanize(bgvCase.status)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => router.push(`/company/bgv-cases/${bgvCase.id}`)}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[var(--border)] px-3 py-2 text-xs font-semibold text-[var(--primary)] transition hover:bg-[var(--surface-muted)]"
                >
                  Open case <ArrowRight size={14} aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-[var(--border)] px-4 py-4">
            <p className="text-sm text-[var(--muted)]">
              No BGV cases are linked to this candidate yet.
            </p>
            <button
              type="button"
              onClick={() =>
                router.push(
                  `/company/bgv-cases?createCandidateId=${encodeURIComponent(candidate.id)}`,
                )
              }
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[var(--primary)] px-3.5 py-2.5 text-xs font-semibold text-[var(--primary-foreground)] transition hover:opacity-90"
            >
              <ArrowRight size={14} aria-hidden="true" /> Create BGV case
            </button>
          </div>
        )}
      </Panel>

      <nav aria-label="Candidate sections">
        <div
          role="tablist"
          className="flex gap-1 overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1"
        >
          {tabs.map(({ key, label, icon: Icon, count }) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              onClick={() => setTab(key)}
              className={`inline-flex shrink-0 items-center justify-center gap-2 rounded-lg px-3.5 py-2.5 text-sm font-semibold transition sm:flex-1 ${tab === key ? 'bg-[var(--primary)] text-[var(--primary-foreground)]' : 'text-[var(--muted)] hover:bg-[var(--surface-muted)]'}`}
            >
              <Icon size={15} aria-hidden="true" />
              <span className="whitespace-nowrap">{label}</span>
              {count !== undefined && count > 0 && (
                <span
                  className={`rounded-full px-1.5 text-[10px] ${tab === key ? 'bg-white/25' : 'bg-[var(--surface-muted)]'}`}
                >
                  {count}
                </span>
              )}
            </button>
          ))}
        </div>
      </nav>

      {!selectedFormTab &&
        profileValues &&
        ['personal', 'family', 'identity', 'education', 'employment', 'addresses'].includes(
          tab,
        ) && (
          <div className="flex justify-end gap-2">
            {editingProfile ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setProfileValues(toProfileDraft(candidate));
                    setEditingProfile(false);
                    setError('');
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] px-3 py-2 text-xs font-semibold"
                >
                  <X size={14} />
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void saveProfile()}
                  disabled={savingProfile}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--primary)] px-3 py-2 text-xs font-semibold text-[var(--primary-foreground)] disabled:opacity-50"
                >
                  <Save size={14} />
                  {savingProfile ? 'Saving…' : 'Save changes'}
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setEditingProfile(true);
                  setNotice('');
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] px-3 py-2 text-xs font-semibold hover:bg-[var(--surface-muted)]"
              >
                <Pencil size={14} />
                Edit details
              </button>
            )}
          </div>
        )}

      {tab === 'submitted' && (
        <div className="space-y-3">
          <CandidateSubmittedDetails candidate={candidate} />
        </div>
      )}
      {tab === 'full-form' && (
        <div className="space-y-3">
          <CandidatePortalPreview
            key={`${candidate.id}-${candidate.updatedAt}`}
            candidate={candidate}
            canEdit={canEditFullCandidateForm}
            onSave={saveFullCandidateForm}
            onSaveDynamicResponses={saveFullCandidateFormResponses}
            onUploadDocument={uploadFullCandidateDocument}
            onDeleteDocument={deleteFullCandidateDocument}
          />
        </div>
      )}
      {tab === 'pending' && (
        <CandidatePendingItems
          pending={visiblePendingItems}
          documents={documents}
          candidate={candidate}
        />
      )}

      {tab === 'summary' && (
        <div className="space-y-5">
          <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-[14px] font-semibold">Company admin remark</h3>
                <p className="mt-1 text-[11px] text-[var(--muted)]">
                  Add a note about the candidate’s BGV cooperation. The client can see this remark.
                </p>
              </div>
              {canUpdateCandidate && (
                <button
                  type="button"
                  onClick={() => void saveCompanyRemark()}
                  disabled={savingCompanyRemark || companyRemarkDraft.length > 5000}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--primary)] px-3 py-2 text-xs font-semibold text-[var(--primary-foreground)] disabled:opacity-50"
                >
                  <Save size={14} />
                  {savingCompanyRemark ? 'Saving…' : 'Save remark'}
                </button>
              )}
            </div>
            {canUpdateCandidate ? (
              <textarea
                aria-label="Company admin remark visible to the client"
                maxLength={5000}
                rows={4}
                value={companyRemarkDraft}
                onChange={(event) => setCompanyRemarkDraft(event.target.value)}
                className="mt-4 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-sm"
                placeholder="Example: Candidate is not cooperating with the BGV process."
              />
            ) : (
              <p className="mt-4 whitespace-pre-wrap text-sm leading-6">
                {candidate.companyRemark?.trim() || 'No company admin remark has been added.'}
              </p>
            )}
          </section>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              ['Documents', documents.length, 'Files uploaded'],
              ['Verified', verifiedCount, 'Documents approved'],
              ['Needs review', reviewCount + rejectedCount, 'Pending or rejected'],
              ['Cases', candidate.bgvCaseCount || 0, 'Verification cases'],
            ].map(([label, value, hint]) => (
              <div
                key={String(label)}
                className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4"
              >
                <p className="text-xs font-medium text-[var(--muted)]">{label}</p>
                <p className="mt-1 text-3xl font-semibold">{value}</p>
                <p className="mt-0.5 text-xs text-[var(--muted)]">{hint}</p>
              </div>
            ))}
          </div>

          <Panel
            title="Background verification consent"
            description="Consent recorded by the candidate in the candidate portal."
          >
            {casesLoading ? (
              <p className="text-sm text-[var(--muted)]">Loading consent status…</p>
            ) : casesError ? (
              <p className="text-sm text-[var(--muted)]">
                Consent status is unavailable because candidate cases could not be loaded.
              </p>
            ) : latestConsent ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <Pill
                    className={
                      consentStatus === 'Yes'
                        ? 'bg-emerald-50 text-emerald-700 ring-emerald-200'
                        : consentStatus === 'Revoked'
                          ? 'bg-red-50 text-red-700 ring-red-200'
                          : 'bg-amber-50 text-amber-800 ring-amber-200'
                    }
                  >
                    Candidate consent: {consentStatus}
                  </Pill>
                  <p className="mt-2 text-xs text-[var(--muted)]">
                    {latestConsent.caseNumber
                      ? `Case ${latestConsent.caseNumber}`
                      : 'Recorded before case creation'}
                    {latestConsent.consentedAt
                      ? ` · ${consentStatus === 'Revoked' ? 'Originally given' : 'Given'} ${formatDateTime(latestConsent.consentedAt)}`
                      : ''}
                  </p>
                  {latestConsent.consentVersion && (
                    <p className="mt-1 text-xs text-[var(--muted)]">
                      Consent statement version {latestConsent.consentVersion}
                    </p>
                  )}
                </div>
                {consentStatus === 'Yes' && (
                  <CheckCircle2 size={20} className="text-emerald-600" aria-label="Consent given" />
                )}
                {consentStatus === 'Revoked' && (
                  <XCircle size={20} className="text-red-600" aria-label="Consent revoked" />
                )}
              </div>
            ) : (
              <p className="text-sm text-[var(--muted)]">
                No consent has been recorded for this candidate yet.
              </p>
            )}
          </Panel>

          <div className="grid gap-5 lg:grid-cols-5">
            <div className="lg:col-span-3">
              <Panel
                title="Profile completeness"
                description="How much the candidate has filled in, by section."
                action={<span className="text-2xl font-semibold">{overallPercent}%</span>}
              >
                <div className="space-y-4">
                  {completeness.map((section) => (
                    <div key={section.label}>
                      <div className="mb-1.5 flex items-center justify-between text-sm">
                        <span className="font-medium">{section.label}</span>
                        <span className="text-xs text-[var(--muted)]">
                          {section.filled} of {section.total} provided
                        </span>
                      </div>
                      <ProgressBar percent={section.percent} />
                    </div>
                  ))}
                </div>
              </Panel>
            </div>
            <div className="space-y-5 lg:col-span-2">
              <Panel title="Portal link" description="Candidate access to the submission portal.">
                <div className="flex items-center justify-between gap-3">
                  <Pill className={stateInfo.badge} icon={StateIcon}>
                    {stateInfo.label}
                  </Pill>
                  <button
                    type="button"
                    onClick={() => setTab('portal')}
                    className="text-sm font-semibold text-[var(--primary)] hover:underline"
                  >
                    Manage
                  </button>
                </div>
                <p className="mt-3 text-sm text-[var(--muted)]">
                  {state === 'none' && 'No link has been sent yet.'}
                  {(state === 'active' || state === 'expiring') &&
                    `Active until ${formatDateTime(expiresAt)} (${formatDuration(remainingMs)} remaining).`}
                  {state === 'expired' && `Expired ${formatDuration(remainingMs)} ago.`}
                  {state === 'locked' && 'Locked by an admin.'}
                </p>
              </Panel>
              <Panel title="Needs attention" description="Things to follow up on.">
                {attention.length === 0 ? (
                  <p className="flex items-center gap-2 text-sm text-emerald-700">
                    <CheckCircle2 size={16} aria-hidden="true" />
                    Nothing needs attention.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {attention.map((item) => (
                      <li key={item.text}>
                        <button
                          type="button"
                          onClick={() => setTab(item.tab)}
                          className={`flex w-full items-start gap-2 rounded-lg px-3 py-2.5 text-left text-sm ${item.tone === 'red' ? 'bg-red-50 text-red-800' : 'bg-amber-50 text-amber-900'}`}
                        >
                          <AlertTriangle size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
                          {item.text}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>
            </div>
          </div>
        </div>
      )}

      {tab === 'personal' && !selectedFormTab && (
        <Panel
          title="Personal information"
          description="Contact and identity details submitted by the candidate."
        >
          {candidate.employmentHistory?.some(
            (record) => record.isCurrent && record.isFresher,
          ) ? (
            <p className="text-sm text-[var(--muted)]">
              Employer details are hidden because the candidate marked themselves as a fresher.
            </p>
          ) : profileValues ? (
            <EditableFields
              rows={[
                ...(editingProfile
                  ? [{ key: 'fullName' as const, label: 'Full name' }]
                  : [
                      { key: 'fullName' as const, label: 'Full name' },
                      { key: 'firstName' as const, label: 'First name' },
                      { key: 'middleName' as const, label: 'Middle name' },
                      { key: 'lastName' as const, label: 'Last name' },
                    ]),
                { key: 'email', label: 'Email', type: 'email' },
                { key: 'phone', label: 'Phone' },
                { key: 'dateOfBirth', label: 'Date of birth', type: 'date' },
                { key: 'gender', label: 'Gender', type: 'gender' },
                {
                  key: 'candidateNotes',
                  label: 'Notes for the verification team',
                  type: 'textarea',
                },
              ]}
              editing={editingProfile}
              values={profileValues}
              onChange={(key, value) =>
                setProfileValues((current) => (current ? { ...current, [key]: value } : current))
              }
            />
          ) : null}
        </Panel>
      )}

      {tab === 'family' && !selectedFormTab && (
        <Panel title="Family details" description="Family information provided by the candidate.">
          {profileValues && (
            <EditableFields
              rows={[
                { key: 'fatherName', label: "Father's name" },
                { key: 'motherName', label: "Mother's name" },
                { key: 'maritalStatus', label: 'Marital status', type: 'maritalStatus' },
                { key: 'spouseName', label: 'Spouse name' },
                { key: 'childrenCount', label: 'Number of children', type: 'number' },
              ]}
              editing={editingProfile}
              values={profileValues}
              onChange={(key, value) =>
                setProfileValues((current) => (current ? { ...current, [key]: value } : current))
              }
            />
          )}
        </Panel>
      )}

      {tab === 'identity' && !selectedFormTab && (
        <div className="space-y-4">
          <p className="px-1 text-sm text-[var(--muted)]">
            Numbers are hidden by default. Show a number to compare it with the uploaded copy.
          </p>
          {IDENTITY_ITEMS.filter((item) => candidateFormConfig[item.fieldKey].enabled).map(
            (item) => (
              <IdentityCard
                key={item.docType}
                title={item.title}
                value={profileValues?.[item.fieldKey] ?? field(item.fieldKey)}
                documents={documents.filter((document) => document.documentType === item.docType)}
                origin={origin}
                candidate={candidate}
                editing={editingProfile}
                onChange={(value) =>
                  setProfileValues((current) =>
                    current ? { ...current, [item.fieldKey]: value } : current,
                  )
                }
              />
            ),
          )}
        </div>
      )}

      {tab === 'education' && !selectedFormTab && (
        <div className="space-y-5">
          <Panel
            title="Education information"
            description="Education details submitted for verification."
          >
            {profileValues && (
              <EditableFields
                rows={[
                  { key: 'highestQualification', label: 'Highest qualification' },
                  { key: 'courseName', label: 'Course or degree' },
                  { key: 'institutionName', label: 'College or school' },
                  { key: 'universityName', label: 'University or board' },
                  { key: 'yearOfPassing', label: 'Year of passing', type: 'number' },
                  { key: 'gradeOrPercentage', label: 'Percentage or CGPA' },
                ]}
                editing={editingProfile}
                values={profileValues}
                onChange={(key, value) =>
                  setProfileValues((current) => (current ? { ...current, [key]: value } : current))
                }
              />
            )}
          </Panel>
          {candidate.educationHistory?.length ? (
            <Panel
              title="Education history"
              description="All education records submitted by the candidate."
            >
              <div className="space-y-4">
                {candidate.educationHistory.map((record, index) => {
                  const rows: [string, unknown][] = educationDynamicSections.length
                    ? educationDynamicSections.flatMap((section) =>
                        section.fields
                          .filter(
                            (field) =>
                              field.enabled !== false &&
                              (!field.visibleWhen ||
                                record[field.visibleWhen.field] ===
                                  field.visibleWhen.equals),
                          )
                          .map((field) => {
                            const value = record[field.key];
                            const displayValue =
                              field.type === 'checkbox'
                                ? value === true
                                ? 'Yes'
                                : 'No'
                                : field.type === 'gps' &&
                                  value &&
                                  typeof value === 'object'
                                ? JSON.stringify(value)
                                : value;
                            return [field.label, displayValue] as [string, unknown];
                          }),
                      ).filter(([, value]) => isFilled(value))
                    : (
                        [
                          ['Qualification', record.qualification],
                          ['Course or degree', record.courseName],
                          ['Institution', record.institutionName],
                          ['University or board', record.universityName],
                          ['Year of passing', record.yearOfPassing],
                          ['Grade or percentage', record.gradeOrPercentage],
                        ] as [string, unknown][]
                      ).filter(([, value]) => isFilled(value));
                  return rows.length ? (
                    <div
                      key={record.id ?? `education-${index}`}
                      className="rounded-xl border border-[var(--border)] p-4"
                    >
                      <h3 className="mb-4 text-sm font-semibold">
                        {record.qualification ||
                          educationDynamicSections[0]?.label ||
                          `Education record ${index + 1}`}
                      </h3>
                      <InfoGrid rows={rows} />
                    </div>
                  ) : null;
                })}
              </div>
            </Panel>
          ) : null}
          <Panel
            title="Education documents"
            description="Certificates and marksheets uploaded by the candidate."
          >
            <DocumentList
              documents={[
                ...docsOf('education'),
                ...documents
                  .filter((document) =>
                    document.documentRequirementCode?.startsWith('CLIENT_EDUCATION:'),
                  )
                  .map((document) => ({
                    ...document,
                    displayName:
                      educationDocumentLabels[document.documentRequirementCode ?? ''] ||
                      humanize(document.documentRequirementCode?.split(':').pop() ?? 'Education'),
                  })),
              ]}
              origin={origin}
              candidate={candidate}
              emptyText="No education documents uploaded yet."
            />
          </Panel>
        </div>
      )}

      {tab === 'employment' && !selectedFormTab && (
        <div className="space-y-5">
          <Panel
            title="Employment information"
            description={
              candidate.employmentHistory?.some((record) => record.isCurrent && record.isFresher)
                ? 'Candidate marked as a fresher; past employment details and required employment documents are not requested.'
                : 'Employment details submitted for verification.'
            }
          >
            {profileValues && (
              <EditableFields
                rows={[
                  { key: 'currentEmployer', label: 'Current employer' },
                  { key: 'employeeId', label: 'Employee ID' },
                  { key: 'employeeDesignation', label: 'Designation' },
                  { key: 'employeeDepartment', label: 'Department' },
                  { key: 'employmentType', label: 'Employment type' },
                  { key: 'joiningDate', label: 'Joining date', type: 'date' },
                  { key: 'workLocation', label: 'Work location' },
                  { key: 'employerHrName', label: 'Employer HR contact name' },
                  { key: 'employerHrPhone', label: 'Employer HR contact number' },
                  { key: 'employerHrEmail', label: 'Employer HR email', type: 'email' },
                ]}
                editing={editingProfile}
                values={profileValues}
                onChange={(key, value) =>
                  setProfileValues((current) => (current ? { ...current, [key]: value } : current))
                }
              />
            )}
          </Panel>
          {candidate.employmentHistory?.length ? (
            <Panel
              title="Employment history"
              description="Employment records submitted by the candidate."
            >
              <div className="space-y-4">
                {candidate.employmentHistory
                  .filter(
                    () =>
                      !candidate.employmentHistory?.some(
                        (current) => current.isCurrent && current.isFresher,
                      ),
                  )
                  .map((record, index) => {
                    const rows: [string, unknown][] = (
                      [
                        ['Employer', record.employerName],
                        ['Employee ID', record.employeeId],
                        ['Designation', record.designation],
                        ['Department', record.department],
                        ['Employment type', record.employmentType],
                        ['Start date', record.startDate],
                        ['End date', record.endDate],
                        ['Work location', record.workLocation],
                        ['Employer HR contact name', record.employerHrName],
                        ['Employer HR contact number', record.employerHrPhone],
                        ['Employer HR email', record.employerHrEmail],
                      ] as [string, unknown][]
                    ).filter(([, value]) => isFilled(value));
                    return rows.length ? (
                      <div
                        key={`employment-${index}`}
                        className="rounded-xl border border-[var(--border)] p-4"
                      >
                        <h3 className="mb-4 text-sm font-semibold">
                          {record.isCurrent
                            ? 'Current employment'
                            : record.employerName || `Past employment ${index}`}
                        </h3>
                        <InfoGrid rows={rows} />
                      </div>
                    ) : null;
                  })}
              </div>
            </Panel>
          ) : null}
          <Panel
            title="Employment documents"
            description="Experience letters and salary slips uploaded by the candidate."
          >
            <DocumentList
              documents={docsOf('employment')}
              origin={origin}
              candidate={candidate}
              emptyText="No employment documents uploaded yet."
            />
          </Panel>
        </div>
      )}

      {tab === 'reference' && !selectedFormTab && (
        <Panel
          title="Professional references"
          description="Professional reference details submitted by the candidate."
        >
          <p className="mb-4 whitespace-pre-wrap rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] p-4 text-sm leading-6 text-[var(--muted)]">
            {candidate.subclient?.candidateFormConfig?.referenceDescription ??
              candidate.client?.candidateFormConfig?.referenceDescription ??
              DEFAULT_REFERENCE_DESCRIPTION}
          </p>
          {candidate.referenceChecks?.length ? (
            <div className="space-y-3">
              {candidate.referenceChecks.map((reference, index) => {
                const rows: [CandidateReferenceFieldKey, unknown][] = [
                  ['name', reference.name],
                  ['relationship', reference.relationship],
                  ['designation', reference.designation],
                  ['organization', reference.organization],
                  ['email', reference.email],
                  ['phone', reference.phone],
                  ['workingPeriodFrom', reference.workingPeriodFrom],
                  ['workingPeriodTo', reference.workingPeriodTo],
                  ['candidateDesignation', reference.candidateDesignation],
                  ['candidateDepartment', reference.candidateDepartment],
                  ['linkedInProfile', reference.linkedInProfile],
                ];
                return (
                  <section
                    key={reference.id}
                    className="rounded-xl border border-[var(--border)] p-4"
                  >
                    <h3 className="mb-4 text-sm font-semibold">
                      Reference {index + 1} – Professional Reference
                    </h3>
                    <InfoGrid
                      rows={rows
                        .filter(([key]) => candidateFormConfig.referenceFields[key].enabled)
                        .map(([key, value]): [string, unknown] => [
                          candidateFormConfig.referenceFields[key].label,
                          value,
                        ])}
                    />
                  </section>
                );
              })}
            </div>
          ) : (
            <p className="rounded-xl border border-dashed border-[var(--border)] px-4 py-8 text-center text-sm text-[var(--muted)]">
              The candidate has not submitted any professional references.
            </p>
          )}
        </Panel>
      )}

      {tab === 'addresses' && !selectedFormTab && (
        <div className="space-y-5">
          <Panel
            title="Address information"
            description="Addresses submitted by the candidate, kept separate for review."
          >
            <p className="mb-4 rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2.5 text-sm">
              <span className="font-semibold">Selected for address verification: </span>
              {candidate.addressVerificationLocations?.length
                ? candidate.addressVerificationLocations
                    .map((location) =>
                      location === 'current' ? 'Current address' : 'Permanent address',
                    )
                    .join(', ')
                : 'No address locations selected'}
            </p>
            <div className="grid gap-4 md:grid-cols-2">
              {(
                [
                  ['Current address', field('currentAddress')],
                  ['Permanent address', field('permanentAddress')],
                ] as [string, unknown][]).filter(([label]) =>
                  label === 'Current address'
                    ? candidateFormConfig.address.currentAddressEnabled
                    : candidateFormConfig.address.permanentAddressEnabled,
                ).map(([label, value]) => (
                <div
                  key={label}
                  className="min-h-32 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] p-4"
                >
                  <h3 className="text-sm font-semibold">{label}</h3>
                  {editingProfile && profileValues ? (
                    <textarea
                      rows={3}
                      aria-label={label}
                      value={
                        profileValues[
                          label.startsWith('Current') ? 'currentAddress' : 'permanentAddress'
                        ]
                      }
                      onChange={(event) =>
                        setProfileValues((current) =>
                          current
                            ? {
                                ...current,
                                [label.startsWith('Current')
                                  ? 'currentAddress'
                                  : 'permanentAddress']: event.target.value,
                              }
                            : current,
                        )
                      }
                      className="mt-2 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-sm"
                    />
                  ) : (
                    <p
                      className={`mt-2 whitespace-pre-wrap text-sm leading-6 ${isFilled(value) ? '' : 'text-[var(--muted)]'}`}
                    >
                      {valueOrDash(value)}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </Panel>
          <Panel
            title="Address proof"
            description="Documents that confirm the candidate's address."
          >
            <DocumentList
              documents={docsOf('address')}
              origin={origin}
              candidate={candidate}
              emptyText="No address proof uploaded yet."
            />
          </Panel>
        </div>
      )}
      {selectedFormTab && (
        <CandidatePortalPreview
          key={`${candidate.id}-${selectedFormTab}`}
          candidate={candidate}
          initialTab={selectedFormTab}
          hideNavigation
          compact
          canEdit={canEditFullCandidateForm}
          onSave={saveFullCandidateForm}
          onSaveDynamicResponses={saveFullCandidateFormResponses}
          onUploadDocument={uploadFullCandidateDocument}
          onDeleteDocument={deleteFullCandidateDocument}
        />
      )}

      {tab === 'documents' && (
        <Panel
          title="All documents"
          description="Every file the candidate has uploaded, with its verification status."
        >
          <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Filter documents">
            {(['all', 'identity', 'education', 'employment', 'address', 'other'] as const).map(
              (key) => {
                const count = key === 'all' ? documents.length : docsOf(key).length;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setDocFilter(key)}
                    aria-pressed={docFilter === key}
                    className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${docFilter === key ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--primary-foreground)]' : 'border-[var(--border)] text-[var(--muted)] hover:bg-[var(--surface-muted)]'}`}
                  >
                    {key === 'all' ? 'All' : CATEGORY_LABEL[key]} ({count})
                  </button>
                );
              },
            )}
          </div>
          <DocumentList
            documents={filteredDocuments}
            origin={origin}
            candidate={candidate}
            emptyText={
              documents.length ? 'No documents in this category.' : 'No documents uploaded yet.'
            }
            showCategory
          />
        </Panel>
      )}

      {tab === 'portal' && (
        <div className="space-y-5">
          <section className={`rounded-2xl border p-5 sm:p-6 ${stateInfo.panel}`}>
            <div className="flex items-start gap-4">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white/70">
                <StateIcon size={22} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-semibold">
                    Portal link is {stateInfo.label.toLowerCase()}
                  </h2>
                </div>
                <p className="mt-1 text-sm">
                  {state === 'none' &&
                    'The candidate has no portal link yet. Activate one so they can submit their details and documents.'}
                  {state === 'active' &&
                    `The candidate can open the portal. It expires on ${formatDateTime(expiresAt)} (${formatDuration(remainingMs)} remaining).`}
                  {state === 'expiring' &&
                    `The link is active and the candidate can still open it. It expires on ${formatDateTime(expiresAt)} (${formatDuration(remainingMs)} remaining). Extend it to give the candidate more time.`}
                  {state === 'expired' &&
                    `This link expired ${formatDuration(remainingMs)} ago, on ${formatDateTime(expiresAt)}. Extend it to reactivate the same link without sending an email, or resend the invitation to issue a new link.`}
                  {state === 'locked' &&
                    `An admin locked this link${portal?.revokedAt ? ` on ${formatDateTime(portal.revokedAt)}` : ''}. The candidate cannot open it.${expired ? ' It has also expired, so resend the invitation to replace it.' : ' Unlock it to restore access.'}`}
                </p>
              </div>
            </div>
          </section>

          <Panel title="Link details" description="Current status of the candidate's portal link.">
            <InfoGrid
              rows={[
                ['Status', stateInfo.label],
                ['Activated on', portal ? formatDateTime(portal.activatedAt) : null],
                [
                  'Last email sent',
                  portal
                    ? portal.lastSentAt
                      ? formatDateTime(portal.lastSentAt)
                      : 'Not recorded'
                    : null,
                ],
                [
                  expired ? 'Expired on' : 'Expires on',
                  portal ? formatDateTime(portal.expiresAt) : null,
                ],
                ['Time remaining', portal && !expired ? formatDuration(remainingMs) : null],
                ['Locked on', portal?.revokedAt ? formatDateTime(portal.revokedAt) : null],
                ['Reminders sent', portal ? portal.reminderCount || 0 : null],
                [
                  'Last reminder',
                  portal
                    ? portal.lastRemindedAt
                      ? formatDateTime(portal.lastRemindedAt)
                      : 'No reminders sent'
                    : null,
                ],
              ]}
            />
            {portal && (
              <div className="mt-5 rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] p-4">
                <p className="text-xs font-medium text-[var(--muted)]">
                  Most recently issued portal URL
                </p>
                {portal?.url ? (
                  <>
                    {state === 'active' || state === 'expiring' ? (
                      <a
                        href={portal.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-1 block break-all text-sm font-medium text-[var(--primary)] underline-offset-2 hover:underline"
                      >
                        {portal.url}
                      </a>
                    ) : (
                      <p className="mt-1 break-all text-sm text-[var(--muted)]">{portal.url}</p>
                    )}
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => void copyActivePortalLink()}
                        className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm font-semibold hover:bg-[var(--surface-muted)]"
                        aria-live="polite"
                      >
                        {portalLinkCopied ? (
                          <CheckCircle2 size={14} aria-hidden="true" />
                        ) : (
                          <Copy size={14} aria-hidden="true" />
                        )}
                        {portalLinkCopied ? 'Copied!' : 'Copy link'}
                      </button>
                      {(state === 'active' || state === 'expiring') && whatsappNumber && (
                        <button
                          type="button"
                          onClick={sharePortalViaWhatsApp}
                          className="inline-flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-800 hover:bg-emerald-100"
                          title="Open WhatsApp with the candidate name, portal link, and expiry prefilled"
                        >
                          <MessageCircle size={14} aria-hidden="true" />
                          Share via WhatsApp
                        </button>
                      )}
                      {(state === 'active' || state === 'expiring') && (
                        <button
                          type="button"
                          onClick={() => void copyPortalWhatsAppMessage()}
                          className="inline-flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm font-semibold hover:bg-[var(--surface-muted)]"
                          aria-live="polite"
                        >
                          {whatsappMessageCopied ? (
                            <CheckCircle2 size={14} aria-hidden="true" />
                          ) : (
                            <Copy size={14} aria-hidden="true" />
                          )}
                          {whatsappMessageCopied ? 'Message copied!' : 'Copy WhatsApp message'}
                        </button>
                      )}
                      {(state === 'active' || state === 'expiring') && (
                        <a
                          href={portal.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm font-semibold"
                        >
                          <ExternalLink size={14} aria-hidden="true" />
                          Open portal
                        </a>
                      )}
                    </div>
                  </>
                ) : (
                  <p className="mt-1 text-sm text-[var(--muted)]">
                    The URL is not available for this existing link. Extend or resend it to generate
                    a shareable URL.
                  </p>
                )}
              </div>
            )}
          </Panel>

          <Panel
            title="Candidate form submission"
            description="Submission state and reference for the dynamic form attached to the candidate’s case."
          >
            {portal?.formSubmission ? (
              <div className="space-y-4">
                <InfoGrid
                  rows={[
                    [
                      'Status',
                      portal.formSubmission.status === 'SUBMITTED'
                        ? 'Submitted'
                        : portal.formSubmission.status === 'NEEDS_CORRECTION'
                          ? 'Needs correction'
                          : 'Draft in progress',
                    ],
                    ['Case', portal.formSubmission.caseNumber],
                    ['Submission reference', portal.formSubmission.referenceNumber],
                    [
                      'Submitted on',
                      portal.formSubmission.submittedAt
                        ? formatDateTime(new Date(portal.formSubmission.submittedAt))
                        : null,
                    ],
                  ]}
                />
                {portal.formSubmission.documents.length > 0 && (
                  <div className="divide-y divide-[var(--border)] rounded-lg border border-[var(--border)]">
                    {portal.formSubmission.documents.map((document) => (
                      <div key={document.code} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
                        <div>
                          <p className="text-xs font-medium">{document.label}</p>
                          <p className="mt-0.5 text-[10px] text-[var(--muted)]">{document.checkType}</p>
                        </div>
                        <span className={`rounded-full px-2 py-1 text-[10px] font-semibold ${document.uploaded ? 'bg-emerald-50 text-emerald-700' : document.required ? 'bg-rose-50 text-rose-700' : 'bg-slate-100 text-slate-600'}`}>
                          {document.uploaded ? 'Uploaded' : document.required ? 'Missing' : 'Optional'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <p className="text-sm text-[var(--muted)]">
                The candidate has not submitted a dynamic form for a BGV case.
              </p>
            )}
          </Panel>

          <Panel
            title="Manage access"
            description="Company admins can manage this link or unlock a candidate to correct submitted information."
          >
            <div className="space-y-5">
              {(state !== 'locked' || needsResend || correctionUnlockAvailable) && (
                <div className="space-y-4">
                  <DurationPicker value={daysInput} onChange={setDaysInput} valid={daysValid} />
                  {newExpiry && (
                    <p className="text-sm text-[var(--muted)]">
                      {needsResend || correctionUnlockAvailable
                        ? 'The link will be active'
                        : 'The link will stay active'}{' '}
                      until{' '}
                      <span className="font-medium text-[var(--foreground)]">
                        {formatDateTime(newExpiry)}
                      </span>
                      .
                    </p>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3">
                {state === 'none' && (
                  <button
                    type="button"
                    onClick={() => issueLink('activate')}
                    disabled={busy || !daysValid}
                    className="inline-flex items-center gap-2 rounded-lg bg-[var(--primary)] px-4 py-2.5 text-sm font-semibold text-[var(--primary-foreground)] disabled:opacity-50"
                  >
                    {busy ? (
                      <Loader2 size={15} className="animate-spin" aria-hidden="true" />
                    ) : (
                      <Link2 size={15} aria-hidden="true" />
                    )}
                    Activate link
                  </button>
                )}
                {needsResend && (
                  <button
                    type="button"
                    onClick={() => issueLink('resend')}
                    disabled={busy || !daysValid}
                    className="inline-flex items-center gap-2 rounded-lg bg-[var(--primary)] px-4 py-2.5 text-sm font-semibold text-[var(--primary-foreground)] disabled:opacity-50"
                  >
                    {busy ? (
                      <Loader2 size={15} className="animate-spin" aria-hidden="true" />
                    ) : (
                      <Send size={15} aria-hidden="true" />
                    )}
                    Resend invitation
                  </button>
                )}
                {(state === 'active' || state === 'expiring' || state === 'expired') && (
                  <>
                    <button
                      type="button"
                      onClick={() => issueLink('extend')}
                      disabled={busy || !daysValid}
                      className="inline-flex items-center gap-2 rounded-lg bg-[var(--primary)] px-4 py-2.5 text-sm font-semibold text-[var(--primary-foreground)] disabled:opacity-50"
                    >
                      {busy ? (
                        <Loader2 size={15} className="animate-spin" aria-hidden="true" />
                      ) : (
                        <Clock size={15} aria-hidden="true" />
                      )}
                      {state === 'expired'
                        ? 'Extend same link (no email)'
                        : 'Extend link (no email)'}
                    </button>
                    <button
                      type="button"
                      onClick={() => issueLink('extend-email')}
                      disabled={busy || !daysValid}
                      className="inline-flex items-center gap-2 rounded-lg border border-[var(--border)] px-4 py-2.5 text-sm font-semibold hover:bg-[var(--surface-muted)] disabled:opacity-50"
                    >
                      {busy ? (
                        <Loader2 size={15} className="animate-spin" aria-hidden="true" />
                      ) : (
                        <Mail size={15} aria-hidden="true" />
                      )}
                      {state === 'expired' ? 'Extend same link and email' : 'Extend link and email'}
                    </button>
                  </>
                )}
                {(state === 'active' || state === 'expiring') && (
                  <button
                    type="button"
                    onClick={sendPortalReminder}
                    disabled={busy}
                    className="inline-flex items-center gap-2 rounded-lg border border-[var(--border)] px-4 py-2.5 text-sm font-semibold hover:bg-[var(--surface-muted)] disabled:opacity-50"
                  >
                    {busy ? (
                      <Loader2 size={15} className="animate-spin" aria-hidden="true" />
                    ) : (
                      <Mail size={15} aria-hidden="true" />
                    )}
                    Send reminder email
                  </button>
                )}
                {(state === 'active' || state === 'expiring' || (state === 'locked' && !expired)) &&
                  !confirmReplace && (
                    <button
                      type="button"
                      onClick={() => setConfirmReplace(true)}
                      disabled={busy || !daysValid}
                      className="inline-flex items-center gap-2 rounded-lg border border-amber-300 px-4 py-2.5 text-sm font-semibold text-amber-800 hover:bg-amber-50 disabled:opacity-50"
                    >
                      <Send size={15} aria-hidden="true" />
                      Replace link
                    </button>
                  )}
                {state === 'locked' && !expired && (
                  <button
                    type="button"
                    onClick={() => setLocked(false)}
                    disabled={busy}
                    className="inline-flex items-center gap-2 rounded-lg bg-[var(--primary)] px-4 py-2.5 text-sm font-semibold text-[var(--primary-foreground)] disabled:opacity-50"
                  >
                    {busy ? (
                      <Loader2 size={15} className="animate-spin" aria-hidden="true" />
                    ) : (
                      <Unlock size={15} aria-hidden="true" />
                    )}
                    Unlock link
                  </button>
                )}
                {correctionUnlockAvailable && !confirmCorrectionsUnlock && (
                  <button
                    type="button"
                    onClick={() => setConfirmCorrectionsUnlock(true)}
                    disabled={busy || !daysValid}
                    className="inline-flex items-center gap-2 rounded-lg border border-amber-300 px-4 py-2.5 text-sm font-semibold text-amber-800 hover:bg-amber-50 disabled:opacity-50"
                  >
                    <Unlock size={15} aria-hidden="true" />
                    Unlock for corrections
                  </button>
                )}
                {(state === 'active' || state === 'expiring') && !confirmLock && (
                  <button
                    type="button"
                    onClick={() => setConfirmLock(true)}
                    disabled={busy}
                    className="inline-flex items-center gap-2 rounded-lg border border-[var(--border)] px-4 py-2.5 text-sm font-semibold hover:bg-[var(--surface-muted)] disabled:opacity-50"
                  >
                    <Lock size={15} aria-hidden="true" />
                    Lock link
                  </button>
                )}
              </div>

              {confirmLock && (
                <div
                  role="alertdialog"
                  aria-label="Confirm lock"
                  className="flex flex-col gap-3 rounded-xl border border-red-200 bg-red-50 p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <p className="text-sm text-red-800">
                    Lock this link? The candidate will not be able to open the portal until you
                    unlock it.
                  </p>
                  <div className="flex shrink-0 gap-2">
                    <button
                      type="button"
                      onClick={() => setLocked(true)}
                      disabled={busy}
                      className="rounded-lg bg-red-600 px-3.5 py-2 text-sm font-semibold text-white disabled:opacity-50"
                    >
                      Lock link
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmLock(false)}
                      className="rounded-lg border border-red-200 bg-white px-3.5 py-2 text-sm font-semibold text-red-800"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              {confirmCorrectionsUnlock && (
                <div
                  role="alertdialog"
                  aria-label="Confirm unlock for corrections"
                  className="flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <p className="text-sm text-amber-900">
                    Unlock this portal for corrections? The current consent will be revoked, the old
                    link will stop working, and a new link will be emailed. The candidate must
                    review the changes and submit consent again. Completed or cancelled cases cannot
                    be reopened.
                  </p>
                  <div className="flex shrink-0 gap-2">
                    <button
                      type="button"
                      onClick={unlockPortalForCorrections}
                      disabled={busy || !daysValid}
                      className="rounded-lg bg-amber-700 px-3.5 py-2 text-sm font-semibold text-white disabled:opacity-50"
                    >
                      Revoke consent and unlock
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmCorrectionsUnlock(false)}
                      disabled={busy}
                      className="rounded-lg border border-amber-200 bg-white px-3.5 py-2 text-sm font-semibold text-amber-900 disabled:opacity-50"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              {confirmReplace && (
                <div
                  role="alertdialog"
                  aria-label="Confirm portal link replacement"
                  className="flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <p className="text-sm text-amber-900">
                    Replace the current link? The old URL will stop working immediately, and a new
                    link will be emailed to the candidate.
                  </p>
                  <div className="flex shrink-0 gap-2">
                    <button
                      type="button"
                      onClick={replacePortalLink}
                      disabled={busy || !daysValid}
                      className="rounded-lg bg-amber-700 px-3.5 py-2 text-sm font-semibold text-white disabled:opacity-50"
                    >
                      Replace and email new link
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmReplace(false)}
                      disabled={busy}
                      className="rounded-lg border border-amber-200 bg-white px-3.5 py-2 text-sm font-semibold text-amber-900 disabled:opacity-50"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>
          </Panel>
        </div>
      )}
    </div>
  );
}
