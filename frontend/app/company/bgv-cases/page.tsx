'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Activity,
  CheckCircle2,
  ChevronRight,
  Download,
  FileCheck2,
  FileSpreadsheet,
  Layers3,
  Loader2,
  MessageSquare,
  Pencil,
  Plus,
  Search,
  Send,
} from 'lucide-react';
import { useAuth } from '@/src/auth/AuthProvider';
import { listClients, listSubclients } from '@/src/lib/api/clients';
import { getVerificationStatus } from '@/src/lib/verification-status';
import { formatCandidateName } from '@/src/lib/candidate-name';
import { bgvCaseStatusClass, bgvCaseStatusLabel } from '@/src/lib/bgv-case-status';
import { formatBGVTat } from '@/src/lib/bgv-tat';
import {
  createBGVCase,
  downloadBGVReport,
  exportBGVCases,
  getBGVCase,
  listBGVCases,
  transitionBGVCase,
  updateBGVCaseChecks,
  updateBGVCaseMeta,
  ApiError,
} from '@/src/lib/api/bgv';
import BGVCaseWizardModal from '@/src/components/layout/company/bgv/BGVCaseWizardModal';
import VerificationCheckIcons from '@/src/components/bgv/VerificationCheckIcons';
import type { BGVCase, BGVCaseStatus } from '@/src/types/bgv';
import type { CreateBGVCasePayload } from '@/src/types/bgv';
import type { Client } from '@/src/types/client';
import type { PaginationMeta } from '@/src/types/user';

const statuses: BGVCaseStatus[] = [
  'DRAFT',
  'INITIATED',
  'CONSENT_PENDING',
  'IN_PROGRESS',
  'UNDER_REVIEW',
  'COMPLETED',
  'ON_HOLD',
  'CANCELLED',
];
const caseSummaryCards = [
  {
    label: 'All cases',
    status: '' as const,
    accent: 'var(--primary)',
    icon: Layers3,
    hint: 'Every verification case',
  },
  {
    label: 'Initiated',
    status: 'INITIATED' as const,
    accent: '#5EA8D9',
    icon: Send,
    hint: 'Recently started',
  },
  {
    label: 'In progress',
    status: 'IN_PROGRESS' as const,
    accent: '#F2AE55',
    icon: Activity,
    hint: 'Checks underway',
  },
  {
    label: 'Completed',
    status: 'COMPLETED' as const,
    accent: '#269A78',
    icon: CheckCircle2,
    hint: 'Ready to review',
  },
];

