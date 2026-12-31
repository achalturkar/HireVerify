'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock3,
  Eye,
  FileDown,
  FilePlus2,
  ListChecks,
  Lock,
  Mail,
  MessageSquare,
  Phone,
  Save,
  Trash2,
  Unlock,
} from 'lucide-react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useAuth } from '@/src/auth/AuthProvider';
import { formatCandidateName } from '@/src/lib/candidate-name';
import { bgvCaseStatusClass, bgvCaseStatusLabel } from '@/src/lib/bgv-case-status';
import { formatBGVTat } from '@/src/lib/bgv-tat';
import { googleMapsHref } from '@/src/lib/google-maps';
import { updateCandidate } from '@/src/lib/api/candidates';
import {
  ApiError,
  createVerificationInsufficiency,
  deleteBGVCase,
  downloadBGVReport,
  getBGVCase,
  listVerificationCheckTypes,
  listVerifications,
  lockVerification,
  listCompanyVerificationModes,
  listCompanyVerifiers,
  resolveFileUrl,
  transitionBGVCase,
  updateBGVCaseChecks,
  updateBGVCaseMeta,
  updateVerificationResult,
  reviewVerificationInsufficiencyReply,
} from '@/src/lib/api/bgv';
import type { CompanyVerificationMode, CompanyVerifier } from '@/src/lib/api/bgv';
import type {
  BGVCase,
  BGVCaseStatus,
  VerificationCheck,
  VerificationCheckType,
  VerificationStatus,
  VerificationType,
} from '@/src/types/bgv';
import FileUploadField from '@/src/components/layout/company/bgv/FileUploadField';
import CandidateConfirmDialog from '@/src/components/layout/company/candidate/CandidateConfirmDialog';
import VerificationCheckIcons from '@/src/components/bgv/VerificationCheckIcons';

type TabKey = 'overview' | 'checks' | 'insufficiencies';
const inputClass =
  'w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-[13px] disabled:opacity-60';
const statuses: VerificationStatus[] = [
  'PENDING',
  'QUEUED',
  'IN_PROGRESS',
  'COMPLETED',
  'FAILED',
  'RETRYING',
  'CANCELLED',
];
const outcomes = ['CLEAR', 'MINOR_DISCREPANCY', 'MAJOR_DISCREPANCY', 'UNABLE_TO_VERIFY', 'REQUIRES_REVIEW'];
type WorkflowAction = 'candidate' | 'consent' | 'checks' | 'review' | 'complete' | 'resume' | 'none';
const workflowStages = ['Candidate details', 'Consent', 'Verification', 'Review', 'Complete'];

function getCaseWorkflow(caseData: BGVCase, checks: VerificationCheck[]) {
  const consentGiven =
    caseData.consents?.some(
      (consent) => consent.consentType === 'BGV_CONSENT' && consent.consentGiven && !consent.revokedAt,
    ) ?? false;
  const candidateDetailsComplete = Boolean(
    caseData.candidate?.firstName &&
    caseData.candidate.lastName &&
    caseData.candidate.email &&
    caseData.candidate.phone &&
    caseData.candidate.dateOfBirth &&
    caseData.candidate.currentAddress,
  );
  const unresolvedChecks = checks.filter((check) => check.status !== 'COMPLETED' && check.status !== 'CANCELLED');
  const failedCount = checks.filter((check) => check.status === 'FAILED').length;
  const checksComplete = checks.length > 0 && unresolvedChecks.length === 0;
  let action: WorkflowAction = 'none';
  let activeStage = caseData.status === 'COMPLETED' ? 4 : caseData.status === 'CANCELLED' ? -1 : 0;
  let title = 'Case complete';
  let description = 'All case workflow stages are complete.';
  let actionLabel = '';

  if (caseData.status === 'CANCELLED') {
    title = 'Case cancelled';
    description = 'This case is closed and no further actions are available.';
  } else if (caseData.status === 'COMPLETED') {
    title = 'Case complete';
    description = 'All case workflow stages are complete.';
  } else if (caseData.status === 'ON_HOLD') {
    activeStage = consentGiven ? 2 : 1;
    title = 'Case on hold';
    description = 'Resume the case when your team is ready to continue.';
    action = 'resume';
    actionLabel = 'Resume case';
  } else if (caseData.status === 'DRAFT') {
    activeStage = 0;
    title = 'Candidate details need review';
    description = 'Review the candidate record and case setup before moving forward.';
    action = 'candidate';
    actionLabel = 'Review candidate';
  } else if (!candidateDetailsComplete) {
    activeStage = 0;
    title = 'Candidate details need attention';
    description = 'Complete the candidate profile before requesting consent or starting verification.';
    action = 'candidate';
    actionLabel = 'Complete candidate details';
  } else if (!consentGiven) {
    activeStage = 1;
    title = caseData.status === 'CONSENT_PENDING' ? 'Waiting for candidate consent' : 'Candidate consent needed';
    description =
      caseData.status === 'CONSENT_PENDING'
        ? 'The candidate has not submitted consent yet.'
        : 'Open the candidate record to activate or share their portal.';
    action = 'consent';
    actionLabel = 'Open candidate';
  } else if (!checks.length) {
    activeStage = 2;
    title = 'Verification checks needed';
    description = 'Add at least one check before verification can begin.';
    action = 'checks';
    actionLabel = 'Add checks';
  } else if (!checksComplete) {
    activeStage = 2;
    title = failedCount
      ? `${failedCount} verification check${failedCount === 1 ? '' : 's'} need attention`
      : 'Verification in progress';
    description = failedCount
      ? 'Open a failed check to review its result and decide what to do next.'
      : `${unresolvedChecks.length} check${unresolvedChecks.length === 1 ? '' : 's'} still need a result.`;
    action = 'checks';
    actionLabel = failedCount ? 'Review failed checks' : 'Open pending check';
  } else if (caseData.status === 'UNDER_REVIEW') {
    activeStage = 3;
    title = 'Ready to complete review';
    description = 'All checks have results. Complete the case when the review is finished.';
    action = 'complete';
    actionLabel = 'Complete case';
  } else {
    activeStage = 3;
    title = 'Checks ready for review';
    description = 'All checks have results and are ready for a reviewer.';
    action = 'review';
    actionLabel = 'Move to review';
  }

  const finalized = caseData.status === 'COMPLETED';
  const complete = [
    (caseData.status !== 'DRAFT' && candidateDetailsComplete) || finalized,
    consentGiven || finalized,
    checksComplete || finalized,
    finalized,
    finalized,
  ];
  if (caseData.status === 'COMPLETED') complete[3] = true;
  return {
    title,
    description,
    action,
    actionLabel,
    activeStage,
    latestEvent: caseData.events?.[0],
    stages: workflowStages.map((label, index) => ({
      label,
      complete: complete[index],
      active: index === activeStage && caseData.status !== 'COMPLETED',
    })),
  };
}

