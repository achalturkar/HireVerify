import type {
  BGVCase,
  BGVCaseStatus,
  BGVOverallResult,
  CandidateFormDefinition,
  CreateBGVCasePayload,
  VerificationCheck,
  VerificationCheckType,
  VerificationFormTemplate,
  VerificationInsufficiency,
  VerificationProvider,
  VerificationResult,
  VerificationStatus,
  VerificationType,
} from '@/src/types/bgv';
import type { PaginationMeta } from '@/src/types/user';

const API_BASE = process.env.NEXT_PUBLIC_API ?? '/api/v1';
export const API_ORIGIN = API_BASE.startsWith('http') ? new URL(API_BASE).origin : '';
export const resolveFileUrl = (fileUrl: string) =>
  /^(https?:|blob:|data:)/i.test(fileUrl) ? fileUrl : `${API_ORIGIN}${fileUrl}`;

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export interface CompanyVerifier {
  id: string;
  companyId: string;
  name: string;
  hrName: string | null;
  contactEmail: string | null;
  designation: string | null;
  isActive: boolean;
}
export interface CompanyVerificationMode {
  id: string;
  companyId: string;
  name: string;
  isActive: boolean;
}
export interface CompanyInsufficiency extends VerificationInsufficiency {
  case: { id: string; caseNumber: string; status: BGVCaseStatus };
  candidate: { id: string; fullName: string; candidateCode: string };
  check: {
    id: string;
    type: VerificationType;
    label: string;
    status: VerificationStatus;
    isLocked: boolean;
  } | null;
}

async function request<T>(
  path: string,
  token: string | null | undefined,
  init?: RequestInit,
): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init?.headers ?? {}),
    },
  });
  const body = await response.json().catch(() => null);
  if (!response.ok || body?.success === false)
    throw new ApiError(
      typeof body?.message === 'string'
        ? body.message
        : (body?.message?.message ?? `Request failed (${response.status})`),
      response.status,
    );
  return body.data;
}

function query(params: Record<string, string | number | undefined>) {
  const values = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== '') values.set(key, String(value));
  });
  const text = values.toString();
  return text ? `?${text}` : '';
}

export async function listBGVCases(
  params: {
    page: number;
    limit: number;
    search?: string;
    companyId?: string;
    clientId?: string;
    subclientId?: string;
    candidateId?: string;
    status?: BGVCaseStatus | '';
    overallResult?: BGVOverallResult | '';
    initiatedFrom?: string;
    initiatedTo?: string;
    completedFrom?: string;
    completedTo?: string;
    sortBy?: 'caseNumber' | 'status' | 'overallResult' | 'createdAt' | 'updatedAt';
    sortOrder?: 'asc' | 'desc';
  },
  token: string | null,
): Promise<{ items: BGVCase[]; meta: PaginationMeta }> {
  const data = await request<{ data: BGVCase[]; meta: PaginationMeta }>(
    `/bgv/cases${query(params)}`,
    token,
  );
  return { items: data.data, meta: data.meta };
}

