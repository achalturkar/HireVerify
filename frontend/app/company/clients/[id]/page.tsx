'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Image from 'next/image';
import {
  Activity,
  ArrowLeft,
  BarChart3,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Download,
  Eye,
  FileCheck2,
  FileText,
  FileSpreadsheet,
  Globe,
  Layers3,
  Mail,
  Pencil,
  Phone,
  Receipt,
  Send,
  Users,
  MapPin,
  Power,
  PowerOff,
  ShieldCheck,
  UserPlus,
  Trash2,
  Building2,
  SlidersHorizontal,
  Plus,
  Check,
  X,
  Search,
} from 'lucide-react';
import { useAuth } from '@/src/auth/AuthProvider';
import { getReportVerificationStatus, getVerificationStatus } from '@/src/lib/verification-status';
import { formatCandidateName } from '@/src/lib/candidate-name';
import { candidateStatusLabel, candidateStatusOptions } from '@/src/lib/candidate-status';
import {
  getClient,
  updateClient,
  listRetentionReview,
  setCandidateLegalHold,
  anonymizeRetentionCandidate,
  uploadCandidateFormTemplate,
  updateCandidateFormTemplate,
  removeCandidateFormTemplate,
  downloadCandidateFormTemplate,
  activateClient,
  inactivateClient,
  listClientPortalUsers,
  listClientPortalRoles,
  saveClientPortalRole,
  deleteClientPortalRole,
  inviteClientPortalUser,
  updateClientPortalUser,
  revokeClientPortalUser,
  listSubclients,
  createSubclient,
  updateSubclient,
  deleteSubclient,
  ApiError as ClientApiError,
} from '@/src/lib/api/clients';
import {
  listCandidates,
  exportCandidates,
  createCandidate,
  sendCandidatePortalLink,
  ApiError as CandidateApiError,
} from '@/src/lib/api/candidates';
import {
  ApiError as BGVApiError,
  createBGVCase,
  downloadBGVReport,
  listBGVCases,
  listVerificationCheckTypes,
} from '@/src/lib/api/bgv';
import type {
  BGVCase,
  BGVCaseStatus,
  CreateBGVCasePayload,
  VerificationCheckType,
  VerificationType,
} from '@/src/types/bgv';
import BGVCaseWizardModal from '@/src/components/layout/company/bgv/BGVCaseWizardModal';
import VerificationCheckIcons from '@/src/components/bgv/VerificationCheckIcons';
import { downloadInvoicePdf, InvoiceApiError, listInvoices } from '@/src/lib/api/invoices';
import type { Invoice } from '@/src/lib/api/invoices';
import ClientFormModal from '@/src/components/layout/company/client/ClientFormModal';
import ClientConfirmDialog from '@/src/components/layout/company/client/ClientConfirmDialog';
import ClientAnalyticsPanel from '@/src/components/layout/company/client/ClientAnalyticsPanel';
import CandidateFormModal from '@/src/components/layout/company/candidate/CandidateFormModal';
import {
  CANDIDATE_ADDRESS_DOCUMENT_TYPES,
  CANDIDATE_EDUCATION_DOCUMENT_TYPES,
  CANDIDATE_EMPLOYMENT_DOCUMENT_TYPES,
  CANDIDATE_FORM_REQUIRED_FIELD_GROUPS,
  CANDIDATE_FORM_SECTION_OPTIONS,
  CANDIDATE_IDENTITY_FIELDS,
  CANDIDATE_REFERENCE_FIELDS,
  DEFAULT_CANDIDATE_FORM_CONFIG,
} from '@/src/types/client';
import DynamicClientFormConfig from '@/src/components/DynamicClientFormConfig';
import { setClientPortalScope } from '@/src/lib/api/client-portal';
import { getVerificationCheckLabel } from '@/src/lib/verification-check-catalog';
import type {
  CandidateCustomForm,
  CandidateCustomFormCategory,
  CandidateEducationFieldKey,
  CandidateEmploymentFieldKey,
  CandidateFormConfig,
  CandidateFormRequiredFieldKey,
  CandidateIdentityFieldKey,
  CandidateReferenceFieldKey,
  Client,
  ClientFormValues,
  ClientPortalAccountMethod,
  ClientPortalPermission,
  ClientPortalUser,
  ClientPortalRolePreset,
} from '@/src/types/client';
import type { RetentionReview } from '@/src/lib/api/clients';
import type {
  Candidate,
  CandidateFormValues,
  CandidateStatus,
  PaginationMeta,
} from '@/src/types/candidate';

const PAGE_SIZE = 10;
const CANDIDATE_STATUSES: CandidateStatus[] = candidateStatusOptions;
const DEFAULT_CLIENT_CHECK_TYPES = ['PAN', 'UAN', 'COURT'];
const syncEducationFieldOptionsFromDynamic = (
  config: CandidateFormConfig,
): CandidateFormConfig => {
  const fields =
    config.dynamicForms.EDUCATION?.definition?.sections.flatMap((section) => section.fields) ?? [];
  const qualification = fields.find(
    (field) =>
      ['qualification', 'education_level', 'qualification_level'].includes(field.key) &&
      field.type === 'select' &&
      field.options?.length,
  );
  const courseName = fields.find(
    (field) =>
      ['courseName', 'course_name', 'degree_name'].includes(field.key) &&
      field.type === 'select' &&
      field.options?.length,
  );
  return {
    ...config,
    educationFields: {
      ...config.educationFields,
      ...(qualification
        ? {
            qualification: {
              ...config.educationFields.qualification,
              options: [...(qualification.options ?? [])],
            },
          }
        : {}),
      ...(courseName
        ? {
            courseName: {
              ...config.educationFields.courseName,
              options: [...(courseName.options ?? [])],
            },
          }
        : {}),
    },
  };
};
const CLIENT_CHECK_CATEGORIES = [
  {
    label: 'Identity & KYC',
    types: ['IDENTITY', 'PAN', 'AADHAAR', 'PASSPORT', 'DRIVING_LICENSE'],
  },
  {
    label: 'Employment, Education & References',
    types: [
      'EMPLOYMENT',
      'UAN',
      'EMPLOYMENT_EXIT',
      'EDUCATION',
      'REFERENCE',
      'DOCUMENT',
      'INTERNATIONAL',
      'CV',
      'GAP',
      'DOCUMENT_FORGERY',
    ],
  },
  {
    label: 'Criminal & Legal',
    types: ['CRIMINAL_RECORD', 'COURT', 'POLICE', 'POLICE_RECORD'],
  },
  {
    label: 'Address & Field',
    types: ['ADDRESS', 'ADDRESS_PHYSICAL', 'ADDRESS_DIGITAL', 'TENANT'],
  },
  {
    label: 'Financial & Risk',
    types: [
      'CIBIL',
      'GLOBAL_DATABASE',
      'DATABASE_VERIFICATION',
      'SOCIAL_MEDIA',
      'DRUG_TEST',
      'TWENTY_SIX_AS',
    ],
  },
  {
    label: 'Workforce & Business',
    types: [
      'GIG_WORKER',
      'VENDOR',
      'DIRECTOR_DUE_DILIGENCE',
      'KYB',
      'VENDOR_DUE_DILIGENCE_360',
    ],
  },
];
function getClientCheckGroups(
  checkTypes: VerificationCheckType[],
  selectedTypes: string[],
): { label: string; checks: VerificationCheckType[] }[] {
  const visibleChecks = checkTypes.filter(
    (option) => option.isActive || selectedTypes.includes(option.type),
  );
  const categorizedTypes = new Set(CLIENT_CHECK_CATEGORIES.flatMap((category) => category.types));
  const groups = CLIENT_CHECK_CATEGORIES.map((category) => ({
    label: category.label,
    checks: category.types.flatMap((type) => {
      const option = visibleChecks.find((check) => check.type === type);
      return option ? [option] : [];
    }),
  })).filter((group) => group.checks.length > 0);
  const otherChecks = visibleChecks
    .filter((option) => !categorizedTypes.has(option.type))
    .sort((left, right) => left.label.localeCompare(right.label));

  if (otherChecks.length) groups.push({ label: 'Other checks', checks: otherChecks });
  return groups;
}

const CLIENT_CANDIDATE_SUMMARY_CARDS = [
  { label: 'All candidates', status: '' as const, accent: 'var(--primary)', icon: Users },
  { label: 'Pending', status: 'PENDING' as const, accent: '#D97706', icon: Clock3 },
  { label: 'Mail sent', status: 'INVITED' as const, accent: '#2563EB', icon: Mail },
  { label: 'In progress', status: 'IN_PROGRESS' as const, accent: '#0284C7', icon: Activity },
  {
    label: 'Details submitted',
    status: 'DETAILS_SUBMITTED' as const,
    accent: '#4F46E5',
    icon: CheckCircle2,
  },
  {
    label: 'Verification in progress',
    status: 'VERIFICATION_IN_PROGRESS' as const,
    accent: '#7C3AED',
    icon: FileCheck2,
  },
  { label: 'Completed', status: 'COMPLETED' as const, accent: '#059669', icon: CheckCircle2 },
];
const CLIENT_CASE_STATUSES: BGVCaseStatus[] = [
  'DRAFT',
  'INITIATED',
  'CONSENT_PENDING',
  'IN_PROGRESS',
  'UNDER_REVIEW',
  'COMPLETED',
  'ON_HOLD',
  'CANCELLED',
];
const CLIENT_CASE_SUMMARY_CARDS = [
  { label: 'All cases', status: '' as const, accent: 'var(--primary)', icon: Layers3 },
  { label: 'Initiated', status: 'INITIATED' as const, accent: '#5EA8D9', icon: Send },
  { label: 'In progress', status: 'IN_PROGRESS' as const, accent: '#F2AE55', icon: Activity },
  { label: 'Completed', status: 'COMPLETED' as const, accent: '#269A78', icon: CheckCircle2 },
];

