'use client';

import { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, FileUp, Trash2, X } from 'lucide-react';
import type { VerificationCheck } from '@/src/types/bgv';
import {
  ApiError,
  deleteVerificationDocument,
  resolveFileUrl,
  uploadVerificationDocument,
} from '@/src/lib/api/bgv';

type DocumentRef = NonNullable<VerificationCheck['documents']>[number];

export default function FileUploadField({
  check,
  candidateId,
  token,
  onSaved,
  onBeforeUpload,
  employmentEntryId,
  includeLegacyUnassigned = false,
  sectionTitle = 'Verification documents',
  uploadDisabled = false,
  readOnly = false,
  attachmentsCollapsedByDefault = false,
}: {
  check: VerificationCheck;
  candidateId: string;
  token: string | null;
  onSaved: (check: VerificationCheck) => void;
  onBeforeUpload?: () => Promise<boolean>;
  employmentEntryId?: string;
  includeLegacyUnassigned?: boolean;
  sectionTitle?: string;
  uploadDisabled?: boolean;
  readOnly?: boolean;
  attachmentsCollapsedByDefault?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<DocumentRef | null>(null);
  const [attachmentsVisible, setAttachmentsVisible] = useState(!attachmentsCollapsedByDefault);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [pendingPreviewUrl, setPendingPreviewUrl] = useState<string | null>(null);
  const pendingPreviewUrlRef = useRef<string | null>(null);
  const documents = (check.documents || []).filter((document) =>
    employmentEntryId
      ? document.employmentEntryId === employmentEntryId ||
        (includeLegacyUnassigned && !document.employmentEntryId)
      : !document.employmentEntryId,
  );

  useEffect(() => {
    return () => {
      if (pendingPreviewUrlRef.current) URL.revokeObjectURL(pendingPreviewUrlRef.current);
    };
  }, []);

  const clearPendingFile = () => {
    if (pendingPreviewUrlRef.current) URL.revokeObjectURL(pendingPreviewUrlRef.current);
    pendingPreviewUrlRef.current = null;
    setPendingPreviewUrl(null);
    setPendingFile(null);
  };

  const upload = async (file: File) => {
    setBusy(true);
    setError(null);
    try {
      if (onBeforeUpload && !(await onBeforeUpload())) return;
      const updated = await uploadVerificationDocument(
        check.id,
        candidateId,
        file,
        'OTHER',
        token,
        employmentEntryId,
      );
      const savedFile = updated.documents?.find(
        (document) =>
          (employmentEntryId
            ? document.employmentEntryId === employmentEntryId
            : !document.employmentEntryId) &&
          !check.documents?.some((existing) => existing.id === document.id),
      );
      onSaved(updated);
      if (savedFile) setPreview(savedFile);
      clearPendingFile();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not upload file.');
    } finally {
      setBusy(false);
    }
  };
  const remove = async (documentId: string) => {
    setBusy(true);
    setError(null);
    try {
      onSaved(await deleteVerificationDocument(check.id, documentId, token));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not delete file.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="mt-5 border-t border-[var(--border)] pt-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-[12.5px] font-semibold">{sectionTitle}</p>
            <p className="text-[10.5px] text-[var(--muted)]">
              {employmentEntryId
                ? 'Files uploaded here are included with this employment record in the report.'
                : uploadDisabled
                  ? 'These files were attached to the verification and are not assigned to an employment record.'
                  : 'Candidate-submitted documents are managed separately in the candidate profile.'}
            </p>
            <p className="text-[11.5px] italic text-[var(--muted)]">
              {documents.length
                ? `${documents.length} verification file(s) attached`
                : 'No file attached.'}
            </p>
          </div>
          <input
            ref={inputRef}
            type="file"
            accept="image/*,application/pdf"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) {
                const url = URL.createObjectURL(file);
                pendingPreviewUrlRef.current = url;
                setPendingPreviewUrl(url);
                setPendingFile(file);
                setPreview({
                  id: 'pending',
                  fileName: file.name,
                  fileUrl: url,
                  documentType: 'OTHER',
                  mimeType: file.type,
                  uploadedAt: new Date().toISOString(),
                });
                void upload(file);
              }
              event.target.value = '';
            }}
          />
          {!uploadDisabled && (
            <button
              type="button"
              disabled={readOnly || busy || !!check.isLocked || !!pendingFile}
              onClick={() => inputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#087BB8] px-3.5 py-2 text-[12.5px] font-semibold text-white disabled:opacity-50"
            >
              <FileUp size={14} />
              Upload document
            </button>
          )}
        </div>
        {pendingFile && pendingPreviewUrl && (
          <div className="mt-2 flex items-center justify-between gap-2 rounded-md border border-[#3FDCC0]/40 bg-[#3FDCC0]/10 px-3 py-2 text-[12px]">
            <span className="truncate text-[var(--foreground)]">{pendingFile.name}</span>
            <div className="flex shrink-0 items-center gap-3">
              <button
                type="button"
                onClick={() =>
                  setPreview({
                    id: 'pending',
                    fileName: pendingFile.name,
                    fileUrl: pendingPreviewUrl,
                    documentType: 'OTHER',
                    mimeType: pendingFile.type,
                    uploadedAt: new Date().toISOString(),
                  })
                }
                className="text-[var(--primary)] hover:underline"
              >
                Preview
              </button>
              <button
                type="button"
                onClick={clearPendingFile}
                disabled={busy}
                className="text-[var(--muted)] disabled:opacity-50"
              >
                {busy ? 'Uploading...' : 'Cancel'}
              </button>
            </div>
          </div>
        )}
        {!!documents.length && (
          <>
            <button
              type="button"
              onClick={() => setAttachmentsVisible((visible) => !visible)}
              aria-expanded={attachmentsVisible}
              className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-[var(--primary)] hover:underline"
            >
              {attachmentsVisible ? 'Hide attached documents' : 'Show attached documents'}
              {attachmentsVisible ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
            </button>
            {attachmentsVisible &&
              documents.map((file) => (
                <div
                  key={file.id}
                  className="mt-2 flex items-center justify-between gap-2 rounded-md bg-[var(--surface-muted)] px-3 py-2 text-[12px]"
                >
                  <span className="truncate">{file.fileName}</span>
                  <div className="flex shrink-0 items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setPreview(file)}
                      className="text-[var(--primary)] hover:underline"
                    >
                      Preview
                    </button>
                    <button
                      type="button"
                      disabled={readOnly || busy || !!check.isLocked}
                      onClick={() => void remove(file.id)}
                      aria-label={`Delete ${file.fileName}`}
                      className="text-[#FF6B6B] disabled:opacity-50"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))}
          </>
        )}
        {error && <p className="mt-2 text-[12px] text-[#FF6B6B]">{error}</p>}
      </div>
      {preview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Preview ${preview.fileName}`}
        >
          <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl bg-[var(--surface)]">
            <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-3">
              <p className="truncate text-[13px] font-semibold">{preview.fileName}</p>
              <button type="button" onClick={() => setPreview(null)} aria-label="Close preview">
                <X size={18} />
              </button>
            </div>
            <div className="flex min-h-[50vh] items-center justify-center overflow-auto bg-[var(--surface-muted)] p-4">
              {preview.mimeType?.startsWith('image/') ? (
                <img
                  src={resolveFileUrl(preview.fileUrl)}
                  alt={preview.fileName}
                  className="max-h-[70vh] max-w-full object-contain"
                />
              ) : (
                <iframe
                  src={resolveFileUrl(preview.fileUrl)}
                  title={preview.fileName}
                  className="h-[70vh] w-full bg-white"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
