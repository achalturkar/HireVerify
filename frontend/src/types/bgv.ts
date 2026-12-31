export type BGVCaseStatus =
  'DRAFT' | 'INITIATED' | 'CONSENT_PENDING' | 'IN_PROGRESS' | 'UNDER_REVIEW' | 'COMPLETED' | 'ON_HOLD' | 'CANCELLED';
export type BGVOverallResult =
  'PENDING' | 'CLEAR' | 'MINOR_DISCREPANCY' | 'MAJOR_DISCREPANCY' | 'UNABLE_TO_VERIFY' | 'REQUIRES_REVIEW';
export type VerificationType = string;
export type VerificationProvider = 'SUREPASS' | 'VERIFYALL' | 'MANUAL' | 'INTERNAL';
export type VerificationStatus =
  'PENDING' | 'QUEUED' | 'IN_PROGRESS' | 'COMPLETED' | 'FAILED' | 'RETRYING' | 'CANCELLED';
export type VerificationResult =
  | 'PENDING'
  | 'VERIFIED'
  | 'NOT_VERIFIED'
  | 'MATCH'
  | 'MISMATCH'
  | 'NO_RECORD_FOUND'
  | 'RECORD_FOUND'
  | 'REQUIRES_REVIEW'
  | 'UNABLE_TO_VERIFY';

export interface VerificationCheckType {
  type: VerificationType;
  label: string;
  description?: string | null;
  defaultProvider: VerificationProvider;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export type CandidateDynamicFieldType =
  | 'text'
  | 'textarea'
  | 'email'
  | 'phone'
  | 'number'
  | 'date'
  | 'select'
  | 'checkbox'
  | 'gps';

export interface CandidateDynamicField {
  key: string;
  label: string;
  type: CandidateDynamicFieldType;
  required: boolean;
  enabled?: boolean;
  placeholder?: string;
  options?: string[];
  visibleWhen?: { field: string; equals: string | number | boolean };
}

export interface CandidateDynamicDocument {
  code: string;
  label: string;
  required: boolean;
  enabled?: boolean;
  acceptedTypes: ('PDF' | 'DOC' | 'DOCX' | 'JPG' | 'PNG')[];
  maxFileSizeMb?: number;
  instructions?: string;
  visibleWhen?: { field: string; equals: string | number | boolean };
}

export interface CandidateDynamicSection {
  id: string;
  label: string;
  enabled?: boolean;
  repeatable?: boolean;
  minItems?: number;
  maxItems?: number;
  fields: CandidateDynamicField[];
  documents?: CandidateDynamicDocument[];
}

export interface CandidateFormDefinition {
  description?: string;
  sections: CandidateDynamicSection[];
}

export interface VerificationFormTemplate {
  id: string;
  checkType: VerificationType;
  code: string;
  name: string;
  description?: string | null;
  isActive: boolean;
  versions: {
    id: string;
    version: number;
    status: 'DRAFT' | 'PUBLISHED';
    definition: CandidateFormDefinition;
    publishedAt?: string | null;
  }[];
}

export interface VerificationDocumentSummary {
  id: string;
  fileName: string;
  fileUrl: string;
  documentType: string;
  mimeType?: string | null;
  uploadedAt: string;
}

export interface VerificationInsufficiencyReply {
  id: string;
  message: string;
  authorName: string;
  createdAt: string;
  documents: VerificationDocumentSummary[];
  reviewStatus: 'PENDING_REVIEW' | 'ACCEPTED' | 'REJECTED';
  reviewReason: string | null;
  reviewedByName: string | null;
  reviewedAt: string | null;
}

export interface VerificationInsufficiency {
  id: string;
  provided: string;
  needed: string;
  authorName: string;
  createdAt: string;
  status: 'OPEN' | 'RESOLVED';
  resolvedAt: string | null;
  resolvedByName: string | null;
  replies: VerificationInsufficiencyReply[];
  documents: VerificationDocumentSummary[];
}

export interface VerificationCheck {
  id: string;
  caseId: string;
  type: VerificationType;
  checkType?: Pick<VerificationCheckType, 'label'>;
  provider: VerificationProvider;
  status: VerificationStatus;
  result: VerificationResult;
  priority: number;
  inputData?: unknown;
  resultData?: unknown;
  rawResponse?: unknown;
  failureReason?: string | null;
  remarks?: string | null;
  startedAt?: string | null;
  completedAt?: string | null;
  retryCount: number;
  isLocked?: boolean;
  lockedAt?: string | null;
  documents?: {
    id: string;
    fileName: string;
    fileUrl: string;
    documentType: string;
    mimeType?: string | null;
    uploadedAt: string;
    employmentEntryId?: string | null;
  }[];
  insufficiencies?: VerificationInsufficiency[];
  case?: {
    id: string;
    candidateId: string;
    caseNumber?: string;
    companyId?: string;
  };
}

export interface BGVCase {
  id: string;
  companyId: string;
  clientId: string;
  candidateId: string;
  caseNumber: string;
  clientReference?: string | null;
  packageName?: string | null;
  status: BGVCaseStatus;
  overallResult: BGVOverallResult;
  initiatedAt?: string | null;
  completedAt?: string | null;
  slaTargetBusinessDays?: number | null;
  slaDueAt?: string | null;
  slaPausedAt?: string | null;
  remarks?: string | null;
  createdAt: string;
  updatedAt: string;
  candidate?: {
    id: string;
    candidateCode: string;
    fullName?: string;
    firstName: string;
    middleName?: string | null;
    lastName: string;
    email: string;
    phone?: string | null;
    gender?: string | null;
    dateOfBirth?: string | null;
    currentAddress?: string | null;
    permanentAddress?: string | null;
    documents?: {
      id: string;
      documentType: string;
      fileName: string;
      fileUrl: string;
      verificationStatus: string;
      uploadedAt: string;
    }[];
  };
  client?: { id: string; name: string; clientCode: string };
  subclient?: { id: string; name: string; clientCode: string } | null;
  checks?: VerificationCheck[];
  verificationChecks?: {
    type: VerificationType;
    label?: string | null;
    status: VerificationStatus;
  }[];
  verificationStatuses?: VerificationStatus[];
  reportVerificationStatus?: string;
  openInsufficiencyCount?: number;
  consents?: {
    consentType: string;
    consentGiven: boolean;
    revokedAt: string | null;
    consentedAt?: string | null;
    createdAt?: string;
    consentVersion?: string | null;
    consentText?: string | null;
  }[];
  events?: {
    id: string;
    eventType: string;
    status?: string | null;
    message?: string | null;
    metadata?: Record<string, unknown> | null;
    createdAt: string;
  }[];
  _count?: { checks: number };
}

export interface CreateBGVCasePayload {
  clientId: string;
  candidateId: string;
  status?: Extract<BGVCaseStatus, 'DRAFT' | 'INITIATED'>;
  clientReference?: string;
  packageName?: string;
  remarks?: string;
  checks?: {
    type: VerificationType;
    provider?: VerificationProvider;
    priority?: number;
  }[];
}
