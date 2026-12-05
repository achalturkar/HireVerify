'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  ArrowLeft,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Download,
  FileText,
  MapPin,
  MessageSquare,
  Send,
  Upload,
} from 'lucide-react';
import { useAuth } from '@/src/auth/AuthProvider';
import {
  ClientPortalApiError,
  downloadPortalReport,
  getPortalCase,
  hasPortalPermission,
  replyToPortalInsufficiency,
  type PortalCaseDetail,
} from '@/src/lib/api/client-portal';
import { resolveFileUrl } from '@/src/lib/api/bgv';
import { formatCandidateName } from '@/src/lib/candidate-name';
import { bgvCaseStatusClass, bgvCaseStatusLabel } from '@/src/lib/bgv-case-status';
import { formatBGVTat, getBGVHoldDays, getBGVTatDays, getEffectiveBGVTatDays } from '@/src/lib/bgv-tat';
import { googleMapsHref } from '@/src/lib/google-maps';
import VerificationCheckIcons from '@/src/components/bgv/VerificationCheckIcons';
import type { VerificationInsufficiency } from '@/src/types/bgv';

function dateLabel(value: string | null | undefined) {
  return value ? new Date(value).toLocaleString() : '—';
}

function badgeClass(value: string) {
  if (['COMPLETED', 'CLEAR', 'VERIFIED', 'MATCH', 'NO_RECORD_FOUND'].includes(value))
    return 'bg-emerald-500/10 text-emerald-700';
  if (['FAILED', 'MAJOR_DISCREPANCY', 'NOT_VERIFIED', 'MISMATCH'].includes(value))
    return 'bg-rose-500/10 text-rose-700';
  if (value.includes('PENDING') || value.includes('PROGRESS') || value === 'QUEUED' || value === 'ON_HOLD')
    return 'bg-amber-500/10 text-amber-700';
  return 'bg-[var(--surface-muted)] text-[var(--muted)]';
}

function hasOpenInsufficiency(insufficiencies: VerificationInsufficiency[]) {
  return insufficiencies.some((issue) => issue.status === 'OPEN');
}

