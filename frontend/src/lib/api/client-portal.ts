import type {
  CandidateFormConfig,
  ClientPortalAccountMethod,
  ClientPortalPermission,
  ClientPortalRolePreset,
  ClientPortalUser,
} from '@/src/types/client';
import type { VerificationDocumentSummary, VerificationInsufficiency, VerificationType } from '@/src/types/bgv';
import type { CandidateDynamicFormSubmission, CandidateReferenceCheck } from '@/src/types/candidate';
import { ApiError, authFetch } from './http';

const API_BASE = process.env.NEXT_PUBLIC_API ?? '/api/v1';
const CLIENT_PORTAL_SCOPE_KEY = 'hireverify_client_portal_scope';

export function getClientPortalScope() {
  return typeof window === 'undefined'
    ? null
    : window.sessionStorage.getItem(CLIENT_PORTAL_SCOPE_KEY);
}

export function setClientPortalScope(clientId: string | null) {
  if (typeof window === 'undefined') return;
  if (clientId) window.sessionStorage.setItem(CLIENT_PORTAL_SCOPE_KEY, clientId);
  else window.sessionStorage.removeItem(CLIENT_PORTAL_SCOPE_KEY);
}

function scopedPortalHeaders(): Record<string, string> {
  const clientId = getClientPortalScope();
  return clientId ? { 'X-Client-Portal-Client-Id': clientId } : {};
}

function scopedPortalQuery() {
  const clientId = getClientPortalScope();
  return clientId ? `?portalClientId=${encodeURIComponent(clientId)}` : '';
}

export interface PortalCandidate {
  id: string;
  candidateCode: string;
  fullName: string;
  firstName: string;
  middleName: string | null;
  lastName: string;
  email: string | null;
  phone: string | null;
  status: string;
  openInsufficiencyCount?: number;
  detailsSubmitted?: boolean;
  createdAt: string;
  subclient:
    | (Pick<PortalSubclient, 'id' | 'name' | 'clientCode'> & {
        candidateFormConfig?: CandidateFormConfig;
      })
    | null;
}

export interface PortalSubclient {
  id: string;
  parentClientId: string;
  name: string;
  clientCode: string;
  contactName: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  supportEmail: string | null;
  supportPhone: string | null;
  serviceRates: { checkType: VerificationType; rate: number }[];
  packageRate: number | null;
  status: 'ACTIVE' | 'INACTIVE';
  candidateCount: number;
  bgvCaseCount: number;
}

