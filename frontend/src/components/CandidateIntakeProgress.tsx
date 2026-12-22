'use client';

import { CheckCircle2, Clock, FileText, ListChecks } from 'lucide-react';

type PendingItem = {
  key: string;
  label: string;
  type: string;
  category?: string;
  documentType?: string;
};

type IntakeProgress = {
  pending: PendingItem[];
  pendingCount: number;
  profileComplete: boolean;
};

const asRecord = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

const humanize = (value: string) =>
  value
    .replaceAll('_', ' ')
    .replaceAll('-', ' ')
    .toLowerCase()
    .replace(/^\w/, (letter) => letter.toUpperCase());

const parseProgress = (value: unknown): IntakeProgress | null => {
  const record = asRecord(value);
  if (!record) return null;

  const pending = Array.isArray(record.pending)
    ? record.pending.flatMap((item) => {
        const fields = asRecord(item);
        if (
          !fields ||
          typeof fields.key !== 'string' ||
          typeof fields.label !== 'string' ||
          typeof fields.type !== 'string'
        ) {
          return [];
        }
        return [
          {
            key: fields.key,
            label: fields.label,
            type: fields.type,
            ...(typeof fields.category === 'string' ? { category: fields.category } : {}),
            ...(typeof fields.documentType === 'string'
              ? { documentType: fields.documentType }
              : {}),
          },
        ];
      })
    : [];
  const pendingCount =
    typeof record.pendingCount === 'number' && Number.isFinite(record.pendingCount)
      ? Math.max(0, record.pendingCount)
      : pending.length;

  return {
    pending,
    pendingCount,
    profileComplete: record.profileComplete === true,
  };
};

const groupLabel = (item: PendingItem) => {
  if (item.category) return humanize(item.category);
  if (item.type === 'consent') return 'Consent';
  if (item.type === 'document' || item.documentType) return 'Documents';
  if (item.key.startsWith('field-')) return 'Profile details';
  return 'Other requirements';
};

const typeLabel = (item: PendingItem) =>
  item.type === 'document' ? 'Document' : humanize(item.type);

export default function CandidateIntakeProgress({ progress }: { progress: unknown }) {
  const intakeProgress = parseProgress(progress);
  if (!intakeProgress) return null;

  const isComplete = intakeProgress.profileComplete && intakeProgress.pendingCount === 0;
  const groups = intakeProgress.pending.reduce<Record<string, PendingItem[]>>((result, item) => {
    const label = groupLabel(item);
    result[label] = [...(result[label] ?? []), item];
    return result;
  }, {});

  return (
    <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <ListChecks size={16} className="text-[var(--primary)]" aria-hidden="true" />
            <h3 className="text-sm font-semibold">Intake progress</h3>
          </div>
          <p className="mt-1 text-xs text-[var(--muted)]">
            Required candidate details, documents, and consent.
          </p>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${
            isComplete
              ? 'bg-emerald-50 text-emerald-700'
              : 'bg-amber-50 text-amber-800'
          }`}
        >
          {isComplete ? <CheckCircle2 size={14} /> : <Clock size={14} />}
          {isComplete ? 'Complete' : `${intakeProgress.pendingCount} pending`}
        </span>
      </div>

      {intakeProgress.pending.length === 0 ? (
        <p className="mt-4 text-sm text-[var(--muted)]">
          {isComplete
            ? 'All required candidate details have been submitted.'
            : 'Pending details are not available right now.'}
        </p>
      ) : (
        <div className="mt-4 space-y-4">
          {Object.entries(groups).map(([label, items]) => (
            <div key={label}>
              <h4 className="mb-2 text-xs font-semibold text-[var(--muted)]">{label}</h4>
              <ul className="space-y-2">
                {items.map((item) => (
                  <li
                    key={item.key}
                    className="flex items-start gap-2 rounded-lg bg-[var(--surface-muted)] px-3 py-2.5"
                  >
                    {item.type === 'document' ? (
                      <FileText
                        size={15}
                        className="mt-0.5 shrink-0 text-[var(--muted)]"
                        aria-hidden="true"
                      />
                    ) : (
                      <Clock
                        size={15}
                        className="mt-0.5 shrink-0 text-amber-600"
                        aria-hidden="true"
                      />
                    )}
                    <div className="min-w-0">
                      <p className="text-sm">{item.label}</p>
                      <p className="mt-0.5 text-[11px] text-[var(--muted)]">
                        {typeLabel(item)}
                        {item.documentType ? ` · ${humanize(item.documentType)}` : ''}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
