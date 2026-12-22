'use client';

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { useParams } from 'next/navigation';
import Image from 'next/image';
import {
  AlertCircle,
  BriefcaseBusiness,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileCheck,
  FileText,
  GraduationCap,
  Hash,
  LayoutDashboard,
  Loader2,
  Lock,
  Mail,
  MapPin,
  Paperclip,
  Phone,
  Plus,
  ShieldCheck,
  Trash2,
  Upload,
  UserRound,
  Users,
  XCircle,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import api from '@/services/api';
import DateInput from '@/src/components/DateInput';
import CandidateDocumentUpload from '@/src/components/candidate-portal/CandidateDocumentUpload';
import CandidateFormTemplateUpload from '@/src/components/candidate-portal/CandidateFormTemplateUpload';
import { formatCandidateName, splitCandidateName } from '@/src/lib/candidate-name';
import { resolveLogoUrl } from '@/src/lib/logo';
import { candidateDocumentStatusLabel } from '@/src/lib/candidate-document-status';
import {
  candidateDynamicDocumentLabel,
  candidateDocumentTypeLabel,
  getCandidateAccessibleCustomForms,
  getDisplayableCustomForms,
  isCandidateFormCategoryRequested,
} from '@/src/lib/candidate-portal-forms';
import {
  CANDIDATE_ADDRESS_DOCUMENT_TYPES,
  CANDIDATE_EDUCATION_DOCUMENT_TYPES,
  CANDIDATE_EMPLOYMENT_DOCUMENT_TYPES,
  CANDIDATE_REFERENCE_FIELDS,
  DEFAULT_EDUCATION_FIELD_OPTIONS,
  DEFAULT_CANDIDATE_FORM_CONFIG,
} from '@/src/types/client';
import type {
  CandidateCustomForm,
  CandidateEducationFieldKey,
  CandidateFormConfig,
  CandidateFormRequiredFieldKey,
  CandidateIdentityFieldKey,
} from '@/src/types/client';
import type {
  CandidateDynamicDocument,
  CandidateDynamicField,
  CandidateDynamicSection,
  CandidateFormDefinition,
} from '@/src/types/bgv';

/* ------------------------------------------------------------------ */
/* Types                                                               */
/* ------------------------------------------------------------------ */
type PortalDocument = {
  id: string;
  documentType: string;
  documentCategory?: 'EMPLOYMENT' | 'ADDRESS' | 'EDUCATION' | null;
  documentNumber?: string | null;
  fileName: string;
  fileUrl?: string;
  verificationStatus: string;
  uploadedAt: string;
  caseId?: string | null;
  documentRequirementCode?: string | null;
};

type EmploymentRecord = {
  id: string;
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
  [key: string]: unknown;
};
type DynamicPoliceRecord = {
  id: string;
  [key: string]: unknown;
};
type DynamicEmploymentRecord = {
  id: string;
  isCurrent: boolean;
  isFresher?: boolean;
  [key: string]: unknown;
};
const hasGpsCoordinates = (value: unknown) => {
  if (!value || typeof value !== 'object') return false;
  const location = value as Record<string, unknown>;
  return (
    typeof location.latitude === 'number' &&
    Number.isFinite(location.latitude) &&
    typeof location.longitude === 'number' &&
    Number.isFinite(location.longitude)
  );
};
type PastEmploymentForm = {
  id: string;
  employerName: string;
  employeeId: string;
  designation: string;
  department: string;
  employmentType: string;
  startDate: string;
  endDate: string;
  workLocation: string;
  employerHrName: string;
  employerHrPhone: string;
  employerHrEmail: string;
};
type EducationRecord = {
  id: string;
  qualification: string;
  courseName: string;
  institutionName: string;
  universityName: string;
  yearOfPassing: string;
  gradeOrPercentage: string;
  [key: string]: unknown;
};
type ReferenceForm = {
  id: string;
  name: string;
  relationship: string;
  designation: string;
  organization: string;
  email: string;
  phone: string;
  workingPeriodFrom: string;
  workingPeriodTo: string;
  candidateDesignation: string;
  candidateDepartment: string;
  linkedInProfile: string;
  [key: string]: unknown;
};

type PendingItem = {
  key: string;
  label: string;
  type: string;
  documentType?: string;
  employerId?: string;
  customFormId?: string;
  category?: string;
  requirementCode?: string;
  checkType?: string;
};

type PortalData = {
  candidate: Record<string, unknown> & {
    status?: string;
    fullName?: string;
    email?: string | null;
    employmentHistory?: EmploymentRecord[];
    educationHistory?: EducationRecord[];
    policeVerificationHistory?: DynamicPoliceRecord[];
    referenceChecks?: (Partial<ReferenceForm> & { id: string })[];
    addressVerificationLocations?: string[];
    addressDetails?: Record<string, unknown> | null;
  };
  company: { name: string; logoUrl?: string | null; primaryColor?: string | null };
  client?: { name: string; supportEmail?: string | null; supportPhone?: string | null } | null;
  candidateFormConfig?: CandidateFormConfig;
  case:
    | {
        id: string;
        caseNumber: string;
        status: string;
        checks?: string[];
        formConfigSnapshot?: {
          version: number;
          selectedCheckTypes: string[];
          forms: {
            checkType: string;
            templateName: string;
            formKey: string;
            definition: CandidateFormDefinition;
          }[];
        } | null;
        formSubmission?: {
          responses?: Record<string, Record<string, unknown>>;
          status?: string;
          referenceNumber?: string | null;
        } | null;
      }
    | null;
  documents: PortalDocument[];
  invitation: { expiresAt: string };
  progress: {
    pending: PendingItem[];
    pendingCount: number;
    consentComplete: boolean;
    consentReady: boolean;
    formLocked: boolean;
    uploadsLocked: boolean;
    profileComplete: boolean;
  };
};

type TabKey =
  | 'overview'
  | 'details'
  | 'family'
  | 'identity'
  | 'address'
  | 'education'
  | 'employment'
  | 'policeVerification'
  | 'bgv'
  | 'reference'
  | 'court'
  | 'cibil'
  | 'world'
  | 'socialMedia'
  | 'otherChecks'
  | 'documents'
  | 'consent';
type SectionKey =
  | 'details'
  | 'family'
  | 'identity'
  | 'education'
  | 'employment'
  | 'policeVerification'
  | 'address';
type FormState = Record<string, string>;

type FieldDef = {
  key: string;
  label: string;
  type?: 'text' | 'email' | 'tel' | 'number' | 'date';
  readOnly?: boolean;
  required?: boolean;
  multiline?: boolean;
  wide?: boolean;
  placeholder?: string;
  hint?: string;
  maxLength?: number;
  inputMode?: 'numeric' | 'text';
  suggestions?: string[];
  options?: string[];
  /** Applied while typing (for example upper-casing a PAN). */
  format?: (value: string) => string;
  /** Applied before validating and before sending to the API. */
  normalize?: (value: string) => string;
  /** Return an error message, or null when the value is fine. Runs on non-empty values only. */
  validate?: (value: string) => string | null;
};

/* ------------------------------------------------------------------ */
/* Validation helpers                                                  */
/* ------------------------------------------------------------------ */
const digitsOnly = (value: string) => value.replace(/\D/g, '');
const upperAlnum = (value: string) => value.toUpperCase().replace(/[^A-Z0-9]/g, '');

const todayISO = () => new Date().toISOString().slice(0, 10);
const splitFullName = splitCandidateName;

/* ------------------------------------------------------------------ */
/* Field configuration                                                 */
/* The keys must match what PATCH /candidate-portal/:token/profile    */
/* accepts. Rename them here if your backend uses different names.     */
/* ------------------------------------------------------------------ */
const DETAILS_FIELDS: FieldDef[] = [
  {
    key: 'fullName',
    label: 'Full name',
    readOnly: true,
    required: true,
    wide: true,
    hint: 'Provided by the inviting company. Contact them to request a correction.',
  },
  {
    key: 'email',
    label: 'Email address',
    type: 'email',
    readOnly: true,
    required: true,
    hint: 'Provided by the inviting company. Contact them to request a correction.',
  },
  {
    key: 'phone',
    label: 'Mobile number',
    type: 'tel',
    required: true,
    validate: (v) => (/^[+()\-\s\d]{7,18}$/.test(v) ? null : 'Enter a valid phone number.'),
  },
  {
    key: 'dateOfBirth',
    label: 'Date of birth',
    type: 'date',
    required: true,
    validate: (v) => (v > todayISO() ? 'Date of birth cannot be in the future.' : null),
  },
  { key: 'gender', label: 'Gender', suggestions: ['Male', 'Female', 'Other', 'Prefer not to say'] },
  {
    key: 'candidateNotes',
    label: 'Notes for the verification team',
    multiline: true,
    wide: true,
    placeholder:
      'Share any clarification that may help review your information, such as a name variation or an employment gap.',
    maxLength: 2000,
  },
];

const ADDRESS_FIELDS: FieldDef[] = [];

const DEFAULT_ADDRESS_FORM_FIELDS: CandidateDynamicField[] = [
  { key: 'current_address_line', label: 'Address line', type: 'textarea', required: true },
  { key: 'current_city', label: 'City', type: 'text', required: true },
  { key: 'current_state', label: 'State', type: 'text', required: true },
  { key: 'current_postal_code', label: 'Postal code', type: 'text', required: true },
  {
    key: 'residence_type',
    label: 'Residence type',
    type: 'select',
    required: true,
    options: ['Own', 'Rented'],
  },
  {
    key: 'permanent_same_as_current',
    label: 'Permanent address same as current?',
    type: 'select',
    required: true,
    options: ['Yes', 'No'],
  },
  {
    key: 'permanent_address_line',
    label: 'Address line',
    type: 'textarea',
    required: true,
    visibleWhen: { field: 'permanent_same_as_current', equals: 'No' },
  },
  {
    key: 'permanent_city',
    label: 'City',
    type: 'text',
    required: true,
    visibleWhen: { field: 'permanent_same_as_current', equals: 'No' },
  },
  {
    key: 'permanent_state',
    label: 'State',
    type: 'text',
    required: true,
    visibleWhen: { field: 'permanent_same_as_current', equals: 'No' },
  },
  {
    key: 'permanent_postal_code',
    label: 'Postal code',
    type: 'text',
    required: true,
    visibleWhen: { field: 'permanent_same_as_current', equals: 'No' },
  },
  {
    key: 'permanent_residence_type',
    label: 'Residence type',
    type: 'select',
    required: true,
    options: ['Own', 'Rented'],
    visibleWhen: { field: 'permanent_same_as_current', equals: 'No' },
  },
];

const DEFAULT_ADDRESS_FORM_DOCUMENTS: CandidateDynamicDocument[] = [
  {
    code: 'CURRENT_ADDRESS_PROOF',
    label: 'Current address proof',
    required: true,
    acceptedTypes: ['PDF', 'JPG', 'PNG'],
  },
  {
    code: 'PERMANENT_ADDRESS_PROOF',
    label: 'Permanent address proof',
    required: true,
    acceptedTypes: ['PDF', 'JPG', 'PNG'],
    visibleWhen: { field: 'permanent_same_as_current', equals: 'No' },
  },
];

const FAMILY_FIELDS: FieldDef[] = [
  { key: 'fatherName', label: "Father's name", maxLength: 255 },
  { key: 'motherName', label: "Mother's name", maxLength: 255 },
  {
    key: 'maritalStatus',
    label: 'Marital status',
    options: ['SINGLE', 'MARRIED', 'DIVORCED', 'WIDOWED', 'SEPARATED'],
  },
  { key: 'spouseName', label: 'Husband / spouse name', maxLength: 255 },
  {
    key: 'childrenCount',
    label: 'Number of children',
    options: Array.from({ length: 21 }, (_, index) => String(index)),
  },
];

const IDENTITY_FIELDS: FieldDef[] = [
  {
    key: 'aadhaarNumber',
    label: 'Aadhaar number',
    placeholder: '1234 5678 9012',
    hint: '12 digits',
    maxLength: 14,
    inputMode: 'numeric',
    format: (v) =>
      digitsOnly(v)
        .slice(0, 12)
        .replace(/(\d{4})(?=\d)/g, '$1 '),
    normalize: digitsOnly,
    validate: (v) => (/^\d{12}$/.test(v) ? null : 'Enter a valid 12-digit Aadhaar number.'),
  },
  {
    key: 'panNumber',
    label: 'PAN',
    placeholder: 'ABCDE1234F',
    hint: '5 letters, 4 digits, 1 letter',
    maxLength: 10,
    format: (v) => upperAlnum(v).slice(0, 10),
    validate: (v) =>
      /^[A-Z]{5}\d{4}[A-Z]$/.test(v) ? null : 'Enter a valid PAN, for example ABCDE1234F.',
  },
  {
    key: 'uanNumber',
    label: 'UAN (EPFO)',
    placeholder: '100123456789',
    hint: '12-digit Universal Account Number',
    maxLength: 12,
    inputMode: 'numeric',
    format: (v) => digitsOnly(v).slice(0, 12),
    validate: (v) => (/^\d{12}$/.test(v) ? null : 'UAN must be 12 digits.'),
  },
  {
    key: 'passportNumber',
    label: 'Passport number',
    placeholder: 'A1234567',
    maxLength: 8,
    format: (v) => upperAlnum(v).slice(0, 8),
    validate: (v) =>
      /^[A-PR-WY][1-9]\d{6}$/.test(v)
        ? null
        : 'Enter a valid passport number, for example A1234567.',
  },
  {
    key: 'drivingLicenseNumber',
    label: 'Driving licence number',
    placeholder: 'MH12 20110012345',
    maxLength: 20,
    format: (v) => v.toUpperCase().replace(/[^A-Z0-9\s-]/g, ''),
    normalize: (v) => v.replace(/[\s-]/g, ''),
    validate: (v) =>
      /^[A-Z]{2}\d{2}\d{4,11}$/.test(v) ? null : 'Enter a valid driving licence number.',
  },
  {
    key: 'voterIdNumber',
    label: 'Voter ID (EPIC) number',
    placeholder: 'ABC1234567',
    maxLength: 10,
    format: (v) => upperAlnum(v).slice(0, 10),
    validate: (v) =>
      /^[A-Z]{3}\d{7}$/.test(v) ? null : 'Enter a valid voter ID, for example ABC1234567.',
  },
];

const EDUCATION_FIELDS: FieldDef[] = [
  {
    key: 'highestQualification',
    label: 'Highest qualification',
    suggestions: ['10th', '12th', 'Diploma', 'Graduate', 'Post graduate', 'Doctorate'],
  },
  {
    key: 'courseName',
    label: 'Course or degree',
    placeholder: 'For example B.Tech Computer Science',
  },
  { key: 'institutionName', label: 'College or school', wide: true },
  { key: 'universityName', label: 'University or board' },
  {
    key: 'yearOfPassing',
    label: 'Year of passing',
    placeholder: '2021',
    maxLength: 4,
    inputMode: 'numeric',
    format: (v) => digitsOnly(v).slice(0, 4),
    validate: (v) => {
      const year = Number(v);
      return /^\d{4}$/.test(v) && year >= 1950 && year <= new Date().getFullYear() + 1
        ? null
        : 'Enter a valid 4-digit year.';
    },
  },
  {
    key: 'gradeOrPercentage',
    label: 'Percentage or CGPA',
    placeholder: 'For example 78% or 8.4 CGPA',
  },
];
const EDUCATION_RECORD_FIELDS: FieldDef[] = [
  {
    key: 'qualification',
    label: 'Education',
    options: [...DEFAULT_EDUCATION_FIELD_OPTIONS.qualification],
  },
  {
    key: 'courseName',
    label: 'Course or degree',
    options: [...DEFAULT_EDUCATION_FIELD_OPTIONS.courseName],
  },
  { key: 'institutionName', label: 'College or school', wide: true },
  { key: 'universityName', label: 'University or board' },
  {
    key: 'yearOfPassing',
    label: 'Year of passing',
    placeholder: '2021',
    maxLength: 4,
    inputMode: 'numeric',
    format: (v) => digitsOnly(v).slice(0, 4),
    validate: (v) => {
      const year = Number(v);
      return /^\d{4}$/.test(v) && year >= 1950 && year <= new Date().getFullYear() + 1
        ? null
        : 'Enter a valid 4-digit year.';
    },
  },
  {
    key: 'gradeOrPercentage',
    label: 'Percentage or CGPA',
    placeholder: 'For example 78% or 8.4 CGPA',
  },
];

const EMPLOYMENT_FIELDS: FieldDef[] = [
  { key: 'currentEmployer', label: 'Current employer', wide: true },
  { key: 'employeeId', label: 'Employee ID' },
  { key: 'employeeDesignation', label: 'Designation' },
  { key: 'employeeDepartment', label: 'Department' },
  {
    key: 'employmentType',
    label: 'Employment type',
    options: [
      'FULL_TIME',
      'PART_TIME',
      'CONTRACT',
      'INTERNSHIP',
      'FREELANCE',
      'CONSULTANT',
      'OTHER',
    ],
  },
  { key: 'joiningDate', label: 'Joining date', type: 'date' },
  { key: 'workLocation', label: 'Work location' },
  { key: 'employerHrName', label: 'Employer HR contact name' },
  {
    key: 'employerHrPhone',
    label: 'Employer HR contact number',
    type: 'tel',
    validate: (value) =>
      /^[+()\-\s\d]{7,18}$/.test(value) ? null : 'Enter a valid HR contact number.',
  },
  {
    key: 'employerHrEmail',
    label: 'Employer HR email',
    type: 'email',
    validate: (value) =>
      /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ? null : 'Enter a valid HR email address.',
  },
];
const CURRENT_EMPLOYMENT_FIELD_KEYS = new Set(EMPLOYMENT_FIELDS.map((field) => field.key));
const PAST_EMPLOYMENT_FIELDS: FieldDef[] = [
  { key: 'employerName', label: 'Employer name', wide: true },
  { key: 'employeeId', label: 'Employee ID' },
  { key: 'designation', label: 'Designation' },
  { key: 'department', label: 'Department' },
  {
    key: 'employmentType',
    label: 'Employment type',
    options: [
      'FULL_TIME',
      'PART_TIME',
      'CONTRACT',
      'INTERNSHIP',
      'FREELANCE',
      'CONSULTANT',
      'OTHER',
    ],
  },
  { key: 'startDate', label: 'Start date', type: 'date' },
  { key: 'endDate', label: 'End date', type: 'date' },
  { key: 'workLocation', label: 'Work location' },
  { key: 'employerHrName', label: 'Employer HR contact name' },
  {
    key: 'employerHrPhone',
    label: 'Employer HR contact number',
    type: 'tel',
    validate: (value) =>
      /^[+()\-\s\d]{7,18}$/.test(value) ? null : 'Enter a valid HR contact number.',
  },
  {
    key: 'employerHrEmail',
    label: 'Employer HR email',
    type: 'email',
    validate: (value) =>
      /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ? null : 'Enter a valid HR email address.',
  },
];
const CURRENT_EMPLOYMENT_RECORD_ID = 'employment-current';
const CURRENT_EMPLOYMENT_STATUS_KEYS = new Set(['currently_employed', 'currentlyEmployed']);
const emptyPastEmployment = (): PastEmploymentForm => ({
  id: `employment-past-${crypto.randomUUID()}`,
  employerName: '',
  employeeId: '',
  designation: '',
  department: '',
  employmentType: '',
  startDate: '',
  endDate: '',
  workLocation: '',
  employerHrName: '',
  employerHrPhone: '',
  employerHrEmail: '',
});
const hasPastEmploymentDetails = (record: PastEmploymentForm) =>
  Object.entries(record).some(([key, value]) => key !== 'id' && value.trim() !== '');
const emptyEducationRecord = (): EducationRecord => ({
  id: crypto.randomUUID(),
  qualification: '',
  courseName: '',
  institutionName: '',
  universityName: '',
  yearOfPassing: '',
  gradeOrPercentage: '',
});
const toEducationRecords = (candidate: PortalData['candidate']): EducationRecord[] => {
  const records = Array.isArray(candidate.educationHistory) ? candidate.educationHistory : [];
  if (records.length) {
    return records.map((record) => {
      const values: Record<string, unknown> = {
        ...Object.fromEntries(
          Object.entries(record).map(([key, value]) => [key, value ?? '']),
        ),
      };
      const aliases: Record<string, string[]> = {
        qualification: ['qualification', 'education_level'],
        courseName: ['courseName', 'course_name', 'degree_name'],
        institutionName: ['institutionName', 'institution_name', 'school_name'],
        universityName: ['universityName', 'university_name', 'board_name'],
        yearOfPassing: ['yearOfPassing', 'year_of_passing', 'completion_year'],
        gradeOrPercentage: [
          'gradeOrPercentage',
          'grade_or_percentage',
          'percentage',
          'cgpa',
        ],
      };
      for (const [canonicalKey, keys] of Object.entries(aliases)) {
        if (values[canonicalKey] !== undefined && values[canonicalKey] !== '') continue;
        const existingKey = keys.find(
          (key) => values[key] !== undefined && values[key] !== null && values[key] !== '',
        );
        if (existingKey) values[canonicalKey] = values[existingKey];
      }
      return {
        ...emptyEducationRecord(),
        ...values,
        id: record.id,
      };
    });
  }
  const legacy: EducationRecord = {
    id: 'legacy-education',
    qualification:
      typeof candidate.highestQualification === 'string' ? candidate.highestQualification : '',
    courseName: typeof candidate.courseName === 'string' ? candidate.courseName : '',
    institutionName: typeof candidate.institutionName === 'string' ? candidate.institutionName : '',
    universityName: typeof candidate.universityName === 'string' ? candidate.universityName : '',
    yearOfPassing: typeof candidate.yearOfPassing === 'string' ? candidate.yearOfPassing : '',
    gradeOrPercentage:
      typeof candidate.gradeOrPercentage === 'string' ? candidate.gradeOrPercentage : '',
  };
  return Object.values(legacy).some((value) => value !== '' && value !== 'legacy-education')
    ? toEducationRecords({ ...candidate, educationHistory: [legacy] })
    : [];
};
const toPastEmploymentForms = (records: EmploymentRecord[] = []): PastEmploymentForm[] => {
  const pastRecords = records
    .filter((record) => !record.isCurrent)
    .map((record, index) => ({
      id: record.id || `employment-past-${index + 1}`,
      employerName: record.employerName ?? '',
      employeeId: record.employeeId ?? '',
      designation: record.designation ?? '',
      department: record.department ?? '',
      employmentType: record.employmentType ?? '',
      startDate: record.startDate?.slice(0, 10) ?? '',
      endDate: record.endDate?.slice(0, 10) ?? '',
      workLocation: record.workLocation ?? '',
      employerHrName: record.employerHrName ?? '',
      employerHrPhone: record.employerHrPhone ?? '',
      employerHrEmail: record.employerHrEmail ?? '',
    }));
  return pastRecords.length ? pastRecords : [emptyPastEmployment()];
};
const emptyDynamicEmploymentRecord = (): DynamicEmploymentRecord => ({
  id: `employment-${crypto.randomUUID()}`,
  isCurrent: false,
});
const emptyDynamicPoliceRecord = (): DynamicPoliceRecord => ({
  id: `police-${crypto.randomUUID()}`,
});
const toDynamicPoliceRecords = (records: DynamicPoliceRecord[] = []) => {
  const converted = records.map((record, index) => ({
    ...record,
    id: record.id || `police-${index + 1}`,
  }));
  return converted.length ? converted : [emptyDynamicPoliceRecord()];
};
const toDynamicEmploymentRecords = (
  records: EmploymentRecord[] = [],
  sections: CandidateDynamicSection[],
): DynamicEmploymentRecord[] => {
  const configuredFields = sections.flatMap((section) => section.fields);
  const aliases: Record<string, string[]> = {
    employer_name: ['employerName'],
    job_title: ['designation', 'employeeDesignation'],
    employment_start_date: ['startDate', 'joiningDate'],
    employment_end_date: ['endDate'],
  };
  const converted = records.map((record, index) => {
    const values: DynamicEmploymentRecord = {
      ...record,
      id: record.id || `employment-${index + 1}`,
      isCurrent: record.isCurrent === true,
    };
    for (const field of configuredFields) {
      if (values[field.key] !== undefined && values[field.key] !== null && values[field.key] !== '')
        continue;
      if (CURRENT_EMPLOYMENT_STATUS_KEYS.has(field.key)) {
        values[field.key] = record.isCurrent ? 'Yes' : 'No';
        continue;
      }
      const sourceKey = aliases[field.key]?.find(
        (key) => values[key] !== undefined && values[key] !== null && values[key] !== '',
      );
      if (sourceKey) values[field.key] = values[sourceKey];
    }
    return values;
  });
  return converted.length ? converted : [emptyDynamicEmploymentRecord()];
};

const SECTION_FIELDS: Record<SectionKey, FieldDef[]> = {
  details: DETAILS_FIELDS,
  family: FAMILY_FIELDS,
  identity: IDENTITY_FIELDS,
  education: EDUCATION_FIELDS,
  employment: EMPLOYMENT_FIELDS,
  policeVerification: [],
  address: ADDRESS_FIELDS,
};
const SECTION_LABEL: Record<SectionKey, string> = {
  details: 'Your details',
  family: 'Your family details',
  identity: 'Your identity details',
  education: 'Your education details',
  employment: 'Your employment details',
  policeVerification: 'Your police verification details',
  address: 'Your address details',
};
const SECTIONS = Object.keys(SECTION_FIELDS) as SectionKey[];
const ALL_FIELDS = SECTIONS.flatMap((section) => SECTION_FIELDS[section]);
const EDITABLE_KEYS = ALL_FIELDS.map((field) => field.key);
const FIELD_BY_KEY: Record<string, FieldDef> = Object.fromEntries(
  ALL_FIELDS.map((field) => [field.key, field]),
);
const SECTION_OF_KEY: Record<string, SectionKey> = Object.fromEntries(
  SECTIONS.flatMap((section) => SECTION_FIELDS[section].map((field) => [field.key, section])),
);
const DATE_KEYS = new Set(
  ALL_FIELDS.filter((field) => field.type === 'date').map((field) => field.key),
);
const emptyReference = (): ReferenceForm => ({
  id: `reference-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  name: '',
  relationship: '',
  designation: '',
  organization: '',
  email: '',
  phone: '',
  workingPeriodFrom: '',
  workingPeriodTo: '',
  candidateDesignation: '',
  candidateDepartment: '',
  linkedInProfile: '',
});
const toReferenceForms = (references?: (Partial<ReferenceForm> & { id: string })[]): ReferenceForm[] =>
  (Array.isArray(references) ? references : []).map((reference) => {
    const values: Record<string, unknown> = Object.fromEntries(
      Object.entries(reference).map(([key, value]) => [key, value ?? '']),
    );
    return {
      ...emptyReference(),
      ...values,
      id: reference.id,
    } as ReferenceForm;
  });

/* ------------------------------------------------------------------ */
/* Tabs and document configuration                                     */
/* ------------------------------------------------------------------ */
const TABS: { key: TabKey; label: string; icon: LucideIcon }[] = [
  { key: 'overview', label: 'Overview', icon: LayoutDashboard },
  { key: 'details', label: 'Details', icon: UserRound },
  { key: 'family', label: 'Family', icon: Users },
  { key: 'identity', label: 'Identity', icon: Hash },
  { key: 'address', label: 'Address', icon: MapPin },
  { key: 'bgv', label: 'BGV forms', icon: FileText },
  { key: 'reference', label: 'Reference', icon: Users },
  { key: 'court', label: 'Court check', icon: ShieldCheck },
  { key: 'cibil', label: 'CIBIL', icon: FileCheck },
  { key: 'world', label: 'World check', icon: ShieldCheck },
  { key: 'socialMedia', label: 'Social media', icon: ExternalLink },
  { key: 'education', label: 'Education', icon: GraduationCap },
  { key: 'employment', label: 'Employment', icon: BriefcaseBusiness },
  { key: 'otherChecks', label: 'Other checks', icon: FileCheck },
  { key: 'policeVerification', label: 'Police verification', icon: ShieldCheck },
  { key: 'documents', label: 'Documents', icon: FileCheck },
  { key: 'consent', label: 'Review & submit', icon: ShieldCheck },
];

const EDUCATION_TYPES: string[] = CANDIDATE_EDUCATION_DOCUMENT_TYPES.map(({ type }) => type);
const EMPLOYMENT_TYPES: string[] = CANDIDATE_EMPLOYMENT_DOCUMENT_TYPES.map(({ type }) => type);
const ADDRESS_TYPES: string[] = CANDIDATE_ADDRESS_DOCUMENT_TYPES.map(({ type }) => type);

// Each ID pairs its number field with its document type, so the number and the copy live in one card.
const IDENTITY_ITEMS = [
  { title: 'Aadhaar card', docType: 'AADHAAR', fieldKey: 'aadhaarNumber' },
  { title: 'PAN card', docType: 'PAN', fieldKey: 'panNumber' },
  { title: 'UAN (EPFO)', docType: 'UAN', fieldKey: 'uanNumber' },
  { title: 'Passport', docType: 'PASSPORT', fieldKey: 'passportNumber' },
  { title: 'Driving licence', docType: 'DRIVING_LICENSE', fieldKey: 'drivingLicenseNumber' },
  { title: 'Voter ID', docType: 'VOTER_ID', fieldKey: 'voterIdNumber' },
];
const IDENTITY_TYPES = IDENTITY_ITEMS.map((item) => item.docType);
const TAB_FORM_CATEGORIES: Partial<Record<TabKey, CandidateCustomForm['category']>> = {
  identity: 'IDENTITY',
  bgv: 'BGV',
  reference: 'REFERENCE',
  court: 'COURT',
  cibil: 'CIBIL',
  world: 'WORLD',
  socialMedia: 'SOCIAL_MEDIA',
  education: 'EDUCATION',
  employment: 'EMPLOYMENT',
  policeVerification: 'POLICE_VERIFICATION',
  otherChecks: 'OTHER_CHECKS',
};
const ADDRESS_VERIFICATION_DOCUMENT_PREFIX = 'ADDRESS_VERIFICATION:';
const ADDRESS_FORM_DOCUMENT_PREFIX = 'CANDIDATE_ADDRESS_FORM:';
const addressFormDocumentNumber = (code: string) => {
  if (code === 'CURRENT_ADDRESS_PROOF')
    return `${ADDRESS_VERIFICATION_DOCUMENT_PREFIX}current`;
  if (code === 'PERMANENT_ADDRESS_PROOF')
    return `${ADDRESS_VERIFICATION_DOCUMENT_PREFIX}permanent`;
  return `${ADDRESS_FORM_DOCUMENT_PREFIX}${code}`;
};

const DOCUMENT_GROUPS = [
  {
    title: 'Other documents',
    description: 'Anything else the verification team asked for.',
    types: ['OTHER'],
  },
];
const CHECK_SUPPORTING_DOCUMENT_PREFIX = 'CHECK_SUPPORTING:';
const CHECK_SUPPORTING_DOCUMENT_CATEGORIES = {
  IDENTITY: 'Identity',
  BGV: 'BGV',
  POLICE_VERIFICATION: 'Police verification',
  REFERENCE: 'Reference check',
  COURT: 'Court check',
  CIBIL: 'CIBIL',
  WORLD: 'World check',
  SOCIAL_MEDIA: 'Social media',
  OTHER_CHECKS: 'Other checks',
} as const;

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const ALLOWED_MIME = ['application/pdf', 'image/jpeg', 'image/png'];
const FILE_ORIGIN = (process.env.NEXT_PUBLIC_API ?? '').replace(/\/api\/v1\/?$/, '');
const consentTextFor = (companyName: string, clientName?: string) =>
  `I voluntarily authorize ${companyName}${clientName ? `, on behalf of ${clientName},` : ''} to collect and verify the information and documents I provide and to conduct the background verification checks requested for my application. I confirm that the information I have provided is accurate to the best of my knowledge. I understand that the verification results may be shared with ${clientName || companyName} and authorized personnel for this verification purpose. I have read and agree to this consent statement.`;

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */
const humanize = (value: string) =>
  value
    .replaceAll('_', ' ')
    .toLowerCase()
    .replace(/^\w/, (letter) => letter.toUpperCase());
const documentTypeLabel = (type: string) =>
  CANDIDATE_EMPLOYMENT_DOCUMENT_TYPES.find((item) => item.type === type)?.label ??
  CANDIDATE_ADDRESS_DOCUMENT_TYPES.find((item) => item.type === type)?.label ??
  humanize(type);

const formatDate = (value?: string | null) => {
  if (!value) return '-';
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime())
    ? '-'
    : parsed.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

const formatSize = (bytes: number) =>
  bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;

const safeColor = (value?: string | null) => {
  const match =
    typeof value === 'string' ? value.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i) : null;
  if (!match) return '#0d9488';
  const hex =
    match[1].length === 3 ? [...match[1]].map((digit) => digit + digit).join('') : match[1];
  return `#${hex}`;
};

const fileHref = (url?: string) => {
  if (!url) return null;
  return /^https?:\/\//i.test(url) ? url : `${FILE_ORIGIN}${url}`;
};

const requestMessage = (error: unknown, fallback: string): string => {
  if (typeof error === 'object' && error !== null) {
    const raw = (error as { response?: { data?: { message?: unknown } } }).response?.data?.message;
    if (typeof raw === 'string' && raw) return raw;
    if (Array.isArray(raw) && raw.length)
      return raw.filter((item) => typeof item === 'string').join(', ');
    if (
      typeof raw === 'object' &&
      raw !== null &&
      typeof (raw as { message?: unknown }).message === 'string'
    )
      return (raw as { message: string }).message;
  }
  if (error instanceof Error && error.message) return error.message;
  return fallback;
};

const toForm = (candidate: Record<string, unknown>): FormState => ({
  ...Object.fromEntries(
    EDITABLE_KEYS.map((key) => {
      if (key === 'fullName')
        return [
          key,
          formatCandidateName({
            fullName: typeof candidate.fullName === 'string' ? candidate.fullName : null,
            firstName: typeof candidate.firstName === 'string' ? candidate.firstName : null,
            middleName: typeof candidate.middleName === 'string' ? candidate.middleName : null,
            lastName: typeof candidate.lastName === 'string' ? candidate.lastName : null,
          }),
        ];
      const value = candidate[key];
      if ((typeof value !== 'string' && typeof value !== 'number') || value === '')
        return [key, ''];
      const text = DATE_KEYS.has(key) ? String(value).slice(0, 10) : String(value);
      const field = FIELD_BY_KEY[key];
      return [key, field.format ? field.format(text) : text];
    }),
  ),
  addressVerificationLocations: Array.isArray(candidate.addressVerificationLocations)
    ? candidate.addressVerificationLocations
        .filter((location): location is string => typeof location === 'string')
        .join(',')
    : '',
  isFresher:
    Array.isArray(candidate.employmentHistory) &&
    candidate.employmentHistory.some(
      (record) =>
        record !== null &&
        typeof record === 'object' &&
        !Array.isArray(record) &&
        'isCurrent' in record &&
        record.isCurrent === true &&
        'isFresher' in record &&
        record.isFresher === true,
    )
      ? 'true'
      : 'false',
});

const toAddressDetails = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? { ...(value as Record<string, unknown>) }
    : {};

const validateFields = (
  form: FormState,
  fields: FieldDef[],
  allowMissingRequired = false,
): Record<string, string> => {
  const errors: Record<string, string> = {};
  fields.forEach((field) => {
    if (field.readOnly) return;
    const raw = (form[field.key] ?? '').trim();
    if (!raw) {
      if (field.required && !allowMissingRequired)
        errors[field.key] = `${field.label} is required.`;
      return;
    }
    const problem = field.validate?.(field.normalize ? field.normalize(raw) : raw);
    if (problem) errors[field.key] = problem;
  });
  return errors;
};

const tabForPending = (item: PendingItem, identityTabEnabled = true): TabKey => {
  const text = `${item.type} ${item.key}`.toLowerCase();
  if (text.includes('consent')) return 'consent';
  if (item.category === 'POLICE_VERIFICATION') return 'policeVerification';
  if (item.category === 'FAMILY') return 'family';
  if (item.category === 'DETAILS') return 'details';
  if (item.category === 'BGV') return 'bgv';
  if (item.category === 'REFERENCE') return 'reference';
  if (item.category === 'CIBIL') return 'cibil';
  if (item.category === 'OTHER_CHECKS') return 'otherChecks';
  if (item.category === 'EDUCATION') return 'education';
  if (item.category === 'EMPLOYMENT') return 'employment';
  if (item.category === 'ADDRESS') return 'address';
  if (item.category === 'IDENTITY') return identityTabEnabled ? 'identity' : 'documents';
  if (item.customFormId) return 'documents';
  if (item.key.startsWith('field-')) return identityTabEnabled ? 'identity' : 'documents';
  if (item.documentType) {
    if (item.documentType === 'ADDRESS_PROOF' || item.documentType === 'GPS_ADDRESS_PHOTO')
      return 'address';
    if (IDENTITY_TYPES.includes(item.documentType))
      return identityTabEnabled ? 'identity' : 'documents';
    if (EDUCATION_TYPES.includes(item.documentType)) return 'education';
    if (EMPLOYMENT_TYPES.includes(item.documentType)) return 'employment';
    return 'documents';
  }
  return 'details';
};

const statusStyle = (status: string): { label: string; className: string; icon: LucideIcon } => {
  const value = status.toUpperCase();
  if (/(VERIFIED|APPROVED|ACCEPTED|COMPLETED)/.test(value))
    return {
      label: candidateDocumentStatusLabel(status),
      className: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
      icon: CheckCircle2,
    };
  if (/(REJECT|FAIL|INVALID)/.test(value))
    return {
      label: candidateDocumentStatusLabel(status),
      className: 'bg-red-50 text-red-700 ring-red-200',
      icon: XCircle,
    };
  return {
    label: candidateDocumentStatusLabel(status),
    className: 'bg-amber-50 text-amber-700 ring-amber-200',
    icon: Clock,
  };
};

/* ------------------------------------------------------------------ */
/* Presentational components                                           */
/* ------------------------------------------------------------------ */
function SectionCard({
  icon: Icon,
  title,
  description,
  children,
  required = false,
}: {
  icon: LucideIcon;
  title: string;
  description?: string;
  children: ReactNode;
  required?: boolean;
}) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
      <div className="mb-5 flex items-start gap-3">
        <span
          className="grid h-9 w-9 shrink-0 place-items-center rounded-lg"
          style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
        >
          <Icon size={18} aria-hidden="true" />
        </span>
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            {title}
            {required && <RequiredMark />}
          </h2>
          {description && <p className="mt-0.5 text-sm text-slate-500">{description}</p>}
        </div>
      </div>
      {children}
    </section>
  );
}