export interface SubclientPortalUser {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  status: 'ACTIVE' | 'INACTIVE';
  permissions: ClientPortalPermission[];
  mustChangePassword: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface PortalCandidateDetail extends PortalCandidate {
  updatedAt: string;
  dateOfBirth: string | null;
  gender: string | null;
  fatherName: string | null;
  motherName: string | null;
  maritalStatus: string | null;
  spouseName: string | null;
  childrenCount: number | null;
  candidateNotes: string | null;
  companyRemark: string | null;
  aadhaarNumber: string | null;
  panNumber: string | null;
  uanNumber: string | null;
  passportNumber: string | null;
  drivingLicenseNumber: string | null;
  voterIdNumber: string | null;
  highestQualification: string | null;
  courseName: string | null;
  institutionName: string | null;
  universityName: string | null;
  yearOfPassing: number | null;
  gradeOrPercentage: string | null;
  educationHistory: {
    id?: string;
    qualification: string | null;
    courseName: string | null;
    institutionName: string | null;
    universityName: string | null;
    yearOfPassing: string | number | null;
    gradeOrPercentage: string | null;
  }[];
  employeeId: string | null;
  employeeDesignation: string | null;
  employeeDepartment: string | null;
  employmentType: string | null;
  joiningDate: string | null;
  workLocation: string | null;
  currentEmployer: string | null;
  employerHrName: string | null;
  employerHrPhone: string | null;
  employerHrEmail: string | null;
  addressVerificationLocations: ('current' | 'permanent')[];
  employmentHistory: {
    isCurrent: boolean;
    isFresher?: boolean;
    employerName: string | null;
    employeeId: string | null;
    designation: string | null;
    department: string | null;
    employmentType: string | null;
    startDate: string | null;
    endDate: string | null;
    workLocation: string | null;
    employerHrName: string | null;
    employerHrPhone: string | null;
    employerHrEmail: string | null;
  }[];
  currentAddress: string | null;
  permanentAddress: string | null;
  addressDetails: Record<string, unknown> | null;
  referenceChecks: CandidateReferenceCheck[];
  policeVerificationHistory: Record<string, unknown>[];
  documents: {
    id: string;
    documentType: string;
    documentCategory?: 'EMPLOYMENT' | 'ADDRESS' | 'EDUCATION' | null;
    documentNumber: string | null;
    documentRequirementCode: string | null;
    fileName: string;
    fileUrl: string;
    verificationStatus: string;
    uploadedAt: string;
  }[];
  bgvCases: PortalCase[];
  candidateDynamicForm: CandidateDynamicFormSubmission | null;
  portalInvitation: {
    activatedAt: string | null;
    lastSentAt: string | null;
    expiresAt: string;
    revokedAt: string | null;
    reminderCount: number;
  } | null;
  intakeProgress: {
    pending: { key: string; label: string; type: string }[];
    pendingCount: number;
    profileComplete: boolean;
  };
  client?: { candidateFormConfig: CandidateFormConfig };
}

export interface PortalCandidateAccess {
  activatedAt: string | null;
  lastSentAt: string | null;
  expiresAt: string;
  revokedAt: string | null;
  reminderCount: number;
  lastRemindedAt: string | null;
  url: string | null;
}

export interface PortalCase {
  id: string;
  caseNumber: string;
  status: string;
  overallResult: string | null;
  verificationStatuses: string[];
  openInsufficiencyCount?: number;
  verificationChecks?: { type: string; label?: string | null; status: string }[];
  initiatedAt: string | null;
  completedAt: string | null;
  slaTargetBusinessDays?: number | null;
  slaDueAt?: string | null;
  slaPausedAt?: string | null;
  createdAt: string;
  updatedAt?: string;
  candidate: {
    id: string;
    fullName: string;
    firstName: string;
    middleName: string | null;
    lastName: string;
    candidateCode: string;
    email?: string | null;
    phone?: string | null;
    gender?: string | null;
    dateOfBirth?: string | null;
    fatherName?: string | null;
    motherName?: string | null;
    maritalStatus?: string | null;
    spouseName?: string | null;
    childrenCount?: number | null;
    employeeId?: string | null;
    currentEmployer?: string | null;
    employeeDesignation?: string | null;
    joiningDate?: string | null;
    highestQualification?: string | null;
    courseName?: string | null;
    institutionName?: string | null;
    universityName?: string | null;
    yearOfPassing?: number | null;
    currentAddress?: string | null;
    permanentAddress?: string | null;
    aadhaarNumber?: string | null;
    panNumber?: string | null;
    uanNumber?: string | null;
  };
}

export interface PortalCaseDetail extends PortalCase {
  updatedAt: string;
  remarks: string | null;
  statusEvents: {
    eventType: string;
    metadata: Record<string, unknown> | null;
    createdAt: string;
  }[];
  checks: {
    id: string;
    type: string;
    label: string;
    status: string;
    result: string | null;
    startedAt: string | null;
    completedAt: string | null;
    remarks: string | null;
    details: {
      fields: { label: string; value: string }[];
      records: { fields: { label: string; value: string }[] }[];
    };
    documents: VerificationDocumentSummary[];
    insufficiencies: VerificationInsufficiency[];
  }[];
}

export interface PortalReport {
  id: string;
  caseNumber: string;
  completedAt: string | null;
  verificationStatuses: string[];
  reportVerificationStatus: string;
  candidate: {
    fullName: string;
    firstName: string;
    middleName: string | null;
    lastName: string;
    candidateCode: string;
  };
}

export interface PortalPage<T> {
  items: T[];
  total: number;
  totalPages: number;
}

export type PortalPageSize = 20 | 50 | 100;

export interface PortalDashboardSummary {
  period: 'monthly' | 'yearly';
  year: number;
  supportContact: { email: string | null; phone: string | null } | null;
  permissions: {
    candidates: boolean;
    cases: boolean;
    reports: boolean;
    invoices: boolean;
    subclients: boolean;
  };
  counts: {
    candidates: number | null;
    cases: number | null;
    openCases: number | null;
    casesWithOpenInsufficiencies: number | null;
    completedCases: number | null;
    reports: number | null;
    invoices: number | null;
    subclients: number | null;
  };
  analytics: {
    candidateStatusBreakdown: { status: string; count: number }[];
    caseStatusBreakdown: { status: string; count: number }[];
    caseResultBreakdown: { result: string; count: number }[];
    checkStatusBreakdown: { status: string; count: number }[];
    checkResultBreakdown: { result: string; count: number }[];
    checksByType: {
      type: string;
      total: number;
      statuses: { status: string; count: number }[];
    }[];
  };
  monthlyActivity: {
    key: string;
    month: string;
    candidates?: number;
    cases?: number;
    reports?: number;
    invoices?: number;
  }[];
  financialActivity: {
    key: string;
    label: string;
    currencies: { currency: string; invoiced: number; paid: number }[];
  }[];
  invoiceAnalytics: {
    currency: string;
    totalInvoiced: number;
    totalPaid: number;
    outstanding: number;
    overdue: number;
    invoices: number;
    overdueInvoices: number;
  }[];
  notifications: PortalNotification[];
  recentCandidates: { id: string; candidateCode: string; fullName: string; createdAt: string }[];
  recentCases: {
    id: string;
    caseNumber: string;
    status: string;
    createdAt: string;
    completedAt: string | null;
    openInsufficiencyCount: number;
    candidate: PortalCase['candidate'];
  }[];
  recentReports: {
    id: string;
    caseNumber: string;
    completedAt: string;
    candidate: PortalCase['candidate'];
  }[];
  recentInvoices: Pick<
    PortalInvoice,
    'id' | 'invoiceNumber' | 'status' | 'invoiceDate' | 'currency' | 'total'
  >[];
}

export interface PortalNotification {
  id: string;
  type: 'candidate' | 'case' | 'case_completed' | 'report' | 'invoice' | 'payment';
  title: string;
  description: string;
  createdAt: string;
  href: string;
}

export interface PortalListFilters {
  search?: string;
  status?: string;
  dateFrom?: string;
  dateTo?: string;
  subclientId?: string;
}

export interface PortalInvoice {
  id: string;
  invoiceNumber: string;
  status: string;
  invoiceDate: string;
  dueDate: string;
  currency: string;
  total: number;
  amountPaid: number;
  balanceDue: number;
  payments: {
    id: string;
    amount: number;
    paymentDate: string;
    method: string | null;
  }[];
  activity: { id: string; action: string; createdAt: string }[];
}

export type ClientRequestStatus = 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED';
export type ClientRequestCategory =
  'ACCOUNT' | 'CANDIDATE' | 'CASE' | 'REPORT' | 'INVOICE' | 'TECHNICAL_SUPPORT' | 'OTHER';

export interface ClientRequest {
  id: string;
  clientId: string;
  client: { id: string; name: string; clientCode: string };
  category: ClientRequestCategory;
  subject: string;
  description: string;
  status: ClientRequestStatus;
  adminResponse: string | null;
  respondedAt: string | null;
  respondedBy: { id: string; firstName: string; lastName: string } | null;
  submittedBy: { id: string; firstName: string; lastName: string; email: string } | null;
  createdAt: string;
  updatedAt: string;
}

export interface ClientRequestPage {
  items: ClientRequest[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

export class ClientPortalApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
    this.name = 'ClientPortalApiError';
  }
}

async function requestClientRequests<T>(
  path: string,
  token: string | null,
  init: RequestInit = {},
): Promise<T> {
  try {
    const body = await authFetch(`/client-requests${path}`, token, init);
    return body?.data as T;
  } catch (error) {
    if (error instanceof ApiError) {
      throw new ClientPortalApiError(error.message, error.status);
    }
    throw error;
  }
}

export async function listClientRequests(
  token: string | null,
  filters: { page?: number; status?: string; search?: string } = {},
): Promise<ClientRequestPage> {
  const query = new URLSearchParams({ page: String(filters.page ?? 1), limit: '20' });
  if (filters.status) query.set('status', filters.status);
  if (filters.search) query.set('search', filters.search);
  return requestClientRequests<ClientRequestPage>(`?${query.toString()}`, token);
}

export async function createClientRequest(
  payload: Pick<ClientRequest, 'category' | 'subject' | 'description'>,
  token: string | null,
): Promise<ClientRequest> {
  return requestClientRequests<ClientRequest>('', token, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateClientRequest(
  id: string,
  payload: { status?: ClientRequestStatus; adminResponse?: string },
  token: string | null,
): Promise<ClientRequest> {
  return requestClientRequests<ClientRequest>(`/${id}`, token, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

async function request<T>(path: string, token: string | null, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API_BASE}/client-portal${path}`, {
    ...init,
    headers: {
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...scopedPortalHeaders(),
      ...Object.fromEntries(new Headers(init.headers).entries()),
    },
  });
  const body = await response.json().catch(() => null);
  if (!response.ok || body?.success === false) {
    const message =
      typeof body?.message === 'string'
        ? body.message
        : (body?.message?.message ?? `Request failed (${response.status})`);
    throw new ClientPortalApiError(message, response.status);
  }
  return body?.data as T;
}

async function list<T>(
  path: string,
  page: number,
  token: string | null,
  filters: PortalListFilters = {},
  pageSize: PortalPageSize = 20,
): Promise<PortalPage<T>> {
  const query = new URLSearchParams({ page: String(page), limit: String(pageSize) });
  Object.entries(filters).forEach(([key, value]) => {
    if (value) query.set(key, value);
  });
  const result = await request<{ data: T[]; meta?: { total?: number; totalPages?: number } }>(
    `${path}?${query.toString()}`,
    token,
  );
  return {
    items: result.data,
    total: result.meta?.total ?? result.data.length,
    totalPages: result.meta?.totalPages ?? 1,
  };
}

export async function getPortalDashboard(
  token: string | null,
  period: 'monthly' | 'yearly' = 'monthly',
  year = new Date().getFullYear(),
): Promise<PortalDashboardSummary> {
  const query = new URLSearchParams({ period, year: String(year) });
  const result = await request<{ data: PortalDashboardSummary }>(
    `/dashboard?${query.toString()}`,
    token,
  );
  return result.data;
}

export async function getPortalNotifications(token: string | null): Promise<PortalNotification[]> {
  const result = await request<{ data: PortalNotification[] }>('/notifications', token);
  return result.data;
}

export const listPortalCandidates = (
  page: number,
  token: string | null,
  filters?: PortalListFilters,
  pageSize?: PortalPageSize,
) => list<PortalCandidate>('/candidates', page, token, filters, pageSize);

export async function getPortalCandidateFormConfig(
  token: string | null,
): Promise<CandidateFormConfig> {
  const result = await request<{ data: CandidateFormConfig }>('/candidate-form-config', token);
  return result.data;
}

export async function listPortalSubclients(token: string | null): Promise<PortalSubclient[]> {
  const result = await request<{ data: PortalSubclient[] }>('/subclients', token);
  return result.data;
}

export async function listClientPortalUsers(token: string | null): Promise<ClientPortalUser[]> {
  const result = await request<{ data: ClientPortalUser[] }>('/portal-users', token);
  return result.data;
}

export async function listClientPortalRoles(
  token: string | null,
): Promise<ClientPortalRolePreset[]> {
  const result = await request<{ data: ClientPortalRolePreset[] }>('/portal-roles', token);
  return result.data;
}

export async function inviteClientPortalUser(
  payload: {
    firstName: string;
    lastName: string;
    email: string;
    permissions: ClientPortalPermission[];
    accountMethod: ClientPortalAccountMethod;
    password?: string;
  },
  token: string | null,
): Promise<ClientPortalUser> {
  const result = await request<{ data: ClientPortalUser }>('/portal-users', token, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return result.data;
}

export async function updateClientPortalUser(
  userId: string,
  payload: {
    permissions?: ClientPortalPermission[];
    password?: string;
    status?: 'ACTIVE' | 'INACTIVE';
  },
  token: string | null,
): Promise<ClientPortalUser> {
  const result = await request<{ data: ClientPortalUser }>(`/portal-users/${userId}`, token, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
  return result.data;
}

export async function deleteClientPortalUser(
  userId: string,
  token: string | null,
): Promise<void> {
  await request<{ data: { message: string } }>(`/portal-users/${userId}`, token, {
    method: 'DELETE',
  });
}

export async function createPortalSubclient(
  payload: Pick<PortalSubclient, 'name' | 'clientCode' | 'serviceRates' | 'packageRate'> &
    Partial<Pick<PortalSubclient, 'contactName' | 'contactEmail' | 'contactPhone'>>,
  token: string | null,
): Promise<PortalSubclient> {
  const result = await request<{ data: PortalSubclient }>('/subclients', token, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return result.data;
}

export async function updatePortalSubclient(
  id: string,
  payload: Pick<
    PortalSubclient,
    'name' | 'clientCode' | 'serviceRates' | 'packageRate' | 'status'
  > &
    Partial<Pick<PortalSubclient, 'contactName' | 'contactEmail' | 'contactPhone'>>,
  token: string | null,
): Promise<PortalSubclient> {
  const result = await request<{ data: PortalSubclient }>(`/subclients/${id}`, token, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
  return result.data;
}

export async function listSubclientPortalUsers(
  subclientId: string,
  token: string | null,
): Promise<SubclientPortalUser[]> {
  const result = await request<{ data: SubclientPortalUser[] }>(
    `/subclients/${subclientId}/users`,
    token,
  );
  return result.data;
}

export async function inviteSubclientPortalUser(
  subclientId: string,
  payload: {
    firstName: string;
    lastName: string;
    email: string;
    accountMethod: 'INVITATION' | 'PASSWORD';
    password?: string;
  },
  token: string | null,
): Promise<SubclientPortalUser> {
  const result = await request<{ data: SubclientPortalUser }>(
    `/subclients/${subclientId}/users`,
    token,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  );
  return result.data;
}

export async function updateSubclientPortalUser(
  subclientId: string,
  userId: string,
  status: 'ACTIVE' | 'INACTIVE',
  token: string | null,
): Promise<SubclientPortalUser> {
  const result = await request<{ data: SubclientPortalUser }>(
    `/subclients/${subclientId}/users/${userId}`,
    token,
    {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    },
  );
  return result.data;
}

export async function getPortalCandidate(
  id: string,
  token: string | null,
): Promise<PortalCandidateDetail> {
  const result = await request<{ data: PortalCandidateDetail }>(`/candidates/${id}`, token);
  return result.data;
}

export async function downloadPortalCandidatePdf(id: string, token: string | null): Promise<Blob> {
  const response = await fetch(
    `${API_BASE}/client-portal/candidates/${id}/form-pdf${scopedPortalQuery()}`,
    {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    },
  );
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const message =
      typeof body?.message === 'string'
        ? body.message
        : (body?.message?.message ?? `Could not download candidate PDF (${response.status})`);
    throw new ClientPortalApiError(message, response.status);
  }
  return response.blob();
}

export async function invitePortalCandidate(
  id: string,
  token: string | null,
): Promise<{ emailSent: boolean; url: string | null; expiresAt: string }> {
  const result = await request<{
    data: { emailSent: boolean; url: string | null; expiresAt: string };
  }>(`/candidates/${id}/invitation`, token, {
    method: 'POST',
    body: JSON.stringify({}),
  });
  return result.data;
}

export async function getPortalCandidateAccess(
  id: string,
  token: string | null,
): Promise<PortalCandidateAccess | null> {
  const result = await request<{ data: PortalCandidateAccess | null }>(
    `/candidates/${id}/portal-access`,
    token,
  );
  return result.data;
}

export async function remindPortalCandidate(
  id: string,
  token: string | null,
): Promise<{ emailSent: boolean; lastSentAt: string | null }> {
  const result = await request<{ data: { emailSent: boolean; lastSentAt: string | null } }>(
    `/candidates/${id}/invitation/remind`,
    token,
    { method: 'POST' },
  );
  return result.data;
}

export async function setPortalCandidateAccess(
  id: string,
  locked: boolean,
  token: string | null,
): Promise<PortalCandidateAccess> {
  const result = await request<{ data: PortalCandidateAccess }>(
    `/candidates/${id}/portal-access`,
    token,
    { method: 'PATCH', body: JSON.stringify({ locked }) },
  );
  return result.data;
}

export const listPortalCases = (
  page: number,
  token: string | null,
  filters?: PortalListFilters,
  pageSize?: PortalPageSize,
) => list<PortalCase>('/cases', page, token, filters, pageSize);

export async function getPortalCase(id: string, token: string | null): Promise<PortalCaseDetail> {
  const result = await request<{ data: PortalCaseDetail }>(`/cases/${id}`, token);
  return result.data;
}

export async function replyToPortalInsufficiency(
  caseId: string,
  verificationId: string,
  insufficiencyId: string,
  message: string,
  files: File[],
  token: string | null,
): Promise<void> {
  const form = new FormData();
  form.append('message', message);
  files.forEach((file) => form.append('files', file));
  const response = await fetch(
    `${API_BASE}/client-portal/cases/${caseId}/checks/${verificationId}/insufficiencies/${insufficiencyId}/replies${scopedPortalQuery()}`,
    {
      method: 'POST',
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...scopedPortalHeaders(),
      },
      body: form,
    },
  );
  const body = await response.json().catch(() => null);
  if (!response.ok || body?.success === false) {
    const messageText =
      typeof body?.message === 'string'
        ? body.message
        : (body?.message?.message ?? `Request failed (${response.status})`);
    throw new ClientPortalApiError(messageText, response.status);
  }
}

export const listPortalReports = (
  page: number,
  token: string | null,
  filters?: PortalListFilters,
  pageSize?: PortalPageSize,
) => list<PortalReport>('/reports', page, token, filters, pageSize);

export const listPortalInvoices = (
  page: number,
  token: string | null,
  filters?: PortalListFilters,
) => list<PortalInvoice>('/invoices', page, token, filters);

export async function downloadPortalInvoice(id: string, token: string | null): Promise<Blob> {
  const response = await fetch(
    `${API_BASE}/client-portal/invoices/${id}/pdf${scopedPortalQuery()}`,
    {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    },
  );
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const message =
      typeof body?.message === 'string'
        ? body.message
        : (body?.message?.message ?? `Could not download invoice (${response.status})`);
    throw new ClientPortalApiError(message, response.status);
  }
  return response.blob();
}

export async function savePortalCandidate(
  payload: Record<string, string | number | null>,
  token: string | null,
  id?: string,
): Promise<PortalCandidate> {
  const result = await request<{ data: PortalCandidate }>(
    id ? `/candidates/${id}` : '/candidates',
    token,
    { method: id ? 'PUT' : 'POST', body: JSON.stringify(payload) },
  );
  return result.data;
}

export async function downloadPortalReport(id: string, token: string | null): Promise<Blob> {
  const response = await fetch(
    `${API_BASE}/client-portal/reports/${id}/download${scopedPortalQuery()}`,
    {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    },
  );
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const message =
      typeof body?.message === 'string'
        ? body.message
        : (body?.message?.message ?? `Could not download report (${response.status})`);
    throw new ClientPortalApiError(message, response.status);
  }
  return response.blob();
}

export function hasPortalPermission(
  permissions: string[],
  permission: ClientPortalPermission,
  companyAdmin = false,
): boolean {
  return companyAdmin || permissions.includes(permission);
}
