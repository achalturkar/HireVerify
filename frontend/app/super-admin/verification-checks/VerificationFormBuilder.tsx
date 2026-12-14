'use client';

import { useCallback, useEffect, useState } from 'react';
import { Loader2, Plus, Save, Send, X } from 'lucide-react';
import {
  createVerificationForm,
  listVerificationForms,
  publishVerificationForm,
  saveVerificationFormDraft,
} from '@/src/lib/api/bgv';
import type {
  CandidateDynamicDocument,
  CandidateDynamicField,
  CandidateDynamicSection,
  CandidateFormDefinition,
  VerificationFormTemplate,
  VerificationType,
} from '@/src/types/bgv';

const emptyDefinition = (): CandidateFormDefinition => ({
  description: '',
  sections: [{ id: 'candidate_details', label: 'Candidate details', fields: [], documents: [] }],
});

const slug = (value: string) =>
  (() => {
    const result = value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 58);
    return result && !/^[a-z]/.test(result) ? `field_${result}` : result;
  })();

function ConditionEditor({
  condition,
  fields,
  onChange,
}: {
  condition: CandidateDynamicField['visibleWhen'];
  fields: CandidateDynamicField[];
  onChange: (condition: CandidateDynamicField['visibleWhen']) => void;
}) {
  const reference = fields.find((field) => field.key === condition?.field);
  return (
    <div className="grid gap-2 sm:grid-cols-2 md:col-span-5">
      <label className="text-[10px] font-medium">
        Display rule
        <select
          value={condition?.field ?? ''}
          onChange={(event) => {
            const field = fields.find((item) => item.key === event.target.value);
            if (!field) return onChange(undefined);
            onChange({
              field: field.key,
              equals: field.type === 'checkbox' ? true : field.type === 'number' ? 0 : '',
            });
          }}
          className="mt-1 block w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 text-[10px]"
        >
          <option value="">Always show</option>
          {fields.map((field) => (
            <option key={field.key} value={field.key}>{field.label}</option>
          ))}
        </select>
      </label>
      {condition && reference && (
        <label className="text-[10px] font-medium">
          Show when value is
          {reference.type === 'checkbox' ? (
            <select
              value={String(condition.equals)}
              onChange={(event) => onChange({ ...condition, equals: event.target.value === 'true' })}
              className="mt-1 block w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5"
            >
              <option value="true">Yes</option>
              <option value="false">No</option>
            </select>
          ) : reference.type === 'select' ? (
            <select
              value={String(condition.equals)}
              onChange={(event) => onChange({ ...condition, equals: event.target.value })}
              className="mt-1 block w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5"
            >
              {(reference.options || []).map((option) => <option key={option} value={option}>{option}</option>)}
            </select>
          ) : (
            <input
              value={String(condition.equals)}
              onChange={(event) =>
                onChange({
                  ...condition,
                  equals: reference.type === 'number' ? Number(event.target.value) : event.target.value,
                })
              }
              className="mt-1 block w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5"
            />
          )}
        </label>
      )}
    </div>
  );
}

