import type { PaginationMeta } from '@/src/types/user';
import type { CandidateFormConfig } from '@/src/types/client';
import type { CandidateFormDefinition } from '@/src/types/bgv';

export type CandidateStatus =
  | 'PENDING'
  | 'INVITED'
  | 'IN_PROGRESS'
  | 'DETAILS_SUBMITTED'
  | 'VERIFICATION_IN_PROGRESS'
  | 'COMPLETED'
  | 'WITHDRAWN'
  | 'CANCELLED'
  | 'ON_HOLD';

export interface ClientRef {
  id: string;
  name: string;
}

export interface CandidateOption {
  id: string;
  fullName?: string;
  firstName: string;
  middleName?: string | null;
  lastName: string;
  email: string | null;
  status?: string;
  client?: ClientRef | null;
}

export interface CandidatePortalSummary {
  activatedAt: string;
  lastSentAt: string | null;
  expiresAt: string;
  revokedAt: string | null;
  reminderCount: number;
  lastRemindedAt: string | null;
}

export interface CandidateEmploymentRecord {
  id?: string;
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
  employerHrName?: string | null;
  employerHrPhone?: string | null;
  employerHrEmail?: string | null;
}

export interface CandidateEducationRecord {
  id?: string;
  qualification: string | null;
  courseName: string | null;
  institutionName: string | null;
  universityName: string | null;
  yearOfPassing: string | number | null;
  gradeOrPercentage: string | null;
  [key: string]: unknown;
}

export interface CandidateReferenceCheck {
  id: string;
  name: string | null;
  relationship: string | null;
  designation: string | null;
  organization: string | null;
  email: string | null;
  phone: string | null;
  workingPeriodFrom: string | null;
  workingPeriodTo: string | null;
  candidateDesignation: string | null;
  candidateDepartment: string | null;
  linkedInProfile: string | null;
}

export interface CandidateDynamicFormSubmission {
  caseId: string;
  forms: {
    checkType: string;
    templateName: string;
    formKey: string;
    definition: CandidateFormDefinition;
  }[];
  responses: Record<string, Record<string, unknown>>;
}

export interface ListCandidatesParams {
  search?: string;
  limit?: number;
  clientId?: string;
}

export interface Candidate {
  id: string;
  portalLinkExpiryDays?: number;
  companyId: string;
  clientId: string;
  subclientId?: string | null;
  client?: {
    id: string;
    name: string;
    clientCode?: string | null;
    contactEmail?: string | null;
    contactPhone?: string | null;
    supportEmail?: string | null;
    supportPhone?: string | null;
    logoUrl?: string | null;
    candidateFormConfig?: CandidateFormConfig;
  } | null;
  company?: { name: string; logoUrl?: string | null; primaryColor?: string | null } | null;
  subclient?: {
    id: string;
    name: string;
    clientCode?: string | null;
    supportEmail?: string | null;
    supportPhone?: string | null;
    serviceRates?: { checkType: string; rate: number }[];
    candidateFormConfig?: CandidateFormConfig;
  } | null;
  candidateCode: string;
  fullName: string;
  firstName: string;
  middleName: string | null;
  lastName: string;
  email: string;
  phone: string | null;
  dateOfBirth?: string | null;
  gender?: string | null;
  fatherName?: string | null;
  motherName?: string | null;
  maritalStatus?: string | null;
  spouseName?: string | null;
  childrenCount?: number | null;
  candidateNotes?: string | null;
  companyRemark?: string | null;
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
  yearOfPassing?: string | null;
  gradeOrPercentage?: string | null;
  employeeId?: string | null;
  employeeDesignation?: string | null;
  employeeDepartment?: string | null;
  employmentType?: string | null;
  joiningDate?: string | null;
  workLocation?: string | null;
  currentEmployer?: string | null;
  employerHrName?: string | null;
  employerHrPhone?: string | null;
  employerHrEmail?: string | null;
  educationHistory?: CandidateEducationRecord[];
  employmentHistory?: CandidateEmploymentRecord[];
  referenceChecks?: CandidateReferenceCheck[];
  policeVerificationHistory?: Record<string, unknown>[];
  candidateDynamicForm?: CandidateDynamicFormSubmission | null;
  currentAddress?: string | null;
  permanentAddress?: string | null;
  addressDetails?: Record<string, unknown> | null;
  addressVerificationLocations?: ('current' | 'permanent')[];
  status: CandidateStatus;
  createdById: string | null;
  updatedById: string | null;
  createdAt: string;
  updatedAt: string;
  candidateFormCheckTypes?: string[] | null;
  bgvCaseCount?: number;
  openInsufficiencyCount?: number;
  consents?: {
    consentGiven: boolean;
    consentVersion: string | null;
    consentText?: string | null;
    consentedAt: string | null;
    revokedAt: string | null;
    createdAt: string;
  }[];
  portalInvitation?: CandidatePortalSummary | null;
  intakeProgress?: {
    pending: {
      key: string;
      label: string;
      type: string;
      category?: string;
      documentType?: string;
    }[];
    pendingCount: number;
    profileComplete: boolean;
  };
}

export interface CandidateFormValues {
  clientId: string;
  subclientId?: string;
  fullName: string;
  firstName: string;
  middleName: string;
  lastName: string;
  email: string;
  phone: string;
  dateOfBirth: string;
  gender: string;
  aadhaarNumber?: string;
  panNumber?: string;
  uanNumber?: string;
  passportNumber?: string;
  drivingLicenseNumber?: string;
  voterIdNumber?: string;
  employeeId: string;
  employeeDesignation: string;
  employeeDepartment: string;
  employmentType: string;
  joiningDate: string;
  workLocation: string;
  currentEmployer: string;
  currentAddress: string;
  permanentAddress: string;
}

export type { PaginationMeta };
