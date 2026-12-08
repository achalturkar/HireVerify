'use client';

import { useMemo, useState } from 'react';
import { Download, FileCheck2, FileJson, Loader2, Search, ShieldCheck } from 'lucide-react';
import { useAuth } from '@/src/auth/AuthProvider';
import {
  ApiError,
  downloadStandaloneVerificationPdf,
  verifyStandalone,
  type StandaloneVerificationResponse,
  type StandaloneVerificationProvider,
  type StandaloneVerificationType,
} from '@/src/lib/api/bgv';

type Field = { key: string; label: string; placeholder: string; type?: string; maxLength?: number };

type CheckConfig = {
  type: StandaloneVerificationType;
  label: string;
  description: string;
  fields: Field[];
};

const checks: CheckConfig[] = [
  {
    type: 'PAN',
    label: 'PAN verification',
    description: 'Verify a PAN number and display the provider response.',
    fields: [{ key: 'pan', label: 'PAN number', placeholder: 'ABCDE1234F' }],
  },
  {
    type: 'UAN',
    label: 'UAN verification',
    description:
      'Verify a 12 digit UAN with Surepass or VerifyAll and review the returned member records.',
    fields: [{ key: 'uan', label: 'UAN number', placeholder: '100276853285', maxLength: 12 }],
  },
  {
    type: 'ADDRESS',
    label: 'Address verification',
    description: 'Use the PAN identifier configured for your Surepass address endpoint.',
    fields: [{ key: 'pan', label: 'PAN number', placeholder: 'ABCDE1234F' }],
  },
  {
    type: 'COURT',
    label: 'Court search',
    description:
      'Search court records using the PAN identifier configured for your provider endpoint.',
    fields: [{ key: 'pan', label: 'PAN number', placeholder: 'ABCDE1234F' }],
  },
  {
    type: 'POLICE_RECORD',
    label: 'Police record',
    description: 'Run the configured police or court provider search using PAN.',
    fields: [{ key: 'pan', label: 'PAN number', placeholder: 'ABCDE1234F' }],
  },
  {
    type: 'DOCUMENT',
    label: 'Document verification',
    description:
      'Send the document reference fields required by your configured provider endpoint.',
    fields: [
      { key: 'documentNumber', label: 'Document number', placeholder: 'Document number' },
      {
        key: 'documentType',
        label: 'Document type',
        placeholder: 'Aadhaar, passport, driving licence...',
      },
    ],
  },
];

function collectImageUrls(value: unknown, result: string[] = []) {
  if (typeof value === 'string' && /^(https?:|data:image\/)/i.test(value)) result.push(value);
  else if (Array.isArray(value)) value.forEach((item) => collectImageUrls(item, result));
  else if (value && typeof value === 'object')
    Object.values(value).forEach((item) => collectImageUrls(item, result));
  return result;
}