export default function VerificationFormBuilder({
  checkType,
  checkLabel,
  token,
}: {
  checkType: VerificationType;
  checkLabel: string;
  token: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [templates, setTemplates] = useState<VerificationFormTemplate[]>([]);
  const [templateId, setTemplateId] = useState('');
  const [code, setCode] = useState(`${checkType.slice(0, 50)}_FORM`);
  const [name, setName] = useState(`${checkLabel} form`);
  const [description, setDescription] = useState('');
  const [definition, setDefinition] = useState<CandidateFormDefinition>(emptyDefinition);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const resetDraft = useCallback(() => {
    setTemplateId('');
    setCode(`${checkType.slice(0, 50)}_FORM`);
    setName(`${checkLabel} form`);
    setDescription('');
    setDefinition(emptyDefinition());
  }, [checkLabel, checkType]);

  const selectTemplate = useCallback((id: string, values: VerificationFormTemplate[]) => {
    const template = values.find((item) => item.id === id);
    if (!template) return;
    const current =
      template.versions.find((version) => version.status === 'DRAFT') ?? template.versions[0];
    setTemplateId(template.id);
    setCode(template.code);
    setName(template.name);
    setDescription(template.description || '');
    setDefinition(current?.definition ?? emptyDefinition());
  }, []);

  const loadTemplates = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const values = await listVerificationForms(checkType, token, true);
      setTemplates(values);
      if (values.length > 0) selectTemplate(values[0].id, values);
      else resetDraft();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load form templates.');
    } finally {
      setLoading(false);
    }
  }, [checkType, resetDraft, selectTemplate, token]);

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => void loadTemplates(), 0);
    return () => window.clearTimeout(timer);
  }, [open, loadTemplates]);

  const updateSection = (
    index: number,
    update: (section: CandidateDynamicSection) => CandidateDynamicSection,
  ) => {
    setDefinition((current) => ({
      ...current,
      sections: current.sections.map((section, sectionIndex) =>
        sectionIndex === index ? update(section) : section,
      ),
    }));
  };

  const updateField = (
    sectionIndex: number,
    fieldIndex: number,
    update: (field: CandidateDynamicField) => CandidateDynamicField,
  ) => {
    updateSection(sectionIndex, (section) => ({
      ...section,
      fields: section.fields.map((field, index) =>
        index === fieldIndex ? update(field) : field,
      ),
    }));
  };

  const updateDocument = (
    sectionIndex: number,
    documentIndex: number,
    update: (document: CandidateDynamicDocument) => CandidateDynamicDocument,
  ) => {
    updateSection(sectionIndex, (section) => ({
      ...section,
      documents: (section.documents || []).map((document, index) =>
        index === documentIndex ? update(document) : document,
      ),
    }));
  };
  const conditionFields = definition.sections.flatMap((section) => section.fields);

  const addSection = () => {
    const sectionIndex = definition.sections.length + 1;
    setDefinition((current) => ({
      ...current,
      sections: [
        ...current.sections,
        {
          id: `section_${sectionIndex}`,
          label: `Section ${sectionIndex}`,
          fields: [],
          documents: [],
        },
      ],
    }));
  };

  const saveDraft = async (publishAfterSave = false) => {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      let saved: VerificationFormTemplate;
      if (templateId) {
        saved = await saveVerificationFormDraft(
          checkType,
          templateId,
          { name: name.trim(), description: description.trim(), definition },
          token,
        );
      } else {
        saved = await createVerificationForm(
          checkType,
          { code: code.trim().toUpperCase(), name: name.trim(), description: description.trim(), definition },
          token,
        );
        setTemplateId(saved.id);
      }
      const refreshed = await listVerificationForms(checkType, token, true);
      setTemplates(refreshed);
      selectTemplate(saved.id, refreshed);
      if (publishAfterSave) {
        await publishVerificationForm(checkType, saved.id, token);
        const published = await listVerificationForms(checkType, token, true);
        setTemplates(published);
        selectTemplate(saved.id, published);
        setNotice('Form published. New cases will use this version.');
      } else {
        setNotice('Draft saved.');
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save this form.');
    } finally {
      setSaving(false);
    }
  };

  if (!open) {
    return (
      <div className="flex justify-end lg:col-span-3">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="rounded-lg border border-[var(--border)] px-3 py-2 text-[11px] font-semibold text-[var(--primary)]"
        >
          Manage candidate form
        </button>
      </div>
    );
  }

  return (
    <div className="mt-4 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] p-4 lg:col-span-3">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h3 className="text-[13px] font-semibold">{checkLabel} candidate form</h3>
          <p className="mt-1 text-[11px] text-[var(--muted)]">
            Add the fields and uploads required for this check. Published versions are frozen into new cases.
          </p>
        </div>
        <button type="button" onClick={() => setOpen(false)} aria-label="Close form builder">
          <X size={16} />
        </button>
      </div>
      {error && <p role="alert" className="mb-3 text-[12px] text-rose-600">{error}</p>}
      {notice && <p role="status" className="mb-3 text-[12px] text-emerald-700">{notice}</p>}
      {loading ? (
        <p className="py-6 text-center text-[12px] text-[var(--muted)]">Loading templates…</p>
      ) : (
        <div className="space-y-4">
          <div className="grid gap-3 md:grid-cols-2">
            <label className="text-[11px] font-medium">
              Existing template
              <select
                value={templateId}
                onChange={(event) => selectTemplate(event.target.value, templates)}
                className="mt-1 block w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-[12px]"
              >
                <option value="">Create a new template</option>
                {templates.map((template) => (
                  <option key={template.id} value={template.id}>
                    {template.name} ({template.code})
                  </option>
                ))}
              </select>
            </label>
            <label className="text-[11px] font-medium">
              Template name
              <input
                value={name}
                maxLength={120}
                onChange={(event) => setName(event.target.value)}
                className="mt-1 block w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-[12px]"
              />
            </label>
            {!templateId && (
              <label className="text-[11px] font-medium">
                Permanent template code
                <input
                  value={code}
                  maxLength={60}
                  onChange={(event) => setCode(event.target.value.toUpperCase())}
                  className="mt-1 block w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 font-mono text-[12px]"
                />
              </label>
            )}
            <label className="text-[11px] font-medium">
              Description
              <input
                value={description}
                maxLength={1000}
                onChange={(event) => setDescription(event.target.value)}
                className="mt-1 block w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-[12px]"
              />
            </label>
          </div>

          {definition.sections.map((section, sectionIndex) => (
            <section key={`${section.id}-${sectionIndex}`} className="space-y-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3">
              <div className="grid gap-3 md:grid-cols-[1fr_auto_auto] md:items-end">
                <label className="text-[11px] font-medium">
                  Section title
                  <input
                    value={section.label}
                    onChange={(event) =>
                      updateSection(sectionIndex, (current) => ({
                        ...current,
                        id: slug(event.target.value) || `section_${sectionIndex + 1}`,
                        label: event.target.value,
                      }))
                    }
                    className="mt-1 block w-full rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-[12px]"
                  />
                </label>
                <label className="flex items-center gap-2 pb-2 text-[11px]">
                  <input
                    type="checkbox"
                    checked={section.repeatable === true}
                    onChange={(event) =>
                      updateSection(sectionIndex, (current) => ({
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
                {section.repeatable && (
                  <label className="text-[11px] font-medium">
                    Maximum records
                    <input
                      type="number"
                      min={1}
                      max={50}
                      value={section.maxItems ?? 10}
                      onChange={(event) =>
                        updateSection(sectionIndex, (current) => ({
                          ...current,
                          maxItems: Number(event.target.value),
                        }))
                      }
                      className="mt-1 block w-28 rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-[12px]"
                    />
                  </label>
                )}
              </div>

              <div className="space-y-2">
                <p className="text-[11px] font-semibold">Fields</p>
                {section.fields.map((field, fieldIndex) => (
                  <div key={`${field.key}-${fieldIndex}`} className="grid gap-2 rounded-lg bg-[var(--surface-muted)] p-2 md:grid-cols-[1fr_1fr_130px_auto_auto] md:items-center">
                    <input
                      aria-label="Field label"
                      value={field.label}
                      onChange={(event) =>
                        updateField(sectionIndex, fieldIndex, (current) => ({
                          ...current,
                          label: event.target.value,
                          key: slug(event.target.value) || current.key,
                        }))
                      }
                      className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 text-[11px]"
                    />
                    <input
                      aria-label="Field key"
                      value={field.key}
                      onChange={(event) =>
                        updateField(sectionIndex, fieldIndex, (current) => ({
                          ...current,
                          key: slug(event.target.value) || current.key,
                        }))
                      }
                      className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 font-mono text-[11px]"
                    />
                    <select
                      aria-label="Field type"
                      value={field.type}
                      onChange={(event) =>
                        updateField(sectionIndex, fieldIndex, (current) => ({
                          ...current,
                          type: event.target.value as CandidateDynamicField['type'],
                          ...(event.target.value === 'select'
                            ? { options: current.options?.length ? current.options : ['Option 1'] }
                            : { options: undefined }),
                        }))
                      }
                      className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 text-[11px]"
                    >
                      {['text', 'textarea', 'email', 'phone', 'number', 'date', 'select', 'checkbox', 'gps'].map((type) => (
                        <option key={type} value={type}>{type}</option>
                      ))}
                    </select>
                    <label className="flex items-center gap-1 text-[10px]">
                      <input
                        type="checkbox"
                        checked={field.required}
                        onChange={(event) =>
                          updateField(sectionIndex, fieldIndex, (current) => ({
                            ...current,
                            required: event.target.checked,
                          }))
                        }
                      />
                      Required
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        updateSection(sectionIndex, (current) => ({
                          ...current,
                          fields: current.fields.filter((_, index) => index !== fieldIndex),
                        }))
                      }
                      aria-label="Remove field"
                      className="text-rose-600"
                    >
                      <X size={14} />
                    </button>
                    {field.type === 'select' && (
                      <input
                        aria-label="Select options"
                        value={(field.options || []).join(', ')}
                        onChange={(event) =>
                          updateField(sectionIndex, fieldIndex, (current) => ({
                            ...current,
                            options: event.target.value.split(',').map((option) => option.trim()).filter(Boolean),
                          }))
                        }
                        placeholder="Options separated by commas"
                        className="md:col-span-2 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 text-[11px]"
                      />
                    )}
                    <ConditionEditor
                      condition={field.visibleWhen}
                      fields={conditionFields.filter((item) => item.key !== field.key)}
                      onChange={(visibleWhen) =>
                        updateField(sectionIndex, fieldIndex, (current) => ({
                          ...current,
                          visibleWhen,
                        }))
                      }
                    />
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() =>
                    updateSection(sectionIndex, (current) => ({
                      ...current,
                      fields: [
                        ...current.fields,
                        {
                          key: `field_${current.fields.length + 1}`,
                          label: `Field ${current.fields.length + 1}`,
                          type: 'text',
                          required: false,
                          enabled: true,
                        },
                      ],
                    }))
                  }
                  className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] px-2.5 py-1.5 text-[10px] font-semibold"
                >
                  <Plus size={12} /> Add field
                </button>
              </div>

              <div className="space-y-2 border-t border-[var(--border)] pt-3">
                <p className="text-[11px] font-semibold">Required and optional uploads</p>
                {(section.documents || []).map((document, documentIndex) => (
                  <div key={`${document.code}-${documentIndex}`} className="grid gap-2 rounded-lg bg-[var(--surface-muted)] p-2 md:grid-cols-[1fr_1fr_1.2fr_90px_auto_auto] md:items-center">
                    <input
                      aria-label="Document label"
                      value={document.label}
                      onChange={(event) =>
                        updateDocument(sectionIndex, documentIndex, (current) => ({
                          ...current,
                          label: event.target.value,
                          code: slug(event.target.value).toUpperCase() || current.code,
                        }))
                      }
                      className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 text-[11px]"
                    />
                    <input
                      aria-label="Document code"
                      value={document.code}
                      onChange={(event) =>
                        updateDocument(sectionIndex, documentIndex, (current) => ({
                          ...current,
                          code: slug(event.target.value).toUpperCase() || current.code,
                        }))
                      }
                      className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 font-mono text-[11px]"
                    />
                    <input
                      aria-label="Accepted file types"
                      value={document.acceptedTypes.join(', ')}
                      onChange={(event) =>
                        updateDocument(sectionIndex, documentIndex, (current) => ({
                          ...current,
                          acceptedTypes: event.target.value
                            .toUpperCase()
                            .split(',')
                            .map((type) => type.trim())
                            .filter((type): type is CandidateDynamicDocument['acceptedTypes'][number] =>
                              ['PDF', 'DOC', 'DOCX', 'JPG', 'PNG'].includes(type),
                            ),
                        }))
                      }
                      placeholder="PDF, JPG"
                      className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 text-[11px]"
                    />
                    <input
                      aria-label="Maximum file size in MB"
                      type="number"
                      min={1}
                      max={50}
                      value={document.maxFileSizeMb ?? 10}
                      onChange={(event) =>
                        updateDocument(sectionIndex, documentIndex, (current) => ({
                          ...current,
                          maxFileSizeMb: Number(event.target.value),
                        }))
                      }
                      className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 text-[11px]"
                    />
                    <label className="flex items-center gap-1 text-[10px]">
                      <input
                        type="checkbox"
                        checked={document.required}
                        onChange={(event) =>
                          updateDocument(sectionIndex, documentIndex, (current) => ({
                            ...current,
                            required: event.target.checked,
                          }))
                        }
                      />
                      Required
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        updateSection(sectionIndex, (current) => ({
                          ...current,
                          documents: (current.documents || []).filter(
                            (_, index) => index !== documentIndex,
                          ),
                        }))
                      }
                      aria-label="Remove document"
                      className="text-rose-600"
                    >
                      <X size={14} />
                    </button>
                    <ConditionEditor
                      condition={document.visibleWhen}
                      fields={conditionFields}
                      onChange={(visibleWhen) =>
                        updateDocument(sectionIndex, documentIndex, (current) => ({
                          ...current,
                          visibleWhen,
                        }))
                      }
                    />
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() =>
                    updateSection(sectionIndex, (current) => {
                      const count = (current.documents || []).length + 1;
                      return {
                        ...current,
                        documents: [
                          ...(current.documents || []),
                          {
                            code: `DOCUMENT_${count}`,
                            label: `Document ${count}`,
                            required: false,
                            enabled: true,
                            acceptedTypes: ['PDF'],
                            maxFileSizeMb: 10,
                          },
                        ],
                      };
                    })
                  }
                  className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] px-2.5 py-1.5 text-[10px] font-semibold"
                >
                  <Plus size={12} /> Add document
                </button>
              </div>
            </section>
          ))}
          <button
            type="button"
            onClick={addSection}
            className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] px-3 py-2 text-[11px] font-semibold"
          >
            <Plus size={13} /> Add section
          </button>
          <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--border)] pt-3">
            {templateId && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void publishVerificationForm(checkType, templateId, token).then(() => loadTemplates()).catch((cause) => setError(cause instanceof Error ? cause.message : 'Could not publish form.'))}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] px-3 py-2 text-[11px] font-semibold disabled:opacity-50"
              >
                <Send size={13} /> Publish saved draft
              </button>
            )}
            <button
              type="button"
              disabled={saving || !name.trim() || (!templateId && !code.trim())}
              onClick={() => void saveDraft(false)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] px-3 py-2 text-[11px] font-semibold disabled:opacity-50"
            >
              {saving ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
              Save draft
            </button>
            <button
              type="button"
              disabled={saving || !name.trim() || (!templateId && !code.trim())}
              onClick={() => void saveDraft(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--primary)] px-3 py-2 text-[11px] font-semibold text-[var(--primary-foreground)] disabled:opacity-50"
            >
              {saving ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />}
              Save and publish
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
