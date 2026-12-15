import type {
  Candidate,
  CandidateOption,
  CandidateStatus,
  PaginationMeta,
} from '@/src/types/candidate';

const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL ||
  process.env.NEXT_PUBLIC_API ||
  '/api/v1' ||
  'http://localhost:5001/api/v1';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

/**
 * Pulls a human-readable string out of whatever shape the backend sent.
 * `message` can arrive as a plain string ("Client not found") or as an
 * object (e.g. { message: "Validation failed", errors: [...] } from the
 * validate middleware). Passing an object straight into `Error()` silently
 * stringifies it to "[object Object]" - this guards against that.
 */
function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

function extractErrorMessage(json: unknown, status: number): string {
  const payload = asRecord(json);
  const raw = payload.message ?? asRecord(payload.data).message;

  if (typeof raw === 'string' && raw.trim()) {
    return raw;
  }

  if (raw && typeof raw === 'object') {
    const error = asRecord(raw);
    if (typeof error.message === 'string' && error.message.trim()) {
      return error.message;
    }
    if (Array.isArray(error.errors) && error.errors.length > 0) {
      const first = error.errors[0];
      if (typeof first === 'string') return first;
      const firstRecord = asRecord(first);
      if (typeof firstRecord.message === 'string') return firstRecord.message;
      if (typeof firstRecord.msg === 'string') return firstRecord.msg;
    }
  }

  return `Request failed (${status})`;
}

// Matches AuthProvider's SESSION_STORAGE_KEY. AuthProvider stores ONE
// JSON blob here — { user, accessToken, refreshToken } — NOT a flat
// "accessToken" key. Reading the wrong shape/key was the root cause of
// the candidate picker silently getting an unauthenticated request:
// whenever a caller forgot to pass accessToken explicitly, this fallback
// found nothing and requests went out with no Authorization header at all.
const SESSION_STORAGE_KEY = 'ha_auth';

function fallbackAccessToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return typeof parsed?.accessToken === 'string' ? parsed.accessToken : null;
  } catch {
    return null;
  }
}

/**
 * Single request helper used by every function below.
 *
 * accessToken is accepted (for consistency with clients.ts / assessments.ts)
 * but NOT required. If it's missing or hasn't hydrated yet, we fall back to
 * the stored session, and if that's empty too we still send the request -
 * the backend is the source of truth for auth and will return a real 401
 * if the user genuinely isn't authenticated. This avoids a false "you must
 * be signed in" error firing on a render race before AuthProvider has
 * finished loading the token.
 *
 * IMPORTANT: this always returns the FULL envelope
 *   { success, message, data: { message, data: T, meta? } }
 * Callers must unwrap json.data.data (and json.data.meta for lists) -
 * never json.data directly.
 */
async function authFetch(path: string, accessToken?: string | null, init?: RequestInit) {
  const token = accessToken ?? fallbackAccessToken();

  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init?.headers || {}),
    },
  });

  const json = await res.json().catch(() => null);

  if (!res.ok || json?.success === false) {
    throw new ApiError(extractErrorMessage(json, res.status), res.status);
  }

  return json;
}

function buildQuery(params: Record<string, string | number | undefined>) {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== '') qs.set(k, String(v));
  });
  const s = qs.toString();
  return s ? `?${s}` : '';
}

export interface ListCandidatesParams {
  page: number;
  limit: number;
  search?: string;
  clientId?: string;
  subclientId?: string;
  status?: CandidateStatus | '';
  dateFrom?: string;
  dateTo?: string;
  includeDeleted?: boolean;
  sortBy?:
    'candidateCode' | 'firstName' | 'lastName' | 'email' | 'status' | 'createdAt' | 'updatedAt';
  sortOrder?: 'asc' | 'desc';
}

export interface ListCandidatesResult {
  items: Candidate[];
  meta: PaginationMeta;
}

