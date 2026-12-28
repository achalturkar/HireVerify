'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock3,
  Copy,
  Download,
  FileCheck2,
  FileSpreadsheet,
  Mail,
  MessageSquare,
  Pencil,
  Plus,
  Search,
  Trash2,
  UserRound,
  Users,
} from 'lucide-react';
import { useAuth } from '@/src/auth/AuthProvider';
import CandidateConfirmDialog from '@/src/components/layout/company/candidate/CandidateConfirmDialog';
import CandidateFormModal from '@/src/components/layout/company/candidate/CandidateFormModal';
import { formatCandidateName } from '@/src/lib/candidate-name';
import { candidateStatusLabel, candidateStatusOptions } from '@/src/lib/candidate-status';
import {
  ApiError,
  type CandidateImportPreviewRow,
  type CandidateImportValues,
  commitCandidateImport,
  createCandidate,
  downloadCandidateImportTemplate,
  deleteCandidate,
  exportCandidates,
  listCandidates,
  previewCandidatesFromExcel,
  sendCandidatePortalLink,
  updateCandidate,
  validateCandidateImportRows,
} from '@/src/lib/api/candidates';
import { listClients, listSubclients } from '@/src/lib/api/clients';
import type {
  Candidate,
  CandidateFormValues,
  CandidateStatus,
  PaginationMeta,
} from '@/src/types/candidate';
import type { Client } from '@/src/types/client';

type CandidatePageSize = 10 | 20 | 50 | 100 | 200;
const PAGE_SIZE_STORAGE_KEY = 'hireverify-company-candidates-page-size';
const PAGE_SIZE_OPTIONS: CandidatePageSize[] = [10, 20, 50, 100, 200];
const PAGE_SIZE = 10;
const statusColor: Record<CandidateStatus, string> = {
  PENDING: '#64748B',
  INVITED: '#2563EB',
  IN_PROGRESS: '#0284C7',
  DETAILS_SUBMITTED: '#4F46E5',
  VERIFICATION_IN_PROGRESS: '#7C3AED',
  COMPLETED: '#059669',
  WITHDRAWN: '#E11D48',
  CANCELLED: '#DC2626',
  ON_HOLD: '#D97706',
};
const candidateSummaryCards = [
  { label: 'All candidates', status: '' as const, accent: 'var(--primary)', icon: Users },
  { label: 'Pending', status: 'PENDING' as const, accent: statusColor.PENDING, icon: Clock3 },
  { label: 'Mail sent', status: 'INVITED' as const, accent: statusColor.INVITED, icon: Mail },
  {
    label: 'Details in progress',
    status: 'IN_PROGRESS' as const,
    accent: statusColor.IN_PROGRESS,
    icon: UserRound,
  },
  {
    label: 'Details submitted',
    status: 'DETAILS_SUBMITTED' as const,
    accent: statusColor.DETAILS_SUBMITTED,
    icon: CheckCircle2,
  },
  {
    label: 'Verification in progress',
    status: 'VERIFICATION_IN_PROGRESS' as const,
    accent: statusColor.VERIFICATION_IN_PROGRESS,
    icon: FileCheck2,
  },
  {
    label: 'Verification completed',
    status: 'COMPLETED' as const,
    accent: statusColor.COMPLETED,
    icon: CheckCircle2,
  },
];

function CandidateDocumentProgress({
  candidate,
}: {
  candidate: Candidate & { documents?: { id: string }[] };
}) {
  const pending =
    candidate.intakeProgress?.pending.filter((item) => item.type === 'document').length ?? 0;
  const uploaded = candidate.documents?.length ?? 0;
  const total = pending + uploaded;

  return (
    <span
      title={`${pending} required document uploads pending; ${uploaded} documents uploaded`}
      className={`inline-flex min-w-12 justify-center rounded-full border px-2.5 py-1 text-[11px] font-semibold ${pending > 0 ? 'border-amber-200 bg-amber-50 text-amber-800' : 'border-emerald-200 bg-emerald-50 text-emerald-700'}`}
    >
      {pending}/{total}
    </span>
  );
}

function validateCandidateImportValues(
  candidate: CandidateImportValues,
  requireEmail = false,
): string[] {
  const errors: string[] = [];
  if (!candidate.fullName.trim()) errors.push('Full Name is required.');
  else if (candidate.fullName.trim().length > 255) errors.push('Full Name cannot exceed 255 characters.');
  if (requireEmail && !candidate.email.trim())
    errors.push('Email is required when sending candidate invitations.');
  if (
    candidate.email.trim() &&
    (candidate.email.length > 255 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(candidate.email.trim()))
  ) {
    errors.push('Enter a valid email address.');
  }
  if (candidate.phone.trim() && candidate.phone.length > 50)
    errors.push('Mobile cannot exceed 50 characters.');
  if (candidate.gender.trim() && candidate.gender.length > 30)
    errors.push('Gender cannot exceed 30 characters.');
  if (candidate.dateOfBirth.trim()) {
    const date = candidate.dateOfBirth.trim();
    const parsedDate = new Date(`${date}T00:00:00.000Z`);
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      Number.isNaN(parsedDate.getTime()) ||
      parsedDate.toISOString().slice(0, 10) !== date
    ) {
      errors.push('Date of Birth must use YYYY-MM-DD or be left blank.');
    }
  }
  return errors;
}