export default function ClientPortalCasePage() {
  const { id } = useParams<{ id: string }>();
  const { accessToken, permissions, user } = useAuth();
  const [caseData, setCaseData] = useState<PortalCaseDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [viewingReport, setViewingReport] = useState(false);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [replyFiles, setReplyFiles] = useState<Record<string, File[]>>({});
  const [replyErrors, setReplyErrors] = useState<Record<string, string>>({});
  const [replyingTo, setReplyingTo] = useState<string | null>(null);
  const [activeCheckId, setActiveCheckId] = useState<string | null>(null);
  const [activeSection, setActiveSection] = useState<'checks' | 'insufficiencies'>('checks');
  const [insufficiencyCheckFilter, setInsufficiencyCheckFilter] = useState('all');
  const [showAllCandidateDetails, setShowAllCandidateDetails] = useState(false);
  const canDownload = hasPortalPermission(
    permissions,
    'clientportal.reports.download',
    user?.role.isCompanyAdmin ?? false,
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setCaseData(await getPortalCase(id, accessToken));
    } catch (loadError) {
      setError(loadError instanceof ClientPortalApiError ? loadError.message : 'Could not load BGV case.');
    } finally {
      setLoading(false);
    }
  }, [accessToken, id]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const downloadReport = async () => {
    if (!caseData) return;
    setDownloading(true);
    setError(null);
    try {
      const blob = await downloadPortalReport(caseData.id, accessToken);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `${caseData.caseNumber}_BGV_Report.pdf`;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (downloadError) {
      setError(downloadError instanceof ClientPortalApiError ? downloadError.message : 'Could not download report.');
    } finally {
      setDownloading(false);
    }
  };

  const viewReport = async () => {
    if (!caseData) return;
    const reportWindow = window.open('about:blank', '_blank');
    if (!reportWindow) {
      setError('Allow pop-ups to view the report.');
      return;
    }
    reportWindow.opener = null;
    setViewingReport(true);
    setError(null);
    try {
      const blob = await downloadPortalReport(caseData.id, accessToken);
      const url = URL.createObjectURL(blob);
      reportWindow.location.href = url;
      window.setTimeout(() => URL.revokeObjectURL(url), 10 * 60 * 1000);
    } catch (viewError) {
      reportWindow.close();
      setError(viewError instanceof ClientPortalApiError ? viewError.message : 'Could not open report.');
    } finally {
      setViewingReport(false);
    }
  };

  const sendInsufficiencyReply = async (verificationId: string, insufficiencyId: string) => {
    if (!caseData) return;
    setReplyingTo(insufficiencyId);
    setReplyErrors((current) => ({ ...current, [insufficiencyId]: '' }));
    try {
      await replyToPortalInsufficiency(
        caseData.id,
        verificationId,
        insufficiencyId,
        replyDrafts[insufficiencyId] || '',
        replyFiles[insufficiencyId] || [],
        accessToken,
      );
      setCaseData(await getPortalCase(caseData.id, accessToken));
      setReplyDrafts((current) => ({ ...current, [insufficiencyId]: '' }));
      setReplyFiles((current) => ({ ...current, [insufficiencyId]: [] }));
    } catch (replyError) {
      setReplyErrors((current) => ({
        ...current,
        [insufficiencyId]:
          replyError instanceof ClientPortalApiError ? replyError.message : 'Could not send your response.',
      }));
    } finally {
      setReplyingTo(null);
    }
  };

  if (loading) return <p className="py-12 text-center text-sm text-[var(--muted)]">Loading case…</p>;
  if (error && !caseData)
    return (
      <section className="rounded-xl border border-rose-500/20 bg-[var(--surface)] p-5">
        <p role="alert" className="text-sm text-rose-700">
          {error}
        </p>
        <Link href="/client-portal/cases" className="mt-4 inline-flex items-center gap-2 text-sm text-[var(--primary)]">
          <ArrowLeft size={15} />
          BGV cases
        </Link>
      </section>
    );
  if (!caseData) return null;
  const activeCheck = caseData.checks.find((check) => check.id === activeCheckId) ?? caseData.checks[0] ?? null;
  const candidateDetails: [string, string | number | null | undefined][] = [
    ['Candidate ID', caseData.candidate.candidateCode],
    ['Email', caseData.candidate.email],
    ['Phone', caseData.candidate.phone],
    ['Gender', caseData.candidate.gender],
    ['Date of birth', caseData.candidate.dateOfBirth?.slice(0, 10)],
    ["Father's name", caseData.candidate.fatherName],
    ["Mother's name", caseData.candidate.motherName],
    ['Marital status', caseData.candidate.maritalStatus],
    ['Spouse name', caseData.candidate.spouseName],
    ['Number of children', caseData.candidate.childrenCount],
    ['Employee ID', caseData.candidate.employeeId],
    ['Current employer', caseData.candidate.currentEmployer],
    ['Designation', caseData.candidate.employeeDesignation],
    ['Joining date', caseData.candidate.joiningDate?.slice(0, 10)],
    ['Highest qualification', caseData.candidate.highestQualification],
    ['Course', caseData.candidate.courseName],
    ['Institution', caseData.candidate.institutionName],
    ['University', caseData.candidate.universityName],
    ['Year of passing', caseData.candidate.yearOfPassing],
    ['Aadhaar number', caseData.candidate.aadhaarNumber],
    ['PAN number', caseData.candidate.panNumber],
    ['UAN number', caseData.candidate.uanNumber],
    ['Current address', caseData.candidate.currentAddress],
    ['Permanent address', caseData.candidate.permanentAddress],
  ];
  const visibleCandidateDetails = showAllCandidateDetails
    ? candidateDetails
    : candidateDetails.slice(0, 4);
  const checksWithInsufficiencies = caseData.checks.filter((check) => check.insufficiencies.length > 0);
  const openInsufficiencyCount = caseData.checks.reduce(
    (count, check) => count + check.insufficiencies.filter((issue) => issue.status === 'OPEN').length,
    0,
  );
  const visibleInsufficiencyChecks =
    insufficiencyCheckFilter === 'all'
      ? checksWithInsufficiencies
      : checksWithInsufficiencies.filter((check) => check.id === insufficiencyCheckFilter);

  return (
    <div className="space-y-5">
      <Link
        href="/client-portal/cases"
        className="inline-flex items-center gap-2 text-[12px] text-[var(--muted)] hover:text-[var(--foreground)]"
      >
        <ArrowLeft size={15} />
        Back to BGV cases
      </Link>
      {error && (
        <p
          role="alert"
          className="rounded-lg border border-rose-500/20 bg-rose-500/5 px-4 py-3 text-[12px] text-rose-700"
        >
          {error}
        </p>
      )}
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
        <div>
          <div className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-blue-600 to-indigo-600 px-3 py-1.5 text-white shadow-sm">
            <span className="rounded bg-white/15 px-1.5 py-0.5 text-[9px] font-bold tracking-[0.12em]">
              BGV CASE
            </span>
            <span className="font-mono text-[12px] font-bold tracking-wide">{caseData.caseNumber}</span>
          </div>
          <h2 className="mt-1 text-2xl font-bold tracking-tight text-[var(--foreground)]">
            {formatCandidateName(caseData.candidate)}
          </h2>
          <p className="mt-1 text-[12px] text-[var(--muted)]">
            BGV case · Candidate ID {caseData.candidate.candidateCode}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href={`/client-portal/candidates/${caseData.candidate.id}`}
            className="inline-flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-[11px] font-semibold text-blue-700 transition-colors hover:bg-blue-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
          >
            View candidate profile
            <ArrowUpRight size={14} />
          </Link>
          {caseData.status === 'COMPLETED' && canDownload && (
            <>
              <button
                type="button"
                disabled={downloading || viewingReport}
                onClick={() => void viewReport()}
                className="inline-flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-[11px] font-semibold text-blue-700 transition-colors hover:bg-blue-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <FileText size={14} />
                {viewingReport ? 'Opening…' : 'View report'}
              </button>
              <button
                type="button"
                disabled={downloading || viewingReport}
                onClick={() => void downloadReport()}
                className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-blue-600 to-indigo-600 px-3 py-2 text-[11px] font-semibold text-white shadow-sm transition-colors hover:from-blue-700 hover:to-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Download size={14} />
                {downloading ? 'Preparing…' : 'Download report'}
              </button>
            </>
          )}
        </div>
      </section>
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {[
          ['Status', caseData.status],
          ['Overall result', caseData.overallResult || 'PENDING'],
          ['Initiated', dateLabel(caseData.initiatedAt)],
          ['Completed', dateLabel(caseData.completedAt)],
          [
            'TAT (business days)',
            formatBGVTat(
              caseData.initiatedAt ?? caseData.createdAt,
              caseData.completedAt ?? (caseData.status === 'CANCELLED' ? caseData.updatedAt : null),
            ),
          ],
        ].map(([label, value]) => (
          <div key={label} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
            <p className="text-[10px] uppercase tracking-wide text-[var(--muted)]">{label}</p>
            <span
              className={`mt-2 inline-flex rounded-full px-2 py-1 text-[10px] font-semibold ${label === 'Status' ? bgvCaseStatusClass(value) : label === 'Overall result' ? badgeClass(value) : ''}`}
            >
              {label === 'Status' ? bgvCaseStatusLabel(value) : value.replaceAll('_', ' ')}
            </span>
          </div>
        ))}
      </section>
      <nav className="flex gap-1 border-b border-[var(--border)]" aria-label="Case sections">
        <button
          type="button"
          onClick={() => setActiveSection('checks')}
          aria-pressed={activeSection === 'checks'}
          className={`border-b-2 px-4 py-2.5 text-[12px] font-medium ${
            activeSection === 'checks'
              ? 'border-[var(--primary)] text-[var(--foreground)]'
              : 'border-transparent text-[var(--muted)]'
          }`}
        >
          Verification checks
        </button>
        <button
          type="button"
          onClick={() => setActiveSection('insufficiencies')}
          aria-pressed={activeSection === 'insufficiencies'}
          className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-[12px] font-medium ${
            activeSection === 'insufficiencies'
              ? 'border-[var(--primary)] text-[var(--foreground)]'
              : 'border-transparent text-[var(--muted)]'
          }`}
        >
          Insufficiencies
          {openInsufficiencyCount > 0 && (
            <span className="rounded-full bg-amber-500/10 px-2 py-0.5 text-[9px] font-semibold text-amber-700">
              {openInsufficiencyCount}
            </span>
          )}
        </button>
      </nav>
      {activeSection === 'checks' && (
        <>
      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-[14px] font-semibold">Candidate details</h3>
            <p className="mt-1 text-[11px] text-[var(--muted)]">
              Showing {visibleCandidateDetails.length} of {candidateDetails.length} details.
            </p>
          </div>
          <Link
            href={`/client-portal/candidates/${caseData.candidate.id}`}
            className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--primary)] hover:underline"
          >
            Full candidate profile
            <ArrowUpRight size={13} />
          </Link>
        </div>
        <dl className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {visibleCandidateDetails.map(([label, value]) => (
            <div
              key={label}
              className={String(label).toLowerCase().includes('address') ? 'sm:col-span-2 lg:col-span-3' : ''}
            >
              <dt className="text-[10px] uppercase tracking-wide text-[var(--muted)]">{label}</dt>
              <dd className="mt-1 whitespace-pre-wrap break-words text-[12px]">{value || '—'}</dd>
            </div>
          ))}
        </dl>
        {candidateDetails.length > 4 && (
          <button
            type="button"
            onClick={() => setShowAllCandidateDetails((current) => !current)}
            aria-expanded={showAllCandidateDetails}
            className="mt-4 inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--primary)] hover:underline"
          >
            {showAllCandidateDetails ? (
              <>
                Show less <ChevronUp size={14} />
              </>
            ) : (
              <>
                Show more <ChevronDown size={14} />
              </>
            )}
          </button>
        )}
      </section>
      {caseData.remarks?.trim() && (
        <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5">
          <h3 className="text-[13px] font-semibold">Case remarks</h3>
          <p className="mt-2 whitespace-pre-wrap break-words text-[12px] leading-6 text-[var(--muted)]">
            {caseData.remarks}
          </p>
        </section>
      )}
      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h3 className="text-[14px] font-semibold">Check overview</h3>
            <p className="mt-1 text-[11px] text-[var(--muted)]">
              Select a check to open its details and remarks.
            </p>
          </div>
          <span className="text-[11px] text-[var(--muted)]">{caseData.checks.length} total</span>
        </div>
        {caseData.checks.length ? (
          <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {caseData.checks.map((check) => (
              <a
                key={check.id}
                href="#verification-details"
                onClick={() => setActiveCheckId(check.id)}
                className={`group rounded-xl border p-4 transition-colors hover:border-[var(--primary)] hover:bg-[var(--surface-muted)] ${
                  activeCheck?.id === check.id
                    ? 'border-[var(--primary)] bg-[var(--primary)]/5'
                    : 'border-[var(--border)]'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <span className="inline-flex items-center gap-2 text-[12px] font-semibold">
                    <VerificationCheckIcons checks={[check]} />
                    {check.label}
                  </span>
                  <ArrowUpRight
                    size={14}
                    className="shrink-0 text-[var(--muted)] group-hover:text-[var(--primary)]"
                  />
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <span className={`rounded-full px-2 py-1 text-[10px] font-semibold ${badgeClass(check.status)}`}>
                    {check.status.replaceAll('_', ' ')}
                  </span>
                  {check.result && (
                    <span className={`rounded-full px-2 py-1 text-[10px] font-semibold ${badgeClass(check.result)}`}>
                      {check.result.replaceAll('_', ' ')}
                    </span>
                  )}
                  {hasOpenInsufficiency(check.insufficiencies) && (
                    <span className="rounded-full bg-amber-500/10 px-2 py-1 text-[10px] font-semibold text-amber-700">
                      Needs information
                    </span>
                  )}
                </div>
                <p className="mt-3 text-[10px] text-[var(--muted)]">
                  {check.completedAt ? `Updated ${dateLabel(check.completedAt)}` : `Started ${dateLabel(check.startedAt)}`}
                </p>
                <span className="mt-3 inline-block text-[10px] font-semibold text-[var(--primary)]">
                  View check details
                </span>
              </a>
            ))}
          </div>
        ) : (
          <p className="mt-4 rounded-lg bg-[var(--surface-muted)] p-4 text-[12px] text-[var(--muted)]">
            No checks have been added to this case yet.
          </p>
        )}
      </section>
      <section id="verification-details" className="scroll-mt-6 overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
        <div className="border-b border-[var(--border)] px-5 py-4">
          <h3 className="text-[14px] font-semibold">Verification checks</h3>
          <p className="mt-1 text-[11px] text-[var(--muted)]">
            {caseData.checks.length} check{caseData.checks.length === 1 ? '' : 's'}
          </p>
        </div>
        {!caseData.checks.length ? (
          <p className="px-5 py-10 text-center text-[12px] text-[var(--muted)]">
            No checks have been added to this case.
          </p>
        ) : (
          <>
            <nav className="flex gap-1 overflow-x-auto border-b border-[var(--border)] px-3" aria-label="Verification checks">
              {caseData.checks.map((check) => (
                <button
                  key={check.id}
                  type="button"
                  aria-pressed={activeCheck?.id === check.id}
                  onClick={() => setActiveCheckId(check.id)}
                  className={`inline-flex shrink-0 items-center gap-2 border-b-2 px-3 py-3 text-[11px] font-medium ${
                    activeCheck?.id === check.id
                      ? 'border-[var(--primary)] text-[var(--foreground)]'
                      : 'border-transparent text-[var(--muted)] hover:text-[var(--foreground)]'
                  }`}
                >
                  <VerificationCheckIcons checks={[check]} />
                  {check.label}
                  {hasOpenInsufficiency(check.insufficiencies) && (
                    <span className="rounded-full bg-amber-500/10 px-2 py-0.5 text-[9px] font-semibold text-amber-700">
                      Needs info
                    </span>
                  )}
                </button>
              ))}
            </nav>
            {activeCheck && (
              <div className="space-y-5 p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h4 className="text-[15px] font-semibold">{activeCheck.label}</h4>
                    <p className="mt-1 text-[11px] text-[var(--muted)]">
                      Started {dateLabel(activeCheck.startedAt)} · Completed {dateLabel(activeCheck.completedAt)}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${badgeClass(activeCheck.status)}`}>
                      {activeCheck.status.replaceAll('_', ' ')}
                    </span>
                    {activeCheck.result && (
                      <span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${badgeClass(activeCheck.result)}`}>
                        {activeCheck.result.replaceAll('_', ' ')}
                      </span>
                    )}
                  </div>
                </div>
                {activeCheck.details.fields.length > 0 && (
                  <dl className="grid gap-4 rounded-xl bg-[var(--surface-muted)]/50 p-4 sm:grid-cols-2 lg:grid-cols-3">
                    {activeCheck.details.fields.map((field) => (
                      <div key={field.label}>
                        <dt className="text-[10px] uppercase tracking-wide text-[var(--muted)]">{field.label}</dt>
                        <dd className="mt-1 whitespace-pre-wrap break-words text-[12px]">
                          {field.label === 'Location map' && googleMapsHref(field.value) ? (
                            <a
                              href={googleMapsHref(field.value)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 font-semibold text-[var(--primary)] hover:underline"
                            >
                              <MapPin size={13} />
                              View on map
                            </a>
                          ) : (
                            field.value
                          )}
                        </dd>
                      </div>
                    ))}
                  </dl>
                )}
                {activeCheck.details.records.map((record, index) => (
                  <section key={`${activeCheck.id}-record-${index}`} className="rounded-xl border border-[var(--border)] p-4">
                    <h5 className="text-[12px] font-semibold">
                      {activeCheck.type === 'EMPLOYMENT' ? 'Employment' : 'Education'} record {index + 1}
                    </h5>
                    <dl className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                      {record.fields.map((field) => (
                        <div key={field.label}>
                          <dt className="text-[10px] uppercase tracking-wide text-[var(--muted)]">{field.label}</dt>
                          <dd className="mt-1 whitespace-pre-wrap break-words text-[12px]">{field.value}</dd>
                        </div>
                      ))}
                    </dl>
                  </section>
                ))}
                {activeCheck.remarks?.trim() && (
                  <section className="rounded-xl border border-[var(--border)] p-4">
                    <h5 className="text-[12px] font-semibold">Remarks</h5>
                    <p className="mt-2 whitespace-pre-wrap break-words text-[12px] leading-6 text-[var(--muted)]">
                      {activeCheck.remarks}
                    </p>
                  </section>
                )}
                {activeCheck.documents.length > 0 && (
                  <section>
                    <h5 className="text-[12px] font-semibold">Documents</h5>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {activeCheck.documents.map((document) => (
                        <a
                          key={document.id}
                          href={resolveFileUrl(document.fileUrl)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] px-2.5 py-1.5 text-[11px] text-[var(--primary)] hover:bg-[var(--surface-muted)]"
                        >
                          <FileText size={13} />
                          {document.fileName}
                        </a>
                      ))}
                    </div>
                  </section>
                )}
              </div>
            )}
          </>
        )}
      </section>
        </>
      )}
      {activeSection === 'insufficiencies' && (
        <section className="space-y-4">
          <div>
            <h3 className="text-[14px] font-semibold">Insufficiency updates</h3>
            <p className="mt-1 text-[11px] text-[var(--muted)]">
              Review requests by check, upload the requested evidence, and track the company review decision.
            </p>
          </div>
          <label className="block max-w-sm text-[11px] font-medium">
            Verification check
            <select
              value={insufficiencyCheckFilter}
              onChange={(event) => setInsufficiencyCheckFilter(event.target.value)}
              className="mt-1.5 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-[12px]"
            >
              <option value="all">All checks</option>
              {caseData.checks.map((check) => (
                <option key={check.id} value={check.id}>{check.label}</option>
              ))}
            </select>
          </label>
          {visibleInsufficiencyChecks.length === 0 ? (
            <p className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 text-[12px] text-[var(--muted)]">
              {caseData.checks.length ? 'No insufficiency requests for this check.' : 'No verification checks are available yet.'}
            </p>
          ) : (
          visibleInsufficiencyChecks.map((check) => {
              const insufficiencies = check.insufficiencies || [];
              const documents = check.documents || [];
              const openIssues = insufficiencies.filter((issue) => issue.status === 'OPEN');
              const oldestOpen = openIssues[0];
              const startedAt = caseData.initiatedAt ?? caseData.createdAt;
              const completedAt = caseData.completedAt ?? (caseData.status === 'CANCELLED' ? caseData.updatedAt : null);
              const delayDays = oldestOpen ? getBGVTatDays(oldestOpen.createdAt, null) : null;
              const holdDays = getBGVHoldDays(caseData.statusEvents || [], startedAt, completedAt);
              const effectiveTatDays = getEffectiveBGVTatDays(startedAt, completedAt, caseData.statusEvents || []);
              return (
                <article key={check.id} className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="flex items-center gap-2 text-[13px] font-semibold">
                      <MessageSquare size={15} className="text-[var(--primary)]" />
                      {check.label}
                    </h4>
                    {openIssues.length > 0 && (
                      <span className="rounded-full bg-amber-500/10 px-2.5 py-1 text-[10px] font-semibold text-amber-700">
                        Insufficiency
                      </span>
                    )}
                  </div>
                  <div className="mt-3 grid grid-cols-3 gap-3 rounded-lg bg-[var(--surface-muted)]/60 p-3 text-[10px]">
                    <div>
                      <p className="text-[var(--muted)]">Insufficiency delay</p>
                      <p className="mt-1 font-semibold">{delayDays === null ? '—' : `${delayDays.toFixed(1)} days`}</p>
                    </div>
                    <div>
                      <p className="text-[var(--muted)]">On hold</p>
                      <p className="mt-1 font-semibold">
                        {holdDays > 0
                          ? `${holdDays.toFixed(1)} business days`
                          : caseData.status === 'ON_HOLD'
                            ? 'Yes'
                            : '—'}
                      </p>
                    </div>
                    <div>
                      <p className="text-[var(--muted)]">Effective TAT</p>
                      <p className="mt-1 font-semibold">
                        {effectiveTatDays === null ? '—' : `${effectiveTatDays.toFixed(1)} business days`}
                      </p>
                    </div>
                  </div>
                  {documents.length > 0 && (
                    <div className="mt-4">
                      <h5 className="text-[11px] font-semibold">Documents</h5>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {documents.map((document) => (
                          <a
                            key={document.id}
                            href={resolveFileUrl(document.fileUrl)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] px-2.5 py-1.5 text-[10px] text-[var(--primary)] hover:bg-[var(--surface-muted)]"
                          >
                            <FileText size={12} />
                            {document.fileName}
                          </a>
                        ))}
                      </div>
                    </div>
                  )}
                  <div className="mt-4 space-y-3">
                    {[...insufficiencies].reverse().map((issue) => (
                      <div key={issue.id} className="rounded-lg border border-[var(--border)] p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-[11px] font-semibold">
                            {issue.authorName}{' '}
                            <span className="font-normal text-[var(--muted)]">
                              · {new Date(issue.createdAt).toLocaleString()}
                            </span>
                          </p>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${issue.status === 'OPEN' ? 'bg-amber-500/10 text-amber-700' : 'bg-emerald-500/10 text-emerald-700'}`}
                          >
                            {issue.status === 'OPEN' ? 'Open' : 'Resolved'}
                          </span>
                        </div>
                        <p className="mt-3 whitespace-pre-wrap text-[11.5px] leading-5">
                          <strong>Provided:</strong> {issue.provided}
                        </p>
                        <p className="mt-2 whitespace-pre-wrap text-[11.5px] leading-5">
                          <strong>What is needed?</strong> {issue.needed}
                        </p>
                        {issue.status === 'RESOLVED' && issue.resolvedAt && (
                          <p className="mt-2 text-[10.5px] text-emerald-700">
                            Resolved by {issue.resolvedByName || 'Verification team'} ·{' '}
                            {new Date(issue.resolvedAt).toLocaleString()}
                          </p>
                        )}
                        {issue.replies.map((reply) => (
                          <div key={reply.id} className="mt-3 rounded-md bg-[var(--surface-muted)] p-3 text-[11px]">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="font-semibold">
                                {reply.authorName}{' '}
                                <span className="font-normal text-[var(--muted)]">
                                  · {new Date(reply.createdAt).toLocaleString()}
                                </span>
                              </p>
                              <span
                                className={`rounded-full px-2 py-0.5 text-[9px] font-semibold ${
                                  reply.reviewStatus === 'ACCEPTED'
                                    ? 'bg-emerald-500/10 text-emerald-700'
                                    : reply.reviewStatus === 'REJECTED'
                                      ? 'bg-rose-500/10 text-rose-700'
                                      : 'bg-amber-500/10 text-amber-700'
                                }`}
                              >
                                {reply.reviewStatus.replaceAll('_', ' ')}
                              </span>
                            </div>
                            {reply.message && <p className="mt-1 whitespace-pre-wrap leading-5">{reply.message}</p>}
                            {reply.reviewReason && (
                              <p className="mt-2 whitespace-pre-wrap text-rose-700">
                                Correction requested: {reply.reviewReason}
                              </p>
                            )}
                            {reply.documents.map((document) => (
                              <a
                                key={document.id}
                                href={resolveFileUrl(document.fileUrl)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="mt-2 block text-[var(--primary)] underline"
                              >
                                {document.fileName}
                              </a>
                            ))}
                            {reply.reviewStatus === 'ACCEPTED' && (
                              <p className="mt-2 text-emerald-700">Approved and added to verification.</p>
                            )}
                          </div>
                        ))}
                        {issue.status === 'OPEN' &&
                          !issue.replies.some((reply) => reply.reviewStatus === 'PENDING_REVIEW') && (
                          <div className="mt-4 border-t border-[var(--border)] pt-3">
                            <label className="block text-[11px] font-medium">
                              Your response
                              <textarea
                                rows={3}
                                value={replyDrafts[issue.id] || ''}
                                onChange={(event) =>
                                  setReplyDrafts((current) => ({
                                    ...current,
                                    [issue.id]: event.target.value,
                                  }))
                                }
                                className="mt-1.5 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-[12px]"
                                placeholder="Add a comment or explanation"
                              />
                            </label>
                            <label className="mt-3 flex cursor-pointer items-center gap-2 text-[11px] text-[var(--muted)]">
                              <Upload size={14} />
                              Attach documents
                              <input
                                type="file"
                                multiple
                                accept=".pdf,.png,.jpg,.jpeg,.webp"
                                className="sr-only"
                                onChange={(event) =>
                                  {
                                    const files = Array.from(event.target.files || []);
                                    setReplyFiles((current) => ({ ...current, [issue.id]: files }));
                                    event.target.value = '';
                                  }
                                }
                              />
                              {(replyFiles[issue.id] || []).length > 0 && (
                                <span className="text-[var(--foreground)]">
                                  {(replyFiles[issue.id] || []).length} file(s) selected
                                </span>
                              )}
                            </label>
                            {replyErrors[issue.id] && (
                              <p role="alert" className="mt-2 text-[11px] text-rose-700">
                                {replyErrors[issue.id]}
                              </p>
                            )}
                            <div className="mt-3 flex justify-end">
                              <button
                                type="button"
                                disabled={
                                  replyingTo === issue.id ||
                                  (!replyDrafts[issue.id]?.trim() && !(replyFiles[issue.id] || []).length)
                                }
                                onClick={() => void sendInsufficiencyReply(check.id, issue.id)}
                                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--primary)] px-3 py-2 text-[11px] font-semibold text-[var(--primary-foreground)] disabled:opacity-50"
                              >
                                <Send size={12} />
                                {replyingTo === issue.id ? 'Sending…' : 'Send response'}
                              </button>
                            </div>
                          </div>
                        )}
                        {issue.status === 'OPEN' &&
                          issue.replies.some((reply) => reply.reviewStatus === 'PENDING_REVIEW') && (
                            <p className="mt-3 rounded-md bg-amber-500/10 p-3 text-[10px] text-amber-800">
                              Your response is waiting for the company to review it.
                            </p>
                          )}
                      </div>
                    ))}
                  </div>
                </article>
              );
            })
          )}
        </section>
      )}
    </div>
  );
}