export async function listCandidates(
  params: ListCandidatesParams,
  accessToken?: string | null,
): Promise<ListCandidatesResult> {
  const qs = new URLSearchParams();
  qs.set('page', String(params.page));
  qs.set('limit', String(params.limit));
  if (params.search) qs.set('search', params.search);
  if (params.clientId) qs.set('clientId', params.clientId);
  if (params.subclientId) qs.set('subclientId', params.subclientId);
  if (params.status) qs.set('status', params.status);
  if (params.dateFrom) qs.set('dateFrom', params.dateFrom);
  if (params.dateTo) qs.set('dateTo', params.dateTo);
  if (params.includeDeleted) qs.set('includeDeleted', 'true');
  qs.set('sortBy', params.sortBy || 'createdAt');
  qs.set('sortOrder', params.sortOrder || 'desc');

  const json = await authFetch(`/candidates?${qs.toString()}`, accessToken, { method: 'GET' });
  return {
    items: json.data.data as Candidate[],
    meta: json.data.meta as PaginationMeta,
  };
}

export async function exportCandidates(
  params: Pick<
    ListCandidatesParams,
    | 'search'
    | 'clientId'
    | 'subclientId'
    | 'status'
    | 'dateFrom'
    | 'dateTo'
    | 'sortBy'
    | 'sortOrder'
  >,
  accessToken?: string | null,
): Promise<Blob> {
  const token = accessToken ?? fallbackAccessToken();
  const query = buildQuery({
    search: params.search,
    clientId: params.clientId,
    subclientId: params.subclientId,
    status: params.status,
    dateFrom: params.dateFrom,
    dateTo: params.dateTo,
    sortBy: params.sortBy || 'createdAt',
    sortOrder: params.sortOrder || 'desc',
  });
  const response = await fetch(`${API_BASE}/candidates/export${query}`, {
    method: 'GET',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });

  if (!response.ok) {
    const json = await response.json().catch(() => null);
    throw new ApiError(extractErrorMessage(json, response.status), response.status);
  }

  return response.blob();
}

export async function getCandidate(id: string, accessToken?: string | null): Promise<Candidate> {
  const json = await authFetch(`/candidates/${id}`, accessToken, { method: 'GET' });
  return json.data.data as Candidate;
}