function ClientSummaryCards<T extends string>({
  ariaLabel,
  cards,
  selectedStatus,
  counts,
  loading,
  onSelect,
}: {
  ariaLabel: string;
  cards: { label: string; status: T; accent: string; icon: typeof Users }[];
  selectedStatus: T;
  counts: Record<string, number | null>;
  loading: boolean;
  onSelect: (status: T) => void;
}) {
  return (
    <section aria-label={ariaLabel} className="space-y-2">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {cards.map((card) => {
          const selected = selectedStatus === card.status;
          const Icon = card.icon;
          return (
            <button
              key={card.label}
              type="button"
              onClick={() => onSelect(card.status)}
              aria-pressed={selected}
              className={`group relative isolate overflow-hidden rounded-xl border bg-[var(--surface)] p-3 text-left shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md ${
                selected
                  ? 'ring-2 ring-[var(--primary)]/40 ring-offset-1'
                  : 'hover:border-[var(--primary)]/40'
              }`}
              style={{
                borderColor: selected ? card.accent : undefined,
                boxShadow: selected ? `0 4px 14px ${card.accent}20` : undefined,
              }}
            >
              <span
                className="absolute inset-x-0 top-0 h-0.5"
                style={{ background: card.accent }}
              />
              <span className="flex items-center gap-2">
                <span
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
                  style={{ background: `${card.accent}18`, color: card.accent }}
                >
                  <Icon size={16} />
                </span>
                <span className="truncate text-[11px] font-semibold text-[var(--muted)]">
                  {card.label}
                </span>
              </span>
              <span className="mt-2 block text-[24px] font-bold leading-none tabular-nums text-[var(--foreground)]">
                {loading ? (
                  <span className="inline-block h-6 w-10 animate-pulse rounded-md bg-[var(--surface-muted)] align-middle" />
                ) : (
                  (counts[card.status] ?? '—')
                )}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

const candidateRequiredFieldsFor = (
  key: (typeof CANDIDATE_FORM_REQUIRED_FIELD_GROUPS)[number]['key'],
) => CANDIDATE_FORM_REQUIRED_FIELD_GROUPS.find((group) => group.key === key)?.fields ?? [];
type TabKey =
  | 'overview'
  | 'analytics'
  | 'billing'
  | 'subclients'
  | 'candidates'
  | 'cases'
  | 'default-checks'
  | 'reports'
  | 'invoices'
  | 'report-branding'
  | 'daily-updates'
  | 'candidate-form'
  | 'legacy-candidate-form'
  | 'portal-access'
  | 'governance'
  | 'client-portal';
const TABS: { key: TabKey; label: string; icon: typeof Users }[] = [
  { key: 'overview', label: 'Overview', icon: Users },
  { key: 'analytics', label: 'Analytics', icon: BarChart3 },
  { key: 'billing', label: 'Billing details', icon: Receipt },
  { key: 'subclients', label: 'Subclients', icon: Building2 },
  { key: 'candidates', label: 'Candidates', icon: Users },
  { key: 'cases', label: 'BGV cases', icon: FileCheck2 },
  { key: 'default-checks', label: 'Default checks', icon: SlidersHorizontal },
  { key: 'reports', label: 'Reports', icon: FileText },
  { key: 'invoices', label: 'Invoices', icon: Receipt },
  { key: 'report-branding', label: 'Report branding', icon: Building2 },
  { key: 'daily-updates', label: 'Daily email updates', icon: Mail },
  { key: 'candidate-form', label: 'Candidate form', icon: SlidersHorizontal },
  { key: 'portal-access', label: 'Portal access', icon: ShieldCheck },
  { key: 'governance', label: 'Retention & SLA', icon: Clock3 },
  { key: 'client-portal', label: 'Client portal', icon: Building2 },
];
type SubclientCheckDraft = { checkType: VerificationType };
type SubclientDraft = {
  name: string;
  clientCode: string;
  industry: string;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  supportEmail: string;
  supportPhone: string;
  gstNumber: string;
  panNumber: string;
  addressLine1: string;
  addressLine2: string;
  city: string;
  state: string;
  country: string;
  postalCode: string;
  status: 'ACTIVE' | 'INACTIVE';
  serviceRates: SubclientCheckDraft[];
  packageRate: string;
};
const emptySubclientDraft = (): SubclientDraft => ({
  name: '',
  clientCode: '',
  industry: '',
  contactName: '',
  contactEmail: '',
  contactPhone: '',
  supportEmail: '',
  supportPhone: '',
  gstNumber: '',
  panNumber: '',
  addressLine1: '',
  addressLine2: '',
  city: '',
  state: '',
  country: '',
  postalCode: '',
  status: 'ACTIVE',
  serviceRates: [],
  packageRate: '',
});

function CandidateFormPreviewFields({ title, fields }: { title: string; fields: string[] }) {
  return (
    <div>
      <p className="mb-2 text-xs font-semibold">{title}</p>
      {fields.length ? (
        <div className="grid gap-2 sm:grid-cols-2">
          {fields.map((field) => {
            const required = field.endsWith(' *') || field.endsWith(' · required');
            const label = required ? field.replace(/(?: \*| · required)$/, '') : field;
            return (
              <div
                key={field}
                className="rounded-md border border-[var(--border)] bg-white px-3 py-2 text-[10px] text-[var(--muted)]"
              >
                {label}
                {required && (
                  <>
                    <span className="ml-1 font-bold text-red-600">*</span>
                    <span className="sr-only"> required</span>
                  </>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <p className="rounded-lg border border-dashed border-[var(--border)] bg-white p-3 text-xs text-[var(--muted)]">
          No fields or forms are enabled in this section.
        </p>
      )}
    </div>
  );
}

const PORTAL_PERMISSION_OPTIONS: {
  key: ClientPortalPermission;
  label: string;
  description: string;
}[] = [
  {
    key: 'clientportal.candidates.view',
    label: 'View candidates',
    description: 'View candidate names, references and contact details.',
  },
  {
    key: 'clientportal.candidates.pdf.download',
    label: 'Download candidate PDFs',
    description:
      'Download candidate profiles and their uploaded document register. Also enables candidate viewing.',
  },
  {
    key: 'clientportal.candidates.create',
    label: 'Create candidates',
    description: 'Add candidate records. Also enables candidate viewing.',
  },
  {
    key: 'clientportal.candidates.update',
    label: 'Update candidates',
    description: 'Edit candidate contact details. Also enables candidate viewing.',
  },
  {
    key: 'clientportal.candidates.invite',
    label: 'Invite candidates',
    description:
      'Send candidates a secure link to complete their profile. Also enables candidate viewing.',
  },
  {
    key: 'clientportal.candidates.portal.manage',
    label: 'Manage candidate portal access',
    description: 'Lock and unlock candidate portal links. Also enables candidate viewing.',
  },
  {
    key: 'clientportal.subclients.view',
    label: 'View subclients',
    description: 'View the client’s subclients, configured package checks, and package rates.',
  },
  {
    key: 'clientportal.subclients.manage',
    label: 'Manage subclients',
    description:
      'Add subclients and configure their package checks and rates. Also enables subclient viewing.',
  },
  {
    key: 'clientportal.users.manage',
    label: 'Manage portal users',
    description: 'Invite client portal users using permissions configured in their assigned role.',
  },
  {
    key: 'clientportal.cases.view',
    label: 'View case progress',
    description: 'View BGV case numbers, statuses and outcomes.',
  },
  {
    key: 'clientportal.invoices.view',
    label: 'View invoices',
    description: 'View issued invoices, payment status, amounts, and download invoice PDFs.',
  },
  {
    key: 'clientportal.reports.view',
    label: 'View completed reports',
    description: 'View completed report listings.',
  },
  {
    key: 'clientportal.reports.download',
    label: 'Download reports',
    description: 'Download completed PDFs. Also enables report listing.',
  },
];

function togglePermissionSelection(
  current: ClientPortalPermission[],
  permission: ClientPortalPermission,
) {
  if (current.includes(permission)) {
    const removed = new Set([permission]);
    if (permission === 'clientportal.candidates.view') {
      removed.add('clientportal.candidates.create');
      removed.add('clientportal.candidates.update');
      removed.add('clientportal.candidates.invite');
      removed.add('clientportal.candidates.portal.manage');
      removed.add('clientportal.candidates.pdf.download');
    }
    if (permission === 'clientportal.reports.view') removed.add('clientportal.reports.download');
    if (permission === 'clientportal.subclients.view')
      removed.add('clientportal.subclients.manage');
    return current.filter((item) => !removed.has(item));
  }
  const next = [...current, permission];
  if (
    permission === 'clientportal.candidates.create' ||
    permission === 'clientportal.candidates.update' ||
    permission === 'clientportal.candidates.invite' ||
    permission === 'clientportal.candidates.portal.manage' ||
    permission === 'clientportal.candidates.pdf.download'
  ) {
    next.push('clientportal.candidates.view');
  }
  if (permission === 'clientportal.reports.download') next.push('clientportal.reports.view');
  if (permission === 'clientportal.subclients.manage') next.push('clientportal.subclients.view');
  return [...new Set(next)];
}
const RECORD_PAGE_SIZE = 10;
const currencyLabel = (value: number | string, currency: string) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency, maximumFractionDigits: 2 }).format(
    Number(value || 0),
  );
const dateLabel = (value?: string | null) =>
  value
    ? new Date(value).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })
    : '—';
const invoiceDateLabel = (value: string) => {
  const dateOnly = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (dateOnly) return `${dateOnly[3]}/${dateOnly[2]}/${dateOnly[1]}`;
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? '—'
    : new Intl.DateTimeFormat('en-GB', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      }).format(date);
};

function initials(name: string) {
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();
}

export default function ClientDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { accessToken, permissions, user } = useAuth();
  const canManageAccess = permissions.includes('client.update') || user?.role.isSuperAdmin === true;
  const canReviewRetention =
    permissions.includes('retention.review') || user?.role.isSuperAdmin === true;
  const canApproveRetention =
    permissions.includes('retention.approve') || user?.role.isSuperAdmin === true;

  const [client, setClient] = useState<Client | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<TabKey>('overview');
  const tabScrollerRef = useRef<HTMLDivElement>(null);
  const [canScrollTabsLeft, setCanScrollTabsLeft] = useState(false);
  const [canScrollTabsRight, setCanScrollTabsRight] = useState(false);

  const updateTabScrollControls = useCallback(() => {
    const element = tabScrollerRef.current;
    if (!element) return;
    setCanScrollTabsLeft(element.scrollLeft > 0);
    setCanScrollTabsRight(element.scrollLeft + element.clientWidth < element.scrollWidth - 1);
  }, []);

  const [editOpen, setEditOpen] = useState(false);
  const [editSubmitting, setEditSubmitting] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [statusTarget, setStatusTarget] = useState<'ACTIVE' | 'INACTIVE' | null>(null);
  const [togglingStatus, setTogglingStatus] = useState(false);

  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [candidatesMeta, setCandidatesMeta] = useState<PaginationMeta>({
    page: 1,
    limit: PAGE_SIZE,
    total: 0,
    totalPages: 1,
  });
  const [candidatesPage, setCandidatesPage] = useState(1);
  const [candidatesLoading, setCandidatesLoading] = useState(false);
  const [candidatesError, setCandidatesError] = useState<string | null>(null);
  const [candidateSearch, setCandidateSearch] = useState('');
  const [candidateStatusFilter, setCandidateStatusFilter] = useState<CandidateStatus | ''>('');
  const [candidateSortOrder, setCandidateSortOrder] = useState<'asc' | 'desc'>('desc');
  const [candidateDateFrom, setCandidateDateFrom] = useState('');
  const [candidateDateTo, setCandidateDateTo] = useState('');
  const [candidateExporting, setCandidateExporting] = useState(false);
  const [candidateExportError, setCandidateExportError] = useState<string | null>(null);
  const [candidateModalOpen, setCandidateModalOpen] = useState(false);
  const [candidateSubmitting, setCandidateSubmitting] = useState(false);
  const [candidateCreateMessage, setCandidateCreateMessage] = useState<string | null>(null);
  const [candidateSummaryCounts, setCandidateSummaryCounts] = useState<
    Record<string, number | null>
  >({
    '': null,
    PENDING: null,
    INVITED: null,
    IN_PROGRESS: null,
    DETAILS_SUBMITTED: null,
    VERIFICATION_IN_PROGRESS: null,
    COMPLETED: null,
  });
  const [candidateSummaryLoading, setCandidateSummaryLoading] = useState(true);
  const [candidateSummaryError, setCandidateSummaryError] = useState<string | null>(null);
  const [candidateSummaryRefresh, setCandidateSummaryRefresh] = useState(0);
  const [subclients, setSubclients] = useState<Client[]>([]);
  const [checkTypes, setCheckTypes] = useState<VerificationCheckType[]>([]);
  const [subclientsLoading, setSubclientsLoading] = useState(false);
  const [subclientsError, setSubclientsError] = useState<string | null>(null);
  const [subclientsMessage, setSubclientsMessage] = useState<string | null>(null);
  const [subclientFilter, setSubclientFilter] = useState('');
  const [subclientEditorOpen, setSubclientEditorOpen] = useState(false);
  const [subclientEditingId, setSubclientEditingId] = useState<string | null>(null);
  const [subclientDraft, setSubclientDraft] = useState<SubclientDraft>(emptySubclientDraft);
  const [subclientSaving, setSubclientSaving] = useState(false);
  const [cases, setCases] = useState<BGVCase[]>([]);
  const [casesTotal, setCasesTotal] = useState(0);
  const [casesPage, setCasesPage] = useState(1);
  const [casesLoading, setCasesLoading] = useState(false);
  const [casesError, setCasesError] = useState<string | null>(null);
  const [caseSearch, setCaseSearch] = useState('');
  const [caseStatusFilter, setCaseStatusFilter] = useState<BGVCaseStatus | ''>('');
  const [caseInitiatedFrom, setCaseInitiatedFrom] = useState('');
  const [caseInitiatedTo, setCaseInitiatedTo] = useState('');
  const [caseSortOrder, setCaseSortOrder] = useState<'asc' | 'desc'>('desc');
  const [caseSummaryCounts, setCaseSummaryCounts] = useState<Record<string, number | null>>({
    '': null,
    INITIATED: null,
    IN_PROGRESS: null,
    COMPLETED: null,
  });
  const [caseSummaryLoading, setCaseSummaryLoading] = useState(true);
  const [caseSummaryError, setCaseSummaryError] = useState<string | null>(null);
  const [caseSummaryRefresh, setCaseSummaryRefresh] = useState(0);
  const [caseListRefresh, setCaseListRefresh] = useState(0);
  const [caseWizardOpen, setCaseWizardOpen] = useState(false);
  const [caseSubmitting, setCaseSubmitting] = useState(false);
  const [caseWizardError, setCaseWizardError] = useState<string | null>(null);
  const [clientDefaultChecks, setClientDefaultChecks] = useState<string[]>(
    DEFAULT_CLIENT_CHECK_TYPES,
  );
  const [clientDefaultChecksSaving, setClientDefaultChecksSaving] = useState(false);
  const [clientDefaultChecksError, setClientDefaultChecksError] = useState<string | null>(null);
  const [clientDefaultChecksMessage, setClientDefaultChecksMessage] = useState<string | null>(
    null,
  );
  const [reports, setReports] = useState<BGVCase[]>([]);
  const [reportsTotal, setReportsTotal] = useState(0);
  const [reportsPage, setReportsPage] = useState(1);
  const [reportsLoading, setReportsLoading] = useState(false);
  const [reportsError, setReportsError] = useState<string | null>(null);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [invoicesTotal, setInvoicesTotal] = useState(0);
  const [invoicesPage, setInvoicesPage] = useState(1);
  const [invoicesLoading, setInvoicesLoading] = useState(false);
  const [invoicesError, setInvoicesError] = useState<string | null>(null);
  const [recordAction, setRecordAction] = useState<string | null>(null);
  const [portalUsers, setPortalUsers] = useState<ClientPortalUser[]>([]);
  const [portalRoles, setPortalRoles] = useState<ClientPortalRolePreset[]>([]);
  const [portalRoleName, setPortalRoleName] = useState('');
  const [portalRoleEditingId, setPortalRoleEditingId] = useState<string | null>(null);
  const [portalRoleSaving, setPortalRoleSaving] = useState(false);
  const [portalInviteRoleId, setPortalInviteRoleId] = useState('');
  const [portalUserRoleDrafts, setPortalUserRoleDrafts] = useState<Record<string, string>>({});
  const [portalUsersLoading, setPortalUsersLoading] = useState(false);
  const [portalUsersError, setPortalUsersError] = useState<string | null>(null);
  const [portalUserPermissionDrafts, setPortalUserPermissionDrafts] = useState<
    Record<string, ClientPortalPermission[]>
  >({});
  const [portalUserEditingId, setPortalUserEditingId] = useState<string | null>(null);
  const [portalUserEditDraft, setPortalUserEditDraft] = useState({
    firstName: '',
    lastName: '',
    email: '',
    password: '',
    passwordConfirm: '',
  });
  const [portalUserEditError, setPortalUserEditError] = useState<string | null>(null);
  const [portalUserEditSaving, setPortalUserEditSaving] = useState(false);
  const [portalInviteSubmitting, setPortalInviteSubmitting] = useState(false);
  const [portalInviteError, setPortalInviteError] = useState<string | null>(null);
  const [portalInviteSuccess, setPortalInviteSuccess] = useState<string | null>(null);
  const [portalInvite, setPortalInvite] = useState({ firstName: '', lastName: '', email: '' });
  const [portalAccountMethod, setPortalAccountMethod] =
    useState<ClientPortalAccountMethod>('INVITATION');
  const [portalPassword, setPortalPassword] = useState('');
  const [portalPasswordConfirm, setPortalPasswordConfirm] = useState('');
  const [portalInvitePermissions, setPortalInvitePermissions] = useState<ClientPortalPermission[]>([
    'clientportal.reports.view',
    'clientportal.reports.download',
  ]);
  const [retentionDays, setRetentionDays] = useState('0');
  const [retentionStartEvent, setRetentionStartEvent] = useState<
    'candidate_created' | 'case_created' | 'case_completed'
  >('case_completed');
  const [slaBusinessDays, setSlaBusinessDays] = useState('0');
  const [governanceSaving, setGovernanceSaving] = useState(false);
  const [governanceError, setGovernanceError] = useState<string | null>(null);
  const [governanceSaved, setGovernanceSaved] = useState(false);
  const [retentionReview, setRetentionReview] = useState<RetentionReview | null>(null);
  const [retentionReviewLoading, setRetentionReviewLoading] = useState(false);
  const [retentionReviewError, setRetentionReviewError] = useState<string | null>(null);
  const [retentionActionId, setRetentionActionId] = useState<string | null>(null);
  const [reportBrandingSaving, setReportBrandingSaving] = useState(false);
  const [reportBrandingError, setReportBrandingError] = useState<string | null>(null);
  const [reportBrandingSaved, setReportBrandingSaved] = useState(false);
  const [clientBrandColor, setClientBrandColor] = useState('#3FDCC0');
  const [clientBrandColorSaving, setClientBrandColorSaving] = useState(false);
  const [dailyDigestSaving, setDailyDigestSaving] = useState(false);
  const [dailyDigestError, setDailyDigestError] = useState<string | null>(null);
  const [dailyDigestSaved, setDailyDigestSaved] = useState(false);
  const [dailyDigestTime, setDailyDigestTime] = useState('09:00');
  const [dailyDigestTimezone, setDailyDigestTimezone] = useState('Asia/Kolkata');
  const [dailyDigestScheduleSaving, setDailyDigestScheduleSaving] = useState(false);
  const [dailyDigestScheduleError, setDailyDigestScheduleError] = useState<string | null>(null);
  const [dailyDigestScheduleSaved, setDailyDigestScheduleSaved] = useState(false);
  const [candidateFormConfig, setCandidateFormConfig] = useState<CandidateFormConfig>(
    DEFAULT_CANDIDATE_FORM_CONFIG,
  );
  const hasDynamicEmploymentForm =
    candidateFormConfig.dynamicForms?.EMPLOYMENT?.enabled !== false &&
    (candidateFormConfig.dynamicForms?.EMPLOYMENT?.definition?.sections?.length ?? 0) > 0;
  const [educationOptionDrafts, setEducationOptionDrafts] = useState<Record<string, string>>({});
  const [candidateFormTargetId, setCandidateFormTargetId] = useState('');
  const [candidateFormSaving, setCandidateFormSaving] = useState(false);
  const [candidateFormError, setCandidateFormError] = useState<string | null>(null);
  const [candidateFormSaved, setCandidateFormSaved] = useState(false);
  const [candidateFormPreview, setCandidateFormPreview] = useState(false);
  const [candidatePreviewTab, setCandidatePreviewTab] = useState('overview');
  const [candidateTemplateName, setCandidateTemplateName] = useState('');
  const [candidateTemplateCategory, setCandidateTemplateCategory] = useState('CIBIL');
  const [candidateTemplateRequired, setCandidateTemplateRequired] = useState(true);
  const [candidateTemplateFile, setCandidateTemplateFile] = useState<File | null>(null);
  const candidateTemplateFileRef = useRef<HTMLInputElement>(null);
  const [bgvTemplateName, setBgvTemplateName] = useState('');
  const [bgvTemplateFile, setBgvTemplateFile] = useState<File | null>(null);
  const [bgvTemplateRequired, setBgvTemplateRequired] = useState(true);
  const bgvTemplateFileRef = useRef<HTMLInputElement>(null);
  const [policeTemplateName, setPoliceTemplateName] = useState('');
  const [policeTemplateFile, setPoliceTemplateFile] = useState<File | null>(null);
  const [policeTemplateRequired, setPoliceTemplateRequired] = useState(true);
  const policeTemplateFileRef = useRef<HTMLInputElement>(null);
  const [candidateTemplateDownloading, setCandidateTemplateDownloading] = useState<string | null>(
    null,
  );
  const [candidateTemplateViewing, setCandidateTemplateViewing] = useState<string | null>(null);
  const [candidateTemplateEditing, setCandidateTemplateEditing] =
    useState<CandidateCustomForm | null>(null);
  const [candidateTemplateEditName, setCandidateTemplateEditName] = useState('');
  const [candidateTemplateEditCategory, setCandidateTemplateEditCategory] =
    useState<CandidateCustomFormCategory>('BGV');
  const [candidateTemplateEditFile, setCandidateTemplateEditFile] = useState<File | null>(null);

  const loadClient = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const [loaded, availableTypes] = await Promise.all([
        getClient(id, accessToken),
        listVerificationCheckTypes(accessToken),
      ]);
      setClient(loaded);
      setClientDefaultChecks(
        loaded.defaultCheckTypes?.length
          ? loaded.defaultCheckTypes
          : DEFAULT_CLIENT_CHECK_TYPES,
      );
      setCheckTypes(availableTypes);
      setCandidateFormConfig(
        syncEducationFieldOptionsFromDynamic(
          loaded.candidateFormConfig ?? DEFAULT_CANDIDATE_FORM_CONFIG,
        ),
      );
      setEducationOptionDrafts({});
      setDailyDigestTime(loaded.dailyStatusDigestTime);
      setDailyDigestTimezone(loaded.dailyStatusDigestTimezone);
      setClientBrandColor(loaded.primaryColor || '#3FDCC0');
      setRetentionDays(String(loaded.retentionPeriodDays ?? 0));
      setRetentionStartEvent(loaded.retentionStartEvent ?? 'case_completed');
      setSlaBusinessDays(String(loaded.slaBusinessDays ?? 0));
    } catch (err) {
      setError(err instanceof ClientApiError ? err.message : 'Failed to load client.');
    } finally {
      setLoading(false);
    }
  }, [id, accessToken]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadClient();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadClient]);

  const saveClientDefaultChecks = async () => {
    if (!client) return;
    if (clientDefaultChecks.length === 0) {
      setClientDefaultChecksError('Select at least one default check.');
      return;
    }
    setClientDefaultChecksSaving(true);
    setClientDefaultChecksError(null);
    setClientDefaultChecksMessage(null);
    try {
      const updated = await updateClient(
        client.id,
        { defaultCheckTypes: clientDefaultChecks },
        accessToken,
      );
      setClient(updated);
      setClientDefaultChecks(updated.defaultCheckTypes ?? []);
      setClientDefaultChecksMessage(
        'Default checks saved. New cases will use these checks unless a subclient package applies.',
      );
    } catch (err) {
      setClientDefaultChecksError(
        err instanceof ClientApiError ? err.message : 'Could not save client default checks.',
      );
    } finally {
      setClientDefaultChecksSaving(false);
    }
  };

  const createClientBGVCase = async (payload: CreateBGVCasePayload) => {
    setCaseSubmitting(true);
    setCaseWizardError(null);
    try {
      await createBGVCase(payload, accessToken);
      setCaseWizardOpen(false);
      setCaseStatusFilter('');
      setCaseSearch('');
      setCaseInitiatedFrom('');
      setCaseInitiatedTo('');
      setCaseSortOrder('desc');
      setCasesPage(1);
      setCaseListRefresh((value) => value + 1);
      setCaseSummaryRefresh((value) => value + 1);
    } catch (err) {
      setCaseWizardError(err instanceof BGVApiError ? err.message : 'Could not create BGV case.');
    } finally {
      setCaseSubmitting(false);
    }
  };

  useEffect(() => {
    const element = tabScrollerRef.current;
    if (!element) return undefined;
    const frame = window.requestAnimationFrame(updateTabScrollControls);
    const observer = new ResizeObserver(updateTabScrollControls);
    observer.observe(element);
    if (element.firstElementChild) observer.observe(element.firstElementChild);
    return () => {
      window.cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [
    updateTabScrollControls,
    canManageAccess,
    candidatesMeta.total,
    casesTotal,
    reportsTotal,
    invoicesTotal,
  ]);

  const loadPortalUsers = useCallback(async () => {
    if (!id || !canManageAccess) return;
    setPortalUsersLoading(true);
    setPortalUsersError(null);
    try {
      const [users, roles] = await Promise.all([
        listClientPortalUsers(id, accessToken),
        listClientPortalRoles(id, accessToken),
      ]);
      setPortalUsers(users);
      setPortalRoles(roles);
    } catch (err) {
      setPortalUsersError(
        err instanceof ClientApiError ? err.message : 'Could not load client portal users.',
      );
    } finally {
      setPortalUsersLoading(false);
    }
  }, [id, accessToken, canManageAccess]);

  const loadRetentionReview = useCallback(async () => {
    if (!id) return;
    setRetentionReviewLoading(true);
    setRetentionReviewError(null);
    try {
      setRetentionReview(await listRetentionReview(id, accessToken));
    } catch (err) {
      setRetentionReviewError(
        err instanceof ClientApiError ? err.message : 'Could not load retention review.',
      );
    } finally {
      setRetentionReviewLoading(false);
    }
  }, [id, accessToken]);

  useEffect(() => {
    if (tab !== 'portal-access') return;
    const timer = window.setTimeout(() => {
      void loadPortalUsers();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [tab, loadPortalUsers]);

  useEffect(() => {
    if (tab !== 'governance') return;
    const timer = window.setTimeout(() => void loadRetentionReview(), 0);
    return () => window.clearTimeout(timer);
  }, [tab, loadRetentionReview]);

  const saveGovernanceSettings = async () => {
    if (!client) return;
    setGovernanceSaving(true);
    setGovernanceError(null);
    setGovernanceSaved(false);
    try {
      const updated = await updateClient(
        client.id,
        {
          retentionPeriodDays: Number(retentionDays),
          retentionStartEvent,
          slaBusinessDays: Number(slaBusinessDays),
        },
        accessToken,
      );
      setClient(updated);
      setRetentionDays(String(updated.retentionPeriodDays ?? 0));
      setSlaBusinessDays(String(updated.slaBusinessDays ?? 0));
      setGovernanceSaved(true);
      await loadRetentionReview();
    } catch (err) {
      setGovernanceError(
        err instanceof ClientApiError ? err.message : 'Could not save retention and SLA policy.',
      );
    } finally {
      setGovernanceSaving(false);
    }
  };

  const toggleRetentionHold = async (candidateId: string, currentlyHeld: boolean) => {
    if (!client) return;
    const reason = currentlyHeld ? '' : window.prompt('Reason for the legal hold:')?.trim() || '';
    if (!currentlyHeld && !reason) return;
    setRetentionActionId(candidateId);
    setRetentionReviewError(null);
    try {
      await setCandidateLegalHold(
        client.id,
        candidateId,
        { legalHold: !currentlyHeld, ...(reason ? { reason } : {}) },
        accessToken,
      );
      await loadRetentionReview();
    } catch (err) {
      setRetentionReviewError(
        err instanceof ClientApiError ? err.message : 'Could not update the legal hold.',
      );
    } finally {
      setRetentionActionId(null);
    }
  };

  const approveRetentionAnonymization = async (candidateId: string, candidateName: string) => {
    if (!client) return;
    const confirmed = window.confirm(
      `Anonymize ${candidateName}? Candidate identifiers and uploaded documents will be removed. Consent evidence and case/report/audit records will be retained, with personal content removed from reports.`,
    );
    if (!confirmed) return;
    setRetentionActionId(candidateId);
    setRetentionReviewError(null);
    try {
      await anonymizeRetentionCandidate(client.id, candidateId, accessToken);
      await loadRetentionReview();
    } catch (err) {
      setRetentionReviewError(
        err instanceof ClientApiError ? err.message : 'Could not anonymize candidate data.',
      );
    } finally {
      setRetentionActionId(null);
    }
  };

  const saveReportBranding = async (
    showCompany: boolean,
    showClient: boolean,
    attachmentsPerPage: 1 | 2,
  ) => {
    if (!client) return;
    setReportBrandingSaving(true);
    setReportBrandingError(null);
    setReportBrandingSaved(false);
    try {
      const updated = await updateClient(
        client.id,
        {
          reportShowCompanyBranding: showCompany,
          reportShowClientBranding: showClient,
          reportAttachmentsPerPage: attachmentsPerPage,
        },
        accessToken,
      );
      setClient(updated);
      setReportBrandingSaved(true);
    } catch (err) {
      setReportBrandingError(
        err instanceof ClientApiError ? err.message : 'Could not save report branding.',
      );
    } finally {
      setReportBrandingSaving(false);
    }
  };

  const saveClientBrandColor = async () => {
    if (!client) return;
    setClientBrandColorSaving(true);
    setReportBrandingError(null);
    setReportBrandingSaved(false);
    try {
      const updated = await updateClient(
        client.id,
        { primaryColor: clientBrandColor },
        accessToken,
      );
      setClient(updated);
      setReportBrandingSaved(true);
    } catch (err) {
      setReportBrandingError(
        err instanceof ClientApiError ? err.message : 'Could not save the client portal color.',
      );
    } finally {
      setClientBrandColorSaving(false);
    }
  };

  const saveDailyDigest = async (enabled: boolean) => {
    if (!client) return;
    setDailyDigestSaving(true);
    setDailyDigestError(null);
    setDailyDigestSaved(false);
    try {
      const updated = await updateClient(
        client.id,
        { dailyStatusDigestEnabled: enabled },
        accessToken,
      );
      setClient(updated);
      setDailyDigestSaved(true);
    } catch (err) {
      setDailyDigestError(
        err instanceof ClientApiError ? err.message : 'Could not save daily email settings.',
      );
    } finally {
      setDailyDigestSaving(false);
    }
  };

  const saveDailyDigestSchedule = async () => {
    if (!client) return;
    setDailyDigestScheduleSaving(true);
    setDailyDigestScheduleError(null);
    setDailyDigestScheduleSaved(false);
    try {
      const updated = await updateClient(
        client.id,
        {
          dailyStatusDigestTime: dailyDigestTime,
          dailyStatusDigestTimezone: dailyDigestTimezone.trim(),
        },
        accessToken,
      );
      setClient(updated);
      setDailyDigestScheduleSaved(true);
    } catch (err) {
      setDailyDigestScheduleError(
        err instanceof ClientApiError ? err.message : 'Could not save the digest schedule.',
      );
    } finally {
      setDailyDigestScheduleSaving(false);
    }
  };

  const saveCandidateForm = async () => {
    if (!client) return;
    setCandidateFormSaving(true);
    setCandidateFormError(null);
    setCandidateFormSaved(false);
    try {
      if (candidateFormTargetId) {
        const updated = await updateSubclient(
          client.id,
          candidateFormTargetId,
          { candidateFormConfig },
          accessToken,
        );
        setSubclients((current) =>
          current.map((subclient) => (subclient.id === updated.id ? updated : subclient)),
        );
        setCandidateFormConfig(updated.candidateFormConfig);
      } else {
        const updated = await updateClient(client.id, { candidateFormConfig }, accessToken);
        setClient(updated);
        setCandidateFormConfig(updated.candidateFormConfig);
      }
      setCandidateFormSaved(true);
    } catch (saveError) {
      setCandidateFormError(
        saveError instanceof ClientApiError
          ? saveError.message
          : 'Could not save candidate form settings.',
      );
    } finally {
      setCandidateFormSaving(false);
    }
  };

  const updateCandidateFormField = (
    key: CandidateIdentityFieldKey,
    property: 'enabled' | 'required' | 'documentRequired',
    value: boolean,
  ) => {
    setCandidateFormSaved(false);
    setCandidateFormConfig((current) => {
      const existing = current[key];
      if (property === 'enabled' && !value) {
        return { ...current, [key]: { enabled: false, required: false, documentRequired: false } };
      }
      return { ...current, [key]: { ...existing, [property]: value } };
    });
  };

  const updateCandidateFormSection = (
    key: keyof CandidateFormConfig['sections'],
    enabled: boolean,
  ) => {
    setCandidateFormSaved(false);
    setCandidateFormConfig((current) => ({
      ...current,
      sections: { ...current.sections, [key]: { enabled } },
      ...(key === 'address' && !enabled
        ? {
            address: {
              ...current.address,
              showVerificationLocationSelector: false,
              verificationLocations: [],
            },
          }
        : {}),
    }));
  };

  const updateReferenceField = (
    key: CandidateReferenceFieldKey,
    property: 'enabled' | 'required' | 'label' | 'placeholder' | 'options',
    value: boolean | string | string[],
  ) => {
    setCandidateFormSaved(false);
    setCandidateFormConfig((current) => {
      const field = current.referenceFields[key];
      if (property === 'options') {
        return {
          ...current,
          referenceFields: {
            ...current.referenceFields,
            [key]: { ...field, options: Array.isArray(value) ? value : [] },
          },
        };
      }
      if (property === 'enabled' && value === false) {
        return {
          ...current,
          referenceFields: {
            ...current.referenceFields,
            [key]: { ...field, enabled: false, required: false },
          },
        };
      }
      if (
        (property === 'enabled' || property === 'required') &&
        typeof value === 'boolean'
      ) {
        return {
          ...current,
          referenceFields: {
            ...current.referenceFields,
            [key]: { ...field, [property]: value },
          },
        };
      }
      if (typeof value !== 'string') return current;
      return {
        ...current,
        referenceFields: { ...current.referenceFields, [key]: { ...field, [property]: value } },
      };
    });
  };

  const updateCandidateFieldRequirement = (
    key: CandidateFormRequiredFieldKey,
    required: boolean,
  ) => {
    setCandidateFormSaved(false);
    setCandidateFormConfig((current) => ({
      ...current,
      fields: { ...current.fields, [key]: { required } },
    }));
  };

  const updateEducationField = (
    key: CandidateEducationFieldKey,
    property: 'enabled' | 'required' | 'label' | 'placeholder' | 'options',
    value: boolean | string,
  ) => {
    setCandidateFormSaved(false);
    setCandidateFormConfig((current) => {
      const field = current.educationFields[key] ?? DEFAULT_CANDIDATE_FORM_CONFIG.educationFields[key];
      let updated = field;
      if (property === 'enabled' && value === false) {
        updated = { ...field, enabled: false, required: false };
      } else if (
        (property === 'enabled' || property === 'required') &&
        typeof value === 'boolean'
      ) {
        updated = { ...field, [property]: value };
      } else if (property === 'options' && typeof value === 'string') {
        updated = {
          ...field,
          options: [...new Set(value.split(/\r?\n/).map((option) => option.trim()).filter(Boolean))],
        };
      } else if (typeof value === 'string') {
        updated = { ...field, [property]: value };
      }
      const educationForm = current.dynamicForms.EDUCATION;
      const aliases =
        key === 'qualification'
          ? ['qualification', 'education_level', 'qualification_level']
          : key === 'courseName'
            ? ['courseName', 'course_name', 'degree_name']
            : [];
      const dynamicForms =
        property === 'options' && educationForm?.definition
          ? {
              ...current.dynamicForms,
              EDUCATION: {
                ...educationForm,
                definition: {
                  ...educationForm.definition,
                  sections: educationForm.definition.sections.map((section) => ({
                    ...section,
                    fields: section.fields.map((dynamicField) =>
                      aliases.includes(dynamicField.key) && dynamicField.type === 'select'
                        ? { ...dynamicField, options: updated.options ?? [] }
                        : dynamicField,
                    ),
                  })),
                },
              },
            }
          : current.dynamicForms;
      return syncEducationFieldOptionsFromDynamic({
        ...current,
        educationFields: { ...current.educationFields, [key]: updated },
        fields: { ...current.fields, [key]: { required: updated.required } },
        dynamicForms,
      });
    });
  };

  const updateEmploymentFieldRequirement = (
    employerType: 'current' | 'past',
    key: CandidateEmploymentFieldKey,
    required: boolean,
  ) => {
    setCandidateFormSaved(false);
    setCandidateFormConfig((current) => ({
      ...current,
      employmentFieldRequirements: {
        ...current.employmentFieldRequirements,
        [employerType]: { ...current.employmentFieldRequirements[employerType], [key]: required },
      },
    }));
  };

  const updateCandidateAddressField = (
    key:
      | 'showVerificationLocationSelector'
      | 'currentAddressEnabled'
      | 'currentAddressRequired'
      | 'permanentAddressEnabled'
      | 'permanentAddressRequired'
      | 'requireAnyDocument',
    value: boolean,
  ) => {
    setCandidateFormSaved(false);
    setCandidateFormConfig((current) => ({
      ...current,
      address: {
        ...current.address,
        [key]: value,
        ...((key === 'currentAddressEnabled' || key === 'permanentAddressEnabled') && !value
          ? {
              verificationLocations: (current.address.verificationLocations ?? []).filter(
                (location) =>
                  location !== (key === 'currentAddressEnabled' ? 'current' : 'permanent'),
              ),
            }
          : {}),
        ...(key === 'requireAnyDocument' &&
        value &&
        !current.address.documents.some((document) => document.enabled)
          ? {
              documents: current.address.documents.map((document, index) =>
                index === 0 ? { ...document, enabled: true } : document,
              ),
            }
          : {}),
        ...((key === 'currentAddressEnabled' || key === 'permanentAddressEnabled') && !value
          ? {
              [key === 'currentAddressEnabled'
                ? 'currentAddressRequired'
                : 'permanentAddressRequired']: false,
            }
          : {}),
      },
    }));
  };

  const updateAddressVerificationLocation = (
    location: 'current' | 'permanent',
    enabled: boolean,
  ) => {
    setCandidateFormSaved(false);
    setCandidateFormConfig((current) => {
      const verificationLocations = new Set(current.address.verificationLocations ?? []);
      if (enabled) verificationLocations.add(location);
      else verificationLocations.delete(location);
      const documents = current.address.documents.some((document) => document.enabled)
        ? current.address.documents
        : current.address.documents.map((document, index) =>
            index === 0 ? { ...document, enabled: true } : document,
          );
      return {
        ...current,
        address: {
          ...current.address,
          verificationLocations: [...verificationLocations],
          showVerificationLocationSelector:
            verificationLocations.size > 0
              ? false
              : current.address.showVerificationLocationSelector,
          documents,
        },
      };
    });
  };

  const updateAddressDocument = (
    type: string,
    property: 'enabled' | 'required',
    value: boolean,
  ) => {
    setCandidateFormSaved(false);
    setCandidateFormConfig((current) => ({
      ...current,
      address: {
        ...current.address,
        documents: current.address.documents.map((document) =>
          document.type === type
            ? {
                ...document,
                [property]: value,
                ...(property === 'enabled' && !value ? { required: false } : {}),
              }
            : document,
        ),
        ...(property === 'enabled' &&
        !value &&
        current.address.requireAnyDocument &&
        current.address.documents
          .filter((document) => document.type !== type)
          .every((document) => !document.enabled)
          ? { requireAnyDocument: false }
          : {}),
      },
    }));
  };

  const updateEmploymentDocument = (
    type: string,
    property: 'enabled' | 'required',
    value: boolean,
  ) => {
    setCandidateFormSaved(false);
    setCandidateFormConfig((current) => {
      const employmentDocuments = current.employmentDocuments.map((document) =>
        document.type === type
          ? {
              ...document,
              [property]: value,
              ...(property === 'enabled' && !value ? { required: false } : {}),
            }
          : document,
      );
      return {
        ...current,
        employmentDocuments,
        requireEmploymentDocumentPerEmployer: employmentDocuments.some(
          (document) => document.enabled,
        )
          ? current.requireEmploymentDocumentPerEmployer
          : false,
      };
    });
  };

  const updateEmploymentDocumentPerEmployerRequirement = (required: boolean) => {
    setCandidateFormSaved(false);
    setCandidateFormConfig((current) => ({
      ...current,
      requireEmploymentDocumentPerEmployer: required,
    }));
  };

  const updateCurrentEmploymentVisibility = (enabled: boolean) => {
    setCandidateFormSaved(false);
    setCandidateFormConfig((current) => ({
      ...current,
      currentEmploymentEnabled: enabled,
    }));
  };

  const updatePastEmploymentVisibility = (enabled: boolean) => {
    setCandidateFormSaved(false);
    setCandidateFormConfig((current) => ({
      ...current,
      pastEmploymentEnabled: enabled,
    }));
  };

  const updateFresherOption = (enabled: boolean) => {
    setCandidateFormSaved(false);
    setCandidateFormConfig((current) => ({
      ...current,
      fresherOptionEnabled: enabled,
    }));
  };

  const updateMinPastEmploymentRecords = (count: number) => {
    setCandidateFormSaved(false);
    setCandidateFormConfig((current) => ({
      ...current,
      minPastEmploymentRecords: count,
    }));
  };

  const updateMaxPastEmploymentRecords = (count: number) => {
    setCandidateFormSaved(false);
    setCandidateFormConfig((current) => ({
      ...current,
      maxPastEmploymentRecords: count,
      minPastEmploymentRecords: Math.min(current.minPastEmploymentRecords, count),
    }));
  };

  const updateRequiredEmploymentEmployerCount = (count: number) => {
    setCandidateFormSaved(false);
    setCandidateFormConfig((current) => ({
      ...current,
      requiredEmploymentEmployerCount: count,
    }));
  };

  const updateIncludeCurrentEmployerInDocumentRequirements = (include: boolean) => {
    setCandidateFormSaved(false);
    setCandidateFormConfig((current) => ({
      ...current,
      includeCurrentEmployerInDocumentRequirements: include,
    }));
  };

  const updateEducationDocument = (
    type: string,
    property: 'enabled' | 'required' | 'label',
    value: boolean | string,
  ) => {
    setCandidateFormSaved(false);
    setCandidateFormConfig((current) => ({
      ...current,
      educationDocuments: current.educationDocuments.map((document) =>
        document.type === type
          ? property === 'enabled' && typeof value === 'boolean'
            ? {
                ...document,
                enabled: value,
                ...(value ? {} : { required: false }),
              }
            : property === 'required' && typeof value === 'boolean'
              ? { ...document, required: value }
              : property === 'label' && typeof value === 'string'
                ? { ...document, label: value }
                : document
          : document,
      ),
    }));
  };

  const updateCustomForm = (formId: string, property: 'enabled' | 'required', value: boolean) => {
    setCandidateFormSaved(false);
    setCandidateFormConfig((current) => ({
      ...current,
      customForms: current.customForms.map((form) =>
        form.id === formId
          ? {
              ...form,
              [property]: value,
              ...(property === 'enabled' && !value ? { required: false } : {}),
            }
          : form,
      ),
    }));
  };

  const uploadCandidateTemplate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!client || !candidateTemplateFile) return;
    const target = candidateFormTargetId
      ? subclients.find((subclient) => subclient.id === candidateFormTargetId)
      : client;
    if (!target) return;
    setCandidateFormSaving(true);
    setCandidateFormError(null);
    setCandidateFormSaved(false);
    try {
      const updated = await uploadCandidateFormTemplate(
        target.id,
        {
          file: candidateTemplateFile,
          name: candidateTemplateName,
          category: candidateTemplateCategory,
          required: candidateTemplateRequired,
        },
        accessToken,
      );
      if (candidateFormTargetId) {
        setSubclients((current) =>
          current.map((subclient) => (subclient.id === updated.id ? updated : subclient)),
        );
      } else {
        setClient(updated);
      }
      setCandidateFormConfig(updated.candidateFormConfig);
      setCandidateTemplateName('');
      setCandidateTemplateFile(null);
      if (candidateTemplateFileRef.current) candidateTemplateFileRef.current.value = '';
      setCandidateFormSaved(true);
    } catch (uploadError) {
      setCandidateFormError(
        uploadError instanceof ClientApiError
          ? uploadError.message
          : 'Could not upload the candidate form template.',
      );
    } finally {
      setCandidateFormSaving(false);
    }
  };

  const uploadBgvTemplate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!client || !bgvTemplateFile) return;
    if (candidateFormConfig.customForms.some((form) => form.category === 'BGV')) {
      setCandidateFormError('A BGV template already exists. Use Replace on that template instead.');
      return;
    }
    const target = candidateFormTargetId
      ? subclients.find((subclient) => subclient.id === candidateFormTargetId)
      : client;
    if (!target) return;
    setCandidateFormSaving(true);
    setCandidateFormError(null);
    setCandidateFormSaved(false);
    try {
      const updated = await uploadCandidateFormTemplate(
        target.id,
        {
          file: bgvTemplateFile,
          name: bgvTemplateName,
          category: 'BGV',
          required: bgvTemplateRequired,
        },
        accessToken,
      );
      if (candidateFormTargetId) {
        setSubclients((current) =>
          current.map((subclient) => (subclient.id === updated.id ? updated : subclient)),
        );
      } else {
        setClient(updated);
      }
      setCandidateFormConfig(updated.candidateFormConfig);
      setBgvTemplateName('');
      setBgvTemplateFile(null);
      setBgvTemplateRequired(true);
      if (bgvTemplateFileRef.current) bgvTemplateFileRef.current.value = '';
      setCandidateFormSaved(true);
    } catch (uploadError) {
      setCandidateFormError(
        uploadError instanceof ClientApiError
          ? uploadError.message
          : 'Could not upload the BGV form template.',
      );
    } finally {
      setCandidateFormSaving(false);
    }
  };

  const uploadPoliceTemplate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!client || !policeTemplateFile) return;
    const target = candidateFormTargetId
      ? subclients.find((subclient) => subclient.id === candidateFormTargetId)
      : client;
    if (!target) return;
    setCandidateFormSaving(true);
    setCandidateFormError(null);
    setCandidateFormSaved(false);
    try {
      const updated = await uploadCandidateFormTemplate(
        target.id,
        {
          file: policeTemplateFile,
          name: policeTemplateName,
          category: 'POLICE_VERIFICATION',
          required: policeTemplateRequired,
        },
        accessToken,
      );
      if (candidateFormTargetId) {
        setSubclients((current) =>
          current.map((subclient) => (subclient.id === updated.id ? updated : subclient)),
        );
      } else {
        setClient(updated);
      }
      setCandidateFormConfig(updated.candidateFormConfig);
      setPoliceTemplateName('');
      setPoliceTemplateFile(null);
      setPoliceTemplateRequired(true);
      if (policeTemplateFileRef.current) policeTemplateFileRef.current.value = '';
      setCandidateFormSaved(true);
    } catch (uploadError) {
      setCandidateFormError(
        uploadError instanceof ClientApiError
          ? uploadError.message
          : 'Could not upload the police verification form template.',
      );
    } finally {
      setCandidateFormSaving(false);
    }
  };

  const deleteCandidateTemplate = async (formId: string) => {
    if (!client || !window.confirm('Remove this form from the candidate portal?')) return;
    const target = candidateFormTargetId
      ? subclients.find((subclient) => subclient.id === candidateFormTargetId)
      : client;
    if (!target) return;
    setCandidateFormSaving(true);
    setCandidateFormError(null);
    setCandidateFormSaved(false);
    try {
      const updated = await removeCandidateFormTemplate(target.id, formId, accessToken);
      if (candidateFormTargetId) {
        setSubclients((current) =>
          current.map((subclient) => (subclient.id === updated.id ? updated : subclient)),
        );
      } else {
        setClient(updated);
      }
      setCandidateFormConfig(updated.candidateFormConfig);
      setCandidateFormSaved(true);
    } catch (deleteError) {
      setCandidateFormError(
        deleteError instanceof ClientApiError
          ? deleteError.message
          : 'Could not remove the candidate form template.',
      );
    } finally {
      setCandidateFormSaving(false);
    }
  };

  const downloadCandidateTemplate = async (formId: string, fileName: string) => {
    if (!client) return;
    const target = candidateFormTargetId
      ? subclients.find((subclient) => subclient.id === candidateFormTargetId)
      : client;
    if (!target) return;
    setCandidateTemplateDownloading(formId);
    setCandidateFormError(null);
    try {
      const blob = await downloadCandidateFormTemplate(target.id, formId, accessToken);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (downloadError) {
      setCandidateFormError(
        downloadError instanceof ClientApiError
          ? downloadError.message
          : 'Could not download the form template.',
      );
    } finally {
      setCandidateTemplateDownloading(null);
    }
  };

  const viewCandidateTemplate = async (formId: string) => {
    if (!client) return;
    const target = candidateFormTargetId
      ? subclients.find((subclient) => subclient.id === candidateFormTargetId)
      : client;
    if (!target) return;
    const previewWindow = window.open('about:blank', '_blank');
    if (!previewWindow) {
      setCandidateFormError('Allow pop-ups to view the candidate form template.');
      return;
    }
    previewWindow.opener = null;
    setCandidateTemplateViewing(formId);
    setCandidateFormError(null);
    try {
      const blob = await downloadCandidateFormTemplate(target.id, formId, accessToken);
      const url = URL.createObjectURL(blob);
      previewWindow.location.replace(url);
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (viewError) {
      previewWindow.close();
      setCandidateFormError(
        viewError instanceof ClientApiError
          ? viewError.message
          : 'Could not view the form template.',
      );
    } finally {
      setCandidateTemplateViewing(null);
    }
  };

  const startCandidateTemplateEdit = (form: CandidateCustomForm) => {
    setCandidateTemplateEditing(form);
    setCandidateTemplateEditName(form.name);
    setCandidateTemplateEditCategory(form.category);
    setCandidateTemplateEditFile(null);
    setCandidateFormError(null);
  };

  const saveCandidateTemplateEdit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!client || !candidateTemplateEditing) return;
    const target = candidateFormTargetId
      ? subclients.find((subclient) => subclient.id === candidateFormTargetId)
      : client;
    if (!target) return;
    setCandidateFormSaving(true);
    setCandidateFormError(null);
    setCandidateFormSaved(false);
    try {
      const updated = await updateCandidateFormTemplate(
        target.id,
        candidateTemplateEditing.id,
        {
          name: candidateTemplateEditName,
          category: candidateTemplateEditCategory,
          ...(candidateTemplateEditFile ? { file: candidateTemplateEditFile } : {}),
        },
        accessToken,
      );
      if (candidateFormTargetId) {
        setSubclients((current) =>
          current.map((subclient) => (subclient.id === updated.id ? updated : subclient)),
        );
      } else {
        setClient(updated);
      }
      setCandidateFormConfig(updated.candidateFormConfig);
      setCandidateTemplateEditing(null);
      setCandidateTemplateEditFile(null);
      setCandidateFormSaved(true);
    } catch (saveError) {
      setCandidateFormError(
        saveError instanceof ClientApiError
          ? saveError.message
          : 'Could not update the candidate form template.',
      );
    } finally {
      setCandidateFormSaving(false);
    }
  };

  const togglePortalInvitePermission = (permission: ClientPortalPermission) => {
    setPortalInvitePermissions((current) => togglePermissionSelection(current, permission));
  };

  const savePortalRolePreset = async () => {
    if (!client) return;
    setPortalUsersError(null);
    setPortalRoleSaving(true);
    try {
      const saved = await saveClientPortalRole(
        client.id,
        {
          name: portalRoleName.trim(),
          description: null,
          permissions: portalInvitePermissions,
        },
        accessToken,
        portalRoleEditingId || undefined,
      );
      setPortalRoles((current) =>
        portalRoleEditingId
          ? current.map((role) => (role.id === saved.id ? saved : role))
          : [...current, saved],
      );
      setPortalRoleName('');
      setPortalRoleEditingId(null);
      await loadPortalUsers();
    } catch (err) {
      setPortalUsersError(
        err instanceof ClientApiError ? err.message : 'Could not save the portal role.',
      );
    } finally {
      setPortalRoleSaving(false);
    }
  };

  const editPortalRolePreset = (role: ClientPortalRolePreset) => {
    setPortalRoleEditingId(role.id);
    setPortalRoleName(role.name);
    setPortalInvitePermissions(role.permissions);
  };

  const removePortalRolePreset = async (role: ClientPortalRolePreset) => {
    if (!client || !window.confirm(`Delete the "${role.name}" role preset?`)) return;
    setPortalUsersError(null);
    try {
      await deleteClientPortalRole(client.id, role.id, accessToken);
      setPortalRoles((current) => current.filter((item) => item.id !== role.id));
      if (portalInviteRoleId === role.id) setPortalInviteRoleId('');
    } catch (err) {
      setPortalUsersError(
        err instanceof ClientApiError ? err.message : 'Could not delete the portal role.',
      );
    }
  };

  const submitPortalInvite = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!client) return;
    setPortalInviteError(null);
    setPortalInviteSuccess(null);
    if (portalAccountMethod === 'PASSWORD' && portalPassword !== portalPasswordConfirm) {
      setPortalInviteError('Passwords do not match.');
      return;
    }
    setPortalInviteSubmitting(true);
    try {
      await inviteClientPortalUser(
        client.id,
        {
          ...portalInvite,
          ...(portalInviteRoleId
            ? { roleId: portalInviteRoleId }
            : { permissions: portalInvitePermissions }),
          accountMethod: portalAccountMethod,
          ...(portalAccountMethod === 'PASSWORD' ? { password: portalPassword } : {}),
        },
        accessToken,
      );
      setPortalInvite({ firstName: '', lastName: '', email: '' });
      setPortalInviteRoleId('');
      setPortalInvitePermissions(['clientportal.reports.view', 'clientportal.reports.download']);
      setPortalPassword('');
      setPortalPasswordConfirm('');
      setPortalInviteSuccess(
        portalAccountMethod === 'PASSWORD'
          ? 'Portal account created. The user can now sign in with the password you set.'
          : 'Invitation email sent. The user can set a password using the secure link.',
      );
      await loadPortalUsers();
    } catch (err) {
      setPortalInviteError(
        err instanceof ClientApiError ? err.message : 'Could not create the portal account.',
      );
    } finally {
      setPortalInviteSubmitting(false);
    }
  };

  const togglePortalUserStatus = async (user: ClientPortalUser) => {
    if (!client) return;
    try {
      const updated = await updateClientPortalUser(
        client.id,
        user.id,
        {
          status: user.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE',
        },
        accessToken,
      );
      setPortalUsers((current) => current.map((item) => (item.id === updated.id ? updated : item)));
    } catch (err) {
      setPortalUsersError(
        err instanceof ClientApiError ? err.message : 'Could not update portal user.',
      );
    }
  };

  const togglePortalUserPermission = (userId: string, permission: ClientPortalPermission) => {
    setPortalUserPermissionDrafts((current) => {
      const existing =
        current[userId] ?? portalUsers.find((user) => user.id === userId)?.permissions ?? [];
      return {
        ...current,
        [userId]: togglePermissionSelection(existing, permission),
      };
    });
  };

  const savePortalUserPermissions = async (user: ClientPortalUser) => {
    if (!client) return;
    const permissions = portalUserPermissionDrafts[user.id];
    if (!permissions) return;
    try {
      const updated = await updateClientPortalUser(
        client.id,
        user.id,
        { permissions },
        accessToken,
      );
      setPortalUsers((current) => current.map((item) => (item.id === updated.id ? updated : item)));
      setPortalUserPermissionDrafts((current) => {
        const next = { ...current };
        delete next[user.id];
        return next;
      });
    } catch (err) {
      setPortalUsersError(
        err instanceof ClientApiError ? err.message : 'Could not update portal permissions.',
      );
    }
  };

  const savePortalUserRole = async (user: ClientPortalUser) => {
    if (!client) return;
    const roleId = portalUserRoleDrafts[user.id];
    if (roleId === undefined) return;
    try {
      const updated = await updateClientPortalUser(
        client.id,
        user.id,
        roleId
          ? { roleId }
          : { roleId: null, permissions: portalUserPermissionDrafts[user.id] ?? user.permissions },
        accessToken,
      );
      setPortalUsers((current) => current.map((item) => (item.id === updated.id ? updated : item)));
      setPortalUserRoleDrafts((current) => {
        const next = { ...current };
        delete next[user.id];
        return next;
      });
      setPortalUserPermissionDrafts((current) => {
        const next = { ...current };
        delete next[user.id];
        return next;
      });
    } catch (err) {
      setPortalUsersError(
        err instanceof ClientApiError ? err.message : 'Could not update the user role.',
      );
    }
  };

  const openPortalUserEdit = (user: ClientPortalUser) => {
    setPortalUserEditingId(user.id);
    setPortalUserEditDraft({
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      password: '',
      passwordConfirm: '',
    });
    setPortalUserEditError(null);
  };

  const savePortalUserDetails = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!client || !portalUserEditingId) return;
    if (
      portalUserEditDraft.password &&
      portalUserEditDraft.password !== portalUserEditDraft.passwordConfirm
    ) {
      setPortalUserEditError('Passwords do not match.');
      return;
    }
    setPortalUserEditSaving(true);
    setPortalUserEditError(null);
    try {
      const updated = await updateClientPortalUser(
        client.id,
        portalUserEditingId,
        {
          firstName: portalUserEditDraft.firstName.trim(),
          lastName: portalUserEditDraft.lastName.trim(),
          email: portalUserEditDraft.email.trim(),
          ...(portalUserEditDraft.password ? { password: portalUserEditDraft.password } : {}),
        },
        accessToken,
      );
      setPortalUsers((current) => current.map((user) => (user.id === updated.id ? updated : user)));
      setPortalUserEditingId(null);
      setPortalUserEditDraft({
        firstName: '',
        lastName: '',
        email: '',
        password: '',
        passwordConfirm: '',
      });
    } catch (err) {
      setPortalUserEditError(
        err instanceof ClientApiError ? err.message : 'Could not update client portal account.',
      );
    } finally {
      setPortalUserEditSaving(false);
    }
  };

  const revokePortalUser = async (user: ClientPortalUser) => {
    if (!client) return;
    if (!window.confirm(`Revoke portal access for ${user.email}?`)) return;
    try {
      await revokeClientPortalUser(client.id, user.id, accessToken);
      setPortalUsers((current) => current.filter((item) => item.id !== user.id));
    } catch (err) {
      setPortalUsersError(
        err instanceof ClientApiError ? err.message : 'Could not revoke portal access.',
      );
    }
  };

  const loadSubclients = useCallback(async () => {
    if (!id) return;
    setSubclientsLoading(true);
    setSubclientsError(null);
    try {
      setSubclients(await listSubclients(id, accessToken));
    } catch (err) {
      setSubclientsError(
        err instanceof ClientApiError ? err.message : 'Could not load subclients.',
      );
    } finally {
      setSubclientsLoading(false);
    }
  }, [accessToken, id]);

  const loadCandidates = useCallback(async () => {
    if (!id) return;
    setCandidatesLoading(true);
    setCandidatesError(null);
    try {
      const res = await listCandidates(
        {
          page: candidatesPage,
          limit: PAGE_SIZE,
          clientId: id,
          subclientId: subclientFilter || undefined,
          search: candidateSearch || undefined,
          status: candidateStatusFilter,
          dateFrom: candidateDateFrom || undefined,
          dateTo: candidateDateTo || undefined,
          sortBy: 'createdAt',
          sortOrder: candidateSortOrder,
        },
        accessToken,
      );
      setCandidates(res.items);
      setCandidatesMeta(res.meta);
    } catch (err) {
      setCandidatesError(
        err instanceof CandidateApiError ? err.message : 'Failed to load candidates.',
      );
    } finally {
      setCandidatesLoading(false);
    }
  }, [
    id,
    candidatesPage,
    accessToken,
    subclientFilter,
    candidateSearch,
    candidateStatusFilter,
    candidateSortOrder,
    candidateDateFrom,
    candidateDateTo,
  ]);

  useEffect(() => {
    if (tab !== 'candidates') return undefined;
    const timer = window.setTimeout(() => {
      void loadCandidates();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [tab, loadCandidates]);

  useEffect(() => {
    if (tab !== 'candidates' || !id) return undefined;
    let active = true;
    const loadSummary = async () => {
      setCandidateSummaryLoading(true);
      setCandidateSummaryError(null);
      const results = await Promise.all(
        CLIENT_CANDIDATE_SUMMARY_CARDS.map(({ status }) =>
          listCandidates(
            {
              page: 1,
              limit: 1,
              clientId: id,
              subclientId: subclientFilter || undefined,
              search: candidateSearch || undefined,
              status: status || undefined,
              dateFrom: candidateDateFrom || undefined,
              dateTo: candidateDateTo || undefined,
              sortBy: 'createdAt',
              sortOrder: 'desc',
            },
            accessToken,
          )
            .then((result) => ({ status, count: result.meta.total }))
            .catch(() => ({ status, count: null })),
        ),
      );
      if (active) {
        setCandidateSummaryCounts(
          Object.fromEntries(results.map((result) => [result.status, result.count])),
        );
        if (results.some((result) => result.count === null)) {
          setCandidateSummaryError(
            'Some candidate summary counts could not be loaded. Check your access and try again.',
          );
        }
        setCandidateSummaryLoading(false);
      }
    };
    void loadSummary();
    return () => {
      active = false;
    };
  }, [
    accessToken,
    candidateDateFrom,
    candidateDateTo,
    candidateSearch,
    candidateSummaryRefresh,
    id,
    subclientFilter,
    tab,
  ]);

  const downloadCandidateExport = async () => {
    if (!id || (candidateDateFrom && candidateDateTo && candidateDateFrom > candidateDateTo))
      return;
    setCandidateExporting(true);
    setCandidateExportError(null);
    try {
      const blob = await exportCandidates(
        {
          clientId: id,
          subclientId: subclientFilter || undefined,
          search: candidateSearch || undefined,
          status: candidateStatusFilter,
          dateFrom: candidateDateFrom || undefined,
          dateTo: candidateDateTo || undefined,
          sortBy: 'createdAt',
          sortOrder: candidateSortOrder,
        },
        accessToken,
      );
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      const safeClientName = (client?.name || 'client')
        .trim()
        .replace(/\s+/g, '-')
        .replace(/[^a-zA-Z0-9_-]/g, '');
      link.href = url;
      link.download = `${safeClientName || 'client'}-candidates-${candidateDateFrom || 'all'}-to-${candidateDateTo || 'all'}.xlsx`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setCandidateExportError(
        err instanceof CandidateApiError ? err.message : 'Could not export candidates.',
      );
    } finally {
      setCandidateExporting(false);
    }
  };

  useEffect(() => {
    if (tab !== 'subclients' && tab !== 'candidates' && tab !== 'candidate-form') return undefined;
    const timer = window.setTimeout(() => {
      void loadSubclients();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadSubclients, tab]);

  const loadCases = useCallback(async () => {
    setCasesLoading(true);
    setCasesError(null);
    try {
      const result = await listBGVCases(
        {
          page: casesPage,
          limit: RECORD_PAGE_SIZE,
          clientId: id,
          search: caseSearch || undefined,
          status: caseStatusFilter,
          initiatedFrom: caseInitiatedFrom || undefined,
          initiatedTo: caseInitiatedTo || undefined,
          sortBy: 'createdAt',
          sortOrder: caseSortOrder,
        },
        accessToken,
      );
      setCases(result.items);
      setCasesTotal(result.meta.total);
    } catch (err) {
      setCasesError(err instanceof BGVApiError ? err.message : 'Could not load BGV cases.');
    } finally {
      setCasesLoading(false);
    }
  }, [
    accessToken,
    caseInitiatedFrom,
    caseInitiatedTo,
    caseSearch,
    caseSortOrder,
    caseStatusFilter,
    casesPage,
    id,
  ]);

  const loadReports = useCallback(async () => {
    setReportsLoading(true);
    setReportsError(null);
    try {
      const result = await listBGVCases(
        { page: reportsPage, limit: RECORD_PAGE_SIZE, clientId: id, status: 'COMPLETED' },
        accessToken,
      );
      setReports(result.items);
      setReportsTotal(result.meta.total);
    } catch (err) {
      setReportsError(err instanceof BGVApiError ? err.message : 'Could not load reports.');
    } finally {
      setReportsLoading(false);
    }
  }, [accessToken, id, reportsPage]);

  const loadInvoices = useCallback(async () => {
    setInvoicesLoading(true);
    setInvoicesError(null);
    try {
      const result = await listInvoices(
        { page: invoicesPage, limit: RECORD_PAGE_SIZE, clientId: id },
        accessToken,
      );
      setInvoices(result.items);
      setInvoicesTotal(result.meta.total);
    } catch (err) {
      setInvoicesError(err instanceof InvoiceApiError ? err.message : 'Could not load invoices.');
    } finally {
      setInvoicesLoading(false);
    }
  }, [accessToken, id, invoicesPage]);

  useEffect(() => {
    if (tab !== 'cases') return undefined;
    const timer = window.setTimeout(() => {
      void loadCases();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [caseListRefresh, loadCases, tab]);

  useEffect(() => {
    if (tab !== 'cases' || !id) return undefined;
    let active = true;
    const loadSummary = async () => {
      setCaseSummaryLoading(true);
      setCaseSummaryError(null);
      const results = await Promise.all(
        CLIENT_CASE_SUMMARY_CARDS.map(({ status }) =>
          listBGVCases(
            {
              page: 1,
              limit: 1,
              clientId: id,
              search: caseSearch || undefined,
              status: status || undefined,
              initiatedFrom: caseInitiatedFrom || undefined,
              initiatedTo: caseInitiatedTo || undefined,
            },
            accessToken,
          )
            .then((result) => ({ status, count: result.meta.total }))
            .catch(() => ({ status, count: null })),
        ),
      );
      if (active) {
        setCaseSummaryCounts(
          Object.fromEntries(results.map((result) => [result.status, result.count])),
        );
        if (results.some((result) => result.count === null)) {
          setCaseSummaryError(
            'Some case summary counts could not be loaded. Check your access and try again.',
          );
        }
        setCaseSummaryLoading(false);
      }
    };
    void loadSummary();
    return () => {
      active = false;
    };
  }, [
    accessToken,
    caseInitiatedFrom,
    caseInitiatedTo,
    caseSearch,
    caseSummaryRefresh,
    id,
    tab,
  ]);
  useEffect(() => {
    if (tab !== 'reports') return undefined;
    const timer = window.setTimeout(() => {
      void loadReports();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadReports, tab]);
  useEffect(() => {
    if (tab !== 'invoices') return undefined;
    const timer = window.setTimeout(() => {
      void loadInvoices();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadInvoices, tab]);

  const downloadReport = async (item: BGVCase) => {
    setRecordAction(`report-${item.id}`);
    setReportsError(null);
    try {
      const blob = await downloadBGVReport(item.id, accessToken);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download =
        `${item.caseNumber}_${item.candidate ? `${item.candidate.firstName}_${item.candidate.lastName}` : 'Candidate'}_BGV_FinalReport.pdf`.replace(
          /\s+/g,
          '_',
        );
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setReportsError(err instanceof BGVApiError ? err.message : 'Could not download this report.');
    } finally {
      setRecordAction(null);
    }
  };

  const downloadInvoice = async (invoice: Invoice) => {
    setRecordAction(`invoice-${invoice.id}`);
    setInvoicesError(null);
    try {
      const blob = await downloadInvoicePdf(invoice.id, accessToken);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `${invoice.invoiceNumber}.pdf`;
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setInvoicesError(
        err instanceof InvoiceApiError ? err.message : 'Could not download this invoice.',
      );
    } finally {
      setRecordAction(null);
    }
  };

  const handleToggleStatus = async () => {
    if (!client || !statusTarget) return;
    setTogglingStatus(true);
    try {
      const updated =
        statusTarget === 'ACTIVE'
          ? await activateClient(client.id, accessToken)
          : await inactivateClient(client.id, accessToken);
      setClient(updated);
    } finally {
      setStatusTarget(null);
      setTogglingStatus(false);
    }
  };

  const handleUpdateClient = async (values: ClientFormValues, logoFile: File | null) => {
    if (!client) return;
    setEditSubmitting(true);
    setEditError(null);
    const payload = new FormData();
    Object.entries({
      clientCode: values.clientCode.trim(),
      name: values.name.trim(),
      website: values.website.trim(),
      industry: values.industry.trim(),
      contactName: values.contactName.trim(),
      contactEmail: values.contactEmail.trim(),
      contactPhone: values.contactPhone.trim(),
      supportEmail: values.supportEmail.trim(),
      supportPhone: values.supportPhone.trim(),
      gstNumber: values.gstNumber.trim(),
      panNumber: values.panNumber.trim(),
      addressLine1: values.addressLine1.trim(),
      addressLine2: values.addressLine2.trim(),
      city: values.city.trim(),
      state: values.state.trim(),
      country: values.country.trim(),
      postalCode: values.postalCode.trim(),
      status: client.status,
    }).forEach(([key, value]) => payload.append(key, value));
    if (logoFile) payload.append('logo', logoFile);

    try {
      const updated = await updateClient(client.id, payload, accessToken);
      setClient(updated);
      setEditOpen(false);
    } catch (err) {
      setEditError(
        err instanceof ClientApiError ? err.message : 'Could not update client details.',
      );
    } finally {
      setEditSubmitting(false);
    }
  };

  const handleCreateCandidate = async (values: CandidateFormValues, inviteByEmail = false) => {
    if (!client) return;
    setCandidateSubmitting(true);
    try {
      const created = await createCandidate(
        {
          clientId: client.id,
          subclientId: values.subclientId || undefined,
          fullName: values.fullName.trim(),
          firstName: values.firstName.trim(),
          middleName: values.middleName.trim() || null,
          lastName: values.lastName.trim(),
          email: values.email.trim() || undefined,
          phone: values.phone.trim() || undefined,
          dateOfBirth: values.dateOfBirth || undefined,
          gender: values.gender || undefined,
          aadhaarNumber: values.aadhaarNumber || undefined,
          panNumber: values.panNumber || undefined,
          uanNumber: values.uanNumber || undefined,
          passportNumber: values.passportNumber || undefined,
          drivingLicenseNumber: values.drivingLicenseNumber || undefined,
          voterIdNumber: values.voterIdNumber || undefined,
          currentAddress: values.currentAddress || undefined,
          permanentAddress: values.permanentAddress || undefined,
        },
        accessToken,
      );
      setCandidateModalOpen(false);
      await loadCandidates();
      setCandidateSummaryRefresh((value) => value + 1);
      if (inviteByEmail) {
        try {
          const invitation = await sendCandidatePortalLink(created.id, accessToken);
          setCandidateCreateMessage(
            invitation.emailSent
              ? `Candidate added and portal invitation sent to ${created.email}.`
              : 'Candidate added, but the invitation email could not be delivered.',
          );
        } catch (inviteError) {
          setCandidateCreateMessage(
            `Candidate added, but the invitation failed: ${inviteError instanceof Error ? inviteError.message : 'Please try again from the candidate profile.'}`,
          );
        }
      } else {
        setCandidateCreateMessage('Candidate added.');
      }
    } catch (err) {
      setCandidateCreateMessage(
        err instanceof CandidateApiError ? err.message : 'Could not add candidate.',
      );
    } finally {
      setCandidateSubmitting(false);
    }
  };

  const openSubclientEditor = (subclient?: Client) => {
    setSubclientEditingId(subclient?.id || null);
    setSubclientDraft({
      ...emptySubclientDraft(),
      name: subclient?.name || '',
      clientCode:
        subclient?.clientCode ||
        `${client?.clientCode || 'CLIENT'}-SUB-${String(subclients.length + 1).padStart(3, '0')}`,
      industry: subclient?.industry || '',
      contactName: subclient?.contactName || '',
      contactEmail: subclient?.contactEmail || '',
      contactPhone: subclient?.contactPhone || '',
      supportEmail: subclient?.supportEmail || '',
      supportPhone: subclient?.supportPhone || '',
      gstNumber: subclient?.gstNumber || '',
      panNumber: subclient?.panNumber || '',
      addressLine1: subclient?.addressLine1 || '',
      addressLine2: subclient?.addressLine2 || '',
      city: subclient?.city || '',
      state: subclient?.state || '',
      country: subclient?.country || '',
      postalCode: subclient?.postalCode || '',
      status: subclient?.status || 'ACTIVE',
      serviceRates: (subclient?.serviceRates || []).map((entry) => ({
        checkType: entry.checkType as VerificationType,
      })),
      packageRate:
        subclient?.packageRate === null || subclient?.packageRate === undefined
          ? ''
          : String(subclient.packageRate),
    });
    setSubclientsError(null);
    setSubclientEditorOpen(true);
  };

  const saveSubclient = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!client) return;
    if (!subclientDraft.serviceRates.length) {
      setSubclientsError('Select at least one background check for the package.');
      return;
    }
    const packageRate = Number(subclientDraft.packageRate);
    if (
      subclientDraft.packageRate === '' ||
      !Number.isFinite(packageRate) ||
      packageRate < 0 ||
      packageRate > 100000000
    ) {
      setSubclientsError('Enter a valid package rate between ₹0 and ₹100,000,000.');
      return;
    }
    const payload = {
      name: subclientDraft.name.trim(),
      clientCode: subclientDraft.clientCode.trim(),
      industry: subclientDraft.industry.trim(),
      contactName: subclientDraft.contactName.trim(),
      contactEmail: subclientDraft.contactEmail.trim(),
      contactPhone: subclientDraft.contactPhone.trim(),
      supportEmail: subclientDraft.supportEmail.trim(),
      supportPhone: subclientDraft.supportPhone.trim(),
      gstNumber: subclientDraft.gstNumber.trim(),
      panNumber: subclientDraft.panNumber.trim(),
      addressLine1: subclientDraft.addressLine1.trim(),
      addressLine2: subclientDraft.addressLine2.trim(),
      city: subclientDraft.city.trim(),
      state: subclientDraft.state.trim(),
      country: subclientDraft.country.trim(),
      postalCode: subclientDraft.postalCode.trim(),
      status: subclientDraft.status,
      serviceRates: subclientDraft.serviceRates.map((entry) => ({
        checkType: entry.checkType,
        rate: 0,
      })),
      packageRate,
    };
    setSubclientSaving(true);
    setSubclientsError(null);
    setSubclientsMessage(null);
    try {
      if (subclientEditingId)
        await updateSubclient(client.id, subclientEditingId, payload, accessToken);
      else await createSubclient(client.id, payload, accessToken);
      await loadSubclients();
      setSubclientEditorOpen(false);
      setSubclientsMessage(subclientEditingId ? 'Subclient updated.' : 'Subclient created.');
    } catch (err) {
      setSubclientsError(
        err instanceof ClientApiError ? err.message : 'Could not save the subclient.',
      );
    } finally {
      setSubclientSaving(false);
    }
  };

  const deactivateSubclient = async (subclient: Client) => {
    if (
      !client ||
      !window.confirm(
        `Deactivate ${subclient.name}? Existing candidate and case records will be preserved.`,
      )
    )
      return;
    setSubclientsError(null);
    setSubclientsMessage(null);
    try {
      await deleteSubclient(client.id, subclient.id, accessToken);
      if (subclientFilter === subclient.id) setSubclientFilter('');
      await loadSubclients();
      setSubclientsMessage(`${subclient.name} deactivated.`);
    } catch (err) {
      setSubclientsError(
        err instanceof ClientApiError ? err.message : 'Could not deactivate the subclient.',
      );
    }
  };

  if (loading)
    return (
      <div className="max-w-6xl mx-auto py-16 text-center text-[13px] text-[var(--muted)]">
        Loading client…
      </div>
    );

  if (error || !client) {
    return (
      <div className="max-w-6xl mx-auto py-16 text-center">
        <p className="text-[13px] text-[#FF6B6B] mb-3">{error || 'Client not found.'}</p>
        <button
          onClick={() => router.push('/company/clients')}
          className="text-[13px] text-[var(--primary)] underline"
        >
          Back to clients
        </button>
      </div>
    );
  }

  const clientCheckGroups = getClientCheckGroups(checkTypes, clientDefaultChecks);

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <button
        onClick={() => router.push('/company/clients')}
        className="inline-flex items-center gap-1.5 text-[13px] text-[var(--muted)] hover:text-[var(--foreground)]"
      >
        <ArrowLeft size={14} /> Back to clients
      </button>

      <div className="overflow-hidden rounded-2xl border border-l-4 border-[var(--border)] border-l-[var(--primary)] bg-[var(--surface)]">
        <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-start sm:justify-between sm:p-6">
          <div className="flex items-center gap-4">
            {client.logoUrl ? (
              <img
                src={client.logoUrl}
                alt={`${client.name} logo`}
                className="h-20 w-28 shrink-0 rounded-xl border border-[var(--border)] bg-white p-2 object-contain"
              />
            ) : (
              <div className="flex h-20 w-28 shrink-0 items-center justify-center rounded-xl bg-[var(--primary)]/15 text-[15px] font-semibold text-[var(--primary)]">
                {initials(client.name)}
              </div>
            )}
            <div className="min-w-0">
              <p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--primary)]">
                Client profile
              </p>
              <h1 className="truncate text-[22px] font-semibold text-[var(--foreground)]">
                {client.name}
              </h1>
              <p className="text-[12.5px] text-[var(--muted)] font-mono">
                {client.clientCode}
                {client.industry ? ` · ${client.industry}` : ''}
              </p>
              <span
                className={`inline-flex mt-1.5 items-center rounded-full px-2.5 py-1 text-[11px] font-medium ${client.status === 'ACTIVE' ? 'bg-[var(--primary)]/15 text-[var(--primary)]' : 'bg-[var(--muted)]/20 text-[var(--muted)]'}`}
              >
                {client.status}
              </span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2 self-end sm:self-auto">
            {client.website && (
              <a
                href={client.website}
                target="_blank"
                rel="noreferrer"
                aria-label="Open client website"
                title="Open website"
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border)] text-[var(--muted)] transition-colors hover:bg-[var(--surface-muted)] hover:text-[var(--foreground)]"
              >
                <Globe size={15} />
              </a>
            )}
            <button
              onClick={() => setStatusTarget(client.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE')}
              aria-label={client.status === 'ACTIVE' ? 'Deactivate client' : 'Activate client'}
              title={client.status === 'ACTIVE' ? 'Deactivate client' : 'Activate client'}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border)] text-[var(--muted)] transition-colors hover:bg-[var(--surface-muted)]"
            >
              {client.status === 'ACTIVE' ? <PowerOff size={15} /> : <Power size={15} />}
            </button>
            <button
              onClick={() => setEditOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--primary)] px-3.5 py-2.5 text-[13px] font-semibold text-[var(--primary-foreground)] transition-opacity hover:opacity-90"
            >
              <Pencil size={13} /> Edit client
            </button>
          </div>
        </div>
        <div className="grid gap-3 border-t border-[var(--border)] bg-[var(--surface-muted)]/50 px-5 py-3 sm:grid-cols-2 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5 text-[12px]">
            <Users size={14} className="shrink-0 text-[var(--primary)]" />
            <span className="shrink-0 text-[var(--muted)]">Contact</span>
            <span className="truncate font-medium">{client.contactName || 'Not provided'}</span>
          </div>
          <div className="flex min-w-0 items-center gap-2.5 text-[12px]">
            <Mail size={14} className="shrink-0 text-[var(--primary)]" />
            <span className="shrink-0 text-[var(--muted)]">Email</span>
            <span className="truncate font-medium">{client.contactEmail || 'Not provided'}</span>
          </div>
          <div className="flex min-w-0 items-center gap-2.5 text-[12px]">
            <Phone size={14} className="shrink-0 text-[var(--primary)]" />
            <span className="shrink-0 text-[var(--muted)]">Phone</span>
            <span className="truncate font-medium">{client.contactPhone || 'Not provided'}</span>
          </div>
          <div className="flex min-w-0 items-center gap-2.5 text-[12px]">
            <MapPin size={14} className="shrink-0 text-[var(--primary)]" />
            <span className="shrink-0 text-[var(--muted)]">Location</span>
            <span className="truncate font-medium">
              {[client.city, client.state, client.country].filter(Boolean).join(', ') ||
                'Not provided'}
            </span>
          </div>
        </div>
      </div>

      <div className="flex min-w-0 items-center border-b border-[var(--border)]">
        <button
          type="button"
          onClick={() => tabScrollerRef.current?.scrollBy({ left: -240, behavior: 'smooth' })}
          disabled={!canScrollTabsLeft}
          aria-label="Scroll tabs left"
          className="flex h-10 w-9 shrink-0 items-center justify-center border-r border-[var(--border)] text-[var(--muted)] transition-colors hover:bg-[var(--surface-muted)] hover:text-[var(--foreground)] disabled:invisible"
        >
          <ChevronLeft size={16} />
        </button>
        <div
          ref={tabScrollerRef}
          onScroll={updateTabScrollControls}
          role="tablist"
          aria-label="Client sections"
          className="min-w-0 flex-1 overflow-x-auto scroll-smooth [scrollbar-width:thin]"
        >
          <div className="flex w-max min-w-full items-center gap-1">
            {TABS.filter((t) =>
              t.key === 'daily-updates'
                ? canManageAccess && client?.parentClientId == null
                : t.key === 'default-checks'
                  ? canManageAccess && client?.parentClientId == null
                  : t.key === 'governance'
                    ? canReviewRetention
                    : t.key === 'client-portal'
                      ? user?.role.isCompanyAdmin === true
                      : canManageAccess ||
                        (t.key !== 'portal-access' &&
                          t.key !== 'report-branding' &&
                          t.key !== 'candidate-form'),
            ).map((t) => (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={tab === t.key}
                onClick={(event) => {
                  setTab(t.key);
                  event.currentTarget.scrollIntoView({
                    behavior: 'smooth',
                    block: 'nearest',
                    inline: 'nearest',
                  });
                }}
                className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-4 py-2.5 text-[13px] font-medium transition-colors ${
                  tab === t.key
                    ? 'border-[var(--primary)] text-[var(--foreground)]'
                    : 'border-transparent text-[var(--muted)] hover:text-[var(--foreground)]'
                }`}
              >
                <t.icon size={14} />
                {t.label}
                {t.key === 'candidates' && candidatesMeta.total > 0 && (
                  <span className="rounded-full bg-[var(--surface-muted)] px-1.5 py-0.5 text-[10px]">
                    {candidatesMeta.total}
                  </span>
                )}
                {t.key === 'cases' && casesTotal > 0 && (
                  <span className="rounded-full bg-[var(--surface-muted)] px-1.5 py-0.5 text-[10px]">
                    {casesTotal}
                  </span>
                )}
                {t.key === 'reports' && reportsTotal > 0 && (
                  <span className="rounded-full bg-[var(--surface-muted)] px-1.5 py-0.5 text-[10px]">
                    {reportsTotal}
                  </span>
                )}
                {t.key === 'invoices' && invoicesTotal > 0 && (
                  <span className="rounded-full bg-[var(--surface-muted)] px-1.5 py-0.5 text-[10px]">
                    {invoicesTotal}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>
        <button
          type="button"
          onClick={() => tabScrollerRef.current?.scrollBy({ left: 240, behavior: 'smooth' })}
          disabled={!canScrollTabsRight}
          aria-label="Scroll tabs right"
          className="flex h-10 w-9 shrink-0 items-center justify-center border-l border-[var(--border)] text-[var(--muted)] transition-colors hover:bg-[var(--surface-muted)] hover:text-[var(--foreground)] disabled:invisible"
        >
          <ChevronRight size={16} />
        </button>
      </div>

      {tab === 'overview' && (
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
          <h3 className="text-[13px] font-semibold text-[var(--foreground)]">Client profile</h3>
          <dl className="mt-4 grid gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <dt className="text-[11px] uppercase tracking-wide text-[var(--muted)]">
                Client code
              </dt>
              <dd className="mt-1 text-[13px]">{client.clientCode}</dd>
            </div>
            <div>
              <dt className="text-[11px] uppercase tracking-wide text-[var(--muted)]">Industry</dt>
              <dd className="mt-1 text-[13px]">{client.industry || '—'}</dd>
            </div>
            <div>
              <dt className="text-[11px] uppercase tracking-wide text-[var(--muted)]">Website</dt>
              <dd className="mt-1 truncate text-[13px]">{client.website || '—'}</dd>
            </div>
            <div>
              <dt className="text-[11px] uppercase tracking-wide text-[var(--muted)]">Status</dt>
              <dd className="mt-1 text-[13px]">{client.status}</dd>
            </div>
            <div>
              <dt className="text-[11px] uppercase tracking-wide text-[var(--muted)]">
                Client since
              </dt>
              <dd className="mt-1 text-[13px]">
                {new Date(client.createdAt).toLocaleDateString()}
              </dd>
            </div>
          </dl>
        </section>
      )}

      {tab === 'analytics' && <ClientAnalyticsPanel client={client} />}

      {tab === 'billing' && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
            <h3 className="text-[13px] font-semibold text-[var(--foreground)]">Billing contact</h3>
            <dl className="mt-4 space-y-3 text-[13px]">
              <div>
                <dt className="text-[11px] text-[var(--muted)]">Contact person</dt>
                <dd className="mt-0.5">{client.contactName || 'Not provided'}</dd>
              </div>
              <div>
                <dt className="text-[11px] text-[var(--muted)]">Billing email</dt>
                <dd className="mt-0.5 break-all">{client.contactEmail || 'Not provided'}</dd>
              </div>
              <div>
                <dt className="text-[11px] text-[var(--muted)]">Phone</dt>
                <dd className="mt-0.5">{client.contactPhone || 'Not provided'}</dd>
              </div>
            </dl>
          </section>
          <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
            <h3 className="text-[13px] font-semibold text-[var(--foreground)]">Billing address</h3>
            <div className="mt-4 flex items-start gap-2 text-[13px] leading-5 text-[var(--muted)]">
              <MapPin size={14} className="mt-0.5 shrink-0" />
              <address className="not-italic">
                {[
                  client.addressLine1,
                  client.addressLine2,
                  client.city,
                  client.state,
                  client.postalCode,
                  client.country,
                ]
                  .filter(Boolean)
                  .join(', ') || 'Not provided'}
              </address>
            </div>
            <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-[var(--border)] pt-3 text-[13px]">
              <div>
                <dt className="text-[11px] text-[var(--muted)]">State</dt>
                <dd className="mt-0.5">{client.state || 'Not provided'}</dd>
              </div>
              <div>
                <dt className="text-[11px] text-[var(--muted)]">Postal code</dt>
                <dd className="mt-0.5">{client.postalCode || 'Not provided'}</dd>
              </div>
              <div>
                <dt className="text-[11px] text-[var(--muted)]">Country</dt>
                <dd className="mt-0.5">{client.country || 'Not provided'}</dd>
              </div>
            </dl>
          </section>
          <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:col-span-2">
            <h3 className="text-[13px] font-semibold text-[var(--foreground)]">Tax identifiers</h3>
            <dl className="mt-4 grid gap-4 sm:grid-cols-2 text-[13px]">
              <div>
                <dt className="text-[11px] text-[var(--muted)]">GSTIN</dt>
                <dd className="mt-0.5 font-medium">{client.gstNumber || 'Not provided'}</dd>
              </div>
              <div>
                <dt className="text-[11px] text-[var(--muted)]">PAN</dt>
                <dd className="mt-0.5 font-medium">{client.panNumber || 'Not provided'}</dd>
              </div>
            </dl>
          </section>
        </div>
      )}

      {tab === 'subclients' && (
        <section className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-sm">
          <div className="flex flex-col gap-4 border-b border-[var(--border)] bg-gradient-to-r from-[var(--primary)]/10 via-[var(--surface)] to-[var(--surface)] px-5 py-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--primary)]/10 text-[var(--primary)]">
                <Building2 size={19} />
              </span>
              <div>
                <h2 className="text-[15px] font-semibold">Subclients</h2>
                <p className="mt-0.5 text-[12px] text-[var(--muted)]">
                  Manage business units, contacts, enabled checks and per-check rates under{' '}
                  {client.name}.
                </p>
              </div>
            </div>
            {canManageAccess && (
              <button
                type="button"
                onClick={() => openSubclientEditor()}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-[var(--primary)] px-4 py-2.5 text-[12px] font-semibold text-[var(--primary-foreground)]"
              >
                <Plus size={15} />
                Add subclient
              </button>
            )}
          </div>
          {subclientsError && !subclientEditorOpen && (
            <p
              role="alert"
              className="border-b border-rose-500/20 bg-rose-500/5 px-5 py-3 text-[12px] text-rose-700"
            >
              {subclientsError}
            </p>
          )}
          {subclientsMessage && (
            <p
              role="status"
              className="border-b border-emerald-500/20 bg-emerald-500/5 px-5 py-3 text-[12px] text-emerald-700"
            >
              {subclientsMessage}
            </p>
          )}
          {subclientsLoading ? (
            <div className="px-5 py-14 text-center text-[12px] text-[var(--muted)]">
              Loading subclients…
            </div>
          ) : subclients.length === 0 ? (
            <div className="px-5 py-16 text-center">
              <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--primary)]/10 text-[var(--primary)]">
                <Building2 size={21} />
              </span>
              <p className="mt-3 text-[13px] font-semibold">No subclients yet</p>
              <p className="mt-1 text-[12px] text-[var(--muted)]">
                Add a subclient to organize candidates and configure package checks and rates.
              </p>
            </div>
          ) : (
            <div className="grid gap-4 p-4 sm:p-5 lg:grid-cols-2">
              {subclients.map((subclient) => (
                <article
                  key={subclient.id}
                  className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]"
                >
                  <div className="flex items-start justify-between gap-3 border-b border-[var(--border)] bg-[var(--surface-muted)]/50 p-4">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[var(--primary)]/10 text-[var(--primary)]">
                        <Building2 size={17} />
                      </span>
                      <div className="min-w-0">
                        <h3 className="truncate text-[13px] font-semibold">{subclient.name}</h3>
                        <p className="mt-0.5 truncate font-mono text-[10px] text-[var(--muted)]">
                          {subclient.clientCode}
                          {subclient.industry ? ` · ${subclient.industry}` : ''}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-semibold ${subclient.status === 'ACTIVE' ? 'bg-emerald-500/10 text-emerald-700' : 'bg-slate-500/10 text-slate-600'}`}
                    >
                      {subclient.status}
                    </span>
                  </div>
                  <div className="grid gap-x-4 gap-y-2 p-4 text-[11px] sm:grid-cols-2">
                    <p className="truncate">
                      <span className="text-[var(--muted)]">Contact: </span>
                      {subclient.contactName || 'Not provided'}
                    </p>
                    <p className="truncate">
                      <span className="text-[var(--muted)]">Email: </span>
                      {subclient.contactEmail || 'Not provided'}
                    </p>
                    <p className="truncate">
                      <span className="text-[var(--muted)]">Phone: </span>
                      {subclient.contactPhone || 'Not provided'}
                    </p>
                    <p className="truncate">
                      <span className="text-[var(--muted)]">GSTIN: </span>
                      {subclient.gstNumber || 'Not provided'}
                    </p>
                    <p className="truncate sm:col-span-2">
                      <span className="text-[var(--muted)]">Address: </span>
                      {[
                        subclient.addressLine1,
                        subclient.addressLine2,
                        subclient.city,
                        subclient.state,
                        subclient.postalCode,
                        subclient.country,
                      ]
                        .filter(Boolean)
                        .join(', ') || 'Not provided'}
                    </p>
                  </div>
                  <div className="border-t border-[var(--border)] px-4 py-3">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <h4 className="text-[10px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                        Package checks
                      </h4>
                      <span className="text-[10px] text-[var(--muted)]">
                        {subclient.candidateCount || 0} candidates
                      </span>
                    </div>
                    {(subclient.serviceRates || []).length ? (
                      <div className="flex flex-wrap gap-1.5">
                        {(subclient.serviceRates || []).map((rate) => (
                          <span
                            key={rate.checkType}
                            className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] px-2 py-1 text-[10px]"
                          >
                            <Check size={11} className="text-emerald-600" />
                            {checkTypes.find((option) => option.type === rate.checkType)?.label ||
                              rate.checkType.replaceAll('_', ' ')}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <p className="text-[11px] text-amber-700">No checks configured</p>
                    )}
                    <p className="mt-2 text-[11px] font-semibold">
                      Package rate per candidate:{' '}
                      {subclient.packageRate == null
                        ? 'Not set'
                        : currencyLabel(subclient.packageRate, 'INR')}
                    </p>
                  </div>
                  {canManageAccess && (
                    <div className="flex justify-end gap-2 border-t border-[var(--border)] p-3">
                      <button
                        type="button"
                        onClick={() => openSubclientEditor(subclient)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] px-3 py-2 text-[11px] font-semibold hover:bg-[var(--surface-muted)]"
                      >
                        <Pencil size={12} />
                        Edit
                      </button>
                      {subclient.status === 'ACTIVE' && (
                        <button
                          type="button"
                          onClick={() => void deactivateSubclient(subclient)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/20 px-3 py-2 text-[11px] font-semibold text-rose-700 hover:bg-rose-500/5"
                        >
                          <PowerOff size={12} />
                          Deactivate
                        </button>
                      )}
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {tab === 'governance' && (
        <section className="space-y-5 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6">
          <div className="max-w-3xl">
            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--primary)]">
              Data governance
            </p>
            <h2 className="mt-1 text-[18px] font-semibold">Retention and service levels</h2>
            <p className="mt-1 text-[12px] leading-5 text-[var(--muted)]">
              Policies are opt-in per client. Retention expiry creates a review item; it never
              deletes candidate data automatically. Approved anonymization preserves consent,
              case, report, and audit records while removing candidate identifiers and uploaded
              documents.
            </p>
          </div>
          <div className="grid gap-4 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/40 p-4 sm:grid-cols-2">
            <label className="text-[11px] font-medium text-[var(--muted)]">
              Retain candidate data for (days)
              <input
                type="number"
                min={0}
                max={36500}
                step={1}
                value={retentionDays}
                disabled={!canManageAccess || governanceSaving}
                onChange={(event) => setRetentionDays(event.target.value)}
                className="mt-1.5 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-[13px] text-[var(--foreground)]"
              />
              <span className="mt-1 block font-normal">
                Set to 0 to leave retention unconfigured and create no expiry reviews.
              </span>
            </label>
            <label className="text-[11px] font-medium text-[var(--muted)]">
              Start retention from
              <select
                value={retentionStartEvent}
                disabled={!canManageAccess || governanceSaving}
                onChange={(event) =>
                  setRetentionStartEvent(
                    event.target.value as 'candidate_created' | 'case_created' | 'case_completed',
                  )
                }
                className="mt-1.5 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-[13px] text-[var(--foreground)]"
              >
                <option value="case_completed">BGV case completion</option>
                <option value="case_created">BGV case creation</option>
                <option value="candidate_created">Candidate record creation</option>
              </select>
              <span className="mt-1 block font-normal">
                Cases not yet completed do not enter review when completion is selected.
              </span>
            </label>
            <label className="text-[11px] font-medium text-[var(--muted)] sm:col-span-2">
              Target completion time (business days)
              <input
                type="number"
                min={0}
                max={365}
                step={1}
                value={slaBusinessDays}
                disabled={!canManageAccess || governanceSaving}
                onChange={(event) => setSlaBusinessDays(event.target.value)}
                className="mt-1.5 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-[13px] text-[var(--foreground)] sm:max-w-xs"
              />
              <span className="mt-1 block font-normal">
                The clock starts when a case is initiated, counts Monday–Friday (holidays are not
                excluded), and pauses while the case is awaiting candidate consent or on hold.
                Set to 0 for no SLA.
              </span>
            </label>
          </div>
          {governanceError && (
            <p role="alert" className="text-[12px] text-[#FF6B6B]">
              {governanceError}
            </p>
          )}
          {governanceSaved && (
            <p role="status" className="text-[12px] text-emerald-700">
              Governance policy saved.
            </p>
          )}
          <button
            type="button"
            onClick={() => void saveGovernanceSettings()}
            disabled={!canManageAccess || governanceSaving}
            className="rounded-lg bg-[var(--primary)] px-4 py-2.5 text-[12px] font-semibold text-[var(--primary-foreground)] disabled:opacity-50"
          >
            {governanceSaving ? 'Saving…' : 'Save policy'}
          </button>
          <div className="border-t border-[var(--border)] pt-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-[14px] font-semibold">Expired data review</h3>
                <p className="mt-1 text-[11px] text-[var(--muted)]">
                  Eligible records are listed for review. Place a legal hold to block
                  anonymization; approved anonymization is irreversible.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void loadRetentionReview()}
                disabled={retentionReviewLoading}
                className="rounded-lg border border-[var(--border)] px-3 py-2 text-[11px] font-semibold disabled:opacity-50"
              >
                Refresh
              </button>
            </div>
            {retentionReviewError && (
              <p role="alert" className="mt-3 text-[12px] text-[#FF6B6B]">
                {retentionReviewError}
              </p>
            )}
            {retentionReviewLoading ? (
              <p className="py-8 text-center text-[12px] text-[var(--muted)]">
                Loading expired records…
              </p>
            ) : retentionReview && !retentionReview.configured ? (
              <p className="mt-4 rounded-xl bg-[var(--surface-muted)] p-4 text-[12px] text-[var(--muted)]">
                Configure a retention period above to start producing review items. No records are
                automatically deleted.
              </p>
            ) : retentionReview?.items.length ? (
              <div className="mt-4 divide-y divide-[var(--border)] overflow-hidden rounded-xl border border-[var(--border)]">
                {retentionReview.items.map((item) => (
                  <article
                    key={item.id}
                    className="flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-[12px] font-semibold">{item.fullName}</p>
                      <p className="mt-0.5 text-[10px] text-[var(--muted)]">
                        {item.candidateCode} · eligible {new Date(item.reviewAt).toLocaleDateString()}
                        {item.caseCount ? ` · ${item.caseCount} case(s)` : ''}
                      </p>
                      {item.legalHold && (
                        <p className="mt-1 text-[10px] font-semibold text-amber-700">
                          Legal hold: {item.legalHoldReason}
                        </p>
                      )}
                    </div>
                    <div className="flex shrink-0 flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => void toggleRetentionHold(item.id, item.legalHold)}
                        disabled={retentionActionId === item.id}
                        className="rounded-lg border border-[var(--border)] px-3 py-2 text-[10px] font-semibold disabled:opacity-50"
                      >
                        {item.legalHold ? 'Release hold' : 'Place legal hold'}
                      </button>
                      {canApproveRetention && (
                        <button
                          type="button"
                          onClick={() => void approveRetentionAnonymization(item.id, item.fullName)}
                          disabled={item.legalHold || retentionActionId === item.id}
                          className="rounded-lg bg-rose-600 px-3 py-2 text-[10px] font-semibold text-white disabled:opacity-40"
                        >
                          {retentionActionId === item.id ? 'Processing…' : 'Approve anonymization'}
                        </button>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              retentionReview && (
                <p className="mt-4 rounded-xl bg-[var(--surface-muted)] p-4 text-[12px] text-[var(--muted)]">
                  No expired candidate data currently needs review.
                </p>
              )
            )}
          </div>
        </section>
      )}

      {tab === 'report-branding' && (
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6">
          <div className="max-w-3xl">
            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--primary)]">
              PDF report settings
            </p>
            <h2 className="mt-1 text-[16px] font-semibold">
              Choose which identity appears on this client’s BGV reports
            </h2>
            <p className="mt-1 text-[12px] leading-5 text-[var(--muted)]">
              Company branding is enabled by default. The selected names, logos, and attachment
              layout are applied to newly generated reports; existing PDFs are not changed.
            </p>
          </div>
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            {[
              {
                company: true,
                title: 'Your company',
                name: user?.company?.name ?? 'Company name and logo',
                logo: user?.company?.logoUrl ?? null,
                enabled: client.reportShowCompanyBranding,
              },
              {
                company: false,
                title: client.name,
                name: 'Client name and logo',
                logo: client.logoUrl,
                enabled: client.reportShowClientBranding,
              },
            ].map((item) => (
              <label
                key={item.company ? 'company' : 'client'}
                className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition-colors ${item.enabled ? 'border-[var(--primary)]/50 bg-[var(--primary)]/5' : 'border-[var(--border)] hover:bg-[var(--surface-muted)]'}`}
              >
                <input
                  type="checkbox"
                  checked={item.enabled}
                  disabled={
                    !canManageAccess ||
                    reportBrandingSaving ||
                    (item.enabled &&
                      !(item.company
                        ? client.reportShowClientBranding
                        : client.reportShowCompanyBranding))
                  }
                  onChange={(event) =>
                    void saveReportBranding(
                      item.company ? event.target.checked : client.reportShowCompanyBranding,
                      item.company ? client.reportShowClientBranding : event.target.checked,
                      client.reportAttachmentsPerPage,
                    )
                  }
                  className="mt-1 accent-[var(--primary)]"
                />
                <span className="flex min-w-0 flex-1 items-center gap-3">
                  {item.logo ? (
                    <Image
                      src={item.logo}
                      alt=""
                      width={40}
                      height={40}
                      unoptimized
                      className="h-10 w-10 shrink-0 rounded-lg border border-[var(--border)] object-cover"
                    />
                  ) : item.company ? (
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[var(--surface-muted)] text-[var(--primary)]">
                      <Building2 size={19} />
                    </span>
                  ) : (
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[var(--primary)]/10 text-xs font-semibold text-[var(--primary)]">
                      {initials(client.name)}
                    </span>
                  )}
                  <span className="min-w-0">
                    <span className="block truncate text-[13px] font-semibold">{item.name}</span>
                    <span className="mt-0.5 block text-[11px] text-[var(--muted)]">
                      {item.title}
                    </span>
                  </span>
                </span>
              </label>
            ))}
          </div>
          <fieldset className="mt-5">
            <legend className="text-[13px] font-semibold">Attachments per page</legend>
            <p className="mt-1 text-[11px] leading-5 text-[var(--muted)]">
              For checks with multiple uploaded files, choose whether report attachments appear one
              or two files per page. This setting applies to newly generated reports for this
              client.
            </p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {([1, 2] as const).map((attachmentsPerPage) => (
                <label
                  key={attachmentsPerPage}
                  className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition-colors ${client.reportAttachmentsPerPage === attachmentsPerPage ? 'border-[var(--primary)]/50 bg-[var(--primary)]/5' : 'border-[var(--border)] hover:bg-[var(--surface-muted)]'}`}
                >
                  <input
                    type="radio"
                    name="attachments-per-page"
                    value={attachmentsPerPage}
                    checked={client.reportAttachmentsPerPage === attachmentsPerPage}
                    disabled={!canManageAccess || reportBrandingSaving}
                    onChange={() =>
                      void saveReportBranding(
                        client.reportShowCompanyBranding,
                        client.reportShowClientBranding,
                        attachmentsPerPage,
                      )
                    }
                    className="mt-1 accent-[var(--primary)]"
                  />
                  <span>
                    <span className="block text-[13px] font-semibold">
                      {attachmentsPerPage} {attachmentsPerPage === 1 ? 'file' : 'files'} per page
                    </span>
                    <span className="mt-0.5 block text-[11px] text-[var(--muted)]">
                      {attachmentsPerPage === 1
                        ? 'Show each attachment preview on its own page'
                        : 'Show up to two attachment previews on each page'}
                    </span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          {!client.logoUrl && (
            <p className="mt-3 text-[11px] text-[var(--muted)]">
              No client logo is set. Add one when editing the client profile to include it in
              reports.
            </p>
          )}
          <div className="mt-5 flex flex-wrap items-center gap-3 rounded-xl border border-[var(--border)] p-4">
            <label className="flex items-center gap-3 text-[12px] font-semibold">
              Client portal accent color
              <input
                type="color"
                value={clientBrandColor}
                disabled={!canManageAccess || clientBrandColorSaving}
                onChange={(event) => setClientBrandColor(event.target.value)}
                className="h-9 w-14 cursor-pointer rounded border border-[var(--border)] bg-transparent p-1 disabled:cursor-not-allowed"
              />
            </label>
            <span className="text-[11px] text-[var(--muted)]">
              This color styles the client portal and takes precedence over company branding.
            </span>
            <button
              type="button"
              onClick={() => void saveClientBrandColor()}
              disabled={!canManageAccess || clientBrandColorSaving}
              className="rounded-lg border border-[var(--border)] px-3 py-2 text-[11px] font-semibold disabled:opacity-50"
            >
              {clientBrandColorSaving ? 'Saving…' : 'Save color'}
            </button>
          </div>
          {reportBrandingError && (
            <p role="alert" className="mt-3 text-[12px] text-[#FF6B6B]">
              {reportBrandingError}
            </p>
          )}
          {reportBrandingSaved && (
            <p role="status" className="mt-3 text-[12px] text-emerald-700">
              Report branding saved.
            </p>
          )}
          {reportBrandingSaving && (
            <p role="status" className="mt-3 text-[12px] text-[var(--muted)]">
              Saving report branding…
            </p>
          )}
          <p className="mt-5 border-t border-[var(--border)] pt-4 text-[11px] leading-5 text-[var(--muted)]">
            At least one identity must remain enabled. If both are selected, the report shows both
            identities.
          </p>
        </section>
      )}

      {tab === 'daily-updates' && client.parentClientId == null && (
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6">
          <div className="max-w-3xl">
            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--primary)]">
              Client notifications
            </p>
            <h2 className="mt-1 text-[16px] font-semibold">Daily BGV status email</h2>
            <p className="mt-1 text-[12px] leading-5 text-[var(--muted)]">
              Send this client’s primary contact a daily summary of case activity from the previous
              24 hours, plus all currently open insufficiencies with candidate and check names.
              Recent activity shows candidate name, case number, check name, and current status;
              open insufficiencies also show NET TAT in business days and the check remarks as an
              effort summary. TAT excludes weekends, but not public holidays. Timestamps are
              omitted. Resolved insufficiencies are excluded. The digest never includes
              verification documents or detailed findings. Set the send time in the client’s
              timezone. Emails are skipped when there are no updates or open insufficiencies.
            </p>
          </div>
          <div className="mt-5 grid max-w-2xl gap-4 sm:grid-cols-2">
            <label className="text-[12px] font-medium text-[var(--muted)]">
              Daily send time
              <input
                type="time"
                required
                value={dailyDigestTime}
                disabled={!canManageAccess || dailyDigestScheduleSaving}
                onChange={(event) => setDailyDigestTime(event.target.value)}
                className="mt-1 block w-full rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2.5 text-[13px] text-[var(--foreground)]"
              />
            </label>
            <label className="text-[12px] font-medium text-[var(--muted)]">
              Client timezone (IANA)
              <input
                type="text"
                required
                list={`digest-timezones-${client.id}`}
                value={dailyDigestTimezone}
                disabled={!canManageAccess || dailyDigestScheduleSaving}
                onChange={(event) => setDailyDigestTimezone(event.target.value)}
                placeholder="Asia/Kolkata"
                className="mt-1 block w-full rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2.5 text-[13px] text-[var(--foreground)]"
              />
              <datalist id={`digest-timezones-${client.id}`}>
                {[
                  'Asia/Kolkata',
                  'Asia/Dubai',
                  'Asia/Singapore',
                  'Asia/Tokyo',
                  'Australia/Sydney',
                  'Europe/London',
                  'Europe/Paris',
                  'America/New_York',
                  'America/Chicago',
                  'America/Denver',
                  'America/Los_Angeles',
                  'Pacific/Auckland',
                ].map((timezone) => (
                  <option key={timezone} value={timezone} />
                ))}
              </datalist>
            </label>
          </div>
          <p className="mt-2 max-w-2xl text-[11px] leading-5 text-[var(--muted)]">
            Enter a valid IANA timezone, for example Asia/Kolkata or America/New_York. The schedule
            follows local time, including daylight-saving changes where applicable.
          </p>
          <button
            type="button"
            onClick={() => void saveDailyDigestSchedule()}
            disabled={!canManageAccess || dailyDigestScheduleSaving}
            className="mt-3 rounded-lg border border-[var(--border)] px-4 py-2 text-[12px] font-semibold disabled:opacity-50"
          >
            {dailyDigestScheduleSaving ? 'Saving schedule…' : 'Save schedule'}
          </button>
          {dailyDigestScheduleError && (
            <p role="alert" className="mt-3 text-[12px] text-rose-700">
              {dailyDigestScheduleError}
            </p>
          )}
          {dailyDigestScheduleSaved && (
            <p role="status" className="mt-3 text-[12px] text-emerald-700">
              Daily send time and timezone saved.
            </p>
          )}
          <label className="mt-5 flex max-w-2xl items-start gap-3 rounded-xl border border-[var(--border)] p-4">
            <input
              type="checkbox"
              checked={client.dailyStatusDigestEnabled}
              disabled={
                !canManageAccess ||
                dailyDigestSaving ||
                (!client.contactEmail && !client.dailyStatusDigestEnabled)
              }
              onChange={(event) => void saveDailyDigest(event.target.checked)}
              className="mt-1 accent-[var(--primary)]"
            />
            <span>
              <span className="block text-[13px] font-semibold">
                Enable daily updates for {client.name}
              </span>
              <span className="mt-1 block text-[11px] leading-5 text-[var(--muted)]">
                Recipient: {client.contactEmail || 'Add a primary contact email to enable updates.'}
              </span>
              {client.dailyStatusDigestLastSentAt && (
                <span className="mt-1 block text-[11px] text-[var(--muted)]">
                  Last email sent:{' '}
                  {new Date(client.dailyStatusDigestLastSentAt).toLocaleString('en-IN', {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                    timeZone: 'Asia/Kolkata',
                  })}{' '}
                  IST
                </span>
              )}
            </span>
          </label>
          {dailyDigestError && (
            <p role="alert" className="mt-3 text-[12px] text-rose-700">
              {dailyDigestError}
            </p>
          )}
          {dailyDigestSaved && (
            <p role="status" className="mt-3 text-[12px] text-emerald-700">
              Daily email settings saved.
            </p>
          )}
          {dailyDigestSaving && (
            <p className="mt-3 text-[12px] text-[var(--muted)]">Saving daily email settings…</p>
          )}
          {!client.contactEmail && (
            <p className="mt-3 text-[11px] text-amber-700">
              Add the client’s primary contact email in the client profile before enabling this
              feature.
            </p>
          )}
        </section>
      )}

      {tab === 'candidate-form' && (
        <section className="space-y-5 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="max-w-3xl">
              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--primary)]">
                Candidate intake
              </p>
              <h2 className="mt-1 text-[16px] font-semibold">Simple, client-specific candidate form</h2>
              <p className="mt-1 text-[12px] leading-5 text-[var(--muted)]">
                Choose a published form for each check, then include only the fields and uploads this
                client needs. Candidates complete one form and upload documents together at the end.
              </p>
            </div>
            <div className="flex items-center gap-2">
              {candidateFormSaved && <span role="status" className="text-[11px] text-emerald-700">Saved</span>}
              <button
                type="button"
                onClick={() => void saveCandidateForm()}
                disabled={!canManageAccess || candidateFormSaving}
                className="rounded-lg bg-[var(--primary)] px-4 py-2.5 text-[11px] font-semibold text-[var(--primary-foreground)] disabled:opacity-50"
              >
                {candidateFormSaving ? 'Saving…' : 'Save form'}
              </button>
            </div>
          </div>
          {candidateFormError && (
            <p role="alert" className="rounded-lg border border-rose-500/25 bg-rose-500/10 px-4 py-3 text-[12px] text-rose-600">
              {candidateFormError}
            </p>
          )}
          <div className="grid gap-4 rounded-xl border border-[var(--border)] p-4 md:grid-cols-2">
            <label htmlFor="candidate-form-target" className="text-[12px] font-semibold">
              Settings apply to
              <select
                id="candidate-form-target"
                value={candidateFormTargetId}
                onChange={(event) => {
                  const targetId = event.target.value;
                  setCandidateFormTargetId(targetId);
                  const target = targetId ? subclients.find((item) => item.id === targetId) : client;
                  setCandidateFormConfig(
                    syncEducationFieldOptionsFromDynamic(
                      target?.candidateFormConfig ?? DEFAULT_CANDIDATE_FORM_CONFIG,
                    ),
                  );
                  setEducationOptionDrafts({});
                  setCandidateFormSaved(false);
                  setCandidateFormError(null);
                }}
                disabled={!canManageAccess || candidateFormSaving || subclientsLoading}
                className="mt-2 block w-full rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-[12px]"
              >
                <option value="">Parent client: {client.name}</option>
                {subclients.map((subclient) => (
                  <option key={subclient.id} value={subclient.id}>Subclient: {subclient.name}</option>
                ))}
              </select>
            </label>
            <label htmlFor="candidate-link-validity" className="text-[12px] font-semibold">
              Candidate portal link validity
              <select
                id="candidate-link-validity"
                value={candidateFormConfig.invitationExpiryDays}
                onChange={(event) => {
                  setCandidateFormSaved(false);
                  setCandidateFormConfig((current) => ({
                    ...current,
                    invitationExpiryDays: Number(event.target.value),
                  }));
                }}
                disabled={!canManageAccess || candidateFormSaving}
                className="mt-2 block w-full max-w-xs rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-[12px]"
              >
                {Array.from({ length: 30 }, (_, index) => index + 1).map((days) => (
                  <option key={days} value={days}>{days} {days === 1 ? 'day' : 'days'}</option>
                ))}
              </select>
            </label>
          </div>
          <section className="mt-5 rounded-xl border border-[var(--border)] p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-[13px] font-semibold">BGV forms</h3>
                <p className="mt-1 text-[11px] leading-5 text-[var(--muted)]">
                  Choose whether this client’s BGV forms tab is available in the candidate portal.
                  Manage the uploaded BGV templates here.
                </p>
              </div>
              <label className="flex cursor-pointer items-center gap-2 text-[11px] font-medium">
                <input
                  type="checkbox"
                  checked={candidateFormConfig.sections.bgv.enabled}
                  onChange={(event) =>
                    updateCandidateFormSection('bgv', event.target.checked)
                  }
                  disabled={!canManageAccess || candidateFormSaving}
                  className="accent-[var(--primary)]"
                />
                Show BGV forms tab in candidate portal
              </label>
            </div>
            {candidateFormConfig.customForms.some((form) => form.category === 'BGV') ? (
              <div className="mt-3 space-y-2">
                {candidateFormConfig.customForms
                  .filter((form) => form.category === 'BGV')
                  .map((form) => (
                    <div
                      key={form.id}
                      className="flex flex-wrap items-center gap-3 rounded-lg border border-[var(--border)] p-3"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[12px] font-semibold">
                          {form.name}
                          {form.required && (
                            <span className="ml-1 text-red-600" aria-hidden="true">
                              *
                            </span>
                          )}
                        </span>
                        <span className="block text-[10px] text-[var(--muted)]">
                          {form.fileName} ·{' '}
                          {!candidateFormConfig.sections.bgv.enabled
                            ? 'Hidden by BGV tab setting'
                            : form.enabled
                              ? 'Available to candidates'
                              : 'Not sent'}
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() => void viewCandidateTemplate(form.id)}
                        disabled={!canManageAccess || candidateTemplateViewing === form.id}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--primary)] disabled:opacity-50"
                      >
                        <Eye size={14} />
                        {candidateTemplateViewing === form.id ? 'Opening…' : 'Preview'}
                      </button>
                      <button
                        type="button"
                        onClick={() => startCandidateTemplateEdit(form)}
                        disabled={!canManageAccess || candidateFormSaving}
                        aria-label={`Replace ${form.name}`}
                        className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] px-2 py-1 text-[11px] font-medium text-[var(--foreground)] hover:border-[var(--primary)] disabled:opacity-50"
                      >
                        <Pencil size={13} />
                        Replace
                      </button>
                      <label className="flex items-center gap-1.5 text-[11px]">
                        <input
                          type="checkbox"
                          checked={form.enabled}
                          onChange={(event) =>
                            updateCustomForm(form.id, 'enabled', event.target.checked)
                          }
                          disabled={!canManageAccess || candidateFormSaving}
                          className="accent-[var(--primary)]"
                        />
                        Send to candidate
                      </label>
                      <label
                        className={`flex items-center gap-1.5 text-[11px] ${!form.enabled ? 'opacity-50' : ''}`}
                      >
                        <input
                          type="checkbox"
                          checked={form.required}
                          onChange={(event) =>
                            updateCustomForm(form.id, 'required', event.target.checked)
                          }
                          disabled={!canManageAccess || candidateFormSaving || !form.enabled}
                          className="accent-[var(--primary)]"
                        />
                        Required
                      </label>
                      <button
                        type="button"
                        onClick={() => void deleteCandidateTemplate(form.id)}
                        disabled={!canManageAccess || candidateFormSaving}
                        aria-label={`Delete ${form.name}`}
                        className="rounded-md p-1.5 text-red-600 hover:bg-red-50 disabled:opacity-50"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  ))}
              </div>
            ) : (
              <>
                <p className="mt-3 rounded-lg border border-dashed border-[var(--border)] p-3 text-[11px] text-[var(--muted)]">
                  No BGV template is saved for the selected client or subclient. If it was uploaded
                  for a subclient, select that subclient in “Settings apply to” above.
                </p>
                <form onSubmit={uploadBgvTemplate} className="mt-3 grid gap-3 sm:grid-cols-2">
                  <label className="text-[11px] font-medium">
                    Form name
                    <input
                      required
                      maxLength={100}
                      value={bgvTemplateName}
                      onChange={(event) => setBgvTemplateName(event.target.value)}
                      placeholder="Background verification form"
                      disabled={!canManageAccess || candidateFormSaving}
                      className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-[12px]"
                    />
                  </label>
                  <label className="text-[11px] font-medium">
                    Template file (PDF, DOC, DOCX)
                    <input
                      ref={bgvTemplateFileRef}
                      required
                      type="file"
                      accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.ms-word,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                      onChange={(event) => setBgvTemplateFile(event.target.files?.[0] ?? null)}
                      disabled={!canManageAccess || candidateFormSaving}
                      className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-[12px]"
                    />
                  </label>
                  <label className="flex items-center gap-2 text-[11px] sm:col-span-2">
                    <input
                      type="checkbox"
                      checked={bgvTemplateRequired}
                      onChange={(event) => setBgvTemplateRequired(event.target.checked)}
                      disabled={!canManageAccess || candidateFormSaving}
                      className="accent-[var(--primary)]"
                    />
                    Candidate must upload the completed form
                  </label>
                  <button
                    type="submit"
                    disabled={!canManageAccess || candidateFormSaving || !bgvTemplateFile}
                    className="rounded-lg bg-[var(--primary)] px-4 py-2.5 text-[12px] font-semibold text-[var(--primary-foreground)] disabled:opacity-50 sm:col-span-2"
                  >
                    {candidateFormSaving ? 'Uploading…' : 'Upload BGV template'}
                  </button>
                </form>
              </>
            )}
          </section>
          <section className="mt-5 rounded-xl border border-[var(--border)] p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-[13px] font-semibold">Police verification forms</h3>
                <p className="mt-1 text-[11px] leading-5 text-[var(--muted)]">
                  Choose whether uploaded police verification forms are available in the candidate
                  portal. Mark each form required or optional.
                </p>
                <p className="mt-1 text-[10px] leading-4 text-[var(--muted)]">
                  Police address fields are configured separately below under “Choose what
                  candidates need to provide.”
                </p>
              </div>
              <label className="flex cursor-pointer items-center gap-2 text-[11px] font-medium">
                <input
                  type="checkbox"
                  checked={candidateFormConfig.sections.policeVerification.enabled}
                  onChange={(event) =>
                    updateCandidateFormSection('policeVerification', event.target.checked)
                  }
                  disabled={!canManageAccess || candidateFormSaving}
                  className="accent-[var(--primary)]"
                />
                Show police verification forms in candidate portal
              </label>
            </div>
            {candidateFormConfig.customForms.some(
              (form) => form.category === 'POLICE_VERIFICATION',
            ) ? (
              <div className="mt-3 space-y-2">
                {candidateFormConfig.customForms
                  .filter((form) => form.category === 'POLICE_VERIFICATION')
                  .map((form) => (
                    <div
                      key={form.id}
                      className="flex flex-wrap items-center gap-3 rounded-lg border border-[var(--border)] p-3"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[12px] font-semibold">
                          {form.name}
                          {form.required && (
                            <span className="ml-1 text-red-600" aria-hidden="true">
                              *
                            </span>
                          )}
                        </span>
                        <span className="block text-[10px] text-[var(--muted)]">
                          {form.fileName} ·{' '}
                          {!candidateFormConfig.sections.policeVerification.enabled
                            ? 'Hidden by police verification tab setting'
                            : form.enabled
                              ? 'Available to candidates'
                              : 'Not sent'}
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() => void viewCandidateTemplate(form.id)}
                        disabled={!canManageAccess || candidateTemplateViewing === form.id}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--primary)] disabled:opacity-50"
                      >
                        <Eye size={14} />
                        {candidateTemplateViewing === form.id ? 'Opening…' : 'Preview'}
                      </button>
                      <button
                        type="button"
                        onClick={() => startCandidateTemplateEdit(form)}
                        disabled={!canManageAccess || candidateFormSaving}
                        aria-label={`Replace ${form.name}`}
                        className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] px-2 py-1 text-[11px] font-medium text-[var(--foreground)] hover:border-[var(--primary)] disabled:opacity-50"
                      >
                        <Pencil size={13} />
                        Replace
                      </button>
                      <label className="flex items-center gap-1.5 text-[11px]">
                        <input
                          type="checkbox"
                          checked={form.enabled}
                          onChange={(event) =>
                            updateCustomForm(form.id, 'enabled', event.target.checked)
                          }
                          disabled={!canManageAccess || candidateFormSaving}
                          className="accent-[var(--primary)]"
                        />
                        Send to candidate
                      </label>
                      <label
                        className={`flex items-center gap-1.5 text-[11px] ${!form.enabled ? 'opacity-50' : ''}`}
                      >
                        <input
                          type="checkbox"
                          checked={form.required}
                          onChange={(event) =>
                            updateCustomForm(form.id, 'required', event.target.checked)
                          }
                          disabled={!canManageAccess || candidateFormSaving || !form.enabled}
                          className="accent-[var(--primary)]"
                        />
                        Required
                      </label>
                      <button
                        type="button"
                        onClick={() => void deleteCandidateTemplate(form.id)}
                        disabled={!canManageAccess || candidateFormSaving}
                        aria-label={`Delete ${form.name}`}
                        className="rounded-md p-1.5 text-red-600 hover:bg-red-50 disabled:opacity-50"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  ))}
              </div>
            ) : (
              <p className="mt-3 rounded-lg border border-dashed border-[var(--border)] p-3 text-[11px] text-[var(--muted)]">
                No police verification form is saved for the selected client or subclient.
              </p>
            )}
            <form onSubmit={uploadPoliceTemplate} className="mt-3 grid gap-3 sm:grid-cols-2">
              <label className="text-[11px] font-medium">
                Form name
                <input
                  required
                  maxLength={100}
                  value={policeTemplateName}
                  onChange={(event) => setPoliceTemplateName(event.target.value)}
                  placeholder="Police verification form"
                  disabled={!canManageAccess || candidateFormSaving}
                  className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-[12px]"
                />
              </label>
              <label className="text-[11px] font-medium">
                Template file (PDF, DOC, DOCX)
                <input
                  ref={policeTemplateFileRef}
                  required
                  type="file"
                  accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.ms-word,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                  onChange={(event) => setPoliceTemplateFile(event.target.files?.[0] ?? null)}
                  disabled={!canManageAccess || candidateFormSaving}
                  className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-[12px]"
                />
              </label>
              <label className="flex items-center gap-2 text-[11px] sm:col-span-2">
                <input
                  type="checkbox"
                  checked={policeTemplateRequired}
                  onChange={(event) => setPoliceTemplateRequired(event.target.checked)}
                  disabled={!canManageAccess || candidateFormSaving}
                  className="accent-[var(--primary)]"
                />
                Candidate must upload the completed form
              </label>
              <button
                type="submit"
                disabled={!canManageAccess || candidateFormSaving || !policeTemplateFile}
                className="rounded-lg bg-[var(--primary)] px-4 py-2.5 text-[12px] font-semibold text-[var(--primary-foreground)] disabled:opacity-50 sm:col-span-2"
              >
                {candidateFormSaving ? 'Uploading…' : 'Upload police verification form'}
              </button>
            </form>
          </section>
          <div className="mt-5 rounded-xl border border-[var(--border)] p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-[13px] font-semibold">Identity</h3>
                <p className="mt-1 text-[11px] leading-5 text-[var(--muted)]">
                  Choose which ID numbers candidates provide. Each enabled ID has its own optional
                  document upload; mark the number or its PDF/JPG copy required as needed.
                </p>
              </div>
              <label className="flex items-center gap-2 text-[11px] font-medium">
                <input
                  type="checkbox"
                  checked={candidateFormConfig.sections.identity.enabled}
                  onChange={(event) =>
                    updateCandidateFormSection('identity', event.target.checked)
                  }
                  disabled={!canManageAccess || candidateFormSaving}
                  className="accent-[var(--primary)]"
                />
                Show Identity section
              </label>
            </div>
            <div className="mt-3 space-y-2">
              {CANDIDATE_IDENTITY_FIELDS.map((field) => {
                const config = candidateFormConfig[field.key];
                return (
                  <div
                    key={field.key}
                    className="grid gap-3 rounded-lg border border-[var(--border)] p-3 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-center"
                  >
                    <label className="flex items-start gap-2 text-[12px]">
                      <input
                        type="checkbox"
                        checked={config.enabled}
                        onChange={(event) =>
                          updateCandidateFormField(field.key, 'enabled', event.target.checked)
                        }
                        disabled={!canManageAccess || candidateFormSaving}
                        className="mt-0.5 accent-[var(--primary)]"
                      />
                      <span>
                        <span className="block font-semibold">{field.label}</span>
                        <span className="text-[10px] text-[var(--muted)]">
                          Candidate number and individual document upload
                        </span>
                      </span>
                    </label>
                    <label className={`flex items-center gap-2 text-[11px] ${!config.enabled ? 'opacity-50' : ''}`}>
                      <input
                        type="checkbox"
                        checked={config.required}
                        onChange={(event) =>
                          updateCandidateFormField(field.key, 'required', event.target.checked)
                        }
                        disabled={!canManageAccess || candidateFormSaving || !config.enabled}
                        className="accent-[var(--primary)]"
                      />
                      Number required
                    </label>
                    <label className={`flex items-center gap-2 text-[11px] ${!config.enabled ? 'opacity-50' : ''}`}>
                      <input
                        type="checkbox"
                        checked={config.documentRequired}
                        onChange={(event) =>
                          updateCandidateFormField(
                            field.key,
                            'documentRequired',
                            event.target.checked,
                          )
                        }
                        disabled={!canManageAccess || candidateFormSaving || !config.enabled}
                        className="accent-[var(--primary)]"
                      />
                      Document required
                    </label>
                  </div>
                );
              })}
            </div>
          </div>
          <DynamicClientFormConfig
            checkTypes={checkTypes}
            config={candidateFormConfig}
            token={accessToken}
            onChange={(dynamicForms) => {
              setCandidateFormSaved(false);
              setCandidateFormConfig((current) =>
                syncEducationFieldOptionsFromDynamic({ ...current, dynamicForms }),
              );
            }}
          />
        </section>
      )}

      {tab === 'legacy-candidate-form' && (
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6">
          <div className="max-w-3xl">
            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--primary)]">
              Candidate intake
            </p>
            <h2 className="mt-1 text-[16px] font-semibold">
              Configure candidate portal for{' '}
              {candidateFormTargetId
                ? subclients.find((item) => item.id === candidateFormTargetId)?.name || client.name
                : client.name}
            </h2>
            <p className="mt-1 text-[12px] leading-5 text-[var(--muted)]">
              Choose which sections and identity fields candidates see. Settings can be managed
              separately for each subclient. Upload PDF forms and decide whether candidates must
              return them.
            </p>
          </div>
          <div className="mt-4 rounded-xl border border-[var(--border)] p-4">
            <label htmlFor="candidate-form-target" className="block text-[13px] font-semibold">
              Settings apply to
            </label>
            <select
              id="candidate-form-target"
              value={candidateFormTargetId}
              onChange={(event) => {
                const targetId = event.target.value;
                setCandidateFormTargetId(targetId);
                const target = targetId ? subclients.find((item) => item.id === targetId) : client;
                setCandidateFormConfig(
                  syncEducationFieldOptionsFromDynamic(
                    target?.candidateFormConfig ?? DEFAULT_CANDIDATE_FORM_CONFIG,
                  ),
                );
                setEducationOptionDrafts({});
                setCandidateFormSaved(false);
                setCandidateFormError(null);
              }}
              disabled={!canManageAccess || candidateFormSaving || subclientsLoading}
              className="mt-2 w-full max-w-md rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-[12px]"
            >
              <option value="">Parent client: {client.name}</option>
              {subclients.map((subclient) => (
                <option key={subclient.id} value={subclient.id}>
                  Subclient: {subclient.name}
                </option>
              ))}
            </select>
            {subclientsLoading && (
              <p className="mt-2 text-[11px] text-[var(--muted)]">Loading subclient settings…</p>
            )}
          </div>
          <div className="mt-4 rounded-xl border border-[var(--border)] p-4">
            <label htmlFor="candidate-link-validity" className="block text-[13px] font-semibold">
              Candidate portal link validity
            </label>
            <p className="mt-1 text-[11px] leading-5 text-[var(--muted)]">
              New links for this client expire after the selected number of days. Default: 2 days.
              Choose between 1 and 30 days.
            </p>
            <select
              id="candidate-link-validity"
              value={candidateFormConfig.invitationExpiryDays}
              onChange={(event) => {
                setCandidateFormSaved(false);
                setCandidateFormConfig((current) => ({
                  ...current,
                  invitationExpiryDays: Number(event.target.value),
                }));
              }}
              disabled={!canManageAccess || candidateFormSaving}
              className="mt-3 rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-[12px]"
            >
              {Array.from({ length: 30 }, (_, index) => index + 1).map((days) => (
                <option key={days} value={days}>
                  {days} {days === 1 ? 'day' : 'days'}
                </option>
              ))}
            </select>
          </div>
          <nav
            aria-label="Candidate form settings"
            className="sticky top-2 z-20 mt-4 rounded-xl border border-[var(--border)] bg-[var(--surface)]/95 p-2 shadow-sm backdrop-blur"
          >
            <div className="flex items-center gap-2 overflow-x-auto">
              {[
                ['candidate-section-settings', 'Sections'],
                ['candidate-required-fields', 'Fields'],
                ['candidate-address-settings', 'Address'],
                ['candidate-identity-settings', 'Identity'],
                ['candidate-education-document-settings', 'Education documents'],
                ['candidate-employment-document-settings', 'Employment docs'],
                ['candidate-custom-form-settings', 'Templates'],
                ['candidate-live-preview', 'Preview'],
              ].map(([target, label]) => (
                <button
                  key={target}
                  type="button"
                  onClick={() =>
                    document
                      .getElementById(target)
                      ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                  }
                  className="shrink-0 rounded-lg border border-[var(--border)] px-3 py-2 text-[11px] font-semibold text-[var(--foreground)] hover:border-[var(--primary)] hover:text-[var(--primary)]"
                >
                  {label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => void saveCandidateForm()}
                disabled={!canManageAccess || candidateFormSaving}
                className="ml-auto shrink-0 rounded-lg bg-[var(--primary)] px-3 py-2 text-[11px] font-semibold text-[var(--primary-foreground)] disabled:opacity-50"
              >
                {candidateFormSaving ? 'Saving…' : 'Save form'}
              </button>
            </div>
          </nav>
          <div
            id="candidate-live-preview"
            className="mt-4 scroll-mt-24 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] p-3"
          >
            <div>
              <p className="text-[12px] font-semibold">Candidate portal preview</p>
              <p className="mt-0.5 text-[11px] text-[var(--muted)]">
                Preview updates immediately as you change the client-specific form settings.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setCandidateFormPreview((open) => !open)}
              className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-[11px] font-semibold text-[var(--primary)]"
            >
              {candidateFormPreview ? 'Hide preview' : 'Preview candidate form'}
            </button>
          </div>
          {candidateFormPreview &&
            (() => {
              const previewTabs = [
                { key: 'overview', label: 'Overview', enabled: true },
                { key: 'details', label: 'Details', enabled: true },
                {
                  key: 'family',
                  label: 'Family',
                  enabled: candidateFormConfig.sections.family.enabled,
                },
                {
                  key: 'identity',
                  label: 'Identity',
                  enabled: candidateFormConfig.sections.identity.enabled,
                },
                {
                  key: 'address',
                  label: 'Address',
                  enabled: candidateFormConfig.sections.address.enabled,
                },
                {
                  key: 'bgv',
                  label: 'BGV forms',
                  enabled:
                    candidateFormConfig.sections.bgv.enabled &&
                    candidateFormConfig.customForms.some(
                      (form) => form.enabled && form.category === 'BGV',
                    ),
                },
                {
                  key: 'reference',
                  label: 'Reference check',
                  enabled: candidateFormConfig.sections.reference.enabled,
                },
                {
                  key: 'court',
                  label: 'Court check',
                  enabled:
                    candidateFormConfig.sections.court.enabled &&
                    candidateFormConfig.customForms.some(
                      (form) => form.enabled && form.category === 'COURT',
                    ),
                },
                {
                  key: 'cibil',
                  label: 'CIBIL',
                  enabled:
                    candidateFormConfig.sections.cibil.enabled &&
                    candidateFormConfig.customForms.some(
                      (form) => form.enabled && form.category === 'CIBIL',
                    ),
                },
                {
                  key: 'world',
                  label: 'World check',
                  enabled:
                    candidateFormConfig.sections.world.enabled &&
                    candidateFormConfig.customForms.some(
                      (form) => form.enabled && form.category === 'WORLD',
                    ),
                },
                {
                  key: 'socialMedia',
                  label: 'Social media',
                  enabled:
                    candidateFormConfig.sections.socialMedia.enabled &&
                    candidateFormConfig.customForms.some(
                      (form) => form.enabled && form.category === 'SOCIAL_MEDIA',
                    ),
                },
                {
                  key: 'education',
                  label: 'Education',
                  enabled: candidateFormConfig.sections.education.enabled,
                },
                {
                  key: 'employment',
                  label: 'Employment',
                  enabled: candidateFormConfig.sections.employment.enabled,
                },
                {
                  key: 'police',
                  label: 'Police verification',
                  enabled: candidateFormConfig.sections.policeVerification.enabled,
                },
                {
                  key: 'otherChecks',
                  label: 'Other checks',
                  enabled:
                    candidateFormConfig.sections.otherChecks.enabled &&
                    candidateFormConfig.customForms.some(
                      (form) => form.enabled && form.category === 'OTHER_CHECKS',
                    ),
                },
                { key: 'documents', label: 'Documents', enabled: true },
                { key: 'consent', label: 'Consent', enabled: true },
              ].filter((item) => item.enabled);
              const selectedPreviewTab = previewTabs.some(
                (item) => item.key === candidatePreviewTab,
              )
                ? candidatePreviewTab
                : 'overview';
              const previewForms = candidateFormConfig.customForms.filter(
                (form) =>
                  form.enabled &&
                  ((selectedPreviewTab === 'bgv' && form.category === 'BGV') ||
                    (selectedPreviewTab === 'reference' && form.category === 'REFERENCE') ||
                    (selectedPreviewTab === 'court' && form.category === 'COURT') ||
                    (selectedPreviewTab === 'cibil' && form.category === 'CIBIL') ||
                    (selectedPreviewTab === 'world' && form.category === 'WORLD') ||
                    (selectedPreviewTab === 'socialMedia' && form.category === 'SOCIAL_MEDIA') ||
                    (selectedPreviewTab === 'otherChecks' && form.category === 'OTHER_CHECKS') ||
                    (selectedPreviewTab === 'police' && form.category === 'POLICE_VERIFICATION') ||
                    (selectedPreviewTab === 'education' && form.category === 'EDUCATION') ||
                    (selectedPreviewTab === 'employment' && form.category === 'EMPLOYMENT') ||
                    (selectedPreviewTab === 'identity' && form.category === 'IDENTITY')),
              );
              const employmentDocs = candidateFormConfig.employmentDocuments.filter(
                (document) => document.enabled,
              );
              const dynamicEmploymentSections =
                candidateFormConfig.dynamicForms?.EMPLOYMENT?.enabled !== false
                  ? (candidateFormConfig.dynamicForms?.EMPLOYMENT?.definition?.sections ?? [])
                      .filter((section) => section.enabled !== false)
                  : [];
              const dynamicEmploymentFields = dynamicEmploymentSections.flatMap((section) =>
                section.fields
                  .filter((field) => field.enabled !== false)
                  .map((field) => `${field.label}${field.required ? ' *' : ''}`),
              );
              const dynamicEmploymentDocuments = dynamicEmploymentSections.flatMap((section) =>
                (section.documents ?? [])
                  .filter((document) => document.enabled !== false)
                  .map((document) => `${document.label}${document.required ? ' *' : ''}`),
              );
              const addressDocs = candidateFormConfig.address.documents.filter(
                (document) => document.enabled,
              );
              return (
                <div className="mt-4 overflow-hidden rounded-2xl border border-[var(--border)] bg-[#f5f7f6]">
                  <div className="border-b border-[var(--border)] bg-white px-4 py-3">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--primary)]">
                      Candidate verification portal
                    </p>
                    <p className="mt-1 text-sm font-semibold">{client.name}</p>
                    <p className="mt-1 text-[10px] text-[var(--muted)]">
                      <span className="font-bold text-red-600">*</span> Required fields, uploads and
                      forms
                    </p>
                  </div>
                  <div className="flex gap-1 overflow-x-auto border-b border-[var(--border)] bg-white p-2">
                    {previewTabs.map((item) => (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => setCandidatePreviewTab(item.key)}
                        className={`whitespace-nowrap rounded-md px-2.5 py-1.5 text-[10px] font-medium ${selectedPreviewTab === item.key ? 'bg-[var(--primary)] text-white' : 'text-[var(--muted)] hover:bg-[var(--surface-muted)]'}`}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                  <div className="min-h-36 space-y-3 p-4">
                    {selectedPreviewTab === 'overview' && (
                      <div className="space-y-3">
                        <div>
                          <p className="text-sm font-semibold">
                            Hello, let&apos;s complete your verification
                          </p>
                          <p className="mt-1 text-xs text-[var(--muted)]">
                            The candidate sees only enabled sections and forms configured for this
                            client.
                          </p>
                          <p className="mt-3 rounded-lg border border-[var(--border)] bg-white p-3 text-xs">
                            Profile details · Documents · Consent as the final step
                          </p>
                        </div>
                        <div className="rounded-lg border border-[var(--border)] bg-white p-3">
                          <p className="text-xs font-semibold">Questions or corrections?</p>
                          <p className="mt-1 text-[10px] leading-4 text-[var(--muted)]">
                            Please check that the information and documents in your preview are
                            correct. Contact your client representative if you have a query or need
                            to correct anything.
                          </p>
                          {client.contactName && (
                            <p className="mt-2 text-[10px] font-medium">{client.contactName}</p>
                          )}
                          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[10px]">
                            {client.contactEmail ? (
                              <a
                                href={`mailto:${client.contactEmail}`}
                                className="text-[var(--primary)] hover:underline"
                              >
                                {client.contactEmail}
                              </a>
                            ) : (
                              <span className="text-amber-700">Contact email not provided</span>
                            )}
                            {client.contactPhone ? (
                              <a
                                href={`tel:${client.contactPhone.replace(/[^\d+]/g, '')}`}
                                className="text-[var(--primary)] hover:underline"
                              >
                                {client.contactPhone}
                              </a>
                            ) : (
                              <span className="text-amber-700">Contact phone not provided</span>
                            )}
                          </div>
                        </div>
                      </div>
                    )}
                    {selectedPreviewTab === 'details' && (
                      <CandidateFormPreviewFields
                        title="Your details"
                        fields={[
                          'Full name *',
                          'Email address *',
                          ...candidateRequiredFieldsFor('details').map(
                            (field) =>
                              `${field.label}${candidateFormConfig.fields[field.key]?.required ? ' *' : ''}`,
                          ),
                        ]}
                      />
                    )}
                    {selectedPreviewTab === 'family' && (
                      <CandidateFormPreviewFields
                        title="Family details"
                        fields={[
                          ...candidateRequiredFieldsFor('family').map(
                            (field) =>
                              `${field.label}${candidateFormConfig.fields[field.key]?.required ? ' *' : ''}`,
                          ),
                        ]}
                      />
                    )}
                    {selectedPreviewTab === 'identity' && (
                      <CandidateFormPreviewFields
                        title="Identity fields"
                        fields={CANDIDATE_IDENTITY_FIELDS.filter(
                          (field) => candidateFormConfig[field.key].enabled,
                        ).map(
                          (field) =>
                            `${field.label}${candidateFormConfig[field.key].required ? ' *' : ''}`,
                        )}
                      />
                    )}
                    {selectedPreviewTab === 'address' && (
                      <CandidateFormPreviewFields
                        title="Address details and requested documents"
                        fields={[
                          ...(candidateFormConfig.address.verificationLocations ?? []).map(
                            (location) =>
                              `Upload at least one address proof for ${location} address *`,
                          ),
                          ...(!(candidateFormConfig.address.verificationLocations ?? []).length &&
                          candidateFormConfig.address.showVerificationLocationSelector &&
                          (candidateFormConfig.address.currentAddressEnabled ||
                            candidateFormConfig.address.permanentAddressEnabled)
                            ? ['Which address should be verified?']
                            : []),
                          ...(candidateFormConfig.address.currentAddressEnabled
                            ? [
                                `Current address${candidateFormConfig.address.currentAddressRequired ? ' *' : ''}`,
                              ]
                            : []),
                          ...(candidateFormConfig.address.permanentAddressEnabled
                            ? [
                                `Permanent address${candidateFormConfig.address.permanentAddressRequired ? ' *' : ''}`,
                              ]
                            : []),
                          ...addressDocs.map(
                            (document) =>
                              `${CANDIDATE_ADDRESS_DOCUMENT_TYPES.find((item) => item.type === document.type)?.label ?? document.type}${document.required ? ' *' : ''}`,
                          ),
                          ...(candidateFormConfig.address.requireAnyDocument
                            ? ['At least one enabled address document is required']
                            : []),
                        ]}
                      />
                    )}
                    {selectedPreviewTab === 'education' && (
                      <CandidateFormPreviewFields
                        title="Education details and requested forms"
                        fields={[
                          ...candidateRequiredFieldsFor('education')
                            .filter(
                              (field) =>
                                candidateFormConfig.educationFields[
                                  field.key as CandidateEducationFieldKey
                                ]?.enabled !== false,
                            )
                            .map((field) => {
                              const config =
                                candidateFormConfig.educationFields[
                                  field.key as CandidateEducationFieldKey
                                ];
                              return `${config?.label || field.label}${config?.required ? ' *' : ''}`;
                            }),
                          ...candidateFormConfig.educationDocuments
                            .filter((document) => document.enabled)
                            .map((document) => `${document.label}${document.required ? ' *' : ''}`),
                          ...previewForms.map((form) => `${form.name}${form.required ? ' *' : ''}`),
                        ]}
                      />
                    )}
                    {selectedPreviewTab === 'employment' && (
                      <CandidateFormPreviewFields
                        title="Employment details and upload types"
                        fields={[
                          ...(hasDynamicEmploymentForm
                            ? [
                                ...dynamicEmploymentSections.map((section) =>
                                  section.repeatable === true
                                    ? `${section.label}: ${section.minItems ?? 0}-${section.maxItems ?? 10} employer records`
                                    : `${section.label}: one employer record`,
                                ),
                                ...(candidateFormConfig.currentEmploymentEnabled
                                  ? ['Candidates can identify one record as current employment']
                                  : ['Current employment is hidden']),
                                ...(candidateFormConfig.pastEmploymentEnabled
                                  ? ['Previous employment is available']
                                  : ['Previous employment is hidden']),
                                ...dynamicEmploymentFields,
                                ...dynamicEmploymentDocuments.map((label) =>
                                  `Employer document: ${label}`,
                                ),
                              ]
                            : candidateFormConfig.pastEmploymentEnabled
                            ? [
                                `At least ${candidateFormConfig.minPastEmploymentRecords} past employer record${candidateFormConfig.minPastEmploymentRecords === 1 ? '' : 's'} required`,
                                `Maximum of ${candidateFormConfig.maxPastEmploymentRecords} past employer records`,
                              ]
                            : ['Past employer details are hidden']),
                          ...(candidateFormConfig.fresherOptionEnabled
                            ? ['Candidates may select “I am a fresher” to hide all employer fields and uploads']
                            : []),
                          ...(!hasDynamicEmploymentForm && candidateFormConfig.currentEmploymentEnabled
                            ? ['Current employer:']
                            : []),
                          ...(!hasDynamicEmploymentForm && candidateFormConfig.currentEmploymentEnabled
                            ? candidateRequiredFieldsFor('employment')
                            .filter((field) => field.key !== 'endDate')
                            .map(
                              (field) =>
                                `${field.label}${candidateFormConfig.employmentFieldRequirements.current[field.key as CandidateEmploymentFieldKey] ? ' *' : ''}`,
                            )
                            : []),
                          ...(!hasDynamicEmploymentForm && candidateFormConfig.pastEmploymentEnabled
                            ? [
                                'Past employers:',
                                ...candidateRequiredFieldsFor('employment').map(
                            (field) =>
                              `${field.label}${candidateFormConfig.employmentFieldRequirements.past[field.key as CandidateEmploymentFieldKey] ? ' *' : ''}`,
                                ),
                              ]
                            : []),
                          ...(!hasDynamicEmploymentForm ? employmentDocs : []).map(
                            (document) =>
                              `${CANDIDATE_EMPLOYMENT_DOCUMENT_TYPES.find((item) => item.type === document.type)?.label ?? document.type}${document.required ? ` · required for the first ${candidateFormConfig.requiredEmploymentEmployerCount} ${candidateFormConfig.includeCurrentEmployerInDocumentRequirements ? 'employers (including current)' : 'past employers'}` : ''}`,
                          ),
                          ...(!hasDynamicEmploymentForm && candidateFormConfig.requireEmploymentDocumentPerEmployer
                            ? [
                                `At least one enabled employment document required for the first ${candidateFormConfig.requiredEmploymentEmployerCount} ${candidateFormConfig.includeCurrentEmployerInDocumentRequirements ? 'employers (including current)' : 'past employers'}`,
                              ]
                            : []),
                          ...previewForms.map((form) => `${form.name}${form.required ? ' *' : ''}`),
                        ]}
                      />
                    )}
                    {selectedPreviewTab === 'police' && (
                      <CandidateFormPreviewFields
                        title="Police verification forms"
                        fields={previewForms.map(
                          (form) => `${form.name}${form.required ? ' · required' : ''}`,
                        )}
                      />
                    )}
                    {selectedPreviewTab === 'bgv' && (
                      <CandidateFormPreviewFields
                        title="BGV forms"
                        fields={previewForms.map(
                          (form) => `${form.name}${form.required ? ' · required' : ''}`,
                        )}
                      />
                    )}
                    {selectedPreviewTab === 'reference' && (
                      <div className="space-y-3">
                        <p className="whitespace-pre-wrap rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3 text-xs leading-5 text-[var(--muted)]">
                          {candidateFormConfig.referenceDescription ||
                            'No reference check instructions configured.'}
                        </p>
                        <CandidateFormPreviewFields
                          title="Reference check"
                          fields={[
                            ...CANDIDATE_REFERENCE_FIELDS.filter(
                              ({ key }) => candidateFormConfig.referenceFields[key].enabled,
                            ).map(
                              ({ key }) =>
                                `${candidateFormConfig.referenceFields[key].label}${candidateFormConfig.referenceFields[key].required ? ' · required' : ''}`,
                            ),
                            ...previewForms.map(
                              (form) => `${form.name}${form.required ? ' · required' : ''}`,
                            ),
                          ]}
                        />
                      </div>
                    )}
                    {selectedPreviewTab === 'court' && (
                      <CandidateFormPreviewFields
                        title="Court check"
                        fields={previewForms.map(
                          (form) => `${form.name}${form.required ? ' · required' : ''}`,
                        )}
                      />
                    )}
                    {selectedPreviewTab === 'cibil' && (
                      <CandidateFormPreviewFields
                        title="CIBIL forms"
                        fields={previewForms.map(
                          (form) => `${form.name}${form.required ? ' *' : ''}`,
                        )}
                      />
                    )}
                    {selectedPreviewTab === 'world' && (
                      <CandidateFormPreviewFields
                        title="World check"
                        fields={previewForms.map(
                          (form) => `${form.name}${form.required ? ' · required' : ''}`,
                        )}
                      />
                    )}
                    {selectedPreviewTab === 'socialMedia' && (
                      <CandidateFormPreviewFields
                        title="Social media check"
                        fields={previewForms.map(
                          (form) => `${form.name}${form.required ? ' · required' : ''}`,
                        )}
                      />
                    )}
                    {selectedPreviewTab === 'otherChecks' && (
                      <CandidateFormPreviewFields
                        title="Other checks"
                        fields={previewForms.map(
                          (form) => `${form.name}${form.required ? ' · required' : ''}`,
                        )}
                      />
                    )}
                    {selectedPreviewTab === 'documents' && (
                      <CandidateFormPreviewFields
                        title="Documents"
                        fields={[
                          'Other documents',
                          ...candidateFormConfig.customForms
                            .filter((form) => form.enabled && form.category === 'OTHER')
                            .map((form) => form.name),
                        ]}
                      />
                    )}
                    {selectedPreviewTab === 'consent' && (
                      <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                        Consent appears after required profile details, documents, and forms are
                        complete.
                      </p>
                    )}
                  </div>
                </div>
              );
            })()}
          <div
            id="candidate-section-settings"
            className="mt-5 scroll-mt-24 rounded-xl border border-[var(--border)] p-4"
          >
            <h3 className="text-[13px] font-semibold">Portal sections</h3>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {CANDIDATE_FORM_SECTION_OPTIONS.map(({ key, label }) => (
                <label key={key} className="flex items-center gap-2 text-[12px]">
                  <input
                    type="checkbox"
                    checked={candidateFormConfig.sections[key].enabled}
                    onChange={(event) => updateCandidateFormSection(key, event.target.checked)}
                    disabled={!canManageAccess || candidateFormSaving}
                    className="accent-[var(--primary)]"
                  />
                  {label}
                </label>
              ))}
            </div>
            <p className="mt-2 text-[11px] text-[var(--muted)]">
              Disabled sections and their configured forms are hidden from candidates for this
              client. Overview, details, documents and consent remain available when needed.
            </p>
            {candidateFormConfig.sections.reference.enabled && (
              <label className="mt-4 block text-[11px] font-medium">
                Reference check instructions shown to candidates
                <textarea
                  value={candidateFormConfig.referenceDescription}
                  maxLength={2000}
                  rows={8}
                  onChange={(event) => {
                    setCandidateFormSaved(false);
                    setCandidateFormConfig((current) => ({
                      ...current,
                      referenceDescription: event.target.value,
                    }));
                  }}
                  disabled={!canManageAccess || candidateFormSaving}
                  className="mt-1.5 w-full rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2.5 text-[12px] leading-5 disabled:opacity-60"
                />
                <span className="mt-1 block text-right text-[10px] text-[var(--muted)]">
                  {candidateFormConfig.referenceDescription.length}/2000
                </span>
              </label>
            )}
            {candidateFormConfig.sections.reference.enabled && (
              <section className="mt-4 rounded-lg border border-[var(--border)] p-3">
                <h4 className="text-[12px] font-semibold">Professional reference fields</h4>
                <p className="mt-1 text-[11px] text-[var(--muted)]">
                  Choose which fields candidates see, customize their labels, and select which
                  visible fields are required.
                </p>
                <div className="mt-3 space-y-2">
                  {CANDIDATE_REFERENCE_FIELDS.map(({ key, label }) => {
                    const field = candidateFormConfig.referenceFields[key];
                    return (
                      <div
                        key={key}
                        className="rounded-lg border border-[var(--border)] p-2"
                      >
                        <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-center">
                          <input
                            value={field.label}
                            maxLength={100}
                            onChange={(event) =>
                              updateReferenceField(key, 'label', event.target.value)
                            }
                            disabled={!canManageAccess || candidateFormSaving || !field.enabled}
                            aria-label={`${label} label`}
                            className="w-full rounded-md border border-[var(--border)] bg-[var(--surface-muted)] px-2.5 py-2 text-[11px] disabled:opacity-60"
                          />
                          <label className="flex items-center gap-2 text-[11px]">
                            <input
                              type="checkbox"
                              checked={field.enabled}
                              onChange={(event) =>
                                updateReferenceField(key, 'enabled', event.target.checked)
                              }
                              disabled={!canManageAccess || candidateFormSaving}
                              className="accent-[var(--primary)]"
                            />
                            Visible
                          </label>
                          <label
                            className={`flex items-center gap-2 text-[11px] ${!field.enabled ? 'opacity-50' : ''}`}
                          >
                            <input
                              type="checkbox"
                              checked={field.required}
                              onChange={(event) =>
                                updateReferenceField(key, 'required', event.target.checked)
                              }
                              disabled={!canManageAccess || candidateFormSaving || !field.enabled}
                              className="accent-[var(--primary)]"
                            />
                            Required
                          </label>
                        </div>
                        <label className="mt-2 block text-[10px] font-medium text-[var(--muted)]">
                          Candidate placeholder
                          <input
                            value={field.placeholder ?? ''}
                            maxLength={200}
                            onChange={(event) =>
                              updateReferenceField(key, 'placeholder', event.target.value)
                            }
                            disabled={!canManageAccess || candidateFormSaving || !field.enabled}
                            placeholder="Optional hint shown inside the field"
                            className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--surface-muted)] px-2.5 py-2 text-[11px] disabled:opacity-60"
                          />
                        </label>
                        {key === 'relationship' && (
                          <label className="mt-2 block text-[10px] font-medium text-[var(--muted)]">
                            Relationship choices (one per line)
                            <textarea
                              value={(field.options ?? []).join('\n')}
                              maxLength={5000}
                              rows={3}
                              onChange={(event) =>
                                updateReferenceField(
                                  key,
                                  'options',
                                  [...new Set(
                                    event.target.value
                                      .split(/\r?\n/)
                                      .map((option) => option.trim())
                                      .filter(Boolean),
                                  )].slice(0, 50),
                                )
                              }
                              disabled={!canManageAccess || candidateFormSaving || !field.enabled}
                              className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--surface-muted)] px-2.5 py-2 text-[11px] disabled:opacity-60"
                            />
                          </label>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
          </div>
          <section
            id="candidate-required-fields"
            className="mt-5 scroll-mt-24 rounded-xl border border-[var(--border)] p-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="text-[13px] font-semibold">Candidate fields</h3>
                <p className="mt-1 text-[11px] leading-5 text-[var(--muted)]">
                  Set required profile fields. Education fields also support custom labels,
                  visibility, and candidate placeholders. Name and email are always required and
                  cannot be changed by candidates.
                </p>
              </div>
              <span className="shrink-0 text-[11px] font-medium text-[var(--muted)]">
                <span className="font-bold text-red-600">*</span> Required
              </span>
            </div>
            <div className="mt-4 grid gap-3 lg:grid-cols-2">
              {CANDIDATE_FORM_REQUIRED_FIELD_GROUPS.filter(
                (group) => group.key !== 'employment',
              ).map((group) => {
                const enabled =
                  group.key === 'details' ||
                  candidateFormConfig.sections[group.key as keyof CandidateFormConfig['sections']]
                    .enabled;
                return (
                  <section
                    key={group.key}
                    className={`rounded-xl border border-[var(--border)] p-3 ${enabled ? 'bg-[var(--surface)]' : 'bg-[var(--surface-muted)] opacity-60'}`}
                  >
                    <h4 className="text-[12px] font-semibold">{group.label}</h4>
                    <div className="mt-2 space-y-1.5">
                      {group.fields.map((field) => {
                        const educationField =
                          group.key === 'education'
                            ? candidateFormConfig.educationFields[
                                field.key as CandidateEducationFieldKey
                              ]
                            : undefined;
                        const required =
                          educationField?.required ??
                          candidateFormConfig.fields?.[field.key]?.required ??
                          field.defaultRequired;
                        if (educationField) {
                          return (
                            <div
                              key={field.key}
                              className="rounded-lg border border-[var(--border)] p-2"
                            >
                              <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-center">
                                <input
                                  value={educationField.label}
                                  maxLength={100}
                                  aria-label={`${field.label} education label`}
                                  onChange={(event) =>
                                    updateEducationField(
                                      field.key as CandidateEducationFieldKey,
                                      'label',
                                      event.target.value,
                                    )
                                  }
                                  disabled={
                                    !canManageAccess || candidateFormSaving || !educationField.enabled
                                  }
                                  className="w-full rounded-md border border-[var(--border)] bg-[var(--surface-muted)] px-2.5 py-2 text-[11px] disabled:opacity-60"
                                />
                                <label className="flex items-center gap-2 text-[11px]">
                                  <input
                                    type="checkbox"
                                    checked={educationField.enabled}
                                    onChange={(event) =>
                                      updateEducationField(
                                        field.key as CandidateEducationFieldKey,
                                        'enabled',
                                        event.target.checked,
                                      )
                                    }
                                    disabled={!canManageAccess || candidateFormSaving || !enabled}
                                    className="accent-[var(--primary)]"
                                  />
                                  Visible
                                </label>
                                <label
                                  className={`flex items-center gap-2 text-[11px] ${!educationField.enabled ? 'opacity-50' : ''}`}
                                >
                                  <input
                                    type="checkbox"
                                    checked={required}
                                    onChange={(event) =>
                                      updateEducationField(
                                        field.key as CandidateEducationFieldKey,
                                        'required',
                                        event.target.checked,
                                      )
                                    }
                                    disabled={
                                      !canManageAccess ||
                                      candidateFormSaving ||
                                      !enabled ||
                                      !educationField.enabled
                                    }
                                    className="accent-[var(--primary)]"
                                  />
                                  Required
                                </label>
                              </div>
                              <label className="mt-2 block text-[10px] font-medium text-[var(--muted)]">
                                Candidate placeholder
                                <input
                                  value={educationField.placeholder ?? ''}
                                  maxLength={200}
                                  onChange={(event) =>
                                    updateEducationField(
                                      field.key as CandidateEducationFieldKey,
                                      'placeholder',
                                      event.target.value,
                                    )
                                  }
                                  disabled={
                                    !canManageAccess || candidateFormSaving || !educationField.enabled
                                  }
                                  className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--surface-muted)] px-2.5 py-2 text-[11px] disabled:opacity-60"
                                />
                              </label>
                              {(field.key === 'qualification' || field.key === 'courseName') && (
                                <label className="mt-2 block text-[10px] font-medium text-[var(--muted)]">
                                  Dropdown choices (one per line)
                                  <textarea
                                    value={
                                      educationOptionDrafts[field.key] ??
                                      (educationField.options ?? []).join('\n')
                                    }
                                    rows={3}
                                    maxLength={5000}
                                    onChange={(event) => {
                                      setEducationOptionDrafts((current) => ({
                                        ...current,
                                        [field.key]: event.target.value,
                                      }));
                                      updateEducationField(
                                        field.key as CandidateEducationFieldKey,
                                        'options',
                                        event.target.value,
                                      );
                                    }}
                                    onBlur={() =>
                                      setEducationOptionDrafts((current) => {
                                        const next = { ...current };
                                        delete next[field.key];
                                        return next;
                                      })
                                    }
                                    disabled={
                                      !canManageAccess ||
                                      candidateFormSaving ||
                                      !educationField.enabled
                                    }
                                    className="mt-1 w-full resize-y rounded-md border border-[var(--border)] bg-[var(--surface-muted)] px-2.5 py-2 text-[11px] disabled:opacity-60"
                                  />
                                </label>
                              )}
                            </div>
                          );
                        }
                        return (
                          <label
                            key={field.key}
                            className="flex items-center justify-between gap-3 rounded-lg px-2 py-2 text-[11px] hover:bg-[var(--surface-muted)]"
                          >
                            <span className="font-medium">
                              {field.label}
                              {required && (
                                <span className="ml-1 font-bold text-red-600" aria-hidden="true">
                                  *
                                </span>
                              )}
                            </span>
                            <span className="flex shrink-0 items-center gap-2">
                              <span className="text-[var(--muted)]">
                                {required ? 'Required' : 'Optional'}
                              </span>
                              <input
                                type="checkbox"
                                aria-label={`${field.label} required`}
                                checked={required}
                                onChange={(event) =>
                                  updateCandidateFieldRequirement(field.key, event.target.checked)
                                }
                                disabled={!canManageAccess || candidateFormSaving || !enabled}
                                className="h-4 w-4 accent-[var(--primary)]"
                              />
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </section>
                );
              })}
            </div>
            {!hasDynamicEmploymentForm && (
            <section className="mt-4 rounded-xl border border-[var(--border)] p-3">
              <h4 className="text-[12px] font-semibold">Employment field requirements</h4>
              <p className="mt-1 text-[11px] text-[var(--muted)]">
                Set required fields independently for current and past employers.
              </p>
              <div className="mt-3 grid gap-3 lg:grid-cols-2">
                {(['current', 'past'] as const).map((employerType) => (
                  <fieldset
                    key={employerType}
                    disabled={
                      !canManageAccess ||
                      candidateFormSaving ||
                      !candidateFormConfig.sections.employment.enabled
                    }
                    className="rounded-lg border border-[var(--border)] p-3 disabled:opacity-60"
                  >
                    <legend className="px-1 text-[11px] font-semibold">
                      {employerType === 'current' ? 'Current employer' : 'Past employer'}
                    </legend>
                    <div className="space-y-1">
                      {candidateRequiredFieldsFor('employment')
                        .filter((field) => employerType !== 'current' || field.key !== 'endDate')
                        .map((field) => {
                          const required =
                            candidateFormConfig.employmentFieldRequirements[employerType][
                              field.key as CandidateEmploymentFieldKey
                            ];
                          return (
                            <label
                              key={field.key}
                              className="flex items-center justify-between gap-3 rounded-lg px-2 py-2 text-[11px] hover:bg-[var(--surface-muted)]"
                            >
                              <span className="font-medium">
                                {field.label}
                                {required && (
                                  <span className="ml-1 font-bold text-red-600" aria-hidden="true">
                                    *
                                  </span>
                                )}
                              </span>
                              <span className="flex shrink-0 items-center gap-2">
                                <span className="text-[var(--muted)]">
                                  {required ? 'Required' : 'Optional'}
                                </span>
                                <input
                                  type="checkbox"
                                  aria-label={`${employerType} ${field.label} required`}
                                  checked={required}
                                  onChange={(event) =>
                                    updateEmploymentFieldRequirement(
                                      employerType,
                                      field.key as CandidateEmploymentFieldKey,
                                      event.target.checked,
                                    )
                                  }
                                  className="h-4 w-4 accent-[var(--primary)]"
                                />
                              </span>
                            </label>
                          );
                        })}
                    </div>
                  </fieldset>
                ))}
              </div>
            </section>
            )}
          </section>
          <div
            id="candidate-address-settings"
            className="mt-5 scroll-mt-24 rounded-xl border border-[var(--border)] p-4"
          >
            <h3 className="text-[13px] font-semibold">Address details and verification</h3>
            <p className="mt-1 text-[11px] leading-5 text-[var(--muted)]">
              Choose which address fields and address documents this client requests. Required items
              block consent until completed.
            </p>
            <fieldset className="mt-3 rounded-lg border border-[var(--border)] p-3">
              <legend className="px-1 text-[12px] font-semibold">
                Address verification locations
              </legend>
              <p className="mb-2 text-[11px] text-[var(--muted)]">
                Select each address that must be verified. The candidate will be asked to upload at
                least one enabled address proof for every selected location.
              </p>
              <div className="flex flex-wrap gap-x-6 gap-y-2">
                {(
                  [
                    [
                      'current',
                      'Current address',
                      candidateFormConfig.address.currentAddressEnabled,
                    ],
                    [
                      'permanent',
                      'Permanent address',
                      candidateFormConfig.address.permanentAddressEnabled,
                    ],
                  ] as const
                ).map(([location, label, addressEnabled]) => (
                  <label
                    key={location}
                    className={`flex items-center gap-2 text-[12px] ${!addressEnabled ? 'opacity-50' : ''}`}
                  >
                    <input
                      type="checkbox"
                      checked={(candidateFormConfig.address.verificationLocations ?? []).includes(
                        location,
                      )}
                      onChange={(event) =>
                        updateAddressVerificationLocation(location, event.target.checked)
                      }
                      disabled={
                        !canManageAccess ||
                        candidateFormSaving ||
                        !candidateFormConfig.sections.address.enabled ||
                        !addressEnabled
                      }
                      className="accent-[var(--primary)]"
                    />
                    Verify {label.toLowerCase()}
                  </label>
                ))}
              </div>
            </fieldset>
            <label className="mt-3 flex cursor-pointer items-start gap-2 rounded-lg border border-[var(--border)] p-3 text-[12px]">
              <input
                type="checkbox"
                aria-label="Show address verification location question in candidate portal"
                checked={candidateFormConfig.address.showVerificationLocationSelector}
                onChange={(event) =>
                  updateCandidateAddressField(
                    'showVerificationLocationSelector',
                    event.target.checked,
                  )
                }
                disabled={
                  !canManageAccess ||
                  candidateFormSaving ||
                  !candidateFormConfig.sections.address.enabled
                }
                className="mt-0.5 accent-[var(--primary)]"
              />
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-2 font-medium">
                  Show “Which address should be verified?” in candidate portal
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${candidateFormConfig.address.showVerificationLocationSelector && !(candidateFormConfig.address.verificationLocations ?? []).length ? 'bg-emerald-100 text-emerald-800' : 'bg-[var(--surface-muted)] text-[var(--muted)]'}`}
                  >
                    {candidateFormConfig.address.showVerificationLocationSelector &&
                    !(candidateFormConfig.address.verificationLocations ?? []).length
                      ? 'On'
                      : 'Off'}
                  </span>
                </span>
                <span className="mt-0.5 block text-[11px] text-[var(--muted)]">
                  Use this only when no verification location is selected above; it lets candidates
                  choose their address locations. Save the candidate form to apply changes.
                </span>
              </span>
            </label>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {(
                [
                  ['currentAddressEnabled', 'Current address'],
                  ['permanentAddressEnabled', 'Permanent address'],
                ] as const
              ).map(([key, label]) => {
                const requiredKey =
                  key === 'currentAddressEnabled'
                    ? 'currentAddressRequired'
                    : 'permanentAddressRequired';
                return (
                  <div
                    key={key}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--border)] p-3"
                  >
                    <label className="flex items-center gap-2 text-[12px] font-medium">
                      <input
                        type="checkbox"
                        checked={candidateFormConfig.address[key]}
                        onChange={(event) => updateCandidateAddressField(key, event.target.checked)}
                        disabled={
                          !canManageAccess ||
                          candidateFormSaving ||
                          !candidateFormConfig.sections.address.enabled
                        }
                        className="accent-[var(--primary)]"
                      />
                      {label}
                      {candidateFormConfig.address[requiredKey] && (
                        <span className="font-bold text-red-600" aria-hidden="true">
                          *
                        </span>
                      )}
                    </label>
                    <label
                      className={`flex items-center gap-2 text-[11px] ${!candidateFormConfig.address[key] ? 'opacity-50' : ''}`}
                    >
                      <input
                        type="checkbox"
                        checked={candidateFormConfig.address[requiredKey]}
                        onChange={(event) =>
                          updateCandidateAddressField(requiredKey, event.target.checked)
                        }
                        disabled={
                          !canManageAccess ||
                          candidateFormSaving ||
                          !candidateFormConfig.sections.address.enabled ||
                          !candidateFormConfig.address[key]
                        }
                        className="accent-[var(--primary)]"
                      />
                      Required
                    </label>
                  </div>
                );
              })}
            </div>
            <label
              className={`mt-3 flex items-start gap-2 rounded-lg border border-[var(--border)] p-3 text-[11px] ${!candidateFormConfig.address.documents.some((document) => document.enabled) ? 'opacity-50' : ''}`}
            >
              <input
                type="checkbox"
                checked={candidateFormConfig.address.requireAnyDocument}
                onChange={(event) =>
                  updateCandidateAddressField('requireAnyDocument', event.target.checked)
                }
                disabled={
                  !canManageAccess ||
                  candidateFormSaving ||
                  !candidateFormConfig.sections.address.enabled ||
                  !candidateFormConfig.address.documents.some((document) => document.enabled)
                }
                className="mt-0.5 accent-[var(--primary)]"
              />
              <span>
                <span className="block font-semibold">
                  Candidate must upload at least one enabled address document
                </span>
                <span className="mt-0.5 block text-[var(--muted)]">
                  Any one enabled address proof satisfies this requirement. Individual “Candidate
                  must upload” selections below are still required too.
                </span>
              </span>
            </label>
            <div className="mt-3 space-y-2">
              {CANDIDATE_ADDRESS_DOCUMENT_TYPES.map(({ type, label }) => {
                const document = candidateFormConfig.address.documents.find(
                  (item) => item.type === type,
                );
                const enabled = document?.enabled ?? false;
                const required = document?.required ?? false;
                const onlyEnabledAddressDocument =
                  enabled &&
                  candidateFormConfig.address.documents.filter((item) => item.enabled).length ===
                    1 &&
                  (candidateFormConfig.address.verificationLocations ?? []).length > 0;
                return (
                  <div
                    key={type}
                    className="grid gap-3 rounded-lg border border-[var(--border)] p-3 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-center"
                  >
                    <label className="flex items-center gap-2 text-[12px] font-medium">
                      <input
                        type="checkbox"
                        checked={enabled}
                        onChange={(event) =>
                          updateAddressDocument(type, 'enabled', event.target.checked)
                        }
                        disabled={
                          !canManageAccess ||
                          candidateFormSaving ||
                          !candidateFormConfig.sections.address.enabled ||
                          onlyEnabledAddressDocument
                        }
                        className="accent-[var(--primary)]"
                      />
                      {label}
                      {required && (
                        <span className="font-bold text-red-600" aria-hidden="true">
                          *
                        </span>
                      )}
                    </label>
                    <label
                      className={`flex items-center gap-2 text-[11px] ${!enabled ? 'opacity-50' : ''}`}
                    >
                      <input
                        type="checkbox"
                        checked={required}
                        onChange={(event) =>
                          updateAddressDocument(type, 'required', event.target.checked)
                        }
                        disabled={
                          !canManageAccess ||
                          candidateFormSaving ||
                          !candidateFormConfig.sections.address.enabled ||
                          !enabled
                        }
                        className="accent-[var(--primary)]"
                      />
                      Candidate must upload
                    </label>
                  </div>
                );
              })}
            </div>
          </div>
          <div id="candidate-identity-settings" className="mt-5 scroll-mt-24 space-y-3">
            {CANDIDATE_IDENTITY_FIELDS.map((field) => {
              const config = candidateFormConfig[field.key];
              return (
                <div
                  key={field.key}
                  className="grid gap-3 rounded-xl border border-[var(--border)] p-4 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-center"
                >
                  <label className="flex items-start gap-3">
                    <input
                      type="checkbox"
                      checked={config.enabled}
                      onChange={(event) =>
                        updateCandidateFormField(field.key, 'enabled', event.target.checked)
                      }
                      disabled={!canManageAccess || candidateFormSaving}
                      className="mt-1 accent-[var(--primary)]"
                    />
                    <span>
                      <span className="block text-[13px] font-semibold">
                        {field.label}
                        {(config.required || config.documentRequired) && (
                          <span className="ml-1 text-red-600" aria-hidden="true">
                            *
                          </span>
                        )}
                      </span>
                      <span className="mt-0.5 block text-[11px] text-[var(--muted)]">
                        Candidate number field and{' '}
                        {field.documentType.replaceAll('_', ' ').toLowerCase()} upload
                      </span>
                    </span>
                  </label>
                  <label
                    className={`flex items-center gap-2 text-[12px] ${!config.enabled ? 'opacity-50' : ''}`}
                  >
                    <input
                      type="checkbox"
                      checked={config.required}
                      onChange={(event) =>
                        updateCandidateFormField(field.key, 'required', event.target.checked)
                      }
                      disabled={!canManageAccess || candidateFormSaving || !config.enabled}
                      className="accent-[var(--primary)]"
                    />
                    Number required
                  </label>
                  <label
                    className={`flex items-center gap-2 text-[12px] ${!config.enabled ? 'opacity-50' : ''}`}
                  >
                    <input
                      type="checkbox"
                      checked={config.documentRequired}
                      onChange={(event) =>
                        updateCandidateFormField(
                          field.key,
                          'documentRequired',
                          event.target.checked,
                        )
                      }
                      disabled={!canManageAccess || candidateFormSaving || !config.enabled}
                      className="accent-[var(--primary)]"
                    />
                    Document required
                  </label>
                </div>
              );
            })}
          </div>
          <div
            id="candidate-education-document-settings"
            className="mt-6 scroll-mt-24 rounded-xl border border-[var(--border)] p-4"
          >
            <h3 className="text-[13px] font-semibold">Education document types</h3>
            <p className="mt-1 text-[11px] leading-5 text-[var(--muted)]">
              Enable or rename the education document types this client accepts, and choose which
              ones candidates must upload for each education record.
            </p>
            <div className="mt-3 space-y-2">
              {CANDIDATE_EDUCATION_DOCUMENT_TYPES.map(({ type, label }) => {
                const document = candidateFormConfig.educationDocuments.find(
                  (item) => item.type === type,
                );
                const enabled = document?.enabled ?? false;
                const required = document?.required ?? false;
                return (
                  <div
                    key={type}
                    className="grid gap-3 rounded-lg border border-[var(--border)] p-3 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-center"
                  >
                    <label className="text-[10px] font-medium text-[var(--muted)]">
                      Document type label
                      <input
                        value={document?.label ?? label}
                        maxLength={100}
                        onChange={(event) =>
                          updateEducationDocument(type, 'label', event.target.value)
                        }
                        disabled={!canManageAccess || candidateFormSaving}
                        className="mt-1 block w-full rounded-md border border-[var(--border)] bg-[var(--surface-muted)] px-2.5 py-2 text-[11px] text-[var(--foreground)] disabled:opacity-60"
                      />
                    </label>
                    <label className="flex items-center gap-2 text-[11px]">
                      <input
                        type="checkbox"
                        checked={enabled}
                        onChange={(event) =>
                          updateEducationDocument(type, 'enabled', event.target.checked)
                        }
                        disabled={
                          !canManageAccess ||
                          candidateFormSaving ||
                          !candidateFormConfig.sections.education.enabled
                        }
                        className="accent-[var(--primary)]"
                      />
                      Available
                    </label>
                    <label
                      className={`flex items-center gap-2 text-[11px] ${!enabled ? 'opacity-50' : ''}`}
                    >
                      <input
                        type="checkbox"
                        checked={required}
                        onChange={(event) =>
                          updateEducationDocument(type, 'required', event.target.checked)
                        }
                        disabled={
                          !canManageAccess ||
                          candidateFormSaving ||
                          !candidateFormConfig.sections.education.enabled ||
                          !enabled
                        }
                        className="accent-[var(--primary)]"
                      />
                      Candidate must upload
                    </label>
                  </div>
                );
              })}
            </div>
          </div>
          <div
            id="candidate-employment-document-settings"
            className="mt-6 scroll-mt-24 rounded-xl border border-[var(--border)] p-4"
          >
            <h3 className="text-[13px] font-semibold">Employment document uploads</h3>
            <p className="mt-1 text-[11px] leading-5 text-[var(--muted)]">
              Manage current and previous employer visibility and the Fresher option. Fields,
              repeat limits, and employer documents follow the Employment form editor above.
            </p>
            <label className="mt-3 flex items-start gap-2 rounded-lg border border-[var(--border)] p-3 text-[11px]">
              <input
                type="checkbox"
                checked={candidateFormConfig.currentEmploymentEnabled}
                onChange={(event) => updateCurrentEmploymentVisibility(event.target.checked)}
                disabled={
                  !canManageAccess ||
                  candidateFormSaving ||
                  !candidateFormConfig.sections.employment.enabled
                }
                className="mt-0.5 accent-[var(--primary)]"
              />
              <span>
                <span className="block font-semibold">Show current employment to candidates</span>
                <span className="mt-0.5 block text-[var(--muted)]">
                  When unchecked, current employer details and its document uploads are hidden. Past
                  employer visibility is controlled separately.
                </span>
              </span>
            </label>
            <label className="mt-3 flex items-start gap-2 rounded-lg border border-[var(--border)] p-3 text-[11px]">
              <input
                type="checkbox"
                checked={candidateFormConfig.pastEmploymentEnabled}
                onChange={(event) => updatePastEmploymentVisibility(event.target.checked)}
                disabled={
                  !canManageAccess ||
                  candidateFormSaving ||
                  !candidateFormConfig.sections.employment.enabled
                }
                className="mt-0.5 accent-[var(--primary)]"
              />
              <span>
                <span className="block font-semibold">Show previous employment to candidates</span>
                <span className="mt-0.5 block text-[var(--muted)]">
                  Each previous employer has its own details and document uploads.
                </span>
              </span>
            </label>
            <label className="mt-3 flex items-start gap-2 rounded-lg border border-[var(--border)] p-3 text-[11px]">
              <input
                type="checkbox"
                checked={candidateFormConfig.fresherOptionEnabled}
                onChange={(event) => updateFresherOption(event.target.checked)}
                disabled={
                  !canManageAccess ||
                  candidateFormSaving ||
                  !candidateFormConfig.sections.employment.enabled
                }
                className="mt-0.5 accent-[var(--primary)]"
              />
              <span>
                <span className="block font-semibold">Allow candidates to select “I am a fresher”</span>
                <span className="mt-0.5 block text-[var(--muted)]">
                  Freshers won’t see employer details or employer-specific document uploads.
                </span>
              </span>
            </label>
            {hasDynamicEmploymentForm && (
              <p className="mt-3 rounded-lg bg-[var(--surface-muted)] px-3 py-2 text-[11px] leading-5 text-[var(--muted)]">
                Employer fields, minimum and maximum records, and per-employer document uploads are
                configured in the client-specific Employment form above.
              </p>
            )}
            {!hasDynamicEmploymentForm && (
              <>
            <label
              className={`mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-[var(--border)] p-3 text-[11px] ${!candidateFormConfig.pastEmploymentEnabled ? 'opacity-50' : ''}`}
            >
              <span className="font-medium">Minimum previous employers required</span>
              <input
                type="number"
                min={1}
                max={candidateFormConfig.maxPastEmploymentRecords}
                step={1}
                value={candidateFormConfig.minPastEmploymentRecords}
                onChange={(event) => {
                  const count = Number(event.target.value);
                  if (
                    Number.isInteger(count) &&
                    count >= 1 &&
                    count <= candidateFormConfig.maxPastEmploymentRecords
                  )
                    updateMinPastEmploymentRecords(count);
                }}
                aria-label="Minimum previous employers required"
                disabled={
                  !canManageAccess ||
                  candidateFormSaving ||
                  !candidateFormConfig.sections.employment.enabled ||
                  !candidateFormConfig.pastEmploymentEnabled
                }
                className="w-20 rounded-md border border-[var(--border)] bg-[var(--background)] px-2 py-1.5 text-[11px]"
              />
              <span className="text-[var(--muted)]">
                of up to {candidateFormConfig.maxPastEmploymentRecords}
              </span>
            </label>
            <label className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-[var(--border)] p-3 text-[11px]">
              <span className="font-medium">
                Maximum past employment records candidates can add
              </span>
              <input
                type="number"
                min={1}
                max={50}
                step={1}
                value={candidateFormConfig.maxPastEmploymentRecords}
                onChange={(event) => {
                  const count = Number(event.target.value);
                  if (Number.isInteger(count) && count >= 1 && count <= 50)
                    updateMaxPastEmploymentRecords(count);
                }}
                aria-label="Maximum past employment records"
                disabled={
                  !canManageAccess ||
                  candidateFormSaving ||
                  !candidateFormConfig.sections.employment.enabled ||
                  !candidateFormConfig.pastEmploymentEnabled
                }
                className="w-20 rounded-md border border-[var(--border)] bg-[var(--background)] px-2 py-1.5 text-[11px]"
              />
              <span className="text-[var(--muted)]">records (1-50)</span>
            </label>
            <label className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-[var(--border)] p-3 text-[11px]">
              <span className="font-medium">
                Apply employment document requirements to the first
              </span>
              <select
                value={candidateFormConfig.requiredEmploymentEmployerCount}
                onChange={(event) =>
                  updateRequiredEmploymentEmployerCount(Number(event.target.value))
                }
                disabled={
                  !canManageAccess ||
                  candidateFormSaving ||
                  !candidateFormConfig.sections.employment.enabled
                }
                className="rounded-md border border-[var(--border)] bg-[var(--background)] px-2 py-1.5 text-[11px]"
              >
                {Array.from({ length: 10 }, (_, index) => index + 1).map((count) => (
                  <option key={count} value={count}>
                    {count}
                  </option>
                ))}
              </select>
              <span className="font-medium">
                {candidateFormConfig.currentEmploymentEnabled &&
                candidateFormConfig.includeCurrentEmployerInDocumentRequirements
                  ? 'employers (including the current employer)'
                  : 'past employers (current employer excluded)'}
              </span>
            </label>
            <label className="mt-3 flex items-start gap-2 rounded-lg border border-[var(--border)] p-3 text-[11px]">
              <input
                type="checkbox"
                checked={
                  candidateFormConfig.currentEmploymentEnabled &&
                  candidateFormConfig.includeCurrentEmployerInDocumentRequirements
                }
                onChange={(event) =>
                  updateIncludeCurrentEmployerInDocumentRequirements(event.target.checked)
                }
                disabled={
                  !canManageAccess ||
                  candidateFormSaving ||
                  !candidateFormConfig.sections.employment.enabled ||
                  !candidateFormConfig.currentEmploymentEnabled
                }
                className="mt-0.5 accent-[var(--primary)]"
              />
              <span>
                <span className="block font-semibold">
                  Include current employer in required document count
                </span>
                <span className="mt-0.5 block text-[var(--muted)]">
                  When unchecked, the selected count applies to past employers only.
                </span>
              </span>
            </label>
            <label
              className={`mt-3 flex items-start gap-2 rounded-lg border border-[var(--border)] p-3 text-[11px] ${!candidateFormConfig.employmentDocuments.some((document) => document.enabled) ? 'opacity-50' : ''}`}
            >
              <input
                type="checkbox"
                checked={candidateFormConfig.requireEmploymentDocumentPerEmployer}
                onChange={(event) =>
                  updateEmploymentDocumentPerEmployerRequirement(event.target.checked)
                }
                disabled={
                  !canManageAccess ||
                  candidateFormSaving ||
                  !candidateFormConfig.sections.employment.enabled ||
                  !candidateFormConfig.employmentDocuments.some((document) => document.enabled)
                }
                className="mt-0.5 accent-[var(--primary)]"
              />
              <span>
                <span className="block font-semibold">
                  Candidate must upload at least one enabled employment document
                </span>
                <span className="mt-0.5 block text-[var(--muted)]">
                  Any one enabled type satisfies this requirement for each of the selected
                  employers. Individual “Candidate must upload” selections below are still required
                  for those employers.
                </span>
              </span>
            </label>
            <div className="mt-3 space-y-2">
              {CANDIDATE_EMPLOYMENT_DOCUMENT_TYPES.map(({ type, label }) => {
                const document = candidateFormConfig.employmentDocuments.find(
                  (item) => item.type === type,
                );
                const enabled = document?.enabled ?? false;
                const required = document?.required ?? false;
                return (
                  <div
                    key={type}
                    className="grid gap-3 rounded-lg border border-[var(--border)] p-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"
                  >
                    <label className="flex items-center gap-2 text-[12px] font-medium">
                      <input
                        type="checkbox"
                        checked={enabled}
                        onChange={(event) =>
                          updateEmploymentDocument(type, 'enabled', event.target.checked)
                        }
                        disabled={
                          !canManageAccess ||
                          candidateFormSaving ||
                          !candidateFormConfig.sections.employment.enabled
                        }
                        className="accent-[var(--primary)]"
                      />
                      {label}
                      {required && (
                        <span className="font-bold text-red-600" aria-hidden="true">
                          *
                        </span>
                      )}
                    </label>
                    <label
                      className={`flex items-center gap-2 text-[11px] ${!enabled ? 'opacity-50' : ''}`}
                    >
                      <input
                        type="checkbox"
                        checked={required}
                        onChange={(event) =>
                          updateEmploymentDocument(type, 'required', event.target.checked)
                        }
                        disabled={
                          !canManageAccess ||
                          candidateFormSaving ||
                          !enabled ||
                          !candidateFormConfig.sections.employment.enabled
                        }
                        className="accent-[var(--primary)]"
                      />
                      Candidate must upload
                    </label>
                  </div>
                );
              })}
            </div>
              </>
            )}
          </div>
          <div
            id="candidate-custom-form-settings"
            className="mt-6 scroll-mt-24 rounded-xl border border-[var(--border)] p-4"
          >
            <h3 className="text-[13px] font-semibold">Client-specific candidate forms</h3>
            <p className="mt-1 text-[11px] leading-5 text-[var(--muted)]">
              Upload a PDF or Microsoft Word (DOC/DOCX) template for candidates to download,
              complete and upload back. Mark forms required to show them in the candidate’s pending
              documents and prevent consent until they are uploaded. Templates are scoped to this
              client and limited to 10 MB each.
            </p>
            {candidateFormConfig.customForms.some(
              (form) =>
                form.category !== 'BGV' && form.category !== 'POLICE_VERIFICATION',
            ) && (
              <div className="mt-3 space-y-2">
                {candidateFormConfig.customForms
                  .filter(
                    (form) =>
                      form.category !== 'BGV' && form.category !== 'POLICE_VERIFICATION',
                  )
                  .map((form) => (
                    <div
                      key={form.id}
                      className="flex flex-wrap items-center gap-3 rounded-lg border border-[var(--border)] p-3"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[12px] font-semibold">
                          {form.name}
                          {form.required && (
                            <span className="ml-1 text-red-600" aria-hidden="true">
                              *
                            </span>
                          )}
                        </span>
                        <span className="block text-[10px] text-[var(--muted)]">
                          {form.category.replaceAll('_', ' ').toLowerCase()} · {form.fileName}
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() => void viewCandidateTemplate(form.id)}
                        disabled={!canManageAccess || candidateTemplateViewing === form.id}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--primary)] disabled:opacity-50"
                      >
                        <Eye size={14} />
                        {candidateTemplateViewing === form.id ? 'Opening…' : 'View'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void downloadCandidateTemplate(form.id, form.fileName)}
                        disabled={!canManageAccess || candidateTemplateDownloading === form.id}
                        className="text-[11px] font-medium text-[var(--primary)] disabled:opacity-50"
                      >
                        {candidateTemplateDownloading === form.id
                          ? 'Downloading…'
                          : 'Download template'}
                      </button>
                      <button
                        type="button"
                        onClick={() => startCandidateTemplateEdit(form)}
                        disabled={!canManageAccess || candidateFormSaving}
                        aria-label={`Edit ${form.name}`}
                        className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] px-2 py-1 text-[11px] font-medium text-[var(--foreground)] hover:border-[var(--primary)] disabled:opacity-50"
                      >
                        <Pencil size={13} />
                        Edit
                      </button>
                      <label className="flex items-center gap-1.5 text-[11px]">
                        <input
                          type="checkbox"
                          checked={form.enabled}
                          onChange={(event) =>
                            updateCustomForm(form.id, 'enabled', event.target.checked)
                          }
                          disabled={!canManageAccess || candidateFormSaving}
                          className="accent-[var(--primary)]"
                        />
                        Send
                      </label>
                      <label
                        className={`flex items-center gap-1.5 text-[11px] ${!form.enabled ? 'opacity-50' : ''}`}
                      >
                        <input
                          type="checkbox"
                          checked={form.required}
                          onChange={(event) =>
                            updateCustomForm(form.id, 'required', event.target.checked)
                          }
                          disabled={!canManageAccess || candidateFormSaving || !form.enabled}
                          className="accent-[var(--primary)]"
                        />
                        Required before consent
                      </label>
                      <button
                        type="button"
                        onClick={() => void deleteCandidateTemplate(form.id)}
                        disabled={!canManageAccess || candidateFormSaving}
                        aria-label={`Remove ${form.name}`}
                        className="rounded-md p-1.5 text-red-600 hover:bg-red-50 disabled:opacity-50"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  ))}
              </div>
            )}
            <form
              id="candidate-template-upload"
              onSubmit={uploadCandidateTemplate}
              className="mt-4 grid gap-3 sm:grid-cols-2"
            >
              <label className="text-[11px] font-medium">
                Form name
                <input
                  required
                  maxLength={100}
                  value={candidateTemplateName}
                  onChange={(event) => setCandidateTemplateName(event.target.value)}
                  placeholder="Background verification form"
                  disabled={!canManageAccess || candidateFormSaving}
                  className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-[12px]"
                />
              </label>
              <label className="text-[11px] font-medium">
                Portal section
                <select
                  value={candidateTemplateCategory}
                  onChange={(event) => setCandidateTemplateCategory(event.target.value)}
                  disabled={!canManageAccess || candidateFormSaving}
                  className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-[12px]"
                >
                  <option value="CIBIL">CIBIL</option>
                  <option value="REFERENCE">Reference check</option>
                  <option value="COURT">Court check</option>
                  <option value="WORLD">World check</option>
                  <option value="SOCIAL_MEDIA">Social media</option>
                  <option value="OTHER_CHECKS">Other checks</option>
                  <option value="IDENTITY">Identity</option>
                  <option value="EDUCATION">Education</option>
                  <option value="EMPLOYMENT">Employment</option>
                  <option value="OTHER">Other documents</option>
                </select>
              </label>
              <label className="text-[11px] font-medium">
                Form template (PDF, DOC, DOCX)
                <input
                  ref={candidateTemplateFileRef}
                  required
                  type="file"
                  accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.ms-word,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                  onChange={(event) => setCandidateTemplateFile(event.target.files?.[0] ?? null)}
                  disabled={!canManageAccess || candidateFormSaving}
                  className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-[12px]"
                />
              </label>
              <label className="flex items-center gap-2 self-end pb-2 text-[11px]">
                <input
                  type="checkbox"
                  checked={candidateTemplateRequired}
                  onChange={(event) => setCandidateTemplateRequired(event.target.checked)}
                  disabled={!canManageAccess || candidateFormSaving}
                  className="accent-[var(--primary)]"
                />
                Candidate must upload completed form
              </label>
              <button
                type="submit"
                disabled={!canManageAccess || candidateFormSaving || !candidateTemplateFile}
                className="rounded-lg bg-[var(--primary)] px-4 py-2.5 text-[12px] font-semibold text-[var(--primary-foreground)] disabled:opacity-50 sm:col-span-2"
              >
                {candidateFormSaving ? 'Saving…' : 'Upload form template'}
              </button>
            </form>
            {candidateTemplateEditing && (
              <div
                className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
                role="presentation"
              >
                <section
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="edit-candidate-template-title"
                  className="w-full max-w-lg rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xl"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <h3 id="edit-candidate-template-title" className="text-[15px] font-semibold">
                        {candidateTemplateEditing.category === 'BGV'
                          ? 'Replace BGV template'
                          : 'Edit candidate form'}
                      </h3>
                      <p className="mt-1 text-[11px] text-[var(--muted)]">
                        Current file: {candidateTemplateEditing.fileName}. Choose a replacement
                        file or leave it unchanged.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setCandidateTemplateEditing(null)}
                      aria-label="Close edit form"
                      className="rounded-md p-1 text-[var(--muted)] hover:bg-[var(--surface-muted)]"
                    >
                      <X size={18} />
                    </button>
                  </div>
                  <form onSubmit={saveCandidateTemplateEdit} className="mt-4 space-y-3">
                    <label className="block text-[11px] font-medium">
                      Form name
                      <input
                        required
                        maxLength={100}
                        value={candidateTemplateEditName}
                        onChange={(event) => setCandidateTemplateEditName(event.target.value)}
                        disabled={candidateFormSaving}
                        className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-[12px]"
                      />
                    </label>
                    <label className="block text-[11px] font-medium">
                      Portal section
                      <select
                        value={candidateTemplateEditCategory}
                        onChange={(event) =>
                          setCandidateTemplateEditCategory(
                            event.target.value as CandidateCustomFormCategory,
                          )
                        }
                        disabled={candidateFormSaving}
                        className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-[12px]"
                      >
                        <option value="BGV">BGV form</option>
                        <option value="CIBIL">CIBIL</option>
                        <option value="POLICE_VERIFICATION">Police verification</option>
                        <option value="REFERENCE">Reference check</option>
                        <option value="COURT">Court check</option>
                        <option value="WORLD">World check</option>
                        <option value="SOCIAL_MEDIA">Social media</option>
                        <option value="OTHER_CHECKS">Other checks</option>
                        <option value="IDENTITY">Identity</option>
                        <option value="EDUCATION">Education</option>
                        <option value="EMPLOYMENT">Employment</option>
                        <option value="OTHER">Other documents</option>
                      </select>
                    </label>
                    <label className="block text-[11px] font-medium">
                      Replace template (optional)
                      <input
                        type="file"
                        accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.ms-word,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                        onChange={(event) =>
                          setCandidateTemplateEditFile(event.target.files?.[0] ?? null)
                        }
                        disabled={candidateFormSaving}
                        className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-[12px]"
                      />
                      <span className="mt-1 block font-normal text-[var(--muted)]">
                        Leave empty to keep the current file. Maximum size: 10 MB.
                      </span>
                    </label>
                    <div className="flex justify-end gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => setCandidateTemplateEditing(null)}
                        disabled={candidateFormSaving}
                        className="rounded-lg border border-[var(--border)] px-3 py-2 text-[11px] font-semibold disabled:opacity-50"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={candidateFormSaving}
                        className="rounded-lg bg-[var(--primary)] px-4 py-2 text-[11px] font-semibold text-[var(--primary-foreground)] disabled:opacity-50"
                      >
                        {candidateFormSaving
                          ? 'Saving…'
                          : candidateTemplateEditFile
                            ? 'Replace template'
                            : 'Save changes'}
                      </button>
                    </div>
                  </form>
                </section>
              </div>
            )}
          </div>
          {candidateFormError && (
            <p role="alert" className="mt-3 text-[12px] text-[#FF6B6B]">
              {candidateFormError}
            </p>
          )}
          {candidateFormSaved && (
            <p role="status" className="mt-3 text-[12px] text-emerald-700">
              Candidate form settings saved.
            </p>
          )}
          <button
            type="button"
            onClick={() => void saveCandidateForm()}
            disabled={!canManageAccess || candidateFormSaving}
            className="mt-5 rounded-lg bg-[var(--primary)] px-4 py-2.5 text-[12px] font-semibold text-[var(--primary-foreground)] disabled:opacity-50"
          >
            {candidateFormSaving ? 'Saving…' : 'Save candidate form'}
          </button>
        </section>
      )}

      {tab === 'portal-access' && (
        <div className="space-y-5">
          <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-[14px] font-semibold">Reusable client portal roles</h2>
                <p className="mt-1 text-[11px] text-[var(--muted)]">
                  Save permission sets once and assign them to multiple users. Updating a role
                  updates permissions for users assigned to it.
                </p>
              </div>
              <span className="rounded-full bg-[var(--primary)]/10 px-2.5 py-1 text-[10px] font-semibold text-[var(--primary)]">
                {portalRoles.length} role{portalRoles.length === 1 ? '' : 's'}
              </span>
            </div>
            {portalRoles.length > 0 && (
              <div className="mt-3 divide-y divide-[var(--border)] rounded-xl border border-[var(--border)]">
                {portalRoles.map((role) => (
                  <div
                    key={role.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="text-[12px] font-semibold">{role.name}</p>
                      <p className="mt-0.5 text-[10px] text-[var(--muted)]">
                        {role.permissions.length} permission(s)
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => editPortalRolePreset(role)}
                        className="rounded-lg border border-[var(--border)] px-3 py-1.5 text-[10px] font-semibold"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => void removePortalRolePreset(role)}
                        className="rounded-lg border border-rose-500/30 px-3 py-1.5 text-[10px] font-semibold text-rose-700"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
          <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--primary)]/10 text-[var(--primary)]">
                <UserPlus size={18} />
              </span>
              <div>
                <h2 className="text-[15px] font-semibold">Create client portal access</h2>
                <p className="mt-1 text-[12px] leading-5 text-[var(--muted)]">
                  Choose how the user will receive login access. Access is limited to this client
                  and the permissions you select.
                </p>
              </div>
            </div>
            <form onSubmit={submitPortalInvite} className="mt-5 space-y-4">
              <fieldset>
                <legend className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                  Account setup
                </legend>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label
                    className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 ${portalAccountMethod === 'INVITATION' ? 'border-[var(--primary)] bg-[var(--primary)]/5' : 'border-[var(--border)]'}`}
                  >
                    <input
                      type="radio"
                      name="portal-account-method"
                      value="INVITATION"
                      checked={portalAccountMethod === 'INVITATION'}
                      onChange={() => {
                        setPortalAccountMethod('INVITATION');
                        setPortalPassword('');
                        setPortalPasswordConfirm('');
                        setPortalInviteError(null);
                        setPortalInviteSuccess(null);
                      }}
                      className="mt-0.5 accent-[var(--primary)]"
                    />
                    <span>
                      <span className="block text-[12px] font-semibold">Send invitation link</span>
                      <span className="mt-0.5 block text-[10px] leading-4 text-[var(--muted)]">
                        Email a secure link so the user can set their own password.
                      </span>
                    </span>
                  </label>
                  <label
                    className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 ${portalAccountMethod === 'PASSWORD' ? 'border-[var(--primary)] bg-[var(--primary)]/5' : 'border-[var(--border)]'}`}
                  >
                    <input
                      type="radio"
                      name="portal-account-method"
                      value="PASSWORD"
                      checked={portalAccountMethod === 'PASSWORD'}
                      onChange={() => {
                        setPortalAccountMethod('PASSWORD');
                        setPortalInviteError(null);
                        setPortalInviteSuccess(null);
                      }}
                      className="mt-0.5 accent-[var(--primary)]"
                    />
                    <span>
                      <span className="block text-[12px] font-semibold">
                        Set a temporary password
                      </span>
                      <span className="mt-0.5 block text-[10px] leading-4 text-[var(--muted)]">
                        Create the account now and securely share the password with the user.
                      </span>
                    </span>
                  </label>
                </div>
              </fieldset>
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="text-[11px] font-medium text-[var(--muted)]">
                  First name
                  <input
                    required
                    value={portalInvite.firstName}
                    onChange={(event) =>
                      setPortalInvite((current) => ({ ...current, firstName: event.target.value }))
                    }
                    className="mt-1.5 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-[13px] text-[var(--foreground)] outline-none focus:border-[var(--primary)]"
                  />
                </label>
                <label className="text-[11px] font-medium text-[var(--muted)]">
                  Last name
                  <input
                    required
                    value={portalInvite.lastName}
                    onChange={(event) =>
                      setPortalInvite((current) => ({ ...current, lastName: event.target.value }))
                    }
                    className="mt-1.5 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-[13px] text-[var(--foreground)] outline-none focus:border-[var(--primary)]"
                  />
                </label>
                <label className="text-[11px] font-medium text-[var(--muted)]">
                  Email address
                  <input
                    required
                    type="email"
                    value={portalInvite.email}
                    onChange={(event) =>
                      setPortalInvite((current) => ({ ...current, email: event.target.value }))
                    }
                    className="mt-1.5 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-[13px] text-[var(--foreground)] outline-none focus:border-[var(--primary)]"
                  />
                </label>
              </div>
              <label className="block max-w-md text-[11px] font-medium text-[var(--muted)]">
                Access role
                <select
                  value={portalInviteRoleId}
                  onChange={(event) => setPortalInviteRoleId(event.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-[12px] text-[var(--foreground)]"
                >
                  <option value="">Choose permissions manually</option>
                  {portalRoles.map((role) => (
                    <option key={role.id} value={role.id}>
                      {role.name}
                    </option>
                  ))}
                </select>
                {portalInviteRoleId && (
                  <span className="mt-1 block font-normal">
                    Permissions are inherited from the selected role preset.
                  </span>
                )}
              </label>
              {portalAccountMethod === 'PASSWORD' && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="text-[11px] font-medium text-[var(--muted)]">
                    Temporary password
                    <input
                      required
                      type="password"
                      autoComplete="new-password"
                      minLength={8}
                      maxLength={128}
                      value={portalPassword}
                      onChange={(event) => setPortalPassword(event.target.value)}
                      disabled={portalInviteSubmitting}
                      className="mt-1.5 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-[13px] text-[var(--foreground)] outline-none focus:border-[var(--primary)]"
                    />
                  </label>
                  <label className="text-[11px] font-medium text-[var(--muted)]">
                    Confirm password
                    <input
                      required
                      type="password"
                      autoComplete="new-password"
                      minLength={8}
                      maxLength={128}
                      value={portalPasswordConfirm}
                      onChange={(event) => setPortalPasswordConfirm(event.target.value)}
                      disabled={portalInviteSubmitting}
                      className="mt-1.5 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-[13px] text-[var(--foreground)] outline-none focus:border-[var(--primary)]"
                    />
                  </label>
                  <p className="text-[11px] leading-4 text-[var(--muted)] sm:col-span-2">
                    The password is stored securely and can be used to sign in immediately. Share it
                    with the user through a secure channel, not email.
                  </p>
                </div>
              )}

              {!portalInviteRoleId && <fieldset>
                <legend className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                  Portal permissions
                </legend>
                <div className="grid gap-2 sm:grid-cols-2">
                  {PORTAL_PERMISSION_OPTIONS.map((option) => (
                    <label
                      key={option.key}
                      className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-[var(--border)] p-3 hover:bg-[var(--surface-muted)]"
                    >
                      <input
                        type="checkbox"
                        checked={portalInvitePermissions.includes(option.key)}
                        onChange={() => togglePortalInvitePermission(option.key)}
                        className="mt-0.5 accent-[var(--primary)]"
                      />
                      <span>
                        <span className="block text-[12px] font-medium text-[var(--foreground)]">
                          {option.label}
                        </span>
                        <span className="mt-0.5 block text-[10px] leading-4 text-[var(--muted)]">
                          {option.description}
                        </span>
                      </span>
                    </label>
                  ))}
                </div>
                <div className="mt-3 flex flex-wrap items-end gap-2 border-t border-[var(--border)] pt-3">
                  <label className="min-w-48 flex-1 text-[10px] font-medium text-[var(--muted)]">
                    {portalRoleEditingId ? 'Edit role name' : 'Save these permissions as a role'}
                    <input
                      value={portalRoleName}
                      onChange={(event) => setPortalRoleName(event.target.value)}
                      maxLength={100}
                      placeholder="e.g. Hiring manager"
                      className="mt-1 block w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-[11px] text-[var(--foreground)]"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => void savePortalRolePreset()}
                    disabled={
                      !portalRoleName.trim() ||
                      portalRoleSaving ||
                      portalInvitePermissions.length === 0
                    }
                    className="rounded-lg border border-[var(--primary)] px-3 py-2 text-[10px] font-semibold text-[var(--primary)] disabled:opacity-40"
                  >
                    {portalRoleSaving ? 'Saving role…' : portalRoleEditingId ? 'Update role' : 'Save role'}
                  </button>
                  {portalRoleEditingId && (
                    <button
                      type="button"
                      onClick={() => {
                        setPortalRoleEditingId(null);
                        setPortalRoleName('');
                      }}
                      className="rounded-lg border border-[var(--border)] px-3 py-2 text-[10px] font-semibold"
                    >
                      Cancel edit
                    </button>
                  )}
                </div>
              </fieldset>}
              {portalInviteError && (
                <p role="alert" className="text-[12px] text-[#FF6B6B]">
                  {portalInviteError}
                </p>
              )}
              {portalInviteSuccess && (
                <p role="status" className="text-[12px] text-emerald-700">
                  {portalInviteSuccess}
                </p>
              )}
              <button
                type="submit"
                disabled={
                  portalInviteSubmitting ||
                  (!portalInviteRoleId && portalInvitePermissions.length === 0) ||
                  (portalAccountMethod === 'PASSWORD' && portalPassword !== portalPasswordConfirm)
                }
                className="inline-flex items-center gap-2 rounded-lg bg-[var(--primary)] px-4 py-2.5 text-[12px] font-semibold text-[var(--primary-foreground)] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {portalAccountMethod === 'INVITATION' ? (
                  <Mail size={14} />
                ) : (
                  <ShieldCheck size={14} />
                )}
                {portalInviteSubmitting
                  ? portalAccountMethod === 'INVITATION'
                    ? 'Sending invitation…'
                    : 'Creating account…'
                  : portalAccountMethod === 'INVITATION'
                    ? 'Send invitation link'
                    : 'Create login account'}
              </button>
            </form>
          </section>

          <section className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
            <div className="border-b border-[var(--border)] px-5 py-4">
              <h2 className="text-[14px] font-semibold">Client portal accounts</h2>
              <p className="mt-1 text-[11px] text-[var(--muted)]">
                Manage each person’s access to {client.name}.
              </p>
            </div>
            {portalUsersLoading ? (
              <p className="px-5 py-10 text-center text-[12px] text-[var(--muted)]">
                Loading portal users…
              </p>
            ) : portalUsersError ? (
              <p role="alert" className="px-5 py-8 text-center text-[12px] text-[#FF6B6B]">
                {portalUsersError}
              </p>
            ) : portalUsers.length === 0 ? (
              <p className="px-5 py-10 text-center text-[12px] text-[var(--muted)]">
                No portal accounts have been invited yet.
              </p>
            ) : (
              <div className="divide-y divide-[var(--border)]">
                {portalUsers.map((user) => {
                  const draft = portalUserPermissionDrafts[user.id] ?? user.permissions;
                  const dirty = portalUserPermissionDrafts[user.id] !== undefined;
                  const selectedRoleId = portalUserRoleDrafts[user.id] ?? user.roleId ?? '';
                  const roleDirty =
                    portalUserRoleDrafts[user.id] !== undefined &&
                    portalUserRoleDrafts[user.id] !== (user.roleId ?? '');
                  return (
                    <article key={user.id} className="px-5 py-4">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="min-w-0">
                          <p className="truncate text-[13px] font-semibold">
                            {user.firstName} {user.lastName}
                          </p>
                          <p className="mt-0.5 truncate text-[11px] text-[var(--muted)]">
                            {user.email}
                          </p>
                          <span
                            className={`mt-2 inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ${user.status === 'ACTIVE' ? 'bg-emerald-500/10 text-emerald-700' : 'bg-[var(--surface-muted)] text-[var(--muted)]'}`}
                          >
                            {user.status}
                          </span>
                        </div>
                        <div className="flex shrink-0 gap-2">
                          <button
                            type="button"
                            onClick={() => openPortalUserEdit(user)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] px-3 py-2 text-[11px] font-medium hover:bg-[var(--surface-muted)]"
                          >
                            <Pencil size={12} />
                            Edit account
                          </button>
                          <button
                            type="button"
                            onClick={() => void togglePortalUserStatus(user)}
                            className="rounded-lg border border-[var(--border)] px-3 py-2 text-[11px] font-medium hover:bg-[var(--surface-muted)]"
                          >
                            {user.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                          </button>
                          <button
                            type="button"
                            onClick={() => void revokePortalUser(user)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/30 px-3 py-2 text-[11px] font-medium text-rose-700 hover:bg-rose-500/5"
                          >
                            <Trash2 size={12} />
                            Revoke
                          </button>
                        </div>
                      </div>
                      {portalUserEditingId === user.id && (
                        <form
                          onSubmit={savePortalUserDetails}
                          className="mt-4 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] p-4"
                        >
                          <div className="grid gap-3 sm:grid-cols-2">
                            <label className="text-[11px] font-medium text-[var(--muted)]">
                              First name
                              <input
                                required
                                maxLength={100}
                                value={portalUserEditDraft.firstName}
                                onChange={(event) =>
                                  setPortalUserEditDraft((draft) => ({
                                    ...draft,
                                    firstName: event.target.value,
                                  }))
                                }
                                disabled={portalUserEditSaving}
                                className="mt-1.5 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-[12px] text-[var(--foreground)]"
                              />
                            </label>
                            <label className="text-[11px] font-medium text-[var(--muted)]">
                              Last name
                              <input
                                required
                                maxLength={100}
                                value={portalUserEditDraft.lastName}
                                onChange={(event) =>
                                  setPortalUserEditDraft((draft) => ({
                                    ...draft,
                                    lastName: event.target.value,
                                  }))
                                }
                                disabled={portalUserEditSaving}
                                className="mt-1.5 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-[12px] text-[var(--foreground)]"
                              />
                            </label>
                            <label className="text-[11px] font-medium text-[var(--muted)] sm:col-span-2">
                              Email address
                              <input
                                required
                                type="email"
                                maxLength={255}
                                autoComplete="email"
                                value={portalUserEditDraft.email}
                                onChange={(event) =>
                                  setPortalUserEditDraft((draft) => ({
                                    ...draft,
                                    email: event.target.value,
                                  }))
                                }
                                disabled={portalUserEditSaving}
                                className="mt-1.5 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-[12px] text-[var(--foreground)]"
                              />
                            </label>
                            <label className="text-[11px] font-medium text-[var(--muted)]">
                              New password (optional)
                              <input
                                type="password"
                                minLength={8}
                                maxLength={128}
                                autoComplete="new-password"
                                value={portalUserEditDraft.password}
                                onChange={(event) =>
                                  setPortalUserEditDraft((draft) => ({
                                    ...draft,
                                    password: event.target.value,
                                  }))
                                }
                                disabled={portalUserEditSaving}
                                className="mt-1.5 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-[12px] text-[var(--foreground)]"
                              />
                            </label>
                            <label className="text-[11px] font-medium text-[var(--muted)]">
                              Confirm new password
                              <input
                                type="password"
                                minLength={8}
                                maxLength={128}
                                autoComplete="new-password"
                                value={portalUserEditDraft.passwordConfirm}
                                onChange={(event) =>
                                  setPortalUserEditDraft((draft) => ({
                                    ...draft,
                                    passwordConfirm: event.target.value,
                                  }))
                                }
                                disabled={portalUserEditSaving || !portalUserEditDraft.password}
                                className="mt-1.5 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-[12px] text-[var(--foreground)] disabled:opacity-50"
                              />
                            </label>
                          </div>
                          <p className="mt-2 text-[10px] text-[var(--muted)]">
                            Leave both password fields empty to keep the current password. A new
                            password is stored securely and is never displayed.
                          </p>
                          {portalUserEditError && (
                            <p role="alert" className="mt-3 text-[12px] text-[#FF6B6B]">
                              {portalUserEditError}
                            </p>
                          )}
                          <div className="mt-3 flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setPortalUserEditingId(null);
                                setPortalUserEditError(null);
                              }}
                              disabled={portalUserEditSaving}
                              className="rounded-lg border border-[var(--border)] px-3 py-2 text-[11px] font-semibold disabled:opacity-50"
                            >
                              Cancel
                            </button>
                            <button
                              type="submit"
                              disabled={
                                portalUserEditSaving ||
                                Boolean(
                                  portalUserEditDraft.password &&
                                  portalUserEditDraft.password !==
                                    portalUserEditDraft.passwordConfirm,
                                )
                              }
                              className="rounded-lg bg-[var(--primary)] px-3 py-2 text-[11px] font-semibold text-[var(--primary-foreground)] disabled:opacity-50"
                            >
                              {portalUserEditSaving ? 'Saving…' : 'Save account'}
                            </button>
                          </div>
                        </form>
                      )}
                      <div className="mt-3 flex flex-wrap items-end gap-2">
                        <label className="min-w-56 text-[10px] font-medium text-[var(--muted)]">
                          Permission role
                          <select
                            value={selectedRoleId}
                            onChange={(event) =>
                              setPortalUserRoleDrafts((current) => ({
                                ...current,
                                [user.id]: event.target.value,
                              }))
                            }
                            className="mt-1 block w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-[11px] text-[var(--foreground)]"
                          >
                            <option value="">Individual permissions</option>
                            {portalRoles.map((role) => (
                              <option key={role.id} value={role.id}>
                                {role.name}
                              </option>
                            ))}
                          </select>
                        </label>
                        {roleDirty && (
                          <button
                            type="button"
                            onClick={() => void savePortalUserRole(user)}
                            className="rounded-lg bg-[var(--primary)] px-3 py-2 text-[10px] font-semibold text-[var(--primary-foreground)]"
                          >
                            Save role
                          </button>
                        )}
                      </div>
                      <details className="mt-3">
                        <summary className="cursor-pointer text-[11px] font-medium text-[var(--primary)]">
                          Edit permissions ({user.permissions.length})
                        </summary>
                        <div className="mt-3 grid gap-2 sm:grid-cols-2">
                          {PORTAL_PERMISSION_OPTIONS.map((option) => (
                            <label
                              key={option.key}
                              className="flex cursor-pointer items-center gap-2 text-[11px] text-[var(--foreground)]"
                            >
                              <input
                                type="checkbox"
                                checked={draft.includes(option.key)}
                                onChange={() => togglePortalUserPermission(user.id, option.key)}
                                className="accent-[var(--primary)]"
                              />
                              {option.label}
                            </label>
                          ))}
                        </div>
                        {dirty && (
                          <button
                            type="button"
                            onClick={() => void savePortalUserPermissions(user)}
                            className="mt-3 rounded-lg bg-[var(--primary)] px-3 py-2 text-[11px] font-semibold text-[var(--primary-foreground)]"
                          >
                            Save permissions
                          </button>
                        )}
                      </details>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {tab === 'client-portal' && user?.role.isCompanyAdmin && client && (
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--primary)]/10 text-[var(--primary)]">
                <Building2 size={18} />
              </span>
              <div>
                <h2 className="text-[15px] font-semibold">
                  Open {client.name}&apos;s client portal
                </h2>
                <p className="mt-1 max-w-xl text-[12px] leading-5 text-[var(--muted)]">
                  View and manage the client workspace using this client&apos;s portal context.
                  Company-admin access is available for active clients in your company.
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={client.status !== 'ACTIVE'}
              onClick={() => {
                setClientPortalScope(client.id);
                router.push('/client-portal');
              }}
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg bg-[var(--primary)] px-4 py-2.5 text-sm font-semibold text-[var(--primary-foreground)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Building2 size={15} />
              {client.status === 'ACTIVE' ? 'Open client portal' : 'Client is inactive'}
            </button>
          </div>
        </section>
      )}

      {tab === 'default-checks' && client && (
        <section
          aria-label="Client default verification checks"
          className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm sm:p-5"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <h2 className="text-[13px] font-semibold">Default checks for {client.name}</h2>
              <p className="mt-1 max-w-2xl text-[11px] leading-5 text-[var(--muted)]">
                New cases start with these checks. A configured subclient package takes precedence,
                and you can adjust checks for each case.
              </p>
            </div>
            {canManageAccess && (
              <button
                type="button"
                onClick={() => void saveClientDefaultChecks()}
                disabled={clientDefaultChecksSaving}
                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[var(--primary)] px-3.5 py-2.5 text-[12px] font-semibold text-[var(--primary-foreground)] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {clientDefaultChecksSaving ? 'Saving…' : 'Save default checks'}
              </button>
            )}
          </div>
          <div className="mt-4 space-y-3">
            {clientCheckGroups.map((group) => (
              <section
                key={group.label}
                aria-label={group.label}
                className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/30 p-3 sm:p-4"
              >
                <div className="mb-3 flex items-center justify-between gap-3">
                  <h3 className="text-[12px] font-semibold text-[var(--foreground)]">
                    {group.label}
                  </h3>
                  <span className="rounded-full bg-[var(--surface-muted)] px-2 py-0.5 text-[10px] font-medium text-[var(--muted)]">
                    {group.checks.length} {group.checks.length === 1 ? 'check' : 'checks'}
                  </span>
                </div>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {group.checks.map((option) => (
                    <label
                      key={option.type}
                      className={`flex cursor-pointer items-center gap-2.5 rounded-lg border p-3 text-[11px] transition-colors ${
                        clientDefaultChecks.includes(option.type)
                          ? 'border-[var(--primary)]/40 bg-[var(--primary)]/[0.05]'
                          : 'border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-muted)]'
                      } ${canManageAccess ? '' : 'cursor-default'}`}
                    >
                      <input
                        type="checkbox"
                        checked={clientDefaultChecks.includes(option.type)}
                        disabled={!canManageAccess || clientDefaultChecksSaving}
                        onChange={(event) => {
                          setClientDefaultChecksError(null);
                          setClientDefaultChecksMessage(null);
                          setClientDefaultChecks((current) =>
                            event.target.checked
                              ? [...current, option.type]
                              : current.filter((type) => type !== option.type),
                          );
                        }}
                        className="accent-[var(--primary)]"
                      />
                      <FileCheck2
                        size={15}
                        className={
                          clientDefaultChecks.includes(option.type)
                            ? 'text-[var(--primary)]'
                            : 'text-[var(--muted)]'
                        }
                        aria-hidden="true"
                      />
                      <span className="min-w-0 flex-1 truncate font-medium">
                        {getVerificationCheckLabel(option.type, option.label)}
                      </span>
                    </label>
                  ))}
                </div>
              </section>
            ))}
            {clientCheckGroups.length === 0 && (
              <p className="rounded-lg border border-dashed border-[var(--border)] p-4 text-[12px] text-[var(--muted)]">
                No verification checks are available. Contact your super admin to add checks.
              </p>
            )}
          </div>
          {clientDefaultChecksError && (
            <p role="alert" className="mt-3 text-[11px] text-[#FF6B6B]">
              {clientDefaultChecksError}
            </p>
          )}
          {clientDefaultChecksMessage && (
            <p role="status" className="mt-3 text-[11px] text-emerald-700">
              {clientDefaultChecksMessage}
            </p>
          )}
        </section>
      )}

      {tab === 'candidates' && (
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
          <div className="space-y-4 border-b border-[var(--border)] px-4 py-4 sm:px-5 sm:py-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--primary)]">
                  People
                </p>
                <h2 className="mt-0.5 text-[15px] font-semibold">Candidate directory</h2>
                <p className="mt-0.5 text-[12px] text-[var(--muted)]">
                  {candidatesMeta.total} candidates linked to {client.name}
                </p>
                {candidateCreateMessage && (
                  <p role="status" className="mt-1 text-[11px] text-[var(--primary)]">
                    {candidateCreateMessage}
                  </p>
                )}
                {candidateExportError && (
                  <p role="alert" className="mt-1 text-[11px] text-[#FF6B6B]">
                    {candidateExportError}
                  </p>
                )}
              </div>
              <div className="flex shrink-0 flex-wrap gap-2">
                {Boolean(user?.role.isSuperAdmin || permissions.includes('candidate.export')) && (
                  <button
                    type="button"
                    onClick={() => void downloadCandidateExport()}
                    disabled={
                      candidateExporting ||
                      Boolean(
                        candidateDateFrom && candidateDateTo && candidateDateFrom > candidateDateTo,
                      )
                    }
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--border)] px-3.5 py-2.5 text-[12px] font-semibold text-[var(--foreground)] transition-colors hover:border-[var(--primary)] hover:text-[var(--primary)] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Download size={14} />
                    {candidateExporting ? 'Preparing…' : 'Download Excel'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    router.push(
                      `/company/candidates?clientId=${encodeURIComponent(client.id)}&bulkAdd=1`,
                    )
                  }
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--border)] px-3.5 py-2.5 text-[12px] font-semibold text-[var(--foreground)] transition-colors hover:border-[var(--primary)] hover:text-[var(--primary)]"
                >
                  <FileSpreadsheet size={14} /> Bulk add
                </button>
                <button
                  type="button"
                  onClick={() => setCandidateModalOpen(true)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[var(--primary)] px-3.5 py-2.5 text-[12px] font-semibold text-[var(--primary-foreground)] transition-opacity hover:opacity-90"
                >
                  <Users size={14} /> Add candidate
                </button>
              </div>
            </div>
            <ClientSummaryCards
              ariaLabel="Client candidate summary"
              cards={CLIENT_CANDIDATE_SUMMARY_CARDS}
              selectedStatus={candidateStatusFilter}
              counts={candidateSummaryCounts}
              loading={candidateSummaryLoading}
              onSelect={(status) => {
                setCandidateStatusFilter(status);
                setCandidatesPage(1);
              }}
            />
            {candidateSummaryError && (
              <p role="alert" className="text-[11px] text-[#FF6B6B]">
                {candidateSummaryError}
              </p>
            )}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-7">
              <label className="relative min-w-0 text-[10px] font-medium text-[var(--muted)] xl:col-span-2">
                Search candidates
                <Search size={13} className="absolute left-2.5 top-[31px] text-[var(--muted)]" />
                <input
                  value={candidateSearch}
                  onChange={(event) => {
                    setCandidateSearch(event.target.value);
                    setCandidatesPage(1);
                  }}
                  placeholder="Name, reference, email or mobile"
                  className="mt-1 block w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] py-2.5 pl-8 pr-3 text-[12px] text-[var(--foreground)]"
                />
              </label>
              <label className="min-w-0 text-[10px] font-medium text-[var(--muted)]">
                Subclient
                <select
                  value={subclientFilter}
                  onChange={(event) => {
                    setSubclientFilter(event.target.value);
                    setCandidatesPage(1);
                  }}
                  className="mt-1 block w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-[12px] text-[var(--foreground)]"
                >
                  <option value="">All candidates</option>
                  <option value="none">Client only (no subclient)</option>
                  {subclients.map((subclient) => (
                    <option key={subclient.id} value={subclient.id}>
                      {subclient.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="min-w-0 text-[10px] font-medium text-[var(--muted)]">
                Status
                <select
                  value={candidateStatusFilter}
                  onChange={(event) => {
                    setCandidateStatusFilter(event.target.value as CandidateStatus | '');
                    setCandidatesPage(1);
                  }}
                  className="mt-1 block w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-[12px] text-[var(--foreground)]"
                >
                  <option value="">All statuses</option>
                  {CANDIDATE_STATUSES.map((status) => (
                    <option key={status} value={status}>
                      {candidateStatusLabel(status)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="min-w-0 text-[10px] font-medium text-[var(--muted)]">
                Added from
                <input
                  type="date"
                  value={candidateDateFrom}
                  onChange={(event) => {
                    const value = event.target.value;
                    setCandidateDateFrom(value);
                    if (candidateDateTo && value > candidateDateTo) setCandidateDateTo('');
                    setCandidatesPage(1);
                  }}
                  className="mt-1 block w-full min-w-0 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-[12px] text-[var(--foreground)]"
                />
              </label>
              <label className="min-w-0 text-[10px] font-medium text-[var(--muted)]">
                Added to
                <input
                  type="date"
                  value={candidateDateTo}
                  min={candidateDateFrom || undefined}
                  onChange={(event) => {
                    setCandidateDateTo(event.target.value);
                    setCandidatesPage(1);
                  }}
                  className="mt-1 block w-full min-w-0 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-[12px] text-[var(--foreground)]"
                />
              </label>
              <label className="min-w-0 text-[10px] font-medium text-[var(--muted)]">
                Added order
                <select
                  value={candidateSortOrder}
                  onChange={(event) => {
                    setCandidateSortOrder(event.target.value as 'asc' | 'desc');
                    setCandidatesPage(1);
                  }}
                  className="mt-1 block w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-[12px] text-[var(--foreground)]"
                  aria-label="Sort candidates by added date"
                >
                  <option value="desc">Newest first</option>
                  <option value="asc">Oldest first</option>
                </select>
              </label>
            </div>
            <p className="text-[11px] text-[var(--muted)]">
              Showing {candidatesMeta.total} matching candidate
              {candidatesMeta.total === 1 ? '' : 's'}
              {candidateDateFrom || candidateDateTo
                ? ` · Added ${candidateDateFrom || 'any time'} to ${candidateDateTo || 'present'}`
                : ''}
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[740px] text-left text-[13px]">
              <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)]/60 text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">
                <tr>
                  <th className="px-5 py-3">Reference</th>
                  <th className="px-5 py-3">Candidate</th>
                  <th className="px-5 py-3">Subclient</th>
                  <th className="px-5 py-3">Cases</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {candidatesLoading ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-12 text-center text-[var(--muted)]">
                      Loading candidates…
                    </td>
                  </tr>
                ) : candidatesError ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-12 text-center text-[#FF6B6B]">
                      {candidatesError}
                    </td>
                  </tr>
                ) : candidates.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-14 text-center">
                      <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--primary)]/10 text-[var(--primary)]">
                        <Users size={19} />
                      </div>
                      <p className="mt-3 text-[13px] font-medium">No candidates yet</p>
                      <p className="mt-1 text-[12px] text-[var(--muted)]">
                        Add a candidate to start a verification case for this client.
                      </p>
                    </td>
                  </tr>
                ) : (
                  candidates.map((c) => (
                    <tr
                      key={c.id}
                      role="link"
                      tabIndex={0}
                      aria-label={`Open ${formatCandidateName(c)} in a new tab`}
                      onClick={() =>
                        window.open(`/company/candidate/${c.id}`, '_blank', 'noopener,noreferrer')
                      }
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          window.open(
                            `/company/candidate/${c.id}`,
                            '_blank',
                            'noopener,noreferrer',
                          );
                        }
                      }}
                      className="group cursor-pointer outline-none transition-colors hover:bg-[var(--surface-muted)]/70 focus-visible:bg-[var(--surface-muted)] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--primary)]"
                    >
                      <td className="whitespace-nowrap px-5 py-3.5 font-mono text-[11px] text-[var(--muted)]">
                        {c.candidateCode}
                      </td>
                      <td className="min-w-[220px] px-5 py-3.5">
                        <div className="flex items-center gap-3">
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--primary)]/10 text-[11px] font-semibold text-[var(--primary)]">
                            {initials(formatCandidateName(c))}
                          </span>
                          <span className="min-w-0">
                            <span className="block truncate font-medium text-[var(--foreground)] group-hover:text-[var(--primary)]">
                              {formatCandidateName(c)}
                            </span>
                            <span className="block truncate text-[11px] text-[var(--muted)]">
                              {c.email || 'No email provided'}
                            </span>
                          </span>
                        </div>
                      </td>
                      <td className="px-5 py-3.5 text-[11px] text-[var(--muted)]">
                        {c.subclient?.name || 'Client'}
                      </td>
                      <td className="px-5 py-3.5">
                        <span className="inline-flex min-w-8 justify-center rounded-md bg-[var(--surface-muted)] px-2 py-1 font-mono text-[11px] tabular-nums">
                          {c.bgvCaseCount ?? 0}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-1 text-[10px] font-semibold ${c.status === 'COMPLETED' || c.status === 'DETAILS_SUBMITTED' ? 'bg-[#159A7A]/10 text-[#147A68]' : c.status === 'WITHDRAWN' || c.status === 'CANCELLED' ? 'bg-[#C94C4C]/10 text-[#B53D3D]' : c.status === 'ON_HOLD' || c.status.includes('PENDING') || c.status.includes('PROGRESS') || c.status === 'INVITED' ? 'bg-[#D88A22]/10 text-[#9B6414]' : 'bg-[var(--surface-muted)] text-[var(--muted)]'}`}
                        >
                          {candidateStatusLabel(c.status)}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <ChevronRight
                          size={16}
                          className="ml-auto text-[var(--muted)] transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--primary)]"
                        />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <div className="flex flex-col items-center gap-2.5 border-t border-[var(--border)] bg-[var(--surface)] px-5 py-3 text-[12px] text-[var(--muted)]">
            <span>
              Showing {candidatesMeta.total === 0 ? 0 : (candidatesPage - 1) * PAGE_SIZE + 1}–
              {Math.min(candidatesPage * PAGE_SIZE, candidatesMeta.total)} of {candidatesMeta.total}
            </span>
            <div className="flex gap-2">
              <button
                disabled={candidatesPage <= 1}
                onClick={() => setCandidatesPage((p) => p - 1)}
                className="rounded-md border border-[var(--border)] px-3 py-1.5 transition-colors hover:bg-[var(--surface-muted)] disabled:cursor-not-allowed disabled:opacity-40"
              >
                Previous
              </button>
              <button
                disabled={candidatesPage >= candidatesMeta.totalPages}
                onClick={() => setCandidatesPage((p) => p + 1)}
                className="rounded-md border border-[var(--border)] px-3 py-1.5 transition-colors hover:bg-[var(--surface-muted)] disabled:cursor-not-allowed disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        </div>
      )}

      {(tab === 'cases' || tab === 'reports') &&
        (() => {
          const isReports = tab === 'reports';
          const rows = isReports ? reports : cases;
          const loadingRows = isReports ? reportsLoading : casesLoading;
          const loadError = isReports ? reportsError : casesError;
          const total = isReports ? reportsTotal : casesTotal;
          const currentPage = isReports ? reportsPage : casesPage;
          const setCurrentPage = isReports ? setReportsPage : setCasesPage;
          const title = isReports
            ? 'Completed verification reports'
            : 'Background verification cases';
          return (
            <>
              {!isReports && (
                <>
                  <ClientSummaryCards
                    ariaLabel="Client BGV case summary"
                    cards={CLIENT_CASE_SUMMARY_CARDS}
                    selectedStatus={caseStatusFilter}
                    counts={caseSummaryCounts}
                    loading={caseSummaryLoading}
                    onSelect={(status) => {
                      setCaseStatusFilter(status);
                      setCasesPage(1);
                    }}
                  />
                  {caseSummaryError && (
                    <p role="alert" className="text-[11px] text-[#FF6B6B]">
                      {caseSummaryError}
                    </p>
                  )}
                </>
              )}
            <section className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-sm">
              <div className="flex flex-col gap-3 border-b border-[var(--border)] bg-gradient-to-r from-[var(--primary)]/10 via-[var(--surface)] to-[var(--surface)] px-5 py-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--primary)]/15 text-[var(--primary)]">
                    {isReports ? <FileText size={19} /> : <FileCheck2 size={19} />}
                  </span>
                  <div>
                    <h2 className="text-[15px] font-semibold">{title}</h2>
                    <p className="mt-0.5 text-[12px] text-[var(--muted)]">
                      {total} record{total === 1 ? '' : 's'} for {client.name}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {!isReports && (
                    <button
                      type="button"
                      onClick={() => {
                        setCaseWizardError(null);
                        setCaseWizardOpen(true);
                      }}
                      disabled={client.status !== 'ACTIVE'}
                      title={
                        client.status === 'ACTIVE'
                          ? 'Create a BGV case for this client'
                          : 'Activate the client before creating a case'
                      }
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[var(--primary)] px-3 py-2 text-[12px] font-semibold text-[var(--primary-foreground)] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <Plus size={14} /> New case
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      router.push(
                        isReports
                          ? '/company/reports'
                          : `/company/bgv-cases?clientId=${encodeURIComponent(client.id)}`,
                      )
                    }
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-[12px] font-semibold text-[var(--foreground)] transition-colors hover:bg-[var(--surface-muted)]"
                  >
                    Open {isReports ? 'reports' : 'all cases'} <ChevronRight size={14} />
                  </button>
                </div>
              </div>
              {loadError && (
                <p
                  role="alert"
                  className="border-b border-[#FF6B6B]/20 bg-[#FF6B6B]/10 px-5 py-3 text-[12px] text-[#FF6B6B]"
                >
                  {loadError}
                </p>
              )}
              {!isReports && (
                <div className="grid gap-3 border-b border-[var(--border)] p-4 sm:grid-cols-2 xl:grid-cols-5">
                  <label className="relative min-w-0 text-[11px] font-medium text-[var(--muted)] xl:col-span-2">
                    Search cases
                    <Search size={14} className="absolute left-3 top-[33px] text-[var(--muted)]" />
                    <input
                      value={caseSearch}
                      onChange={(event) => {
                        setCaseSearch(event.target.value);
                        setCasesPage(1);
                      }}
                      placeholder="Case number or candidate"
                      className="mt-1 block w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] py-2.5 pl-9 pr-3 text-[12px] text-[var(--foreground)]"
                    />
                  </label>
                  <label className="min-w-0 text-[11px] font-medium text-[var(--muted)]">
                    Status
                    <select
                      value={caseStatusFilter}
                      onChange={(event) => {
                        setCaseStatusFilter(event.target.value as BGVCaseStatus | '');
                        setCasesPage(1);
                      }}
                      className="mt-1 block w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-[12px] text-[var(--foreground)]"
                    >
                      <option value="">All statuses</option>
                      {CLIENT_CASE_STATUSES.map((status) => (
                        <option key={status} value={status}>
                          {status.replaceAll('_', ' ')}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="min-w-0 text-[11px] font-medium text-[var(--muted)]">
                    Initiated from
                    <input
                      type="date"
                      value={caseInitiatedFrom}
                      onChange={(event) => {
                        const value = event.target.value;
                        setCaseInitiatedFrom(value);
                        if (caseInitiatedTo && value > caseInitiatedTo)
                          setCaseInitiatedTo('');
                        setCasesPage(1);
                      }}
                      className="mt-1 block w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-[12px] text-[var(--foreground)]"
                    />
                  </label>
                  <label className="min-w-0 text-[11px] font-medium text-[var(--muted)]">
                    Initiated to
                    <input
                      type="date"
                      value={caseInitiatedTo}
                      min={caseInitiatedFrom || undefined}
                      onChange={(event) => {
                        setCaseInitiatedTo(event.target.value);
                        setCasesPage(1);
                      }}
                      className="mt-1 block w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-[12px] text-[var(--foreground)]"
                    />
                  </label>
                  <div className="flex flex-wrap items-end justify-between gap-2 text-[11px] text-[var(--muted)] sm:col-span-2 xl:col-span-5">
                    <span>
                      Showing {casesTotal} matching case{casesTotal === 1 ? '' : 's'} for{' '}
                      {client.name}
                    </span>
                    <label className="inline-flex items-center gap-2">
                      Sort by
                      <select
                        value={caseSortOrder}
                        onChange={(event) => {
                          setCaseSortOrder(event.target.value as 'asc' | 'desc');
                          setCasesPage(1);
                        }}
                        className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-2 text-[12px] text-[var(--foreground)]"
                      >
                        <option value="desc">Newest first</option>
                        <option value="asc">Oldest first</option>
                      </select>
                    </label>
                  </div>
                </div>
              )}
              <div className="overflow-x-auto">
                <table className="w-full min-w-[900px] text-left text-[13px]">
                  <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)]/60 text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">
                    <tr>
                      <th className="px-5 py-3">Case</th>
                      <th className="px-5 py-3">Candidate</th>
                      <th className="px-5 py-3">Subclient</th>
                      <th className="px-5 py-3">Checks</th>
                      <th className="px-5 py-3">{isReports ? 'Completed' : 'Created'}</th>
                      <th className="px-5 py-3">Status</th>
                      <th className="px-5 py-3">Verification status</th>
                      <th className="px-5 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)]">
                    {loadingRows ? (
                      <tr>
                        <td colSpan={8} className="px-5 py-14 text-center text-[var(--muted)]">
                          Loading {isReports ? 'reports' : 'cases'}…
                        </td>
                      </tr>
                    ) : rows.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="px-5 py-16 text-center">
                          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--primary)]/10 text-[var(--primary)]">
                            {isReports ? <FileText size={21} /> : <FileCheck2 size={21} />}
                          </span>
                          <p className="mt-3 text-[13px] font-semibold">
                            {isReports ? 'No completed reports yet' : 'No BGV cases yet'}
                          </p>
                          <p className="mt-1 text-[12px] text-[var(--muted)]">
                            {isReports
                              ? 'Reports appear here when a case is completed.'
                              : 'Cases created for this client will appear here.'}
                          </p>
                        </td>
                      </tr>
                    ) : (
                      rows.map((item) => (
                        <tr
                          key={item.id}
                          role={!isReports ? 'link' : undefined}
                          tabIndex={!isReports ? 0 : undefined}
                          aria-label={
                            !isReports ? `Open BGV case ${item.caseNumber} in a new tab` : undefined
                          }
                          onClick={
                            !isReports
                              ? () =>
                                  window.open(
                                    `/company/bgv-cases/${item.id}`,
                                    '_blank',
                                    'noopener,noreferrer',
                                  )
                              : undefined
                          }
                          onKeyDown={
                            !isReports
                              ? (event) => {
                                  if (event.key === 'Enter' || event.key === ' ') {
                                    event.preventDefault();
                                    window.open(
                                      `/company/bgv-cases/${item.id}`,
                                      '_blank',
                                      'noopener,noreferrer',
                                    );
                                  }
                                }
                              : undefined
                          }
                          className={`transition-colors hover:bg-[var(--surface-muted)]/60 ${!isReports ? 'cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[var(--primary)]' : ''}`}
                        >
                          <td className="px-5 py-3.5">
                            <button
                              type="button"
                              onClick={(event) => {
                                event.stopPropagation();
                                window.open(
                                  `/company/bgv-cases/${item.id}`,
                                  '_blank',
                                  'noopener,noreferrer',
                                );
                              }}
                              className="font-mono text-[12px] font-semibold text-[var(--primary)] hover:underline"
                            >
                              {item.caseNumber}
                            </button>
                            {item.packageName && (
                              <p className="mt-0.5 text-[11px] text-[var(--muted)]">
                                {item.packageName}
                              </p>
                            )}
                          </td>
                          <td className="px-5 py-3.5">
                            <p className="font-medium">
                              {item.candidate ? formatCandidateName(item.candidate) : 'Candidate'}
                            </p>
                            <p className="text-[11px] text-[var(--muted)]">
                              {item.candidate?.candidateCode || '—'}
                            </p>
                          </td>
                          <td className="px-5 py-3.5 text-[11px] text-[var(--muted)]">
                            {item.subclient?.name || 'Client'}
                          </td>
                          <td className="px-5 py-3.5">
                            <VerificationCheckIcons
                              checks={
                                item.verificationChecks?.length
                                  ? item.verificationChecks
                                  : (item.checks ?? []).map((check) => ({
                                      type: check.type,
                                      label: check.checkType?.label,
                                      status: check.status,
                                    }))
                              }
                            />
                          </td>
                          <td className="px-5 py-3.5 text-[12px] text-[var(--muted)]">
                            {dateLabel(isReports ? item.completedAt : item.createdAt)}
                          </td>
                          <td className="px-5 py-3.5">
                            <span
                              className={`inline-flex rounded-full px-2.5 py-1 text-[10px] font-semibold ${item.status === 'COMPLETED' ? 'bg-emerald-500/10 text-emerald-700' : item.status === 'CANCELLED' || item.status === 'ON_HOLD' ? 'bg-amber-500/10 text-amber-700' : 'bg-sky-500/10 text-sky-700'}`}
                            >
                              {item.status.replaceAll('_', ' ')}
                            </span>
                          </td>
                          <td className="px-5 py-3.5">
                            {(() => {
                              const verification = isReports
                                ? getReportVerificationStatus(item.reportVerificationStatus)
                                : getVerificationStatus(item.verificationStatuses);
                              return (
                                <span
                                  className={`inline-flex rounded-full px-2.5 py-1 text-[10px] font-semibold ${verification.className}`}
                                >
                                  {verification.label}
                                </span>
                              );
                            })()}
                          </td>
                          <td className="px-5 py-3.5 text-right">
                            {isReports && (
                              <button
                                type="button"
                                onClick={() => void downloadReport(item)}
                                disabled={recordAction === `report-${item.id}`}
                                title="Download report"
                                aria-label={`Download report for ${item.caseNumber}`}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] px-2.5 py-1.5 text-[11px] font-semibold hover:bg-[var(--surface-muted)] disabled:opacity-50"
                              >
                                <Download size={13} />
                                {recordAction === `report-${item.id}` ? 'Preparing…' : 'PDF'}
                              </button>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
              <div className="flex flex-col items-center gap-2.5 border-t border-[var(--border)] bg-[var(--surface)] px-5 py-3 text-[11px] text-[var(--muted)]">
                <span>
                  {total
                    ? `${(currentPage - 1) * RECORD_PAGE_SIZE + 1}–${Math.min(currentPage * RECORD_PAGE_SIZE, total)} of ${total}`
                    : '0 records'}
                </span>
                <div className="flex justify-center gap-2">
                  <button
                    type="button"
                    disabled={currentPage <= 1 || loadingRows}
                    onClick={() => setCurrentPage((value) => Math.max(1, value - 1))}
                    className="rounded-md border border-[var(--border)] px-3 py-1.5 hover:bg-[var(--surface-muted)] disabled:opacity-40"
                    aria-label="Previous page"
                  >
                    <ChevronLeft size={14} />
                    <span className="ml-1">Previous</span>
                  </button>
                  <button
                    type="button"
                    disabled={currentPage >= Math.ceil(total / RECORD_PAGE_SIZE) || loadingRows}
                    onClick={() => setCurrentPage((value) => value + 1)}
                    className="inline-flex items-center rounded-md border border-[var(--border)] px-3 py-1.5 hover:bg-[var(--surface-muted)] disabled:opacity-40"
                    aria-label="Next page"
                  >
                    Next
                    <span className="ml-1">
                      <ChevronRight size={14} />
                    </span>
                  </button>
                </div>
              </div>
            </section>
            </>
          );
        })()}

      {tab === 'invoices' && (
        <section className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-sm">
          <div className="flex flex-col gap-3 border-b border-[var(--border)] bg-gradient-to-r from-[#E7A83E]/15 via-[var(--surface)] to-[var(--surface)] px-5 py-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#E7A83E]/15 text-[#B87512]">
                <Receipt size={19} />
              </span>
              <div>
                <h2 className="text-[15px] font-semibold">Client invoices</h2>
                <p className="mt-0.5 text-[12px] text-[var(--muted)]">
                  {invoicesTotal} invoice{invoicesTotal === 1 ? '' : 's'} for {client.name}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => router.push('/company/invoices')}
              className="inline-flex items-center justify-center gap-1.5 self-start rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-[12px] font-semibold hover:bg-[var(--surface-muted)] sm:self-auto"
            >
              Open invoices <ChevronRight size={14} />
            </button>
          </div>
          {invoicesError && (
            <p
              role="alert"
              className="border-b border-[#FF6B6B]/20 bg-[#FF6B6B]/10 px-5 py-3 text-[12px] text-[#FF6B6B]"
            >
              {invoicesError}
            </p>
          )}
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-[13px]">
              <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)]/60 text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">
                <tr>
                  <th className="px-5 py-3">Invoice</th>
                  <th className="px-5 py-3">Issued / due</th>
                  <th className="px-5 py-3 text-right">Total</th>
                  <th className="px-5 py-3 text-right">Balance</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {invoicesLoading ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-14 text-center text-[var(--muted)]">
                      Loading invoices…
                    </td>
                  </tr>
                ) : invoices.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-16 text-center">
                      <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#E7A83E]/15 text-[#B87512]">
                        <Receipt size={21} />
                      </span>
                      <p className="mt-3 text-[13px] font-semibold">No invoices yet</p>
                      <p className="mt-1 text-[12px] text-[var(--muted)]">
                        Invoices issued to this client will appear here.
                      </p>
                    </td>
                  </tr>
                ) : (
                  invoices.map((invoice) => (
                    <tr
                      key={invoice.id}
                      className="transition-colors hover:bg-[var(--surface-muted)]/60"
                    >
                      <td className="px-5 py-3.5">
                        <p className="font-mono text-[12px] font-semibold text-[var(--foreground)]">
                          {invoice.invoiceNumber}
                        </p>
                        {invoice.purchaseOrderNumber && (
                          <p className="mt-0.5 text-[11px] text-[var(--muted)]">
                            PO {invoice.purchaseOrderNumber}
                          </p>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-[12px]">
                        <p className="font-medium tabular-nums">
                          {invoiceDateLabel(invoice.invoiceDate)}
                        </p>
                        <p className="mt-1 text-[11px] text-[var(--muted)]">
                          Due{' '}
                          <span className="tabular-nums">{invoiceDateLabel(invoice.dueDate)}</span>
                        </p>
                      </td>
                      <td className="px-5 py-3.5 text-right font-medium">
                        {currencyLabel(invoice.total, invoice.currency)}
                      </td>
                      <td className="px-5 py-3.5 text-right text-[var(--muted)]">
                        {currencyLabel(invoice.balanceDue, invoice.currency)}
                      </td>
                      <td className="px-5 py-3.5">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-1 text-[10px] font-semibold ${invoice.status === 'PAID' ? 'bg-emerald-500/10 text-emerald-700' : invoice.status === 'OVERDUE' || invoice.status === 'VOID' ? 'bg-rose-500/10 text-rose-700' : invoice.status === 'DRAFT' ? 'bg-slate-500/10 text-slate-600' : 'bg-sky-500/10 text-sky-700'}`}
                        >
                          {invoice.status.replaceAll('_', ' ')}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <button
                          type="button"
                          onClick={() => void downloadInvoice(invoice)}
                          disabled={recordAction === `invoice-${invoice.id}`}
                          title="Download invoice PDF"
                          aria-label={`Download ${invoice.invoiceNumber}`}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] px-2.5 py-1.5 text-[11px] font-semibold hover:bg-[var(--surface-muted)] disabled:opacity-50"
                        >
                          <Download size={13} />
                          PDF
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <div className="flex flex-col items-center gap-2.5 border-t border-[var(--border)] bg-[var(--surface)] px-5 py-3 text-[11px] text-[var(--muted)]">
            <span>
              {invoicesTotal
                ? `${(invoicesPage - 1) * RECORD_PAGE_SIZE + 1}–${Math.min(invoicesPage * RECORD_PAGE_SIZE, invoicesTotal)} of ${invoicesTotal}`
                : '0 invoices'}
            </span>
            <div className="flex justify-center gap-2">
              <button
                type="button"
                disabled={invoicesPage <= 1 || invoicesLoading}
                onClick={() => setInvoicesPage((value) => Math.max(1, value - 1))}
                className="inline-flex items-center rounded-md border border-[var(--border)] px-3 py-1.5 hover:bg-[var(--surface-muted)] disabled:opacity-40"
                aria-label="Previous page"
              >
                <ChevronLeft size={14} />
                <span className="ml-1">Previous</span>
              </button>
              <button
                type="button"
                disabled={
                  invoicesPage >= Math.ceil(invoicesTotal / RECORD_PAGE_SIZE) || invoicesLoading
                }
                onClick={() => setInvoicesPage((value) => value + 1)}
                className="inline-flex items-center rounded-md border border-[var(--border)] px-3 py-1.5 hover:bg-[var(--surface-muted)] disabled:opacity-40"
                aria-label="Next page"
              >
                Next
                <span className="ml-1">
                  <ChevronRight size={14} />
                </span>
              </button>
            </div>
          </div>
        </section>
      )}

      {statusTarget && (
        <ClientConfirmDialog
          title={statusTarget === 'ACTIVE' ? 'Activate client?' : 'Deactivate client?'}
          description={
            statusTarget === 'ACTIVE'
              ? `"${client.name}" will be marked active again.`
              : `"${client.name}" will be marked inactive.`
          }
          confirmLabel={statusTarget === 'ACTIVE' ? 'Activate' : 'Deactivate'}
          tone={statusTarget === 'ACTIVE' ? 'default' : 'danger'}
          submitting={togglingStatus}
          onConfirm={handleToggleStatus}
          onCancel={() => setStatusTarget(null)}
        />
      )}

      {candidateModalOpen && (
        <CandidateFormModal
          mode="create"
          candidate={null}
          defaultClientId={client.id}
          canInvite={user?.role.isCompanyAdmin || user?.role.isSuperAdmin}
          submitting={candidateSubmitting}
          error={null}
          onClose={() => setCandidateModalOpen(false)}
          onSubmit={handleCreateCandidate}
        />
      )}

      {caseWizardOpen && (
        <BGVCaseWizardModal
          token={accessToken}
          submitting={caseSubmitting}
          error={caseWizardError}
          preselectedClientId={client.id}
          onClose={() => {
            if (!caseSubmitting) {
              setCaseWizardOpen(false);
              setCaseWizardError(null);
            }
          }}
          onSubmit={createClientBGVCase}
        />
      )}

      {subclientEditorOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-3 sm:p-6"
          onMouseDown={(event) =>
            event.target === event.currentTarget &&
            !subclientSaving &&
            setSubclientEditorOpen(false)
          }
        >
          <form
            onSubmit={(event) => void saveSubclient(event)}
            className="my-3 w-full max-w-4xl overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-2xl sm:my-8"
          >
            <div className="flex items-start justify-between gap-4 border-b border-[var(--border)] px-5 py-4 sm:px-6">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--primary)]">
                  {client.name}
                </p>
                <h2 className="mt-1 text-[17px] font-semibold">
                  {subclientEditingId ? 'Edit subclient' : 'Add subclient'}
                </h2>
                <p className="mt-1 text-[11px] text-[var(--muted)]">
                  Subclients are kept under this client and use its billing account.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSubclientEditorOpen(false)}
                disabled={subclientSaving}
                className="rounded-lg p-2 text-[var(--muted)] hover:bg-[var(--surface-muted)]"
                aria-label="Close subclient editor"
              >
                <X size={17} />
              </button>
            </div>
            <div className="max-h-[72vh] space-y-5 overflow-y-auto p-5 sm:p-6">
              <section>
                <h3 className="mb-3 text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                  Subclient information
                </h3>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <label className="text-[11px] font-medium text-[var(--muted)]">
                    Subclient name
                    <input
                      required
                      minLength={2}
                      maxLength={255}
                      value={subclientDraft.name}
                      onChange={(event) =>
                        setSubclientDraft((current) => ({ ...current, name: event.target.value }))
                      }
                      className="mt-1.5 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-[13px] text-[var(--foreground)] outline-none focus:border-[var(--primary)]"
                    />
                  </label>
                  <label className="text-[11px] font-medium text-[var(--muted)]">
                    Subclient code
                    <input
                      required
                      minLength={2}
                      maxLength={50}
                      value={subclientDraft.clientCode}
                      onChange={(event) =>
                        setSubclientDraft((current) => ({
                          ...current,
                          clientCode: event.target.value.toUpperCase(),
                        }))
                      }
                      className="mt-1.5 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 font-mono text-[13px] text-[var(--foreground)] outline-none focus:border-[var(--primary)]"
                    />
                  </label>
                  <label className="text-[11px] font-medium text-[var(--muted)]">
                    Industry
                    <input
                      maxLength={150}
                      value={subclientDraft.industry}
                      onChange={(event) =>
                        setSubclientDraft((current) => ({
                          ...current,
                          industry: event.target.value,
                        }))
                      }
                      className="mt-1.5 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-[13px] text-[var(--foreground)] outline-none focus:border-[var(--primary)]"
                    />
                  </label>
                  <label className="text-[11px] font-medium text-[var(--muted)]">
                    Contact person
                    <input
                      maxLength={150}
                      value={subclientDraft.contactName}
                      onChange={(event) =>
                        setSubclientDraft((current) => ({
                          ...current,
                          contactName: event.target.value,
                        }))
                      }
                      className="mt-1.5 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-[13px] text-[var(--foreground)] outline-none focus:border-[var(--primary)]"
                    />
                  </label>
                  <label className="text-[11px] font-medium text-[var(--muted)]">
                    Contact email
                    <input
                      type="email"
                      maxLength={255}
                      value={subclientDraft.contactEmail}
                      onChange={(event) =>
                        setSubclientDraft((current) => ({
                          ...current,
                          contactEmail: event.target.value,
                        }))
                      }
                      className="mt-1.5 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-[13px] text-[var(--foreground)] outline-none focus:border-[var(--primary)]"
                    />
                  </label>
                  <label className="text-[11px] font-medium text-[var(--muted)]">
                    Phone
                    <input
                      maxLength={50}
                      value={subclientDraft.contactPhone}
                      onChange={(event) =>
                        setSubclientDraft((current) => ({
                          ...current,
                          contactPhone: event.target.value,
                        }))
                      }
                      className="mt-1.5 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-[13px] text-[var(--foreground)] outline-none focus:border-[var(--primary)]"
                    />
                  </label>
                  <label className="text-[11px] font-medium text-[var(--muted)]">
                    Candidate support email
                    <input
                      type="email"
                      maxLength={255}
                      value={subclientDraft.supportEmail}
                      onChange={(event) =>
                        setSubclientDraft((current) => ({
                          ...current,
                          supportEmail: event.target.value,
                        }))
                      }
                      className="mt-1.5 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-[13px] text-[var(--foreground)] outline-none focus:border-[var(--primary)]"
                    />
                  </label>
                  <label className="text-[11px] font-medium text-[var(--muted)]">
                    Candidate support mobile number
                    <input
                      type="tel"
                      maxLength={50}
                      value={subclientDraft.supportPhone}
                      onChange={(event) =>
                        setSubclientDraft((current) => ({
                          ...current,
                          supportPhone: event.target.value,
                        }))
                      }
                      className="mt-1.5 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-[13px] text-[var(--foreground)] outline-none focus:border-[var(--primary)]"
                    />
                  </label>
                  <label className="text-[11px] font-medium text-[var(--muted)]">
                    GSTIN
                    <input
                      maxLength={30}
                      value={subclientDraft.gstNumber}
                      onChange={(event) =>
                        setSubclientDraft((current) => ({
                          ...current,
                          gstNumber: event.target.value.toUpperCase(),
                        }))
                      }
                      className="mt-1.5 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-[13px] text-[var(--foreground)] outline-none focus:border-[var(--primary)]"
                    />
                  </label>
                  <label className="text-[11px] font-medium text-[var(--muted)]">
                    PAN
                    <input
                      maxLength={20}
                      value={subclientDraft.panNumber}
                      onChange={(event) =>
                        setSubclientDraft((current) => ({
                          ...current,
                          panNumber: event.target.value.toUpperCase(),
                        }))
                      }
                      className="mt-1.5 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-[13px] text-[var(--foreground)] outline-none focus:border-[var(--primary)]"
                    />
                  </label>
                  <label className="text-[11px] font-medium text-[var(--muted)]">
                    Status
                    <select
                      value={subclientDraft.status}
                      onChange={(event) =>
                        setSubclientDraft((current) => ({
                          ...current,
                          status: event.target.value as 'ACTIVE' | 'INACTIVE',
                        }))
                      }
                      className="mt-1.5 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-[13px] text-[var(--foreground)]"
                    >
                      <option value="ACTIVE">Active</option>
                      <option value="INACTIVE">Inactive</option>
                    </select>
                  </label>
                  <label className="text-[11px] font-medium text-[var(--muted)] sm:col-span-2">
                    Address line 1
                    <input
                      maxLength={500}
                      value={subclientDraft.addressLine1}
                      onChange={(event) =>
                        setSubclientDraft((current) => ({
                          ...current,
                          addressLine1: event.target.value,
                        }))
                      }
                      className="mt-1.5 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-[13px] text-[var(--foreground)] outline-none focus:border-[var(--primary)]"
                    />
                  </label>
                  <label className="text-[11px] font-medium text-[var(--muted)]">
                    Address line 2
                    <input
                      maxLength={500}
                      value={subclientDraft.addressLine2}
                      onChange={(event) =>
                        setSubclientDraft((current) => ({
                          ...current,
                          addressLine2: event.target.value,
                        }))
                      }
                      className="mt-1.5 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-[13px] text-[var(--foreground)] outline-none focus:border-[var(--primary)]"
                    />
                  </label>
                  <label className="text-[11px] font-medium text-[var(--muted)]">
                    City
                    <input
                      maxLength={100}
                      value={subclientDraft.city}
                      onChange={(event) =>
                        setSubclientDraft((current) => ({ ...current, city: event.target.value }))
                      }
                      className="mt-1.5 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-[13px] text-[var(--foreground)] outline-none focus:border-[var(--primary)]"
                    />
                  </label>
                  <label className="text-[11px] font-medium text-[var(--muted)]">
                    State
                    <input
                      maxLength={100}
                      value={subclientDraft.state}
                      onChange={(event) =>
                        setSubclientDraft((current) => ({ ...current, state: event.target.value }))
                      }
                      className="mt-1.5 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-[13px] text-[var(--foreground)] outline-none focus:border-[var(--primary)]"
                    />
                  </label>
                  <label className="text-[11px] font-medium text-[var(--muted)]">
                    Postal code
                    <input
                      maxLength={20}
                      value={subclientDraft.postalCode}
                      onChange={(event) =>
                        setSubclientDraft((current) => ({
                          ...current,
                          postalCode: event.target.value,
                        }))
                      }
                      className="mt-1.5 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-[13px] text-[var(--foreground)] outline-none focus:border-[var(--primary)]"
                    />
                  </label>
                  <label className="text-[11px] font-medium text-[var(--muted)]">
                    Country
                    <input
                      maxLength={100}
                      value={subclientDraft.country}
                      onChange={(event) =>
                        setSubclientDraft((current) => ({
                          ...current,
                          country: event.target.value,
                        }))
                      }
                      className="mt-1.5 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-[13px] text-[var(--foreground)] outline-none focus:border-[var(--primary)]"
                    />
                  </label>
                </div>
              </section>
              <section className="border-t border-[var(--border)] pt-5">
                <div className="mb-3">
                  <h3 className="text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                    Package checks and rate
                  </h3>
                  <p className="mt-1 text-[11px] text-[var(--muted)]">
                    Candidates assigned here can only be screened using enabled checks. One package
                    rate applies per candidate, in INR.
                  </p>
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  {checkTypes.map((option) => {
                    const configured = subclientDraft.serviceRates.find(
                      (entry) => entry.checkType === option.type,
                    );
                    return (
                      <div
                        key={option.type}
                        className={`flex items-center gap-3 rounded-lg border p-3 ${configured ? 'border-[var(--primary)]/40 bg-[var(--primary)]/[0.04]' : 'border-[var(--border)]'}`}
                      >
                        <input
                          type="checkbox"
                          checked={Boolean(configured)}
                          aria-label={`Enable ${option.label}`}
                          onChange={(event) =>
                            setSubclientDraft((current) => ({
                              ...current,
                              serviceRates: event.target.checked
                                ? [...current.serviceRates, { checkType: option.type }]
                                : current.serviceRates.filter(
                                    (entry) => entry.checkType !== option.type,
                                  ),
                            }))
                          }
                          className="accent-[var(--primary)]"
                        />
                        <span className="min-w-0 flex-1 text-[11px] font-medium">
                          {option.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
                <label className="mt-4 block max-w-sm text-[11px] font-medium text-[var(--muted)]">
                  Package rate per candidate (INR)
                  <input
                    type="number"
                    required
                    min="0"
                    max="100000000"
                    step="0.01"
                    value={subclientDraft.packageRate}
                    onChange={(event) =>
                      setSubclientDraft((current) => ({
                        ...current,
                        packageRate: event.target.value,
                      }))
                    }
                    className="mt-1.5 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-[13px] text-[var(--foreground)]"
                  />
                </label>
              </section>
              {subclientsError && (
                <p
                  role="alert"
                  className="rounded-lg border border-rose-500/20 bg-rose-500/5 px-3 py-2.5 text-[12px] text-rose-700"
                >
                  {subclientsError}
                </p>
              )}
            </div>
            <div className="flex flex-col-reverse gap-2 border-t border-[var(--border)] px-5 py-4 sm:flex-row sm:justify-end sm:px-6">
              <button
                type="button"
                disabled={subclientSaving}
                onClick={() => setSubclientEditorOpen(false)}
                className="rounded-lg border border-[var(--border)] px-4 py-2.5 text-[12px] font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={subclientSaving}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-[var(--primary)] px-5 py-2.5 text-[12px] font-semibold text-[var(--primary-foreground)] disabled:opacity-60"
              >
                {subclientSaving
                  ? 'Saving…'
                  : subclientEditingId
                    ? 'Save changes'
                    : 'Create subclient'}
              </button>
            </div>
          </form>
        </div>
      )}

      {editOpen && (
        <ClientFormModal
          mode="edit"
          client={client}
          companies={[]}
          isSuperAdmin={false}
          submitting={editSubmitting}
          error={editError}
          onClose={() => {
            if (!editSubmitting) setEditOpen(false);
          }}
          onSubmit={handleUpdateClient}
        />
      )}
    </div>
  );
}
