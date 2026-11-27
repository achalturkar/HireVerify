'use client';

import { useEffect, useState } from 'react';
import { X, Loader2, UserPlus, User, Mail, Phone, Users, VenusAndMars, Copy } from 'lucide-react';
import { useAuth } from '@/src/auth/AuthProvider';
import { listClients, listSubclients } from '@/src/lib/api/clients';
import { sendCandidatePortalLink } from '@/src/lib/api/candidates';
import DateInput from '@/src/components/DateInput';
import { formatCandidateName, splitCandidateName } from '@/src/lib/candidate-name';
import type { Client } from '@/src/types/client';
import type { Candidate, CandidateFormValues } from '@/src/types/candidate';

interface Props {
  mode: 'create' | 'edit';
  candidate: Candidate | null;
  defaultClientId?: string;
  canInvite?: boolean;
  submitting: boolean;
  error: string | null;
  onClose: () => void;
  onSubmit: (values: CandidateFormValues, inviteByEmail: boolean) => void;
}

const inputClass =
  'w-full rounded-lg bg-[var(--surface-muted)] border border-[var(--border)] px-3 py-2.5 text-[13.5px] text-[var(--foreground)] placeholder:text-[var(--muted)] outline-none focus:border-[#3FDCC0]/50 focus:ring-1 focus:ring-[#3FDCC0]/30 transition-colors';

function Field({
  label,
  icon: Icon,
  children,
}: {
  label: string;
  icon?: React.ComponentType<{ size?: number }>;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <label className="text-[12px] text-[var(--muted)] flex items-center gap-1.5">
        {Icon && <Icon size={12} />}
        {label}
      </label>
      {children}
    </div>
  );
}

