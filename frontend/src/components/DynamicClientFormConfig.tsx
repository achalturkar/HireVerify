'use client';

import { useCallback, useEffect, useState } from 'react';
import { ChevronDown, Loader2, Plus, Trash2 } from 'lucide-react';
import { listCandidateFormCatalog } from '@/src/lib/api/bgv';
import type {
  CandidateDynamicDocument,
  CandidateDynamicField,
  CandidateDynamicSection,
  CandidateFormDefinition,
  VerificationCheckType,
  VerificationFormTemplate,
} from '@/src/types/bgv';
import {
  DEFAULT_EDUCATION_ATTENDANCE_OPTIONS,
  DEFAULT_EDUCATION_FIELD_OPTIONS,
} from '@/src/types/client';
import type { CandidateFormConfig } from '@/src/types/client';

type DynamicFormConfig = CandidateFormConfig['dynamicForms'];
const FIELD_TYPES: CandidateDynamicField['type'][] = [
  'text',
  'textarea',
  'email',
  'phone',
  'number',
  'date',
  'select',
  'checkbox',
  'gps',
];
const DOCUMENT_TYPES: CandidateDynamicDocument['acceptedTypes'][number][] = [
  'PDF',
  'DOC',
  'DOCX',
  'JPG',
  'PNG',
];
const EDUCATION_CORE_FIELD_KEYS = new Set([
  'qualification',
  'education_level',
  'qualification_level',
  'courseName',
  'course_name',
  'degree_name',
  'institution_name',
  'institutionName',
  'school_name',
  'attendance_type',
  'attendanceType',
  'start_date',
  'startDate',
  'completion_date',
  'completionDate',
  'end_date',
]);

const slug = (value: string) =>
  value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 58);

const uniqueIdentifier = (name: string, prefix: string, existing: Set<string>, uppercase = false) => {
  const normalizedName = slug(name) || 'new_item';
  const maxNameLength = 60 - prefix.length;
  const identifier = `${prefix}${normalizedName.slice(0, maxNameLength)}`;
  const base = uppercase ? identifier.toUpperCase() : identifier;
  let candidate = base;
  let suffix = 2;
  while (existing.has(candidate)) {
    const suffixText = `_${suffix}`;
    candidate = `${base.slice(0, 60 - suffixText.length)}${suffixText}`;
    suffix += 1;
  }
  return candidate;
};

const normalizeEducationDefinition = (
  definition: CandidateFormDefinition,
  config: CandidateFormConfig,
): CandidateFormDefinition => {
  if (!definition.sections.length) return definition;

  const descriptors: {
    aliases: string[];
    key: string;
    label: string;
    type: CandidateDynamicField['type'];
    options?: string[];
    enabled: boolean;
    legacyLabels: string[];
  }[] = [
    {
      aliases: ['qualification', 'education_level', 'qualification_level'],
      key: 'qualification',
      label: 'Course Type (Qualification)',
      type: 'select',
      options: [
        ...(config.educationFields.qualification.options ??
          DEFAULT_EDUCATION_FIELD_OPTIONS.qualification),
      ],
      enabled: config.educationFields.qualification.enabled,
      legacyLabels: ['Qualification', 'Education'],
    },
    {
      aliases: ['courseName', 'course_name', 'degree_name'],
      key: 'course_name',
      label: 'Course Name',
      type: 'select',
      options: [
        ...(config.educationFields.courseName.options ?? DEFAULT_EDUCATION_FIELD_OPTIONS.courseName),
      ],
      enabled: config.educationFields.courseName.enabled,
      legacyLabels: ['Course or degree', 'Course name'],
    },
    {
      aliases: ['institution_name', 'institutionName', 'school_name'],
      key: 'institution_name',
      label: 'Institute Name',
      type: 'text',
      enabled: true,
      legacyLabels: ['School or institution', 'College or school', 'Institution name'],
    },
    {
      aliases: ['attendance_type', 'attendanceType'],
      key: 'attendance_type',
      label: 'Attendance Type',
      type: 'select',
      options: [...DEFAULT_EDUCATION_ATTENDANCE_OPTIONS],
      enabled: true,
      legacyLabels: [],
    },
    {
      aliases: ['start_date', 'startDate'],
      key: 'start_date',
      label: 'Starting date',
      type: 'date',
      enabled: true,
      legacyLabels: ['Start date', 'Starting Date'],
    },
    {
      aliases: ['completion_date', 'completionDate', 'end_date'],
      key: 'completion_date',
      label: 'Completion date',
      type: 'date',
      enabled: true,
      legacyLabels: ['Completion Date', 'End date'],
    },
  ];
  const sections = definition.sections.map((section) => ({
    ...section,
    fields: [...section.fields],
  }));
  const allFields = sections.flatMap((section) => section.fields);
  const isCoreField = (field: CandidateDynamicField) =>
    descriptors.some((descriptor) => descriptor.aliases.includes(field.key));
  const orderedFields = descriptors.map((descriptor) => {
    const current = allFields.find((field) => descriptor.aliases.includes(field.key));
    const enabled = current?.enabled !== false && descriptor.enabled;
    const options =
      descriptor.type === 'select'
        ? current?.type === 'select' && current.options?.length
          ? current.options
          : descriptor.options
        : undefined;
    return {
      ...(current ?? {}),
      key: current?.key ?? descriptor.key,
      label:
        !current?.label || descriptor.legacyLabels.includes(current.label)
          ? descriptor.label
          : current.label,
      type: descriptor.type,
      required: enabled && (current?.required ?? false),
      enabled,
      ...(options ? { options } : {}),
    } satisfies CandidateDynamicField;
  });
  const targetSectionIndex = Math.max(
    0,
    sections.findIndex((section) => section.enabled !== false),
  );
  sections[targetSectionIndex].fields = [
    ...orderedFields,
    ...sections[targetSectionIndex].fields.filter((field) => !isCoreField(field)),
  ];
  for (let sectionIndex = 0; sectionIndex < sections.length; sectionIndex += 1) {
    if (sectionIndex !== targetSectionIndex) {
      sections[sectionIndex].fields = sections[sectionIndex].fields.filter(
        (field) => !isCoreField(field),
      );
    }
  }
  return { ...definition, sections };
};