export default function BGVCaseListPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialStatus = statuses.find((value) => value === searchParams.get('status')) ?? '';
  const initialClientId = searchParams.get('clientId') || '';
  const initialCandidateId = searchParams.get('candidateId') || '';
  const initialCreateCandidateId = searchParams.get('createCandidateId') || '';
  const { accessToken } = useAuth();
  const [clients, setClients] = useState<Client[]>([]);
  const [subclients, setSubclients] = useState<Client[]>([]);
  const [clientsLoading, setClientsLoading] = useState(true);
  const [clientLoadError, setClientLoadError] = useState<string | null>(null);
  const [subclientLoadError, setSubclientLoadError] = useState<string | null>(null);
  const [items, setItems] = useState<BGVCase[]>([]);
  const [meta, setMeta] = useState<PaginationMeta>({ page: 1, limit: 20, total: 0, totalPages: 1 });
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [clientId, setClientId] = useState(initialClientId);
  const [subclientId, setSubclientId] = useState('');
  const [candidateId, setCandidateId] = useState(initialCreateCandidateId || initialCandidateId);
  const [status, setStatus] = useState<BGVCaseStatus | ''>(initialStatus);
  const [initiatedFrom, setInitiatedFrom] = useState('');
  const [initiatedTo, setInitiatedTo] = useState('');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [summaryCounts, setSummaryCounts] = useState<Record<string, number | null>>({
    '': null,
    INITIATED: null,
    IN_PROGRESS: null,
    COMPLETED: null,
  });
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(Boolean(initialCreateCandidateId));
  const [preselectedCandidateId, setPreselectedCandidateId] = useState(initialCreateCandidateId);
  const [draftToResume, setDraftToResume] = useState<BGVCase | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [actionId, setActionId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await listBGVCases(
        {
          page,
          limit: 20,
          search,
          clientId: clientId || undefined,
          subclientId: subclientId || undefined,
          candidateId: candidateId || undefined,
          status,
          initiatedFrom,
          initiatedTo,
          sortBy: 'createdAt',
          sortOrder,
        },
        accessToken,
      );
      setItems(data.items);
      setMeta(data.meta);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load BGV cases.');
    } finally {
      setLoading(false);
    }
  }, [
    accessToken,
    page,
    search,
    clientId,
    subclientId,
    candidateId,
    status,
    initiatedFrom,
    initiatedTo,
    sortOrder,
  ]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  useEffect(() => {
    let active = true;
    const loadClients = async () => {
      setClientsLoading(true);
      setClientLoadError(null);
      try {
        const result = await listClients(
          { page: 1, limit: 200, sortBy: 'name', sortOrder: 'asc' },
          accessToken,
        );
        if (active) setClients(result.items);
      } catch (cause) {
        if (active)
          setClientLoadError(
            cause instanceof Error ? cause.message : 'Could not load clients for filtering.',
          );
      } finally {
        if (active) setClientsLoading(false);
      }
    };
    void loadClients();
    return () => {
      active = false;
    };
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
          setSubclientLoadError(
            cause instanceof Error ? cause.message : 'Could not load subclients.',
          );
        }
      });
    return () => {
      active = false;
    };
  }, [accessToken, clientId]);

  useEffect(() => {
    let active = true;
    const loadSummary = async () => {
      setSummaryLoading(true);
      setSummaryError(null);
      const results = await Promise.all(
        caseSummaryCards.map(({ status: cardStatus }) =>
          listBGVCases(
            {
              page: 1,
              limit: 1,
              clientId: clientId || undefined,
              subclientId: subclientId || undefined,
              candidateId: candidateId || undefined,
              status: cardStatus || undefined,
              initiatedFrom: initiatedFrom || undefined,
              initiatedTo: initiatedTo || undefined,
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
            'Some summary counts could not be loaded. Check your access and try again.',
          );
        setSummaryLoading(false);
      }
    };
    void loadSummary();
    return () => {
      active = false;
    };
  }, [accessToken, candidateId, clientId, subclientId, initiatedFrom, initiatedTo]);

  const move = async (item: BGVCase, next: BGVCaseStatus) => {
    try {
      await transitionBGVCase(item.id, next, undefined, accessToken);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not update case.');
    }
  };

  const saveCase = async (
    payload: CreateBGVCasePayload,
    intent: 'draft' | 'create',
    draftId?: string,
  ) => {
    setSubmitting(true);
    setError(null);
    try {
      if (draftId) {
        await updateBGVCaseMeta(
          draftId,
          {
            clientReference: payload.clientReference || '',
            packageName: payload.packageName || '',
            remarks: payload.remarks || '',
          },
          accessToken,
        );
        await updateBGVCaseChecks(draftId, payload.checks || [], accessToken);
        if (intent === 'create')
          await transitionBGVCase(draftId, 'INITIATED', undefined, accessToken);
      } else {
        await createBGVCase(payload, accessToken);
      }
      setShowCreate(false);
      setDraftToResume(null);
      setPreselectedCandidateId('');
      if (initialCreateCandidateId) router.replace('/company/bgv-cases');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not create BGV case.');
    } finally {
      setSubmitting(false);
    }
  };

  const resumeDraft = async (item: BGVCase) => {
    setActionId(`resume-${item.id}`);
    setError(null);
    try {
      setDraftToResume(await getBGVCase(item.id, accessToken));
      setShowCreate(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load this draft.');
    } finally {
      setActionId(null);
    }
  };

  const downloadReport = async (item: BGVCase) => {
    setActionId(`download-${item.id}`);
    setError(null);
    try {
      const blob = await downloadBGVReport(item.id, accessToken);
      const candidateName = item.candidate
        ? formatCandidateName(item.candidate).replace(/\s+/g, '_')
        : 'Candidate';
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = `${item.caseNumber}_${candidateName}_BGV_FinalReport.pdf`;
      link.click();
      URL.revokeObjectURL(link.href);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not download report.');
    } finally {
      setActionId(null);
    }
  };

  const exportCases = async () => {
    setActionId('export');
    setError(null);
    try {
      const blob = await exportBGVCases(
        {
          search,
          clientId: clientId || undefined,
          subclientId: subclientId || undefined,
          status,
          initiatedFrom,
          initiatedTo,
        },
        accessToken,
      );
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = `bgv-cases-${initiatedFrom || 'all'}-to-${initiatedTo || 'all'}.xlsx`;
      link.click();
      URL.revokeObjectURL(link.href);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not export BGV cases.');
    } finally {
      setActionId(null);
    }
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] uppercase tracking-[0.14em] text-[var(--primary)]">
            Verification operations
          </p>
          <h1 className="text-[26px] font-semibold">BGV Cases</h1>
          <p className="mt-1 text-[13px] text-[var(--muted)]">
            Track candidates through consent, verification, review, and completion.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={exportCases}
            disabled={actionId !== null}
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-[var(--border)] px-4 py-2.5 text-[13px] font-semibold text-[var(--foreground)] hover:border-[var(--primary)] hover:text-[var(--primary)] disabled:opacity-50"
          >
            {actionId === 'export' ? (
              <Loader2 size={15} className="animate-spin" />
            ) : (
              <FileSpreadsheet size={15} />
            )}{' '}
            Export Excel
          </button>
          <button
            type="button"
            onClick={() => {
              setDraftToResume(null);
              setShowCreate(true);
            }}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-[var(--primary)] px-4 py-2.5 text-[13px] font-semibold text-[var(--primary-foreground)]"
          >
            <Plus size={15} /> New case
          </button>
        </div>
      </div>

      <section aria-label="BGV case summary" className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-[15px] font-semibold">Case overview</h2>
            <p className="mt-0.5 text-[11px] text-[var(--muted)]">
              Choose a stage to filter the case list. Counts follow the selected initiation dates.
            </p>
          </div>
          {(status || clientId || subclientId || candidateId || initiatedFrom || initiatedTo) && (
            <button
              type="button"
              onClick={() => {
                setPage(1);
                setStatus('');
                setClientId('');
                setSubclientId('');
                setCandidateId('');
                setInitiatedFrom('');
                setInitiatedTo('');
              }}
              className="text-[11px] font-semibold text-[var(--primary)] hover:underline"
            >
              Clear overview filters
            </button>
          )}
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {caseSummaryCards.map((card) => {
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
                className={`group relative isolate overflow-hidden rounded-xl border bg-[var(--surface)] p-3 text-left shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] focus-visible:ring-offset-2 ${selected ? 'ring-2 ring-[var(--primary)]/40 ring-offset-1' : 'hover:border-[var(--primary)]/40'}`}
                style={{
                  borderColor: selected ? card.accent : undefined,
                  boxShadow: selected ? `0 4px 14px ${card.accent}20` : undefined,
                }}
              >
                <span
                  className="absolute inset-x-0 top-0 h-0.5"
                  style={{ background: card.accent }}
                />
                <span
                  className="pointer-events-none absolute -right-5 -top-7 -z-10 h-20 w-20 rounded-full opacity-[0.07] transition-transform duration-300 group-hover:scale-125"
                  style={{ background: card.accent }}
                />
                <span className="flex items-center justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-2">
                    <span
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
                      style={{ background: `${card.accent}18`, color: card.accent }}
                    >
                      <Icon size={16} strokeWidth={2.1} />
                    </span>
                    <span className="truncate text-[11px] font-semibold text-[var(--muted)]">
                      {card.label}
                    </span>
                  </span>
                  <span
                    className="flex shrink-0 items-center gap-1 text-[10px] font-semibold"
                    style={{ color: selected ? card.accent : 'var(--muted)' }}
                  >
                    {selected ? (
                      'Active'
                    ) : (
                      <ChevronRight
                        size={14}
                        className="transition-transform group-hover:translate-x-0.5"
                      />
                    )}
                  </span>
                </span>
                <span className="mt-2 block text-[24px] font-bold leading-none tracking-tight tabular-nums text-[var(--foreground)]">
                  {summaryLoading ? (
                    <span className="inline-block h-6 w-10 animate-pulse rounded-md bg-[var(--surface-muted)] align-middle" />
                  ) : (
                    (summaryCounts[card.status] ?? '—')
                  )}
                </span>
                <span className="mt-1 block truncate text-[10px] text-[var(--muted)]">
                  {card.hint}
                </span>
              </button>
            );
          })}
        </div>
      </section>
      {summaryError && (
        <p role="alert" className="text-[12px] text-[#FF6B6B]">
          {summaryError}
        </p>
      )}
      {candidateId && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--primary)]/20 bg-[var(--primary)]/5 px-4 py-3 text-sm">
          <span className="font-medium">Showing BGV cases for the selected candidate.</span>
          <button
            type="button"
            onClick={() => {
              setPage(1);
              setCandidateId('');
            }}
            className="text-xs font-semibold text-[var(--primary)] hover:underline"
          >
            Show all cases
          </button>
        </div>
      )}

      <div className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          <label className="relative min-w-0 sm:col-span-2 xl:col-span-2">
            <Search size={15} className="absolute left-3 top-3 text-[var(--muted)]" />
            <input
              value={search}
              onChange={(event) => {
                setPage(1);
                setSearch(event.target.value);
              }}
              placeholder="Search candidate name or case number"
              className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] py-2.5 pl-9 pr-3 text-[13px]"
            />
          </label>
          <select
            value={status}
            onChange={(event) => {
              setPage(1);
              setStatus(event.target.value as BGVCaseStatus | '');
            }}
            className={`rounded-lg border px-3 py-2.5 text-[13px] font-medium xl:col-span-1 ${status ? bgvCaseStatusClass(status) : 'border-[var(--border)] bg-[var(--surface)] text-[var(--foreground)]'}`}
          >
            <option value="">All statuses</option>
            {statuses.map((value) => (
              <option key={value} value={value}>
                {bgvCaseStatusLabel(value)}
              </option>
            ))}
          </select>
          <select
            value={clientId}
            onChange={(event) => {
              setPage(1);
              setClientId(event.target.value);
              setSubclientId('');
              setSubclients([]);
              setSubclientLoadError(null);
            }}
            className={`min-w-0 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-[13px] ${clientId ? 'xl:col-span-1' : 'xl:col-span-2'}`}
            aria-label="Filter cases by client"
            disabled={clientsLoading}
          >
            <option value="">{clientsLoading ? 'Loading clients...' : 'All clients'}</option>
            {clients
              .filter((client) => !client.parentClientId)
              .map((client) => (
                <option key={client.id} value={client.id}>
                  {client.name}
                </option>
              ))}
          </select>
          {clientId && (
            <select
              value={subclientId}
              onChange={(event) => {
                setPage(1);
                setSubclientId(event.target.value);
              }}
              className="min-w-0 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-[13px] xl:col-span-1"
              aria-label="Filter cases by subclient"
            >
              <option value="">All subclients</option>
              <option value="none">Direct client cases</option>
              {subclients.map((subclient) => (
                <option key={subclient.id} value={subclient.id}>
                  {subclient.name}
                </option>
              ))}
            </select>
          )}
        </div>
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
          <label className="flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-[11px] text-[var(--muted)]">
            Initiated from
            <input
              type="date"
              value={initiatedFrom}
              onChange={(event) => {
                setPage(1);
                setInitiatedFrom(event.target.value);
              }}
              className="bg-transparent text-[13px] text-[var(--foreground)] outline-none"
            />
          </label>
          <label className="flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-[11px] text-[var(--muted)]">
            Initiated to
            <input
              type="date"
              value={initiatedTo}
              onChange={(event) => {
                setPage(1);
                setInitiatedTo(event.target.value);
              }}
              className="bg-transparent text-[13px] text-[var(--foreground)] outline-none"
            />
          </label>
          <label className="flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-[11px] text-[var(--muted)]">
            Added order
            <select
              value={sortOrder}
              onChange={(event) => {
                setPage(1);
                setSortOrder(event.target.value as 'asc' | 'desc');
              }}
              className="bg-transparent text-[13px] text-[var(--foreground)] outline-none"
              aria-label="Sort BGV cases by added date"
            >
              <option value="desc">Newest first</option>
              <option value="asc">Oldest first</option>
            </select>
          </label>
        </div>
      </div>
      {clientLoadError && (
        <p role="alert" className="text-[12px] text-[#FF6B6B]">
          {clientLoadError}
        </p>
      )}
      {subclientLoadError && (
        <p role="alert" className="text-[12px] text-[#FF6B6B]">
          {subclientLoadError}
        </p>
      )}

      <div className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13px]">
            <thead className="border-b border-[var(--border)] text-[11px] uppercase tracking-wider text-[var(--muted)]">
              <tr>
                <th className="px-5 py-3">Case</th>
                <th className="px-5 py-3">Candidate</th>
                <th className="px-5 py-3">Client</th>
                <th className="px-5 py-3">TAT (business days)</th>
                <th className="px-5 py-3">Checks</th>
                <th className="px-5 py-3">Verification status</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3">Next step</th>
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {loading ? (
                <tr>
                  <td colSpan={9} className="px-5 py-12 text-center text-[var(--muted)]">
                    Loading cases...
                  </td>
                </tr>
              ) : error ? (
                <tr>
                  <td colSpan={9} className="px-5 py-12 text-center text-[#FF6B6B]">
                    {error}
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-5 py-12 text-center text-[var(--muted)]">
                    <FileCheck2 size={24} className="mx-auto mb-2" />
                    No BGV cases found.
                  </td>
                </tr>
              ) : (
                items.map((item) => (
                  <tr
                    key={item.id}
                    onClick={() =>
                      window.open(`/company/bgv-cases/${item.id}`, '_blank', 'noopener,noreferrer')
                    }
                    className="cursor-pointer transition-colors hover:bg-[var(--surface-muted)]/50"
                  >
                    <td className="px-5 py-4 font-mono text-[12px]">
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
                        className="text-[var(--primary)] hover:underline"
                      >
                        {item.caseNumber}
                      </button>
                      {(item.openInsufficiencyCount ?? 0) > 0 && (
                        <span
                          title={`${item.openInsufficiencyCount} open insufficiency request(s)`}
                          className="mt-1 inline-flex items-center gap-1 rounded-full bg-amber-500/10 px-2 py-0.5 font-sans text-[9px] font-semibold text-amber-800"
                        >
                          <MessageSquare size={11} />
                          Needs info · {item.openInsufficiencyCount}
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-4 font-medium text-[#4169E1]">
                      {item.candidate ? formatCandidateName(item.candidate) : item.candidateId}
                    </td>
                    <td className="px-5 py-4 text-[var(--muted)]">
                      <p>{item.client?.name ?? item.clientId}</p>
                      {item.subclient?.name && (
                        <p className="mt-0.5 text-[11px]">Subclient: {item.subclient.name}</p>
                      )}
                    </td>
                    <td
                      className="px-5 py-4 tabular-nums text-[var(--muted)]"
                      title="Elapsed business days from initiation until completion or now"
                    >
                      {formatBGVTat(
                        item.initiatedAt ?? item.createdAt,
                        item.completedAt ?? (item.status === 'CANCELLED' ? item.updatedAt : null),
                      )}
                    </td>
                    <td className="px-5 py-4">
                      <VerificationCheckIcons checks={item.verificationChecks ?? []} />
                    </td>
                    <td className="px-5 py-4">
                      {(() => {
                        const verification = getVerificationStatus(item.verificationStatuses);
                        return (
                          <span
                            className={`inline-flex rounded-full px-2.5 py-1 text-[10px] font-semibold ${verification.className}`}
                          >
                            {verification.label}
                          </span>
                        );
                      })()}
                    </td>
                    <td className="px-5 py-4">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-semibold ${bgvCaseStatusClass(item.status)}`}
                      >
                        <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
                        {bgvCaseStatusLabel(item.status)}
                      </span>
                    </td>
                    <td className="px-5 py-4">
                      {item.status === 'DRAFT' && (
                        <button
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            void resumeDraft(item);
                          }}
                          disabled={actionId !== null}
                          className="text-[12px] font-semibold text-[var(--primary)] disabled:opacity-50"
                        >
                          {actionId === `resume-${item.id}` ? 'Opening...' : 'Resume draft'}
                        </button>
                      )}
                      {item.status === 'IN_PROGRESS' && (
                        <button
                          onClick={(event) => {
                            event.stopPropagation();
                            void move(item, 'UNDER_REVIEW');
                          }}
                          className="text-[12px] font-semibold text-[var(--primary)]"
                        >
                          Review
                        </button>
                      )}
                      {item.status === 'UNDER_REVIEW' && (
                        <button
                          onClick={(event) => {
                            event.stopPropagation();
                            void move(item, 'COMPLETED');
                          }}
                          className="text-[12px] font-semibold text-[var(--primary)]"
                        >
                          Complete
                        </button>
                      )}
                    </td>
                    <td className="px-5 py-4 text-right">
                      <div className="flex items-center justify-end gap-1">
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
                          className="rounded-md p-2 text-[var(--muted)] hover:bg-[var(--primary)]/10 hover:text-[var(--primary)]"
                          aria-label={`Edit case ${item.caseNumber}`}
                          title="Edit case"
                        >
                          <Pencil size={15} />
                        </button>
                        <button
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            void downloadReport(item);
                          }}
                          disabled={actionId !== null}
                          className="rounded-md p-2 text-[var(--muted)] hover:bg-[var(--primary)]/10 hover:text-[var(--primary)] disabled:opacity-40"
                          aria-label={`Download report for ${item.caseNumber}`}
                          title="Download report"
                        >
                          {actionId === `download-${item.id}` ? (
                            <Loader2 size={15} className="animate-spin" />
                          ) : (
                            <Download size={15} />
                          )}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <div className="flex flex-col items-center gap-2.5 border-t border-[var(--border)] px-5 py-3 text-[12px] text-[var(--muted)]">
          <span>{meta.total} cases</span>
          <div className="flex justify-center gap-2">
            <button
              disabled={page <= 1}
              onClick={() => setPage((value) => value - 1)}
              className="rounded-md border border-[var(--border)] px-3 py-1.5 disabled:opacity-40"
            >
              Previous
            </button>
            <button
              disabled={page >= meta.totalPages}
              onClick={() => setPage((value) => value + 1)}
              className="rounded-md border border-[var(--border)] px-3 py-1.5 disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {showCreate && (
        <BGVCaseWizardModal
          token={accessToken}
          submitting={submitting}
          error={error}
          initialDraft={draftToResume}
          preselectedCandidateId={preselectedCandidateId}
          onClose={() => {
            if (!submitting) {
              setShowCreate(false);
              setDraftToResume(null);
              setPreselectedCandidateId('');
              if (initialCreateCandidateId) router.replace('/company/bgv-cases');
            }
          }}
          onSubmit={saveCase}
        />
      )}
    </div>
  );
}