export default function CandidateFormModal({
  mode,
  candidate,
  defaultClientId,
  canInvite = false,
  submitting,
  error,
  onClose,
  onSubmit,
}: Props) {
  const { accessToken } = useAuth();
  const [values, setValues] = useState<CandidateFormValues>({
    clientId: candidate?.clientId ?? defaultClientId ?? '',
    subclientId: candidate?.subclientId ?? '',
    fullName: candidate ? formatCandidateName(candidate) : '',
    firstName: candidate?.firstName ?? '',
    middleName: candidate?.middleName ?? '',
    lastName: candidate?.lastName ?? '',
    email: candidate?.email ?? '',
    phone: candidate?.phone ?? '',
    dateOfBirth: candidate?.dateOfBirth ? candidate.dateOfBirth.slice(0, 10) : '',
    gender: candidate?.gender ?? '',
    employeeId: candidate?.employeeId ?? '',
    employeeDesignation: candidate?.employeeDesignation ?? '',
    employeeDepartment: candidate?.employeeDepartment ?? '',
    employmentType: candidate?.employmentType ?? '',
    joiningDate: candidate?.joiningDate ? candidate.joiningDate.slice(0, 10) : '',
    workLocation: candidate?.workLocation ?? '',
    currentEmployer: candidate?.currentEmployer ?? '',
    currentAddress: candidate?.currentAddress ?? '',
    permanentAddress: candidate?.permanentAddress ?? '',
  });
  const [fullName, setFullName] = useState(candidate ? formatCandidateName(candidate) : '');
  const [inviteByEmail, setInviteByEmail] = useState(false);
  const [clients, setClients] = useState<Client[]>([]);
  const [subclients, setSubclients] = useState<Client[]>([]);
  const [subclientsError, setSubclientsError] = useState<string | null>(null);
  const [loadingClients, setLoadingClients] = useState(mode === 'create');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [portalSending, setPortalSending] = useState(false);
  const [portalMessage, setPortalMessage] = useState<string | null>(null);
  const [portalLink, setPortalLink] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(() => {
      setLoadingClients(true);
      void listClients(
        { page: 1, limit: 200, status: 'ACTIVE', sortBy: 'name', sortOrder: 'asc' },
        accessToken,
      )
        .then((result) => {
          if (!cancelled) setClients(result.items);
        })
        .finally(() => {
          if (!cancelled) setLoadingClients(false);
        });
    }, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [accessToken]);

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(() => {
      setSubclients([]);
      setSubclientsError(null);
      if (!values.clientId) return;
      void listSubclients(values.clientId, accessToken)
        .then((result) => {
          if (!cancelled)
            setSubclients(result.filter((subclient) => subclient.status === 'ACTIVE'));
        })
        .catch((cause) => {
          if (!cancelled)
            setSubclientsError(
              cause instanceof Error ? cause.message : 'Could not load subclients.',
            );
        });
    }, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [accessToken, values.clientId]);

  const set =
    (field: keyof CandidateFormValues) =>
    (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
      setValues((current) => ({ ...current, [field]: event.target.value }));

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    setValidationError(null);
    if (mode === 'create' && !values.clientId) return setValidationError('Select a client.');
    const candidateName = splitCandidateName(fullName);
    if (!candidateName)
      return setValidationError('Enter the candidate’s full name, including first and last name.');
    if (inviteByEmail && !values.email.trim())
      return setValidationError('Enter an email address to invite the candidate.');
    onSubmit({ ...values, ...candidateName }, inviteByEmail);
  };

  const sendPortal = async () => {
    if (!candidate?.id || !values.email.trim())
      return setPortalMessage('Add an email address before sending the portal link.');
    setPortalSending(true);
    setPortalMessage(null);
    try {
      const result = await sendCandidatePortalLink(candidate.id, accessToken);
      setPortalLink(result.url);
      setPortalMessage(
        result.emailSent
          ? `Portal link sent to ${values.email.trim()}. You can also copy it below.`
          : 'Portal link is active, but the email could not be delivered. Copy the link below to share it with the candidate.',
      );
    } catch (sendError) {
      setPortalMessage(
        sendError instanceof Error ? sendError.message : 'Could not send the portal link.',
      );
    } finally {
      setPortalSending(false);
    }
  };

  const copyPortalLink = async () => {
    if (!portalLink) return;
    try {
      await navigator.clipboard.writeText(portalLink);
      setPortalMessage('Portal link copied.');
    } catch {
      setPortalMessage('Could not copy the link. Check clipboard permissions and try again.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="w-full max-w-2xl max-h-[92vh] rounded-2xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border)] shrink-0">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-lg bg-[#3FDCC0]/15 text-[#3FDCC0] flex items-center justify-center">
              <UserPlus size={16} />
            </span>
            <div>
              <h2 className="text-[15px] font-semibold">
                {mode === 'create' ? 'Add candidate' : 'Edit candidate'}
              </h2>
              <p className="text-[11px] text-[var(--muted)]">
                Candidate information for background verification
              </p>
            </div>
          </div>
          <button onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5 space-y-5">
            {(error || validationError) && (
              <div className="rounded-lg bg-[#FF6B6B]/10 border border-[#FF6B6B]/25 text-[#FF6B6B] text-[13px] px-3.5 py-2.5">
                {validationError || error}
              </div>
            )}
            <section className="space-y-3">
              <h3 className="text-[11px] uppercase tracking-[0.12em]">Case relationship</h3>
              <Field label="Client" icon={Users}>
                <select
                  value={values.clientId}
                  onChange={(event) =>
                    setValues((current) => ({
                      ...current,
                      clientId: event.target.value,
                      subclientId: '',
                    }))
                  }
                  disabled={loadingClients || Boolean(defaultClientId)}
                  className={`${inputClass} disabled:opacity-60`}
                >
                  <option value="">{loadingClients ? 'Loading...' : 'Select client...'}</option>
                  {clients
                    .filter((client) => !client.parentClientId)
                    .map((client) => (
                      <option key={client.id} value={client.id}>
                        {client.name} ({client.clientCode})
                      </option>
                    ))}
                </select>
              </Field>
              <Field label="Subclient (optional)" icon={Users}>
                <select
                  value={values.subclientId || ''}
                  onChange={(event) =>
                    setValues((current) => ({ ...current, subclientId: event.target.value }))
                  }
                  disabled={!values.clientId || subclients.length === 0}
                  className={`${inputClass} disabled:opacity-60`}
                >
                  <option value="">
                    {subclients.length ? 'Client-level candidate' : 'No active subclients'}
                  </option>
                  {subclients.map((subclient) => (
                    <option key={subclient.id} value={subclient.id}>
                      {subclient.name} ({subclient.clientCode})
                    </option>
                  ))}
                </select>
              </Field>
              {subclientsError && (
                <p role="alert" className="text-[11px] text-rose-600">
                  {subclientsError}
                </p>
              )}
            </section>
            <section className="space-y-3">
              <h3 className="text-[11px] uppercase tracking-[0.12em] text-[var(--muted)]">
                Personal information
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Field label="Full name" icon={User}>
                  <input
                    required
                    value={fullName}
                    onChange={(event) => setFullName(event.target.value)}
                    className={inputClass}
                    autoComplete="name"
                  />
                </Field>
                <Field label={`Email${inviteByEmail ? '' : ' (optional)'}`} icon={Mail}>
                  <input
                    required={inviteByEmail}
                    type="email"
                    value={values.email}
                    onChange={set('email')}
                    className={inputClass}
                    autoComplete="email"
                  />
                </Field>
                {mode === 'create' && canInvite && (
                  <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-[var(--border)] bg-[var(--surface-muted)]/60 p-3 text-[12px]">
                    <input
                      type="checkbox"
                      checked={inviteByEmail}
                      onChange={(event) => setInviteByEmail(event.target.checked)}
                      className="mt-0.5 accent-[var(--primary)]"
                    />
                    <span>
                      <span className="block font-medium text-[var(--foreground)]">
                        Invite candidate by email
                      </span>
                      <span className="mt-0.5 block text-[11px] text-[var(--muted)]">
                        Send a secure candidate portal link after saving.
                      </span>
                    </span>
                  </label>
                )}
                <Field label="Phone" icon={Phone}>
                  <input
                    value={values.phone}
                    onChange={set('phone')}
                    className={inputClass}
                    autoComplete="tel"
                  />
                </Field>
                <Field label="Date of birth">
                  <DateInput
                    value={values.dateOfBirth}
                    onChange={(value) =>
                      setValues((current) => ({ ...current, dateOfBirth: value }))
                    }
                    className={inputClass}
                    ariaLabel="Date of birth"
                    max={new Date().toISOString().slice(0, 10)}
                  />
                </Field>
                <Field label="Gender" icon={VenusAndMars}>
                  <select value={values.gender} onChange={set('gender')} className={inputClass}>
                    <option value="">Prefer not to say</option>
                    <option value="FEMALE">Female</option>
                    <option value="MALE">Male</option>
                    <option value="NON_BINARY">Non-binary</option>
                    <option value="OTHER">Other</option>
                  </select>
                </Field>
              </div>
            </section>
          </div>
          <div className="sticky bottom-0 flex shrink-0 flex-wrap items-center justify-end gap-2.5 border-t border-[var(--border)] bg-[var(--surface)] px-6 py-4">
            {portalMessage && (
              <span className="mr-auto text-[11px] text-[var(--primary)]">{portalMessage}</span>
            )}
            {portalLink && (
              <button
                type="button"
                onClick={copyPortalLink}
                className="inline-flex items-center gap-2 rounded-lg border border-[var(--border)] px-3 py-2.5 text-[13px] text-[var(--foreground)]"
              >
                <Copy size={14} />
                Copy portal link
              </button>
            )}
            {mode === 'edit' && (
              <button
                type="button"
                onClick={sendPortal}
                disabled={portalSending}
                className="inline-flex items-center gap-2 rounded-lg border border-[var(--border)] px-3 py-2.5 text-[13px] text-[var(--foreground)] disabled:opacity-50"
              >
                {portalSending && <Loader2 size={14} className="animate-spin" />}Send portal link
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="rounded-lg px-4 py-2.5 text-[13px] text-[var(--muted)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || loadingClients}
              className="flex min-w-[128px] items-center justify-center gap-2 rounded-lg bg-[#3FDCC0] px-4 py-2.5 text-[13px] font-semibold text-[#0B0F26]"
            >
              {submitting && <Loader2 size={14} className="animate-spin" />}
              {mode === 'create' ? 'Add candidate' : 'Save changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