export default function BGVCaseWorkspacePage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { accessToken } = useAuth();
  const [caseData, setCaseData] = useState<BGVCase | null>(null);
  const [checks, setChecks] = useState<VerificationCheck[]>([]);
  const [checkTypes, setCheckTypes] = useState<VerificationCheckType[]>([]);
  const [verifiers, setVerifiers] = useState<CompanyVerifier[]>([]);
  const [verificationModes, setVerificationModes] = useState<CompanyVerificationMode[]>([]);
  const [tab, setTab] = useState<TabKey>('overview');
  const [activeCheckType, setActiveCheckType] = useState<VerificationType | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reporting, setReporting] = useState(false);
  const [editingChecks, setEditingChecks] = useState(false);
  const [savingChecks, setSavingChecks] = useState(false);
  const [originalChecks, setOriginalChecks] = useState<VerificationCheck[]>([]);
  const [statusDraft, setStatusDraft] = useState<BGVCaseStatus>('DRAFT');
  const [savingStatus, setSavingStatus] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const [loadedCase, loadedChecks, loadedVerifiers, loadedModes, loadedCheckTypes] = await Promise.all([
        getBGVCase(id, accessToken),
        listVerifications(id, accessToken),
        listCompanyVerifiers(accessToken),
        listCompanyVerificationModes(accessToken, true),
        listVerificationCheckTypes(accessToken),
      ]);
      setCaseData(loadedCase);
      setChecks(loadedChecks);
      setVerifiers(loadedVerifiers);
      setVerificationModes(loadedModes);
      setCheckTypes(loadedCheckTypes);
      setStatusDraft(loadedCase.status);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load case.');
    } finally {
      setLoading(false);
    }
  }, [id, accessToken]);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  if (loading)
    return <div className="mx-auto max-w-5xl py-16 text-center text-[13px] text-[var(--muted)]">Loading case...</div>;
  if (error || !caseData)
    return (
      <div className="mx-auto max-w-5xl py-16 text-center">
        <p className="mb-3 text-[13px] text-[#FF6B6B]">{error || 'Case not found.'}</p>
        <button
          onClick={() => router.push('/company/bgv-cases')}
          className="text-[13px] text-[var(--primary)] underline"
        >
          Back to cases
        </button>
      </div>
    );
  const checkTypeMap = new Map(checkTypes.map((checkType) => [checkType.type, checkType]));
  const visibleTabs: { key: TabKey; label: string }[] = [
    { key: 'overview', label: 'Candidate' },
    { key: 'checks', label: 'Checks' },
    { key: 'insufficiencies', label: 'Insufficiencies' },
  ];
  const activeTab = tab;
  const checkTypesInCase = checks.reduce<VerificationType[]>(
    (types, check) => (types.includes(check.type) ? types : [...types, check.type]),
    [],
  );
  const selectedCheck =
    checks.find((check) => check.type === activeCheckType) ?? checks[0];
  const checksWithOpenInsufficiencies = checks.filter((check) =>
    check.insufficiencies?.some((issue) => issue.status === 'OPEN'),
  );
  const pendingInsufficiencyReviews = checks.reduce(
    (count, check) =>
      count +
      (check.insufficiencies || []).reduce(
        (issueCount, issue) =>
          issueCount +
          issue.replies.filter((reply) => reply.reviewStatus === 'PENDING_REVIEW').length,
        0,
      ),
    0,
  );
  const workflow = getCaseWorkflow(caseData, checks);
  const downloadReport = async () => {
    setReporting(true);
    try {
      const blob = await downloadBGVReport(caseData.id, accessToken);
      const candidateName = caseData.candidate
        ? formatCandidateName(caseData.candidate).replace(/\s+/g, '_')
        : 'Candidate';
      const fileName = `${caseData.caseNumber}_${candidateName}_BGV_FinalReport.pdf`;
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not generate report.');
    } finally {
      setReporting(false);
    }
  };
  const viewReport = async () => {
    const reportWindow = window.open('', '_blank');
    if (!reportWindow) {
      setError('Allow pop-ups to view the report.');
      return;
    }
    setReporting(true);
    setError(null);
    try {
      const blob = await downloadBGVReport(caseData.id, accessToken);
      const url = URL.createObjectURL(blob);
      reportWindow.location.href = url;
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (err) {
      reportWindow.close();
      setError(err instanceof ApiError ? err.message : 'Could not open report.');
    } finally {
      setReporting(false);
    }
  };
  const addToReport = () => router.push(`/company/reports?case=${encodeURIComponent(caseData.caseNumber)}`);
  const deleteCase = async () => {
    setDeleting(true);
    setError(null);
    try {
      await deleteBGVCase(caseData.id, accessToken);
      router.push('/company/bgv-cases');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not delete case.');
      setConfirmDelete(false);
    } finally {
      setDeleting(false);
    }
  };
  const saveStatus = async (nextStatus = statusDraft) => {
    if (nextStatus === caseData.status) return;
    setSavingStatus(true);
    setError(null);
    try {
      const updated = await transitionBGVCase(caseData.id, nextStatus, caseData.remarks ?? undefined, accessToken);
      setCaseData(updated);
      setStatusDraft(updated.status);
    } catch (err) {
      setStatusDraft(caseData.status);
      setError(err instanceof ApiError ? err.message : 'Could not update case status.');
    } finally {
      setSavingStatus(false);
    }
  };
  const handleWorkflowAction = async () => {
    if (workflow.action === 'candidate' || workflow.action === 'consent') {
      router.push(`/company/candidate/${caseData.candidateId}`);
    } else if (workflow.action === 'checks') {
      const pending = checks.find((check) => check.status !== 'COMPLETED' && check.status !== 'CANCELLED');
      setTab('checks');
      if (pending) setActiveCheckType(pending.type);
      else openChecksEditor();
    } else if (workflow.action === 'review') {
      await saveStatus('UNDER_REVIEW');
      const firstCheck = checks[0];
      if (firstCheck) {
        setTab('checks');
        setActiveCheckType(firstCheck.type);
      }
    } else if (workflow.action === 'complete') {
      await saveStatus('COMPLETED');
    } else if (workflow.action === 'resume') {
      await saveStatus('IN_PROGRESS');
    }
  };
  const saveCheck = (updated: VerificationCheck) =>
    setChecks((current) => current.map((check) => (check.id === updated.id ? updated : check)));
  const openChecksEditor = () => {
    if (caseData.status === 'COMPLETED') return;
    setOriginalChecks(checks);
    setEditingChecks(true);
  };
  const cancelChecksEditor = () => {
    setChecks(originalChecks);
    setEditingChecks(false);
  };
  const editableCheckTypes = [
    ...checkTypes,
    ...checks
      .filter((check) => !checkTypeMap.has(check.type))
      .map((check) => ({
        type: check.type,
        label: check.checkType?.label || check.type.replaceAll('_', ' '),
        defaultProvider: check.provider,
        isActive: false,
      })),
  ];
  const toggleRequiredCheck = (type: VerificationType) =>
    setChecks((current) =>
      current.some((check) => check.type === type)
        ? current.filter((check) => check.type !== type)
        : [
            ...current,
            {
              id: `new-${type}`,
              caseId: caseData.id,
              type,
              provider: checkTypeMap.get(type)?.defaultProvider || 'MANUAL',
              status: 'PENDING',
              result: 'PENDING',
              priority: 0,
              retryCount: 0,
            },
          ],
    );
  const saveRequiredChecks = async () => {
    if (!checks.length) return setError('Select at least one verification check.');
    setSavingChecks(true);
    setError(null);
    try {
      const updated = await updateBGVCaseChecks(
        caseData.id,
        checks.map((check) => ({
          type: check.type,
          provider: check.provider,
          priority: check.priority,
        })),
        accessToken,
      );
      setCaseData(updated);
      setChecks(updated.checks || []);
      setEditingChecks(false);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not update required checks.');
    } finally {
      setSavingChecks(false);
    }
  };

  return (
    <div className="w-full max-w-none space-y-2">
      <button
        onClick={() => router.push('/company/bgv-cases')}
        className="inline-flex items-center gap-1.5 text-[13px] text-[var(--muted)]"
      >
        <ArrowLeft size={14} /> Back to cases
      </button>
      <header className="flex flex-wrap items-center justify-between gap-x-8 gap-y-4 rounded-2xl border border-[var(--primary)]/20 bg-[var(--primary)]/[0.025] p-4 sm:p-5">
        <div className="min-w-0">
          <p className="inline-flex rounded-full border border-[#3FDCC0]/30 bg-[#3FDCC0]/10 px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#147A68] dark:text-[#3FDCC0]">
            {caseData.caseNumber}
          </p>
          <h1 className="mt-1.5 text-[20px] font-semibold">
            {caseData.candidate ? (
              <Link
                href={`/company/candidate/${caseData.candidateId}`}
                target="_blank"
                rel="noopener noreferrer"
                title="Open candidate profile"
                className="inline-flex items-center gap-1 hover:text-[var(--primary)] hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]"
              >
                {formatCandidateName(caseData.candidate)}
                <ArrowUpRight size={15} aria-hidden="true" />
              </Link>
            ) : (
              'Candidate'
            )}
          </h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-[var(--muted)]">
            {caseData.candidate?.email ? (
              <a
                href={`mailto:${caseData.candidate.email}`}
                className="inline-flex min-w-0 items-center gap-1.5 hover:text-[var(--primary)]"
              >
                <Mail size={13} aria-hidden="true" />
                <span className="break-all">{caseData.candidate.email}</span>
              </a>
            ) : (
              <span className="inline-flex items-center gap-1.5">
                <Mail size={13} aria-hidden="true" />
                Email not provided
              </span>
            )}
            {caseData.candidate?.phone ? (
              <a
                href={`tel:${caseData.candidate.phone}`}
                className="inline-flex items-center gap-1.5 whitespace-nowrap hover:text-[var(--primary)]"
              >
                <Phone size={13} aria-hidden="true" />
                {caseData.candidate.phone}
              </a>
            ) : (
              <span className="inline-flex items-center gap-1.5">
                <Phone size={13} aria-hidden="true" />
                Phone not provided
              </span>
            )}
          </div>
          <p className="mt-1.5 text-[12px] text-[var(--muted)]">
            {caseData.client?.name}
            {caseData.subclient?.name ? ` · Subclient: ${caseData.subclient.name}` : ''}
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button
            onClick={() => (editingChecks ? cancelChecksEditor() : openChecksEditor())}
            disabled={caseData.status === 'COMPLETED'}
            title={caseData.status === 'COMPLETED' ? 'Change status before editing checks' : 'Edit required checks'}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] px-3 py-2 text-[12px] font-semibold disabled:cursor-not-allowed disabled:opacity-50"
          >
            <ListChecks size={14} />
            {editingChecks ? 'Close checks' : 'Edit checks'}
          </button>
          <button
            onClick={addToReport}
            disabled={caseData.status !== 'COMPLETED'}
            title={
              caseData.status === 'COMPLETED'
                ? 'Add this case to reports'
                : 'Only completed cases can be added to reports'
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#3FDCC0]/50 bg-[#3FDCC0]/10 px-3 py-2 text-[12px] font-semibold text-[#147A68] transition-colors hover:bg-[#3FDCC0]/20 disabled:cursor-not-allowed disabled:opacity-45"
          >
            <FilePlus2 size={14} />
            Add to report
          </button>
          <button
            onClick={viewReport}
            disabled={reporting}
            title="View report"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] px-3 py-2 text-[12px] font-semibold disabled:opacity-50"
          >
            <Eye size={14} />
            View report
          </button>
          <button
            onClick={downloadReport}
            disabled={reporting}
            title="Download report"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--primary)] px-3 py-2 text-[12px] font-semibold text-[var(--primary-foreground)] disabled:opacity-50"
          >
            <FileDown size={14} />
            {reporting ? 'Generating...' : 'Generate report'}
          </button>
          {caseData.status === 'CANCELLED' && (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              aria-label={`Delete case ${caseData.caseNumber}`}
              title="Delete cancelled case"
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#FF6B6B]/40 text-[#FF6B6B] transition-colors hover:bg-[#FF6B6B]/10"
            >
              <Trash2 size={16} />
            </button>
          )}
        </div>
      </header>
      <section className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3 rounded-2xl border border-[var(--primary)]/20 bg-[var(--primary)]/[0.035] px-4 py-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--primary)]/10 text-[var(--primary)]">
            <Clock3 size={16} aria-hidden="true" />
          </span>
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">Turnaround time</p>
            <p className="mt-0.5 text-sm font-semibold tabular-nums text-[var(--foreground)]">
              {formatBGVTat(
                caseData.initiatedAt ?? caseData.createdAt,
                caseData.completedAt ?? (caseData.status === 'CANCELLED' ? caseData.updatedAt : null),
              )}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <span className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--muted)]">
            Verification checks
          </span>
          <VerificationCheckIcons
            checks={checks.map((check) => ({
              type: check.type,
              label: check.checkType?.label,
              status: check.status,
            }))}
          />
        </div>
      </section>
      {editingChecks && (
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
          <div className="mb-4">
            <h2 className="text-[15px] font-semibold">Required verification checks</h2>
            <p className="mt-1 text-[12px] text-[var(--muted)]">
              Choose which checks belong to this case. You can remove checks with saved work; their verification history
              will be deleted, but uploaded documents remain on the candidate record.
            </p>
          </div>
          <div className="grid gap-2 sm:grid-cols-5">
            {editableCheckTypes.map((item) => {
              const selected = checks.some((check) => check.type === item.type);
              const hasSavedWork = checks.some(
                (check) =>
                  check.type === item.type &&
                  (check.status !== 'PENDING' || check.resultData || check.remarks || check.documents?.length),
              );
              return (
                <label
                  key={item.type}
                  className={`flex items-center gap-2 rounded-lg border px-3 py-2.5 text-[12px] ${selected ? 'border-[#3FDCC0]/60 bg-[#3FDCC0]/10 text-[#3FDCC0]' : 'border-[var(--border)] text-[var(--muted)]'} cursor-pointer`}
                  title={
                    hasSavedWork
                      ? 'Unchecking removes this check and its verification history. Uploaded documents remain on the candidate record.'
                      : undefined
                  }
                >
                  <input
                    type="checkbox"
                    checked={selected}
                    onChange={() => toggleRequiredCheck(item.type)}
                    className="accent-[#0E8C78]"
                  />
                  {item.label}
                  {hasSavedWork && <Lock size={12} aria-label="Has saved verification work" />}
                </label>
              );
            })}
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={cancelChecksEditor}
              disabled={savingChecks}
              className="rounded-lg px-3.5 py-2.5 text-[12.5px] text-[var(--muted)]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={saveRequiredChecks}
              disabled={savingChecks}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--primary)] px-4 py-2.5 text-[12.5px] font-semibold text-[var(--primary-foreground)] disabled:opacity-50"
            >
              {savingChecks ? 'Saving...' : 'Save checks'}
            </button>
          </div>
        </section>
      )}
      <section className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-2xl border border-[var(--primary)]/20 bg-[var(--primary)]/[0.025] px-4 py-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">Case status</p>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-semibold ${bgvCaseStatusClass(caseData.status)}`}
            >
              <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
              {bgvCaseStatusLabel(caseData.status)}
            </span>
          </div>
          <p className="mt-1 text-[12px] text-[var(--muted)]">
            {caseData.status === 'COMPLETED'
              ? 'Change the status to reopen this case for edits.'
              : caseData.status === 'CANCELLED'
                ? 'Cancelled cases are final.'
                : 'Update the case workflow status.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Change case status"
            value={statusDraft}
            disabled={caseData.status === 'CANCELLED'}
            onChange={(event) => setStatusDraft(event.target.value as BGVCaseStatus)}
            className={`min-w-[170px] rounded-lg border px-3 py-2 text-[12.5px] font-semibold disabled:cursor-not-allowed disabled:opacity-60 ${bgvCaseStatusClass(statusDraft)}`}
          >
            {[
              'DRAFT',
              'INITIATED',
              'CONSENT_PENDING',
              'IN_PROGRESS',
              'UNDER_REVIEW',
              'COMPLETED',
              'ON_HOLD',
              'CANCELLED',
            ].map((value) => (
              <option key={value} value={value}>
                {bgvCaseStatusLabel(value)}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => void saveStatus()}
            disabled={savingStatus || statusDraft === caseData.status || caseData.status === 'CANCELLED'}
            className="whitespace-nowrap rounded-lg bg-[var(--primary)] px-3.5 py-2 text-[12.5px] font-semibold text-[var(--primary-foreground)] disabled:opacity-50"
          >
            {savingStatus ? 'Updating...' : 'Update status'}
          </button>
        </div>
      </section>
      <CaseProgressPanel workflow={workflow} onAction={() => void handleWorkflowAction()} />
      {caseData.status === 'COMPLETED' && (
        <div className="rounded-lg border border-[#F2AE55]/40 bg-[#F2AE55]/10 px-4 py-3 text-[12.5px] text-[#8A5A12]">
          This case is currently locked. Change its status above to reopen it; the case form becomes editable once the
          status update succeeds.
        </div>
      )}
      <nav className="flex gap-1 overflow-x-auto border-b border-[var(--border)]">
        {visibleTabs.map((item) => (
          <button
            key={item.key}
            onClick={() => setTab(item.key)}
            className={`whitespace-nowrap border-b-2 px-4 py-2.5 text-[13px] font-medium ${activeTab === item.key ? 'border-[var(--primary)] text-[var(--foreground)]' : 'border-transparent text-[var(--muted)]'}`}
          >
            {item.label}
            {item.key === 'insufficiencies' && pendingInsufficiencyReviews > 0 && (
              <span className="ml-1 rounded-full bg-amber-500/10 px-1.5 py-0.5 text-[9px] font-semibold text-amber-700">
                {pendingInsufficiencyReviews} to review
              </span>
            )}
          </button>
        ))}
      </nav>
      {activeTab === 'overview' ? (
        <CaseOverview
          caseData={caseData}
          token={accessToken}
          onSaved={setCaseData}
          readOnly={caseData.status === 'COMPLETED'}
        />
      ) : activeTab === 'checks' ? (
        <section className="space-y-4">
          {checkTypesInCase.length > 0 && (
            <nav
              aria-label="Verification checks"
              className="flex flex-wrap gap-2 border-b border-[var(--border)] pb-3"
            >
              {checkTypesInCase.map((type) => {
                const check = checks.find((item) => item.type === type);
                const label =
                  checkTypeMap.get(type)?.label ||
                  check?.checkType?.label ||
                  type.replaceAll('_', ' ');
                const needsInfo = check?.insufficiencies?.some((issue) => issue.status === 'OPEN');
                return (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setActiveCheckType(type)}
                    aria-current={selectedCheck?.type === type ? 'true' : undefined}
                    className={`inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-[12px] font-medium transition ${
                      selectedCheck?.type === type
                        ? 'border-[var(--primary)] bg-[var(--primary)]/5 text-[var(--primary)]'
                        : 'border-[var(--border)] text-[var(--muted)] hover:bg-[var(--surface-muted)]'
                    }`}
                  >
                    {label}
                    {needsInfo && (
                      <span className="rounded-full bg-amber-500/10 px-1.5 py-0.5 text-[9px] font-semibold text-amber-700">
                        Needs info
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          )}
          {selectedCheck ? (
            <VerificationEditor
              key={selectedCheck.id}
              check={selectedCheck}
              label={
                checkTypeMap.get(selectedCheck.type)?.label ||
                selectedCheck.checkType?.label ||
                selectedCheck.type.replaceAll('_', ' ')
              }
              candidateId={caseData.candidateId}
              candidateName={caseData.candidate ? formatCandidateName(caseData.candidate) : ''}
              token={accessToken}
              onSaved={saveCheck}
              verifiers={verifiers}
              verificationModes={verificationModes}
              readOnly={caseData.status === 'COMPLETED'}
            />
          ) : (
            <p className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 text-center text-[13px] text-[var(--muted)]">
              No verification checks have been added to this case yet.
            </p>
          )}
        </section>
      ) : (
        <CaseInsufficiencyTab
          checks={checks}
          caseData={caseData}
          token={accessToken}
          onSaved={saveCheck}
          readOnly={caseData.status === 'COMPLETED'}
        />
      )}
      {activeTab === 'overview' && checksWithOpenInsufficiencies.length > 0 && (
        <section
          aria-label="Open insufficiencies"
          className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-4"
        >
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-500/10 text-amber-700">
              <MessageSquare size={16} />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="text-[13px] font-semibold">
                Open insufficiencies on {checksWithOpenInsufficiencies.length}{' '}
                {checksWithOpenInsufficiencies.length === 1 ? 'check' : 'checks'}
              </h2>
              <p className="mt-1 text-[11px] text-[var(--muted)]">
                These checks have information requests that are still awaiting a response.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {checksWithOpenInsufficiencies.map((check) => (
                  <button
                    key={check.id}
                    type="button"
                    onClick={() => setTab('insufficiencies')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/25 bg-[var(--surface)] px-2.5 py-1.5 text-[10px] font-semibold text-amber-800 transition hover:bg-amber-500/10"
                  >
                    {checkTypeMap.get(check.type)?.label || check.checkType?.label || check.type.replaceAll('_', ' ')}
                    <span className="rounded-full bg-amber-500/10 px-1.5 py-0.5">
                      {check.insufficiencies?.filter((issue) => issue.status === 'OPEN').length}
                    </span>
                  </button>
                ))}
              </div>
              <Link
                href={`/company/insufficiencies?caseId=${caseData.id}`}
                className="mt-3 inline-flex items-center gap-1 text-[11px] font-semibold text-amber-800 hover:underline"
              >
                Open company insufficiency inbox
              </Link>
            </div>
          </div>
        </section>
      )}
      {confirmDelete && (
        <CandidateConfirmDialog
          title="Delete this BGV case?"
          description={`This permanently removes ${caseData.caseNumber} and its checks. Only cancelled cases can be deleted.`}
          confirmLabel="Delete case"
          submitting={deleting}
          onConfirm={() => void deleteCase()}
          onCancel={() => setConfirmDelete(false)}
        />
      )}
    </div>
  );
}

function CaseProgressPanel({
  workflow,
  onAction,
}: {
  workflow: ReturnType<typeof getCaseWorkflow>;
  onAction: () => void;
}) {
  const [expanded, setExpanded] = useState(true);
  return (
    <section className="rounded-xl border border-[var(--primary)]/20 bg-[var(--primary)]/[0.025] px-4 py-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--primary)]">Next action</p>
          <h2 className="mt-1 text-[14px] font-semibold">{workflow.title}</h2>
          <p className="mt-1 text-[12px] text-[var(--muted)]">{workflow.description}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {workflow.activeStage >= 0 && workflow.action !== 'none' && (
            <span className="rounded-full bg-[var(--primary)]/10 px-2.5 py-1 text-[10px] font-semibold text-[var(--primary)]">
              Waiting on {workflow.stages[workflow.activeStage]?.label.toLowerCase()}
            </span>
          )}
          <button
            type="button"
            onClick={() => setExpanded((current) => !current)}
            aria-expanded={expanded}
            aria-controls="case-progress-details"
            aria-label={expanded ? 'Collapse case progress' : 'Expand case progress'}
            title={expanded ? 'Collapse case progress' : 'Expand case progress'}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border)] text-[var(--muted)] transition-colors hover:bg-[var(--surface-muted)] hover:text-[var(--foreground)]"
          >
            {expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>
        </div>
      </div>
      {expanded && (
        <div id="case-progress-details">
          <ol aria-label="Case progress" className="mt-3 grid grid-cols-2 gap-1.5 sm:grid-cols-5">
            {workflow.stages.map((stage, index) => (
              <li
                key={stage.label}
                aria-current={stage.active ? 'step' : undefined}
                className={`flex min-w-0 items-center gap-1.5 rounded-md px-2 py-1.5 ${stage.active ? 'bg-[var(--primary)]/[0.07]' : ''}`}
              >
                <span
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-[10px] font-semibold ${stage.complete ? 'border-emerald-600 bg-emerald-600 text-white' : stage.active ? 'border-[var(--primary)] text-[var(--primary)]' : 'border-[var(--border)] text-[var(--muted)]'}`}
                >
                  {stage.complete ? <Check size={12} /> : index + 1}
                </span>
                <span
                  className={`truncate text-[10.5px] font-medium ${stage.active ? 'text-[var(--foreground)]' : 'text-[var(--muted)]'}`}
                >
                  {stage.label}
                </span>
              </li>
            ))}
          </ol>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-x-5 gap-y-2 border-t border-[var(--border)] pt-2">
            {workflow.latestEvent ? (
              <p className="text-[10.5px] text-[var(--muted)]">
                Latest update: {workflow.latestEvent.message || workflow.latestEvent.eventType} ·{' '}
                {new Date(workflow.latestEvent.createdAt).toLocaleString()}
              </p>
            ) : (
              <span />
            )}
            {workflow.action !== 'none' && (
              <button
                type="button"
                onClick={onAction}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-[11.5px] font-semibold text-[var(--primary)] hover:bg-[var(--primary)]/10"
              >
                {workflow.actionLabel}
                <ChevronRight size={14} />
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

function Field({
  label,
  value,
  onChange,
  disabled = false,
  type = 'text',
  verifiers = [],
}: {
  label: string;
  value: string;
  onChange?: (value: string) => void;
  disabled?: boolean;
  type?: string;
  verifiers?: CompanyVerifier[];
}) {
  const [manual, setManual] = useState(Boolean(value && !verifiers.some((verifier) => verifier.name === value)));
  return (
    <label>
      <span className="mb-1.5 block text-[12.5px] font-medium">{label}</span>
      {label === 'Verified by' ? (
        <>
          <select
            value={manual ? '__manual__' : value}
            disabled={disabled}
            onChange={(event) => {
              const selected = event.target.value;
              setManual(selected === '__manual__');
              onChange?.(selected === '__manual__' ? '' : selected);
            }}
            className={inputClass}
          >
            <option value="">Select verifier</option>
            {verifiers.map((verifier) => (
              <option key={verifier.id} value={verifier.name}>
                {verifier.name}
              </option>
            ))}
            <option value="__manual__">Other / enter manually</option>
          </select>
          {manual && (
            <input
              type="text"
              value={value}
              placeholder="Enter verifier name"
              disabled={disabled}
              onChange={(event) => onChange?.(event.target.value)}
              className={`${inputClass} mt-2`}
            />
          )}
        </>
      ) : (
        <input
          type={type}
          value={value}
          disabled={disabled}
          onChange={(event) => onChange?.(event.target.value)}
          className={inputClass}
        />
      )}
    </label>
  );
}
function TextArea({
  label,
  value,
  onChange,
  disabled = false,
  rows = 3,
}: {
  label: string;
  value: string;
  onChange?: (value: string) => void;
  disabled?: boolean;
  rows?: number;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[12.5px] font-medium">{label}</span>
      <textarea
        value={value}
        disabled={disabled}
        rows={rows}
        onChange={(event) => onChange?.(event.target.value)}
        className={inputClass}
      />
    </label>
  );
}

function CaseOverview({
  caseData,
  token,
  onSaved,
  readOnly = false,
}: {
  caseData: BGVCase;
  token: string | null;
  onSaved: (value: BGVCase) => void;
  readOnly?: boolean;
}) {
  const [form, setForm] = useState({
    packageName: caseData.packageName || '',
    clientReference: caseData.clientReference || '',
    remarks: caseData.remarks || '',
    initiatedAt: caseData.initiatedAt?.slice(0, 10) || '',
    completedAt: caseData.completedAt?.slice(0, 10) || '',
    dateOfBirth: caseData.candidate?.dateOfBirth?.slice(0, 10) || '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const update = (key: keyof typeof form, value: string) => setForm((current) => ({ ...current, [key]: value }));
  const save = async () => {
    if (readOnly) return;
    setSaving(true);
    setError(null);
    try {
      const updatedCandidate = caseData.candidate
        ? await updateCandidate(caseData.candidate.id, { dateOfBirth: form.dateOfBirth || null }, token)
        : null;
      const updated = await updateBGVCaseMeta(caseData.id, form, token);
      if (updatedCandidate)
        onSaved({
          ...updated,
          candidate: { ...updated.candidate, ...updatedCandidate },
        });
      else onSaved(updated);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save case.');
    } finally {
      setSaving(false);
    }
  };
  return (
    <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
      <h2 className="mb-4 text-[15px] font-semibold">Candidate information</h2>
      {error && <p className="mb-3 text-[13px] text-[#FF6B6B]">{error}</p>}
      {readOnly && (
        <p className="mb-4 rounded-md border border-[#F2AE55]/30 bg-[#F2AE55]/10 px-3 py-2 text-[12px] text-[#8A5A12]">
          Candidate information is view-only because this case is completed and finalized.
        </p>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label="Candidate name"
          value={caseData.candidate ? formatCandidateName(caseData.candidate) : ''}
          disabled
        />
        <Field label="Gender" value={caseData.candidate?.gender || ''} disabled />
        <Field
          label="Date of birth"
          type="date"
          value={form.dateOfBirth}
          onChange={(value) => update('dateOfBirth', value)}
          disabled={readOnly}
        />
        <Field label="Email" value={caseData.candidate?.email || ''} disabled />
        <Field label="Phone" value={caseData.candidate?.phone || ''} disabled />
        <Field label="BVPL reference" value={caseData.caseNumber} disabled />
        <Field
          label="Client reference"
          value={form.clientReference}
          onChange={(value) => update('clientReference', value)}
          disabled={readOnly}
        />
        <Field
          label="Entity / package"
          value={form.packageName}
          onChange={(value) => update('packageName', value)}
          disabled={readOnly}
        />
        <Field
          label="Date initiated"
          type="date"
          value={form.initiatedAt}
          onChange={(value) => update('initiatedAt', value)}
          disabled={readOnly}
        />
        <Field
          label="Date completed"
          type="date"
          value={form.completedAt}
          onChange={(value) => update('completedAt', value)}
          disabled={readOnly}
        />
      </div>
      <button
        onClick={save}
        disabled={saving || readOnly}
        className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[var(--primary)] px-4 py-2.5 text-[13px] font-semibold text-[var(--primary-foreground)] disabled:opacity-50"
      >
        <Save size={14} />
        {saving ? 'Saving...' : 'Save case'}
      </button>
    </section>
  );
}

const defaultRemarks: Record<VerificationType, string> = {
  PAN: 'PAN verified successfully.',
  UAN: 'UAN verified successfully.',
  COURT: 'Court record verification completed successfully.',
  IDENTITY: 'Identity documents verified successfully.',
  ADDRESS: 'Address verified successfully.',
  ADDRESS_PHYSICAL: 'Physical address verification completed successfully.',
  EDUCATION: 'Education documents verified successfully.',
  EMPLOYMENT: 'Employment documents verified successfully.',
  GAP: 'Employment gap verification completed successfully.',
  REFERENCE: 'Reference verification completed successfully.',
  CV: 'CV validation completed successfully.',
  SOCIAL_MEDIA: 'Social media review completed successfully.',
  DOCUMENT: 'Document verified successfully.',
  DOCUMENT_FORGERY: 'Document authenticity verified successfully.',
  CIBIL: 'CIBIL verification completed successfully.',
  TWENTY_SIX_AS: '26AS verification completed successfully.',
  POLICE: 'Police verification completed successfully.',
  POLICE_RECORD: 'Police record verification completed successfully.',
};

const initialData = (check: VerificationCheck): Record<string, unknown> => {
  const value =
    check.resultData && typeof check.resultData === 'object' ? (check.resultData as Record<string, unknown>) : {};
  const data: Record<string, unknown> = {
    ...value,
    verifiedBy: String(
      value.verifiedBy || (check.type === 'EMPLOYMENT' ? '' : value.verifierName) || '',
    ),
    verifierName: String(value.verifierName || ''),
    remarks: String(
      value.remarks ||
        check.remarks ||
        defaultRemarks[check.type] ||
        `${check.type.replaceAll('_', ' ')} verification completed.`,
    ),
    briefDetails: String(value.briefDetails ?? 'Verified'),
    outcome: String(value.outcome || value.status || (check.result === 'VERIFIED' ? 'CLEAR' : '')),
  };
  if (check.type === 'EMPLOYMENT') {
    const rawEntries =
      Array.isArray(value.entries) && value.entries.length
        ? (value.entries as Record<string, unknown>[])
        : [value];
    data.entries = rawEntries.map((entry, index) => ({
      ...entry,
      id:
        typeof entry.id === 'string' && entry.id.trim()
          ? entry.id
          : `employment-${check.id}-${index + 1}`,
    }));
  }
  return data;
};

function CaseInsufficiencyTab({
  checks,
  caseData,
  token,
  onSaved,
  readOnly = false,
}: {
  checks: VerificationCheck[];
  caseData: BGVCase;
  token: string | null;
  onSaved: (value: VerificationCheck) => void;
  readOnly?: boolean;
}) {
  const [selectedCheckId, setSelectedCheckId] = useState(checks[0]?.id || '');
  const [provided, setProvided] = useState('');
  const [needed, setNeeded] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reviewReasons, setReviewReasons] = useState<Record<string, string>>({});
  const [reviewingReplyId, setReviewingReplyId] = useState<string | null>(null);
  const selectedCheck = checks.find((check) => check.id === selectedCheckId);
  const issues = checks.flatMap((check) =>
    (check.insufficiencies || []).map((issue) => ({ check, issue })),
  );
  const insufficiencyDocumentIds = new Set(
    issues.flatMap(({ issue }) => issue.replies.flatMap((reply) => reply.documents.map((document) => document.id))),
  );
  const otherCandidateDocuments = (caseData.candidate?.documents || []).filter(
    (document) => !insufficiencyDocumentIds.has(document.id),
  );

  const createRequest = async () => {
    if (!selectedCheck || !provided.trim() || !needed.trim()) {
      setError('Enter both the information provided and what is needed.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      onSaved(await createVerificationInsufficiency(selectedCheck.id, provided, needed, token));
      setProvided('');
      setNeeded('');
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'Could not create the insufficiency request.');
    } finally {
      setSaving(false);
    }
  };

  const reviewReply = async (
    checkId: string,
    insufficiencyId: string,
    replyId: string,
    decision: 'ACCEPT' | 'REJECT',
  ) => {
    setReviewingReplyId(replyId);
    setError(null);
    try {
      onSaved(
        await reviewVerificationInsufficiencyReply(
          checkId,
          insufficiencyId,
          replyId,
          decision,
          reviewReasons[replyId] || '',
          token,
        ),
      );
      setReviewReasons((current) => ({ ...current, [replyId]: '' }));
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'Could not review the client response.');
    } finally {
      setReviewingReplyId(null);
    }
  };

  return (
    <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <MessageSquare size={15} className="text-[var(--primary)]" />
            <h2 className="text-[14px] font-semibold">Insufficiency requests</h2>
          </div>
          <p className="mt-1 text-[11px] text-[var(--muted)]">
            Select a verification check, tell the client what is missing, then review their response here.
          </p>
        </div>
      </div>
      {!readOnly && (
        <div className="mt-4 grid gap-3 border-t border-[var(--border)] pt-4 sm:grid-cols-2">
          <label className="block sm:col-span-2">
            <span className="mb-1.5 block text-[12.5px] font-medium">Verification check</span>
            <select
              value={selectedCheckId}
              onChange={(event) => setSelectedCheckId(event.target.value)}
              disabled={saving || checks.length === 0}
              className={inputClass}
            >
              {checks.length === 0 && <option value="">No checks available</option>}
              {checks.map((check) => (
                <option key={check.id} value={check.id}>
                  {check.checkType?.label || check.type.replaceAll('_', ' ')}
                </option>
              ))}
            </select>
          </label>
          <TextArea label="Information already provided" rows={2} value={provided} onChange={setProvided} disabled={saving} />
          <TextArea label="What is needed from the client?" rows={2} value={needed} onChange={setNeeded} disabled={saving} />
          <div className="sm:col-span-2 flex justify-end">
            <button
              type="button"
              onClick={() => void createRequest()}
              disabled={saving || !selectedCheck || selectedCheck.isLocked}
              className="rounded-lg bg-[var(--primary)] px-3.5 py-2 text-[11.5px] font-semibold text-[var(--primary-foreground)] disabled:opacity-50"
            >
              {saving ? 'Sending…' : 'Send request to client'}
            </button>
          </div>
        </div>
      )}
      {otherCandidateDocuments.length > 0 && (
        <div className="mt-4 border-t border-[var(--border)] pt-4">
          <h3 className="text-[12px] font-semibold">Other candidate-submitted documents</h3>
          <div className="mt-2 space-y-2">
            {otherCandidateDocuments.map((document) => (
              <a
                key={document.id}
                href={resolveFileUrl(document.fileUrl)}
                target="_blank"
                rel="noopener noreferrer"
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-[11px] transition hover:bg-[var(--surface-muted)]"
              >
                <span className="min-w-0 truncate font-medium">{document.fileName}</span>
                <span className="shrink-0 text-[10px] text-[var(--muted)]">
                  {document.documentType.replaceAll('_', ' ')} · {document.verificationStatus.replaceAll('_', ' ')}
                </span>
              </a>
            ))}
          </div>
        </div>
      )}
      {error && <p role="alert" className="mt-3 text-[12px] text-rose-700">{error}</p>}
      <div className="mt-4 space-y-3 border-t border-[var(--border)] pt-4">
        {!issues.length ? (
          <p className="text-[11px] text-[var(--muted)]">No insufficiency requests have been recorded for this candidate.</p>
        ) : (
          [...issues].reverse().map(({ check, issue }) => (
            <article key={issue.id} className="rounded-lg border border-[var(--border)] p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-[11px] font-semibold">{check.checkType?.label || check.type.replaceAll('_', ' ')}</p>
                  <p className="mt-0.5 text-[10px] text-[var(--muted)]">
                    Requested by {issue.authorName} · {new Date(issue.createdAt).toLocaleString()}
                  </p>
                </div>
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
                      {reply.authorName} · {new Date(reply.createdAt).toLocaleString()}
                    </p>
                    <span className="rounded-full bg-[var(--surface)] px-2 py-0.5 text-[9px] font-semibold">
                      {reply.reviewStatus.replaceAll('_', ' ')}
                    </span>
                  </div>
                  {reply.message && <p className="mt-1 whitespace-pre-wrap leading-5">{reply.message}</p>}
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
                  {reply.reviewReason && (
                    <p className="mt-2 whitespace-pre-wrap text-rose-700">
                      Returned by {reply.reviewedByName || 'Verification team'}: {reply.reviewReason}
                    </p>
                  )}
                  {issue.status === 'OPEN' &&
                    reply.reviewStatus === 'PENDING_REVIEW' &&
                    !readOnly &&
                    !check.isLocked && (
                    <div className="mt-3 border-t border-[var(--border)] pt-3">
                      <TextArea
                        label="Return note (required to reject)"
                        rows={2}
                        value={reviewReasons[reply.id] || ''}
                        onChange={(value) =>
                          setReviewReasons((current) => ({ ...current, [reply.id]: value }))
                        }
                        disabled={reviewingReplyId === reply.id}
                      />
                      <div className="mt-2 flex flex-wrap justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => void reviewReply(check.id, issue.id, reply.id, 'REJECT')}
                          disabled={reviewingReplyId === reply.id || !reviewReasons[reply.id]?.trim()}
                          className="rounded-lg border border-rose-500/30 px-3 py-1.5 text-[10px] font-semibold text-rose-700 disabled:opacity-50"
                        >
                          {reviewingReplyId === reply.id ? 'Saving…' : 'Return for correction'}
                        </button>
                        <button
                          type="button"
                          onClick={() => void reviewReply(check.id, issue.id, reply.id, 'ACCEPT')}
                          disabled={reviewingReplyId === reply.id}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-[10px] font-semibold text-white disabled:opacity-50"
                        >
                          <CheckCircle2 size={12} />
                          {reviewingReplyId === reply.id ? 'Saving…' : 'Approve and attach'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </article>
          ))
        )}
      </div>
    </section>
  );
}

function VerificationEditor({
  check,
  label,
  candidateId,
  candidateName,
  token,
  onSaved,
  verifiers,
  verificationModes,
  readOnly = false,
}: {
  check: VerificationCheck;
  label: string;
  candidateId: string;
  candidateName: string;
  token: string | null;
  onSaved: (value: VerificationCheck) => void;
  verifiers: CompanyVerifier[];
  verificationModes: CompanyVerificationMode[];
  readOnly?: boolean;
}) {
  const initialFormData = initialData(check);
  const [data, setData] = useState<Record<string, unknown>>(initialFormData);
  const [employmentEntryIdsPersisted, setEmploymentEntryIdsPersisted] = useState(() => {
    if (check.type !== 'EMPLOYMENT') return true;
    const value =
      check.resultData && typeof check.resultData === 'object'
        ? (check.resultData as Record<string, unknown>)
        : {};
    const entries =
      Array.isArray(value.entries) && value.entries.length
        ? value.entries
        : [value];
    return entries.every(
      (entry) =>
        entry &&
        typeof entry === 'object' &&
        typeof (entry as Record<string, unknown>).id === 'string' &&
        Boolean(((entry as Record<string, unknown>).id as string).trim()),
    );
  });
  const [savedData, setSavedData] = useState<Record<string, unknown>>(() => {
    if (check.type !== 'EMPLOYMENT') return initialFormData;
    const value =
      check.resultData && typeof check.resultData === 'object'
        ? (check.resultData as Record<string, unknown>)
        : {};
    const saved = { ...initialFormData };
    if (Array.isArray(value.entries) && value.entries.length) saved.entries = value.entries;
    else delete saved.entries;
    return saved;
  });
  const [status, setStatus] = useState(check.status);
  const [savedStatus, setSavedStatus] = useState(check.status);
  const [saving, setSaving] = useState(false);
  const [locking, setLocking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (key: string, value: string) => setData((current) => ({ ...current, [key]: value }));
  const text = (key: string) => String(data[key] || '');
  const hasUnsavedChanges =
    status !== savedStatus ||
    !employmentEntryIdsPersisted ||
    JSON.stringify(data) !== JSON.stringify(savedData);
  const save = async () => {
    const mapUrl = text('googleMapsUrl').trim();
    if (['ADDRESS', 'ADDRESS_PHYSICAL'].includes(check.type) && mapUrl && !googleMapsHref(mapUrl)) {
      setError('Enter a valid Google Maps URL.');
      return false;
    }
    setSaving(true);
    setError(null);
    try {
      const outcome = text('outcome');
      const updated = await updateVerificationResult(
        check.id,
        {
          status,
          result:
            outcome === 'CLEAR'
              ? 'VERIFIED'
              : outcome === 'UNABLE_TO_VERIFY'
                ? 'UNABLE_TO_VERIFY'
                : outcome === 'MAJOR_DISCREPANCY'
                  ? 'REQUIRES_REVIEW'
                  : outcome === 'MINOR_DISCREPANCY'
                    ? 'REQUIRES_REVIEW'
                    : undefined,
          resultData: data,
          remarks: text('remarks'),
        },
        token,
      );
      setSavedData(data);
      setSavedStatus(status);
      setEmploymentEntryIdsPersisted(true);
      onSaved(updated);
      return true;
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save verification.');
      return false;
    } finally {
      setSaving(false);
    }
  };
  const saveBeforeUpload = async () => (hasUnsavedChanges ? save() : true);
  const toggleLock = async () => {
    if (readOnly) return;
    setLocking(true);
    try {
      onSaved(await lockVerification(check.id, !check.isLocked, token));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not update lock.');
    } finally {
      setLocking(false);
    }
  };
  const locked = readOnly || !!check.isLocked;
  const hasSingleEmploymentEntry =
    check.type === 'EMPLOYMENT' &&
    (!Array.isArray(data.entries) || data.entries.length <= 1);
  const currentMode = text('modeOfVerification');
  const modeOptions = verificationModes.filter((mode) => mode.isActive || mode.name === currentMode);
  const common = (
    <>
      <Field
        label="Verified by"
        value={text('verifiedBy')}
        onChange={(value) => set('verifiedBy', value)}
        disabled={locked}
        verifiers={verifiers}
      />
      <label>
        <span className="mb-1.5 block text-[12.5px] font-medium">Mode of verification</span>
        <select
          value={currentMode}
          disabled={locked}
          onChange={(event) => set('modeOfVerification', event.target.value)}
          className={inputClass}
        >
          <option value="">Select mode</option>
          {modeOptions.map((mode) => (
            <option key={mode.id} value={mode.name}>
              {mode.name}
              {!mode.isActive ? ' (archived)' : ''}
            </option>
          ))}
        </select>
      </label>
      <label>
        <span className="mb-1.5 block text-[12.5px] font-medium">Processing status</span>
        <select
          value={status}
          disabled={locked}
          onChange={(event) => setStatus(event.target.value as VerificationStatus)}
          className={inputClass}
        >
          {statuses.map((value) => (
            <option key={value} value={value}>
              {value.replaceAll('_', ' ')}
            </option>
          ))}
        </select>
      </label>
      <label>
        <span className="mb-1.5 block text-[12.5px] font-medium">Verification status</span>
        <select
          value={text('outcome')}
          disabled={locked}
          onChange={(event) => set('outcome', event.target.value)}
          className={inputClass}
        >
          <option value="">Select status</option>
          {outcomes.map((value) => (
            <option key={value} value={value}>
              {value.replaceAll('_', ' ')}
            </option>
          ))}
        </select>
      </label>
      {check.type === 'EMPLOYMENT' && (
        <>
          <Field
            label="Requested date"
            value={text('requestedDate')}
            onChange={(value) => set('requestedDate', value)}
            disabled={locked}
            type="date"
          />
          <Field
            label="Completed date"
            value={text('completedDate')}
            onChange={(value) => set('completedDate', value)}
            disabled={locked}
            type="date"
          />
          <div className="sm:col-span-2">
            <TextArea
              label="Comments"
              rows={2}
              value={text('comments')}
              onChange={(value) => set('comments', value)}
              disabled={locked}
            />
          </div>
        </>
      )}
      <div className="sm:col-span-2">
        <TextArea
          label="Brief details"
          rows={2}
          value={text('briefDetails')}
          onChange={(value) => set('briefDetails', value)}
          disabled={locked}
        />
      </div>
    </>
  );
  return (
    <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-[15px] font-semibold">{label} verification</h2>
        <span className="text-[12px] text-[var(--muted)]">
          {readOnly ? 'View only' : locked ? 'Locked' : 'Editable'}
        </span>
      </div>
      {hasUnsavedChanges && !readOnly && (
        <p className="mb-3 rounded-md border border-[#FF6B6B]/30 bg-[#FF6B6B]/10 px-3 py-2 text-[12.5px] font-medium text-[#FF6B6B]">
          Unsaved changes
        </p>
      )}
      {error && <p className="mb-3 text-[13px] text-[#FF6B6B]">{error}</p>}
      <div className="grid gap-4 sm:grid-cols-2">
        {common}
        {check.type === 'IDENTITY' && (
          <Field
            label="Aadhaar card number"
            value={text('aadhaarNumber')}
            onChange={(value) => set('aadhaarNumber', value)}
            disabled={locked}
          />
        )}
        {(check.type === 'ADDRESS' || check.type === 'ADDRESS_PHYSICAL') && (
          <>
            <TextArea
              label={check.type === 'ADDRESS_PHYSICAL' ? 'Physical address visited' : 'Current address'}
              value={text('currentAddress')}
              onChange={(value) => set('currentAddress', value)}
              disabled={locked}
            />
            <TextArea
              label={check.type === 'ADDRESS_PHYSICAL' ? 'Visit findings' : 'Permanent address'}
              value={text('permanentAddress')}
              onChange={(value) => set('permanentAddress', value)}
              disabled={locked}
            />
            <div className="sm:col-span-2">
              <label>
                <span className="mb-1.5 block text-[12.5px] font-medium">Google Maps link</span>
                <input
                  type="url"
                  value={text('googleMapsUrl')}
                  placeholder="https://maps.app.goo.gl/..."
                  disabled={locked}
                  onChange={(event) => set('googleMapsUrl', event.target.value)}
                  className={inputClass}
                />
              </label>
              {text('googleMapsUrl').trim() &&
                (googleMapsHref(text('googleMapsUrl')) ? (
                  <a
                    href={googleMapsHref(text('googleMapsUrl'))}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-2 inline-block text-[13px] text-[var(--primary)] underline"
                  >
                    View Location
                  </a>
                ) : (
                  <p className="mt-1 text-[12px] text-[#FF6B6B]">Enter a valid Google Maps URL.</p>
                ))}
            </div>
          </>
        )}
        {check.type === 'UAN' && (
          <Field
            label="UAN number"
            value={text('uanNumber') || text('uan')}
            onChange={(value) => set('uanNumber', value)}
            disabled={locked}
          />
        )}
        {check.type === 'COURT' && (
          <>
            <Field
              label="Civil proceedings"
              value={text('civilProceedings')}
              onChange={(value) => set('civilProceedings', value)}
              disabled={locked}
            />
            <Field
              label="Criminal proceedings"
              value={text('criminalProceedings')}
              onChange={(value) => set('criminalProceedings', value)}
              disabled={locked}
            />
          </>
        )}
        {check.type === 'REFERENCE' && (
          <>
            <Field label="Candidate Name" value={candidateName} disabled />
            <Field
              label="Company Name"
              value={text('companyName')}
              onChange={(value) => set('companyName', value)}
              disabled={locked}
            />
            <Field
              label="Reporting Manager's Designation"
              value={text('reportingManagerDesignation')}
              onChange={(value) => set('reportingManagerDesignation', value)}
              disabled={locked}
            />
          </>
        )}
        {check.type === 'EMPLOYMENT' && (
          <RepeatableEntries
            data={data}
            setData={setData}
            disabled={locked}
            kind="Employment"
            check={check}
            candidateId={candidateId}
            token={token}
            onSaved={onSaved}
            onBeforeUpload={saveBeforeUpload}
          />
        )}
        {check.type === 'EDUCATION' && (
          <RepeatableEntries
            data={data}
            setData={setData}
            disabled={locked}
            kind="Education"
            candidateName={candidateName}
          />
        )}
        {['GAP', 'REFERENCE', 'CV', 'SOCIAL_MEDIA', 'CIBIL', 'TWENTY_SIX_AS', 'POLICE', 'POLICE_RECORD'].includes(
          check.type,
        ) && <DynamicCheckFields type={check.type} data={data} set={set} disabled={locked} />}
        <div className="sm:col-span-2">
          <TextArea
            label="Remarks"
            value={text('remarks')}
            onChange={(value) => set('remarks', value)}
            disabled={locked}
          />
        </div>
      </div>
      {check.type === 'EMPLOYMENT' ? (
        !hasSingleEmploymentEntry &&
        check.documents?.some((document) => !document.employmentEntryId) && (
          <FileUploadField
            check={check}
            candidateId={candidateId}
            token={token}
            onSaved={onSaved}
            readOnly={readOnly}
            uploadDisabled
            sectionTitle="Documents"
            attachmentsCollapsedByDefault
          />
        )
      ) : (
        <FileUploadField
          check={check}
          candidateId={candidateId}
          token={token}
          onSaved={onSaved}
          readOnly={readOnly}
          attachmentsCollapsedByDefault
        />
      )}
      <div className="mt-4 flex gap-2">
        <button
          onClick={toggleLock}
          disabled={locking || readOnly}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] px-3.5 py-2.5 text-[12.5px] font-semibold disabled:opacity-50"
        >
          {locked ? <Unlock size={14} /> : <Lock size={14} />}
          {locked ? 'Unlock section' : 'Lock section'}
        </button>
        <button
          onClick={save}
          disabled={saving || locked}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--primary)] px-4 py-2.5 text-[13px] font-semibold text-[var(--primary-foreground)] disabled:opacity-50"
        >
          <Save size={14} />
          {saving ? 'Saving...' : 'Save verification'}
        </button>
      </div>
    </section>
  );
}

const dynamicFields: Partial<Record<VerificationType, { key: string; label: string }[]>> = {
  GAP: [
    { key: 'gapFrom', label: 'Gap from' },
    { key: 'gapTo', label: 'Gap to' },
    { key: 'gapReason', label: 'Gap reason' },
  ],
  REFERENCE: [
    { key: 'refereeName', label: 'Referee name' },
    { key: 'relationship', label: 'Relationship' },
    { key: 'contact', label: 'Contact' },
  ],
  CV: [
    { key: 'candidateName', label: 'Candidate name on CV' },
    { key: 'cvReference', label: 'CV reference' },
  ],
  SOCIAL_MEDIA: [
    { key: 'platform', label: 'Platform' },
    { key: 'profileUrl', label: 'Profile URL' },
  ],
  CIBIL: [{ key: 'creditScore', label: 'Credit score' }],
  TWENTY_SIX_AS: [{ key: 'assessmentYear', label: 'Assessment year' }],
  POLICE: [{ key: 'policeStation', label: 'Police station' }],
  POLICE_RECORD: [
    { key: 'policeStation', label: 'Police station' },
    { key: 'policeReportNumber', label: 'Police report number' },
  ],
};

function DynamicCheckFields({
  type,
  data,
  set,
  disabled,
}: {
  type: VerificationType;
  data: Record<string, unknown>;
  set: (key: string, value: string) => void;
  disabled: boolean;
}) {
  return (
    <>
      {(dynamicFields[type] || []).map((field) => (
        <Field
          key={field.key}
          label={field.label}
          value={String(data[field.key] || '')}
          onChange={(value) => set(field.key, value)}
          disabled={disabled}
          type={field.key.endsWith('From') || field.key.endsWith('To') ? 'date' : 'text'}
        />
      ))}
    </>
  );
}

function RepeatableEntries({
  data,
  setData,
  disabled,
  kind,
  candidateName = '',
  check,
  candidateId,
  token,
  onSaved,
  onBeforeUpload,
}: {
  data: Record<string, unknown>;
  setData: (value: Record<string, unknown>) => void;
  disabled: boolean;
  kind: 'Employment' | 'Education';
  candidateName?: string;
  check?: VerificationCheck;
  candidateId?: string;
  token?: string | null;
  onSaved?: (value: VerificationCheck) => void;
  onBeforeUpload?: () => Promise<boolean>;
}) {
  const rawEntries =
    Array.isArray(data.entries) && data.entries.length
      ? (data.entries as Record<string, string>[])
      : kind === 'Employment'
        ? [data as Record<string, string>]
        : [{}];
  const entries: Record<string, string>[] =
    kind === 'Education'
      ? rawEntries.map((entry) => ({
          ...entry,
          courseType: entry.courseType || entry.educationType || entry.qualification || '',
          finalScore: entry.finalScore || entry.percentage || '',
          candidateName: entry.candidateName || candidateName,
        }))
      : rawEntries.map((entry) => ({
          ...entry,
          dateOfJoining: entry.dateOfJoining || entry.periodFrom || '',
          lastWorkingDate: entry.lastWorkingDate || entry.periodTo || '',
          compensation: entry.compensation || entry.remuneration || '',
          rmName:
            entry.rmName || entry.reportingManagerFullName || entry.reportingManager || '',
          rmEmail: entry.rmEmail || entry.reportingManagerEmail || '',
          rmPhone: entry.rmPhone || entry.reportingManagerPhone || '',
          recommendToHire: entry.recommendToHire || entry.recommendedToHire || '',
        }));
  const fields = [
    { key: 'courseType', label: 'Course type' },
    { key: 'courseName', label: 'Course name' },
    { key: 'institute', label: 'Institute' },
    { key: 'specialization', label: 'Specialization' },
    { key: 'attendanceType', label: 'Attendance type' },
    { key: 'boardOrUniversity', label: 'University' },
    { key: 'candidateName', label: 'Full name' },
    { key: 'registrationNumber', label: 'Registration number' },
    { key: 'finalScore', label: 'Final score' },
    { key: 'courseStartDate', label: 'Course start date', type: 'month' },
    { key: 'courseEndDate', label: 'Course end date', type: 'month' },
    { key: 'yearOfPassing', label: 'Year of passing' },
  ];
  const update = (index: number, key: string, value: string) =>
    setData({
      ...data,
      entries: entries.map((entry, entryIndex) => (entryIndex === index ? { ...entry, [key]: value } : entry)),
    });
  return (
    <div className="sm:col-span-2 space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-[13px] font-semibold">{kind} records</h3>
        <button
          type="button"
          disabled={disabled}
          onClick={() =>
            setData({
              ...data,
              entries: [...entries, kind === 'Employment' ? { id: crypto.randomUUID() } : {}],
            })
          }
          className="rounded-lg bg-[var(--primary)] px-3 py-2 text-[12px] font-semibold text-[var(--primary-foreground)]"
        >
          Add {kind}
        </button>
      </div>
      {entries.map((entry, index) => (
        <div
          key={kind === 'Employment' ? entry.id || index : index}
          className="rounded-xl border border-[var(--border)] p-4"
        >
          <div className="mb-3 flex items-center justify-between">
            <h4 className="text-[13px] font-semibold">
              {kind} #{index + 1}
            </h4>
            {entries.length > 1 && (
              <button
                type="button"
                disabled={
                  disabled ||
                  (kind === 'Employment' &&
                    !!entry.id &&
                    !!check?.documents?.some(
                      (document) => document.employmentEntryId === entry.id,
                    ))
                }
                title={
                  kind === 'Employment' &&
                  !!entry.id &&
                  !!check?.documents?.some((document) => document.employmentEntryId === entry.id)
                    ? 'Delete this employment record’s documents before removing it.'
                    : undefined
                }
                onClick={() =>
                  setData({
                    ...data,
                    entries: entries.filter((_, entryIndex) => entryIndex !== index),
                  })
                }
                className="text-[12px] text-[#FF6B6B]"
              >
                Remove
              </button>
            )}
          </div>
          {kind === 'Employment' && (
            <EmploymentRecordFields
              entry={entry}
              disabled={disabled}
              onChange={(key, value) => update(index, key, value)}
            />
          )}
          {kind === 'Education' && (
            <div className="grid gap-3 sm:grid-cols-2">
              {fields.map((field) => (
                <Field
                  key={field.key}
                  label={field.label}
                  value={entry[field.key] || ''}
                  onChange={(value) => update(index, field.key, value)}
                  disabled={disabled}
                  type={field.type || 'text'}
                />
              ))}
            </div>
          )}
          {kind === 'Employment' && check && candidateId && onSaved && (
            <FileUploadField
              check={check}
              candidateId={candidateId}
              token={token || null}
              onSaved={onSaved}
              onBeforeUpload={onBeforeUpload}
              employmentEntryId={entry.id}
              includeLegacyUnassigned={entries.length === 1}
              sectionTitle={
                entries.length > 1 ? `Employment ${index + 1} documents` : 'Employment documents'
              }
              readOnly={disabled}
              attachmentsCollapsedByDefault
            />
          )}
        </div>
      ))}
    </div>
  );
}

function EmploymentHrContactFields({
  entry,
  disabled,
  onChange,
}: {
  entry: Record<string, string>;
  disabled: boolean;
  onChange: (key: string, value: string) => void;
}) {
  const fields = [
    { key: 'employerHrName', label: 'HR name' },
    { key: 'employerHrDesignation', label: 'HR designation' },
    { key: 'employerHrEmail', label: 'HR email ID', type: 'email' },
    { key: 'employerHrPhone', label: 'HR contact number', type: 'tel' },
    { key: 'additionalHrComments', label: 'Additional HR comments' },
  ];

  return (
    <section className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3">
      <h5 className="mb-3 text-[12px] font-semibold">Employer HR contact</h5>
      <div className="grid gap-3 sm:grid-cols-2">
        {fields.map((field) => (
          <Field
            key={field.key}
            label={field.label}
            value={entry[field.key] || ''}
            onChange={(value) => onChange(field.key, value)}
            disabled={disabled}
            type={field.type || 'text'}
          />
        ))}
      </div>
    </section>
  );
}

function EmploymentRecordFields({
  entry,
  disabled,
  onChange,
}: {
  entry: Record<string, string>;
  disabled: boolean;
  onChange: (key: string, value: string) => void;
}) {
  const groups = [
    {
      title: 'Employment details',
      fields: [
        { key: 'companyName', label: 'Name of company' },
        { key: 'deputedCompany', label: 'Deputed company' },
        { key: 'employeeName', label: 'Employee name' },
        { key: 'employeeId', label: 'Employee ID' },
        {
          key: 'employmentType',
          label: 'Employment type',
          options: ['Full Time', 'Contractual', 'Part Time'],
        },
        { key: 'dateOfJoining', label: 'Period of employment - start date', type: 'date' },
        { key: 'lastWorkingDate', label: 'Period of employment - end date', type: 'date' },
        { key: 'designation', label: 'Designation' },
        { key: 'department', label: 'Department' },
        { key: 'compensation', label: 'Remuneration' },
        { key: 'totalExperience', label: 'Total experience' },
        { key: 'companyAddress', label: 'Company address' },
        { key: 'companyLocation', label: 'Company location' },
        { key: 'companyCountry', label: 'Company country' },
      ],
    },
    {
      title: 'Reporting manager',
      fields: [
        { key: 'rmName', label: "Reporting manager's name" },
        { key: 'rmDesignation', label: "Reporting manager's designation" },
        { key: 'rmPhone', label: "Reporting manager's contact number", type: 'tel' },
        { key: 'rmEmail', label: "Reporting manager's email ID", type: 'email' },
        { key: 'rmEmployeeId', label: "Reporting manager's employee ID" },
      ],
    },
    {
      title: 'Exit and eligibility',
      fields: [
        { key: 'reasonForLeaving', label: 'Reason for leaving' },
        {
          key: 'exitFormalitiesCompleted',
          label: 'Exit formalities completed?',
          options: ['Yes', 'No'],
        },
        {
          key: 'exitFormalitiesPendingFrom',
          label: 'If not completed, pending from',
          options: ['Company', 'Candidate'],
        },
        { key: 'integrityIssues', label: 'Integrity or disciplinary issues' },
        { key: 'recommendToHire', label: 'Eligible for rehire?', options: ['Yes', 'No'] },
        { key: 'rehireIneligibleReason', label: 'Reason if not eligible for rehire' },
      ],
    },
    {
      title: 'Verification details',
      fields: [
        { key: 'verifierName', label: "Verifier's name" },
        { key: 'verifierDesignation', label: "Verifier's designation" },
        { key: 'verifierEmail', label: "Verifier's email ID", type: 'email' },
        { key: 'verifierPhone', label: "Verifier's contact number", type: 'tel' },
        { key: 'source', label: 'Source' },
        { key: 'documentType', label: 'Document type' },
        { key: 'currentlyWorking', label: 'Currently working' },
        { key: 'jobDescription', label: 'Job description' },
        { key: 'registeredInMCA', label: 'Registered in MCA' },
        { key: 'listedOnline', label: 'Listed online' },
        { key: 'domainName', label: 'Domain name' },
        { key: 'familyOwnedBusiness', label: 'Family-owned business' },
        { key: 'remarks', label: 'Remarks' },
      ],
    },
  ];

  return (
    <div className="space-y-3">
      {groups.map((group) => (
        <section
          key={group.title}
          className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3"
        >
          <h5 className="mb-3 text-[12px] font-semibold">{group.title}</h5>
          <div className="grid gap-3 sm:grid-cols-2">
            {group.fields.map((field) =>
              field.options ? (
                <label key={field.key}>
                  <span className="mb-1.5 block text-[12.5px] font-medium">{field.label}</span>
                  <select
                    value={entry[field.key] || ''}
                    disabled={disabled}
                    onChange={(event) => onChange(field.key, event.target.value)}
                    className={inputClass}
                  >
                    <option value="">Select {field.label.toLowerCase()}</option>
                    {field.options.map((option) => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <Field
                  key={field.key}
                  label={field.label}
                  value={entry[field.key] || ''}
                  onChange={(value) => onChange(field.key, value)}
                  disabled={disabled}
                  type={field.type || 'text'}
                />
              ),
            )}
          </div>
        </section>
      ))}
      <EmploymentHrContactFields entry={entry} disabled={disabled} onChange={onChange} />
    </div>
  );
}