export default function CandidatesPage() {
  const { accessToken, user } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialClientId = searchParams.get('clientId') || '';
  const bulkAddRequested = searchParams.get('bulkAdd') === '1';
  const [items, setItems] = useState<Candidate[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [subclients, setSubclients] = useState<Client[]>([]);
  const [subclientsError, setSubclientsError] = useState<string | null>(null);
  const [meta, setMeta] = useState<PaginationMeta>({
    page: 1,
    limit: PAGE_SIZE,
    total: 0,
    totalPages: 1,
  });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<CandidatePageSize>(PAGE_SIZE);
  const [refreshKey, setRefreshKey] = useState(0);
  const [search, setSearch] = useState('');
  const [clientId, setClientId] = useState(initialClientId);
  const [subclientId, setSubclientId] = useState('');
  const [status, setStatus] = useState<CandidateStatus | ''>('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [summaryCounts, setSummaryCounts] = useState<Record<string, number | null>>({
    '': null,
    PENDING: null,
    IN_PROGRESS: null,
    COMPLETED: null,
  });
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [modal, setModal] = useState<'create' | 'edit' | null>(null);
  const [active, setActive] = useState<Candidate | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Candidate | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [candidateNotice, setCandidateNotice] = useState<string | null>(null);
  const [candidateInviteUrl, setCandidateInviteUrl] = useState<string | null>(null);
  const [bulkModal, setBulkModal] = useState(bulkAddRequested);
  const [bulkStep, setBulkStep] = useState<'upload' | 'review' | 'final'>('upload');
  const [bulkClientId, setBulkClientId] = useState(initialClientId);
  const [sendBulkInvites, setSendBulkInvites] = useState(false);
  const [bulkFile, setBulkFile] = useState<File | null>(null);
  const [bulkRows, setBulkRows] = useState<CandidateImportPreviewRow[]>([]);
  const [bulkResult, setBulkResult] = useState<{
    createdCount: number;
    failedCount: number;
    errors: { row: number; message: string }[];
    invitationsSent: number;
    invitationsFailed: number;
    invitationErrors: { row: number; message: string }[];
  } | null>(null);
  const [bulkError, setBulkError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [validatingRows, setValidatingRows] = useState(false);
  const [downloadingTemplate, setDownloadingTemplate] = useState(false);

  const closeBulkModal = () => {
    setBulkModal(false);
    if (bulkAddRequested) {
      router.replace(
        initialClientId
          ? `/company/candidates?clientId=${encodeURIComponent(initialClientId)}`
          : '/company/candidates',
      );
    }
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await listCandidates(
        {
          page,
          limit: pageSize,
          search,
          clientId: clientId || undefined,
          subclientId: subclientId || undefined,
          status,
          dateFrom: dateFrom || undefined,
          dateTo: dateTo || undefined,
          sortBy: 'createdAt',
          sortOrder,
        },
        accessToken,
      );
      setItems(result.items);
      setMeta(result.meta);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load candidates.');
    } finally {
      setLoading(false);
    }
  }, [
    accessToken,
    page,
    pageSize,
    search,
    clientId,
    subclientId,
    status,
    dateFrom,
    dateTo,
    sortOrder,
  ]);

  useEffect(() => {
    const storedPageSize = Number(window.localStorage.getItem(PAGE_SIZE_STORAGE_KEY));
    if (!PAGE_SIZE_OPTIONS.includes(storedPageSize as CandidatePageSize)) return;
    const timer = window.setTimeout(
      () => setPageSize(storedPageSize as CandidatePageSize),
      0,
    );
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [load, refreshKey]);

  useEffect(() => {
    let active = true;
    const loadSummary = async () => {
      setSummaryLoading(true);
      setSummaryError(null);
      const results = await Promise.all(
        candidateSummaryCards.map(({ status: cardStatus }) =>
          listCandidates(
            {
              page: 1,
              limit: 1,
              search,
              clientId: clientId || undefined,
              subclientId: subclientId || undefined,
              status: cardStatus || undefined,
              dateFrom: dateFrom || undefined,
              dateTo: dateTo || undefined,
              sortBy: 'createdAt',
              sortOrder: 'desc',
            },
            accessToken,
          )
            .then((result) => ({ status: cardStatus, count: result.meta.total }))
            .catch(() => ({ status: cardStatus, count: null })),
        ),
      );
      if (active) {
        setSummaryCounts(
          Object.fromEntries(results.map((result) => [result.status, result.count])),
        );
        if (results.some((result) => result.count === null))
          setSummaryError(
            'Some candidate summary counts could not be loaded. Check your access and try again.',
          );
        setSummaryLoading(false);
      }
    };
    void loadSummary();
    return () => {
      active = false;
    };
  }, [accessToken, clientId, search, subclientId, dateFrom, dateTo, refreshKey]);

  useEffect(() => {
    listClients({ page: 1, limit: 200, sortBy: 'name', sortOrder: 'asc' }, accessToken)
      .then((result) => setClients(result.items))
      .catch(() => setClients([]));
  }, [accessToken]);

  useEffect(() => {
    let active = true;
    if (!clientId)
      return () => {
        active = false;
      };
    listSubclients(clientId, accessToken)
      .then((result) => {
        if (active) setSubclients(result);
      })
      .catch((cause: unknown) => {
        if (active) {
          setSubclients([]);
          setSubclientsError(cause instanceof Error ? cause.message : 'Could not load subclients.');
        }
      });
    return () => {
      active = false;
    };
  }, [accessToken, clientId]);

  const submit = async (values: CandidateFormValues, inviteByEmail = false) => {
    setSubmitting(true);
    setFormError(null);
    setCandidateNotice(null);
    setCandidateInviteUrl(null);
    try {
      const payload =
        modal === 'create'
          ? {
              clientId: values.clientId,
              fullName: values.fullName.trim(),
              firstName: values.firstName.trim(),
              middleName: values.middleName.trim() || null,
              lastName: values.lastName.trim(),
              email: values.email.trim() || undefined,
              phone: values.phone.trim() || undefined,
              dateOfBirth: values.dateOfBirth || null,
              gender: values.gender || null,
            }
          : {
              ...values,
              firstName: values.firstName.trim(),
              lastName: values.lastName.trim(),
              email: values.email.trim(),
              phone: values.phone.trim() || undefined,
            };
      if (modal === 'create') {
        const created = await createCandidate(payload, accessToken);
        setModal(null);
        setActive(null);
        await load();
        if (inviteByEmail && (user?.role.isCompanyAdmin || user?.role.isSuperAdmin)) {
          try {
            const invitation = await sendCandidatePortalLink(created.id, accessToken);
            setCandidateInviteUrl(invitation.url);
            setCandidateNotice(
              invitation.emailSent
                ? `Candidate added and portal invitation sent to ${created.email}.`
                : 'Candidate added, but the invitation email could not be delivered. Copy the link to share it.',
            );
          } catch (inviteError) {
            setCandidateNotice(
              `Candidate added, but the invitation failed: ${inviteError instanceof Error ? inviteError.message : 'Please retry from the candidate profile.'}`,
            );
          }
        } else {
          setCandidateNotice('Candidate added.');
        }
      } else if (active) {
        await updateCandidate(active.id, payload, accessToken);
        setModal(null);
        setActive(null);
        await load();
      }
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Could not save candidate.');
    } finally {
      setSubmitting(false);
    }
  };

  const copyCandidateInvite = async () => {
    if (!candidateInviteUrl) return;
    try {
      await navigator.clipboard.writeText(candidateInviteUrl);
      setCandidateNotice('Candidate invitation link copied.');
    } catch {
      setCandidateNotice(
        'Could not copy the invitation link. Check clipboard permissions and try again.',
      );
    }
  };

  const remove = async () => {
    if (!deleteTarget) return;
    setSubmitting(true);
    setError(null);
    try {
      await deleteCandidate(deleteTarget.id, accessToken);
      setDeleteTarget(null);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not delete candidate.');
    } finally {
      setSubmitting(false);
    }
  };

  const downloadCandidates = async () => {
    setExporting(true);
    setError(null);
    try {
      const blob = await exportCandidates(
        {
          search,
          clientId: clientId || undefined,
          subclientId: subclientId || undefined,
          status,
          dateFrom: dateFrom || undefined,
          dateTo: dateTo || undefined,
          sortBy: 'createdAt',
          sortOrder,
        },
        accessToken,
      );
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'candidates-export.xlsx';
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not export candidates.');
    } finally {
      setExporting(false);
    }
  };

  const downloadImportTemplate = async () => {
    setDownloadingTemplate(true);
    setBulkError(null);
    try {
      const blob = await downloadCandidateImportTemplate(accessToken);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'candidate-import-template.xlsx';
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setBulkError(err instanceof ApiError ? err.message : 'Could not download the template.');
    } finally {
      setDownloadingTemplate(false);
    }
  };

  const previewBulkCandidates = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!bulkClientId || !bulkFile) {
      setBulkError('Select a client and an .xlsx file.');
      return;
    }
    setPreviewing(true);
    setBulkError(null);
    setBulkResult(null);
    try {
      const rows = await previewCandidatesFromExcel(
        bulkClientId,
        bulkFile,
        sendBulkInvites,
        accessToken,
      );
      setBulkRows(
        rows.map((row) => ({
          ...row,
          errors: Array.from(
            new Set([
              ...row.errors,
              ...validateCandidateImportValues(row.candidate, sendBulkInvites),
            ]),
          ),
        })),
      );
      setBulkStep('review');
    } catch (err) {
      setBulkError(err instanceof ApiError ? err.message : 'Could not read the spreadsheet.');
    } finally {
      setPreviewing(false);
    }
  };

  const updateBulkCandidate = (
    rowNumber: number,
    field: keyof CandidateImportValues,
    value: string,
  ) => {
    setBulkRows((current) =>
      current.map((row) => {
        if (row.row !== rowNumber) return row;
        const candidate = { ...row.candidate, [field]: value };
        return {
          ...row,
          candidate,
          errors: validateCandidateImportValues(candidate, sendBulkInvites),
        };
      }),
    );
    setBulkError(null);
    setBulkResult(null);
  };

  const advanceBulkReview = async () => {
    const checkedRows = bulkRows.map((row) => ({
      ...row,
      errors: validateCandidateImportValues(row.candidate, sendBulkInvites),
    }));
    setBulkRows(checkedRows);
    if (checkedRows.some((row) => row.errors.length > 0)) {
      setBulkError('Fix the highlighted rows before continuing.');
      return;
    }
    setValidatingRows(true);
    setBulkError(null);
    try {
      const results = await validateCandidateImportRows(
        bulkClientId,
        checkedRows,
        sendBulkInvites,
        accessToken,
      );
      const errorsByRow = new Map(results.map((result) => [result.row, result.errors]));
      const verifiedRows = checkedRows.map((row) => ({
        ...row,
        errors: errorsByRow.get(row.row) ?? [],
      }));
      setBulkRows(verifiedRows);
      if (verifiedRows.some((row) => row.errors.length > 0)) {
        setBulkError('Fix the highlighted rows before continuing.');
        return;
      }
      setBulkStep('final');
    } catch (err) {
      setBulkError(
        err instanceof ApiError ? err.message : 'Could not validate candidate rows. Try again.',
      );
    } finally {
      setValidatingRows(false);
    }
  };

  const submitBulkCandidates = async () => {
    setImporting(true);
    setBulkError(null);
    try {
      const result = await commitCandidateImport(
        bulkClientId,
        bulkRows,
        sendBulkInvites,
        accessToken,
      );
      setBulkResult(result);
      if (result.createdCount > 0) {
        setRefreshKey((current) => current + 1);
        setCandidateNotice(
          `${result.createdCount} candidate${result.createdCount === 1 ? '' : 's'} added to ${clientMap.get(bulkClientId) ?? 'the selected client'}.${sendBulkInvites ? ` ${result.invitationsSent} invitation email${result.invitationsSent === 1 ? '' : 's'} sent${result.invitationsFailed ? `, ${result.invitationsFailed} failed` : ''}.` : ''}${result.failedCount ? ` ${result.failedCount} row${result.failedCount === 1 ? '' : 's'} need attention.` : ''}`,
        );
      }
      if (result.failedCount === 0 && result.invitationsFailed === 0) closeBulkModal();
    } catch (err) {
      setBulkError(err instanceof ApiError ? err.message : 'Could not add candidates.');
    } finally {
      setImporting(false);
    }
  };

  const canExportCandidates = Boolean(
    user?.role.isSuperAdmin || user?.permissions.includes('candidate.export'),
  );
  const hasCandidateFilters = Boolean(
    search || clientId || subclientId || status || dateFrom || dateTo || sortOrder === 'asc',
  );
  const invalidDateRange = Boolean(dateFrom && dateTo && dateFrom > dateTo);
  const clearCandidateFilters = () => {
    setPage(1);
    setSearch('');
    setClientId('');
    setSubclientId('');
    setStatus('');
    setDateFrom('');
    setDateTo('');
    setSortOrder('desc');
    setSubclients([]);
    setSubclientsError(null);
  };
  const clientMap = new Map(clients.map((client) => [client.id, client.name]));

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] uppercase tracking-[0.14em] text-[var(--primary)]">
            Verification subjects
          </p>
          <h1 className="text-[26px] font-semibold">Candidates</h1>
          <p className="mt-1 text-[13px] text-[var(--muted)]">
            People linked to background verification cases.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canExportCandidates && (
            <button
              type="button"
              onClick={downloadCandidates}
              disabled={exporting || invalidDateRange}
              className="inline-flex items-center gap-2 rounded-lg border border-[var(--border)] px-4 py-2.5 text-[13px] font-semibold text-[var(--foreground)] hover:border-[var(--primary)] hover:text-[var(--primary)] disabled:opacity-50"
            >
              <Download size={15} />
              {exporting ? 'Preparing…' : 'Download Excel'}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setBulkClientId(clientId || '');
              setSendBulkInvites(false);
              setBulkFile(null);
              setBulkRows([]);
              setBulkResult(null);
              setBulkError(null);
              setBulkStep('upload');
              setBulkModal(true);
            }}
            className="inline-flex items-center gap-2 rounded-lg border border-[var(--border)] px-4 py-2.5 text-[13px] font-semibold text-[var(--foreground)] hover:border-[var(--primary)] hover:text-[var(--primary)]"
          >
            <FileSpreadsheet size={15} />
            Bulk add
          </button>
          <button
            onClick={() => {
              setActive(null);
              setFormError(null);
              setModal('create');
            }}
            className="inline-flex items-center gap-2 rounded-lg bg-[var(--primary)] px-4 py-2.5 text-[13px] font-semibold text-[var(--primary-foreground)]"
          >
            <Plus size={15} />
            Add candidate
          </button>
        </div>
      </div>
      {candidateNotice && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-500/20 bg-emerald-500/5 px-4 py-3 text-[12px] text-emerald-700"
        >
          <span>{candidateNotice}</span>
          {candidateInviteUrl && (
            <button
              type="button"
              onClick={copyCandidateInvite}
              className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/20 px-2.5 py-1.5 font-semibold"
            >
              <Copy size={13} />
              Copy invitation link
            </button>
          )}
        </div>
      )}
      <section aria-label="Candidate summary" className="space-y-2">
        <div>
          <h2 className="text-sm font-semibold text-[var(--foreground)]">Candidate overview</h2>
          <p className="mt-0.5 text-[10px] text-[var(--muted)]">
            Select a card to filter candidates. Counts follow the search, client, and date filters.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7">
          {candidateSummaryCards.map((card) => {
            const selected = status === card.status;
            const Icon = card.icon;
            return (
              <button
                key={card.label}
                type="button"
                onClick={() => {
                  setPage(1);
                  setStatus(card.status);
                }}
                aria-pressed={selected}
                className={`group relative isolate overflow-hidden rounded-lg border bg-[var(--surface)] px-2.5 py-2 text-left transition-colors hover:bg-[var(--surface-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] focus-visible:ring-offset-2 ${selected ? 'ring-1 ring-[var(--primary)]/40' : 'hover:border-[var(--primary)]/40'}`}
                style={{
                  borderColor: selected ? card.accent : undefined,
                  backgroundColor: selected
                    ? `color-mix(in srgb, ${card.accent} 6%, var(--surface))`
                    : undefined,
                  boxShadow: selected
                    ? `0 2px 8px color-mix(in srgb, ${card.accent} 20%, transparent)`
                    : undefined,
                }}
              >
                <span
                  className="absolute inset-x-0 top-0 h-0.5"
                  style={{ background: card.accent }}
                  aria-hidden="true"
                />
                <span className="flex min-h-7 items-center gap-2">
                  <span
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md"
                    style={{
                      backgroundColor: `color-mix(in srgb, ${card.accent} 12%, transparent)`,
                      color: card.accent,
                    }}
                  >
                    <Icon size={14} aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1 text-[11px] font-semibold leading-tight text-[var(--muted)]">
                    {card.label}
                  </span>
                  <span className="shrink-0 text-lg font-bold leading-none tabular-nums text-[var(--foreground)]">
                    {summaryLoading ? (
                      <span className="inline-block h-4 w-6 animate-pulse rounded bg-[var(--surface-muted)] align-middle" />
                    ) : (
                      (summaryCounts[card.status] ?? '—')
                    )}
                  </span>
                  {selected && (
                    <span
                      className="h-1.5 w-1.5 shrink-0 rounded-full"
                      style={{ backgroundColor: card.accent }}
                      title="Selected filter"
                      aria-hidden="true"
                    />
                  )}
                </span>
              </button>
            );
          })}
        </div>
        {summaryError && (
          <p role="alert" className="text-[12px] text-[#FF6B6B]">
            {summaryError}
          </p>
        )}
      </section>
      <section
        aria-label="Candidate filters"
        className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 sm:p-4"
      >
        <div className="flex flex-wrap items-end gap-2 2xl:flex-nowrap">
          <label className="relative w-full min-w-0 text-[10px] font-medium text-[var(--muted)] 2xl:w-1/4 2xl:flex-none">
            Search
            <Search size={14} className="absolute left-3 top-[31px] text-[var(--muted)]" />
            <input
              value={search}
              onChange={(event) => {
                setPage(1);
                setSearch(event.target.value);
              }}
              placeholder="Name, reference, email or mobile"
              className="mt-1 block w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] py-2 pl-9 pr-3 text-xs text-[var(--foreground)]"
            />
          </label>
          <label className="min-w-[120px] flex-1 text-[10px] font-medium text-[var(--muted)]">
            Status
            <select
              value={status}
              onChange={(event) => {
                setPage(1);
                setStatus(event.target.value as CandidateStatus | '');
              }}
              className="mt-1 block w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-2 text-xs text-[var(--foreground)]"
              aria-label="Filter by candidate status"
            >
              <option value="">All statuses</option>
              {candidateStatusOptions.map((value) => (
                <option key={value} value={value}>
                  {candidateStatusLabel(value)}
                </option>
              ))}
            </select>
          </label>
          <label className="min-w-[120px] flex-1 text-[10px] font-medium text-[var(--muted)]">
            Client
            <select
              value={clientId}
              onChange={(event) => {
                setPage(1);
                setClientId(event.target.value);
                setSubclientId('');
                setSubclients([]);
                setSubclientsError(null);
              }}
              className="mt-1 block w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-2 text-xs text-[var(--foreground)]"
              aria-label="Filter candidates by client"
            >
              <option value="">All clients</option>
              {clients
                .filter((client) => !client.parentClientId)
                .map((client) => (
                  <option key={client.id} value={client.id}>
                    {client.name}
                  </option>
                ))}
            </select>
          </label>
          {clientId && (
            <label className="min-w-[120px] flex-1 text-[10px] font-medium text-[var(--muted)]">
              Subclient
              <select
                value={subclientId}
                onChange={(event) => {
                  setPage(1);
                  setSubclientId(event.target.value);
                }}
                className="mt-1 block w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-2 text-xs text-[var(--foreground)]"
                aria-label="Filter candidates by subclient"
              >
                <option value="">All subclients</option>
                <option value="none">Direct client candidates</option>
                {subclients.map((subclient) => (
                  <option key={subclient.id} value={subclient.id}>
                    {subclient.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="min-w-[120px] flex-1 text-[10px] font-medium text-[var(--muted)]">
            Added from
            <input
              type="date"
              value={dateFrom}
              onChange={(event) => {
                const value = event.target.value;
                setDateFrom(value);
                if (dateTo && value > dateTo) setDateTo('');
                setPage(1);
              }}
              className="mt-1 block w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-2 text-xs text-[var(--foreground)]"
            />
          </label>
          <label className="min-w-[120px] flex-1 text-[10px] font-medium text-[var(--muted)]">
            Added to
            <input
              type="date"
              value={dateTo}
              min={dateFrom || undefined}
              onChange={(event) => {
                setDateTo(event.target.value);
                setPage(1);
              }}
              className="mt-1 block w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-2 text-xs text-[var(--foreground)]"
            />
          </label>
          <label className="min-w-[120px] flex-1 text-[10px] font-medium text-[var(--muted)]">
            Added order
            <select
              value={sortOrder}
              onChange={(event) => {
                setPage(1);
                setSortOrder(event.target.value as 'asc' | 'desc');
              }}
              className="mt-1 block w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-2 text-xs text-[var(--foreground)]"
              aria-label="Sort candidates by added date"
            >
              <option value="desc">Newest first</option>
              <option value="asc">Oldest first</option>
            </select>
          </label>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-3">
          <p className="text-[11px] text-[var(--muted)]">
            {meta.total} matching candidate{meta.total === 1 ? '' : 's'}
            {dateFrom || dateTo
              ? ` · Added ${dateFrom || 'any time'} to ${dateTo || 'present'}`
              : ''}
          </p>
          {hasCandidateFilters && (
            <button
              type="button"
              onClick={clearCandidateFilters}
              className="rounded-md px-2.5 py-1.5 text-[12px] font-medium text-[var(--primary)] hover:bg-[var(--primary)]/10"
            >
              Clear filters
            </button>
          )}
        </div>
        {invalidDateRange && (
          <p role="alert" className="mt-2 text-[12px] text-[#FF6B6B]">
            The start date must be on or before the end date.
          </p>
        )}
      </section>
      {subclientsError && (
        <p role="alert" className="text-[12px] text-[#FF6B6B]">
          {subclientsError}
        </p>
      )}
      <div className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13px]">
            <thead className="border-b border-[var(--border)] text-[11px] uppercase tracking-wider text-[var(--muted)]">
              <tr>
                <th className="px-5 py-3">Reference</th>
                <th className="px-5 py-3">Candidate</th>
                <th className="px-5 py-3">Client</th>
                <th className="px-5 py-3">Cases</th>
                <th className="px-5 py-3">
                  Documents
                  <br />
                  <span className="normal-case tracking-normal">(pending / total)</span>
                </th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-5 py-12 text-center text-[var(--muted)]">
                    Loading candidates...
                  </td>
                </tr>
              ) : error ? (
                <tr>
                  <td colSpan={7} className="px-5 py-12 text-center text-[#FF6B6B]">
                    {error}
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-12 text-center text-[var(--muted)]">
                    <Users size={24} className="mx-auto mb-2" />
                    No candidates found.
                  </td>
                </tr>
              ) : (
                items.map((candidate) => (
                  <tr
                    key={candidate.id}
                    role="link"
                    tabIndex={0}
                    aria-label={`Open ${formatCandidateName(candidate)} in a new tab`}
                    onClick={() => {
                      window.open(
                        `/company/candidate/${candidate.id}`,
                        '_blank',
                        'noopener,noreferrer',
                      );
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        window.open(
                          `/company/candidate/${candidate.id}`,
                          '_blank',
                          'noopener,noreferrer',
                        );
                      }
                    }}
                    className="cursor-pointer transition-colors hover:bg-[var(--surface-muted)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[var(--primary)]"
                  >
                    <td className="px-5 py-4 font-mono text-[12px] text-[var(--primary)]">
                      {candidate.candidateCode}
                    </td>
                    <td className="px-5 py-4">
                      <Link
                        href={`/company/candidate/${candidate.id}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(event) => event.stopPropagation()}
                        className="font-medium hover:text-[var(--primary)]"
                      >
                        {formatCandidateName(candidate)}
                      </Link>
                      <p className="text-[11px] text-[var(--muted)]">{candidate.email}</p>
                      {candidate.phone && (
                        <p className="mt-0.5 text-[11px] text-[var(--muted)]">
                          {candidate.phone}
                        </p>
                      )}
                      {(candidate.openInsufficiencyCount ?? 0) > 0 && (
                        <span
                          title={`${candidate.openInsufficiencyCount} open insufficiency request(s)`}
                          className="mt-1 inline-flex items-center gap-1 rounded-full bg-amber-500/10 px-2 py-0.5 text-[9px] font-semibold text-amber-800"
                        >
                          <MessageSquare size={11} />
                          Needs info · {candidate.openInsufficiencyCount}
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-4 text-[var(--muted)]">
                      <p>{clientMap.get(candidate.clientId) ?? '—'}</p>
                      {candidate.subclient?.name && (
                        <p className="mt-0.5 text-[11px]">Subclient: {candidate.subclient.name}</p>
                      )}
                    </td>
                    <td className="px-5 py-4">{candidate.bgvCaseCount ?? 0}</td>
                    <td className="px-5 py-4">
                      <CandidateDocumentProgress candidate={candidate} />
                    </td>
                    <td className="px-5 py-4">
                      <span
                        className="inline-flex rounded-full border px-2.5 py-1 text-[11px] font-semibold"
                        style={{
                          color: statusColor[candidate.status],
                          backgroundColor: `${statusColor[candidate.status]}18`,
                          borderColor: `${statusColor[candidate.status]}35`,
                        }}
                      >
                        {candidateStatusLabel(candidate.status)}
                      </span>
                    </td>
                    <td className="px-5 py-4 text-right">
                      <div className="inline-flex items-center gap-1">
                        {(candidate.bgvCaseCount ?? 0) > 0 && (
                          <Link
                            href={`/company/bgv-cases?candidateId=${encodeURIComponent(candidate.id)}`}
                            aria-label={`View ${candidate.bgvCaseCount} BGV cases for ${candidate.firstName} ${candidate.lastName}`}
                            title="Open this candidate's BGV cases"
                            onClick={(event) => event.stopPropagation()}
                            className="inline-flex items-center gap-1 rounded-md px-2 py-2 text-xs font-semibold text-[var(--primary)] hover:bg-[var(--surface-muted)]"
                          >
                            <FileCheck2 size={15} />
                            <span>Cases</span>
                          </Link>
                        )}
                        <button
                          aria-label="Send candidate portal link"
                          title="Send or resend candidate portal link"
                          onClick={(event) => {
                            event.stopPropagation();
                            setActive(candidate);
                            setModal('edit');
                          }}
                          className="rounded-md p-2 text-[var(--muted)] hover:bg-[var(--surface-muted)]"
                        >
                          <Mail size={15} />
                        </button>
                        <button
                          aria-label="Edit candidate"
                          onClick={(event) => {
                            event.stopPropagation();
                            setActive(candidate);
                            setModal('edit');
                          }}
                          className="rounded-md p-2 text-[var(--muted)] hover:bg-[var(--surface-muted)]"
                        >
                          <Pencil size={15} />
                        </button>
                        <button
                          aria-label={
                            (candidate.bgvCaseCount ?? 0) > 0
                              ? `Cannot delete ${candidate.firstName} ${candidate.lastName}: candidate has a BGV case`
                              : `Delete candidate ${candidate.firstName} ${candidate.lastName}`
                          }
                          title={
                            (candidate.bgvCaseCount ?? 0) > 0
                              ? 'Candidates with BGV cases cannot be deleted'
                              : 'Delete candidate'
                          }
                          disabled={(candidate.bgvCaseCount ?? 0) > 0}
                          onClick={(event) => {
                            event.stopPropagation();
                            setDeleteTarget(candidate);
                          }}
                          className="rounded-md p-2 text-[#FF6B6B] hover:bg-[#FF6B6B]/10 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>{' '}
        <div className="flex flex-col items-center justify-between gap-3 border-t border-[var(--border)] px-5 py-3 text-[12px] text-[var(--muted)] sm:flex-row">
          <div className="flex flex-wrap items-center justify-center gap-3">
            <span>
              {meta.total === 0
                ? '0 candidates'
                : `${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, meta.total)} of ${meta.total} candidates`}
            </span>
            <label className="flex items-center gap-2">
              Rows per page
              <select
                value={pageSize}
                onChange={(event) => {
                  const nextSize = Number(event.target.value);
                  if (!PAGE_SIZE_OPTIONS.includes(nextSize as CandidatePageSize)) return;
                  const selectedSize = nextSize as CandidatePageSize;
                  setPage(1);
                  setPageSize(selectedSize);
                  window.localStorage.setItem(
                    PAGE_SIZE_STORAGE_KEY,
                    String(selectedSize),
                  );
                }}
                className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 text-[11px] text-[var(--foreground)]"
              >
                {PAGE_SIZE_OPTIONS.map((size) => (
                  <option key={size} value={size}>
                    {size}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="flex justify-center gap-2">
            <span className="self-center text-[11px]">
              Page {page} of {Math.max(1, meta.totalPages)}
            </span>
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((current) => current - 1)}
              className="rounded-md border border-[var(--border)] px-3 py-1.5 disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={page >= meta.totalPages}
              onClick={() => setPage((current) => current + 1)}
              className="rounded-md border border-[var(--border)] px-3 py-1.5 disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      </div>
      {modal && (
        <CandidateFormModal
          mode={modal}
          candidate={active}
          canInvite={user?.role.isCompanyAdmin || user?.role.isSuperAdmin}
          submitting={submitting}
          error={formError}
          onClose={() => {
            setModal(null);
            setActive(null);
          }}
          onSubmit={submit}
        />
      )}
      {bulkModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !importing && !previewing)
              closeBulkModal();
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="bulk-candidate-title"
            className="max-h-[90vh] w-full max-w-6xl overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xl"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="bulk-candidate-title" className="text-lg font-semibold">
                  {bulkStep === 'upload'
                    ? 'Add candidates from Excel'
                    : bulkStep === 'review'
                      ? 'Review and fix candidates'
                      : 'Final candidate review'}
                </h2>
                <p className="mt-1 text-[13px] text-[var(--muted)]">
                  Step {bulkStep === 'upload' ? 1 : bulkStep === 'review' ? 2 : 3} of 3
                  {bulkStep === 'upload'
                    ? ' · Choose the client and spreadsheet.'
                    : ` · ${clientMap.get(bulkClientId) ?? 'Selected client'} · ${bulkRows.length} spreadsheet rows`}
                </p>
              </div>
              <button
                type="button"
                disabled={importing || previewing}
                onClick={closeBulkModal}
                className="rounded-md px-2 py-1 text-sm text-[var(--muted)] hover:bg-[var(--surface-muted)] disabled:opacity-50"
              >
                Close
              </button>
            </div>
            {bulkStep === 'upload' && (
              <>
                <div className="mt-4 rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] p-4 text-[12px] leading-5 text-[var(--foreground)]">
                  <p className="font-semibold">Spreadsheet instructions</p>
                  <ul className="mt-1 list-disc space-y-0.5 pl-5 text-[var(--muted)]">
                    <li>Full Name is required. Email, Mobile, Gender, and Date of Birth are optional.</li>
                    <li>If Date of Birth is provided, use YYYY-MM-DD.</li>
                    <li>One candidate per row; the selected client is used for every row.</li>
                    <li>Up to 500 rows per file. You can review and fix rows before importing.</li>
                  </ul>
                  <button
                    type="button"
                    onClick={downloadImportTemplate}
                    disabled={downloadingTemplate || previewing}
                    className="mt-3 inline-flex items-center gap-2 font-semibold text-[var(--primary)] disabled:opacity-50"
                  >
                    <Download size={14} />
                    {downloadingTemplate
                      ? 'Preparing template...'
                      : 'Download Excel template and column guide'}
                  </button>
                </div>
                <form onSubmit={previewBulkCandidates} className="mt-4 space-y-4">
                  <label className="block text-[12px] font-medium text-[var(--muted)]">
                    Client
                    <select
                      required
                      value={bulkClientId}
                      onChange={(event) => setBulkClientId(event.target.value)}
                      disabled={previewing || (bulkAddRequested && Boolean(initialClientId))}
                      className="mt-1 block w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-[13px] text-[var(--foreground)]"
                    >
                      <option value="">Select a client</option>
                      {clients
                        .filter((client) => !client.parentClientId)
                        .map((client) => (
                          <option key={client.id} value={client.id}>
                            {client.name}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label className="block text-[12px] font-medium text-[var(--muted)]">
                    Excel file (.xlsx)
                    <input
                      required
                      type="file"
                      accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                      disabled={previewing}
                      onChange={(event) => {
                        setBulkFile(event.target.files?.[0] ?? null);
                        setBulkRows([]);
                        setBulkResult(null);
                        setBulkError(null);
                      }}
                      className="mt-1 block w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-[13px] text-[var(--foreground)] file:mr-3 file:rounded-md file:border-0 file:bg-[var(--surface-muted)] file:px-3 file:py-1.5 file:text-[12px] file:font-semibold"
                    />
                  </label>
                  {(user?.role.isCompanyAdmin || user?.role.isSuperAdmin) && (
                    <label className="flex items-start gap-3 rounded-lg border border-[var(--border)] p-3 text-[12px]">
                      <input
                        type="checkbox"
                        checked={sendBulkInvites}
                        disabled={previewing}
                        onChange={(event) => {
                          setSendBulkInvites(event.target.checked);
                          setBulkRows([]);
                          setBulkResult(null);
                          setBulkError(null);
                        }}
                        className="mt-0.5 h-4 w-4 accent-[var(--primary)]"
                      />
                      <span>
                        <span className="flex items-center gap-1.5 font-semibold text-[var(--foreground)]">
                          <Mail size={14} />
                          Send candidate portal invitation emails
                        </span>
                        <span className="mt-1 block text-[var(--muted)]">
                          Each row must include a valid email address when this option is selected.
                        </span>
                      </span>
                    </label>
                  )}
                  {bulkError && (
                    <p role="alert" className="text-[12px] text-[#FF6B6B]">
                      {bulkError}
                    </p>
                  )}
                  <div className="flex justify-end gap-2 border-t border-[var(--border)] pt-4">
                    <button
                      type="button"
                      disabled={previewing}
                      onClick={closeBulkModal}
                      className="rounded-lg border border-[var(--border)] px-4 py-2 text-[13px] font-semibold disabled:opacity-50"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={previewing || !bulkClientId || !bulkFile}
                      className="inline-flex items-center gap-2 rounded-lg bg-[var(--primary)] px-4 py-2 text-[13px] font-semibold text-[var(--primary-foreground)] disabled:opacity-50"
                    >
                      <ArrowRight size={15} />
                      {previewing ? 'Reading spreadsheet...' : 'Next Step'}
                    </button>
                  </div>
                </form>
              </>
            )}
            {bulkStep === 'review' && (
              <>
                <p className="mt-4 text-[12px] text-[var(--muted)]">
                  Review each spreadsheet row and correct any highlighted fields before continuing.
                </p>
                <div className="mt-3 max-h-[55vh] overflow-auto rounded-lg border border-[var(--border)]">
                  <table className="w-full min-w-[1050px] text-left text-[12px]">
                    <thead className="sticky top-0 bg-[var(--surface-muted)] text-[11px] text-[var(--muted)]">
                      <tr>
                        <th className="px-3 py-2">Excel row</th>
                        <th className="px-3 py-2">Full Name *</th>
                        <th className="px-3 py-2">Email</th>
                        <th className="px-3 py-2">Mobile</th>
                        <th className="px-3 py-2">Gender</th>
                        <th className="px-3 py-2">Date of Birth</th>
                        <th className="px-3 py-2">Review</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border)]">
                      {bulkRows.map((row) => (
                        <tr key={row.row} className="align-top">
                          <td className="px-3 py-3 font-mono">{row.row}</td>
                          {(
                            [
                              ['fullName', 'text'],
                              ['email', 'email'],
                              ['phone', 'text'],
                              ['gender', 'text'],
                              ['dateOfBirth', 'text'],
                            ] as const
                          ).map(([field, type]) => (
                            <td key={field} className="px-2 py-2">
                              <input
                                type={type}
                                maxLength={
                                  field === 'fullName'
                                    ? 255
                                    : field === 'email'
                                      ? 255
                                      : field === 'phone'
                                        ? 50
                                        : field === 'gender'
                                          ? 30
                                          : undefined
                                }
                                placeholder={field === 'dateOfBirth' ? 'YYYY-MM-DD (optional)' : ''}
                                aria-label={`${field} for spreadsheet row ${row.row}`}
                                value={row.candidate[field]}
                                disabled={validatingRows}
                                onChange={(event) =>
                                  updateBulkCandidate(row.row, field, event.target.value)
                                }
                                className="w-full min-w-36 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-2 text-[12px] text-[var(--foreground)]"
                              />
                            </td>
                          ))}
                          <td className="max-w-64 px-3 py-2">
                            {row.errors.length ? (
                              <ul className="space-y-1 text-[#FF6B6B]">
                                {row.errors.map((message) => (
                                  <li key={message}>Row {row.row}: {message}</li>
                                ))}
                              </ul>
                            ) : (
                              <span className="font-semibold text-emerald-700">Ready</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {bulkError && (
                  <p role="alert" className="mt-3 text-[12px] text-[#FF6B6B]">
                    {bulkError}
                  </p>
                )}
                <div className="mt-4 flex justify-between gap-2 border-t border-[var(--border)] pt-4">
                  <button
                    type="button"
                    disabled={validatingRows}
                    onClick={() => {
                      setBulkError(null);
                      setBulkStep('upload');
                    }}
                    className="inline-flex items-center gap-2 rounded-lg border border-[var(--border)] px-4 py-2 text-[13px] font-semibold disabled:opacity-50"
                  >
                    <ArrowLeft size={15} />
                    Back
                  </button>
                  <button
                    type="button"
                    onClick={advanceBulkReview}
                    disabled={validatingRows}
                    className="inline-flex items-center gap-2 rounded-lg bg-[var(--primary)] px-4 py-2 text-[13px] font-semibold text-[var(--primary-foreground)] disabled:opacity-50"
                  >
                    {validatingRows ? 'Checking rows...' : 'Next Step'}
                    {!validatingRows && <ArrowRight size={15} />}
                  </button>
                </div>
              </>
            )}
            {bulkStep === 'final' && (
              <>
                <div className="mt-4 rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] p-3 text-[12px]">
                  <p className="font-semibold">
                    {bulkRows.length} candidate{bulkRows.length === 1 ? '' : 's'} ready for{' '}
                    {clientMap.get(bulkClientId) ?? 'the selected client'}.
                  </p>
                  <p className="mt-1 text-[var(--muted)]">
                    Review the final data below. Nothing is added until you choose Add bulk
                    candidates.
                  </p>
                  {sendBulkInvites && (
                    <p className="mt-1 font-medium text-[var(--foreground)]">
                      Portal invitation emails will be sent to these candidates.
                    </p>
                  )}
                </div>
                <div className="mt-3 max-h-[55vh] overflow-auto rounded-lg border border-[var(--border)]">
                  <table className="w-full min-w-[850px] text-left text-[12px]">
                    <thead className="sticky top-0 bg-[var(--surface-muted)] text-[11px] text-[var(--muted)]">
                      <tr>
                        <th className="px-3 py-2">Excel row</th>
                        <th className="px-3 py-2">Full Name</th>
                        <th className="px-3 py-2">Email</th>
                        <th className="px-3 py-2">Mobile</th>
                        <th className="px-3 py-2">Gender</th>
                        <th className="px-3 py-2">Date of Birth</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border)]">
                      {bulkRows.map((row) => (
                        <tr key={row.row}>
                          <td className="px-3 py-2 font-mono">{row.row}</td>
                          <td className="px-3 py-2">{row.candidate.fullName}</td>
                          <td className="px-3 py-2">{row.candidate.email}</td>
                          <td className="px-3 py-2">{row.candidate.phone}</td>
                          <td className="px-3 py-2">{row.candidate.gender}</td>
                          <td className="px-3 py-2">{row.candidate.dateOfBirth || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {bulkResult && (
                  <div role="status" className="mt-3 rounded-lg border border-[var(--border)] p-3 text-[12px]">
                    <p className="font-semibold">
                      Import complete: {bulkResult.createdCount} added, {bulkResult.failedCount} failed.
                    </p>
                    {bulkResult.errors.length > 0 && (
                      <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto text-[#FF6B6B]">
                        {bulkResult.errors.map((item) => (
                          <li key={`${item.row}-${item.message}`}>
                            Row {item.row}: {item.message}
                          </li>
                        ))}
                      </ul>
                    )}
                    {bulkResult.invitationErrors.length > 0 && (
                      <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto text-[#FF6B6B]">
                        {bulkResult.invitationErrors.map((item) => (
                          <li key={`${item.row}-${item.message}`}>
                            Row {item.row}: Invitation failed — {item.message}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
                {bulkError && (
                  <p role="alert" className="mt-3 text-[12px] text-[#FF6B6B]">
                    {bulkError}
                  </p>
                )}
                <div className="mt-4 flex justify-between gap-2 border-t border-[var(--border)] pt-4">
                  <button
                    type="button"
                    disabled={importing || Boolean(bulkResult)}
                    onClick={() => setBulkStep('review')}
                    className="inline-flex items-center gap-2 rounded-lg border border-[var(--border)] px-4 py-2 text-[13px] font-semibold disabled:opacity-50"
                  >
                    <ArrowLeft size={15} />
                    Back to fix
                  </button>
                  <button
                    type="button"
                    onClick={submitBulkCandidates}
                    disabled={importing || Boolean(bulkResult) || bulkRows.length === 0}
                    className="inline-flex items-center gap-2 rounded-lg bg-[var(--primary)] px-4 py-2 text-[13px] font-semibold text-[var(--primary-foreground)] disabled:opacity-50"
                  >
                    <FileSpreadsheet size={15} />
                    {importing ? 'Adding candidates...' : 'Add bulk candidates'}
                  </button>
                </div>
              </>
            )}
          </section>
        </div>
      )}
      {deleteTarget && (
        <CandidateConfirmDialog
          title="Delete candidate?"
          description="This hides the candidate from active BGV workflows."
          confirmLabel="Delete"
          submitting={submitting}
          onConfirm={remove}
          onCancel={() => setDeleteTarget(null)}
        />
      )}
    </div>
  );
}