function RequiredMark() {
  return (
    <>
      <span className="ml-1 font-bold text-red-600" aria-hidden="true">
        *
      </span>
      <span className="sr-only"> required</span>
    </>
  );
}

function ClientContactCard({ client }: { client?: PortalData['client'] }) {
  if (!client?.supportEmail && !client?.supportPhone) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <h3 className="text-sm font-semibold text-slate-900">Questions or corrections?</h3>
        <p className="mt-1 text-sm leading-5 text-slate-600">
          Support contact details are not available.
        </p>
      </div>
    );
  }
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <h3 className="text-sm font-semibold text-slate-900">Questions or corrections?</h3>
      <p className="mt-1 text-sm leading-5 text-slate-600">
        Please check that the information and documents in your preview are correct. Contact the
        support team if you have a query or need to correct anything.
      </p>
      <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2">
        {client.supportEmail && (
          <a
            href={`mailto:${client.supportEmail}`}
            className="inline-flex items-center gap-2 break-all text-sm font-medium hover:underline"
            style={{ color: 'var(--accent)' }}
          >
            <Mail size={15} aria-hidden="true" />
            {client.supportEmail}
          </a>
        )}
        {client.supportPhone && (
          <a
            href={`tel:${client.supportPhone.replace(/[^\d+]/g, '')}`}
            className="inline-flex items-center gap-2 text-sm font-medium hover:underline"
            style={{ color: 'var(--accent)' }}
          >
            <Phone size={15} aria-hidden="true" />
            {client.supportPhone}
          </a>
        )}
      </div>
    </div>
  );
}