export async function exportBGVCases(
  params: {
    search?: string;
    clientId?: string;
    subclientId?: string;
    candidateId?: string;
    status?: BGVCaseStatus | '';
    overallResult?: BGVOverallResult | '';
    initiatedFrom?: string;
    initiatedTo?: string;
  },
  token: string | null,
): Promise<Blob> {
  const response = await fetch(`${API_BASE}/bgv/cases/export${query(params)}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!response.ok) throw new ApiError('Could not export BGV cases', response.status);
  return response.blob();
}

export async function getBGVCase(id: string, token: string | null): Promise<BGVCase> {
  const data = await request<{ data: BGVCase }>(`/bgv/cases/${id}`, token);
  return data.data;
}
export async function createBGVCase(
  payload: CreateBGVCasePayload,
  token: string | null,
): Promise<BGVCase> {
  const data = await request<{ data: BGVCase }>('/bgv/cases', token, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return data.data;
}
export async function deleteBGVCase(id: string, token: string | null): Promise<void> {
  await request(`/bgv/cases/${id}`, token, { method: 'DELETE' });
}
export async function transitionBGVCase(
  id: string,
  status: BGVCaseStatus,
  remarks: string | undefined,
  token: string | null,
): Promise<BGVCase> {
  const data = await request<{ data: BGVCase }>(`/bgv/cases/${id}/status`, token, {
    method: 'PATCH',
    body: JSON.stringify({ status, remarks }),
  });
  return data.data;
}

export async function listVerifications(
  caseId: string | undefined,
  token: string | null,
  type?: VerificationType,
  status?: VerificationStatus,
): Promise<VerificationCheck[]> {
  const data = await request<{ data: VerificationCheck[] }>(
    `/bgv/verifications${query({ caseId, type, status })}`,
    token,
  );
  return data.data;
}
export async function listCompanyInsufficiencies(
  params: {
    page: number;
    limit?: number;
    search?: string;
    status?: 'OPEN' | 'RESOLVED' | 'ALL';
    caseId?: string;
  },
  token: string | null,
): Promise<{ items: CompanyInsufficiency[]; meta: PaginationMeta }> {
  const data = await request<{ data: CompanyInsufficiency[]; meta: PaginationMeta }>(
    `/bgv/verifications/insufficiencies${query(params)}`,
    token,
  );
  return { items: data.data, meta: data.meta };
}
export async function listVerificationCheckTypes(
  token: string | null,
  includeInactive = false,
): Promise<VerificationCheckType[]> {
  const response = await request<{ data: VerificationCheckType[] }>(
    `/platform/verification-checks${query({ includeInactive: includeInactive ? 'true' : undefined })}`,
    token,
  );
  return response.data;
}
export async function createVerificationCheckType(
  payload: { label: string; description?: string },
  token: string | null,
): Promise<VerificationCheckType> {
  const response = await request<{ data: VerificationCheckType }>(
    '/platform/verification-checks',
    token,
    { method: 'POST', body: JSON.stringify(payload) },
  );
  return response.data;
}
export async function updateVerificationCheckType(
  type: VerificationType,
  payload: { label?: string; description?: string | null; isActive?: boolean },
  token: string | null,
): Promise<VerificationCheckType> {
  const response = await request<{ data: VerificationCheckType }>(
    `/platform/verification-checks/${encodeURIComponent(type)}`,
    token,
    { method: 'PATCH', body: JSON.stringify(payload) },
  );
  return response.data;
}

export async function listVerificationForms(
  type: VerificationType,
  token: string | null,
  includeDraft = false,
): Promise<VerificationFormTemplate[]> {
  const response = await request<{ data: VerificationFormTemplate[] }>(
    `/platform/verification-checks/${encodeURIComponent(type)}/forms${query({
      includeDraft: includeDraft ? 'true' : undefined,
    })}`,
    token,
  );
  return response.data;
}

export async function listCandidateFormCatalog(
  token: string | null,
): Promise<VerificationFormTemplate[]> {
  const response = await request<{ data: VerificationFormTemplate[] }>(
    '/platform/verification-checks/forms/catalog',
    token,
  );
  return response.data;
}

export async function createVerificationForm(
  type: VerificationType,
  payload: {
    code: string;
    name: string;
    description?: string;
    definition: CandidateFormDefinition;
  },
  token: string | null,
): Promise<VerificationFormTemplate> {
  const response = await request<{ data: VerificationFormTemplate }>(
    `/platform/verification-checks/${encodeURIComponent(type)}/forms`,
    token,
    { method: 'POST', body: JSON.stringify(payload) },
  );
  return response.data;
}

export async function saveVerificationFormDraft(
  type: VerificationType,
  templateId: string,
  payload: {
    name: string;
    description?: string;
    definition: CandidateFormDefinition;
  },
  token: string | null,
): Promise<VerificationFormTemplate> {
  const response = await request<{ data: VerificationFormTemplate }>(
    `/platform/verification-checks/${encodeURIComponent(type)}/forms/${templateId}/draft`,
    token,
    { method: 'PUT', body: JSON.stringify(payload) },
  );
  return response.data;
}

export async function publishVerificationForm(
  type: VerificationType,
  templateId: string,
  token: string | null,
): Promise<void> {
  await request(
    `/platform/verification-checks/${encodeURIComponent(type)}/forms/${templateId}/publish`,
    token,
    { method: 'POST', body: JSON.stringify({}) },
  );
}
export async function listCompanyVerifiers(
  token: string | null,
  includeInactive = false,
): Promise<CompanyVerifier[]> {
  const response = await request<{ data: CompanyVerifier[] }>(
    `/bgv/verifiers${query({ includeInactive: includeInactive ? 'true' : undefined })}`,
    token,
  );
  return response.data;
}
export async function createCompanyVerifier(
  payload: { name: string; hrName?: string; contactEmail?: string; designation?: string },
  token: string | null,
): Promise<CompanyVerifier> {
  const response = await request<{ data: CompanyVerifier }>('/bgv/verifiers', token, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return response.data;
}
export async function updateCompanyVerifier(
  id: string,
  payload: {
    name?: string;
    hrName?: string | null;
    contactEmail?: string | null;
    designation?: string | null;
    isActive?: boolean;
  },
  token: string | null,
): Promise<CompanyVerifier> {
  const response = await request<{ data: CompanyVerifier }>(`/bgv/verifiers/${id}`, token, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
  return response.data;
}
export async function listCompanyVerificationModes(
  token: string | null,
  includeInactive = false,
): Promise<CompanyVerificationMode[]> {
  const response = await request<{ data: CompanyVerificationMode[] }>(
    `/bgv/verification-modes${query({ includeInactive: includeInactive ? 'true' : undefined })}`,
    token,
  );
  return response.data;
}
export async function createCompanyVerificationMode(
  name: string,
  token: string | null,
): Promise<CompanyVerificationMode> {
  const response = await request<{ data: CompanyVerificationMode }>(
    '/bgv/verification-modes',
    token,
    { method: 'POST', body: JSON.stringify({ name }) },
  );
  return response.data;
}
export async function updateCompanyVerificationMode(
  id: string,
  payload: { name?: string; isActive?: boolean },
  token: string | null,
): Promise<CompanyVerificationMode> {
  const response = await request<{ data: CompanyVerificationMode }>(
    `/bgv/verification-modes/${id}`,
    token,
    { method: 'PATCH', body: JSON.stringify(payload) },
  );
  return response.data;
}
export async function retryVerification(
  id: string,
  token: string | null,
): Promise<VerificationCheck> {
  const data = await request<{ data: VerificationCheck }>(`/bgv/verifications/${id}/retry`, token, {
    method: 'POST',
  });
  return data.data;
}
export async function createVerification(
  payload: {
    caseId: string;
    type: VerificationType;
    provider?: VerificationProvider;
    priority?: number;
    inputData?: Record<string, unknown>;
  },
  token: string | null,
): Promise<VerificationCheck> {
  const data = await request<{ data: VerificationCheck }>('/bgv/verifications', token, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return data.data;
}
export async function updateVerificationResult(
  id: string,
  payload: {
    status: VerificationStatus;
    result?: VerificationResult;
    resultData?: Record<string, unknown>;
    remarks?: string;
  },
  token: string | null,
): Promise<VerificationCheck> {
  const data = await request<{ data: VerificationCheck }>(`/bgv/verifications/${id}`, token, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
  return data.data;
}
export async function createVerificationInsufficiency(
  id: string,
  provided: string,
  needed: string,
  token: string | null,
): Promise<VerificationCheck> {
  const data = await request<{ data: VerificationCheck }>(
    `/bgv/verifications/${id}/insufficiencies`,
    token,
    { method: 'POST', body: JSON.stringify({ provided, needed }) },
  );
  return data.data;
}
export async function resolveVerificationInsufficiency(
  id: string,
  insufficiencyId: string,
  token: string | null,
): Promise<VerificationCheck> {
  const data = await request<{ data: VerificationCheck }>(
    `/bgv/verifications/${id}/insufficiencies/${insufficiencyId}/resolve`,
    token,
    { method: 'POST' },
  );
  return data.data;
}
export async function reviewVerificationInsufficiencyReply(
  id: string,
  insufficiencyId: string,
  replyId: string,
  decision: 'ACCEPT' | 'REJECT',
  reason: string,
  token: string | null,
): Promise<VerificationCheck> {
  const data = await request<{ data: VerificationCheck }>(
    `/bgv/verifications/${id}/insufficiencies/${insufficiencyId}/replies/${replyId}/review`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({ decision, reason }),
    },
  );
  return data.data;
}
export async function lockVerification(
  id: string,
  locked: boolean,
  token: string | null,
): Promise<VerificationCheck> {
  const data = await request<{ data: VerificationCheck }>(`/bgv/verifications/${id}/lock`, token, {
    method: 'PATCH',
    body: JSON.stringify({ locked }),
  });
  return data.data;
}
export async function uploadVerificationDocument(
  id: string,
  candidateId: string,
  file: File,
  documentType: string,
  token: string | null,
  employmentEntryId?: string,
): Promise<VerificationCheck> {
  const form = new FormData();
  form.append('file', file);
  form.append('candidateId', candidateId);
  form.append('documentType', documentType);
  if (employmentEntryId) form.append('employmentEntryId', employmentEntryId);
  const response = await fetch(`${API_BASE}/bgv/verifications/${id}/documents`, {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: form,
  });
  const body = await response.json().catch(() => null);
  if (!response.ok || body?.success === false)
    throw new ApiError(
      typeof body?.message === 'string'
        ? body.message
        : body?.message?.message || `Request failed (${response.status})`,
      response.status,
    );
  return body.data?.data ?? body.data;
}
export async function deleteVerificationDocument(
  id: string,
  documentId: string,
  token: string | null,
): Promise<VerificationCheck> {
  const data = await request<{ data: VerificationCheck }>(
    `/bgv/verifications/${id}/documents/${documentId}`,
    token,
    { method: 'DELETE' },
  );
  return data.data;
}
export async function downloadBGVReport(id: string, token: string | null): Promise<Blob> {
  const response = await fetch(`${API_BASE}/bgv/cases/${id}/report`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!response.ok) throw new ApiError('Could not generate BGV report', response.status);
  return response.blob();
}
export async function emailBGVReports(caseIds: string[], token: string | null): Promise<void> {
  await request<{ message: string }>('/bgv/cases/reports/email', token, {
    method: 'POST',
    body: JSON.stringify({ caseIds }),
  });
}
export async function executePan(
  id: string,
  pan: string,
  token: string | null,
): Promise<VerificationCheck> {
  const data = await request<{ data: VerificationCheck }>(
    `/bgv/verifications/${id}/execute-pan`,
    token,
    { method: 'POST', body: JSON.stringify({ pan }) },
  );
  return data.data;
}
export async function executeVerification(
  id: string,
  inputData: Record<string, unknown>,
  apiVersion: 'v1' | 'v2',
  token: string | null,
): Promise<VerificationCheck> {
  const data = await request<{ data: VerificationCheck }>(
    `/bgv/verifications/${id}/execute`,
    token,
    { method: 'POST', body: JSON.stringify({ inputData, apiVersion }) },
  );
  return data.data;
}
export type StandaloneVerificationType =
  'PAN' | 'UAN' | 'ADDRESS' | 'COURT' | 'POLICE_RECORD' | 'DOCUMENT';
export type StandaloneVerificationProvider = 'SUREPASS' | 'VERIFYALL';
export interface StandaloneVerificationResponse {
  result: string;
  resultData: Record<string, unknown>;
  providerRequestId: string | null;
  providerReferenceId: string | null;
  rawResponse: unknown;
  historyId?: string;
}
export interface StandaloneUanSearchHistoryItem extends StandaloneVerificationResponse {
  id: string;
  uanNumber: string;
  candidateName: string | null;
  provider: StandaloneVerificationProvider;
  apiVersion: 'v1' | 'v2';
  inputData: Record<string, unknown>;
  createdAt: string;
}
export interface StandaloneUanSearchHistory {
  items: StandaloneUanSearchHistoryItem[];
  meta: PaginationMeta;
}
export async function verifyStandalone(
  type: StandaloneVerificationType,
  inputData: Record<string, unknown>,
  apiVersion: 'v1' | 'v2',
  token: string | null,
  provider: StandaloneVerificationProvider = 'SUREPASS',
): Promise<StandaloneVerificationResponse> {
  const data = await request<{ data: StandaloneVerificationResponse }>(
    '/bgv/verifications/provider/verify',
    token,
    { method: 'POST', body: JSON.stringify({ type, inputData, apiVersion, provider }) },
  );
  return data.data;
}
export async function listStandaloneUanSearches(
  params: { page: number; limit?: number; search?: string },
  token: string | null,
): Promise<StandaloneUanSearchHistory> {
  const response = await request<{ data: StandaloneUanSearchHistory }>(
    `/bgv/verifications/provider/history${query(params)}`,
    token,
  );
  return response.data;
}
export async function downloadStandaloneUanSearchPdf(
  id: string,
  token: string | null,
): Promise<Blob> {
  const response = await fetch(`${API_BASE}/bgv/verifications/provider/history/${id}/pdf`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!response.ok) throw new ApiError('Could not download UAN verification report', response.status);
  return response.blob();
}
export async function downloadStandaloneVerificationPdf(
  type: StandaloneVerificationType,
  inputData: Record<string, unknown>,
  apiVersion: 'v1' | 'v2',
  token: string | null,
  provider: StandaloneVerificationProvider = 'SUREPASS',
  providerResponse?: StandaloneVerificationResponse,
): Promise<Blob> {
  const response = await fetch(`${API_BASE}/bgv/verifications/provider/pdf`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ type, inputData, apiVersion, provider, providerResponse }),
  });
  if (!response.ok) throw new ApiError('Could not generate verification PDF', response.status);
  return response.blob();
}
export async function downloadVerificationPdf(id: string, token: string | null): Promise<Blob> {
  const response = await fetch(`${API_BASE}/bgv/verifications/${id}/pdf`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok) throw new ApiError('Could not download verification PDF', response.status);
  return response.blob();
}

export interface UpdateBGVCaseMetaPayload {
  clientReference?: string;
  packageName?: string;
  initiatedAt?: string | null;
  completedAt?: string | null;
  remarks?: string;
}

export async function updateBGVCaseMeta(
  id: string,
  payload: UpdateBGVCaseMetaPayload,
  token: string | null,
): Promise<BGVCase> {
  const data = await request<{ data: BGVCase }>(`/bgv/cases/${id}`, token, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
  return data.data;
}

export async function updateBGVCaseChecks(
  id: string,
  checks: { type: VerificationType; provider?: VerificationProvider; priority?: number }[],
  token: string | null,
): Promise<BGVCase> {
  const data = await request<{ data: BGVCase }>(`/bgv/cases/${id}/checks`, token, {
    method: 'PATCH',
    body: JSON.stringify({ checks }),
  });
  return data.data;
}

export type {
  BGVCaseStatus,
  VerificationProvider,
  VerificationResult,
  VerificationStatus,
  VerificationType,
};