function formatHumanValue(value: unknown) {
  if (value === null || value === undefined || value === '') return 'Not available';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

function formatAddress(data: Record<string, unknown> | null | undefined) {
  if (!data || typeof data !== 'object') return 'Not available';
  const address = data as Record<string, unknown>;
  const parts = [
    address.full,
    address.line1,
    address.line2,
    address.streetName || address.street_name,
    [address.city, address.state, address.zip].filter(Boolean).join(', '),
    address.country,
  ].filter(Boolean);
  return parts.length ? parts.join(' • ') : 'Not available';
}

function getRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export default function DocumentVerificationPage() {
  const { accessToken, loading: authLoading, permissions, user } = useAuth();
  const [activeType, setActiveType] = useState<StandaloneVerificationType>('PAN');
  const [uanProvider, setUanProvider] = useState<StandaloneVerificationProvider>('SUREPASS');
  const [verifyAllPurpose, setVerifyAllPurpose] = useState('Customer onboarding (KYC)');
  const [verifyAllConsent, setVerifyAllConsent] = useState(false);
  const [apiVersion, setApiVersion] = useState<'v1' | 'v2'>('v1');
  const [values, setValues] = useState<Record<string, string>>({});
  const [response, setResponse] = useState<StandaloneVerificationResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const config = useMemo(
    () => checks.find((item) => item.type === activeType) || checks[0],
    [activeType],
  );
  const fields =
    activeType === 'UAN' && uanProvider === 'VERIFYALL'
      ? [
          ...config.fields,
          { key: 'name', label: 'Name on EPF record', placeholder: 'Full name as registered' },
        ]
      : config.fields;
  const imageUrls = response ? collectImageUrls(response.resultData) : [];
  const rawPanDetails =
    activeType === 'PAN' &&
    response &&
    typeof response.resultData.rawPanDetails === 'object' &&
    response.resultData.rawPanDetails
      ? (response.resultData.rawPanDetails as Record<string, unknown>)
      : null;
  const uanEnvelope = activeType === 'UAN' && response ? response.resultData : null;
  const uanData = getRecord(uanEnvelope?.data) || uanEnvelope;
  const uanNameMatch = getRecord(uanData?.name_match);
  const uanSummary = getRecord(uanData?.summary);
  const uanHistorySource = Array.isArray(uanData?.employers)
    ? uanData.employers
    : uanData?.employment_history;
  const uanHistory: Record<string, unknown>[] = Array.isArray(uanHistorySource)
    ? uanHistorySource
        .map(getRecord)
        .filter((entry): entry is Record<string, unknown> => entry !== null)
        .map((entry): Record<string, unknown> => ({
          ...entry,
          establishment_name: entry.establishment_name || entry.name,
          date_of_joining: entry.date_of_joining || entry.from,
          date_of_exit: entry.date_of_exit || entry.to,
        }))
    : [];
  const verifyAllSummaryItems: [string, unknown][] = [
    ['Submitted name', values.name],
    ['EPF record name', uanData?.name],
    ['Name match', uanNameMatch?.result],
    ['Match score', uanNameMatch?.score],
    ['Relation name', uanData?.relation_name],
    ['Masked contact', uanData?.contact_number_masked],
    ['Employer count', uanSummary?.employer_count],
    ['Total experience (months)', uanSummary?.total_experience_months],
  ];
  const panSummary =
    activeType === 'PAN' && response
      ? {
          fullName:
            (response.resultData.fullName as string | undefined) ||
            (rawPanDetails?.full_name as string | undefined) ||
            'Not available',
          panNumber:
            (response.resultData.panNumber as string | undefined) ||
            (rawPanDetails?.pan_number as string | undefined) ||
            'Not available',
          dob:
            (response.resultData.dob as string | undefined) ||
            (rawPanDetails?.dob as string | undefined) ||
            'Not available',
          gender:
            (response.resultData.gender as string | undefined) ||
            (rawPanDetails?.gender as string | undefined) ||
            'Not available',
          email:
            (response.resultData.email as string | undefined) ||
            (rawPanDetails?.email as string | undefined) ||
            'Not available',
          phoneNumber:
            (response.resultData.phoneNumber as string | undefined) ||
            (rawPanDetails?.phone_number as string | undefined) ||
            'Not available',
          category:
            (response.resultData.category as string | undefined) ||
            (rawPanDetails?.category as string | undefined) ||
            'Not available',
          aadhaarLinked: response.resultData.aadhaarLinked ?? rawPanDetails?.aadhaar_linked ?? null,
          address: formatAddress(
            response.resultData.address as Record<string, unknown> | null | undefined,
          ),
        }
      : null;
  const canAccessPage = user?.role.isSuperAdmin || permissions.includes('bgv.provider.view');

  const updateType = (type: StandaloneVerificationType) => {
    setActiveType(type);
    setValues({});
    setResponse(null);
    setError(null);
    setVerifyAllConsent(false);
  };

  const requestInputData = (): Record<string, unknown> =>
    activeType === 'UAN' && uanProvider === 'VERIFYALL'
      ? {
          ...values,
          consent: { obtained: true, purpose: verifyAllPurpose.trim() },
        }
      : values;

  const verify = async () => {
    const requiredFields =
      activeType === 'UAN' && uanProvider === 'VERIFYALL'
        ? [...config.fields, { key: 'name', label: 'Name on EPF record', placeholder: 'Full name' }]
        : config.fields;
    const missing = requiredFields.find((field) => !values[field.key]?.trim());
    if (missing) return setError(`${missing.label} is required.`);
    if (activeType === 'UAN' && !/^\d{12}$/.test(values.uan || ''))
      return setError('Enter a valid 12 digit UAN number.');
    if (activeType === 'UAN' && uanProvider === 'VERIFYALL') {
      if (!verifyAllConsent)
        return setError('Obtain consent before sending a VerifyAll UAN request.');
      if (!verifyAllPurpose.trim()) return setError('Enter the purpose for VerifyAll consent.');
    }
    setLoading(true);
    setError(null);
    try {
      setResponse(
        await verifyStandalone(
          activeType,
          requestInputData(),
          apiVersion,
          accessToken,
          activeType === 'UAN' ? uanProvider : 'SUREPASS',
        ),
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Provider verification failed.');
    } finally {
      setLoading(false);
    }
  };

  const downloadPdf = async () => {
    setPdfLoading(true);
    setError(null);
    try {
      const blob = await downloadStandaloneVerificationPdf(
        activeType,
        requestInputData(),
        apiVersion,
        accessToken,
        activeType === 'UAN' ? uanProvider : 'SUREPASS',
        response || undefined,
      );
      downloadBlob(blob, `${activeType.toLowerCase()}-verification.pdf`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not generate PDF.');
    } finally {
      setPdfLoading(false);
    }
  };

  if (authLoading) {
    return (
      <div className="mx-auto max-w-7xl rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-8 text-center text-sm text-[var(--muted)]">
        Loading access permissions...
      </div>
    );
  }

  if (!canAccessPage) {
    return (
      <div className="mx-auto max-w-2xl rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-8 text-center">
        <ShieldCheck size={28} className="mx-auto text-[var(--muted)]" />
        <h1 className="mt-3 text-lg font-semibold">Access not enabled</h1>
        <p className="mt-2 text-sm text-[var(--muted)]">
          Your account has not been granted access to Document Verification. Contact your superadmin
          to request access.
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <header>
        <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-[var(--primary)]/25 bg-[var(--primary)]/10 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--primary)]">
          <ShieldCheck size={14} /> Provider workspace
        </div>
        <h1 className="text-[28px] font-semibold tracking-tight">Document verification</h1>
        <p className="mt-1 text-[13px] text-[var(--muted)]">
          Run a standalone third-party verification using only the required number or document
          details. No candidate, client, or BGV case is required.
        </p>
      </header>

      <div className="overflow-x-auto border-b border-[var(--border)]">
        <div className="flex min-w-max gap-1">
          {checks.map((item) => (
            <button
              key={item.type}
              type="button"
              onClick={() => updateType(item.type)}
              className={`inline-flex items-center gap-2 rounded-t-lg px-4 py-3 text-[12px] font-semibold ${activeType === item.type ? 'border-b-2 border-[var(--primary)] text-[var(--primary)]' : 'text-[var(--muted)] hover:bg-[var(--surface-muted)]'}`}
            >
              <FileCheck2 size={14} />
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
        <div className="mb-5 flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--primary)]/10 text-[var(--primary)]">
            <Search size={18} />
          </span>
          <div>
            <h2 className="text-[16px] font-semibold">{config.label}</h2>
            <p className="mt-1 text-[12.5px] leading-5 text-[var(--muted)]">{config.description}</p>
          </div>
        </div>
        <div
          className={`grid gap-4 md:items-end ${activeType === 'UAN' && uanProvider === 'VERIFYALL' ? 'md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(220px,0.8fr)_auto]' : 'md:grid-cols-[minmax(0,1fr)_minmax(220px,0.8fr)_auto]'}`}
        >
          {fields.map((field) => (
            <label key={field.key} className="text-[12px] font-medium text-[var(--muted)]">
              {field.label}
              <input
                type={field.type || 'text'}
                maxLength={field.maxLength}
                inputMode={field.maxLength ? 'numeric' : undefined}
                value={values[field.key] || ''}
                onChange={(event) => {
                  setValues((current) => ({
                    ...current,
                    [field.key]: field.maxLength
                      ? event.target.value.replace(/\D/g, '').slice(0, field.maxLength)
                      : event.target.value,
                  }));
                  if (activeType === 'UAN' && uanProvider === 'VERIFYALL')
                    setVerifyAllConsent(false);
                }}
                placeholder={field.placeholder}
                className="mt-1 block w-full rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2.5 text-[13px] text-[var(--foreground)]"
              />
            </label>
          ))}
          <label className="text-[12px] font-medium text-[var(--muted)]">
            {activeType === 'UAN' ? 'Provider endpoint' : 'API version'}
            {activeType === 'UAN' ? (
              <select
                value={uanProvider}
                onChange={(event) => {
                  setUanProvider(event.target.value as StandaloneVerificationProvider);
                  setVerifyAllConsent(false);
                  setResponse(null);
                  setError(null);
                }}
                className="mt-1 block w-full rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2.5 text-[13px] text-[var(--foreground)]"
              >
                <option value="SUREPASS">Surepass Employment History v2</option>
                <option value="VERIFYALL">VerifyAll EPF UAN validation</option>
              </select>
            ) : (
              <select
                value={apiVersion}
                onChange={(event) => setApiVersion(event.target.value as 'v1' | 'v2')}
                className="mt-1 block w-full rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2.5 text-[13px] text-[var(--foreground)]"
              >
                <option value="v1">v1</option>
                <option value="v2">v2</option>
              </select>
            )}
          </label>
          <button
            type="button"
            onClick={verify}
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-[var(--primary)] px-5 py-2.5 text-[13px] font-semibold text-[var(--primary-foreground)] disabled:opacity-50"
          >
            {loading && <Loader2 size={15} className="animate-spin" />}Verify
          </button>
        </div>
        {activeType === 'UAN' && uanProvider === 'VERIFYALL' && (
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <label className="text-[12px] font-medium text-[var(--muted)]">
              Consent purpose
              <input
                value={verifyAllPurpose}
                maxLength={500}
                onChange={(event) => {
                  setVerifyAllPurpose(event.target.value);
                  setVerifyAllConsent(false);
                }}
                className="mt-1 block w-full rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2.5 text-[13px] text-[var(--foreground)]"
              />
            </label>
            <label className="flex items-center gap-2 self-end pb-3 text-[12px] text-[var(--foreground)]">
              <input
                type="checkbox"
                checked={verifyAllConsent}
                onChange={(event) => setVerifyAllConsent(event.target.checked)}
                className="accent-[var(--primary)]"
              />
              I confirm the candidate has consented to this UAN check.
            </label>
          </div>
        )}
        {error && (
          <p className="mt-4 rounded-lg border border-[#FF6B6B]/25 bg-[#FF6B6B]/10 px-3 py-2.5 text-[12.5px] text-[#FF6B6B]">
            {error}
          </p>
        )}
      </section>

      {response && (
        <section className="grid gap-5 xl:grid-cols-[1.15fr_0.85fr]">
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">
                  Provider response
                </p>
                <p className="mt-1 text-2xl font-semibold">
                  {response.result.replaceAll('_', ' ')}
                </p>
              </div>
              <button
                type="button"
                onClick={downloadPdf}
                disabled={pdfLoading}
                className="inline-flex items-center gap-2 rounded-lg border border-[var(--border)] px-3.5 py-2.5 text-[12px] font-semibold disabled:opacity-50"
              >
                {pdfLoading ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <Download size={14} />
                )}
                Download PDF
              </button>
            </div>

            {panSummary && (
              <div className="mb-5 rounded-2xl border border-[var(--primary)]/20 bg-[var(--primary)]/5 p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">
                      PAN verification status
                    </p>
                    <h3 className="mt-1 text-xl font-semibold text-[var(--foreground)]">
                      {panSummary.fullName}
                    </h3>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${response.result === 'VERIFIED' ? 'bg-emerald-500/15 text-emerald-600' : response.result === 'NOT_VERIFIED' ? 'bg-rose-500/15 text-rose-600' : 'bg-amber-500/15 text-amber-600'}`}
                  >
                    {response.result.replaceAll('_', ' ')}
                  </span>
                </div>

                <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  <div className="rounded-xl bg-[var(--surface-muted)] p-3">
                    <p className="text-[10px] uppercase tracking-wider text-[var(--muted)]">PAN</p>
                    <p className="mt-1 font-medium">{panSummary.panNumber}</p>
                  </div>
                  <div className="rounded-xl bg-[var(--surface-muted)] p-3">
                    <p className="text-[10px] uppercase tracking-wider text-[var(--muted)]">DOB</p>
                    <p className="mt-1 font-medium">{panSummary.dob}</p>
                  </div>
                  <div className="rounded-xl bg-[var(--surface-muted)] p-3">
                    <p className="text-[10px] uppercase tracking-wider text-[var(--muted)]">
                      Gender
                    </p>
                    <p className="mt-1 font-medium">{panSummary.gender}</p>
                  </div>
                  <div className="rounded-xl bg-[var(--surface-muted)] p-3">
                    <p className="text-[10px] uppercase tracking-wider text-[var(--muted)]">
                      Aadhaar linked
                    </p>
                    <p className="mt-1 font-medium">{formatHumanValue(panSummary.aadhaarLinked)}</p>
                  </div>
                  <div className="rounded-xl bg-[var(--surface-muted)] p-3 sm:col-span-2 xl:col-span-2">
                    <p className="text-[10px] uppercase tracking-wider text-[var(--muted)]">
                      Email
                    </p>
                    <p className="mt-1 break-all font-medium">{panSummary.email}</p>
                  </div>
                  <div className="rounded-xl bg-[var(--surface-muted)] p-3 sm:col-span-2 xl:col-span-2">
                    <p className="text-[10px] uppercase tracking-wider text-[var(--muted)]">
                      Phone
                    </p>
                    <p className="mt-1 break-all font-medium">{panSummary.phoneNumber}</p>
                  </div>
                  <div className="rounded-xl bg-[var(--surface-muted)] p-3 sm:col-span-2">
                    <p className="text-[10px] uppercase tracking-wider text-[var(--muted)]">
                      Category
                    </p>
                    <p className="mt-1 font-medium">{panSummary.category}</p>
                  </div>
                  <div className="rounded-xl bg-[var(--surface-muted)] p-3 sm:col-span-2">
                    <p className="text-[10px] uppercase tracking-wider text-[var(--muted)]">
                      Address
                    </p>
                    <p className="mt-1 text-sm leading-5">{panSummary.address}</p>
                  </div>
                </div>
              </div>
            )}

            {activeType === 'UAN' && uanData && (
              <div className="mb-5 overflow-hidden rounded-xl border border-[var(--border)]">
                <div className="flex flex-wrap items-center justify-between gap-3 bg-[var(--surface-muted)] px-4 py-3">
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">
                      Employment history
                    </p>
                    <p className="mt-1 text-sm font-semibold">
                      {formatHumanValue(uanData.uan || values.uan)}{' '}
                      <span className="font-normal text-[var(--muted)]">
                        · {formatHumanValue(uanData.name || uanHistory[0]?.name)} · {uanHistory.length} record
                        {uanHistory.length === 1 ? '' : 's'}
                      </span>
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${response.result === 'VERIFIED' ? 'bg-emerald-500/15 text-emerald-600' : response.result === 'NOT_VERIFIED' ? 'bg-rose-500/15 text-rose-600' : 'bg-amber-500/15 text-amber-600'}`}
                  >
                    {response.result.replaceAll('_', ' ')}
                  </span>
                </div>
                {uanHistory.length ? (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[700px] border-collapse text-left text-xs">
                      <thead className="bg-[#4E73A6] text-white">
                        <tr>
                          {['Member ID', 'Establishment name', 'Joining', 'Exit'].map((heading) => (
                            <th
                              key={heading}
                              className="border border-[#C5CEDB] px-3 py-2 font-semibold"
                            >
                              {heading}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {uanHistory.map((entry, index) => (
                          <tr
                            key={`${String(entry.member_id || 'member')}-${index}`}
                            className={
                              index % 2 ? 'bg-[var(--surface)]' : 'bg-[var(--surface-muted)]'
                            }
                          >
                            <td className="border border-[var(--border)] px-3 py-2 font-mono text-[11px]">
                              {formatHumanValue(entry.member_id)}
                            </td>
                            <td className="border border-[var(--border)] px-3 py-2 font-medium">
                              {formatHumanValue(entry.establishment_name)}
                            </td>
                            <td className="border border-[var(--border)] px-3 py-2">
                              {formatHumanValue(entry.date_of_joining)}
                            </td>
                            <td className="border border-[var(--border)] px-3 py-2">
                              {formatHumanValue(entry.date_of_exit)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="px-4 py-6 text-center text-sm text-[var(--muted)]">
                    {response.result === 'VERIFIED'
                      ? 'The provider returned no employment records.'
                      : formatHumanValue(uanEnvelope?.remark || uanEnvelope?.message)}
                  </p>
                )}
                {uanData.client_id !== undefined && uanData.client_id !== null && (
                  <p className="border-t border-[var(--border)] px-4 py-2 text-[11px] text-[var(--muted)]">
                    Client ID:{' '}
                    <span className="font-mono">{formatHumanValue(uanData.client_id)}</span>
                  </p>
                )}
              </div>
            )}
            {activeType === 'UAN' && uanProvider === 'VERIFYALL' && uanData && (
              <div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {verifyAllSummaryItems.map(([label, value]) => (
                  <div
                    key={label}
                    className="rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] p-3"
                  >
                    <p className="text-[10px] uppercase tracking-wider text-[var(--muted)]">
                      {label}
                    </p>
                    <p className="mt-1 text-[13px] font-medium">{formatHumanValue(value)}</p>
                  </div>
                ))}
              </div>
            )}

            <div className="mb-4 grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg bg-[var(--surface-muted)] p-3">
                <p className="text-[10px] uppercase tracking-wider text-[var(--muted)]">
                  Request ID
                </p>
                <p className="mt-1 break-all font-mono text-[12px]">
                  {response.providerRequestId || 'Not returned'}
                </p>
              </div>
              <div className="rounded-lg bg-[var(--surface-muted)] p-3">
                <p className="text-[10px] uppercase tracking-wider text-[var(--muted)]">
                  Reference ID
                </p>
                <p className="mt-1 break-all font-mono text-[12px]">
                  {response.providerReferenceId || 'Not returned'}
                </p>
              </div>
            </div>
            {activeType === 'UAN' ? (
              <>
                <details className="overflow-hidden rounded-lg border border-[var(--border)]">
                  <summary className="flex cursor-pointer list-none items-center gap-2 bg-[var(--surface-muted)] px-3 py-2.5 text-[12px] font-semibold">
                    <FileJson size={15} className="text-[var(--primary)]" />
                    View provider response (raw JSON)
                  </summary>
                  <pre className="max-h-[520px] overflow-auto p-4 text-[11px] leading-5">
                    {JSON.stringify(response.rawResponse ?? response.resultData, null, 2)}
                  </pre>
                </details>
                {uanProvider === 'VERIFYALL' && (
                  <details className="mt-3 overflow-hidden rounded-lg border border-[var(--border)]">
                    <summary className="flex cursor-pointer list-none items-center gap-2 bg-[var(--surface-muted)] px-3 py-2.5 text-[12px] font-semibold">
                      <FileJson size={15} className="text-[var(--primary)]" />
                      View normalized VerifyAll fields
                    </summary>
                    <pre className="max-h-[520px] overflow-auto p-4 text-[11px] leading-5">
                      {JSON.stringify(response.resultData, null, 2)}
                    </pre>
                  </details>
                )}
              </>
            ) : (
              <>
                <div className="flex items-center gap-2 border-b border-[var(--border)] pb-2 text-[12px] font-semibold">
                  <FileJson size={15} className="text-[var(--primary)]" />
                  Formatted JSON response
                </div>
                <pre className="mt-3 max-h-[620px] overflow-auto rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] p-4 text-[11px] leading-5">
                  {JSON.stringify(response.resultData, null, 2)}
                </pre>
              </>
            )}
          </div>
          {imageUrls.length > 0 && (
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">
                Returned document images
              </p>
              <div className="mt-4 space-y-4">
                {imageUrls.map((url) => (
                  <img
                    key={url}
                    src={url}
                    alt="Document returned by provider"
                    className="max-h-[420px] w-full rounded-lg border border-[var(--border)] object-contain"
                  />
                ))}
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
