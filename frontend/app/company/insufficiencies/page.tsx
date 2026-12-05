'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  ExternalLink,
  FileText,
  LoaderCircle,
  MessageSquareText,
  Plus,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { useAuth } from '@/src/auth/AuthProvider';
import {
  ApiError,
  createVerificationInsufficiency,
  listBGVCases,
  listCompanyInsufficiencies,
  listVerifications,
  resolveFileUrl,
  reviewVerificationInsufficiencyReply,
  type CompanyInsufficiency,
} from '@/src/lib/api/bgv';
import type { BGVCase, VerificationCheck } from '@/src/types/bgv';

const dateText = (value: string) =>
  new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(value),
  );
const humanize = (value: string) =>
  value
    .replaceAll('_', ' ')
    .toLowerCase()
    .replace(/^\w/, (letter) => letter.toUpperCase());
const statusClass = (status: CompanyInsufficiency['status']) =>
  status === 'OPEN'
    ? 'bg-amber-500/10 text-amber-700'
    : 'bg-emerald-500/10 text-emerald-700';

export default function CompanyInsufficienciesPage() {
  const { accessToken, user } = useAuth();
  const searchParams = useSearchParams();
  const initialCaseId = searchParams.get('caseId') || '';
  const canReview =
    user?.role?.isSuperAdmin === true || user?.permissions?.includes('bgv.verification.review') === true;
  const [items, setItems] = useState<CompanyInsufficiency[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [statusFilter, setStatusFilter] = useState<'OPEN' | 'RESOLVED' | 'ALL'>('OPEN');
  const [caseIdFilter, setCaseIdFilter] = useState(initialCaseId);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selectedIdRef = useRef<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingReplyId, setSavingReplyId] = useState<string | null>(null);
  const [reviewReasons, setReviewReasons] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [showCreate, setShowCreate] = useState(false);
  const [caseSearchInput, setCaseSearchInput] = useState('');
  const [caseSearch, setCaseSearch] = useState('');
  const [caseOptions, setCaseOptions] = useState<BGVCase[]>([]);
  const [selectedCaseId, setSelectedCaseId] = useState('');
  const [checkOptions, setCheckOptions] = useState<VerificationCheck[]>([]);
  const [selectedCheckId, setSelectedCheckId] = useState('');
  const [provided, setProvided] = useState('');
  const [needed, setNeeded] = useState('');
  const [loadingCases, setLoadingCases] = useState(false);
  const [loadingChecks, setLoadingChecks] = useState(false);
  const [savingRequest, setSavingRequest] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const selected = items.find((item) => item.id === selectedId) ?? null;
  const selectedCase = caseOptions.find((item) => item.id === selectedCaseId);
  const availableChecks = checkOptions.filter(
    (check) => !check.isLocked && !['COMPLETED', 'CANCELLED'].includes(selectedCase?.status || ''),
  );

  const loadRequests = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await listCompanyInsufficiencies(
        {
          page,
          limit: 10,
          search,
          status: statusFilter,
          ...(caseIdFilter ? { caseId: caseIdFilter } : {}),
        },
        accessToken,
      );
      setItems(result.items);
      setTotal(result.meta.total);
      setTotalPages(result.meta.totalPages || 1);
      if (!result.items.some((item) => item.id === selectedIdRef.current)) {
        const first = result.items[0] ?? null;
        selectedIdRef.current = first?.id ?? null;
        setSelectedId(first?.id ?? null);
      }
    } catch (loadError) {
      setError(loadError instanceof ApiError ? loadError.message : 'Could not load insufficiency requests.');
    } finally {
      setLoading(false);
    }
  }, [accessToken, caseIdFilter, page, search, statusFilter]);

  useEffect(() => {
    const timer = window.setTimeout(() => void loadRequests(), 0);
    return () => window.clearTimeout(timer);
  }, [loadRequests]);

  useEffect(() => {
    if (!showCreate) return;
    let active = true;
    const timer = window.setTimeout(() => {
      setLoadingCases(true);
      listBGVCases({ page: 1, limit: 100, search: caseSearch }, accessToken)
        .then((result) => {
          if (active) {
            setCaseOptions(
              result.items.filter((item) => !['COMPLETED', 'CANCELLED'].includes(item.status)),
            );
          }
        })
        .catch((loadError: unknown) => {
          if (active) {
            setCreateError(
              loadError instanceof ApiError ? loadError.message : 'Could not load BGV cases.',
            );
          }
        })
        .finally(() => {
          if (active) setLoadingCases(false);
        });
    }, 200);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [accessToken, caseSearch, showCreate]);

  useEffect(() => {
    if (!selectedCaseId) return;
    let active = true;
    listVerifications(selectedCaseId, accessToken)
      .then((result) => {
        if (!active) return;
        const eligible = result.filter((check) => !check.isLocked);
        setCheckOptions(eligible);
        setSelectedCheckId(eligible[0]?.id ?? '');
      })
      .catch((loadError: unknown) => {
        if (active) {
          setCreateError(
            loadError instanceof ApiError ? loadError.message : 'Could not load checks for this case.',
          );
        }
      })
      .finally(() => {
        if (active) setLoadingChecks(false);
      });
    return () => {
      active = false;
    };
  }, [accessToken, selectedCaseId]);

  const selectRequest = (item: CompanyInsufficiency) => {
    selectedIdRef.current = item.id;
    setSelectedId(item.id);
    setError(null);
    setNotice(null);
  };

  const applySearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLoading(true);
    setPage(1);
    setSearch(searchInput.trim());
  };

  const reviewReply = async (
    item: CompanyInsufficiency,
    replyId: string,
    decision: 'ACCEPT' | 'REJECT',
  ) => {
    if (!item.check) {
      setError('This request is not linked to a verification check.');
      return;
    }
    const reason = reviewReasons[replyId]?.trim() || '';
    if (decision === 'REJECT' && !reason) {
      setError('Add a return note before sending the response back for correction.');
      return;
    }
    setSavingReplyId(replyId);
    setError(null);
    setNotice(null);
    try {
      await reviewVerificationInsufficiencyReply(
        item.check.id,
        item.id,
        replyId,
        decision,
        reason,
        accessToken,
      );
      setReviewReasons((current) => ({ ...current, [replyId]: '' }));
      setNotice(
        decision === 'ACCEPT'
          ? 'Client documents were approved and attached to the verification.'
          : 'The response was returned to the client for correction.',
      );
      await loadRequests();
    } catch (reviewError) {
      setError(
        reviewError instanceof ApiError
          ? reviewError.message
          : 'Could not review the client response.',
      );
    } finally {
      setSavingReplyId(null);
    }
  };

  const openCreateForm = () => {
    setCreateError(null);
    setCaseSearchInput('');
    setCaseSearch('');
    setSelectedCaseId('');
    setSelectedCheckId('');
    setCheckOptions([]);
    setLoadingChecks(false);
    setProvided('');
    setNeeded('');
    setShowCreate(true);
  };

  const submitRequest = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const check = availableChecks.find((item) => item.id === selectedCheckId);
    if (!check || !provided.trim() || !needed.trim()) {
      setCreateError('Select an active check and complete both information fields.');
      return;
    }
    setSavingRequest(true);
    setCreateError(null);
    try {
      await createVerificationInsufficiency(check.id, provided.trim(), needed.trim(), accessToken);
      setShowCreate(false);
      setStatusFilter('OPEN');
      setPage(1);
      setCaseIdFilter('');
      setNotice('Insufficiency request sent to the client.');
      if (statusFilter === 'OPEN' && page === 1 && !caseIdFilter) {
        await loadRequests();
      }
    } catch (saveError) {
      setCreateError(
        saveError instanceof ApiError ? saveError.message : 'Could not create the insufficiency request.',
      );
    } finally {
      setSavingRequest(false);
    }
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-[var(--primary)]">
            <MessageSquareText size={19} />
            <span className="text-xs font-semibold uppercase tracking-wider">Verification workspace</span>
          </div>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight">Insufficiencies</h1>
          <p className="mt-1 max-w-2xl text-sm text-[var(--muted)]">
            Review and manage information requests across all BGV cases without opening each verification check.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canReview && (
            <button
              type="button"
              onClick={openCreateForm}
              className="inline-flex items-center gap-2 rounded-lg bg-[var(--primary)] px-3 py-2 text-sm font-semibold text-[var(--primary-foreground)]"
            >
              <Plus size={15} />
              New request
            </button>
          )}
          <button
            type="button"
            onClick={() => void loadRequests()}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm font-medium hover:bg-[var(--surface-muted)] disabled:opacity-50"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            Refresh
          </button>
        </div>
      </header>

      {caseIdFilter && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--primary)]/20 bg-[var(--primary)]/5 px-4 py-2.5 text-xs">
          <span>Showing insufficiencies for the selected case.</span>
          <button
            type="button"
            onClick={() => {
              setCaseIdFilter('');
              setPage(1);
            }}
            className="font-semibold text-[var(--primary)] hover:underline"
          >
            Clear case filter
          </button>
        </div>
      )}

      {error && (
        <div role="alert" className="flex items-start gap-2 rounded-xl border border-rose-500/20 bg-rose-500/5 p-3 text-sm text-rose-700">
          <AlertCircle size={17} className="mt-0.5 shrink-0" />
          {error}
        </div>
      )}
      {notice && (
        <div role="status" className="flex items-center gap-2 rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3 text-sm text-emerald-700">
          <CheckCircle2 size={17} />
          {notice}
        </div>
      )}

      <form
        onSubmit={applySearch}
        className="flex flex-col gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 sm:flex-row"
      >
        <label className="relative flex-1">
          <span className="sr-only">Search insufficiency requests</span>
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]" />
          <input
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            placeholder="Search case, candidate, or check type"
            className="w-full rounded-lg border border-[var(--border)] bg-[var(--background)] py-2.5 pl-9 pr-3 text-sm"
          />
        </label>
        <select
          aria-label="Filter insufficiency status"
          value={statusFilter}
          onChange={(event) => {
            setLoading(true);
            setStatusFilter(event.target.value as 'OPEN' | 'RESOLVED' | 'ALL');
            setPage(1);
          }}
          className="rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2.5 text-sm"
        >
          <option value="OPEN">Open requests</option>
          <option value="RESOLVED">Resolved requests</option>
          <option value="ALL">All requests</option>
        </select>
        <button type="submit" className="rounded-lg bg-[var(--primary)] px-4 py-2.5 text-sm font-semibold text-[var(--primary-foreground)]">
          Search
        </button>
      </form>

      <div className="grid min-h-[520px] gap-4 lg:grid-cols-[minmax(300px,0.85fr)_minmax(0,1.5fr)]">
        <section className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]">
          <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-3">
            <div>
              <h2 className="text-sm font-semibold">Request inbox</h2>
              <p className="text-xs text-[var(--muted)]">
                {total.toLocaleString()} total · page {page} of {totalPages}
              </p>
            </div>
            <span className="rounded-full bg-[var(--surface-muted)] px-2.5 py-1 text-xs font-semibold">
              {items.length} shown
            </span>
          </div>
          {loading ? (
            <div className="flex items-center justify-center gap-2 p-10 text-sm text-[var(--muted)]">
              <LoaderCircle size={17} className="animate-spin" />
              Loading…
            </div>
          ) : items.length === 0 ? (
            <div className="p-8 text-center">
              <MessageSquareText size={23} className="mx-auto text-[var(--muted)]" />
              <p className="mt-3 text-sm font-medium">No insufficiency requests found</p>
              <p className="mt-1 text-xs text-[var(--muted)]">
                New requests and client responses will appear here.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-[var(--border)]">
              {items.map((item) => {
                const pendingReplies = item.replies.filter(
                  (reply) => reply.reviewStatus === 'PENDING_REVIEW',
                ).length;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => selectRequest(item)}
                      aria-current={item.id === selectedId ? 'true' : undefined}
                      className={`w-full border-l-2 p-4 text-left transition-colors ${item.id === selectedId ? 'border-[var(--primary)] bg-[var(--primary)]/5' : 'border-transparent hover:bg-[var(--surface-muted)]'}`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="truncate text-sm font-semibold">{item.case.caseNumber}</span>
                        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${statusClass(item.status)}`}>
                          {humanize(item.status)}
                        </span>
                      </div>
                      <p className="mt-1 truncate text-xs text-[var(--muted)]">
                        {item.candidate.fullName} · {item.check?.label || 'Verification check'}
                      </p>
                      <p className="mt-2 line-clamp-2 text-xs leading-5 text-[var(--muted)]">
                        {item.needed}
                      </p>
                      <div className="mt-2 flex items-center justify-between gap-2 text-[10px] text-[var(--muted)]">
                        <time>{dateText(item.createdAt)}</time>
                        {pendingReplies > 0 && (
                          <span className="rounded-full bg-amber-500/10 px-2 py-0.5 font-semibold text-amber-700">
                            {pendingReplies} to review
                          </span>
                        )}
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <div className="flex justify-between border-t border-[var(--border)] p-3">
            <button
              type="button"
              disabled={page <= 1 || loading}
              onClick={() => {
                setLoading(true);
                setPage((current) => current - 1);
              }}
              className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] px-3 py-1.5 text-xs disabled:opacity-40"
            >
              <ChevronLeft size={13} /> Previous
            </button>
            <button
              type="button"
              disabled={page >= totalPages || loading}
              onClick={() => {
                setLoading(true);
                setPage((current) => current + 1);
              }}
              className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] px-3 py-1.5 text-xs disabled:opacity-40"
            >
              Next <ChevronRight size={13} />
            </button>
          </div>
        </section>

        <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)]">
          {!selected ? (
            <div className="flex h-full min-h-80 flex-col items-center justify-center p-8 text-center">
              <MessageSquareText size={26} className="text-[var(--muted)]" />
              <p className="mt-3 font-medium">Select an insufficiency request</p>
              <p className="mt-1 text-sm text-[var(--muted)]">
                Review the request and any documents submitted by the client.
              </p>
            </div>
          ) : (
            <div className="p-5 sm:p-7">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border)] pb-5">
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--muted)]">
                    <span>{selected.candidate.fullName}</span>
                    <span>·</span>
                    <span>{selected.candidate.candidateCode}</span>
                  </div>
                  <h2 className="mt-2 text-xl font-semibold">{selected.case.caseNumber}</h2>
                  <p className="mt-1 text-xs text-[var(--muted)]">
                    {selected.check?.label || 'Verification check'} · Requested by {selected.authorName} ·{' '}
                    {dateText(selected.createdAt)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${statusClass(selected.status)}`}>
                    <Clock3 size={13} />
                    {humanize(selected.status)}
                  </span>
                  <Link
                    href={`/company/bgv-cases/${selected.case.id}`}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] px-2.5 py-1.5 text-xs font-semibold hover:bg-[var(--surface-muted)]"
                  >
                    Open case <ExternalLink size={12} />
                  </Link>
                </div>
              </div>

              <div className="my-5 grid gap-4 sm:grid-cols-2">
                <div className="rounded-lg border border-[var(--border)] p-4">
                  <h3 className="text-xs font-semibold text-[var(--muted)]">Information already provided</h3>
                  <p className="mt-2 whitespace-pre-wrap text-sm leading-6">{selected.provided}</p>
                </div>
                <div className="rounded-lg border border-amber-500/20 bg-amber-500/5 p-4">
                  <h3 className="text-xs font-semibold text-amber-800">Information required</h3>
                  <p className="mt-2 whitespace-pre-wrap text-sm leading-6">{selected.needed}</p>
                </div>
              </div>

              {selected.replies.length === 0 ? (
                <div className="rounded-lg bg-[var(--surface-muted)] p-4 text-sm text-[var(--muted)]">
                  No client response has been submitted yet.
                </div>
              ) : (
                <div className="space-y-3">
                  <h3 className="text-sm font-semibold">Client responses</h3>
                  {selected.replies.map((reply) => {
                    const reviewAllowed =
                      canReview &&
                      selected.status === 'OPEN' &&
                      reply.reviewStatus === 'PENDING_REVIEW' &&
                      !selected.check?.isLocked &&
                      !['COMPLETED', 'CANCELLED'].includes(selected.case.status);
                    return (
                      <article key={reply.id} className="rounded-lg border border-[var(--border)] p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-xs font-semibold">
                            {reply.authorName} · {dateText(reply.createdAt)}
                          </p>
                          <span className="rounded-full bg-[var(--surface-muted)] px-2 py-0.5 text-[10px] font-semibold">
                            {humanize(reply.reviewStatus)}
                          </span>
                        </div>
                        {reply.message && (
                          <p className="mt-3 whitespace-pre-wrap text-sm leading-6">{reply.message}</p>
                        )}
                        {reply.documents.length > 0 && (
                          <div className="mt-3 space-y-2">
                            {reply.documents.map((document) => (
                              <a
                                key={document.id}
                                href={resolveFileUrl(document.fileUrl)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex items-center gap-2 text-sm font-medium text-[var(--primary)] hover:underline"
                              >
                                <FileText size={14} />
                                {document.fileName}
                              </a>
                            ))}
                          </div>
                        )}
                        {reply.reviewReason && (
                          <p className="mt-3 rounded-md bg-rose-500/5 p-3 text-xs text-rose-700">
                            Returned by {reply.reviewedByName || 'Verification team'}: {reply.reviewReason}
                          </p>
                        )}
                        {reviewAllowed && (
                          <div className="mt-4 border-t border-[var(--border)] pt-4">
                            <label className="block text-xs font-medium">
                              Return note <span className="font-normal text-[var(--muted)]">(required to reject)</span>
                              <textarea
                                rows={2}
                                maxLength={2000}
                                value={reviewReasons[reply.id] || ''}
                                onChange={(event) =>
                                  setReviewReasons((current) => ({
                                    ...current,
                                    [reply.id]: event.target.value,
                                  }))
                                }
                                className="mt-1.5 block w-full resize-y rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm"
                              />
                            </label>
                            <div className="mt-3 flex flex-wrap justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => void reviewReply(selected, reply.id, 'REJECT')}
                                disabled={savingReplyId === reply.id || !reviewReasons[reply.id]?.trim()}
                                className="rounded-lg border border-rose-500/30 px-3 py-2 text-xs font-semibold text-rose-700 disabled:opacity-50"
                              >
                                {savingReplyId === reply.id ? 'Saving…' : 'Return for correction'}
                              </button>
                              <button
                                type="button"
                                onClick={() => void reviewReply(selected, reply.id, 'ACCEPT')}
                                disabled={savingReplyId === reply.id}
                                className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
                              >
                                {savingReplyId === reply.id ? 'Saving…' : 'Approve and attach'}
                              </button>
                            </div>
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-insufficiency-title"
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-2xl sm:p-6"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="create-insufficiency-title" className="text-lg font-semibold">
                  New insufficiency request
                </h2>
                <p className="mt-1 text-xs text-[var(--muted)]">
                  Select an active case and check, then tell the client what information is missing.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                aria-label="Close dialog"
                className="rounded-lg p-1.5 text-[var(--muted)] hover:bg-[var(--surface-muted)]"
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={submitRequest} className="mt-5 space-y-4">
              <label className="block text-xs font-medium">
                Find case
                <div className="relative mt-1.5">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]" />
                  <input
                    value={caseSearchInput}
                    onChange={(event) => {
                      setCaseSearchInput(event.target.value);
                      setCaseSearch(event.target.value.trim());
                    }}
                    placeholder="Search case number, candidate, or reference"
                    className="w-full rounded-lg border border-[var(--border)] bg-[var(--background)] py-2.5 pl-9 pr-3 text-sm"
                  />
                </div>
                <select
                  value={selectedCaseId}
                  onChange={(event) => {
                    setSelectedCaseId(event.target.value);
                    setSelectedCheckId('');
                    setCheckOptions([]);
                    setLoadingChecks(Boolean(event.target.value));
                  }}
                  disabled={loadingCases}
                  className="mt-2 w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2.5 text-sm"
                >
                  <option value="">Select a BGV case</option>
                  {caseOptions.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.caseNumber} · {item.candidate ? `${item.candidate.fullName} (${item.candidate.candidateCode})` : 'Candidate'}
                    </option>
                  ))}
                </select>
                {loadingCases && <span className="mt-1 block text-[11px] text-[var(--muted)]">Loading cases…</span>}
              </label>

              <label className="block text-xs font-medium">
                Verification check
                <select
                  value={selectedCheckId}
                  onChange={(event) => setSelectedCheckId(event.target.value)}
                  disabled={!selectedCaseId || loadingChecks || availableChecks.length === 0}
                  className="mt-1.5 w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2.5 text-sm"
                >
                  <option value="">Select a check</option>
                  {availableChecks.map((check) => (
                    <option key={check.id} value={check.id}>
                      {check.checkType?.label || humanize(check.type)} · {humanize(check.status)}
                    </option>
                  ))}
                </select>
                {loadingChecks && <span className="mt-1 block text-[11px] text-[var(--muted)]">Loading checks…</span>}
                {selectedCaseId && !loadingChecks && availableChecks.length === 0 && (
                  <span className="mt-1 block text-[11px] text-amber-700">
                    This case has no unlocked checks available for a new request.
                  </span>
                )}
              </label>

              <label className="block text-xs font-medium">
                Information already provided
                <textarea
                  rows={3}
                  maxLength={4000}
                  required
                  value={provided}
                  onChange={(event) => setProvided(event.target.value)}
                  className="mt-1.5 block w-full resize-y rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2.5 text-sm"
                />
              </label>
              <label className="block text-xs font-medium">
                What is needed from the client?
                <textarea
                  rows={3}
                  maxLength={4000}
                  required
                  value={needed}
                  onChange={(event) => setNeeded(event.target.value)}
                  className="mt-1.5 block w-full resize-y rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2.5 text-sm"
                />
              </label>
              {createError && (
                <p role="alert" className="flex items-start gap-2 rounded-lg bg-rose-500/5 p-3 text-xs text-rose-700">
                  <AlertCircle size={15} className="mt-0.5 shrink-0" />
                  {createError}
                </p>
              )}
              <div className="flex justify-end gap-2 border-t border-[var(--border)] pt-4">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  disabled={savingRequest}
                  className="rounded-lg border border-[var(--border)] px-3.5 py-2 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingRequest || loadingChecks || !availableChecks.length}
                  className="inline-flex items-center gap-2 rounded-lg bg-[var(--primary)] px-3.5 py-2 text-xs font-semibold text-[var(--primary-foreground)] disabled:opacity-50"
                >
                  {savingRequest && <LoaderCircle size={13} className="animate-spin" />}
                  {savingRequest ? 'Sending…' : 'Send request to client'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