export default function DynamicClientFormConfig({
  checkTypes,
  config,
  token,
  onChange,
}: {
  checkTypes: VerificationCheckType[];
  config: CandidateFormConfig;
  token: string | null;
  onChange: (value: DynamicFormConfig) => void;
}) {
  const [catalog, setCatalog] = useState<VerificationFormTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [newFieldNames, setNewFieldNames] = useState<Record<string, string>>({});
  const [newDocumentNames, setNewDocumentNames] = useState<Record<string, string>>({});
  const [expandedCheckType, setExpandedCheckType] = useState<string | null>(null);
  const [fieldOptionDrafts, setFieldOptionDrafts] = useState<Record<string, string>>({});

  const loadCatalog = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setCatalog(await listCandidateFormCatalog(token));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load published form templates.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    const timer = window.setTimeout(() => void loadCatalog(), 0);
    return () => window.clearTimeout(timer);
  }, [loadCatalog]);

  const formFor = (type: string): NonNullable<DynamicFormConfig[string]> => {
    const templates = catalog.filter((item) => item.checkType === type);
    const saved = config.dynamicForms[type];
    const defaultTemplate = templates[0];
    const selectedTemplate = templates.find((item) => item.id === saved?.templateId);
    const definition =
      saved?.definition ??
      (saved?.templateId
        ? selectedTemplate?.versions[0]?.definition
        : defaultTemplate?.versions[0]?.definition);
    const normalizedDefinition =
      type === 'EDUCATION' && definition
        ? normalizeEducationDefinition(definition, config)
        : definition;
    return {
      ...(saved ?? { enabled: true }),
      enabled: saved?.enabled ?? true,
      templateId: saved?.templateId ?? defaultTemplate?.id ?? null,
      ...(normalizedDefinition ? { definition: normalizedDefinition } : {}),
    };
  };

  const updateForm = (type: string, update: (current: NonNullable<DynamicFormConfig[string]>) => NonNullable<DynamicFormConfig[string]>) => {
    onChange({ ...config.dynamicForms, [type]: update(formFor(type)) });
  };

  const updateSection = (
    type: string,
    sectionIndex: number,
    update: (section: CandidateDynamicSection) => CandidateDynamicSection,
  ) => {
    updateForm(type, (current) => ({
      ...current,
      definition: current.definition
        ? {
            ...current.definition,
            sections: current.definition.sections.map((section, index) =>
              index === sectionIndex ? update(section) : section,
            ),
          }
        : current.definition,
    }));
  };

  const removeField = (type: string, sectionIndex: number, fieldIndex: number) => {
    updateForm(type, (current) => {
      if (!current.definition) return current;
      const field = current.definition.sections[sectionIndex]?.fields[fieldIndex];
      if (!field) return current;
      return {
        ...current,
        definition: {
          ...current.definition,
          sections: current.definition.sections.map((section, index) => {
            const fields =
              index === sectionIndex
                ? section.fields.filter((_, itemIndex) => itemIndex !== fieldIndex)
                : section.fields;
            return {
              ...section,
              fields: fields.map((item) =>
                item.visibleWhen?.field === field.key
                  ? { ...item, visibleWhen: undefined }
                  : item,
              ),
              ...(section.documents
                ? {
                    documents: section.documents.map((document) =>
                      document.visibleWhen?.field === field.key
                        ? { ...document, visibleWhen: undefined }
                        : document,
                    ),
                  }
                : {}),
            };
          }),
        },
      };
    });
  };

  const removeDocument = (type: string, sectionIndex: number, documentIndex: number) => {
    updateSection(type, sectionIndex, (current) => ({
      ...current,
      documents: (current.documents || []).filter((_, index) => index !== documentIndex),
    }));
  };

  const availableTypes = checkTypes.filter((item) => item.isActive);
  const templatesFor = (type: string) => catalog.filter((item) => item.checkType === type);

  return (
    <div className="space-y-4">
      <header>
        <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--primary)]">
          Client-specific candidate form
        </p>
        <h3 className="mt-1 text-[15px] font-semibold">Choose what candidates need to provide</h3>
        <p className="mt-1 max-w-3xl text-[12px] leading-5 text-[var(--muted)]">
          Set up each selected verification check with only the fields and uploads this client needs.
          Saved changes update active, unsubmitted candidate forms and apply to new cases. Submitted or completed forms stay unchanged.
        </p>
      </header>
      {error && <p role="alert" className="rounded-lg bg-rose-500/10 px-3 py-2 text-[12px] text-rose-600">{error}</p>}
      {loading ? (
        <div className="flex items-center justify-center gap-2 py-10 text-[12px] text-[var(--muted)]">
          <Loader2 size={15} className="animate-spin" /> Loading published forms…
        </div>
      ) : (
        <div className="space-y-3">
          {availableTypes.map((check) => {
            const templates = templatesFor(check.type);
            const form = formFor(check.type);
            const selectedId = form.templateId ?? '';
            return (
              <section key={check.type} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 sm:p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    aria-expanded={expandedCheckType === check.type}
                    aria-controls={`dynamic-form-${check.type}`}
                    onClick={() =>
                      setExpandedCheckType((current) =>
                        current === check.type ? null : check.type,
                      )
                    }
                    className="flex min-w-0 flex-1 items-center gap-2 text-left"
                  >
                    <ChevronDown
                      size={16}
                      className={`shrink-0 text-[var(--muted)] transition-transform ${
                        expandedCheckType === check.type ? 'rotate-180' : ''
                      }`}
                    />
                    <span className="min-w-0">
                      <span className="block text-[13px] font-semibold">{check.label}</span>
                      <span className="mt-0.5 block text-[10px] text-[var(--muted)]">
                        {check.type}
                        {form.definition
                          ? ` · ${form.definition.sections.reduce(
                              (total, section) =>
                                total + section.fields.filter((field) => field.enabled !== false).length,
                              0,
                            )} fields · ${form.definition.sections.reduce(
                              (total, section) =>
                                total +
                                (section.documents || []).filter(
                                  (document) => document.enabled !== false,
                                ).length,
                              0,
                            )} uploads`
                          : ''}
                      </span>
                    </span>
                  </button>
                  <label className="flex items-center gap-2 text-[11px] font-medium">
                    <input
                      type="checkbox"
                      checked={form.enabled !== false}
                      disabled={templates.length === 0}
                      onChange={(event) =>
                        updateForm(check.type, (current) => ({
                          ...current,
                          enabled: event.target.checked,
                        }))
                      }
                    />
                    Available for this client
                  </label>
                </div>
                {expandedCheckType === check.type && (
                <div id={`dynamic-form-${check.type}`} className="mt-3 border-t border-[var(--border)] pt-3">
                {check.type === 'ADDRESS' && (
                  <p className="mt-3 rounded-lg bg-[var(--surface-muted)] px-3 py-2 text-[11px] leading-5 text-[var(--muted)]">
                    Configure current and permanent address fields and proof requirements below.
                    Candidates can copy their current address to the permanent address.
                  </p>
                )}
                {check.type === 'EDUCATION' && (
                  <p className="mt-3 rounded-lg bg-[var(--surface-muted)] px-3 py-2 text-[11px] leading-5 text-[var(--muted)]">
                    The fields, repeat limits, and document uploads configured here are shown in
                    the candidate Education section. Add or remove fields and document types to fit
                    this client.
                  </p>
                )}
                {templates.length === 0 ? (
                  <p className="mt-3 rounded-lg bg-amber-500/10 px-3 py-2 text-[11px] text-amber-800">
                    No published form is available yet. Ask a Company Admin to publish a form for this check.
                  </p>
                ) : (
                  <>
                    <label className="mt-3 block max-w-xl text-[11px] font-medium text-[var(--muted)]">
                      Base template
                      <select
                        value={selectedId}
                        onChange={(event) => {
                          const selected = templates.find((item) => item.id === event.target.value);
                          const version = selected?.versions[0];
                          if (!selected || !version) return;
                          setFieldOptionDrafts({});
                          onChange({
                            ...config.dynamicForms,
                            [check.type]: {
                              enabled: form.enabled !== false,
                              templateId: selected.id,
                              definition:
                                check.type === 'EDUCATION'
                                  ? normalizeEducationDefinition(version.definition, config)
                                  : version.definition,
                            },
                          });
                        }}
                        className="mt-1 block w-full rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-[12px] text-[var(--foreground)]"
                      >
                        {templates.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.checkType === 'IDENTITY' ? 'Identity' : item.name} · v{item.versions[0]?.version}
                          </option>
                        ))}
                      </select>
                    </label>
                    {check.type === 'IDENTITY' && (
                      <p className="mt-3 rounded-lg bg-[var(--surface-muted)] px-3 py-2 text-[11px] leading-5 text-[var(--muted)]">
                        Identity fields and separate PDF/JPG uploads are controlled by the Identity
                        settings above.
                      </p>
                    )}
                    {check.type !== 'IDENTITY' && form.definition?.sections.map((section, sectionIndex) => (
                      <details
                        key={`${section.id}-${sectionIndex}`}
                        className="mt-2 rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] p-3"
                      >
                        <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 text-[11px] font-semibold">
                          <span>{section.label || 'Untitled section'}</span>
                          <span className="font-normal text-[10px] text-[var(--muted)]">
                            {section.fields.length} fields · {(section.documents || []).length} uploads
                            {section.enabled === false ? ' · Hidden' : ''}
                          </span>
                        </summary>
                        <div className="mt-3">
                        {check.type === 'EMPLOYMENT' && (
                          <p className="mb-3 rounded-lg bg-[var(--surface-muted)] px-3 py-2 text-[10px] leading-4 text-[var(--muted)]">
                            These sections define the employer records candidates see. Use the
                            “Currently employed” field to distinguish the current employer; fields
                            and uploads in each section repeat with every employer record.
                          </p>
                        )}
                        {['POLICE', 'POLICE_VERIFICATION', 'POLICE_RECORD'].includes(
                          check.type,
                        ) && (
                          <p className="mb-3 rounded-lg bg-[var(--surface-muted)] px-3 py-2 text-[10px] leading-4 text-[var(--muted)]">
                            Select a published police form and enable “Available for this client” to
                            turn on police address fields. Configure the police station, district,
                            residence dates, and any required uploads here.
                          </p>
                        )}
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label className="flex min-w-48 flex-1 items-center gap-2 text-[11px] font-medium">
                            Section
                            <input
                              value={section.label}
                              onChange={(event) =>
                                updateSection(check.type, sectionIndex, (current) => ({
                                  ...current,
                                  label: event.target.value,
                                }))
                              }
                              className="min-w-0 flex-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5"
                            />
                          </label>
                          <label className="flex items-center gap-1.5 text-[10px]">
                            <input
                              type="checkbox"
                              checked={section.enabled !== false}
                              onChange={(event) =>
                                updateSection(check.type, sectionIndex, (current) => ({
                                  ...current,
                                  enabled: event.target.checked,
                                }))
                              }
                            />
                            Show section
                          </label>
                          {check.type !== 'ADDRESS' && (
                            <label className="flex items-center gap-1.5 text-[10px]">
                              <input
                                type="checkbox"
                                checked={section.repeatable === true}
                                onChange={(event) =>
                                  updateSection(check.type, sectionIndex, (current) => ({
                                    ...current,
                                    repeatable: event.target.checked,
                                    ...(event.target.checked
                                      ? { minItems: current.minItems ?? 0, maxItems: current.maxItems ?? 10 }
                                      : { minItems: undefined, maxItems: undefined }),
                                  }))
                                }
                              />
                              Repeatable
                            </label>
                          )}
                        </div>
                        {section.repeatable === true && (
                          <div className="mt-2 flex flex-wrap gap-3">
                            <label className="flex items-center gap-2 text-[10px] text-[var(--muted)]">
                              Minimum records
                              <input
                                type="number"
                                min={0}
                                max={50}
                                value={section.minItems ?? 0}
                                onChange={(event) => {
                                  const minItems = Number(event.target.value);
                                  if (!Number.isInteger(minItems) || minItems < 0 || minItems > 50) return;
                                  updateSection(check.type, sectionIndex, (current) => ({
                                    ...current,
                                    minItems,
                                    maxItems: Math.max(current.maxItems ?? 10, minItems, 1),
                                  }));
                                }}
                                className="w-16 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 text-[11px] text-[var(--foreground)]"
                              />
                            </label>
                            <label className="flex items-center gap-2 text-[10px] text-[var(--muted)]">
                              Maximum records
                              <input
                                type="number"
                                min={1}
                                max={50}
                                value={section.maxItems ?? 10}
                                onChange={(event) => {
                                  const maxItems = Number(event.target.value);
                                  if (
                                    !Number.isInteger(maxItems) ||
                                    maxItems < Math.max(section.minItems ?? 0, 1) ||
                                    maxItems > 50
                                  ) {
                                    return;
                                  }
                                  updateSection(check.type, sectionIndex, (current) => ({
                                    ...current,
                                    maxItems,
                                  }));
                                }}
                                className="w-16 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 text-[11px] text-[var(--foreground)]"
                              />
                            </label>
                          </div>
                        )}
                        {section.fields.map((field, fieldIndex) => {
                          const isEducationCoreField =
                            check.type === 'EDUCATION' && EDUCATION_CORE_FIELD_KEYS.has(field.key);
                          return (
                          <div key={`${field.key}-${fieldIndex}`} className="mt-2 rounded-md bg-[var(--surface)] p-2">
                            <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto_auto_auto_auto] sm:items-center">
                              <input
                                value={field.label}
                                onChange={(event) =>
                                  updateSection(check.type, sectionIndex, (current) => ({
                                    ...current,
                                    fields: current.fields.map((item, index) =>
                                      index === fieldIndex
                                        ? { ...item, label: event.target.value }
                                        : item,
                                    ),
                                  }))
                                }
                                aria-label={`${field.label} field label`}
                                maxLength={120}
                                className="min-w-0 rounded-md border border-[var(--border)] bg-[var(--surface-muted)] px-2 py-1.5 text-[11px] font-medium"
                              />
                              <select
                                value={field.type}
                                disabled={isEducationCoreField}
                                aria-label={`${field.label} field type`}
                                onChange={(event) => {
                                  const type = FIELD_TYPES.find(
                                    (item) => item === event.target.value,
                                  );
                                  if (!type) return;
                                  updateSection(check.type, sectionIndex, (current) => ({
                                    ...current,
                                    fields: current.fields.map((item, index) =>
                                      index === fieldIndex
                                        ? {
                                            ...item,
                                            type,
                                            ...(type === 'select'
                                              ? { options: item.options?.length ? item.options : ['Option 1'] }
                                              : { options: undefined }),
                                          }
                                        : item,
                                    ),
                                  }));
                                }}
                                className="rounded-md border border-[var(--border)] bg-[var(--surface-muted)] px-2 py-1.5 text-[10px]"
                              >
                                {FIELD_TYPES.map((type) => (
                                  <option key={type} value={type}>
                                    {type}
                                  </option>
                                ))}
                              </select>
                              <label className="flex items-center gap-1.5 text-[10px]">
                                <input
                                  type="checkbox"
                                  checked={field.enabled !== false}
                                  onChange={(event) =>
                                    updateSection(check.type, sectionIndex, (current) => ({
                                      ...current,
                                      fields: current.fields.map((item, index) =>
                                        index === fieldIndex
                                          ? {
                                              ...item,
                                              enabled: event.target.checked,
                                              required: event.target.checked && item.required,
                                            }
                                          : item,
                                      ),
                                    }))
                                  }
                                />
                                Include
                              </label>
                              <label className="flex items-center gap-1.5 text-[10px]">
                                <input
                                  type="checkbox"
                                  checked={field.required}
                                  disabled={field.enabled === false}
                                  onChange={(event) =>
                                    updateSection(check.type, sectionIndex, (current) => ({
                                      ...current,
                                      fields: current.fields.map((item, index) =>
                                        index === fieldIndex
                                          ? { ...item, required: event.target.checked }
                                          : item,
                                      ),
                                    }))
                                  }
                                />
                                Required
                              </label>
                              {!isEducationCoreField && (
                                <button
                                  type="button"
                                  aria-label={`Delete ${field.label}`}
                                  title="Delete field"
                                  onClick={() => {
                                    if (window.confirm(`Delete the "${field.label}" field?`)) {
                                      removeField(check.type, sectionIndex, fieldIndex);
                                    }
                                  }}
                                  className="rounded-md p-1.5 text-rose-600 hover:bg-rose-500/10"
                                >
                                  <Trash2 size={14} />
                                </button>
                              )}
                            </div>
                            <details className="mt-1">
                              <summary className="cursor-pointer text-[10px] font-medium text-[var(--muted)]">
                                Field settings
                              </summary>
                            <div className="mt-2 grid gap-2 sm:grid-cols-2">
                              <label className="text-[10px] font-medium text-[var(--muted)]">
                                Placeholder
                                <input
                                  value={field.placeholder ?? ''}
                                  onChange={(event) =>
                                    updateSection(check.type, sectionIndex, (current) => ({
                                      ...current,
                                      fields: current.fields.map((item, index) =>
                                        index === fieldIndex
                                          ? {
                                              ...item,
                                              placeholder: event.target.value || undefined,
                                            }
                                          : item,
                                      ),
                                    }))
                                  }
                                  maxLength={200}
                                  className="mt-1 block w-full rounded-md border border-[var(--border)] bg-[var(--surface-muted)] px-2 py-1.5 text-[11px]"
                                />
                              </label>
                              {field.type === 'select' && (
                                <label className="text-[10px] font-medium text-[var(--muted)]">
                                  Dropdown options (one per line)
                                  <textarea
                                    value={
                                      fieldOptionDrafts[
                                        `${check.type}:${section.id}:${field.key}`
                                      ] ?? (field.options ?? []).join('\n')
                                    }
                                    onChange={(event) => {
                                      const optionKey = `${check.type}:${section.id}:${field.key}`;
                                      setFieldOptionDrafts((current) => ({
                                        ...current,
                                        [optionKey]: event.target.value,
                                      }));
                                      updateSection(check.type, sectionIndex, (current) => ({
                                        ...current,
                                        fields: current.fields.map((item, index) =>
                                          index === fieldIndex
                                            ? {
                                                ...item,
                                                options: event.target.value
                                                  .split(/\r?\n/)
                                                  .map((option) => option.trim())
                                                  .filter(Boolean)
                                              }
                                            : item,
                                        ),
                                      }))
                                    }}
                                    onBlur={() =>
                                      setFieldOptionDrafts((current) => {
                                        const next = { ...current };
                                        delete next[`${check.type}:${section.id}:${field.key}`];
                                        return next;
                                      })
                                    }
                                    rows={2}
                                    maxLength={5000}
                                    className="mt-1 block w-full rounded-md border border-[var(--border)] bg-[var(--surface-muted)] px-2 py-1.5 text-[11px]"
                                  />
                                </label>
                              )}
                            </div>
                            </details>
                          </div>
                          );
                        })}
                        {check.type === 'IDENTITY' ? (
                          <p className="mt-3 border-t border-[var(--border)] pt-2 text-[10px] text-[var(--muted)]">
                            Identity document uploads are not collected in this form.
                          </p>
                        ) : (
                          <div className="mt-3 border-t border-[var(--border)] pt-2">
                            <p className="text-[10px] font-semibold">Document uploads</p>
                            {(section.documents || []).map((document, documentIndex) => (
                              <details
                                key={`${document.code}-${documentIndex}`}
                                className="mt-2 rounded-md bg-[var(--surface)] p-2"
                              >
                                <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 text-[11px] font-medium">
                                  <span>{document.label || 'Untitled document'}</span>
                                  <span className="text-[10px] font-normal text-[var(--muted)]">
                                    {document.enabled === false ? 'Excluded' : 'Included'}
                                    {document.required ? ' · Required' : ''}
                                  </span>
                                </summary>
                                <div className="mt-2">
                                <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto_auto_auto] sm:items-center">
                                  <input
                                    value={document.label}
                                    onChange={(event) =>
                                      updateSection(check.type, sectionIndex, (current) => ({
                                        ...current,
                                        documents: (current.documents || []).map((item, index) =>
                                          index === documentIndex
                                            ? { ...item, label: event.target.value }
                                            : item,
                                        ),
                                      }))
                                    }
                                    aria-label={`${document.label} document name`}
                                    maxLength={120}
                                    className="min-w-0 rounded-md border border-[var(--border)] bg-[var(--surface-muted)] px-2 py-1.5 text-[11px] font-medium"
                                  />
                                  <label className="flex items-center gap-1.5 text-[10px]">
                                    <input
                                      type="checkbox"
                                      checked={document.enabled !== false}
                                      onChange={(event) =>
                                        updateSection(check.type, sectionIndex, (current) => ({
                                          ...current,
                                          documents: (current.documents || []).map((item, index) =>
                                            index === documentIndex
                                              ? {
                                                  ...item,
                                                  enabled: event.target.checked,
                                                  required: event.target.checked && item.required,
                                                }
                                              : item,
                                          ),
                                        }))
                                      }
                                    />
                                    Include
                                  </label>
                                  <label className="flex items-center gap-1.5 text-[10px]">
                                    <input
                                      type="checkbox"
                                      checked={document.required}
                                      disabled={document.enabled === false}
                                      onChange={(event) =>
                                        updateSection(check.type, sectionIndex, (current) => ({
                                          ...current,
                                          documents: (current.documents || []).map((item, index) =>
                                            index === documentIndex
                                              ? { ...item, required: event.target.checked }
                                              : item,
                                          ),
                                        }))
                                      }
                                    />
                                    Required
                                  </label>
                                  <button
                                    type="button"
                                    aria-label={`Delete ${document.label}`}
                                    title="Delete document"
                                    onClick={() => {
                                      if (window.confirm(`Delete the "${document.label}" document?`)) {
                                        removeDocument(check.type, sectionIndex, documentIndex);
                                      }
                                    }}
                                    className="rounded-md p-1.5 text-rose-600 hover:bg-rose-500/10"
                                  >
                                    <Trash2 size={14} />
                                  </button>
                                </div>
                                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
                                  {DOCUMENT_TYPES.map((type) => (
                                    <label
                                      key={type}
                                      className="flex items-center gap-1.5 text-[10px]"
                                    >
                                      <input
                                        type="checkbox"
                                        checked={document.acceptedTypes.includes(type)}
                                        disabled={
                                          document.acceptedTypes.length <= 1 &&
                                          document.acceptedTypes.includes(type)
                                        }
                                        onChange={(event) =>
                                          updateSection(check.type, sectionIndex, (current) => ({
                                            ...current,
                                            documents: (current.documents || []).map(
                                              (item, index) =>
                                                index === documentIndex
                                                  ? {
                                                      ...item,
                                                      acceptedTypes: event.target.checked
                                                        ? [...item.acceptedTypes, type]
                                                        : item.acceptedTypes.filter(
                                                            (acceptedType) => acceptedType !== type,
                                                          ),
                                                    }
                                                  : item,
                                            ),
                                          }))
                                        }
                                      />
                                      {type}
                                    </label>
                                  ))}
                                  <label className="flex items-center gap-1.5 text-[10px]">
                                    Max file size
                                    <input
                                      type="number"
                                      min={1}
                                      max={50}
                                      step={1}
                                      value={document.maxFileSizeMb ?? 10}
                                      onChange={(event) =>
                                        updateSection(check.type, sectionIndex, (current) => ({
                                          ...current,
                                          documents: (current.documents || []).map((item, index) =>
                                            index === documentIndex
                                              ? {
                                                  ...item,
                                                  maxFileSizeMb: event.target.value
                                                    ? Number(event.target.value)
                                                    : undefined,
                                                }
                                              : item,
                                          ),
                                        }))
                                      }
                                      className="w-16 rounded-md border border-[var(--border)] bg-[var(--surface-muted)] px-1.5 py-1"
                                    />
                                    MB
                                  </label>
                                </div>
                                <label className="mt-2 block text-[10px] font-medium text-[var(--muted)]">
                                  Candidate instructions
                                  <textarea
                                    value={document.instructions ?? ''}
                                    onChange={(event) =>
                                      updateSection(check.type, sectionIndex, (current) => ({
                                        ...current,
                                        documents: (current.documents || []).map((item, index) =>
                                          index === documentIndex
                                            ? {
                                                ...item,
                                                instructions: event.target.value || undefined,
                                              }
                                            : item,
                                        ),
                                      }))
                                    }
                                    maxLength={500}
                                    rows={2}
                                    className="mt-1 block w-full rounded-md border border-[var(--border)] bg-[var(--surface-muted)] px-2 py-1.5 text-[11px]"
                                  />
                                </label>
                              </div>
                              </details>
                            ))}
                            <div className="mt-2 flex flex-wrap gap-2">
                              <input
                                value={newDocumentNames[`${check.type}:${sectionIndex}`] ?? ''}
                                onChange={(event) =>
                                  setNewDocumentNames((current) => ({
                                    ...current,
                                    [`${check.type}:${sectionIndex}`]: event.target.value,
                                  }))
                                }
                                placeholder="Enter document name"
                                aria-label={`${check.label} document name`}
                                maxLength={120}
                                className="min-w-40 flex-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 text-[11px]"
                              />
                              <button
                                type="button"
                                disabled={!newDocumentNames[`${check.type}:${sectionIndex}`]?.trim()}
                                onClick={() => {
                                  const name = newDocumentNames[`${check.type}:${sectionIndex}`]?.trim();
                                  if (!name) return;
                                  updateSection(check.type, sectionIndex, (current) => {
                                    const existing = new Set(
                                      (form.definition?.sections || []).flatMap((item) =>
                                        (item.documents || []).map((document) => document.code),
                                      ),
                                    );
                                    const document: CandidateDynamicDocument = {
                                      code: uniqueIdentifier(name, 'CLIENT_DOC_', existing, true),
                                      label: name,
                                      required: false,
                                      enabled: true,
                                      acceptedTypes: ['PDF'],
                                      maxFileSizeMb: 10,
                                    };
                                    return {
                                      ...current,
                                      documents: [...(current.documents || []), document],
                                    };
                                  });
                                  setNewDocumentNames((current) => ({
                                    ...current,
                                    [`${check.type}:${sectionIndex}`]: '',
                                  }));
                                }}
                                className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] px-2 py-1 text-[10px] font-semibold disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                <Plus size={11} /> Add client document
                              </button>
                            </div>
                          </div>
                        )}
                        <div className="mt-2 flex flex-wrap gap-2">
                          <input
                            value={newFieldNames[`${check.type}:${sectionIndex}`] ?? ''}
                            onChange={(event) =>
                              setNewFieldNames((current) => ({
                                ...current,
                                [`${check.type}:${sectionIndex}`]: event.target.value,
                              }))
                            }
                            placeholder="Enter field name"
                            aria-label={`${check.label} field name`}
                            maxLength={120}
                            className="min-w-40 flex-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 text-[11px]"
                          />
                          <button
                            type="button"
                            disabled={!newFieldNames[`${check.type}:${sectionIndex}`]?.trim()}
                            onClick={() => {
                              const name = newFieldNames[`${check.type}:${sectionIndex}`]?.trim();
                              if (!name) return;
                              updateSection(check.type, sectionIndex, (current) => {
                                const existing = new Set(
                                  (form.definition?.sections || []).flatMap((item) =>
                                    item.fields.map((field) => field.key),
                                  ),
                                );
                                const field: CandidateDynamicField = {
                                  key: uniqueIdentifier(name, 'client_field_', existing),
                                  label: name,
                                  type: 'text',
                                  required: false,
                                  enabled: true,
                                };
                                return { ...current, fields: [...current.fields, field] };
                              });
                              setNewFieldNames((current) => ({
                                ...current,
                                [`${check.type}:${sectionIndex}`]: '',
                              }));
                            }}
                            className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] px-2 py-1 text-[10px] font-semibold disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            <Plus size={11} /> Add client field
                          </button>
                        </div>
                      </div>
                      </details>
                    ))}
                  </>
                )}
                </div>
                )}
              </section>
            );
          })}
          {availableTypes.length === 0 && (
            <p className="rounded-lg border border-[var(--border)] p-4 text-[12px] text-[var(--muted)]">
              No active verification checks are available to configure.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