export async function downloadCandidateFormPdf(
  id: string,
  candidateCode: string,
  accessToken?: string | null,
): Promise<void> {
  const token = accessToken ?? fallbackAccessToken();
  const response = await fetch(`${API_BASE}/candidates/${id}/form-pdf`, {
    method: 'GET',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });

  if (!response.ok) {
    const json = await response.json().catch(() => null);
    throw new ApiError(extractErrorMessage(json, response.status), response.status);
  }

  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = `candidate-form-${candidateCode.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function downloadCandidateExcel(
  id: string,
  candidateCode: string,
  accessToken?: string | null,
): Promise<void> {
  const token = accessToken ?? fallbackAccessToken();
  const response = await fetch(`${API_BASE}/candidates/${id}/export`, {
    method: 'GET',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });

  if (!response.ok) {
    const json = await response.json().catch(() => null);
    throw new ApiError(extractErrorMessage(json, response.status), response.status);
  }

  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = `candidate-${candidateCode.replace(/[^a-zA-Z0-9_-]/g, '_')}.xlsx`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export interface CandidatePayload {
  clientId: string;
  subclientId?: string | null;
  fullName: string;
  firstName: string;
  middleName?: string | null;
  lastName: string;
  companyRemark?: string | null;
  email?: string;
  phone?: string;
  dateOfBirth?: string | null;
  gender?: string | null;
  fatherName?: string | null;
  motherName?: string | null;
  aadhaarNumber?: string | null;
  panNumber?: string | null;
  uanNumber?: string | null;
  passportNumber?: string | null;
  drivingLicenseNumber?: string | null;
  voterIdNumber?: string | null;
  highestQualification?: string | null;
  courseName?: string | null;
  institutionName?: string | null;
  universityName?: string | null;
  yearOfPassing?: string | number | null;
  gradeOrPercentage?: string | null;
  employeeId?: string | null;
  employeeDesignation?: string | null;
  employeeDepartment?: string | null;
  employmentType?: string | null;
  joiningDate?: string | null;
  workLocation?: string | null;
  currentEmployer?: string | null;
  currentAddress?: string | null;
  permanentAddress?: string | null;
}

export async function createCandidate(
  payload: CandidatePayload,
  accessToken?: string | null,
): Promise<Candidate> {
  const json = await authFetch('/candidates', accessToken, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return json.data.data as Candidate;
}

export interface CandidateImportResult {
  createdCount: number;
  failedCount: number;
  errors: { row: number; message: string }[];
  invitationsSent: number;
  invitationsFailed: number;
  invitationErrors: { row: number; message: string }[];
}

export interface CandidateImportValues {
  fullName: string;
  email: string;
  phone: string;
  gender: string;
  dateOfBirth: string;
}

export interface CandidateImportPreviewRow {
  row: number;
  candidate: CandidateImportValues;
  errors: string[];
}

export async function importCandidatesFromExcel(
  clientId: string,
  file: File,
  accessToken?: string | null,
): Promise<CandidateImportResult> {
  const token = accessToken ?? fallbackAccessToken();
  const body = new FormData();
  body.append('clientId', clientId);
  body.append('file', file);
  const response = await fetch(`${API_BASE}/candidates/import`, {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body,
  });
  const json = await response.json().catch(() => null);
  if (!response.ok || json?.success === false) {
    throw new ApiError(extractErrorMessage(json, response.status), response.status);
  }
  return json.data.data as CandidateImportResult;
}

export async function previewCandidatesFromExcel(
  clientId: string,
  file: File,
  sendInvites: boolean,
  accessToken?: string | null,
): Promise<CandidateImportPreviewRow[]> {
  const token = accessToken ?? fallbackAccessToken();
  const body = new FormData();
  body.append('clientId', clientId);
  body.append('sendInvites', String(sendInvites));
  body.append('file', file);
  const response = await fetch(`${API_BASE}/candidates/import/preview`, {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body,
  });
  const json = await response.json().catch(() => null);
  if (!response.ok || json?.success === false) {
    throw new ApiError(extractErrorMessage(json, response.status), response.status);
  }
  return json.data.data.rows as CandidateImportPreviewRow[];
}

export async function validateCandidateImportRows(
  clientId: string,
  rows: CandidateImportPreviewRow[],
  sendInvites: boolean,
  accessToken?: string | null,
): Promise<{ row: number; errors: string[] }[]> {
  const json = await authFetch('/candidates/import/validate', accessToken, {
    method: 'POST',
    body: JSON.stringify({
      clientId,
      sendInvites,
      rows: rows.map(({ row, candidate }) => ({ row, candidate })),
    }),
  });
  return json.data.data.rows as { row: number; errors: string[] }[];
}

export async function commitCandidateImport(
  clientId: string,
  rows: CandidateImportPreviewRow[],
  sendInvites: boolean,
  accessToken?: string | null,
): Promise<CandidateImportResult> {
  const json = await authFetch('/candidates/import/commit', accessToken, {
    method: 'POST',
    body: JSON.stringify({
      clientId,
      sendInvites,
      rows: rows.map(({ row, candidate }) => ({ row, candidate })),
    }),
  });
  return json.data.data as CandidateImportResult;
}

export async function downloadCandidateImportTemplate(
  accessToken?: string | null,
): Promise<Blob> {
  const token = accessToken ?? fallbackAccessToken();
  const response = await fetch(`${API_BASE}/candidates/import/template`, {
    method: 'GET',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!response.ok) {
    const json = await response.json().catch(() => null);
    throw new ApiError(extractErrorMessage(json, response.status), response.status);
  }
  return response.blob();
}

export async function updateCandidate(
  id: string,
  payload: Partial<Omit<CandidatePayload, 'clientId'>> & {
    clientId?: string;
    status?: CandidateStatus;
  },
  accessToken?: string | null,
): Promise<Candidate> {
  const json = await authFetch(`/candidates/${id}`, accessToken, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
  return json.data.data as Candidate;
}

export type CandidateFormUpdate = Partial<
  Pick<
    Candidate,
    | 'phone'
    | 'dateOfBirth'
    | 'gender'
    | 'fatherName'
    | 'motherName'
    | 'maritalStatus'
    | 'spouseName'
    | 'childrenCount'
    | 'candidateNotes'
    | 'aadhaarNumber'
    | 'panNumber'
    | 'uanNumber'
    | 'passportNumber'
    | 'drivingLicenseNumber'
    | 'voterIdNumber'
    | 'highestQualification'
    | 'courseName'
    | 'institutionName'
    | 'universityName'
    | 'yearOfPassing'
    | 'gradeOrPercentage'
    | 'employeeId'
    | 'employeeDesignation'
    | 'employeeDepartment'
    | 'employmentType'
    | 'joiningDate'
    | 'workLocation'
    | 'currentEmployer'
    | 'employerHrName'
    | 'employerHrPhone'
    | 'employerHrEmail'
    | 'educationHistory'
    | 'employmentHistory'
    | 'referenceChecks'
    | 'policeVerificationHistory'
    | 'currentAddress'
    | 'permanentAddress'
    | 'addressDetails'
    | 'addressVerificationLocations'
  >
> & { fullName?: string; email?: string | null };

export async function updateCandidateForm(
  id: string,
  payload: CandidateFormUpdate,
  accessToken?: string | null,
): Promise<Candidate> {
  const json = await authFetch(`/candidates/${id}/form`, accessToken, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
  return json.data.data as Candidate;
}

export type CandidateFormResponses = Record<string, Record<string, unknown>>;

export async function updateCandidateFormResponses(
  id: string,
  responses: CandidateFormResponses,
  accessToken?: string | null,
): Promise<Candidate> {
  const json = await authFetch(`/candidates/${id}/form-responses`, accessToken, {
    method: 'PATCH',
    body: JSON.stringify({ responses }),
  });
  return json.data.data as Candidate;
}

export async function uploadCandidateFormDocument(
  id: string,
  file: File,
  options: {
    documentType: string;
    documentNumber?: string;
    documentRequirementCode?: string;
    documentCategory?: 'EMPLOYMENT' | 'ADDRESS' | 'EDUCATION';
    customFormId?: string;
  },
  accessToken?: string | null,
): Promise<Candidate> {
  const token = accessToken ?? fallbackAccessToken();
  const body = new FormData();
  body.append('file', file);
  body.append('documentType', options.documentType);
  if (options.documentNumber) body.append('documentNumber', options.documentNumber);
  if (options.documentRequirementCode)
    body.append('documentRequirementCode', options.documentRequirementCode);
  if (options.documentCategory) body.append('documentCategory', options.documentCategory);
  if (options.customFormId) body.append('customFormId', options.customFormId);
  const response = await fetch(`${API_BASE}/candidates/${id}/documents`, {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body,
  });
  const json = await response.json().catch(() => null);
  if (!response.ok || json?.success === false) {
    throw new ApiError(extractErrorMessage(json, response.status), response.status);
  }
  return json.data.data as Candidate;
}

export async function deleteCandidateFormDocument(
  id: string,
  documentId: string,
  accessToken?: string | null,
): Promise<Candidate> {
  const json = await authFetch(`/candidates/${id}/documents/${documentId}`, accessToken, {
    method: 'DELETE',
  });
  return json.data.data as Candidate;
}

export async function deleteCandidate(id: string, accessToken?: string | null): Promise<void> {
  await authFetch(`/candidates/${id}`, accessToken, { method: 'DELETE' });
}

export interface CandidatePortalIssueResult {
  url: string;
  activatedAt: string;
  lastSentAt: string | null;
  expiresAt: string;
  emailSent: boolean;
}

export async function sendCandidatePortalLink(
  id: string,
  accessToken?: string | null,
): Promise<CandidatePortalIssueResult> {
  const json = await authFetch(`/candidate-portal/invitations/${id}`, accessToken, {
    method: 'POST',
  });
  return json.data.data as CandidatePortalIssueResult;
}

/** Search candidates for BGV case creation and other authorized pickers. */
export interface SearchCandidatesParams {
  search?: string;
  limit?: number;
  clientId?: string;
}

export async function searchCandidates(
  params: SearchCandidatesParams,
  accessToken?: string | null,
): Promise<CandidateOption[]> {
  const query = buildQuery({
    page: 1,
    search: params.search,
    limit: params.limit ?? 20,
    clientId: params.clientId,
  });

  const json = await authFetch(`/candidates${query}`, accessToken, { method: 'GET' });
  return (json.data.data as Candidate[]).map((c) => ({
    id: c.id,
    fullName: c.fullName,
    firstName: c.firstName,
    middleName: c.middleName,
    lastName: c.lastName,
    email: c.email,
    status: c.status,
    client: c.client ?? null,
  }));
}

export interface CandidatePortalStatus {
  activatedAt: string;
  lastSentAt: string | null;
  expiresAt: string;
  revokedAt: string | null;
  reminderCount: number;
  lastRemindedAt: string | null;
  url: string | null;
  formSubmission?: {
    status: 'DRAFT' | 'SUBMITTED' | 'NEEDS_CORRECTION';
    referenceNumber: string | null;
    submittedAt: string | null;
    caseNumber: string;
    documents: {
      code: string;
      label: string;
      checkType: string;
      required: boolean;
      uploaded: boolean;
      fileName: string | null;
      uploadedAt: string | null;
    }[];
  } | null;
}

export interface CandidatePortalReminderResult extends CandidatePortalStatus {
  emailSent: boolean;
}

export async function getCandidatePortalStatus(
  id: string,
  accessToken?: string | null,
): Promise<CandidatePortalStatus | null> {
  const json = await authFetch(`/candidate-portal/invitations/${id}/status`, accessToken, {
    method: 'GET',
    cache: 'no-store',
  });
  return json.data.data as CandidatePortalStatus | null;
}

export async function activateCandidatePortal(
  id: string,
  expiresInDays: number,
  accessToken?: string | null,
): Promise<CandidatePortalIssueResult> {
  const json = await authFetch(`/candidate-portal/invitations/${id}`, accessToken, {
    method: 'POST',
    body: JSON.stringify({ expiresInDays }),
  });
  return json.data.data as CandidatePortalIssueResult;
}

export async function extendCandidatePortal(
  id: string,
  expiresInDays: number,
  accessToken?: string | null,
  sendEmail = false,
): Promise<CandidatePortalReminderResult> {
  const json = await authFetch(`/candidate-portal/invitations/${id}/extend`, accessToken, {
    method: 'POST',
    body: JSON.stringify({ expiresInDays, sendEmail }),
  });
  return json.data.data as CandidatePortalReminderResult;
}

export async function unlockCandidatePortalForCorrections(
  id: string,
  expiresInDays: number,
  accessToken?: string | null,
): Promise<CandidatePortalIssueResult> {
  const json = await authFetch(
    `/candidate-portal/invitations/${id}/unlock-for-corrections`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({ expiresInDays }),
    },
  );
  return json.data.data as CandidatePortalIssueResult;
}

export async function sendCandidatePortalReminder(
  id: string,
  accessToken?: string | null,
): Promise<CandidatePortalReminderResult> {
  const json = await authFetch(`/candidate-portal/invitations/${id}/remind`, accessToken, {
    method: 'POST',
  });
  return json.data.data as CandidatePortalReminderResult;
}

export async function setCandidatePortalLocked(
  id: string,
  locked: boolean,
  accessToken?: string | null,
): Promise<CandidatePortalStatus> {
  const json = await authFetch(`/candidate-portal/invitations/${id}/lock`, accessToken, {
    method: 'PATCH',
    body: JSON.stringify({ locked }),
  });
  return json.data.data as CandidatePortalStatus;
}