function Field({
  def,
  value,
  error,
  onChange,
  disabled = false,
}: {
  def: FieldDef;
  value: string;
  error?: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  const id = `field-${def.key}`;
  const listId = def.suggestions ? `${id}-options` : undefined;
  const describedBy =
    [error ? `${id}-error` : null, def.hint ? `${id}-hint` : null].filter(Boolean).join(' ') ||
    undefined;
  const isDisabled = disabled || def.readOnly === true;
  const selectOptions =
    def.options && value && !def.options.includes(value) ? [value, ...def.options] : def.options ?? [];
  const classes = `w-full rounded-lg border bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-[var(--accent)] focus:ring-2 focus:ring-[color:var(--accent-ring)] disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500 ${error ? 'border-red-300' : 'border-slate-200'}`;
  return (
    <div className={def.wide ? 'sm:col-span-2' : undefined}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-slate-700">
        {def.label}
        {def.required && <RequiredMark />}
      </label>
      {def.multiline ? (
        <textarea
          id={id}
          value={value}
          rows={3}
          disabled={isDisabled}
          aria-invalid={Boolean(error)}
          aria-describedby={describedBy}
          className={classes}
          onChange={(event) => onChange(event.target.value)}
        />
      ) : def.options ? (
        <select
          id={id}
          value={value}
          required={def.required}
          disabled={isDisabled}
          aria-invalid={Boolean(error)}
          aria-describedby={describedBy}
          className={classes}
          onChange={(event) => onChange(event.target.value)}
        >
          <option value="">Select {def.label.toLowerCase()}</option>
          {selectOptions.map((option) => (
            <option key={option} value={option}>
              {humanize(option)}
            </option>
          ))}
        </select>
      ) : def.type === 'date' ? (
        <DateInput
          value={value}
          onChange={onChange}
          className={classes}
          ariaLabel={def.label}
          max={def.key === 'dateOfBirth' ? todayISO() : undefined}
          required={def.required}
        />
      ) : (
        <input
          id={id}
          type={def.type ?? 'text'}
          value={value}
          list={listId}
          required={def.required}
          disabled={isDisabled}
          placeholder={def.placeholder}
          maxLength={def.maxLength}
          inputMode={def.inputMode}
          max={def.key === 'dateOfBirth' ? todayISO() : undefined}
          autoComplete="off"
          aria-invalid={Boolean(error)}
          aria-describedby={describedBy}
          className={classes}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
      {listId && (
        <datalist id={listId}>
          {def.suggestions?.map((option) => (
            <option key={option} value={option} />
          ))}
        </datalist>
      )}
      {def.hint && !error && (
        <p id={`${id}-hint`} className="mt-1 text-xs text-slate-500">
          {def.hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="mt-1 text-xs text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}

function FieldGrid({
  fields,
  form,
  errors,
  onChange,
  disabled = false,
}: {
  fields: FieldDef[];
  form: FormState;
  errors: Record<string, string>;
  onChange: (key: string, value: string) => void;
  disabled?: boolean;
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {fields.map((def) => (
        <Field
          key={def.key}
          def={def}
          value={form[def.key] ?? ''}
          error={errors[def.key]}
          disabled={disabled}
          onChange={(value) => onChange(def.key, value)}
        />
      ))}
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const style = statusStyle(status);
  const Icon = style.icon;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset ${style.className}`}
    >
      <Icon size={12} aria-hidden="true" />
      {style.label}
    </span>
  );
}

function DocumentList({
  documents,
  emptyText,
  hideType = false,
  customForms = [],
  documentLabel,
  onDeleteDocument,
  deletingDocumentId = null,
  readOnly = false,
  documentTypeLabels = {},
}: {
  documents: PortalDocument[];
  emptyText: string;
  hideType?: boolean;
  customForms?: CandidateCustomForm[];
  documentLabel?: (document: PortalDocument) => string | undefined;
  onDeleteDocument?: (document: PortalDocument) => void;
  deletingDocumentId?: string | null;
  readOnly?: boolean;
  documentTypeLabels?: Record<string, string>;
}) {
  if (!documents.length) {
    return (
      <p className="rounded-xl border border-dashed border-slate-300 bg-white px-4 py-6 text-center text-sm text-slate-500">
        {emptyText}
      </p>
    );
  }
  return (
    <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
      {documents.map((document) => {
        const href = fileHref(document.fileUrl);
        const rejected = /(REJECT|FAIL|INVALID)/i.test(document.verificationStatus);
        return (
          <li
            key={document.id}
            className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex min-w-0 items-start gap-3">
              <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-500">
                <FileText size={17} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                {hideType ? (
                  <p className="truncate text-sm font-semibold text-slate-900">
                    {document.fileName}
                  </p>
                ) : (
                  <>
                    <p className="text-sm font-semibold text-slate-900">
                      {documentLabel?.(document) ??
                        documentTypeLabels[document.documentType] ??
                        candidateDocumentTypeLabel(document, customForms)}
                    </p>
                    <p className="truncate text-sm text-slate-600">{document.fileName}</p>
                  </>
                )}
                <p className="mt-0.5 text-xs text-slate-500">
                  {document.documentNumber && !/^[0-9a-f-]{36}$/i.test(document.documentNumber)
                    ? `Number ${document.documentNumber}, `
                    : ''}
                  uploaded {formatDate(document.uploadedAt)}
                </p>
                {rejected && (
                  <p className="mt-1 text-xs text-red-600">
                    This document was not accepted. Upload a clearer copy.
                  </p>
                )}
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-3 sm:flex-col sm:items-end sm:gap-1.5">
              <StatusBadge status={document.verificationStatus} />
              {href && (
                <a
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-semibold hover:underline"
                  style={{ color: 'var(--accent)' }}
                >
                  View file <ExternalLink size={12} aria-hidden="true" />
                </a>
              )}
              {onDeleteDocument &&
                document.fileUrl &&
                /^\/uploads\/candidate-documents\/portal\/[a-f0-9]{64}\/[^/\\]+$/i.test(
                  document.fileUrl,
                ) &&
                !readOnly && (
                  <button
                    type="button"
                    onClick={() => onDeleteDocument(document)}
                    disabled={Boolean(deletingDocumentId)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 hover:underline disabled:opacity-50"
                  >
                    {deletingDocumentId === document.id ? (
                      <Loader2 size={12} className="animate-spin" aria-hidden="true" />
                    ) : (
                      <Trash2 size={12} aria-hidden="true" />
                    )}
                    {deletingDocumentId === document.id ? 'Deleting…' : 'Delete file'}
                  </button>
                )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/* ------------------------------------------------------------------ */
/* Multi-file attachment uploader                                      */
/* Pick several files at once, set each file's type, upload together.  */
/* ------------------------------------------------------------------ */
type QueuedFile = {
  id: string;
  file: File;
  documentType: string;
  status: 'queued' | 'uploading' | 'failed';
  error?: string;
};

function AttachmentUploader({
  token,
  title = '',
  description = '',
  types,
  requiredTypes = [],
  requireAnyType = false,
  variant = 'card',
  documentNumber = '',
  onUploaded,
  readOnly = false,
  documentCategory,
  acceptedMimeTypes = ALLOWED_MIME,
  accept = 'application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png',
  acceptedFormatLabel = 'PDF, JPG or PNG',
  typeLabels = {},
  uploadOnSelect = false,
  beforeUpload,
}: {
  token: string;
  title?: string;
  description?: string;
  types: string[];
  requiredTypes?: string[];
  requireAnyType?: boolean;
  variant?: 'card' | 'inline';
  /** Sent with each file, so an ID copy carries the number typed beside it. */
  documentNumber?: string;
  onUploaded: (count: number) => void | Promise<void>;
  readOnly?: boolean;
  documentCategory?: 'EMPLOYMENT' | 'ADDRESS' | 'EDUCATION';
  acceptedMimeTypes?: string[];
  accept?: string;
  acceptedFormatLabel?: string;
  typeLabels?: Record<string, string>;
  uploadOnSelect?: boolean;
  beforeUpload?: () => Promise<boolean>;
}) {
  const inputId = useId();
  const [queue, setQueue] = useState<QueuedFile[]>([]);
  const [selectedDocumentType, setSelectedDocumentType] = useState(types[0] ?? '');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    if (!types.includes(selectedDocumentType)) setSelectedDocumentType(types[0] ?? '');
  }, [selectedDocumentType, types]);

  const uploadItems = async (items: QueuedFile[], initialNotice = '') => {
    setBusy(true);
    setNotice(initialNotice);
    if (beforeUpload) {
      let ready = false;
      try {
        ready = await beforeUpload();
      } catch (requestError: unknown) {
        setNotice(requestMessage(requestError, 'Could not save your details before uploading.'));
      }
      if (!ready) {
        setQueue((previous) =>
          previous.map((entry) =>
            items.some((item) => item.id === entry.id)
              ? {
                  ...entry,
                  status: 'failed',
                  error: 'Save the related details before uploading this file.',
                }
              : entry,
          ),
        );
        setBusy(false);
        return;
      }
    }
    let uploaded = 0;
    for (const item of items) {
      setQueue((previous) =>
        previous.map((entry) =>
          entry.id === item.id ? { ...entry, status: 'uploading', error: undefined } : entry,
        ),
      );
      try {
        const body = new FormData();
        body.append('file', item.file);
        body.append('documentType', item.documentType);
        body.append('documentNumber', documentNumber);
        if (documentCategory) body.append('documentCategory', documentCategory);
        await api.post(`/candidate-portal/${token}/documents`, body);
        uploaded += 1;
        setQueue((previous) => previous.filter((entry) => entry.id !== item.id));
      } catch (requestError: unknown) {
        setQueue((previous) =>
          previous.map((entry) =>
            entry.id === item.id
              ? {
                  ...entry,
                  status: 'failed',
                  error: requestMessage(requestError, 'Upload failed. Try again.'),
                }
              : entry,
          ),
        );
      }
    }
    setBusy(false);
    if (uploaded > 0) await onUploaded(uploaded);
  };

  const addFiles = (list: FileList | null) => {
    if (!list) return;
    const problems: string[] = [];
    const accepted: QueuedFile[] = [];
    Array.from(list).forEach((file) => {
      const duplicate =
        queue.some((item) => item.file.name === file.name && item.file.size === file.size) ||
        accepted.some((item) => item.file.name === file.name && item.file.size === file.size);
      if (duplicate) problems.push(`${file.name} is already in the list`);
      else if (!acceptedMimeTypes.includes(file.type))
        problems.push(`${file.name} is not an accepted file type (${acceptedFormatLabel})`);
      else if (
        documentCategory === 'ADDRESS' &&
        selectedDocumentType === 'GPS_ADDRESS_PHOTO' &&
        !['image/jpeg', 'image/png'].includes(file.type)
      )
        problems.push(`${file.name} must be a JPG or PNG GPS address photo`);
      else if (file.size > MAX_FILE_BYTES)
        problems.push(`${file.name} is larger than ${MAX_FILE_BYTES / 1024 / 1024} MB`);
      else
        accepted.push({
          id: `${file.name}-${file.size}-${file.lastModified}`,
          file,
          documentType: selectedDocumentType,
          status: 'queued',
        });
    });
    setQueue((previous) => [...previous, ...accepted]);
    setNotice(problems.join('. '));
    if (uploadOnSelect && accepted.length > 0) {
      void uploadItems(accepted, problems.join('. '));
    }
  };

  const uploadAll = () => uploadItems(queue);

  const body = (
    <>
      {types.length > 1 && (
        <label className="mb-3 block text-sm font-medium text-slate-700">
          Document type
          <select
            value={selectedDocumentType}
            onChange={(event) => setSelectedDocumentType(event.target.value)}
            disabled={busy}
            className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm"
          >
            {types.map((type) => (
              <option key={type} value={type}>
                {typeLabels[type] ?? documentTypeLabel(type)}
                {requiredTypes.includes(type) ? ' *' : ''}
              </option>
            ))}
          </select>
        </label>
      )}
      {variant !== 'inline' && requiredTypes.length > 0 && (
        <p className="mb-3 text-xs text-slate-600">
          <RequiredMark /> Required upload{requiredTypes.length > 1 ? 's' : ''}:{' '}
          {requiredTypes.map(documentTypeLabel).join(', ')}.
        </p>
      )}
      {requireAnyType && types.length > 0 && (
        <p className="mb-3 text-xs text-slate-600">
          <RequiredMark /> Upload at least one of these{' '}
          {documentCategory === 'ADDRESS'
            ? 'address document types'
            : 'document types for this employer'}
          : {types.map(documentTypeLabel).join(', ')}.
        </p>
      )}
      <label
        htmlFor={inputId}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          addFiles(event.dataTransfer.files);
        }}
        className={`flex cursor-pointer border-2 border-dashed transition ${variant === 'inline' ? 'min-h-12 flex-row items-center justify-start gap-2 rounded-lg px-3 py-2 text-left' : 'flex-col items-center justify-center gap-1 rounded-xl px-4 py-7 text-center'} ${dragging ? 'border-[var(--accent)] bg-[var(--accent-soft)]' : 'border-slate-300 bg-slate-50 hover:border-slate-400'}`}
      >
        <Upload size={variant === 'inline' ? 16 : 20} className="shrink-0 text-slate-500" aria-hidden="true" />
        <span className={`${variant === 'inline' ? 'text-xs' : 'text-sm'} font-semibold text-slate-800`}>
          {variant === 'inline' ? 'Choose file or drop here' : 'Choose files or drop them here'}
        </span>
        <span className={`${variant === 'inline' ? 'text-[10px]' : 'text-xs'} text-slate-500`}>
          {variant === 'inline'
            ? `${acceptedFormatLabel} · up to ${MAX_FILE_BYTES / 1024 / 1024} MB`
            : `You can add several at once. ${acceptedFormatLabel}, up to ${MAX_FILE_BYTES / 1024 / 1024} MB each.`}
        </span>
        <input
          id={inputId}
          type="file"
          multiple
          accept={accept}
          className="sr-only"
          disabled={busy}
          onChange={(event) => {
            addFiles(event.target.files);
            event.target.value = '';
          }}
        />
      </label>

      {notice && (
        <p role="alert" className="mt-3 text-sm text-red-600">
          {notice}
        </p>
      )}

      {queue.length > 0 && (
        <>
          <ul className="mt-4 divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200">
            {queue.map((item) => (
              <li
                key={item.id}
                className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <FileText size={16} className="shrink-0 text-slate-400" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-900">{item.file.name}</p>
                    <p
                      className={`text-xs ${item.status === 'failed' ? 'text-red-600' : 'text-slate-500'}`}
                    >
                      {item.status === 'failed'
                        ? item.error
                        : item.status === 'uploading'
                          ? 'Uploading...'
                          : formatSize(item.file.size)}
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {types.length > 1 && !documentCategory ? (
                    <select
                      aria-label={`Document type for ${item.file.name}`}
                      value={item.documentType}
                      disabled={busy}
                      onChange={(event) =>
                        setQueue((previous) =>
                          previous.map((entry) =>
                            entry.id === item.id
                              ? { ...entry, documentType: event.target.value }
                              : entry,
                          ),
                        )
                      }
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm"
                    >
                      {types.map((type) => (
                        <option key={type} value={type}>
                          {humanize(type)}
                        </option>
                      ))}
                    </select>
                  ) : variant === 'inline' ? null : (
                    <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">
                      {documentTypeLabel(item.documentType)}
                      {requiredTypes.includes(item.documentType) && (
                        <span className="ml-1 font-bold text-red-600">*</span>
                      )}
                    </span>
                  )}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      setQueue((previous) => previous.filter((entry) => entry.id !== item.id))
                    }
                    className="grid h-8 w-8 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-40"
                    aria-label={`Remove ${item.file.name}`}
                  >
                    <Trash2 size={15} aria-hidden="true" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
          {(!uploadOnSelect || queue.some((item) => item.status === 'failed')) && (
            <button
              type="button"
              onClick={uploadAll}
              disabled={busy}
              className="mt-4 inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold text-white transition disabled:cursor-not-allowed disabled:opacity-50"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              {busy ? (
                <Loader2 size={15} className="animate-spin" aria-hidden="true" />
              ) : (
                <Upload size={15} aria-hidden="true" />
              )}
              {uploadOnSelect
                ? `Retry ${queue.length} failed ${queue.length === 1 ? 'upload' : 'uploads'}`
                : `Upload ${queue.length} ${queue.length === 1 ? 'file' : 'files'}`}
            </button>
          )}
        </>
      )}
    </>
  );

  const content = readOnly ? (
    <p className="text-xs text-slate-500">
      Uploads are locked after the verification case is completed or cancelled.
    </p>
  ) : (
    body
  );
  if (variant === 'inline') return content;
  return (
    <SectionCard
      icon={Paperclip}
      title={title}
      description={description}
      required={requiredTypes.length > 0}
    >
      {content}
    </SectionCard>
  );
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */
export default function CandidatePortalPage() {
  const { token } = useParams<{ token: string }>();
  const initialPastEmployment = useMemo(() => emptyPastEmployment(), []);
  const [portal, setPortal] = useState<PortalData | null>(null);
  const [daysLeft, setDaysLeft] = useState<number | null>(null);
  const [form, setForm] = useState<FormState>({});
  const [baseline, setBaseline] = useState<FormState>({});
  const [addressDetails, setAddressDetails] = useState<Record<string, unknown>>({});
  const [addressDetailsBaseline, setAddressDetailsBaseline] = useState<Record<string, unknown>>({});
  const [pastEmployments, setPastEmployments] = useState<PastEmploymentForm[]>([
    initialPastEmployment,
  ]);
  const [pastEmploymentBaseline, setPastEmploymentBaseline] = useState<PastEmploymentForm[]>([
    initialPastEmployment,
  ]);
  const [dynamicEmploymentRecords, setDynamicEmploymentRecords] = useState<
    DynamicEmploymentRecord[]
  >([]);
  const [dynamicEmploymentBaseline, setDynamicEmploymentBaseline] = useState<
    DynamicEmploymentRecord[]
  >([]);
  const [savedDynamicEmploymentIds, setSavedDynamicEmploymentIds] = useState<string[]>([]);
  const [dynamicPoliceRecords, setDynamicPoliceRecords] = useState<DynamicPoliceRecord[]>([]);
  const [dynamicPoliceBaseline, setDynamicPoliceBaseline] = useState<DynamicPoliceRecord[]>([]);
  const [savedDynamicPoliceIds, setSavedDynamicPoliceIds] = useState<string[]>([]);
  const [educationRecords, setEducationRecords] = useState<EducationRecord[]>([]);
  const [educationBaseline, setEducationBaseline] = useState<EducationRecord[]>([]);
  const [referenceChecks, setReferenceChecks] = useState<ReferenceForm[]>([]);
  const [referenceBaseline, setReferenceBaseline] = useState<ReferenceForm[]>([]);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [consent, setConsent] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deletingDocumentId, setDeletingDocumentId] = useState<string | null>(null);
  const [uploadingReferenceCode, setUploadingReferenceCode] = useState<string | null>(null);
  const [uploadingEducationCode, setUploadingEducationCode] = useState<string | null>(null);
  const [uploadingEmploymentCode, setUploadingEmploymentCode] = useState<string | null>(null);
  const [uploadingPoliceCode, setUploadingPoliceCode] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState<TabKey>('overview');
  const profileReadOnly = portal?.progress.formLocked ?? false;
  const saveSectionRef = useRef<(section: SectionKey, automatic: boolean) => Promise<boolean>>(
    async () => false,
  );
  const saveReferenceChecksRef = useRef<(automatic: boolean) => Promise<boolean>>(
    async () => false,
  );
  const autoSaveBlockedSignature = useRef<string | null>(null);

  // syncForm is only true on the first load, so uploads and saves never wipe edits in other sections.
  const fetchPortal = useCallback(
    async (syncForm: boolean) => {
      const response = await api.get(`/candidate-portal/${token}`);
      const body = response.data as
        { success?: boolean; message?: unknown; data?: unknown } | undefined;
      if (body?.success === false) {
        throw new Error(
          typeof body.message === 'string' ? body.message : 'The candidate portal request failed.',
        );
      }
      const payload = body?.data ?? body;
      const data = (
        payload && typeof payload === 'object' && 'data' in payload ? payload.data : payload
      ) as PortalData | undefined;
      if (!data?.candidate || !data.company || !data.progress) {
        throw new Error(
          typeof body?.message === 'string'
            ? body.message
            : 'The candidate portal response was incomplete. Ask the company to resend the link.',
        );
      }
      setPortal(data);
      setDaysLeft(
        Math.ceil((new Date(data.invitation.expiresAt).getTime() - Date.now()) / 86400000),
      );
      if (syncForm) {
        const next = toForm(data.candidate);
        if (data.candidateFormConfig?.fresherOptionEnabled === false) {
          next.isFresher = 'false';
        }
        const nextAddressDetails = toAddressDetails(data.candidate.addressDetails);
        if (!nextAddressDetails.current_address_line && next.currentAddress) {
          nextAddressDetails.current_address_line = next.currentAddress;
        }
        if (!nextAddressDetails.permanent_address_line && next.permanentAddress) {
          nextAddressDetails.permanent_address_line = next.permanentAddress;
        }
        const nextPastEmployments = toPastEmploymentForms(data.candidate.employmentHistory);
        const minimumPastEmployments =
          data.candidateFormConfig?.minPastEmploymentRecords ?? 1;
        while (nextPastEmployments.length < minimumPastEmployments) {
          nextPastEmployments.push(emptyPastEmployment());
        }
        const employmentSections =
          data.candidateFormConfig?.dynamicForms?.EMPLOYMENT?.enabled !== false
            ? (data.candidateFormConfig?.dynamicForms?.EMPLOYMENT?.definition?.sections ?? [])
                .filter((section) => section.enabled !== false)
            : [];
        const nextDynamicEmploymentRecords =
          employmentSections.length > 0
            ? toDynamicEmploymentRecords(data.candidate.employmentHistory, employmentSections)
            : [];
        const minimumDynamicEmploymentRecords = employmentSections.length
          ? Math.max(
              ...employmentSections.map((section) =>
                section.repeatable === true ? section.minItems ?? 0 : 1,
              ),
            )
          : 0;
        while (
          nextDynamicEmploymentRecords.length < minimumDynamicEmploymentRecords &&
          (data.candidateFormConfig?.currentEmploymentEnabled !== false ||
            data.candidateFormConfig?.pastEmploymentEnabled !== false)
        ) {
          nextDynamicEmploymentRecords.push(emptyDynamicEmploymentRecord());
        }
        const savedEducationRecords = toEducationRecords(data.candidate);
        const uploadedEducationRecordIds = Array.from(
          new Set(
            data.documents
              .filter(
                (document) =>
                  Boolean(document.documentNumber) &&
                  (EDUCATION_TYPES.includes(document.documentType) ||
                    document.documentRequirementCode?.startsWith('CLIENT_EDUCATION:')),
              )
              .map((document) => document.documentNumber as string),
          ),
        );
        const nextEducationRecords = [
          ...savedEducationRecords,
          ...uploadedEducationRecordIds
            .filter(
              (id) => !savedEducationRecords.some((record) => record.id === id),
            )
            .map((id) => ({ ...emptyEducationRecord(), id })),
        ];
        if (nextEducationRecords.length === 0) nextEducationRecords.push(emptyEducationRecord());
        setForm(next);
        setBaseline(next);
        setAddressDetails(nextAddressDetails);
        setAddressDetailsBaseline(nextAddressDetails);
        setPastEmployments(nextPastEmployments);
        setPastEmploymentBaseline(nextPastEmployments);
        setDynamicEmploymentRecords(nextDynamicEmploymentRecords);
        setDynamicEmploymentBaseline(nextDynamicEmploymentRecords);
        setSavedDynamicEmploymentIds(
          (data.candidate.employmentHistory ?? []).map((record) => record.id),
        );
        const configuredPoliceTypes = ['POLICE', 'POLICE_VERIFICATION', 'POLICE_RECORD'];
        const requestedPoliceTypes =
          data.case?.checks?.filter((type) => configuredPoliceTypes.includes(type)) ?? [];
        const policeFormTypes = requestedPoliceTypes.length
          ? [
              ...requestedPoliceTypes,
              ...configuredPoliceTypes.filter((type) => !requestedPoliceTypes.includes(type)),
            ]
          : data.case
            ? []
            : configuredPoliceTypes;
        const policeFormType = policeFormTypes.find(
          (type) =>
            data.candidateFormConfig?.dynamicForms?.[type]?.enabled !== false &&
            data.candidateFormConfig?.dynamicForms?.[type]?.definition?.sections?.some(
              (section) => section.enabled !== false,
            ),
        );
        const policeSections = policeFormType
          ? (data.candidateFormConfig?.dynamicForms?.[policeFormType]?.definition?.sections ?? [])
              .filter((section) => section.enabled !== false)
          : [];
        const nextPoliceRecords = toDynamicPoliceRecords(
          data.candidate.policeVerificationHistory,
        );
        const minimumPoliceRecords = policeSections.length
          ? Math.max(
              ...policeSections.map((section) =>
                section.repeatable === true ? section.minItems ?? 0 : 1,
              ),
            )
          : 0;
        while (nextPoliceRecords.length < minimumPoliceRecords) {
          nextPoliceRecords.push(emptyDynamicPoliceRecord());
        }
        setDynamicPoliceRecords(nextPoliceRecords);
        setDynamicPoliceBaseline(nextPoliceRecords);
        setSavedDynamicPoliceIds(
          (data.candidate.policeVerificationHistory ?? []).map((record) => record.id),
        );
        setEducationRecords(nextEducationRecords);
        setEducationBaseline(nextEducationRecords);
        const nextReferences = toReferenceForms(data.candidate.referenceChecks);
        if (nextReferences.length === 0) nextReferences.push(emptyReference());
        setReferenceChecks(nextReferences);
        setReferenceBaseline(nextReferences);
      }
    },
    [token],
  );

  const refreshPortal = useCallback(async () => {
    try {
      await fetchPortal(false);
    } catch {
      // Keep showing the current data if a background refresh fails.
    }
  }, [fetchPortal]);

  useEffect(() => {
    if (!token) return undefined;
    let active = true;
    (async () => {
      try {
        await fetchPortal(true);
      } catch (requestError: unknown) {
        if (active)
          setError(requestMessage(requestError, 'This portal link is no longer available.'));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [token, fetchPortal]);

  useEffect(() => {
    if (!message) return undefined;
    const timer = setTimeout(() => setMessage(''), 6000);
    return () => clearTimeout(timer);
  }, [message]);

  const accent = useMemo(() => safeColor(portal?.company.primaryColor), [portal]);
  const candidateFormConfig = portal?.candidateFormConfig ?? DEFAULT_CANDIDATE_FORM_CONFIG;
  const addressFormDefinition =
    candidateFormConfig.dynamicForms?.ADDRESS?.definition ?? {
      sections: [
        {
          id: 'address',
          label: 'Address details',
          fields: DEFAULT_ADDRESS_FORM_FIELDS,
          documents: DEFAULT_ADDRESS_FORM_DOCUMENTS,
        },
      ],
    };
  const addressFormSections = addressFormDefinition.sections.filter((section) => section.enabled !== false);
  const addressFormFields = addressFormSections.flatMap((section) =>
    section.fields.filter((field) => {
      if (field.enabled === false) return false;
      if (field.key.startsWith('current_') || field.key === 'residence_type')
        return candidateFormConfig.address.currentAddressEnabled;
      if (field.key.startsWith('permanent_')) return candidateFormConfig.address.permanentAddressEnabled;
      return true;
    }),
  );
  const addressFormDocuments = addressFormSections.flatMap((section) =>
    (section.documents ?? []).filter((document) => {
      if (document.enabled === false) return false;
      if (document.code === 'CURRENT_ADDRESS_PROOF')
        return candidateFormConfig.address.currentAddressEnabled;
      if (document.code === 'PERMANENT_ADDRESS_PROOF')
        return candidateFormConfig.address.permanentAddressEnabled;
      return true;
    }),
  );
  const referenceFieldConfig = candidateFormConfig.referenceFields;
  const dynamicReferenceSections =
    candidateFormConfig.dynamicForms?.REFERENCE?.enabled !== false
      ? (candidateFormConfig.dynamicForms?.REFERENCE?.definition?.sections ?? []).filter(
          (section) => section.enabled !== false,
        )
      : [];
  const usesDynamicReferenceForm = dynamicReferenceSections.length > 0;
  const referenceRepeatable = !usesDynamicReferenceForm ||
    dynamicReferenceSections.some((section) => section.repeatable === true);
  const referenceMaximum = usesDynamicReferenceForm
    ? Math.min(
        5,
        ...dynamicReferenceSections
          .filter((section) => section.repeatable === true)
          .map((section) => section.maxItems ?? 5),
      )
    : 5;
  const referenceMinimum = usesDynamicReferenceForm
    ? Math.max(
        ...dynamicReferenceSections.map((section) =>
          section.repeatable === true ? section.minItems ?? 0 : 1,
        ),
      )
    : 0;
  const referenceRequirementCode = (sectionId: string, documentCode: string) =>
    `CLIENT_REFERENCE:${sectionId}:${documentCode}`;
  const maxPastEmploymentRecords = candidateFormConfig.maxPastEmploymentRecords ?? 9;
  const minPastEmploymentRecords = candidateFormConfig.minPastEmploymentRecords ?? 1;
  const pastEmploymentEnabled = candidateFormConfig.pastEmploymentEnabled !== false;
  const currentEmploymentEnabled = candidateFormConfig.currentEmploymentEnabled !== false;
  const fresherOptionEnabled = candidateFormConfig.fresherOptionEnabled !== false;
  const isFresher = fresherOptionEnabled && form.isFresher === 'true';
  const configuredPoliceCheckTypes = ['POLICE', 'POLICE_VERIFICATION', 'POLICE_RECORD'];
  const requestedPoliceCheckTypes =
    portal?.case?.checks?.filter((type) => configuredPoliceCheckTypes.includes(type)) ?? [];
  const policeCheckTypeOrder = requestedPoliceCheckTypes.length
    ? requestedPoliceCheckTypes
    : portal?.case
      ? []
      : configuredPoliceCheckTypes;
  const hasConfiguredPoliceForm = (type: string) =>
    candidateFormConfig.dynamicForms?.[type]?.enabled !== false &&
    candidateFormConfig.dynamicForms?.[type]?.definition?.sections?.some(
      (section) => section.enabled !== false,
    );
  const dynamicPoliceCheckType =
    policeCheckTypeOrder.find(hasConfiguredPoliceForm) ??
    configuredPoliceCheckTypes.find(hasConfiguredPoliceForm) ??
    policeCheckTypeOrder[0] ??
    'POLICE';
  const dynamicPoliceSections =
    (!portal?.case || requestedPoliceCheckTypes.length > 0) &&
    candidateFormConfig.dynamicForms?.[dynamicPoliceCheckType]?.enabled !== false
      ? (candidateFormConfig.dynamicForms?.[dynamicPoliceCheckType]?.definition?.sections ?? [])
          .filter((section) => section.enabled !== false)
      : [];
  const usesDynamicPoliceForm = dynamicPoliceSections.length > 0;
  const dynamicPoliceMinimum = usesDynamicPoliceForm
    ? Math.max(
        ...dynamicPoliceSections.map((section) =>
          section.repeatable === true ? section.minItems ?? 0 : 1,
        ),
      )
    : 0;
  const dynamicPoliceMaximum = usesDynamicPoliceForm
    ? Math.min(
        50,
        ...dynamicPoliceSections.map((section) =>
          section.repeatable === true ? section.maxItems ?? 10 : 1,
        ),
      )
    : 0;
  const dynamicEmploymentSections =
    candidateFormConfig.dynamicForms?.EMPLOYMENT?.enabled !== false
      ? (candidateFormConfig.dynamicForms?.EMPLOYMENT?.definition?.sections ?? []).filter(
          (section) => section.enabled !== false,
        )
      : [];
  const usesDynamicEmploymentForm = dynamicEmploymentSections.length > 0;
  const dynamicEmploymentFields = Array.from(
    new Map(
      dynamicEmploymentSections
        .flatMap((section) => section.fields)
        .filter(
          (field) =>
            field.enabled !== false &&
            (currentEmploymentEnabled || !CURRENT_EMPLOYMENT_STATUS_KEYS.has(field.key)),
        )
        .map((field) => [field.key, field]),
    ).values(),
  );
  const dynamicEmploymentMinimum = usesDynamicEmploymentForm
    ? Math.max(
        ...dynamicEmploymentSections.map((section) =>
          section.repeatable === true ? section.minItems ?? 0 : 1,
        ),
      )
    : minPastEmploymentRecords;
  const configuredDynamicEmploymentMaximum = usesDynamicEmploymentForm
    ? Math.min(
        50,
        ...dynamicEmploymentSections.map((section) =>
          section.repeatable === true ? section.maxItems ?? 10 : 1,
        ),
      )
    : maxPastEmploymentRecords;
  const dynamicEmploymentMaximum =
    currentEmploymentEnabled && !pastEmploymentEnabled
      ? Math.min(1, configuredDynamicEmploymentMaximum)
      : !currentEmploymentEnabled && !pastEmploymentEnabled
        ? 0
        : configuredDynamicEmploymentMaximum;
  const dynamicEmploymentRecordIsCurrent = (record: DynamicEmploymentRecord, index: number) => {
    if (!currentEmploymentEnabled) return false;
    const statusField = dynamicEmploymentFields.find((field) =>
      CURRENT_EMPLOYMENT_STATUS_KEYS.has(field.key),
    );
    if (statusField) {
      if (record[statusField.key] === 'Yes' || record[statusField.key] === true) return true;
      if (
        (record[statusField.key] === undefined || record[statusField.key] === '') &&
        !pastEmploymentEnabled
      ) {
        return true;
      }
      return false;
    }
    return record.isCurrent === true || index === 0;
  };
  const visibleDynamicEmploymentRecords = dynamicEmploymentRecords.filter((record, index) => {
    const isCurrent = dynamicEmploymentRecordIsCurrent(record, index);
    return isCurrent ? currentEmploymentEnabled : pastEmploymentEnabled;
  });
  const dynamicEmploymentRecordHasDetails = (record: DynamicEmploymentRecord) =>
    dynamicEmploymentFields.some((field) => {
      if (CURRENT_EMPLOYMENT_STATUS_KEYS.has(field.key)) return false;
      const value = record[field.key];
      if (field.type === 'gps') return hasGpsCoordinates(value);
      return typeof value === 'string'
        ? value.trim().length > 0
        : value !== null && value !== undefined && value !== false;
    });
  const dynamicPoliceRecordHasDetails = (record: DynamicPoliceRecord) =>
    dynamicPoliceSections.some((section) =>
      section.fields.some((field) => {
        if (field.enabled === false) return false;
        const value = record[field.key];
        if (field.type === 'gps') return hasGpsCoordinates(value);
        if (field.type === 'checkbox') return value === true;
        return typeof value === 'string'
          ? value.trim().length > 0
          : value !== null && value !== undefined;
      }),
    );
  const policeHistoryPayload = (includeRecordId?: string) =>
    dynamicPoliceRecords
      .filter(
        (record) =>
          dynamicPoliceRecordHasDetails(record) ||
          savedDynamicPoliceIds.includes(record.id) ||
          record.id === includeRecordId ||
          (portal?.documents ?? []).some(
            (document) =>
              document.documentRequirementCode?.startsWith('CLIENT_POLICE:') &&
              document.documentNumber === record.id,
          ),
      )
      .map((record) => ({
        id: record.id,
        ...Object.fromEntries(
          dynamicPoliceSections
            .flatMap((dynamicSection) => dynamicSection.fields)
            .filter((field) => field.enabled !== false)
            .map((field) => [field.key, record[field.key] ?? '']),
        ),
      }));
  const employmentRequirementCode = (sectionId: string, documentCode: string) =>
    `CLIENT_EMPLOYMENT:${sectionId}:${documentCode}`;
  const policeRequirementCode = (sectionId: string, documentCode: string) =>
    `CLIENT_POLICE:${dynamicPoliceCheckType}:${sectionId}:${documentCode}`;
  const configuredField = useCallback(
    (
      field: FieldDef,
      key: CandidateFormRequiredFieldKey = field.key as CandidateFormRequiredFieldKey,
    ): FieldDef => ({
      ...field,
      required: candidateFormConfig.fields?.[key]?.required ?? field.required ?? false,
    }),
    [candidateFormConfig.fields],
  );
  const employmentRequirementKey = useCallback(
    (key: string): CandidateFormRequiredFieldKey =>
      (({
        currentEmployer: 'employerName',
        employeeDesignation: 'designation',
        employeeDepartment: 'department',
        joiningDate: 'startDate',
      })[key] ?? key) as CandidateFormRequiredFieldKey,
    [],
  );
  const educationRecordFields = EDUCATION_RECORD_FIELDS.flatMap((field) => {
    const key = field.key as CandidateEducationFieldKey;
    const fieldConfig = candidateFormConfig.educationFields?.[key];
    if (fieldConfig?.enabled === false) return [];
    return [
      {
        ...field,
        label: fieldConfig?.label || field.label,
        placeholder: fieldConfig?.placeholder ?? field.placeholder,
        options: fieldConfig?.options?.length ? fieldConfig.options : field.options,
        required:
          fieldConfig?.required ??
          candidateFormConfig.fields?.[key]?.required ??
          field.required ??
          false,
      },
    ];
  });
  const dynamicEducationSections =
    candidateFormConfig.dynamicForms?.EDUCATION?.enabled !== false
      ? (candidateFormConfig.dynamicForms?.EDUCATION?.definition?.sections ?? []).filter(
          (section) => section.enabled !== false,
        )
      : [];
  const usesDynamicEducationForm = dynamicEducationSections.length > 0;
  const educationRepeatable = !usesDynamicEducationForm ||
    dynamicEducationSections.some((section) => section.repeatable === true);
  const educationMinimum = usesDynamicEducationForm
    ? Math.max(
        ...dynamicEducationSections.map((section) =>
          section.repeatable === true ? section.minItems ?? 0 : 1,
        ),
      )
    : 0;
  const educationMaximum = usesDynamicEducationForm
    ? Math.min(
        50,
        ...dynamicEducationSections.map((section) =>
          section.repeatable === true ? section.maxItems ?? 10 : 1,
        ),
      )
    : 5;
  const educationRequirementCode = (sectionId: string, documentCode: string) =>
    `CLIENT_EDUCATION:${sectionId}:${documentCode}`;
  const educationSummaryFields = usesDynamicEducationForm
    ? dynamicEducationSections.flatMap((section) =>
        section.fields
          .filter((field) => field.enabled !== false)
          .map((field) => ({
            key: field.key,
            label: field.label,
            required: field.required,
          })),
      )
    : educationRecordFields;
  const configuredEmploymentField = useCallback(
    (field: FieldDef, employerType: 'current' | 'past'): FieldDef => {
      const key = employerType === 'current' ? employmentRequirementKey(field.key) : field.key;
      return {
        ...field,
        required:
          candidateFormConfig.employmentFieldRequirements?.[employerType]?.[
            key as keyof CandidateFormConfig['employmentFieldRequirements']['current']
          ] ?? false,
      };
    },
    [candidateFormConfig.employmentFieldRequirements, employmentRequirementKey],
  );
  const pastEmploymentFields = PAST_EMPLOYMENT_FIELDS.map((field) =>
    configuredEmploymentField(field, 'past'),
  );
  const customForms = candidateFormConfig.customForms ?? [];
  const identityConfigFor = (key: string) => candidateFormConfig[key as CandidateIdentityFieldKey];
  const selectedChecks = portal?.case?.checks ?? [];
  const checkTypesForCandidate = portal?.case ? selectedChecks : null;
  const candidateAccessibleCustomForms = getCandidateAccessibleCustomForms(
    customForms,
    candidateFormConfig,
    checkTypesForCandidate,
  );
  const isCheckRequested = (checkTypes: string[]) =>
    !portal?.case || selectedChecks.some((check) => checkTypes.includes(check));
  const isCategoryRequested = (category: CandidateCustomForm['category']) =>
    isCandidateFormCategoryRequested(category, checkTypesForCandidate);
  const customFormsFor = (category: CandidateCustomForm['category']) =>
    candidateAccessibleCustomForms.filter((form) => form.category === category);
  const hasClientFormFor = (category: CandidateCustomForm['category']) =>
    customFormsFor(category).length > 0;
  const bgvForms = getDisplayableCustomForms('BGV', customFormsFor('BGV'));
  const policeVerificationForms = getDisplayableCustomForms(
    'POLICE_VERIFICATION',
    customFormsFor('POLICE_VERIFICATION'),
  );
  const visibleTabs = TABS.filter(({ key }) => {
    if (key === 'policeVerification') {
      return usesDynamicPoliceForm || hasClientFormFor('POLICE_VERIFICATION');
    }
    if (key === 'address') {
      const addressPending = portal?.progress.pending.some((item) => item.category === 'ADDRESS');
      return (
        (candidateFormConfig.sections.address.enabled &&
          isCheckRequested(['ADDRESS', 'ADDRESS_VERIFICATION', 'ADDRESS_PHYSICAL', 'ADDRESS_DIGITAL'])) ||
        Boolean(addressPending)
      );
    }
    if (key === 'family') return candidateFormConfig.sections.family.enabled;
    if (key === 'reference') {
      return (
        dynamicReferenceSections.length > 0 ||
        (candidateFormConfig.sections.reference.enabled && isCategoryRequested('REFERENCE'))
      );
    }
    if (
      key === 'identity' ||
      key === 'bgv' ||
      key === 'court' ||
      key === 'cibil' ||
      key === 'world' ||
      key === 'socialMedia' ||
      key === 'otherChecks' ||
      key === 'education' ||
      key === 'employment'
    ) {
      const category = TAB_FORM_CATEGORIES[key];
      if (key === 'bgv' && !hasClientFormFor('BGV')) return false;
      if (key === 'court' && !hasClientFormFor('COURT')) return false;
      if (key === 'cibil' && !hasClientFormFor('CIBIL')) return false;
      if (key === 'world' && !hasClientFormFor('WORLD')) return false;
      if (key === 'socialMedia' && !hasClientFormFor('SOCIAL_MEDIA')) return false;
      if (key === 'otherChecks' && !hasClientFormFor('OTHER_CHECKS')) return false;
      return (
        candidateFormConfig.sections[key].enabled &&
        (!category || isCategoryRequested(category))
      );
    }
    if (key === 'consent') return true;
    return true;
  });
  const visibleTabKeys = visibleTabs.map(({ key }) => key).join('|');
  const currentTab = visibleTabKeys.split('|').includes(activeTab) ? activeTab : 'overview';
  const effectiveSectionFields = useMemo(
    () => ({
      ...SECTION_FIELDS,
      education: [],
      details: DETAILS_FIELDS.map((field) => configuredField(field)),
      family: FAMILY_FIELDS.filter(
        (field) => field.key !== 'spouseName' || form.maritalStatus === 'MARRIED',
      ).map((field) => configuredField(field)),
      identity: SECTION_FIELDS.identity
        .filter(
          (field) =>
            candidateFormConfig.sections.identity.enabled &&
            candidateFormConfig[field.key as CandidateIdentityFieldKey]?.enabled !== false,
        )
        .map((field) => ({
          ...field,
          required: candidateFormConfig[field.key as CandidateIdentityFieldKey]?.required ?? false,
        })),
      address: SECTION_FIELDS.address
        .filter(
          (field) =>
            candidateFormConfig.sections.address.enabled &&
            (field.key === 'currentAddress'
              ? candidateFormConfig.address.currentAddressEnabled
              : candidateFormConfig.address.permanentAddressEnabled),
        )
        .map((field) => ({
          ...field,
          required:
            field.key === 'currentAddress'
              ? candidateFormConfig.address.currentAddressRequired
              : candidateFormConfig.address.permanentAddressRequired,
        })),
      employment: usesDynamicEmploymentForm
        ? []
        : EMPLOYMENT_FIELDS.filter(
            (field) =>
              candidateFormConfig.currentEmploymentEnabled ||
              !CURRENT_EMPLOYMENT_FIELD_KEYS.has(field.key),
          ).map((field) => {
            const configured = configuredEmploymentField(field, 'current');
            return isFresher ? { ...configured, required: false } : configured;
          }),
      policeVerification: [],
    }),
    [
      candidateFormConfig,
      configuredField,
      configuredEmploymentField,
      isFresher,
      usesDynamicEmploymentForm,
      form.maritalStatus,
    ],
  );

  const dirtyBySection = useMemo(() => {
    const result = {} as Record<SectionKey, boolean>;
    SECTIONS.forEach((section) => {
      result[section] = effectiveSectionFields[section].some(
        (field) => (form[field.key] ?? '') !== (baseline[field.key] ?? ''),
      );
    });
    result.address =
      result.address ||
      (form.addressVerificationLocations ?? '') !== (baseline.addressVerificationLocations ?? '') ||
      JSON.stringify(addressDetails) !== JSON.stringify(addressDetailsBaseline);
    result.employment =
      result.employment ||
      (isFresher ? 'true' : 'false') !== (baseline.isFresher ?? 'false') ||
      (usesDynamicEmploymentForm
        ? JSON.stringify(dynamicEmploymentRecords) !== JSON.stringify(dynamicEmploymentBaseline)
        : JSON.stringify(pastEmployments) !== JSON.stringify(pastEmploymentBaseline));
    result.education = JSON.stringify(educationRecords) !== JSON.stringify(educationBaseline);
    result.policeVerification =
      JSON.stringify(dynamicPoliceRecords) !== JSON.stringify(dynamicPoliceBaseline);
    return result;
  }, [
    form,
    baseline,
    addressDetails,
    addressDetailsBaseline,
    effectiveSectionFields,
    isFresher,
    usesDynamicEmploymentForm,
    dynamicEmploymentRecords,
    dynamicEmploymentBaseline,
    pastEmployments,
    pastEmploymentBaseline,
    educationRecords,
    educationBaseline,
    dynamicPoliceRecords,
    dynamicPoliceBaseline,
  ]);
  const referencesWithDetails = (references: ReferenceForm[]) =>
    references.filter((reference) =>
      Object.entries(reference).some(
        ([key, value]) =>
          key !== 'id' &&
          (typeof value === 'boolean' ||
            (typeof value === 'string' && value.trim().length > 0) ||
            (typeof value === 'object' && value !== null)),
      ),
    );
  const referenceDirty =
    !isFresher &&
    JSON.stringify(referencesWithDetails(referenceChecks)) !==
    JSON.stringify(referencesWithDetails(referenceBaseline));
  const anyDirty = SECTIONS.some((section) => dirtyBySection[section]) || referenceDirty;
  const autoSaveSignature = JSON.stringify([
    form,
    addressDetails,
    pastEmployments,
    educationRecords,
    dynamicEmploymentRecords,
    dynamicPoliceRecords,
    referenceChecks,
  ]);

  useEffect(() => {
    if (!anyDirty) return undefined;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [anyDirty]);

  useEffect(() => {
    if (
      !anyDirty ||
      saving ||
      profileReadOnly ||
      autoSaveBlockedSignature.current === autoSaveSignature
    )
      return undefined;
    const activeSection = SECTIONS.find((item) => item === currentTab);
    const section =
      activeSection && dirtyBySection[activeSection]
        ? activeSection
        : SECTIONS.find((item) => dirtyBySection[item]);
    if (!section && !referenceDirty) return undefined;
    const timer = window.setTimeout(() => {
      const save = section
        ? saveSectionRef.current(section, true)
        : saveReferenceChecksRef.current(true);
      void save.then((saved) => {
        if (!saved) autoSaveBlockedSignature.current = autoSaveSignature;
      });
    }, 800);
    return () => window.clearTimeout(timer);
  }, [
    anyDirty,
    autoSaveSignature,
    currentTab,
    dirtyBySection,
    profileReadOnly,
    referenceDirty,
    saving,
  ]);

  const pendingByTab = useMemo(() => {
    const flags: Record<TabKey, boolean> = {
      overview: false,
      details: false,
      family: false,
      identity: false,
      address: false,
      education: false,
      employment: false,
      policeVerification: false,
      bgv: false,
      reference: false,
      court: false,
      cibil: false,
      world: false,
      socialMedia: false,
      otherChecks: false,
      documents: false,
      consent: false,
    };
    if (!portal) return flags;
    portal.progress.pending.forEach((item) => {
      flags[tabForPending(item, candidateFormConfig.sections.identity.enabled)] = true;
    });
    if (!portal.progress.profileComplete) flags.details = true;
    if (portal.case && !portal.progress.consentComplete) flags.consent = true;
    return flags;
  }, [portal, candidateFormConfig.sections.identity.enabled]);

  const educationDocuments = useMemo(
    () =>
      (portal?.documents ?? []).filter((document) =>
        EDUCATION_TYPES.includes(document.documentType),
      ),
    [portal],
  );
  const dynamicEducationDocuments = useMemo(
    () =>
      (portal?.documents ?? []).filter((document) =>
        document.documentRequirementCode?.startsWith('CLIENT_EDUCATION:'),
      ),
    [portal],
  );
  const dynamicEmploymentDocuments = useMemo(
    () =>
      (portal?.documents ?? []).filter((document) =>
        document.documentRequirementCode?.startsWith('CLIENT_EMPLOYMENT:'),
      ),
    [portal],
  );
  const dynamicPoliceDocuments = useMemo(
    () =>
      (portal?.documents ?? []).filter((document) =>
        document.documentRequirementCode?.startsWith('CLIENT_POLICE:'),
      ),
    [portal],
  );
  const employmentDocuments = useMemo(
    () =>
      (portal?.documents ?? []).filter((document) =>
        EMPLOYMENT_TYPES.includes(document.documentType) &&
        !document.documentRequirementCode?.startsWith('CLIENT_'),
      ),
    [portal],
  );
  const currentEmployerDocuments = employmentDocuments.filter(
    (document) =>
      document.documentNumber === CURRENT_EMPLOYMENT_RECORD_ID || !document.documentNumber,
  );
  const knownPastEmployerIds = new Set(pastEmployments.map((record) => record.id));
  const otherEmploymentDocuments = employmentDocuments.filter(
    (document) =>
      Boolean(document.documentNumber) &&
      document.documentNumber !== CURRENT_EMPLOYMENT_RECORD_ID &&
      !knownPastEmployerIds.has(document.documentNumber || ''),
  );
  const supportingDocumentsFor = (category: keyof typeof CHECK_SUPPORTING_DOCUMENT_CATEGORIES) =>
    portal?.documents.filter(
      (document) => document.documentNumber === `${CHECK_SUPPORTING_DOCUMENT_PREFIX}${category}`,
    ) ?? [];
  const supportingDocumentsSection = (
    category: keyof typeof CHECK_SUPPORTING_DOCUMENT_CATEGORIES,
  ) => (
    <SectionCard
      icon={Paperclip}
      title={`${CHECK_SUPPORTING_DOCUMENT_CATEGORIES[category]} supporting documents`}
      description="Upload any additional PDF or image that may help complete this verification. These uploads are optional."
    >
      <AttachmentUploader
        token={token}
        title="Upload supporting documents"
        description="Select any additional evidence requested for this check."
        types={['OTHER']}
        documentNumber={`${CHECK_SUPPORTING_DOCUMENT_PREFIX}${category}`}
        onUploaded={afterUpload}
        readOnly={uploadReadOnly}
      />
      <div className="mt-4">
        <DocumentList
          documents={supportingDocumentsFor(category)}
          emptyText="No supporting documents uploaded yet."
          onDeleteDocument={deleteUploadedDocument}
          deletingDocumentId={deletingDocumentId}
          readOnly={uploadReadOnly}
        />
      </div>
    </SectionCard>
  );
  const addressDocuments = useMemo(
    () =>
      (portal?.documents ?? []).filter((document) => ADDRESS_TYPES.includes(document.documentType)),
    [portal],
  );
  const configuredAddressVerificationLocations =
    candidateFormConfig.address.verificationLocations ?? [];
  const addressVerificationDocumentsFor = (location: 'current' | 'permanent') =>
    addressDocuments.filter(
      (document) =>
        document.documentNumber === `${ADDRESS_VERIFICATION_DOCUMENT_PREFIX}${location}`,
    );
  const addressUploadTypes = Array.from(
    new Set([
      ...candidateFormConfig.address.documents
        .filter((document) => document.enabled)
        .map((document) => document.type),
      ...(portal?.progress.pending ?? [])
        .filter(
          (item): item is PendingItem & { documentType: string } =>
            item.category === 'ADDRESS' && Boolean(item.documentType),
        )
        .map((item) => item.documentType),
    ]),
  );
  const requiredAddressUploadTypes = Array.from(
    new Set([
      ...candidateFormConfig.address.documents
        .filter((document) => document.enabled && document.required)
        .map((document) => document.type),
      ...(portal?.progress.pending ?? [])
        .filter(
          (item): item is PendingItem & { documentType: string } =>
            item.category === 'ADDRESS' &&
            !item.key.startsWith('address-verification-') &&
            item.key !== 'address-document-any' &&
            Boolean(item.documentType),
        )
        .map((item) => item.documentType),
    ]),
  );
  const requireAnyAddressDocument =
    candidateFormConfig.address.requireAnyDocument ||
    (portal?.progress.pending ?? []).some((item) => item.key === 'address-document-any');
  const addressProofTypes = addressUploadTypes.filter(
    (type) => type !== 'RENT_AGREEMENT' && type !== 'GPS_ADDRESS_PHOTO',
  );
  const requiredAddressProofTypes = requiredAddressUploadTypes.filter((type) =>
    addressProofTypes.includes(type),
  );
  const addressDocumentIsRequired = (type: string) =>
    candidateFormConfig.address.documents.some(
      (document) => document.type === type && document.enabled && document.required,
    );
  const employmentUploadTypes = Array.from(
    new Set([
      ...candidateFormConfig.employmentDocuments
        .filter((document) => document.enabled)
        .map((document) => document.type),
      ...(portal?.progress.pending ?? [])
        .filter(
          (item): item is PendingItem & { documentType: string } =>
            item.category === 'EMPLOYMENT' && Boolean(item.documentType),
        )
        .map((item) => item.documentType),
    ]),
  );
  const isEmploymentEmployerRequirementApplied = (employerIndex: number) => {
    const includeCurrentEmployer =
      candidateFormConfig.currentEmploymentEnabled &&
      candidateFormConfig.includeCurrentEmployerInDocumentRequirements;
    if (employerIndex === 0) return includeCurrentEmployer;
    const requiredPastEmployerCount = Math.max(
      0,
      candidateFormConfig.requiredEmploymentEmployerCount - (includeCurrentEmployer ? 1 : 0),
    );
    return employerIndex - 1 < requiredPastEmployerCount;
  };
  const requiredEmploymentTypesFor = (employerIndex: number) =>
    isEmploymentEmployerRequirementApplied(employerIndex) && !isFresher
      ? Array.from(
          new Set(
            candidateFormConfig.employmentDocuments
              .filter((document) => document.enabled && document.required)
              .map((document) => document.type),
          ),
        )
      : [];
  const requireAnyEmploymentDocument = candidateFormConfig.requireEmploymentDocumentPerEmployer;
  const requireAnyEmploymentDocumentFor = (employerIndex: number) =>
    !isFresher &&
    requireAnyEmploymentDocument &&
    isEmploymentEmployerRequirementApplied(employerIndex);
  const requiredEducationUploadTypes = (portal?.progress.pending ?? []).flatMap((item) =>
    item.category === 'EDUCATION' && item.documentType ? [item.documentType] : [],
  );
  const educationUploadTypes = Array.from(
    new Set([
      ...candidateFormConfig.educationDocuments
        .filter((document) => document.enabled)
        .map((document) => document.type),
      ...(portal?.progress.pending ?? [])
        .filter(
          (item): item is PendingItem & { documentType: string } =>
            item.category === 'EDUCATION' && Boolean(item.documentType),
        )
        .map((item) => item.documentType),
    ]),
  );
  const educationDocumentLabels = Object.fromEntries(
    candidateFormConfig.educationDocuments.map((document) => [document.type, document.label]),
  );
  const candidatePortalDocumentLabel = (document: PortalDocument): string | undefined => {
    const dynamicDocumentLabel = candidateDynamicDocumentLabel(
      document,
      candidateFormConfig.dynamicForms,
    );
    const isEducationDocument =
      document.documentRequirementCode?.startsWith('CLIENT_EDUCATION:') ||
      EDUCATION_TYPES.includes(document.documentType);
    const label =
      dynamicDocumentLabel ??
      (EDUCATION_TYPES.includes(document.documentType)
        ? educationDocumentLabels[document.documentType] ??
          candidateDocumentTypeLabel(document, customForms, candidateFormConfig.dynamicForms)
        : undefined);
    if (!label) return undefined;
    if (!isEducationDocument) return label;

    const record = educationRecords.find((item) => item.id === document.documentNumber);
    if (!record) return label;
    const courseTypeField = dynamicEducationSections
      .flatMap((section) => section.fields)
      .find(
        (field) =>
          ['qualification', 'courseType', 'course_type'].includes(field.key) ||
          /course\s*type|qualification/i.test(field.label),
      );
    const rawCourseType =
      record.qualification ??
      record.courseType ??
      record.course_type ??
      (courseTypeField ? record[courseTypeField.key] : undefined);
    const courseType = typeof rawCourseType === 'string' ? rawCourseType.trim() : '';
    return courseType ? `${courseType} ${label}` : label;
  };
  const run = async (action: () => Promise<void>): Promise<boolean> => {
    setSaving(true);
    setError('');
    setMessage('');
    try {
      await action();
      await fetchPortal(false);
      return true;
    } catch (requestError: unknown) {
      setError(requestMessage(requestError, 'Something went wrong. Please try again.'));
      return false;
    } finally {
      setSaving(false);
    }
  };

  const setField = (key: string, value: string) => {
    const field = FIELD_BY_KEY[key];
    setForm((previous) => ({ ...previous, [key]: field?.format ? field.format(value) : value }));
    setFieldErrors((previous) => {
      if (!previous[key]) return previous;
      const next = { ...previous };
      delete next[key];
      return next;
    });
  };

  const addressFieldIsVisible = (field: { visibleWhen?: CandidateDynamicField['visibleWhen'] }) =>
    !field.visibleWhen ||
    (field.visibleWhen.field === 'permanent_same_as_current' &&
      !addressFormFields.some((item) => item.key === 'permanent_same_as_current')) ||
    addressDetails[field.visibleWhen.field] === field.visibleWhen.equals;
  const permanentAddressDetailsVisible = addressFormFields.some(
    (field) =>
      field.key.startsWith('permanent_') &&
      field.key !== 'permanent_same_as_current' &&
      addressFieldIsVisible(field),
  );

  const addressSummaryFor = (location: 'current' | 'permanent') => {
    const prefix = location === 'current' ? 'current' : 'permanent';
    const value = (key: string) => {
      const current = addressDetails[key];
      return typeof current === 'string' || typeof current === 'number' ? String(current).trim() : '';
    };
    const line = value(`${prefix}_address_line`);
    const cityStatePostal = [
      value(`${prefix}_city`),
      value(`${prefix}_state`),
      value(`${prefix}_postal_code`),
    ]
      .filter(Boolean)
      .join(', ');
    const residence = value(location === 'current' ? 'residence_type' : 'permanent_residence_type');
    return [line, cityStatePostal, residence].filter(Boolean).join(', ');
  };

  const setAddressDetail = (key: string, value: unknown) => {
    setAddressDetails((previous) => {
      const next = { ...previous, [key]: value };
      if (key === 'permanent_same_as_current' && value === 'Yes') {
        [
          ['current_address_line', 'permanent_address_line'],
          ['current_city', 'permanent_city'],
          ['current_state', 'permanent_state'],
          ['current_postal_code', 'permanent_postal_code'],
          ['residence_type', 'permanent_residence_type'],
        ].forEach(([currentKey, permanentKey]) => {
          next[permanentKey] = next[currentKey] ?? '';
        });
      } else if (
        String(previous.permanent_same_as_current ?? '') === 'Yes' &&
        (key.startsWith('current_') || key === 'residence_type')
      ) {
        const permanentKey =
          key === 'residence_type' ? 'permanent_residence_type' : key.replace(/^current_/, 'permanent_');
        next[permanentKey] = value;
      }
      return next;
    });
    if (key === 'current_address_line') {
      setForm((previous) => ({ ...previous, currentAddress: String(value ?? '') }));
    }
    if (key === 'permanent_address_line') {
      setForm((previous) => ({ ...previous, permanentAddress: String(value ?? '') }));
    }
    setFieldErrors((previous) => {
      if (!previous[`address_${key}`]) return previous;
      const next = { ...previous };
      delete next[`address_${key}`];
      return next;
    });
  };

  const getAddressVerificationLocations = (): ('current' | 'permanent')[] =>
    configuredAddressVerificationLocations.length
      ? configuredAddressVerificationLocations
      : ((form.addressVerificationLocations ?? '')
          .split(',')
          .filter(
            (location) =>
              (location === 'current' && candidateFormConfig.address.currentAddressEnabled) ||
              (location === 'permanent' && candidateFormConfig.address.permanentAddressEnabled),
          ) as ('current' | 'permanent')[]);

  const updateFresherStatus = (checked: boolean) => {
    setForm((previous) => ({
      ...previous,
      isFresher: checked ? 'true' : 'false',
    }));
    if (!checked) {
      if (usesDynamicEmploymentForm) {
        setDynamicEmploymentRecords((previous) => {
          const next = [...previous];
          while (next.length < dynamicEmploymentMinimum) {
            next.push(emptyDynamicEmploymentRecord());
          }
          return next;
        });
      } else {
        setPastEmployments((previous) => {
          const next = [...previous];
          while (next.length < minPastEmploymentRecords) {
            next.push(emptyPastEmployment());
          }
          return next;
        });
      }
      return;
    }
    setFieldErrors((previous) =>
      Object.fromEntries(
        Object.entries(previous).filter(
          ([key]) => !key.startsWith('past_') && !key.startsWith('employment_'),
        ),
      ),
    );
  };

  // Each tab saves only its own fields, so one section can never block another.
  const saveSection = async (section: SectionKey, automatic = false): Promise<boolean> => {
    const fields = effectiveSectionFields[section];
    const found =
      section === 'address'
        ? Object.fromEntries(
            addressFormFields.flatMap((field) => {
              if (automatic || !field.required || !addressFieldIsVisible(field)) return [];
              const value = addressDetails[field.key];
              const missing =
                field.type === 'checkbox'
                  ? value !== true
                  : value === null || value === undefined || String(value).trim() === '';
              return missing
                ? [[`address_${field.key}`, `${field.label} is required.`]]
                : [];
            }),
          )
        : section === 'education'
        ? Object.fromEntries(
            educationRecords.flatMap((record) =>
              (usesDynamicEducationForm
                ? dynamicEducationSections.flatMap((section) =>
                    section.fields
                      .filter(
                        (field) =>
                          field.enabled !== false &&
                          (!field.visibleWhen ||
                            record[field.visibleWhen.field] === field.visibleWhen.equals),
                      )
                      .map((field) => ({
                        key: field.key,
                        label: field.label,
                        required: field.required,
                        type: field.type,
                      })),
                  )
                : educationRecordFields
              ).flatMap((field) => {
                const value = record[field.key];
                const hasValue =
                  field.type === 'gps'
                    ? hasGpsCoordinates(value)
                    : field.type === 'checkbox'
                    ? value === true
                    : typeof value === 'string'
                      ? value.trim().length > 0
                      : value !== undefined && value !== null;
                const problem =
                  !automatic && !hasValue && field.required
                    ? `${field.label} is required.`
                    : null;
                return problem ? [[`education_${record.id}_${field.key}`, problem]] : [];
              }),
            ),
          )
        : validateFields(form, fields, automatic);
    if (section === 'employment' && usesDynamicEmploymentForm) {
      const currentRecords = visibleDynamicEmploymentRecords.filter((record, index) =>
        dynamicEmploymentRecordIsCurrent(record, index),
      );
      if (currentRecords.length > 1) {
        found.employment_current_limit = 'Only one employer can be marked as current.';
      }
      if (visibleDynamicEmploymentRecords.length > dynamicEmploymentMaximum) {
        found.employment_record_limit = `Remove employer records so no more than ${dynamicEmploymentMaximum} remain.`;
      }
      const recordsWithDetails = visibleDynamicEmploymentRecords.filter(
        (record) =>
          dynamicEmploymentRecordHasDetails(record) ||
          dynamicEmploymentDocuments.some((document) => document.documentNumber === record.id),
      );
      if (
        !automatic &&
        !isFresher &&
        (currentEmploymentEnabled || pastEmploymentEnabled) &&
        recordsWithDetails.length < dynamicEmploymentMinimum
      ) {
        found.employment_records_required = `Add at least ${dynamicEmploymentMinimum} employer record${dynamicEmploymentMinimum === 1 ? '' : 's'}.`;
      }
      if (!isFresher) {
        visibleDynamicEmploymentRecords.forEach((record) => {
          dynamicEmploymentSections.forEach((dynamicSection) => {
            dynamicSection.fields
              .filter(
                (field) =>
                  field.enabled !== false &&
                  field.required &&
                  (currentEmploymentEnabled ||
                    !CURRENT_EMPLOYMENT_STATUS_KEYS.has(field.key)) &&
                  (!field.visibleWhen ||
                    record[field.visibleWhen.field] === field.visibleWhen.equals),
              )
              .forEach((field) => {
                const value = record[field.key];
                const hasValue =
                  field.type === 'checkbox'
                    ? value === true
                    : typeof value === 'string'
                      ? value.trim().length > 0
                      : value !== null && value !== undefined;
                if (!automatic && !hasValue) {
                  found[`employment_${record.id}_${field.key}`] =
                    `${field.label} is required.`;
                }
              });
          });
        });
      }
    } else if (section === 'employment') {
      if (pastEmploymentEnabled && pastEmployments.length > maxPastEmploymentRecords) {
        found.past_employment_limit = `Remove past employer records so no more than ${maxPastEmploymentRecords} remain.`;
      }
      if (pastEmploymentEnabled && !isFresher) {
        pastEmployments.forEach((record, index) => {
          const recordStarted = hasPastEmploymentDetails(record);
          pastEmploymentFields.forEach((field) => {
            const value = record[field.key as keyof PastEmploymentForm].trim();
            const isRequired =
              !automatic &&
              ((field.required && recordStarted) ||
                (field.key === 'employerName' && index < minPastEmploymentRecords));
            const problem =
              !value && isRequired
                ? `${field.label} is required.`
                : value
                  ? field.validate?.(value)
                  : null;
            if (problem) found[`past_${index}_${field.key}`] = problem;
          });
        });
      }
    }
    if (section === 'policeVerification' && usesDynamicPoliceForm) {
      const recordsWithDetails = dynamicPoliceRecords.filter(
        (record) =>
          dynamicPoliceRecordHasDetails(record) ||
          dynamicPoliceDocuments.some((document) => document.documentNumber === record.id),
      );
      if (
        !automatic &&
        recordsWithDetails.length < dynamicPoliceMinimum
      ) {
        found.police_records_required =
          `Add at least ${dynamicPoliceMinimum} police verification record${dynamicPoliceMinimum === 1 ? '' : 's'}.`;
      }
      if (recordsWithDetails.length > dynamicPoliceMaximum) {
        found.police_record_limit =
          `Remove records so no more than ${dynamicPoliceMaximum} police verification addresses remain.`;
      }
      dynamicPoliceRecords.forEach((record, recordIndex) => {
        const hasDetails =
          dynamicPoliceRecordHasDetails(record) ||
          dynamicPoliceDocuments.some((document) => document.documentNumber === record.id);
        if (automatic || (!hasDetails && recordIndex >= dynamicPoliceMinimum)) return;
        dynamicPoliceSections.forEach((dynamicSection) => {
          dynamicSection.fields
            .filter(
              (field) =>
                field.enabled !== false &&
                field.required &&
                (!field.visibleWhen ||
                  record[field.visibleWhen.field] === field.visibleWhen.equals),
            )
            .forEach((field) => {
              const value = record[field.key];
              const hasValue =
                field.type === 'gps'
                  ? hasGpsCoordinates(value)
                  : field.type === 'checkbox'
                    ? value === true
                    : typeof value === 'string'
                      ? value.trim().length > 0
                      : value !== null && value !== undefined;
              if (!hasValue) {
                found[`police_${record.id}_${field.key}`] = `${field.label} is required.`;
              }
            });
        });
        const from = record.duration_from;
        const to = record.duration_to;
        if (
          typeof from === 'string' &&
          typeof to === 'string' &&
          from &&
          to &&
          to < from
        ) {
          found[`police_${record.id}_duration`] =
            'Duration end date must be on or after the start date.';
        }
      });
    }
    if (
      section === 'education' &&
      !automatic &&
      educationRecords.length === 0 &&
      (usesDynamicEducationForm
        ? dynamicEducationSections.some((dynamicSection) =>
            dynamicSection.fields.some(
              (field) => field.enabled !== false && field.required,
            ),
          )
        : educationRecordFields.some((field) => field.required))
    ) {
      found.education_required =
        'Add at least one education record to complete the required education fields.';
    }
    setFieldErrors((previous) => {
      const next = { ...previous };
      fields.forEach((field) => delete next[field.key]);
      Object.keys(previous)
        .filter((key) => key.startsWith('education_'))
        .forEach((key) => delete next[key]);
      Object.keys(previous)
        .filter((key) => key.startsWith('address_'))
        .forEach((key) => delete next[key]);
      if (section === 'employment') {
        Object.keys(previous)
          .filter((key) => key.startsWith('past_') || key.startsWith('employment_'))
          .forEach((key) => delete next[key]);
      }
      if (section === 'policeVerification') {
        Object.keys(previous)
          .filter((key) => key.startsWith('police_'))
          .forEach((key) => delete next[key]);
      }
      return { ...next, ...found };
    });
    if (Object.keys(found).length) {
      if (!automatic) {
        setMessage('');
        setError('Please correct the highlighted fields.');
        const firstError = Object.keys(found)[0];
        setActiveTab(
          section === 'education' ||
          section === 'policeVerification' ||
          firstError.startsWith('past_') ||
          firstError.startsWith('employment_')
            ? section
            : (SECTION_OF_KEY[firstError] ?? section),
        );
      }
      return false;
    }
    const payload: Record<string, unknown> = {};
    const saved: FormState = {};
    fields.forEach((field) => {
      if (field.readOnly) return;
      const raw = (form[field.key] ?? '').trim();
      saved[field.key] = raw;
      const value = field.normalize ? field.normalize(raw) : raw;
      if (value === '' && DATE_KEYS.has(field.key)) return;
      payload[field.key] =
        section === 'family' && field.key === 'childrenCount'
          ? value === ''
            ? null
            : Number(value)
          : value;
    });
    if (section === 'family' && form.maritalStatus !== 'MARRIED') {
      payload.spouseName = '';
      saved.spouseName = '';
      setForm((previous) => ({ ...previous, spouseName: '' }));
    }
    if (section === 'address') {
      saved.addressVerificationLocations = getAddressVerificationLocations().join(',');
      payload.addressVerificationLocations = getAddressVerificationLocations();
      payload.addressDetails = addressDetails;
      saved.currentAddress = String(addressDetails.current_address_line ?? '');
      saved.permanentAddress =
        addressDetails.permanent_same_as_current === 'Yes'
          ? String(addressDetails.current_address_line ?? '')
          : String(addressDetails.permanent_address_line ?? '');
    }
    if (section === 'education') {
      const educationRecordHasValue = (record: EducationRecord) =>
        Object.entries(record).some(
          ([key, value]) =>
            key !== 'id' &&
            (typeof value === 'string'
              ? value.trim().length > 0
              : value !== null && value !== undefined && value !== false),
        );
      const records = educationRecords
        .filter(
          (record) =>
            educationRecordHasValue(record) ||
            educationDocuments.some((document) => document.documentNumber === record.id) ||
            dynamicEducationDocuments.some((document) => document.documentNumber === record.id),
        )
        .map((record) =>
          usesDynamicEducationForm
            ? {
                id: record.id,
                ...Object.fromEntries(
                  dynamicEducationSections
                    .flatMap((dynamicSection) => dynamicSection.fields)
                    .filter((field) => field.enabled !== false)
                    .map((field) => [field.key, record[field.key] ?? '']),
                ),
              }
            : record,
        );
      const first = records[0];
      const educationValue = (key: string) => {
        const aliases: Record<string, string[]> = {
          qualification: ['qualification', 'education_level'],
          courseName: ['courseName', 'course_name', 'degree_name'],
          institutionName: ['institutionName', 'institution_name', 'school_name'],
          universityName: ['universityName', 'university_name', 'board_name'],
          yearOfPassing: ['yearOfPassing', 'year_of_passing', 'completion_year'],
          gradeOrPercentage: ['gradeOrPercentage', 'grade_or_percentage', 'percentage', 'cgpa'],
        };
        const keys = aliases[key] ?? [key];
        const dynamicKey = dynamicEducationSections
          .flatMap((dynamicSection) => dynamicSection.fields)
          .find((field) => keys.includes(field.key))?.key;
        const value = usesDynamicEducationForm
          ? (first as Record<string, unknown> | undefined)?.[dynamicKey ?? '']
          : (first as Record<string, unknown> | undefined)?.[key];
        return typeof value === 'string' ? value : '';
      };
      payload.educationHistory = records;
      payload.highestQualification = educationValue('qualification');
      payload.courseName = educationValue('courseName');
      payload.institutionName = educationValue('institutionName');
      payload.universityName = educationValue('universityName');
      payload.yearOfPassing = educationValue('yearOfPassing');
      payload.gradeOrPercentage = educationValue('gradeOrPercentage');
      saved.highestQualification = educationValue('qualification');
      saved.courseName = educationValue('courseName');
      saved.institutionName = educationValue('institutionName');
      saved.universityName = educationValue('universityName');
      saved.yearOfPassing = educationValue('yearOfPassing');
      saved.gradeOrPercentage = educationValue('gradeOrPercentage');
    }
    if (section === 'policeVerification' && usesDynamicPoliceForm) {
      payload.policeVerificationHistory = policeHistoryPayload();
    }
    if (section === 'employment') {
      saved.isFresher = isFresher ? 'true' : 'false';
      if (usesDynamicEmploymentForm) {
        const records = isFresher
          ? [
              {
                id: CURRENT_EMPLOYMENT_RECORD_ID,
                isCurrent: true,
                isFresher: true,
              },
            ]
          : dynamicEmploymentRecords
              .map((record, index) => ({ record, index }))
              .filter(({ record, index }) => {
                const isCurrent = dynamicEmploymentRecordIsCurrent(record, index);
                if (isCurrent ? !currentEmploymentEnabled : !pastEmploymentEnabled) return false;
                return (
                  dynamicEmploymentRecordHasDetails(record) ||
                  dynamicEmploymentDocuments.some(
                    (document) => document.documentNumber === record.id,
                  )
                );
              })
              .map(({ record, index }) => ({
                ...record,
                isCurrent: dynamicEmploymentRecordIsCurrent(record, index),
                isFresher: false,
              }));
        payload.employmentHistory = records;
      } else {
      const currentEmployer = {
        id: CURRENT_EMPLOYMENT_RECORD_ID,
        isCurrent: true,
        isFresher,
        employerName: form.currentEmployer?.trim() || null,
        employeeId: form.employeeId?.trim() || null,
        designation: form.employeeDesignation?.trim() || null,
        department: form.employeeDepartment?.trim() || null,
        employmentType: form.employmentType?.trim() || null,
        startDate: form.joiningDate?.trim() || null,
        endDate: null,
        workLocation: form.workLocation?.trim() || null,
        employerHrName: form.employerHrName?.trim() || null,
        employerHrPhone: form.employerHrPhone?.trim() || null,
        employerHrEmail: form.employerHrEmail?.trim().toLowerCase() || null,
      };

      const pastRecords = pastEmploymentEnabled && !isFresher
        ? pastEmployments
        .filter(
          (record) =>
            hasPastEmploymentDetails(record) ||
            employmentDocuments.some((document) => document.documentNumber === record.id),
        )
        .map((record) => ({ ...record, isCurrent: false }))
        : [];
      payload.employmentHistory = [currentEmployer, ...pastRecords];
      }
    }
    return run(async () => {
      await api.patch(`/candidate-portal/${token}/profile`, payload);
      if (section === 'employment' && usesDynamicEmploymentForm) {
        const savedRecords = Array.isArray(payload.employmentHistory)
          ? payload.employmentHistory
          : [];
        setSavedDynamicEmploymentIds(
          savedRecords.flatMap((record) =>
            record && typeof record === 'object' && typeof record.id === 'string'
              ? [record.id]
              : [],
          ),
        );
      }
      setBaseline((previous) => ({ ...previous, ...saved }));
      setForm((previous) => {
        const next = { ...previous };
        Object.entries(saved).forEach(([key, value]) => {
          if ((previous[key] ?? '') === (form[key] ?? '')) next[key] = value;
        });
        if (section === 'address') {
          setAddressDetailsBaseline(addressDetails);
          setForm((previous) => ({
            ...previous,
            currentAddress: String(addressDetails.current_address_line ?? ''),
            permanentAddress:
              addressDetails.permanent_same_as_current === 'Yes'
                ? String(addressDetails.current_address_line ?? '')
                : String(addressDetails.permanent_address_line ?? ''),
          }));
        }
        return next;
      });
      if (section === 'employment') {
        if (usesDynamicEmploymentForm) setDynamicEmploymentBaseline(dynamicEmploymentRecords);
        else setPastEmploymentBaseline(pastEmployments);
      }
      if (section === 'education') setEducationBaseline(educationRecords);
      if (section === 'policeVerification' && usesDynamicPoliceForm) {
        setDynamicPoliceBaseline(dynamicPoliceRecords);
        setSavedDynamicPoliceIds(
          Array.isArray(payload.policeVerificationHistory)
            ? payload.policeVerificationHistory.flatMap((record) =>
                record && typeof record === 'object' && typeof record.id === 'string'
                  ? [record.id]
                  : [],
              )
            : [],
        );
      }
      setMessage(`${SECTION_LABEL[section]} saved.`);
    });
  };
  const saveReferenceChecks = async (automatic = false): Promise<boolean> => {
    if (isFresher) return true;
    const references = referencesWithDetails(referenceChecks);
    if (references.length > 5) {
      if (!automatic) setError('You can add up to 5 professional references.');
      return false;
    }
    if (!automatic && usesDynamicReferenceForm) {
      for (const reference of references) {
        const missingRequired = dynamicReferenceSections
          .flatMap((section) => section.fields)
          .find((field) => {
            const value = reference[field.key];
            const hasValue =
              field.type === 'checkbox'
                ? value === true
                : typeof value === 'string'
                  ? value.trim().length > 0
                  : value !== undefined && value !== null;
            return (
              field.enabled !== false &&
              field.required &&
              (!field.visibleWhen || reference[field.visibleWhen.field] === field.visibleWhen.equals) &&
              !hasValue
            );
          });
        if (missingRequired) {
          setError(`Complete the required reference field: ${missingRequired.label}.`);
          return false;
        }
      }
    } else if (!automatic) {
      for (const reference of references) {
        const missingRequired = CANDIDATE_REFERENCE_FIELDS.find(
          ({ key }) =>
            referenceFieldConfig[key].enabled &&
            referenceFieldConfig[key].required &&
            !reference[key].trim(),
        );
        if (missingRequired) {
          setError(
            `Complete the required reference field: ${referenceFieldConfig[missingRequired.key].label}.`,
          );
          return false;
        }
        if (
          referenceFieldConfig.email.enabled &&
          reference.email.trim() &&
          !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(reference.email.trim())
        ) {
          setError('Enter a valid professional reference email address.');
          return false;
        }
        if (
          referenceFieldConfig.phone.enabled &&
          reference.phone.trim() &&
          !/^[+()\-\s\d]{7,18}$/.test(reference.phone.trim())
        ) {
          setError('Enter a valid professional reference phone number.');
          return false;
        }
        if (
          referenceFieldConfig.workingPeriodFrom.enabled &&
          referenceFieldConfig.workingPeriodTo.enabled &&
          reference.workingPeriodFrom &&
          reference.workingPeriodTo &&
          reference.workingPeriodFrom > reference.workingPeriodTo
        ) {
          setError('Working period end must be on or after the start date.');
          return false;
        }
        if (referenceFieldConfig.linkedInProfile.enabled && reference.linkedInProfile.trim()) {
          try {
            const linkedInUrl = new URL(reference.linkedInProfile.trim());
            if (
              linkedInUrl.protocol !== 'https:' ||
              !['linkedin.com', 'www.linkedin.com'].includes(linkedInUrl.hostname)
            )
              throw new Error('Invalid LinkedIn URL');
          } catch {
            setError(
              'Enter a valid LinkedIn profile URL beginning with https://www.linkedin.com/.',
            );
            return false;
          }
        }
      }
    }
    const normalized: ReferenceForm[] = references.map((reference) =>
      usesDynamicReferenceForm
        ? {
            ...emptyReference(),
            id: reference.id,
            ...Object.fromEntries(
              dynamicReferenceSections
                .flatMap((section) => section.fields)
                .filter((field) => field.enabled !== false)
                .map((field) => [field.key, reference[field.key] ?? '']),
            ),
          }
        : {
            ...reference,
            name: String(reference.name ?? '').trim(),
            relationship: String(reference.relationship ?? '').trim(),
            designation: String(reference.designation ?? '').trim(),
            organization: String(reference.organization ?? '').trim(),
            email: String(reference.email ?? '').trim().toLowerCase(),
            phone: String(reference.phone ?? '').trim(),
            workingPeriodFrom: String(reference.workingPeriodFrom ?? ''),
            workingPeriodTo: String(reference.workingPeriodTo ?? ''),
            candidateDesignation: String(reference.candidateDesignation ?? '').trim(),
            candidateDepartment: String(reference.candidateDepartment ?? '').trim(),
            linkedInProfile: String(reference.linkedInProfile ?? '').trim(),
          },
    );
    const referencesToSave = usesDynamicReferenceForm
      ? normalized.map((reference) => ({
          id: reference.id,
          ...Object.fromEntries(
            dynamicReferenceSections
              .flatMap((section) => section.fields)
              .filter((field) => field.enabled !== false)
              .map((field) => [field.key, reference[field.key] ?? '']),
          ),
        }))
      : normalized;
    const saved = await run(async () => {
      await api.patch(`/candidate-portal/${token}/profile`, {
        referenceChecks: referencesToSave,
        ...(automatic ? { allowPartialReferenceChecks: true } : {}),
      });
    });
    if (saved) {
      if (!automatic) setReferenceChecks(normalized);
      setReferenceBaseline(normalized);
      setMessage(automatic ? 'Changes saved automatically.' : 'Professional references saved.');
    }
    return saved;
  };
  useEffect(() => {
    saveSectionRef.current = saveSection;
    saveReferenceChecksRef.current = saveReferenceChecks;
  });

  const giveConsent = async () => {
    if (!progress.consentReady) {
      const firstRequiredItem = progress.pending.find(
        (item) =>
          (item.type === 'profile' && item.key !== 'profile') ||
          (item.type === 'document' && Boolean(item.customFormId)),
      );
      setConsent(false);
      setError(
        'Consent is unavailable until all required information and client-required forms are complete. Complete the outstanding item(s) below first.',
      );
      setMessage('');
      if (firstRequiredItem)
        setActiveTab(
          tabForPending(firstRequiredItem, candidateFormConfig.sections.identity.enabled),
        );
      return;
    }
    if (
      !isFresher &&
      candidateFormConfig.sections.reference.enabled &&
      !(await saveReferenceChecks(false))
    ) {
      setActiveTab('reference');
      return;
    }
    await run(async () => {
      if (anyDirty)
        throw new Error('Wait for your changes to save automatically before submitting consent.');
      await api.post(`/candidate-portal/${token}/consent`, {
        consentGiven: true,
        consentVersion: '1.1',
      });
      setConsent(false);
      setMessage('Your consent was recorded.');
    });
  };

  const afterUpload = (count: number) => {
    setError('');
    setMessage(`${count} ${count === 1 ? 'file' : 'files'} uploaded for review.`);
    return refreshPortal();
  };

  const uploadReferenceDocuments = async (
    sectionId: string,
    document: CandidateDynamicDocument,
    files: File[],
  ) => {
    const requirementCode = referenceRequirementCode(sectionId, document.code);
    const allowedExtensions = new Set(
      document.acceptedTypes.flatMap((type) =>
        type === 'JPG' ? ['.jpg', '.jpeg'] : [`.${type.toLowerCase()}`],
      ),
    );
    const maxBytes = (document.maxFileSizeMb ?? 10) * 1024 * 1024;
    const validationErrors: string[] = [];
    const acceptedFiles = files.filter((file) => {
      const extension = file.name.slice(file.name.lastIndexOf('.')).toLowerCase();
      if (!allowedExtensions.has(extension)) {
        validationErrors.push(`${file.name} is not an accepted file type for ${document.label}.`);
        return false;
      }
      if (file.size > maxBytes) {
        validationErrors.push(
          `${file.name} exceeds the ${document.maxFileSizeMb ?? 10} MB limit.`,
        );
        return false;
      }
      return true;
    });
    if (acceptedFiles.length === 0) {
      if (validationErrors.length > 0) setError(validationErrors.join(' '));
      return;
    }
    setUploadingReferenceCode(requirementCode);
    setError(validationErrors.join(' '));
    setMessage('');
    let uploadedCount = 0;
    try {
      for (const file of acceptedFiles) {
        const body = new FormData();
        body.append('file', file);
        body.append('documentType', 'OTHER');
        body.append('documentRequirementCode', requirementCode);
        await api.post(`/candidate-portal/${token}/documents`, body);
        uploadedCount += 1;
      }
      await fetchPortal(false);
      setMessage(
        `${uploadedCount} ${uploadedCount === 1 ? 'file' : 'files'} uploaded for ${document.label}.`,
      );
    } catch (requestError: unknown) {
      setError(requestMessage(requestError, `Could not upload ${document.label}. Please try again.`));
    } finally {
      setUploadingReferenceCode(null);
    }
  };

  const uploadEducationDocuments = async (
    sectionId: string,
    document: CandidateDynamicDocument,
    recordId: string,
    files: File[],
  ) => {
    const requirementCode = educationRequirementCode(sectionId, document.code);
    const allowedExtensions = new Set(
      document.acceptedTypes.flatMap((type) =>
        type === 'JPG' ? ['.jpg', '.jpeg'] : [`.${type.toLowerCase()}`],
      ),
    );
    const maxBytes = (document.maxFileSizeMb ?? 10) * 1024 * 1024;
    const validationErrors: string[] = [];
    const acceptedFiles = files.filter((file) => {
      const extension = file.name.slice(file.name.lastIndexOf('.')).toLowerCase();
      if (!allowedExtensions.has(extension)) {
        validationErrors.push(`${file.name} is not an accepted file type for ${document.label}.`);
        return false;
      }
      if (file.size > maxBytes) {
        validationErrors.push(
          `${file.name} exceeds the ${document.maxFileSizeMb ?? 10} MB limit.`,
        );
        return false;
      }
      return true;
    });
    if (acceptedFiles.length === 0) {
      if (validationErrors.length > 0) setError(validationErrors.join(' '));
      return;
    }
    const record = educationRecords.find((item) => item.id === recordId);
    const recordHasDetails = record
      ? Object.entries(record).some(
          ([key, value]) =>
            key !== 'id' &&
            (typeof value === 'string'
              ? value.trim().length > 0
              : value !== null && value !== undefined && value !== false),
        )
      : false;
    if (
      recordHasDetails &&
      dirtyBySection.education &&
      !(await saveSection('education', true))
    ) {
      return;
    }
    setUploadingEducationCode(requirementCode);
    setError(validationErrors.join(' '));
    setMessage('');
    let uploadedCount = 0;
    try {
      for (const file of acceptedFiles) {
        const body = new FormData();
        body.append('file', file);
        body.append('documentType', 'OTHER');
        body.append('documentNumber', recordId);
        body.append('documentRequirementCode', requirementCode);
        await api.post(`/candidate-portal/${token}/documents`, body);
        uploadedCount += 1;
      }
      await fetchPortal(false);
      setMessage(
        `${uploadedCount} ${uploadedCount === 1 ? 'file' : 'files'} uploaded for ${document.label}.`,
      );
    } catch (requestError: unknown) {
      setError(requestMessage(requestError, `Could not upload ${document.label}. Please try again.`));
    } finally {
      setUploadingEducationCode(null);
    }
  };

  const uploadEmploymentDocuments = async (
    sectionId: string,
    document: CandidateDynamicDocument,
    recordId: string,
    files: File[],
  ) => {
    const requirementCode = employmentRequirementCode(sectionId, document.code);
    const allowedExtensions = new Set(
      document.acceptedTypes.flatMap((type) =>
        type === 'JPG' ? ['.jpg', '.jpeg'] : [`.${type.toLowerCase()}`],
      ),
    );
    const maxBytes = (document.maxFileSizeMb ?? 10) * 1024 * 1024;
    const validationErrors: string[] = [];
    const acceptedFiles = files.filter((file) => {
      const extension = file.name.slice(file.name.lastIndexOf('.')).toLowerCase();
      if (!allowedExtensions.has(extension)) {
        validationErrors.push(`${file.name} is not an accepted file type for ${document.label}.`);
        return false;
      }
      if (file.size > maxBytes) {
        validationErrors.push(
          `${file.name} exceeds the ${document.maxFileSizeMb ?? 10} MB limit.`,
        );
        return false;
      }
      return true;
    });
    if (acceptedFiles.length === 0) {
      if (validationErrors.length > 0) setError(validationErrors.join(' '));
      return;
    }
    const record = dynamicEmploymentRecords.find((item) => item.id === recordId);
    if (!record || !dynamicEmploymentRecordHasDetails(record)) {
      setError('Enter employer details before uploading a document for this record.');
      return;
    }
    if (
      !savedDynamicEmploymentIds.includes(recordId) ||
      dirtyBySection.employment
    ) {
      const saved = await saveSection('employment', true);
      if (!saved) return;
    }
    setUploadingEmploymentCode(requirementCode);
    setError(validationErrors.join(' '));
    setMessage('');
    let uploadedCount = 0;
    try {
      for (const file of acceptedFiles) {
        const body = new FormData();
        body.append('file', file);
        body.append('documentType', 'OTHER');
        body.append('documentNumber', recordId);
        body.append('documentRequirementCode', requirementCode);
        await api.post(`/candidate-portal/${token}/documents`, body);
        uploadedCount += 1;
      }
      await fetchPortal(false);
      setMessage(
        `${uploadedCount} ${uploadedCount === 1 ? 'file' : 'files'} uploaded for ${document.label}.`,
      );
    } catch (requestError: unknown) {
      setError(requestMessage(requestError, `Could not upload ${document.label}. Please try again.`));
    } finally {
      setUploadingEmploymentCode(null);
    }
  };

  const updateDynamicEmploymentField = (
    recordId: string,
    field: CandidateDynamicField,
    value: unknown,
  ) => {
    setDynamicEmploymentRecords((previous) =>
      previous.map((record) => {
        if (record.id === recordId) {
          return {
            ...record,
            [field.key]: value,
            ...(CURRENT_EMPLOYMENT_STATUS_KEYS.has(field.key)
              ? { isCurrent: value === 'Yes' || value === true }
              : {}),
          };
        }
        if (
          CURRENT_EMPLOYMENT_STATUS_KEYS.has(field.key) &&
          (value === 'Yes' || value === true)
        ) {
          return { ...record, [field.key]: 'No', isCurrent: false };
        }
        return record;
      }),
    );
    setFieldErrors((previous) => {
      const key = `employment_${recordId}_${field.key}`;
      if (!previous[key]) return previous;
      const next = { ...previous };
      delete next[key];
      return next;
    });
  };

  const renderDynamicEmploymentField = (
    record: DynamicEmploymentRecord,
    field: CandidateDynamicField,
  ) => {
    if (
      field.enabled === false ||
      (!currentEmploymentEnabled && CURRENT_EMPLOYMENT_STATUS_KEYS.has(field.key)) ||
      (field.visibleWhen &&
        record[field.visibleWhen.field] !== field.visibleWhen.equals)
    ) {
      return null;
    }
    const key = `employment_${record.id}_${field.key}`;
    const value = record[field.key];
    if (field.type === 'gps') {
      return (
        <div
          key={key}
          className="text-sm font-medium text-slate-700 sm:col-span-2"
        >
          <span>
            {field.label}
            {field.required && <RequiredMark />}
          </span>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={profileReadOnly}
              onClick={() => {
                if (!navigator.geolocation) {
                  setError('Location access is not available in this browser.');
                  return;
                }
                navigator.geolocation.getCurrentPosition(
                  (position) => {
                    updateDynamicEmploymentField(record.id, field, {
                      latitude: position.coords.latitude,
                      longitude: position.coords.longitude,
                      accuracy: position.coords.accuracy,
                    });
                    setError('');
                  },
                  () => setError('Location permission was not granted.'),
                  { enableHighAccuracy: true, timeout: 10000 },
                );
              }}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold disabled:opacity-50"
            >
              Capture location
            </button>
            {hasGpsCoordinates(value) && (
              <span className="text-xs text-slate-600">
                {String((value as Record<string, unknown>).latitude)},{' '}
                {String((value as Record<string, unknown>).longitude)}
              </span>
            )}
          </div>
          {fieldErrors[key] && (
            <p className="mt-1 text-xs text-red-600">{fieldErrors[key]}</p>
          )}
        </div>
      );
    }
    if (field.type === 'checkbox') {
      return (
        <label key={key} className="flex items-start gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={value === true}
            required={field.required}
            disabled={profileReadOnly}
            onChange={(event) => updateDynamicEmploymentField(record.id, field, event.target.checked)}
            className="mt-0.5 h-4 w-4 accent-[var(--accent)]"
          />
          <span>
            {field.label}
            {field.required && <RequiredMark />}
          </span>
        </label>
      );
    }
    const options =
      CURRENT_EMPLOYMENT_STATUS_KEYS.has(field.key) && !pastEmploymentEnabled
        ? (field.options ?? []).filter((option) => option === 'Yes')
        : field.options;
    return (
      <Field
        key={key}
        def={{
          key,
          label: field.label,
          required: field.required,
          placeholder: field.placeholder,
          options,
          type:
            field.type === 'date'
              ? 'date'
              : field.type === 'email'
                ? 'email'
                : field.type === 'phone'
                  ? 'tel'
                  : field.type === 'number'
                    ? 'number'
                    : 'text',
          multiline: field.type === 'textarea',
          wide: field.type === 'textarea',
        }}
        value={typeof value === 'string' || typeof value === 'number' ? String(value) : ''}
        error={fieldErrors[key]}
        disabled={profileReadOnly}
        onChange={(nextValue) => updateDynamicEmploymentField(record.id, field, nextValue)}
      />
    );
  };

  const updateDynamicPoliceField = (
    recordId: string,
    field: CandidateDynamicField,
    value: unknown,
  ) => {
    setDynamicPoliceRecords((previous) =>
      previous.map((record) =>
        record.id === recordId ? { ...record, [field.key]: value } : record,
      ),
    );
    setFieldErrors((previous) => {
      const key = `police_${recordId}_${field.key}`;
      if (!previous[key]) return previous;
      const next = { ...previous };
      delete next[key];
      return next;
    });
  };

  const renderDynamicPoliceField = (
    record: DynamicPoliceRecord,
    field: CandidateDynamicField,
  ) => {
    if (
      field.enabled === false ||
      (field.visibleWhen &&
        record[field.visibleWhen.field] !== field.visibleWhen.equals)
    ) {
      return null;
    }
    const key = `police_${record.id}_${field.key}`;
    const value = record[field.key];
    if (field.type === 'checkbox') {
      return (
        <label key={key} className="flex items-start gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={value === true}
            disabled={profileReadOnly}
            onChange={(event) =>
              updateDynamicPoliceField(record.id, field, event.target.checked)
            }
            className="mt-0.5 h-4 w-4 accent-[var(--accent)]"
          />
          <span>
            {field.label}
            {field.required && <RequiredMark />}
          </span>
        </label>
      );
    }
    if (field.type === 'gps') {
      return (
        <div key={key} className="text-sm font-medium text-slate-700 sm:col-span-2">
          <span>
            {field.label}
            {field.required && <RequiredMark />}
          </span>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={profileReadOnly}
              onClick={() => {
                if (!navigator.geolocation) {
                  setError('Location access is not available in this browser.');
                  return;
                }
                navigator.geolocation.getCurrentPosition(
                  (position) => {
                    updateDynamicPoliceField(record.id, field, {
                      latitude: position.coords.latitude,
                      longitude: position.coords.longitude,
                      accuracy: position.coords.accuracy,
                    });
                    setError('');
                  },
                  () => setError('Location permission was not granted.'),
                  { enableHighAccuracy: true, timeout: 10000 },
                );
              }}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold disabled:opacity-50"
            >
              Capture location
            </button>
            {hasGpsCoordinates(value) && (
              <span className="text-xs text-slate-600">
                {String((value as Record<string, unknown>).latitude)},{' '}
                {String((value as Record<string, unknown>).longitude)}
              </span>
            )}
          </div>
          {fieldErrors[key] && (
            <p className="mt-1 text-xs text-red-600">{fieldErrors[key]}</p>
          )}
        </div>
      );
    }
    return (
      <Field
        key={key}
        def={{
          key,
          label: field.label,
          required: field.required,
          placeholder: field.placeholder,
          options: field.type === 'select' ? field.options : undefined,
          type:
            field.type === 'date'
              ? 'date'
              : field.type === 'email'
                ? 'email'
                : field.type === 'phone'
                  ? 'tel'
                  : field.type === 'number'
                    ? 'number'
                    : 'text',
          multiline: field.type === 'textarea',
          wide: field.type === 'textarea',
        }}
        value={typeof value === 'string' || typeof value === 'number' ? String(value) : ''}
        error={fieldErrors[key]}
        disabled={profileReadOnly}
        onChange={(nextValue) =>
          updateDynamicPoliceField(
            record.id,
            field,
            field.type === 'number' && nextValue !== '' ? Number(nextValue) : nextValue,
          )
        }
      />
    );
  };

  const uploadPoliceDocuments = async (
    sectionId: string,
    document: CandidateDynamicDocument,
    recordId: string,
    files: File[],
  ) => {
    const record = dynamicPoliceRecords.find((item) => item.id === recordId);
    if (!record) {
      setError('Add a police verification address before uploading files.');
      return;
    }
    const requirementCode = policeRequirementCode(sectionId, document.code);
    const acceptedFiles = files.filter((file) => {
      const extension = file.name.split('.').pop()?.toUpperCase() ?? '';
      const type = extension === 'JPEG' ? 'JPG' : extension;
      const valid =
        document.acceptedTypes.includes(type as CandidateDynamicDocument['acceptedTypes'][number]) &&
        file.size <= (document.maxFileSizeMb ?? 10) * 1024 * 1024;
      if (!valid) {
        setError(
          `${file.name} does not match ${document.label} requirements (${document.acceptedTypes.join(', ')}, max ${document.maxFileSizeMb ?? 10} MB).`,
        );
      }
      return valid;
    });
    if (!acceptedFiles.length) return;
    setUploadingPoliceCode(requirementCode);
    setError('');
    setMessage('');
    let uploadedCount = 0;
    try {
      if (!savedDynamicPoliceIds.includes(recordId)) {
        const policeRecords = policeHistoryPayload(recordId);
        await api.patch(`/candidate-portal/${token}/profile`, {
          policeVerificationHistory: policeRecords,
        });
        setSavedDynamicPoliceIds(
          policeRecords.flatMap((item) => (typeof item.id === 'string' ? [item.id] : [])),
        );
        setDynamicPoliceBaseline(dynamicPoliceRecords);
      }
      for (const file of acceptedFiles) {
        const body = new FormData();
        body.append('file', file);
        body.append('documentType', 'OTHER');
        body.append('documentNumber', recordId);
        body.append('documentRequirementCode', requirementCode);
        await api.post(`/candidate-portal/${token}/documents`, body);
        uploadedCount += 1;
      }
      await fetchPortal(false);
      setMessage(
        `${uploadedCount} ${uploadedCount === 1 ? 'file' : 'files'} uploaded for ${document.label}.`,
      );
    } catch (requestError: unknown) {
      setError(requestMessage(requestError, `Could not upload ${document.label}. Please try again.`));
    } finally {
      setUploadingPoliceCode(null);
    }
  };

  const deleteUploadedDocument = async (document: PortalDocument) => {
    if (!window.confirm(`Delete "${document.fileName}"? You can upload a replacement afterward.`))
      return;
    setDeletingDocumentId(document.id);
    setError('');
    setMessage('');
    try {
      await api.delete(`/candidate-portal/${token}/documents/${encodeURIComponent(document.id)}`);
      await fetchPortal(false);
      setMessage('Document deleted. You can upload a replacement.');
    } catch (requestError: unknown) {
      setError(requestMessage(requestError, 'Could not delete this document. Please try again.'));
    } finally {
      setDeletingDocumentId(null);
    }
  };

  if (loading) {
    return (
      <main
        className="grid min-h-screen place-items-center bg-slate-50 text-slate-600"
        aria-busy="true"
      >
        <Loader2 className="animate-spin" aria-label="Loading" />
      </main>
    );
  }

  if (!portal) {
    return (
      <main className="grid min-h-screen place-items-center bg-slate-50 p-6">
        <div className="max-w-sm text-center">
          <AlertCircle className="mx-auto mb-4 text-red-500" aria-hidden="true" />
          <h1 className="text-xl font-semibold text-slate-900">This link is not available</h1>
          <p className="mt-2 text-sm text-slate-600">
            {error || 'Ask the company that invited you to send a new link.'}
          </p>
        </div>
      </main>
    );
  }

  const theme = {
    '--accent': accent,
    '--accent-soft': `${accent}1a`,
    '--accent-ring': `${accent}33`,
  } as CSSProperties;
  const { progress } = portal;
  const requiredConsentItems = progress.pending.filter(
    (item) => (item.type === 'profile' && item.key !== 'profile') || item.type === 'document',
  );
  const nameParts = splitFullName(form.fullName || '');
  const firstName =
    nameParts?.firstName ||
    (typeof portal.candidate.firstName === 'string' ? portal.candidate.firstName : 'there');
  const companyLogo = resolveLogoUrl(portal.company.logoUrl);
  const companyMonogram =
    portal.company.name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((word) => word[0])
      .join('')
      .toUpperCase() || 'C';
  const requiredUploadItems = progress.pending.filter((item) => item.type === 'document');
  const overviewForms = (
    [
      'BGV',
      'IDENTITY',
      'EDUCATION',
      'EMPLOYMENT',
      'POLICE_VERIFICATION',
      'REFERENCE',
      'COURT',
      'CIBIL',
      'WORLD',
      'SOCIAL_MEDIA',
      'OTHER_CHECKS',
      'OTHER',
    ] as CandidateCustomForm['category'][]
  ).flatMap((category) => customFormsFor(category));
  const overviewInstructions: {
    tab: TabKey;
    title: string;
    description: string;
    details: string[];
  }[] = [
    {
      tab: 'details',
      title: 'Your details',
      description:
        'Your name and email address are provided by the inviting company and cannot be edited here. Contact the company to request a correction. Complete the remaining personal information.',
      details: effectiveSectionFields.details.map(
        (field) => `${field.label}${field.required ? ' (required)' : ''}`,
      ),
    },
  ];
  if (candidateFormConfig.sections.family.enabled) {
    overviewInstructions.push({
      tab: 'family',
      title: 'Family details',
      description:
        'Add parent details, select your marital status, and provide spouse details if married.',
      details: effectiveSectionFields.family.map(
        (field) => `${field.label}${field.required ? ' (required)' : ''}`,
      ),
    });
  }
  if (visibleTabs.some(({ key }) => key === 'identity')) {
    const identityDetails = IDENTITY_ITEMS.filter(
      (item) => identityConfigFor(item.fieldKey)?.enabled !== false,
    ).map((item) => {
      const field = FIELD_BY_KEY[item.fieldKey];
      const config = identityConfigFor(item.fieldKey);
      return `${field.label} number${config?.required ? ' (required)' : ''}${config?.documentRequired ? ' and document copy (required)' : ''}`;
    });
    overviewInstructions.push({
      tab: 'identity',
      title: 'Identity',
      description: 'Enter the enabled ID numbers and attach a separate PDF or JPG/JPEG copy for each ID when requested.',
      details: identityDetails,
    });
  }
  if (visibleTabs.some(({ key }) => key === 'address')) {
    const addressDetails = [
      ...(candidateFormConfig.address.currentAddressEnabled
        ? [
            `Current address${candidateFormConfig.address.currentAddressRequired ? ' (required)' : ''}`,
          ]
        : []),
      ...(candidateFormConfig.address.permanentAddressEnabled
        ? [
            `Permanent address${candidateFormConfig.address.permanentAddressRequired ? ' (required)' : ''}`,
          ]
        : []),
      ...candidateFormConfig.address.documents
        .filter((document) => document.enabled)
        .map((document) => {
          const label =
            CANDIDATE_ADDRESS_DOCUMENT_TYPES.find((item) => item.type === document.type)?.label ??
            humanize(document.type);
          return `${label}${document.required ? ' (required)' : ' (optional)'}`;
        }),
      ...(candidateFormConfig.address.requireAnyDocument
        ? ['At least one enabled address document is required']
        : []),
    ];
    overviewInstructions.push({
      tab: 'address',
      title: 'Address verification',
      description:
        'Provide the enabled address details and any address proof requested by your client.',
      details: addressDetails,
    });
  }
  if (visibleTabs.some(({ key }) => key === 'cibil')) {
    overviewInstructions.push({
      tab: 'cibil',
      title: 'CIBIL form',
      description:
        'Download the CIBIL template configured by your client, complete it and upload the finished form.',
      details: customFormsFor('CIBIL').map(
        (form) => `${form.name}${form.required ? ' (required)' : ' (optional)'}`,
      ),
    });
  }
  if (visibleTabs.some(({ key }) => key === 'reference')) {
    overviewInstructions.push({
      tab: 'reference',
      title: 'Professional references',
      description:
        isFresher
          ? 'You indicated that you are a fresher. Professional reference fields are hidden.'
          : 'Provide contact details for people who can verify your professional work history.',
      details: isFresher
        ? ['No professional references are required when you select “I am a fresher”.']
        : [
            'Previous manager, team leader, reporting manager or senior colleague',
            'Provide at least one contact method for each referee',
          ],
    });
  }
  if (visibleTabs.some(({ key }) => key === 'education')) {
    overviewInstructions.push({
      tab: 'education',
      title: 'Education history',
      description:
        usesDynamicEducationForm
          ? 'Complete the education details and uploads configured by this client.'
          : 'Add each education record separately and attach its matching certificate or marksheet. Include any client-provided education form.',
      details: [
        ...educationSummaryFields.map(
          (field) => `${field.label}${field.required ? ' (required)' : ''}`,
        ),
        ...(usesDynamicEducationForm
          ? dynamicEducationSections.flatMap((section) =>
              (section.documents ?? [])
                .filter((document) => document.enabled !== false)
                .map(
                  (document) =>
                    `${document.label}${document.required ? ' (required)' : ''}`,
                ),
            )
          : candidateFormConfig.educationDocuments
              .filter((document) => document.enabled)
              .map(
                (document) =>
                  `Separate certificate or marksheet for each record${document.required ? ' (required)' : ''}`,
              )),
      ],
    });
  }
  if (visibleTabs.some(({ key }) => key === 'employment')) {
    const enabledEmploymentDocuments = candidateFormConfig.employmentDocuments.filter(
      (document) =>
        document.enabled &&
        !isFresher &&
        (candidateFormConfig.currentEmploymentEnabled || pastEmploymentEnabled),
    );
    overviewInstructions.push({
      tab: 'employment',
      title: 'Employment history',
      description: isFresher
        ? 'You indicated that you are a fresher. Employer details and employer-specific documents are hidden.'
        : candidateFormConfig.currentEmploymentEnabled || pastEmploymentEnabled
          ? [
              candidateFormConfig.currentEmploymentEnabled ? 'Enter your current employer.' : '',
              pastEmploymentEnabled
                ? `Add at least ${minPastEmploymentRecords} and up to ${maxPastEmploymentRecords} past employers, from most recent to oldest.`
                : '',
            ]
              .filter(Boolean)
              .join(' ')
          : 'No employer details or employer-specific uploads are requested.',
      details:
        isFresher ||
        (!candidateFormConfig.currentEmploymentEnabled && !pastEmploymentEnabled)
        ? ['No employer details or employer-specific uploads are requested.']
        : [
            ...(candidateFormConfig.currentEmploymentEnabled
              ? effectiveSectionFields.employment.map(
                  (field) => `${field.label}${field.required ? ' (required)' : ''}`,
                )
              : []),
            ...(pastEmploymentEnabled
              ? [
                  `At least ${minPastEmploymentRecords} past employer${minPastEmploymentRecords === 1 ? '' : 's'} required${fresherOptionEnabled ? ' unless you select “I am a fresher”' : ''}`,
                  'Employer HR contact name and phone number',
                ]
              : []),
            ...enabledEmploymentDocuments.map((document) => {
              const label =
                CANDIDATE_EMPLOYMENT_DOCUMENT_TYPES.find((item) => item.type === document.type)
                  ?.label ?? humanize(document.type);
              return `${label}${document.required ? ` (required for the first ${candidateFormConfig.requiredEmploymentEmployerCount} ${candidateFormConfig.includeCurrentEmployerInDocumentRequirements ? 'employers including current' : 'past employers'})` : ' (optional)'}`;
            }),
            ...(candidateFormConfig.requireEmploymentDocumentPerEmployer && !isFresher
              ? [
                  `At least one enabled employment document required for the first ${candidateFormConfig.requiredEmploymentEmployerCount} ${candidateFormConfig.includeCurrentEmployerInDocumentRequirements ? 'employers including current' : 'past employers'}`,
                ]
              : []),
          ],
    });
  }
  if (portal.case) {
    overviewInstructions.push({
      tab: 'consent',
      title: 'Review and give consent',
      description:
        'Check your saved personal, family, education and employment details and uploaded documents before giving consent.',
      details: [
        'Consent is needed before the requested verification checks can begin.',
        'Your profile details are locked after consent is submitted.',
      ],
    });
  } else {
    overviewInstructions.push({
      tab: 'consent',
      title: 'Review and submit',
      description:
        'Check the information and documents you entered before submitting your consent.',
      details: ['Your profile details are locked after consent is submitted.'],
    });
  }

  const uploadReadOnly = portal.progress.uploadsLocked;
  const sectionPanel = (
    section: SectionKey,
    icon: LucideIcon,
    title: string,
    description: string,
    extra?: ReactNode,
  ) => (
    <SectionCard icon={icon} title={title} description={description}>
      {extra}
      <FieldGrid
        fields={
          section === 'family'
            ? effectiveSectionFields.family.filter(
                (field) => field.key !== 'spouseName' || form.maritalStatus === 'MARRIED',
              )
            : effectiveSectionFields[section]
        }
        form={form}
        errors={fieldErrors}
        disabled={profileReadOnly}
        onChange={setField}
      />
    </SectionCard>
  );
  const renderAddressField = (field: CandidateDynamicField) => {
    const value = addressDetails[field.key];
    const textValue = typeof value === 'string' || typeof value === 'number' ? String(value) : '';
    const errorKey = `address_${field.key}`;
    if (field.key === 'permanent_same_as_current') {
      return (
        <fieldset key={field.key} className="sm:col-span-2">
          <legend className="text-sm font-medium text-slate-700">
            {field.label}
            {field.required && <RequiredMark />}
          </legend>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {(field.options ?? ['Yes', 'No']).map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={textValue === option}
                disabled={profileReadOnly}
                onClick={() => setAddressDetail(field.key, option)}
                className={`rounded-lg border px-3 py-2.5 text-sm font-medium disabled:opacity-60 ${
                  textValue === option
                    ? 'border-[var(--accent)] bg-emerald-50 text-emerald-800'
                    : 'border-slate-200 bg-white text-slate-700'
                }`}
              >
                {option === 'Yes' ? 'Yes, use current address' : 'No, enter a different address'}
              </button>
            ))}
          </div>
          {fieldErrors[errorKey] && (
            <p className="mt-1 text-xs text-red-600">{fieldErrors[errorKey]}</p>
          )}
        </fieldset>
      );
    }
    if (field.type === 'checkbox') {
      return (
        <label key={field.key} className="flex items-center gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={value === true}
            disabled={profileReadOnly}
            onChange={(event) => setAddressDetail(field.key, event.target.checked)}
            className="h-4 w-4 accent-[var(--accent)]"
          />
          {field.label}
          {field.required && <RequiredMark />}
        </label>
      );
    }
    const inputClass =
      'mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-[var(--accent)] disabled:bg-slate-50 disabled:text-slate-500';
    const control =
      field.type === 'textarea' ? (
        <textarea
          value={textValue}
          onChange={(event) => setAddressDetail(field.key, event.target.value)}
          disabled={profileReadOnly}
          placeholder={field.placeholder}
          rows={3}
          className={inputClass}
        />
      ) : field.type === 'select' ? (
        <select
          value={textValue}
          onChange={(event) => setAddressDetail(field.key, event.target.value)}
          disabled={profileReadOnly}
          className={inputClass}
        >
          <option value="">Select {field.label.toLowerCase()}</option>
          {(field.key === 'residence_type' ? ['Own', 'Rented'] : (field.options ?? [])).map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      ) : (
        <input
          type={
            field.type === 'date'
              ? 'date'
              : field.type === 'email'
                ? 'email'
                : field.type === 'phone'
                  ? 'tel'
                  : field.type === 'number'
                    ? 'number'
                    : 'text'
          }
          value={textValue}
          onChange={(event) => setAddressDetail(field.key, event.target.value)}
          disabled={profileReadOnly}
          placeholder={field.placeholder}
          className={inputClass}
        />
      );
    return (
      <label key={field.key} className="block text-sm font-medium text-slate-700">
        {field.label}
        {field.required && <RequiredMark />}
        {control}
        {fieldErrors[errorKey] && (
          <span className="mt-1 block text-xs text-red-600">{fieldErrors[errorKey]}</span>
        )}
      </label>
    );
  };
  const renderAddressLocationUpload = (location: 'current' | 'permanent') => {
    const isCurrent = location === 'current';
    const label = isCurrent ? 'Current address' : 'Permanent address';
    const marker = `${ADDRESS_VERIFICATION_DOCUMENT_PREFIX}${location}`;
    const proofCode = isCurrent ? 'CURRENT_ADDRESS_PROOF' : 'PERMANENT_ADDRESS_PROOF';
    const proofRequirement = addressFormDocuments.find((document) => document.code === proofCode);
    const proofRequired =
      configuredAddressVerificationLocations.includes(location) ||
      (isCurrent && requireAnyAddressDocument) ||
      Boolean(proofRequirement?.required && addressFieldIsVisible(proofRequirement));
    const residenceType =
      location === 'current'
        ? addressDetails.residence_type
        : addressDetails.permanent_residence_type ??
          (addressDetails.permanent_same_as_current === 'Yes'
            ? addressDetails.residence_type
            : '');
    const rented = residenceType === 'Rented';
    const rentalEnabled = addressUploadTypes.includes('RENT_AGREEMENT');
    const gpsEnabled = addressUploadTypes.includes('GPS_ADDRESS_PHOTO');
    const documents = addressVerificationDocumentsFor(location);
    return (
      <div key={location} className="rounded-xl border border-slate-200 p-4">
        <h4 className="text-sm font-semibold text-slate-800">{label} documents</h4>
        <p className="mt-1 text-xs text-slate-500">
          Upload multiple files if needed. Each file stays linked to this address and can be previewed or deleted below.
        </p>
        <div className="mt-4 space-y-4">
          <div>
            <p className="mb-2 text-sm font-medium text-slate-700">
              Address proof
              {proofRequired && <RequiredMark />}
            </p>
            {addressProofTypes.length > 0 ? (
              <AttachmentUploader
                variant="inline"
                token={token}
                title={`Upload ${label.toLowerCase()} proof`}
                description="Choose the document type for each PDF or image."
                types={addressProofTypes}
                requiredTypes={requiredAddressProofTypes}
                requireAnyType={proofRequired}
                documentNumber={marker}
                documentCategory="ADDRESS"
                uploadOnSelect
                beforeUpload={async () =>
                  !dirtyBySection.address || saveSection('address', true)
                }
                onUploaded={afterUpload}
                readOnly={uploadReadOnly}
              />
            ) : (
              <p className="text-xs text-amber-700">
                No address-proof document types are enabled for this client.
              </p>
            )}
          </div>
          {rented && rentalEnabled && (
            <div>
              <p className="mb-2 text-sm font-medium text-slate-700">
                Rental agreement
                {addressDocumentIsRequired('RENT_AGREEMENT') && <RequiredMark />}
              </p>
              <AttachmentUploader
                variant="inline"
                token={token}
                title={`Upload ${label.toLowerCase()} rental agreement`}
                description="Upload the agreement as a PDF or image."
                types={['RENT_AGREEMENT']}
                requiredTypes={addressDocumentIsRequired('RENT_AGREEMENT') ? ['RENT_AGREEMENT'] : []}
                requireAnyType={addressDocumentIsRequired('RENT_AGREEMENT')}
                documentNumber={marker}
                documentCategory="ADDRESS"
                uploadOnSelect
                beforeUpload={async () =>
                  !dirtyBySection.address || saveSection('address', true)
                }
                onUploaded={afterUpload}
                readOnly={uploadReadOnly}
              />
            </div>
          )}
          {gpsEnabled && (
            <div>
              <p className="mb-2 text-sm font-medium text-slate-700">
                GPS address photo
                {addressDocumentIsRequired('GPS_ADDRESS_PHOTO') && <RequiredMark />}
              </p>
              <AttachmentUploader
                variant="inline"
                token={token}
                title={`Upload ${label.toLowerCase()} GPS photo`}
                description="Choose a clear JPG or PNG photo."
                types={['GPS_ADDRESS_PHOTO']}
                requiredTypes={
                  addressDocumentIsRequired('GPS_ADDRESS_PHOTO') ? ['GPS_ADDRESS_PHOTO'] : []
                }
                requireAnyType={addressDocumentIsRequired('GPS_ADDRESS_PHOTO')}
                documentNumber={marker}
                documentCategory="ADDRESS"
                acceptedMimeTypes={['image/jpeg', 'image/png']}
                accept="image/jpeg,image/png,.jpg,.jpeg,.png"
                acceptedFormatLabel="JPG or PNG"
                uploadOnSelect
                beforeUpload={async () =>
                  !dirtyBySection.address || saveSection('address', true)
                }
                onUploaded={afterUpload}
                readOnly={uploadReadOnly}
              />
            </div>
          )}
        </div>
        <div className="mt-4">
          <DocumentList
            documents={documents}
            emptyText={`No files uploaded for the ${label.toLowerCase()} yet.`}
            onDeleteDocument={deleteUploadedDocument}
            deletingDocumentId={deletingDocumentId}
            readOnly={uploadReadOnly}
          />
        </div>
      </div>
    );
  };

  return (
    <main className="min-h-screen bg-[#f5f7f6] text-slate-900" style={theme}>
      <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6 sm:py-10">
        <header className="mb-6 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="h-1.5" style={{ backgroundColor: 'var(--accent)' }} />
          <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-6 sm:py-5">
            <div className="flex min-w-0 items-center gap-4">
              <div className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-xl border border-slate-200 bg-slate-50 sm:h-16 sm:w-16">
                {companyLogo ? (
                  <Image
                    src={companyLogo}
                    alt={`${portal.company.name} logo`}
                    width={128}
                    height={72}
                    unoptimized
                    className="h-full w-full object-contain p-1.5"
                  />
                ) : (
                  <span
                    className="grid h-full w-full place-items-center text-lg font-bold tracking-wide text-white"
                    style={{ backgroundColor: 'var(--accent)' }}
                  >
                    {companyMonogram}
                  </span>
                )}
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500">
                  Candidate verification portal
                </p>
                <p className="mt-1 truncate text-lg font-semibold text-slate-950 sm:text-xl">
                  {portal.company.name}
                </p>
                {portal.client?.name && (
                  <p className="mt-0.5 truncate text-sm text-slate-600">
                    On behalf of {portal.client.name}
                  </p>
                )}
              </div>
            </div>
            <span className="inline-flex w-fit shrink-0 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700">
              <Lock size={14} style={{ color: 'var(--accent)' }} aria-hidden="true" />
              Private, secure link
            </span>
          </div>
        </header>

        <section className="mb-6 px-1 sm:px-2">
          <p
            className="text-xs font-semibold uppercase tracking-[0.1em]"
            style={{ color: 'var(--accent)' }}
          >
            Verification request
          </p>
          <h1 className="mt-1 text-2xl font-semibold leading-tight tracking-tight text-slate-950 sm:text-3xl">
            Hello {firstName}, let&apos;s complete your verification
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
            {portal.client?.name
              ? `${portal.client.name} has asked ${portal.company.name} to verify your background.`
              : `${portal.company.name} needs a few details to verify your background.`}
          </p>
        </section>

        <div aria-live="polite">
          {(message || error) && (
            <div
              role={error ? 'alert' : 'status'}
              className={`mb-5 flex items-center gap-2 rounded-lg border px-3 py-2.5 text-sm ${error ? 'border-red-200 bg-red-50 text-red-700' : 'border-emerald-200 bg-emerald-50 text-emerald-700'}`}
            >
              {error ? (
                <AlertCircle size={16} aria-hidden="true" />
              ) : (
                <CheckCircle2 size={16} aria-hidden="true" />
              )}
              {error || message}
            </div>
          )}
          {profileReadOnly && (
            <p
              role="status"
              className="mb-5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-800"
            >
              Your profile details are locked after consent. You can continue uploading documents
              until the verification case is completed or cancelled.
            </p>
          )}
        </div>

        <nav
          className="sticky top-0 z-10 -mx-1 mb-5 bg-[#f5f7f6]/95 px-1 py-2 backdrop-blur"
          aria-label="Portal sections"
        >
          <div
            role="tablist"
            className="flex gap-1 overflow-x-auto rounded-xl border border-slate-200 bg-white p-1 shadow-sm"
          >
            {visibleTabs.map(({ key, label, icon: Icon }) => {
              const selected = currentTab === key;
              const pending = pendingByTab[key];
              return (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  id={`tab-${key}`}
                  aria-selected={selected}
                  aria-controls={`panel-${key}`}
                  onClick={() => setActiveTab(key)}
                  className={`relative flex shrink-0 items-center justify-center gap-1.5 rounded-lg px-3 py-2.5 text-sm font-semibold transition sm:flex-1 ${selected ? 'text-white shadow-sm' : 'text-slate-600 hover:bg-slate-50'}`}
                  style={selected ? { backgroundColor: 'var(--accent)' } : undefined}
                >
                  <Icon size={15} aria-hidden="true" />
                  <span className="whitespace-nowrap">{label}</span>
                  {key !== 'overview' && (
                    <span className="sr-only">{pending ? ', action needed' : ', complete'}</span>
                  )}
                  {key !== 'overview' && pending && !selected && (
                    <span
                      className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-amber-500"
                      aria-hidden="true"
                    />
                  )}
                  {key !== 'overview' && !pending && (
                    <Check
                      size={12}
                      className={selected ? 'text-white' : 'text-emerald-600'}
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}
          </div>
        </nav>

        {currentTab === 'overview' && (
          <div
            role="tabpanel"
            id="panel-overview"
            aria-labelledby="tab-overview"
            className="space-y-5"
          >
            <ClientContactCard client={portal.client} />
            <SectionCard
              icon={FileCheck}
              title="What to fill in"
              description={`Follow these instructions for the checks and form settings${portal.client?.name ? ` configured by ${portal.client.name}` : ' configured for your verification'}.`}
            >
              <ol className="space-y-3">
                {overviewInstructions.map((instruction, index) => (
                  <li
                    key={instruction.tab}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="text-sm font-semibold text-slate-900">
                          {index + 1}. {instruction.title}
                        </h3>
                        <p className="mt-1 text-sm leading-5 text-slate-600">
                          {instruction.description}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveTab(instruction.tab)}
                        className="shrink-0 text-xs font-semibold hover:underline"
                        style={{ color: 'var(--accent)' }}
                      >
                        Open section
                      </button>
                    </div>
                    {instruction.details.length > 0 && (
                      <ul className="mt-3 grid gap-1.5 text-xs text-slate-600 sm:grid-cols-2">
                        {instruction.details.map((detail) => (
                          <li key={detail} className="flex items-start gap-2">
                            <Check
                              size={13}
                              className="mt-0.5 shrink-0"
                              style={{ color: 'var(--accent)' }}
                              aria-hidden="true"
                            />
                            <span>
                              {detail.replace(/\s+\(required\)$/, '')}
                              {detail.endsWith(' (required)') && <RequiredMark />}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                ))}
              </ol>
            </SectionCard>

            <SectionCard
              icon={FileCheck}
              title="What you need to prepare"
              description="These requirements are based on the checks and forms selected for your client."
            >
              <div className="space-y-5">
                <div>
                  <h3 className="mb-2 text-sm font-semibold text-slate-900">Documents to upload</h3>
                  {requiredUploadItems.length > 0 ? (
                    <ul className="space-y-2">
                      {requiredUploadItems.map((item) => (
                        <li
                          key={item.key}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3"
                        >
                          <span className="flex items-center gap-2.5 text-sm text-slate-800">
                            <span
                              className="h-2 w-2 shrink-0 rounded-full bg-amber-500"
                              aria-hidden="true"
                            />
                            {item.label}
                            <RequiredMark />
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setActiveTab(
                                tabForPending(item, candidateFormConfig.sections.identity.enabled),
                              )
                            }
                            className="text-xs font-semibold hover:underline"
                            style={{ color: 'var(--accent)' }}
                          >
                            Go to upload
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-sm text-emerald-800">
                      No required document uploads are outstanding.
                    </p>
                  )}
                </div>

                <div>
                  <h3 className="mb-2 text-sm font-semibold text-slate-900">Forms to download</h3>
                  {overviewForms.length > 0 ? (
                    <ul className="space-y-2">
                      {overviewForms.map((form) => (
                        <CandidateFormTemplateUpload
                          key={form.id}
                          token={token}
                          accent={accent}
                          form={form}
                          documents={portal.documents}
                          onUploaded={refreshPortal}
                          readOnly={profileReadOnly}
                          downloadOnly
                        />
                      ))}
                    </ul>
                  ) : (
                    <p className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-sm text-slate-600">
                      No additional forms are configured for your verification.
                    </p>
                  )}
                </div>
              </div>
            </SectionCard>
          </div>
        )}

        {currentTab === 'details' && (
          <div role="tabpanel" id="panel-details" aria-labelledby="tab-details">
            {sectionPanel(
              'details',
              UserRound,
              'Your details',
              'Make sure these match your official documents.',
            )}
          </div>
        )}

        {currentTab === 'family' && (
          <div role="tabpanel" id="panel-family" aria-labelledby="tab-family">
            {sectionPanel(
              'family',
              Users,
              'Family details',
              'Add parent details, select your marital status, and provide your spouse’s name when married. Select the number of children, including zero.',
            )}
          </div>
        )}

        {currentTab === 'identity' && (
          <div
            role="tabpanel"
            id="panel-identity"
            aria-labelledby="tab-identity"
            className="space-y-4"
          >
            <div className="px-1">
              <h2 className="text-lg font-semibold">Identity check</h2>
              <p className="mt-1 text-sm text-slate-600">
                Enter each requested ID number and upload its matching PDF or JPG/JPEG copy.
              </p>
              <p className="mt-2 flex items-center gap-1.5 text-xs text-slate-500">
                <Lock size={13} aria-hidden="true" />
                Sent over an encrypted connection and used only to verify you.
              </p>
            </div>
            {IDENTITY_ITEMS.filter(
              (item) => identityConfigFor(item.fieldKey)?.enabled !== false,
            ).map((item) => {
              const identityDocuments = portal.documents.filter(
                (document) => document.documentType === item.docType,
              );
              const identityConfig = identityConfigFor(item.fieldKey);
              return (
                <section key={item.docType} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
                  <Field
                    def={FIELD_BY_KEY[item.fieldKey]}
                    value={form[item.fieldKey] ?? ''}
                    error={fieldErrors[item.fieldKey]}
                    disabled={profileReadOnly}
                    onChange={(value) => setField(item.fieldKey, value)}
                  />
                  <div className="mt-4">
                    <p className="mb-2 text-sm font-medium text-slate-700">
                      Copy of {item.title}
                      {identityConfig?.documentRequired && <RequiredMark />}
                    </p>
                    <AttachmentUploader
                      variant="inline"
                      token={token}
                      types={[item.docType]}
                      requiredTypes={identityConfig?.documentRequired ? [item.docType] : []}
                      documentNumber={form[item.fieldKey] ?? ''}
                      acceptedMimeTypes={['application/pdf', 'image/jpeg']}
                      accept="application/pdf,image/jpeg,.pdf,.jpg,.jpeg"
                      acceptedFormatLabel="PDF or JPG/JPEG"
                      uploadOnSelect
                      beforeUpload={async () =>
                        !dirtyBySection.identity || saveSection('identity', true)
                      }
                      onUploaded={afterUpload}
                      readOnly={uploadReadOnly}
                    />
                    <div className="mt-3">
                      {identityDocuments.length ? (
                        <DocumentList
                          documents={identityDocuments}
                          emptyText=""
                          hideType
                          onDeleteDocument={deleteUploadedDocument}
                          deletingDocumentId={deletingDocumentId}
                          readOnly={uploadReadOnly}
                        />
                      ) : (
                        <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">
                          No {item.title.toLowerCase()} copy uploaded yet.
                        </p>
                      )}
                    </div>
                  </div>
                </section>
              );
            })}
            {customFormsFor('IDENTITY').map((form) => (
              <CandidateFormTemplateUpload
                key={form.id}
                token={token}
                accent={accent}
                form={form}
                documents={portal.documents}
                onUploaded={refreshPortal}
                readOnly={uploadReadOnly}
              />
            ))}
          </div>
        )}

        {currentTab === 'address' && (
          <div
            role="tabpanel"
            id="panel-address"
            aria-labelledby="tab-address"
            className="space-y-5"
          >
            {candidateFormConfig.sections.address.enabled && (
              <SectionCard
                icon={MapPin}
                title="Current and permanent address"
                description="Enter your current residence details. If your permanent address is different, add it below and upload the requested proofs."
              >
                {!configuredAddressVerificationLocations.length &&
                  candidateFormConfig.address.showVerificationLocationSelector &&
                  (candidateFormConfig.address.currentAddressEnabled ||
                    candidateFormConfig.address.permanentAddressEnabled) && (
                    <fieldset className="mb-5 rounded-xl border border-slate-200 bg-slate-50 p-4">
                      <legend className="px-1 text-sm font-semibold text-slate-800">
                        Which address should be verified?
                      </legend>
                      <p className="mb-3 text-xs text-slate-600">
                        Select one or both locations for address verification.
                      </p>
                      <div className="flex flex-wrap gap-x-6 gap-y-3">
                        {(
                          [
                            ['current', 'Current address', candidateFormConfig.address.currentAddressEnabled],
                            ['permanent', 'Permanent address', candidateFormConfig.address.permanentAddressEnabled],
                          ] as const
                        )
                          .filter(([, , enabled]) => enabled)
                          .map(([location, label]) => (
                            <label
                              key={location}
                              className="inline-flex items-center gap-2 text-sm font-medium text-slate-700"
                            >
                              <input
                                type="checkbox"
                                checked={getAddressVerificationLocations().includes(location)}
                                onChange={(event) => {
                                  const selected = new Set(
                                    (form.addressVerificationLocations ?? '').split(',').filter(Boolean),
                                  );
                                  if (event.target.checked) selected.add(location);
                                  else selected.delete(location);
                                  setForm((previous) => ({
                                    ...previous,
                                    addressVerificationLocations: [...selected].join(','),
                                  }));
                                }}
                                disabled={profileReadOnly}
                                className="h-4 w-4 accent-[var(--accent)]"
                              />
                              {label}
                            </label>
                          ))}
                      </div>
                    </fieldset>
                  )}
                {addressFormSections.map((section) => {
                  const currentFields = addressFormFields.filter(
                    (field) =>
                      section.fields.includes(field) &&
                      (field.key.startsWith('current_') || field.key === 'residence_type') &&
                      addressFieldIsVisible(field),
                  );
                  const permanentFields = addressFormFields.filter(
                    (field) =>
                      section.fields.includes(field) &&
                      field.key.startsWith('permanent_') &&
                      addressFieldIsVisible(field),
                  );
                  const otherFields = addressFormFields.filter(
                    (field) =>
                      section.fields.includes(field) &&
                      !field.key.startsWith('current_') &&
                      field.key !== 'residence_type' &&
                      !field.key.startsWith('permanent_') &&
                      addressFieldIsVisible(field),
                  );
                  return (
                    <section key={section.id} className="mb-5 space-y-4">
                      {section.label && (
                        <h3 className="text-sm font-semibold text-slate-900">{section.label}</h3>
                      )}
                      {currentFields.length > 0 && (
                        <div className="rounded-xl border border-slate-200 p-4">
                          <h4 className="mb-3 text-sm font-semibold text-slate-800">Current address</h4>
                          <div className="grid gap-3 sm:grid-cols-2">
                            {currentFields.map(renderAddressField)}
                          </div>
                        </div>
                      )}
                      {otherFields.length > 0 && (
                        <div className="grid gap-3 sm:grid-cols-2">
                          {otherFields.map(renderAddressField)}
                        </div>
                      )}
                      {permanentFields.length > 0 && (
                        <div className="rounded-xl border border-slate-200 p-4">
                          <h4 className="mb-3 text-sm font-semibold text-slate-800">Permanent address</h4>
                          <div className="grid gap-3 sm:grid-cols-2">
                            {permanentFields.map(renderAddressField)}
                          </div>
                        </div>
                      )}
                    </section>
                  );
                })}
                {candidateFormConfig.address.currentAddressEnabled &&
                  renderAddressLocationUpload('current')}
                {candidateFormConfig.address.permanentAddressEnabled &&
                  (permanentAddressDetailsVisible ||
                    configuredAddressVerificationLocations.includes('permanent')) &&
                  renderAddressLocationUpload('permanent')}
                {addressFormDocuments
                  .filter((document) => {
                    return (
                      document.required &&
                      document.code !== 'CURRENT_ADDRESS_PROOF' &&
                      document.code !== 'PERMANENT_ADDRESS_PROOF' &&
                      addressFieldIsVisible(document)
                    );
                  })
                  .map((document) => {
                    const marker = addressFormDocumentNumber(document.code);
                    const documents = portal.documents.filter(
                      (item) => item.documentNumber === marker,
                    );
                    const types = (document.acceptedTypes ?? []).flatMap((type) =>
                      type === 'PDF'
                        ? ['application/pdf']
                        : type === 'JPG'
                          ? ['image/jpeg']
                          : type === 'PNG'
                            ? ['image/png']
                            : [],
                    );
                    const accept = [
                      ...(types.includes('application/pdf') ? ['application/pdf', '.pdf'] : []),
                      ...(types.includes('image/jpeg') ? ['image/jpeg', '.jpg', '.jpeg'] : []),
                      ...(types.includes('image/png') ? ['image/png', '.png'] : []),
                    ].join(',');
                    return (
                      <div key={document.code} className="mb-4 rounded-xl border border-slate-200 p-4">
                        <h4 className="text-sm font-semibold text-slate-800">
                          {document.label}
                          {document.required && <RequiredMark />}
                        </h4>
                        {addressUploadTypes.length > 0 ? (
                          <AttachmentUploader
                            token={token}
                            title={`Upload ${document.label.toLowerCase()}`}
                            description="Add a clear PDF or image of this address proof."
                            types={addressUploadTypes}
                            requireAnyType={document.required}
                            documentNumber={marker}
                            documentCategory="ADDRESS"
                            acceptedMimeTypes={types.length ? types : undefined}
                            accept={accept || undefined}
                            acceptedFormatLabel={(document.acceptedTypes ?? []).join(', ') || undefined}
                            uploadOnSelect
                            beforeUpload={async () =>
                              !dirtyBySection.address || saveSection('address', true)
                            }
                            onUploaded={afterUpload}
                            readOnly={uploadReadOnly}
                          />
                        ) : (
                          <p className="mt-2 text-sm text-red-600">
                            No address document types are enabled. Contact the company administrator.
                          </p>
                        )}
                        <div className="mt-3">
                          <DocumentList
                            documents={documents}
                            emptyText={`No ${document.label.toLowerCase()} uploaded yet.`}
                            onDeleteDocument={deleteUploadedDocument}
                            deletingDocumentId={deletingDocumentId}
                            readOnly={uploadReadOnly}
                          />
                        </div>
                      </div>
                    );
                  })}
              </SectionCard>
            )}
          </div>
        )}

        {currentTab === 'education' && (
          <div
            role="tabpanel"
            id="panel-education"
            aria-labelledby="tab-education"
            className="space-y-5"
          >
            <SectionCard
              icon={GraduationCap}
              title="Education"
              description={
                usesDynamicEducationForm
                  ? candidateFormConfig.dynamicForms.EDUCATION.definition?.description ||
                    'Complete the education details and uploads configured for this client.'
                  : 'Add each education record separately, up to five records. Attach the matching certificate or marksheet to each record.'
              }
            >
              <div className="space-y-4">
                {educationRecords.map((record, index) => {
                  const documents = educationDocuments.filter(
                    (document) => document.documentNumber === record.id,
                  );
                  return (
                    <section key={record.id} className="rounded-xl border border-slate-200 p-4">
                      <div className="mb-4 flex items-center justify-between gap-3">
                        <div>
                          <h3 className="text-sm font-semibold text-slate-900">
                            {usesDynamicEducationForm
                              ? dynamicEducationSections[0]?.label || `Education ${index + 1}`
                              : index === 0
                                ? 'Education'
                                : `Education record ${index + 1}`}
                          </h3>
                          <p className="mt-1 text-xs text-slate-500">
                            {usesDynamicEducationForm
                              ? 'Provide the details requested by this client.'
                              : 'Enter your education details as they appear on your certificate.'}
                          </p>
                        </div>
                        {educationRepeatable &&
                          educationRecords.length >
                            (usesDynamicEducationForm ? Math.max(educationMinimum, 1) : 1) && (
                            <button
                              type="button"
                              onClick={() =>
                                setEducationRecords((previous) =>
                                  previous.filter((item) => item.id !== record.id),
                                )
                              }
                              disabled={profileReadOnly}
                              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50"
                            >
                              <Trash2 size={14} aria-hidden="true" /> Remove
                            </button>
                          )}
                      </div>
                      {usesDynamicEducationForm ? (
                        <div className="space-y-4">
                          {dynamicEducationSections.map((dynamicSection) => {
                            if (!dynamicSection.repeatable && index > 0) return null;
                            const visibleFields = dynamicSection.fields.filter(
                              (field) =>
                                field.enabled !== false &&
                                (!field.visibleWhen ||
                                  record[field.visibleWhen.field] ===
                                    field.visibleWhen.equals),
                            );
                            const sectionDocuments = (dynamicSection.documents ?? []).filter(
                              (document) =>
                                document.enabled !== false &&
                                (!document.visibleWhen ||
                                  record[document.visibleWhen.field] ===
                                    document.visibleWhen.equals),
                            );
                            return (
                              <div key={dynamicSection.id}>
                                {dynamicEducationSections.length > 1 && (
                                  <h4 className="mb-3 text-sm font-semibold text-slate-800">
                                    {dynamicSection.label}
                                  </h4>
                                )}
                                <div className="grid gap-4 sm:grid-cols-2">
                                  {visibleFields.map((field) => {
                                    const value = record[field.key];
                                    const educationOptionKey =
                                      field.key === 'qualification' || field.key === 'education_level'
                                        ? 'qualification'
                                        : ['courseName', 'course_name', 'degree_name'].includes(
                                              field.key,
                                            )
                                          ? 'courseName'
                                          : null;
                                    const educationOptions = educationOptionKey
                                      ? field.options?.length
                                        ? field.options
                                        : educationRecordFields.find(
                                              (configuredField) =>
                                                configuredField.key === educationOptionKey,
                                            )?.options
                                      : undefined;
                                    const renderedFieldType = educationOptionKey
                                      ? 'select'
                                      : field.type;
                                    const selectOptions =
                                      educationOptions &&
                                      typeof value === 'string' &&
                                      value &&
                                      !educationOptions.includes(value)
                                        ? [value, ...educationOptions]
                                        : (educationOptions ?? field.options ?? []);
                                    const updateValue = (nextValue: unknown) =>
                                      setEducationRecords((previous) =>
                                        previous.map((item) =>
                                          item.id === record.id
                                            ? { ...item, [field.key]: nextValue }
                                            : item,
                                        ),
                                      );
                                    const inputClass =
                                      'mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm disabled:bg-slate-50';
                                    const gpsValue =
                                      value && typeof value === 'object'
                                        ? (value as Record<string, unknown>)
                                        : null;
                                    return (
                                      <label
                                        key={field.key}
                                        className={`text-sm font-medium text-slate-700 ${
                                          renderedFieldType === 'textarea' ||
                                          renderedFieldType === 'gps'
                                            ? 'sm:col-span-2'
                                            : ''
                                        }`}
                                      >
                                        {field.label}
                                        {field.required && (
                                          <span className="ml-1 text-red-600">*</span>
                                        )}
                                        {field.type === 'checkbox' ? (
                                          <span className="mt-2 flex items-center gap-2">
                                            <input
                                              type="checkbox"
                                              checked={value === true}
                                              disabled={profileReadOnly}
                                              onChange={(event) =>
                                                updateValue(event.target.checked)
                                              }
                                            />
                                            <span>{field.placeholder || 'Yes'}</span>
                                          </span>
                                        ) : field.type === 'gps' ? (
                                          <span className="mt-2 flex flex-wrap items-center gap-3">
                                            <button
                                              type="button"
                                              disabled={profileReadOnly}
                                              onClick={() => {
                                                if (!navigator.geolocation) {
                                                  setError(
                                                    'Location access is not available in this browser.',
                                                  );
                                                  return;
                                                }
                                                navigator.geolocation.getCurrentPosition(
                                                  (position) => {
                                                    updateValue({
                                                      latitude: position.coords.latitude,
                                                      longitude: position.coords.longitude,
                                                      accuracy: position.coords.accuracy,
                                                    });
                                                    setError('');
                                                  },
                                                  () =>
                                                    setError(
                                                      'Location permission was not granted.',
                                                    ),
                                                  {
                                                    enableHighAccuracy: true,
                                                    timeout: 10000,
                                                  },
                                                );
                                              }}
                                              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold disabled:opacity-50"
                                            >
                                              Capture location
                                            </button>
                                            {gpsValue && (
                                              <span className="text-xs text-slate-600">
                                                {String(gpsValue.latitude)},{' '}
                                                {String(gpsValue.longitude)}
                                              </span>
                                            )}
                                          </span>
                                        ) : renderedFieldType === 'select' ? (
                                          <select
                                            value={typeof value === 'string' ? value : ''}
                                            required={field.required}
                                            disabled={profileReadOnly}
                                            onChange={(event) => updateValue(event.target.value)}
                                            className={inputClass}
                                          >
                                            <option value="">Select an option</option>
                                            {selectOptions.map((option) => (
                                              <option key={option} value={option}>
                                                {option}
                                              </option>
                                            ))}
                                          </select>
                                        ) : field.type === 'textarea' ? (
                                          <textarea
                                            value={typeof value === 'string' ? value : ''}
                                            required={field.required}
                                            placeholder={field.placeholder}
                                            disabled={profileReadOnly}
                                            onChange={(event) => updateValue(event.target.value)}
                                            className={inputClass}
                                          />
                                        ) : (
                                          <input
                                            type={
                                              field.type === 'email'
                                                ? 'email'
                                                : field.type === 'phone'
                                                  ? 'tel'
                                                  : field.type === 'number'
                                                    ? 'number'
                                                    : field.type === 'date'
                                                      ? 'date'
                                                      : 'text'
                                            }
                                            value={typeof value === 'string' ? value : ''}
                                            required={field.required}
                                            placeholder={field.placeholder}
                                            disabled={profileReadOnly}
                                            onChange={(event) => updateValue(event.target.value)}
                                            className={inputClass}
                                          />
                                        )}
                                      </label>
                                    );
                                  })}
                                </div>
                                {sectionDocuments.map((document) => {
                                  const requirementCode = educationRequirementCode(
                                    dynamicSection.id,
                                    document.code,
                                  );
                                  const uploaded = dynamicEducationDocuments.filter(
                                    (item) =>
                                      item.documentRequirementCode === requirementCode &&
                                      item.documentNumber === record.id,
                                  );
                                  const accept = document.acceptedTypes
                                    .flatMap((type) =>
                                      type === 'JPG'
                                        ? ['.jpg', '.jpeg']
                                        : [`.${type.toLowerCase()}`],
                                    )
                                    .join(',');
                                  return (
                                    <div
                                      key={requirementCode}
                                      className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3"
                                    >
                                      <div className="flex flex-wrap items-center justify-between gap-2">
                                        <h5 className="text-sm font-semibold text-slate-800">
                                          {document.label}
                                          {document.required && (
                                            <span className="ml-1 text-red-600">*</span>
                                          )}
                                        </h5>
                                        <span className="text-xs text-slate-500">
                                          {document.acceptedTypes.join(', ')} ·{' '}
                                          {document.maxFileSizeMb ?? 10} MB max
                                        </span>
                                      </div>
                                      {document.instructions && (
                                        <p className="mt-1 text-xs text-slate-600">
                                          {document.instructions}
                                        </p>
                                      )}
                                      {uploaded.length > 0 && (
                                        <DocumentList
                                          documents={uploaded}
                                          emptyText="No matching document uploaded."
                                          documentLabel={candidatePortalDocumentLabel}
                                          onDeleteDocument={deleteUploadedDocument}
                                          deletingDocumentId={deletingDocumentId}
                                          readOnly={uploadReadOnly}
                                        />
                                      )}
                                      {!uploadReadOnly && (
                                        <label className="mt-3 flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-slate-300 bg-white px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-100">
                                          {uploadingEducationCode === requirementCode ? (
                                            <Loader2 size={15} className="animate-spin" />
                                          ) : (
                                            <Upload size={15} />
                                          )}
                                          {uploadingEducationCode === requirementCode
                                            ? 'Uploading…'
                                            : uploaded.length
                                              ? 'Add or replace files'
                                              : 'Choose files'}
                                          <input
                                            type="file"
                                            multiple
                                            accept={accept}
                                            disabled={
                                              uploadingEducationCode === requirementCode
                                            }
                                            onChange={(event) => {
                                              const files = Array.from(
                                                event.currentTarget.files ?? [],
                                              );
                                              event.currentTarget.value = '';
                                              void uploadEducationDocuments(
                                                dynamicSection.id,
                                                document,
                                                record.id,
                                                files,
                                              );
                                            }}
                                            className="sr-only"
                                          />
                                        </label>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <>
                          <div className="grid gap-4 sm:grid-cols-2">
                            {educationRecordFields.map((field) => (
                              <Field
                                key={field.key}
                                def={{ ...field, key: `education_${record.id}_${field.key}` }}
                                value={String(record[field.key] ?? '')}
                                error={fieldErrors[`education_${record.id}_${field.key}`]}
                                disabled={profileReadOnly}
                                onChange={(value) =>
                                  setEducationRecords((previous) =>
                                    previous.map((item) =>
                                      item.id === record.id
                                        ? {
                                            ...item,
                                            [field.key]: field.format
                                              ? field.format(value)
                                              : value,
                                          }
                                        : item,
                                    ),
                                  )
                                }
                              />
                            ))}
                          </div>
                          {educationUploadTypes.length > 0 && (
                            <div className="mt-5">
                              <h4 className="mb-2 text-sm font-medium text-slate-700">
                                Education documents
                                {requiredEducationUploadTypes.length > 0 && <RequiredMark />}
                              </h4>
                              <AttachmentUploader
                                variant="inline"
                                token={token}
                                types={educationUploadTypes}
                                requiredTypes={requiredEducationUploadTypes}
                                documentNumber={record.id}
                                documentCategory="EDUCATION"
                                typeLabels={educationDocumentLabels}
                                uploadOnSelect
                                beforeUpload={async () =>
                                  !dirtyBySection.education ||
                                  !Object.entries(record).some(
                                    ([key, value]) =>
                                      key !== 'id' &&
                                      (typeof value === 'string'
                                        ? value.trim().length > 0
                                        : value !== null &&
                                          value !== undefined &&
                                          value !== false),
                                  ) ||
                                  saveSection('education', true)
                                }
                                onUploaded={afterUpload}
                                readOnly={uploadReadOnly}
                              />
                              <div className="mt-3">
                                <DocumentList
                                  documents={documents}
                                  emptyText="No document attached to this education record yet."
                                  documentLabel={candidatePortalDocumentLabel}
                                  documentTypeLabels={educationDocumentLabels}
                                  onDeleteDocument={deleteUploadedDocument}
                                  deletingDocumentId={deletingDocumentId}
                                  readOnly={uploadReadOnly}
                                />
                              </div>
                            </div>
                          )}
                        </>
                      )}
                    </section>
                  );
                })}
                {educationRepeatable && educationRecords.length < educationMaximum && (
                  <button
                    type="button"
                    onClick={() =>
                      setEducationRecords((previous) => [...previous, emptyEducationRecord()])
                    }
                    disabled={profileReadOnly}
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3.5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  >
                    <Plus size={16} aria-hidden="true" /> Add education
                  </button>
                )}
                {educationRecords.length > educationMaximum ? (
                  <p role="alert" className="text-xs text-amber-700">
                    {educationRecords.length} saved records exceed the {educationMaximum}-record
                    limit. Remove at least {educationRecords.length - educationMaximum} before
                    adding another record.
                  </p>
                ) : (
                  <p className="text-xs text-slate-500">
                    {educationRecords.length} of {educationMaximum} education records added.
                    Changes save automatically.
                  </p>
                )}
              </div>
            </SectionCard>
            {customFormsFor('EDUCATION').map((form) => (
              <CandidateFormTemplateUpload
                key={form.id}
                token={token}
                accent={accent}
                form={form}
                documents={portal.documents}
                onUploaded={refreshPortal}
                readOnly={uploadReadOnly}
              />
            ))}
          </div>
        )}

        {currentTab === 'employment' && (
          <div
            role="tabpanel"
            id="panel-employment"
            aria-labelledby="tab-employment"
            className="space-y-5"
          >
            {fresherOptionEnabled &&
              (candidateFormConfig.currentEmploymentEnabled || pastEmploymentEnabled) && (
              <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={isFresher}
                onChange={(event) => updateFresherStatus(event.target.checked)}
                disabled={profileReadOnly}
                className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--accent)]"
              />
              <span>
                <span className="block font-semibold text-slate-900">I am a fresher</span>
                <span className="mt-1 block text-xs text-slate-500">
                  Select this if you have no employment history. All employer details and
                  employer-specific document uploads will be hidden.
                </span>
              </span>
            </label>
            )}
            {candidateFormConfig.sections.employment.enabled &&
            usesDynamicEmploymentForm &&
            (currentEmploymentEnabled || pastEmploymentEnabled) &&
            !isFresher && (
              <SectionCard
                icon={BriefcaseBusiness}
                title="Employment history"
                description={
                  candidateFormConfig.dynamicForms.EMPLOYMENT.definition?.description ||
                  `Add your employer records and the documents requested for each one. You can add up to ${dynamicEmploymentMaximum} record${dynamicEmploymentMaximum === 1 ? '' : 's'}.`
                }
              >
                <div className="space-y-4">
                  {visibleDynamicEmploymentRecords.map((record, index) => {
                    const isCurrent = dynamicEmploymentRecordIsCurrent(record, index);
                    const canUploadRecord = savedDynamicEmploymentIds.includes(record.id);
                    return (
                      <section
                        key={record.id}
                        className="rounded-xl border border-slate-200 bg-white p-4"
                      >
                        <div className="mb-4 flex items-center justify-between gap-3">
                          <h3 className="text-sm font-semibold text-slate-900">
                            {isCurrent ? 'Current employer' : `Previous employer ${index + 1}`}
                          </h3>
                          {visibleDynamicEmploymentRecords.length > dynamicEmploymentMinimum && (
                            <button
                              type="button"
                              onClick={() =>
                                setDynamicEmploymentRecords((previous) =>
                                  previous.filter((item) => item.id !== record.id),
                                )
                              }
                              disabled={profileReadOnly}
                              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50"
                            >
                              <Trash2 size={14} aria-hidden="true" /> Remove
                            </button>
                          )}
                        </div>
                        {dynamicEmploymentSections.map((dynamicSection) => {
                          const sectionFields = dynamicSection.fields.filter(
                            (field) =>
                              field.enabled !== false &&
                              (currentEmploymentEnabled ||
                                !CURRENT_EMPLOYMENT_STATUS_KEYS.has(field.key)),
                          );
                          const sectionDocuments = (dynamicSection.documents ?? []).filter(
                            (document) =>
                              document.enabled !== false &&
                              (!document.visibleWhen ||
                                record[document.visibleWhen.field] ===
                                  document.visibleWhen.equals),
                          );
                          if (!sectionFields.length && !sectionDocuments.length) return null;
                          return (
                            <div key={dynamicSection.id} className="mb-4 last:mb-0">
                              {dynamicSection.label && (
                                <h4 className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
                                  {dynamicSection.label}
                                </h4>
                              )}
                              {sectionFields.length > 0 && (
                                <div className="grid gap-3 sm:grid-cols-2">
                                  {sectionFields.map((field) =>
                                    renderDynamicEmploymentField(record, field),
                                  )}
                                </div>
                              )}
                              {sectionDocuments.map((document) => {
                                const requirementCode = employmentRequirementCode(
                                  dynamicSection.id,
                                  document.code,
                                );
                                const uploaded = dynamicEmploymentDocuments.filter(
                                  (item) =>
                                    item.documentRequirementCode === requirementCode &&
                                    item.documentNumber === record.id,
                                );
                                const accept = document.acceptedTypes
                                  .flatMap((type) =>
                                    type === 'JPG'
                                      ? ['.jpg', '.jpeg']
                                      : [`.${type.toLowerCase()}`],
                                  )
                                  .join(',');
                                return (
                                  <div
                                    key={requirementCode}
                                    className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3"
                                  >
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <h5 className="text-sm font-semibold text-slate-800">
                                        {document.label}
                                        {document.required && <RequiredMark />}
                                      </h5>
                                      <span className="text-xs text-slate-500">
                                        {document.acceptedTypes.join(', ')} ·{' '}
                                        {document.maxFileSizeMb ?? 10} MB max
                                      </span>
                                    </div>
                                    {document.instructions && (
                                      <p className="mt-1 text-xs text-slate-600">
                                        {document.instructions}
                                      </p>
                                    )}
                                    {uploaded.length > 0 && (
                                      <DocumentList
                                        documents={uploaded}
                                        emptyText="No matching document uploaded."
                                        documentLabel={candidatePortalDocumentLabel}
                                        onDeleteDocument={deleteUploadedDocument}
                                        deletingDocumentId={deletingDocumentId}
                                        readOnly={uploadReadOnly}
                                      />
                                    )}
                                    {!uploadReadOnly && (
                                      <label className="mt-3 flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-slate-300 bg-white px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-100">
                                        {uploadingEmploymentCode === requirementCode ? (
                                          <Loader2 size={15} className="animate-spin" />
                                        ) : (
                                          <Upload size={15} />
                                        )}
                                        {uploadingEmploymentCode === requirementCode
                                          ? 'Uploading…'
                                          : uploaded.length
                                            ? 'Add or replace files'
                                            : 'Choose files'}
                                        <input
                                          type="file"
                                          multiple
                                          accept={accept}
                                          disabled={
                                            uploadingEmploymentCode === requirementCode
                                          }
                                          onChange={(event) => {
                                            const files = Array.from(
                                              event.currentTarget.files ?? [],
                                            );
                                            event.currentTarget.value = '';
                                            void uploadEmploymentDocuments(
                                              dynamicSection.id,
                                              document,
                                              record.id,
                                              files,
                                            );
                                          }}
                                          className="sr-only"
                                        />
                                      </label>
                                    )}
                                    {!canUploadRecord && (
                                      <p className="mt-2 text-xs text-slate-500">
                                        Employer details will be saved before the file uploads.
                                      </p>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          );
                        })}
                      </section>
                    );
                  })}
                  {visibleDynamicEmploymentRecords.length < dynamicEmploymentMaximum && (
                    <button
                      type="button"
                      onClick={() =>
                        setDynamicEmploymentRecords((previous) => [
                          ...previous,
                          emptyDynamicEmploymentRecord(),
                        ])
                      }
                      disabled={profileReadOnly}
                      className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3.5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                    >
                      <Plus size={16} aria-hidden="true" /> Add employer
                    </button>
                  )}
                  {visibleDynamicEmploymentRecords.length > dynamicEmploymentMaximum && (
                    <p role="alert" className="text-xs text-amber-700">
                      {visibleDynamicEmploymentRecords.length} employer records exceed the
                      {` ${dynamicEmploymentMaximum}-record`} limit. Remove at least{' '}
                      {visibleDynamicEmploymentRecords.length - dynamicEmploymentMaximum} before
                      saving.
                    </p>
                  )}
                  <p className="text-xs text-slate-500">
                    {visibleDynamicEmploymentRecords.length} of {dynamicEmploymentMaximum} employer
                    records (at least {dynamicEmploymentMinimum} required).
                  </p>
                </div>
              </SectionCard>
            )}
            {!usesDynamicEmploymentForm &&
            candidateFormConfig.currentEmploymentEnabled &&
              !isFresher &&
              sectionPanel(
                'employment',
                BriefcaseBusiness,
                'Current employer',
                'Add your current employer and role details.',
              )}
            {!usesDynamicEmploymentForm &&
              candidateFormConfig.currentEmploymentEnabled &&
              !isFresher &&
              candidateFormConfig.sections.employment.enabled &&
              employmentUploadTypes.length > 0 && (
                <>
                  <AttachmentUploader
                    token={token}
                    title="Current employer documents"
                    description={
                      'Upload the employment document types requested for your current employer.'
                    }
                    types={employmentUploadTypes}
                    requiredTypes={requiredEmploymentTypesFor(0)}
                    requireAnyType={requireAnyEmploymentDocumentFor(0)}
                    documentCategory="EMPLOYMENT"
                    documentNumber={CURRENT_EMPLOYMENT_RECORD_ID}
                    uploadOnSelect
                    beforeUpload={async () =>
                      !dirtyBySection.employment || saveSection('employment', true)
                    }
                    onUploaded={afterUpload}
                    readOnly={uploadReadOnly}
                  />
                  <div className="px-1">
                    <h3 className="mb-2 text-sm font-semibold text-slate-900">
                      Attached to your current employer ({currentEmployerDocuments.length})
                    </h3>
                    <DocumentList
                      documents={currentEmployerDocuments}
                      emptyText="No document attached to your current employer."
                      onDeleteDocument={deleteUploadedDocument}
                      deletingDocumentId={deletingDocumentId}
                      readOnly={uploadReadOnly}
                    />
                  </div>
                </>
              )}
            {candidateFormConfig.sections.employment.enabled &&
              !usesDynamicEmploymentForm &&
              pastEmploymentEnabled &&
              !isFresher && (
              <SectionCard
                icon={BriefcaseBusiness}
                title="Past employers"
                description={`Add at least ${minPastEmploymentRecords} previous employer${minPastEmploymentRecords === 1 ? '' : 's'}, starting with the most recent. You can include up to ${maxPastEmploymentRecords}.`}
              >
                <div className="space-y-4">
                  {pastEmployments.map((employment, index) => (
                    <div key={employment.id} className="rounded-xl border border-slate-200 p-4">
                      <div className="mb-4 flex items-center justify-between gap-3">
                        <h3 className="text-sm font-semibold text-slate-900">
                          Past employer {index + 1}
                        </h3>
                        {pastEmployments.length > minPastEmploymentRecords && (
                          <button
                            type="button"
                            onClick={() =>
                              setPastEmployments((previous) =>
                                previous.filter((_, itemIndex) => itemIndex !== index),
                              )
                            }
                            disabled={profileReadOnly}
                            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50"
                          >
                            <Trash2 size={14} aria-hidden="true" /> Remove
                          </button>
                        )}
                      </div>
                      <div className="grid gap-4 sm:grid-cols-2">
                        {pastEmploymentFields.map((field) => (
                          <Field
                            key={`${index}-${field.key}`}
                            def={{
                              ...field,
                              required:
                                field.key === 'employerName'
                                ? index < minPastEmploymentRecords ||
                                  (field.required && hasPastEmploymentDetails(employment))
                                  : hasPastEmploymentDetails(employment) && field.required,
                              key: `past-${index}-${field.key}`,
                            }}
                            value={employment[field.key as keyof PastEmploymentForm]}
                            error={fieldErrors[`past_${index}_${field.key}`]}
                            disabled={profileReadOnly}
                            onChange={(value) =>
                              setPastEmployments((previous) =>
                                previous.map((item, itemIndex) =>
                                  itemIndex === index ? { ...item, [field.key]: value } : item,
                                ),
                              )
                            }
                          />
                        ))}
                      </div>
                      {employmentUploadTypes.length > 0 && (
                        <div className="mt-4 border-t border-slate-100 pt-4">
                          <AttachmentUploader
                            token={token}
                            title={`Documents for past employer ${index + 1}`}
                            description="Upload the employment document types requested for this employer."
                            types={employmentUploadTypes}
                            requiredTypes={requiredEmploymentTypesFor(index + 1)}
                            requireAnyType={requireAnyEmploymentDocumentFor(index + 1)}
                            documentCategory="EMPLOYMENT"
                            documentNumber={employment.id}
                            uploadOnSelect
                            beforeUpload={async () =>
                              !dirtyBySection.employment || saveSection('employment', true)
                            }
                            onUploaded={afterUpload}
                            readOnly={uploadReadOnly}
                          />
                          <div className="mt-3">
                            <p className="mb-2 text-xs font-medium text-slate-500">
                              Attached documents
                            </p>
                            <DocumentList
                              documents={employmentDocuments.filter(
                                (document) => document.documentNumber === employment.id,
                              )}
                              emptyText="No document attached to this employer."
                              onDeleteDocument={deleteUploadedDocument}
                              deletingDocumentId={deletingDocumentId}
                              readOnly={uploadReadOnly}
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                  {pastEmployments.length < maxPastEmploymentRecords && (
                    <button
                      type="button"
                      onClick={() =>
                        setPastEmployments((previous) => [...previous, emptyPastEmployment()])
                      }
                      disabled={profileReadOnly}
                      className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3.5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                    >
                      <Plus size={16} aria-hidden="true" /> Add more
                    </button>
                  )}
                  {pastEmployments.length > maxPastEmploymentRecords && (
                    <p role="alert" className="text-xs text-amber-700">
                      This form currently has {pastEmployments.length} past employer records, but
                      the limit is {maxPastEmploymentRecords}. Remove{' '}
                      {pastEmployments.length - maxPastEmploymentRecords} before saving.
                    </p>
                  )}
                  <p className="text-xs text-slate-500">
                    {pastEmployments.length} of {maxPastEmploymentRecords} past employer records
                    (at least {minPastEmploymentRecords} required).
                  </p>
                </div>
              </SectionCard>
            )}
            {candidateFormConfig.sections.employment.enabled &&
              !usesDynamicEmploymentForm &&
              !isFresher &&
              (candidateFormConfig.currentEmploymentEnabled || pastEmploymentEnabled) &&
              employmentUploadTypes.length === 0 && (
                <p className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-500">
                  This client has not requested employment document uploads.
                </p>
              )}
            {customFormsFor('EMPLOYMENT').map((form) => (
              <CandidateFormTemplateUpload
                key={form.id}
                token={token}
                accent={accent}
                form={form}
                documents={portal.documents}
                onUploaded={refreshPortal}
                readOnly={uploadReadOnly}
              />
            ))}
            {!isFresher && otherEmploymentDocuments.length > 0 && (
              <div className="px-1">
                <h3 className="mb-2 text-sm font-semibold text-slate-900">
                  Other employment documents ({otherEmploymentDocuments.length})
                </h3>
                <DocumentList
                  documents={otherEmploymentDocuments}
                  emptyText=""
                  onDeleteDocument={deleteUploadedDocument}
                  deletingDocumentId={deletingDocumentId}
                  readOnly={uploadReadOnly}
                />
              </div>
            )}
          </div>
        )}

        {currentTab === 'policeVerification' && (
          <div
            role="tabpanel"
            id="panel-policeVerification"
            aria-labelledby="tab-policeVerification"
            className="space-y-4"
          >
            <div className="px-1">
              <h2 className="text-lg font-semibold">Police verification forms</h2>
              <p className="mt-1 text-sm text-slate-600">
                Provide the details configured by your client, then upload any requested files.
              </p>
            </div>
            {usesDynamicPoliceForm && (
              <SectionCard
                icon={ShieldCheck}
                title="Police verification addresses"
                description={
                  candidateFormConfig.dynamicForms?.[dynamicPoliceCheckType]?.definition
                    ?.description ||
                  `Provide at least ${dynamicPoliceMinimum} police verification record${dynamicPoliceMinimum === 1 ? '' : 's'}.`
                }
              >
                <div className="space-y-4">
                  {dynamicPoliceRecords.map((record, recordIndex) => {
                    const canUploadRecord = savedDynamicPoliceIds.includes(record.id);
                    return (
                      <section
                        key={record.id}
                        className="rounded-xl border border-slate-200 bg-white p-4"
                      >
                        <div className="mb-4 flex items-center justify-between gap-3">
                          <h3 className="text-sm font-semibold text-slate-900">
                            Police verification address {recordIndex + 1}
                          </h3>
                          {dynamicPoliceRecords.length > dynamicPoliceMinimum && (
                            <button
                              type="button"
                              onClick={() =>
                                setDynamicPoliceRecords((previous) =>
                                  previous.filter((item) => item.id !== record.id),
                                )
                              }
                              disabled={profileReadOnly}
                              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50"
                            >
                              <Trash2 size={14} aria-hidden="true" /> Remove
                            </button>
                          )}
                        </div>
                        {dynamicPoliceSections.map((dynamicSection) => {
                          const sectionFields = dynamicSection.fields.filter(
                            (field) =>
                              field.enabled !== false &&
                              (!field.visibleWhen ||
                                record[field.visibleWhen.field] ===
                                  field.visibleWhen.equals),
                          );
                          const sectionDocuments = (dynamicSection.documents ?? []).filter(
                            (document) =>
                              document.enabled !== false &&
                              (!document.visibleWhen ||
                                record[document.visibleWhen.field] ===
                                  document.visibleWhen.equals),
                          );
                          if (!sectionFields.length && !sectionDocuments.length) return null;
                          return (
                            <div key={dynamicSection.id} className="mb-4 last:mb-0">
                              {dynamicSection.label && (
                                <h4 className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
                                  {dynamicSection.label}
                                </h4>
                              )}
                              {sectionFields.length > 0 && (
                                <div className="grid gap-3 sm:grid-cols-2">
                                  {sectionFields.map((field) =>
                                    renderDynamicPoliceField(record, field),
                                  )}
                                </div>
                              )}
                              {sectionDocuments.map((document) => {
                                const requirementCode = policeRequirementCode(
                                  dynamicSection.id,
                                  document.code,
                                );
                                const uploaded = dynamicPoliceDocuments.filter(
                                  (item) =>
                                    item.documentRequirementCode === requirementCode &&
                                    item.documentNumber === record.id,
                                );
                                const accept = document.acceptedTypes
                                  .flatMap((type) =>
                                    type === 'JPG'
                                      ? ['.jpg', '.jpeg']
                                      : [`.${type.toLowerCase()}`],
                                  )
                                  .join(',');
                                return (
                                  <div
                                    key={requirementCode}
                                    className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3"
                                  >
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <h5 className="text-sm font-semibold text-slate-800">
                                        {document.label}
                                        {document.required && <RequiredMark />}
                                      </h5>
                                      <span className="text-xs text-slate-500">
                                        {document.acceptedTypes.join(', ')} ·{' '}
                                        {document.maxFileSizeMb ?? 10} MB max
                                      </span>
                                    </div>
                                    {document.instructions && (
                                      <p className="mt-1 text-xs text-slate-600">
                                        {document.instructions}
                                      </p>
                                    )}
                                    {uploaded.length > 0 && (
                                      <DocumentList
                                        documents={uploaded}
                                        emptyText="No matching document uploaded."
                                        onDeleteDocument={deleteUploadedDocument}
                                        deletingDocumentId={deletingDocumentId}
                                        readOnly={uploadReadOnly}
                                      />
                                    )}
                                    {!uploadReadOnly && (
                                      <label className="mt-3 flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-slate-300 bg-white px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-100">
                                        {uploadingPoliceCode === requirementCode ? (
                                          <Loader2 size={15} className="animate-spin" />
                                        ) : (
                                          <Upload size={15} />
                                        )}
                                        {uploadingPoliceCode === requirementCode
                                          ? 'Uploading…'
                                          : uploaded.length
                                            ? 'Add or replace files'
                                            : 'Choose files'}
                                        <input
                                          type="file"
                                          multiple
                                          accept={accept}
                                          disabled={
                                            uploadingPoliceCode === requirementCode ||
                                            (!canUploadRecord && profileReadOnly)
                                          }
                                          onChange={(event) => {
                                            const files = Array.from(
                                              event.currentTarget.files ?? [],
                                            );
                                            event.currentTarget.value = '';
                                            void uploadPoliceDocuments(
                                              dynamicSection.id,
                                              document,
                                              record.id,
                                              files,
                                            );
                                          }}
                                          className="sr-only"
                                        />
                                      </label>
                                    )}
                                    {!canUploadRecord && (
                                      <p className="mt-2 text-xs text-slate-500">
                                        {profileReadOnly
                                          ? 'This address must be saved before uploads, but the form is locked.'
                                          : 'This address will be saved automatically before uploading.'}
                                      </p>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          );
                        })}
                      </section>
                    );
                  })}
                  {dynamicPoliceRecords.length < dynamicPoliceMaximum && (
                    <button
                      type="button"
                      onClick={() =>
                        setDynamicPoliceRecords((previous) => [
                          ...previous,
                          emptyDynamicPoliceRecord(),
                        ])
                      }
                      disabled={profileReadOnly}
                      className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3.5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                    >
                      <Plus size={16} aria-hidden="true" /> Add address
                    </button>
                  )}
                  <p className="text-xs text-slate-500">
                    {dynamicPoliceRecords.filter(
                      (record) =>
                        dynamicPoliceRecordHasDetails(record) ||
                        dynamicPoliceDocuments.some(
                          (document) => document.documentNumber === record.id,
                        ),
                    ).length}{' '}
                    of {dynamicPoliceMaximum} addresses (at least {dynamicPoliceMinimum} required).
                  </p>
                </div>
              </SectionCard>
            )}
            {policeVerificationForms.map((form) => (
              <CandidateFormTemplateUpload
                key={form.id}
                token={token}
                accent={accent}
                form={form}
                documents={portal.documents}
                onUploaded={refreshPortal}
                readOnly={uploadReadOnly}
                downloadAvailable={form.enabled}
                uploadAvailable={form.enabled}
              />
            ))}
            {policeVerificationForms.length === 0 && (
              <p className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-500">
                No police verification form is currently requested.
              </p>
            )}
          </div>
        )}

        {currentTab === 'bgv' && (
          <div role="tabpanel" id="panel-bgv" aria-labelledby="tab-bgv" className="space-y-4">
            <div className="px-1">
              <h2 className="text-lg font-semibold">BGV forms</h2>
              <p className="mt-1 text-sm text-slate-600">
                Download each form provided by the client, complete it and upload the completed
                copy.
              </p>
            </div>
            {bgvForms.map((form) => (
              <CandidateFormTemplateUpload
                key={form.id}
                token={token}
                accent={accent}
                form={form}
                documents={portal.documents}
                onUploaded={refreshPortal}
                readOnly={uploadReadOnly}
                downloadAvailable={form.enabled}
                uploadAvailable={form.enabled}
              />
            ))}
          </div>
        )}

        {currentTab === 'cibil' && (
          <div role="tabpanel" id="panel-cibil" aria-labelledby="tab-cibil" className="space-y-4">
            <div className="px-1">
              <h2 className="text-lg font-semibold">CIBIL form</h2>
              <p className="mt-1 text-sm text-slate-600">
                Download the client-provided CIBIL form, complete it and upload the completed copy.
                Required forms are marked with a red asterisk.
              </p>
            </div>
            {customFormsFor('CIBIL').map((form) => (
              <CandidateFormTemplateUpload
                key={form.id}
                token={token}
                accent={accent}
                form={form}
                documents={portal.documents}
                onUploaded={refreshPortal}
                readOnly={uploadReadOnly}
              />
            ))}
            {supportingDocumentsSection('CIBIL')}
          </div>
        )}

        {(['reference', 'court', 'world', 'socialMedia'] as const).map((key) => {
          const category = (
            {
              reference: 'REFERENCE',
              court: 'COURT',
              world: 'WORLD',
              socialMedia: 'SOCIAL_MEDIA',
            } as const
          )[key];
          const heading = {
            reference: 'Reference check',
            court: 'Court check',
            world: 'World check',
            socialMedia: 'Social media check',
          }[key];
          const forms = customFormsFor(category);
          return currentTab === key ? (
            <div
              key={key}
              role="tabpanel"
              id={`panel-${key}`}
              aria-labelledby={`tab-${key}`}
              className="space-y-4"
            >
              <div className="px-1">
                <h2 className="text-lg font-semibold">{heading}</h2>
                {key === 'reference' ? (
                  <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-600">
                    {candidateFormConfig.referenceDescription}
                  </p>
                ) : (
                  <p className="mt-1 text-sm text-slate-600">
                    Complete the requested client form and upload it here. Required items must be
                    submitted before consent.
                  </p>
                )}
              </div>
              {key === 'reference' && (
                fresherOptionEnabled && (
                  <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      checked={isFresher}
                      onChange={(event) => updateFresherStatus(event.target.checked)}
                      disabled={profileReadOnly}
                      className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--accent)]"
                    />
                    <span>
                      <span className="block font-semibold text-slate-900">I am a fresher</span>
                      <span className="mt-1 block text-xs text-slate-500">
                        Select this if you have no employment history. Professional reference
                        fields will be hidden.
                      </span>
                    </span>
                  </label>
                )
              )}
              {key === 'reference' && !isFresher && (
                <SectionCard
                  icon={Users}
                  title="Professional referees"
                  description={
                    usesDynamicReferenceForm
                      ? 'Complete the fields and upload documents configured for this client.'
                      : 'Add up to five former managers or senior colleagues who can comment on your professional work.'
                  }
                >
                  <div className="space-y-4">
                    {referenceChecks.length === 0 && (
                      <p className="rounded-lg border border-dashed border-slate-300 p-4 text-sm text-slate-500">
                        No professional references added yet.
                      </p>
                    )}
                    {referenceChecks.map((reference, index) => (
                      <section
                        key={reference.id}
                        className="rounded-xl border border-slate-200 p-4"
                      >
                        <div className="mb-3 flex items-center justify-between gap-3">
                          <h3 className="text-sm font-semibold text-slate-900">
                            {usesDynamicReferenceForm
                              ? dynamicReferenceSections[0]?.label || `Reference ${index + 1}`
                              : `Reference ${index + 1} – Professional Reference`}
                          </h3>
                          {referenceChecks.length > referenceMinimum && (
                            <button
                              type="button"
                              onClick={() =>
                                setReferenceChecks((previous) =>
                                  previous.filter((item) => item.id !== reference.id),
                                )
                              }
                              disabled={profileReadOnly}
                              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50"
                            >
                              <Trash2 size={13} />
                              Remove
                            </button>
                          )}
                        </div>
                        <div className="grid gap-4 sm:grid-cols-2">
                          {usesDynamicReferenceForm
                            ? dynamicReferenceSections.flatMap((section) =>
                                section.fields
                                  .filter(
                                    (field) =>
                                      field.enabled !== false &&
                                      (!field.visibleWhen ||
                                        reference[field.visibleWhen.field] ===
                                          field.visibleWhen.equals),
                                  )
                                  .map((field) => {
                                    const value = reference[field.key];
                                    const updateValue = (nextValue: unknown) =>
                                      setReferenceChecks((previous) =>
                                        previous.map((item) =>
                                          item.id === reference.id
                                            ? { ...item, [field.key]: nextValue }
                                            : item,
                                        ),
                                      );
                                    const className =
                                      'mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm disabled:bg-slate-50';
                                    const gpsValue =
                                      value && typeof value === 'object'
                                        ? (value as Record<string, unknown>)
                                        : null;
                                    return (
                                      <label
                                        key={`${section.id}-${field.key}`}
                                        className={`text-sm font-medium text-slate-700 ${
                                          field.type === 'textarea' || field.type === 'gps'
                                            ? 'sm:col-span-2'
                                            : ''
                                        }`}
                                      >
                                        {field.label}{' '}
                                        {field.required ? (
                                          <span className="text-red-600">*</span>
                                        ) : (
                                          <span className="text-slate-400">(optional)</span>
                                        )}
                                        {field.type === 'checkbox' ? (
                                          <span className="mt-2 flex items-center gap-2">
                                            <input
                                              type="checkbox"
                                              checked={value === true}
                                              required={field.required}
                                              onChange={(event) => updateValue(event.target.checked)}
                                              disabled={profileReadOnly}
                                            />
                                            <span>{field.placeholder || 'Yes'}</span>
                                          </span>
                                        ) : field.type === 'gps' ? (
                                          <span className="mt-2 flex flex-wrap items-center gap-3">
                                            <button
                                              type="button"
                                              disabled={profileReadOnly}
                                              onClick={() => {
                                                if (!navigator.geolocation) {
                                                  setError('Location access is not available in this browser.');
                                                  return;
                                                }
                                                navigator.geolocation.getCurrentPosition(
                                                  (position) => {
                                                    updateValue({
                                                      latitude: position.coords.latitude,
                                                      longitude: position.coords.longitude,
                                                      accuracy: position.coords.accuracy,
                                                    });
                                                    setError('');
                                                  },
                                                  () => setError('Location permission was not granted.'),
                                                  { enableHighAccuracy: true, timeout: 10000 },
                                                );
                                              }}
                                              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold disabled:opacity-50"
                                            >
                                              Capture location
                                            </button>
                                            {gpsValue && (
                                              <span className="text-xs text-slate-600">
                                                {String(gpsValue.latitude)}, {String(gpsValue.longitude)}
                                              </span>
                                            )}
                                          </span>
                                        ) : field.type === 'select' ? (
                                          <select
                                            required={field.required}
                                            value={typeof value === 'string' ? value : ''}
                                            onChange={(event) => updateValue(event.target.value)}
                                            disabled={profileReadOnly}
                                            className={className}
                                          >
                                            <option value="">Select an option</option>
                                            {(field.options ?? []).map((option) => (
                                              <option key={option} value={option}>
                                                {option}
                                              </option>
                                            ))}
                                          </select>
                                        ) : field.type === 'textarea' ? (
                                          <textarea
                                            required={field.required}
                                            placeholder={field.placeholder}
                                            value={typeof value === 'string' ? value : ''}
                                            onChange={(event) => updateValue(event.target.value)}
                                            disabled={profileReadOnly}
                                            className={className}
                                          />
                                        ) : (
                                          <input
                                            required={field.required}
                                            type={
                                              field.type === 'phone'
                                                ? 'tel'
                                                : field.type === 'number'
                                                  ? 'number'
                                                  : field.type === 'date'
                                                    ? 'date'
                                                    : field.type === 'email'
                                                      ? 'email'
                                                      : 'text'
                                            }
                                            placeholder={field.placeholder}
                                            value={typeof value === 'string' ? value : ''}
                                            onChange={(event) => updateValue(event.target.value)}
                                            disabled={profileReadOnly}
                                            className={className}
                                          />
                                        )}
                                      </label>
                                    );
                                  }),
                              )
                            : CANDIDATE_REFERENCE_FIELDS.filter(
                                ({ key: fieldKey }) => referenceFieldConfig[fieldKey].enabled,
                              ).map(({ key: fieldKey }) => {
                                const field = referenceFieldConfig[fieldKey];
                                const inputType =
                                  fieldKey === 'email'
                                    ? 'email'
                                    : fieldKey === 'phone'
                                      ? 'tel'
                                      : fieldKey === 'workingPeriodFrom' ||
                                          fieldKey === 'workingPeriodTo'
                                        ? 'month'
                                        : fieldKey === 'linkedInProfile'
                                          ? 'url'
                                          : 'text';
                                const maxLength =
                                  fieldKey === 'name' || fieldKey === 'organization'
                                    ? 255
                                    : fieldKey === 'designation' ||
                                        fieldKey === 'candidateDesignation'
                                      ? 150
                                      : fieldKey === 'email'
                                        ? 255
                                        : fieldKey === 'phone'
                                          ? 50
                                          : fieldKey === 'candidateDepartment'
                                            ? 120
                                            : fieldKey === 'linkedInProfile'
                                              ? 500
                                              : undefined;
                                return (
                                  <label key={fieldKey} className="text-sm font-medium text-slate-700">
                                    {field.label}{' '}
                                    {field.required ? (
                                      <span className="text-red-600">*</span>
                                    ) : (
                                      <span className="text-slate-400">(optional)</span>
                                    )}
                                    {fieldKey === 'relationship' ? (
                                      <select
                                        required={field.required}
                                        value={reference[fieldKey]}
                                        onChange={(event) =>
                                          setReferenceChecks((previous) =>
                                            previous.map((item) =>
                                              item.id === reference.id
                                                ? { ...item, [fieldKey]: event.target.value }
                                                : item,
                                            ),
                                          )
                                        }
                                        disabled={profileReadOnly}
                                        className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm disabled:bg-slate-50"
                                      >
                                        <option value="">Select relationship</option>
                                        {(field.options ?? [
                                          'Reporting Manager',
                                          'Team Leader',
                                          'Colleague',
                                        ]).map((option) => (
                                          <option key={option} value={option}>
                                            {option}
                                          </option>
                                        ))}
                                      </select>
                                    ) : (
                                      <input
                                        required={field.required}
                                        type={inputType}
                                        maxLength={maxLength}
                                        placeholder={field.placeholder}
                                        value={reference[fieldKey]}
                                        onChange={(event) =>
                                          setReferenceChecks((previous) =>
                                            previous.map((item) =>
                                              item.id === reference.id
                                                ? { ...item, [fieldKey]: event.target.value }
                                                : item,
                                            ),
                                          )
                                        }
                                        disabled={profileReadOnly}
                                        className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm disabled:bg-slate-50"
                                      />
                                    )}
                                  </label>
                                );
                              })}
                        </div>
                      </section>
                    ))}
                    {usesDynamicReferenceForm &&
                      dynamicReferenceSections.map((section) =>
                        (section.documents ?? [])
                          .filter(
                            (document) =>
                              document.enabled !== false &&
                              (!document.visibleWhen ||
                                referenceChecks[0]?.[document.visibleWhen.field] ===
                                  document.visibleWhen.equals),
                          )
                          .map((document) => {
                            const requirementCode = referenceRequirementCode(
                              section.id,
                              document.code,
                            );
                            const uploadedDocuments = portal.documents.filter(
                              (item) => item.documentRequirementCode === requirementCode,
                            );
                            const accept = document.acceptedTypes
                              .flatMap((type) =>
                                type === 'JPG'
                                  ? ['.jpg', '.jpeg']
                                  : [`.${type.toLowerCase()}`],
                              )
                              .join(',');
                            return (
                              <section
                                key={requirementCode}
                                className="rounded-xl border border-slate-200 bg-slate-50 p-4"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <h3 className="text-sm font-semibold text-slate-900">
                                    {document.label}
                                    {document.required && (
                                      <span className="ml-1 text-red-600">*</span>
                                    )}
                                  </h3>
                                  <span className="text-xs text-slate-500">
                                    {document.required ? 'Required' : 'Optional'} ·{' '}
                                    {document.acceptedTypes.join(', ')}
                                  </span>
                                </div>
                                {document.instructions && (
                                  <p className="mt-1 text-xs text-slate-600">
                                    {document.instructions}
                                  </p>
                                )}
                                {uploadedDocuments.length > 0 && (
                                  <ul className="mt-3 space-y-2">
                                    {uploadedDocuments.map((item) => {
                                      const href = fileHref(item.fileUrl);
                                      return (
                                        <li
                                          key={item.id}
                                          className="flex items-center justify-between gap-3 rounded-lg bg-white px-3 py-2"
                                        >
                                          {href ? (
                                            <a
                                              href={href}
                                              target="_blank"
                                              rel="noreferrer"
                                              className="min-w-0 truncate text-sm font-medium text-slate-700 underline"
                                            >
                                              {item.fileName} · Preview
                                            </a>
                                          ) : (
                                            <span className="min-w-0 truncate text-sm text-slate-700">
                                              {item.fileName}
                                            </span>
                                          )}
                                          <button
                                            type="button"
                                            onClick={() => void deleteUploadedDocument(item)}
                                            disabled={uploadReadOnly || deletingDocumentId === item.id}
                                            className="shrink-0 text-xs font-semibold text-red-600 disabled:opacity-50"
                                          >
                                            {deletingDocumentId === item.id ? 'Deleting…' : 'Delete'}
                                          </button>
                                        </li>
                                      );
                                    })}
                                  </ul>
                                )}
                                {!uploadReadOnly && (
                                  <label className="mt-3 flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-slate-300 bg-white px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-100">
                                    {uploadingReferenceCode === requirementCode ? (
                                      <Loader2 size={15} className="animate-spin" />
                                    ) : (
                                      <Upload size={15} />
                                    )}
                                    {uploadingReferenceCode === requirementCode
                                      ? 'Uploading…'
                                      : uploadedDocuments.length
                                        ? 'Add or replace files'
                                        : 'Choose files'}
                                    <input
                                      type="file"
                                      multiple
                                      accept={accept}
                                      disabled={uploadingReferenceCode === requirementCode}
                                      onChange={(event) => {
                                        const files = Array.from(event.currentTarget.files ?? []);
                                        event.currentTarget.value = '';
                                        void uploadReferenceDocuments(section.id, document, files);
                                      }}
                                      className="sr-only"
                                    />
                                  </label>
                                )}
                              </section>
                            );
                          }),
                      )}
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      {referenceRepeatable && (
                        <button
                          type="button"
                          onClick={() =>
                            setReferenceChecks((previous) => [...previous, emptyReference()])
                          }
                          disabled={profileReadOnly || referenceChecks.length >= referenceMaximum}
                          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3.5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                        >
                          <Plus size={15} />
                          Add reference
                        </button>
                      )}
                    </div>
                  </div>
                </SectionCard>
              )}
              {key === 'court' && (
                <SectionCard
                  icon={MapPin}
                  title="Address proof for court check"
                  description="Court verification requires the same address proof documents as the address check."
                >
                  <AttachmentUploader
                    token={token}
                    title="Upload address proof"
                    description="Choose one of the enabled address document types configured for this client."
                    types={addressUploadTypes}
                    requiredTypes={requiredAddressUploadTypes}
                    requireAnyType={requireAnyAddressDocument}
                    documentCategory="ADDRESS"
                    onUploaded={afterUpload}
                    readOnly={uploadReadOnly}
                  />
                  <div className="mt-4">
                    <DocumentList
                      documents={addressDocuments}
                      emptyText="No address documents uploaded yet."
                      onDeleteDocument={deleteUploadedDocument}
                      deletingDocumentId={deletingDocumentId}
                      readOnly={uploadReadOnly}
                    />
                  </div>
                </SectionCard>
              )}
              {forms.map((form) => (
                <CandidateFormTemplateUpload
                  key={form.id}
                  token={token}
                  accent={accent}
                  form={form}
                  documents={portal.documents}
                  onUploaded={refreshPortal}
                  readOnly={uploadReadOnly}
                />
              ))}
              {key !== 'reference' && supportingDocumentsSection(category)}
            </div>
          ) : null;
        })}

        {currentTab === 'otherChecks' && (
          <div
            role="tabpanel"
            id="panel-otherChecks"
            aria-labelledby="tab-otherChecks"
            className="space-y-4"
          >
            <div className="px-1">
              <h2 className="text-lg font-semibold">Other check forms</h2>
              <p className="mt-1 text-sm text-slate-600">
                Forms configured for additional checks in this verification case.
              </p>
            </div>
            {customFormsFor('OTHER_CHECKS').map((form) => (
              <CandidateFormTemplateUpload
                key={form.id}
                token={token}
                accent={accent}
                form={form}
                documents={portal.documents}
                onUploaded={refreshPortal}
                readOnly={uploadReadOnly}
              />
            ))}
            {supportingDocumentsSection('OTHER_CHECKS')}
          </div>
        )}

        {currentTab === 'documents' && (
          <div
            role="tabpanel"
            id="panel-documents"
            aria-labelledby="tab-documents"
            className="space-y-4"
          >
            <div className="px-1">
              <h2 className="text-lg font-semibold">All uploaded documents</h2>
              <p className="mt-1 text-sm text-slate-600">
                This list includes every document you have uploaded, including identity, address,
                education, employment and completed forms.
              </p>
            </div>
            {DOCUMENT_GROUPS.map((group) => (
              <CandidateDocumentUpload
                key={group.title}
                token={token}
                accent={accent}
                title={group.title}
                description={group.description}
                types={group.types}
                onUploaded={refreshPortal}
                readOnly={uploadReadOnly}
              />
            ))}
            {customFormsFor('OTHER').map((form) => (
              <CandidateFormTemplateUpload
                key={form.id}
                token={token}
                accent={accent}
                form={form}
                documents={portal.documents}
                onUploaded={refreshPortal}
                readOnly={uploadReadOnly}
              />
            ))}
            <div className="px-1 pt-2">
              <h3 className="mb-2 text-sm font-semibold text-slate-900">
                Uploaded documents ({portal.documents.length})
              </h3>
              <DocumentList
                documents={portal.documents}
                emptyText="Nothing uploaded yet. Documents you add above will appear here."
                customForms={customForms}
                documentLabel={candidatePortalDocumentLabel}
                onDeleteDocument={deleteUploadedDocument}
                deletingDocumentId={deletingDocumentId}
                readOnly={uploadReadOnly}
              />
            </div>
          </div>
        )}

        {currentTab === 'consent' && (
          <div role="tabpanel" id="panel-consent" aria-labelledby="tab-consent">
            <div className="mb-5 space-y-5">
              <SectionCard
                icon={FileCheck}
                title="Review your information"
                description="Check every section and uploaded document before you submit. Use the edit buttons to return to a section and correct anything that is missing or inaccurate."
              >
                <div className="mb-5 flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      {anyDirty
                        ? saving
                          ? 'Saving your changes...'
                          : 'Your changes are saved automatically'
                        : 'Preview is up to date'}
                    </p>
                    <p className="mt-1 text-xs leading-5 text-slate-600">
                      {anyDirty
                        ? 'Keep editing while your latest changes are being saved. Consent is unavailable until saving finishes.'
                        : 'Your saved details and uploaded documents are shown below.'}
                    </p>
                  </div>
                </div>

                <ClientContactCard client={portal.client} />

                <div className="space-y-5">
                  <section>
                    <div className="mb-2 flex items-center justify-between gap-3">
                      <h3 className="text-sm font-semibold text-slate-900">
                        Personal and family details
                      </h3>
                      <div className="flex gap-3">
                        <button
                          type="button"
                          onClick={() => setActiveTab('details')}
                          className="text-xs font-semibold hover:underline"
                          style={{ color: 'var(--accent)' }}
                        >
                          Edit details
                        </button>
                        {candidateFormConfig.sections.family.enabled && (
                          <button
                            type="button"
                            onClick={() => setActiveTab('family')}
                            className="text-xs font-semibold hover:underline"
                            style={{ color: 'var(--accent)' }}
                          >
                            Edit family
                          </button>
                        )}
                      </div>
                    </div>
                    <dl className="grid gap-3 rounded-xl border border-slate-200 p-4 sm:grid-cols-2">
                      {[
                        { label: 'Full name', value: form.fullName, required: true },
                        { label: 'Email address', value: form.email, required: true },
                        {
                          label: 'Mobile number',
                          value: form.phone,
                          required: candidateFormConfig.fields.phone.required,
                        },
                        {
                          label: 'Date of birth',
                          value: form.dateOfBirth ? formatDate(form.dateOfBirth) : '',
                          required: candidateFormConfig.fields.dateOfBirth.required,
                        },
                        {
                          label: 'Gender',
                          value: form.gender,
                          required: candidateFormConfig.fields.gender.required,
                        },
                        {
                          label: "Father's name",
                          value: form.fatherName,
                          required: candidateFormConfig.fields.fatherName.required,
                        },
                        {
                          label: "Mother's name",
                          value: form.motherName,
                          required: candidateFormConfig.fields.motherName.required,
                        },
                        {
                          label: 'Marital status',
                          value: form.maritalStatus ? humanize(form.maritalStatus) : '',
                          required: candidateFormConfig.fields.maritalStatus.required,
                        },
                        ...(form.maritalStatus === 'MARRIED'
                          ? [
                              {
                                label: 'Husband / spouse name',
                                value: form.spouseName,
                                required: candidateFormConfig.fields.spouseName.required,
                              },
                            ]
                          : []),
                        {
                          label: 'Number of children',
                          value: form.childrenCount,
                          required: candidateFormConfig.fields.childrenCount.required,
                        },
                        {
                          label: 'Current address',
                          value: addressSummaryFor('current') || form.currentAddress,
                          required: candidateFormConfig.address.currentAddressRequired,
                        },
                        {
                          label: 'Permanent address',
                          value:
                            addressDetails.permanent_same_as_current === 'Yes'
                              ? addressSummaryFor('current') || form.currentAddress
                              : addressSummaryFor('permanent') || form.permanentAddress,
                          required: candidateFormConfig.address.permanentAddressRequired,
                        },
                        {
                          label: 'Notes for the verification team',
                          value: form.candidateNotes,
                          required: candidateFormConfig.fields.candidateNotes.required,
                        },
                      ].map(({ label, value, required }) => (
                        <div key={label} className="min-w-0">
                          <dt className="text-xs font-medium text-slate-500">
                            {label}
                            {required && (
                              <span className="ml-1 font-bold text-red-600" aria-hidden="true">
                                *
                              </span>
                            )}
                          </dt>
                          <dd className="mt-1 break-words whitespace-pre-wrap text-sm text-slate-900">
                            {value || 'Not provided'}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </section>

                  {visibleTabs.some(({ key }) => key === 'identity') && (
                    <section>
                      <div className="mb-2 flex items-center justify-between gap-3">
                        <h3 className="text-sm font-semibold text-slate-900">
                          Identity information
                        </h3>
                        <button
                          type="button"
                          onClick={() => setActiveTab('identity')}
                          className="text-xs font-semibold hover:underline"
                          style={{ color: 'var(--accent)' }}
                        >
                          Edit ID numbers
                        </button>
                      </div>
                      <dl className="grid gap-3 rounded-xl border border-slate-200 p-4 sm:grid-cols-2">
                        {IDENTITY_ITEMS.filter(
                          (item) => identityConfigFor(item.fieldKey)?.enabled !== false,
                        ).map((item) => {
                          const field = FIELD_BY_KEY[item.fieldKey];
                          return (
                            <div key={item.fieldKey}>
                              <dt className="text-xs font-medium text-slate-500">
                                {field.label}
                                {identityConfigFor(item.fieldKey)?.required && <RequiredMark />}
                              </dt>
                              <dd className="mt-1 break-words text-sm text-slate-900">
                                {form[item.fieldKey] || 'Not provided'}
                              </dd>
                            </div>
                          );
                        })}
                      </dl>
                    </section>
                  )}

                  <section>
                    <div className="mb-2 flex items-center justify-between gap-3">
                      <h3 className="text-sm font-semibold text-slate-900">Education</h3>
                      <button
                        type="button"
                        onClick={() => setActiveTab('education')}
                        className="text-xs font-semibold hover:underline"
                        style={{ color: 'var(--accent)' }}
                      >
                        Edit education
                      </button>
                    </div>
                    {educationRecords.length ? (
                      <div className="space-y-3">
                        {educationRecords.map((record, index) => (
                          <div key={record.id} className="rounded-xl border border-slate-200 p-4">
                            <h4 className="mb-3 text-sm font-medium text-slate-800">
                              Education record {index + 1}
                            </h4>
                            <dl className="grid gap-3 sm:grid-cols-2">
                              {educationSummaryFields.map((field) => (
                                <div key={field.key}>
                                  <dt className="text-xs font-medium text-slate-500">
                                    {field.label}
                                    {field.required && (
                                      <span
                                        className="ml-1 font-bold text-red-600"
                                        aria-hidden="true"
                                      >
                                        *
                                      </span>
                                    )}
                                  </dt>
                                  <dd className="mt-1 break-words text-sm text-slate-900">
                                    {typeof record[field.key] === 'string' ||
                                    typeof record[field.key] === 'number'
                                      ? String(record[field.key])
                                      : typeof record[field.key] === 'boolean'
                                        ? record[field.key]
                                          ? 'Yes'
                                          : 'No'
                                        : record[field.key] &&
                                            typeof record[field.key] === 'object'
                                          ? JSON.stringify(record[field.key])
                                          : 'Not provided'}
                                  </dd>
                                </div>
                              ))}
                            </dl>
                            <div className="mt-4">
                              <p className="mb-2 text-xs font-medium text-slate-500">
                                Attached documents
                              </p>
                              <DocumentList
                                documents={educationDocuments.filter(
                                  (document) => document.documentNumber === record.id,
                                )}
                                documentLabel={candidatePortalDocumentLabel}
                                emptyText={
                                  dynamicEducationDocuments.some(
                                    (document) => document.documentNumber === record.id,
                                  )
                                    ? 'No additional document attached to this record.'
                                    : 'No document attached to this record.'
                                }
                                onDeleteDocument={deleteUploadedDocument}
                                deletingDocumentId={deletingDocumentId}
                                readOnly={uploadReadOnly}
                              />
                              {dynamicEducationDocuments.some(
                                (document) => document.documentNumber === record.id,
                              ) && (
                                <div className="mt-3">
                                  <DocumentList
                                    documents={dynamicEducationDocuments.filter(
                                      (document) => document.documentNumber === record.id,
                                    )}
                                    emptyText="No additional document attached."
                                    documentLabel={candidatePortalDocumentLabel}
                                    onDeleteDocument={deleteUploadedDocument}
                                    deletingDocumentId={deletingDocumentId}
                                    readOnly={uploadReadOnly}
                                  />
                                </div>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="rounded-xl border border-dashed border-slate-300 p-4 text-sm text-slate-500">
                        No education records provided.
                      </p>
                    )}
                  </section>

                  <section>
                    <div className="mb-2 flex items-center justify-between gap-3">
                      <h3 className="text-sm font-semibold text-slate-900">Employment history</h3>
                      <button
                        type="button"
                        onClick={() => setActiveTab('employment')}
                        className="text-xs font-semibold hover:underline"
                        style={{ color: 'var(--accent)' }}
                      >
                        Edit employment
                      </button>
                    </div>
                    {usesDynamicEmploymentForm ? (
                      visibleDynamicEmploymentRecords
                        .filter(
                          (record) =>
                            dynamicEmploymentRecordHasDetails(record) ||
                            dynamicEmploymentDocuments.some(
                              (document) => document.documentNumber === record.id,
                            ),
                        )
                        .map((record, index) => (
                          <dl
                            key={`review-dynamic-employment-${record.id}`}
                            className="mb-3 grid gap-3 rounded-xl border border-slate-200 p-4 sm:grid-cols-2"
                          >
                            <div className="sm:col-span-2">
                              <h4 className="text-sm font-medium text-slate-800">
                                {dynamicEmploymentRecordIsCurrent(record, index)
                                  ? 'Current employer'
                                  : `Previous employer ${index + 1}`}
                              </h4>
                            </div>
                            {dynamicEmploymentFields
                              .filter(
                                (field) =>
                                  !field.visibleWhen ||
                                  record[field.visibleWhen.field] === field.visibleWhen.equals,
                              )
                              .map((field) => (
                                <div key={field.key}>
                                  <dt className="text-xs font-medium text-slate-500">
                                    {field.label}
                                    {field.required && <RequiredMark />}
                                  </dt>
                                  <dd className="mt-1 break-words text-sm text-slate-900">
                                    {typeof record[field.key] === 'boolean'
                                      ? record[field.key]
                                        ? 'Yes'
                                        : 'No'
                                      : String(record[field.key] ?? '') || 'Not provided'}
                                  </dd>
                                </div>
                              ))}
                          </dl>
                        ))
                    ) : (
                      [
                        ...(candidateFormConfig.currentEmploymentEnabled && !isFresher
                          ? [
                              {
                                title: 'Current employer',
                                isCurrent: true,
                                employerName: form.currentEmployer,
                                employeeId: form.employeeId,
                                designation: form.employeeDesignation,
                                department: form.employeeDepartment,
                                employmentType: form.employmentType,
                                startDate: form.joiningDate,
                                endDate: '',
                                workLocation: form.workLocation,
                                employerHrName: form.employerHrName,
                                employerHrPhone: form.employerHrPhone,
                                employerHrEmail: form.employerHrEmail,
                              },
                            ]
                          : []),
                        ...(!pastEmploymentEnabled || isFresher
                          ? []
                          : pastEmployments
                              .filter(
                                (record) =>
                                  hasPastEmploymentDetails(record) ||
                                  employmentDocuments.some(
                                    (document) => document.documentNumber === record.id,
                                  ),
                              )
                              .map((record, index) => ({
                                ...record,
                                title: `Past employer ${index + 1}`,
                                isCurrent: false,
                              }))),
                      ].map((record, index) => (
                        <dl
                          key={`review-employment-${index}`}
                          className="mb-3 grid gap-3 rounded-xl border border-slate-200 p-4 sm:grid-cols-2"
                        >
                          <div className="sm:col-span-2">
                            <h4 className="text-sm font-medium text-slate-800">{record.title}</h4>
                          </div>
                          {[
                            ['Employer', record.employerName, !record.isCurrent ? candidateFormConfig.employmentFieldRequirements.past.employerName : candidateFormConfig.employmentFieldRequirements.current.employerName],
                            ['Employee ID', record.employeeId, !record.isCurrent ? candidateFormConfig.employmentFieldRequirements.past.employeeId : candidateFormConfig.employmentFieldRequirements.current.employeeId],
                            ['Designation', record.designation, !record.isCurrent ? candidateFormConfig.employmentFieldRequirements.past.designation : candidateFormConfig.employmentFieldRequirements.current.designation],
                            ['Department', record.department, !record.isCurrent ? candidateFormConfig.employmentFieldRequirements.past.department : candidateFormConfig.employmentFieldRequirements.current.department],
                            ['Employment type', record.employmentType ? humanize(record.employmentType) : '', !record.isCurrent ? candidateFormConfig.employmentFieldRequirements.past.employmentType : candidateFormConfig.employmentFieldRequirements.current.employmentType],
                            ['Start date', record.startDate ? formatDate(record.startDate) : '', !record.isCurrent ? candidateFormConfig.employmentFieldRequirements.past.startDate : candidateFormConfig.employmentFieldRequirements.current.startDate],
                            ['End date', record.isCurrent || !record.endDate ? '' : formatDate(record.endDate), !record.isCurrent && candidateFormConfig.employmentFieldRequirements.past.endDate],
                            ['Work location', record.workLocation, !record.isCurrent ? candidateFormConfig.employmentFieldRequirements.past.workLocation : candidateFormConfig.employmentFieldRequirements.current.workLocation],
                            ['Employer HR contact name', record.employerHrName, !record.isCurrent ? candidateFormConfig.employmentFieldRequirements.past.employerHrName : candidateFormConfig.employmentFieldRequirements.current.employerHrName],
                            ['Employer HR contact number', record.employerHrPhone, !record.isCurrent ? candidateFormConfig.employmentFieldRequirements.past.employerHrPhone : candidateFormConfig.employmentFieldRequirements.current.employerHrPhone],
                            ['Employer HR email', record.employerHrEmail, !record.isCurrent ? candidateFormConfig.employmentFieldRequirements.past.employerHrEmail : candidateFormConfig.employmentFieldRequirements.current.employerHrEmail],
                          ].map(([label, value, required]) => (
                            <div key={String(label)}>
                              <dt className="text-xs font-medium text-slate-500">
                                {label}
                                {required && <RequiredMark />}
                              </dt>
                              <dd className="mt-1 break-words text-sm text-slate-900">
                                {value || 'Not provided'}
                              </dd>
                            </div>
                          ))}
                        </dl>
                      ))
                    )}                  </section>

                  <section>
                    <div className="mb-2 flex items-center justify-between gap-3">
                      <h3 className="text-sm font-semibold text-slate-900">Uploaded documents</h3>
                      <button
                        type="button"
                        onClick={() => setActiveTab('documents')}
                        className="text-xs font-semibold hover:underline"
                        style={{ color: 'var(--accent)' }}
                      >
                        View documents
                      </button>
                    </div>
                    <DocumentList
                      documents={portal.documents}
                      emptyText="No documents uploaded yet."
                      customForms={customForms}
                      documentLabel={candidatePortalDocumentLabel}
                      onDeleteDocument={deleteUploadedDocument}
                      deletingDocumentId={deletingDocumentId}
                      readOnly={uploadReadOnly}
                    />
                  </section>
                </div>
              </SectionCard>
            </div>
            {progress.consentComplete ? (
              <section className="flex items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
                <CheckCircle2
                  className="mt-0.5 shrink-0 text-emerald-600"
                  size={20}
                  aria-hidden="true"
                />
                <div>
                  <h2 className="font-semibold text-emerald-900">Consent recorded</h2>
                  <p className="mt-1 text-sm text-emerald-800">
                    You have authorised the background verification checks. You can continue
                    uploading any outstanding documents; profile details can no longer be edited.
                  </p>
                </div>
              </section>
            ) : portal.case && ['COMPLETED', 'CANCELLED'].includes(portal.case.status) ? (
              <SectionCard
                icon={ShieldCheck}
                title="Consent"
                description="Consent is unavailable for a finalized verification case."
              >
                <p className="text-sm text-slate-600">
                  This verification case is completed or cancelled. Contact {portal.company.name} if
                  you need help.
                </p>
              </SectionCard>
            ) : !progress.consentReady ? (
              <SectionCard
                icon={ShieldCheck}
                title="Complete required items before consent"
                description="Consent will be available after all required profile information and documents are submitted."
              >
                <p className="text-sm leading-6 text-slate-700">
                  Please complete every outstanding item below.
                  {
                    ' Required education and employment documents, as well as BGV and police verification (PCC) forms, must be uploaded before consent.'
                  }
                </p>
                {requiredConsentItems.length > 0 ? (
                  <ul className="mt-4 space-y-2">
                    {requiredConsentItems.map((item) => (
                      <li
                        key={item.key}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3"
                      >
                        <span className="flex items-center gap-2.5 text-sm text-amber-950">
                          <AlertCircle
                            size={16}
                            className="shrink-0 text-amber-700"
                            aria-hidden="true"
                          />
                          {item.label}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setActiveTab(
                              tabForPending(item, candidateFormConfig.sections.identity.enabled),
                            )
                          }
                          className="shrink-0 rounded-lg px-3 py-2 text-xs font-semibold text-white"
                          style={{ backgroundColor: 'var(--accent)' }}
                        >
                          {item.type === 'document'
                            ? item.customFormId
                              ? 'Complete this form'
                              : 'Upload document'
                            : 'Complete this section'}
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
                    <p>
                      One or more required profile fields or forms still need attention. Open the
                      overview checklist to find the section that needs completion.
                    </p>
                    <button
                      type="button"
                      onClick={() => setActiveTab('overview')}
                      className="mt-2 font-semibold underline underline-offset-2"
                    >
                      Open overview checklist
                    </button>
                  </div>
                )}
              </SectionCard>
            ) : (
              <section className="rounded-2xl border border-amber-200 bg-amber-50 p-4 sm:p-6">
                <div className="mb-3 flex items-center gap-2">
                  <ShieldCheck size={18} className="text-amber-700" aria-hidden="true" />
                  <h2 className="font-semibold text-amber-950">Background verification consent</h2>
                </div>
                <p className="text-sm leading-6 text-amber-900">
                  {consentTextFor(portal.company.name, portal.client?.name)}
                </p>
                {!portal.case && (
                  <p className="mt-2 text-sm text-amber-900">
                    You can submit consent now. It will be linked to your verification case when one
                    is created.
                  </p>
                )}
                <label className="mt-4 flex cursor-pointer items-start gap-2.5 rounded-lg border border-amber-300 bg-white/70 p-3 text-sm text-amber-950">
                  <input
                    type="checkbox"
                    checked={consent}
                    onChange={(event) => setConsent(event.target.checked)}
                    disabled={anyDirty}
                    className="mt-0.5 h-4 w-4 shrink-0 accent-amber-700 disabled:opacity-50"
                  />
                  <span>
                    I have read and understood the statement above. I voluntarily agree to the
                    background verification and authorize the use of my information for this
                    purpose.
                  </span>
                </label>
                {anyDirty && (
                  <p className="mt-3 text-sm font-medium text-amber-900">
                    Your changes save automatically. Wait until saving finishes before submitting
                    consent.
                  </p>
                )}
                <button
                  type="button"
                  onClick={giveConsent}
                  disabled={!consent || saving || anyDirty}
                  className="mt-4 inline-flex items-center gap-2 rounded-lg bg-amber-700 px-4 py-2.5 text-sm font-semibold text-white transition disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {saving && <Loader2 size={15} className="animate-spin" aria-hidden="true" />}
                  Submit consent
                </button>
              </section>
            )}
          </div>
        )}

        <footer className="mt-8 space-y-1 text-center text-xs text-slate-500">
          <p>
            Your information is sent over an encrypted connection and used only for this
            verification.
          </p>
          <p
            className={
              daysLeft !== null && daysLeft <= 3 ? 'font-medium text-amber-700' : undefined
            }
          >
            This link expires on {formatDate(portal.invitation.expiresAt)}
            {daysLeft !== null && daysLeft > 0 && daysLeft <= 3
              ? ` (${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} left)`
              : ''}
            .
          </p>
        </footer>
      </div>
    </main>
  );
}
