'use client';

import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { candidatePortalFileUrl } from '@/src/lib/candidate-portal-forms';
import {
  candidateDocumentDisplayName,
  candidateDocumentReviewClass,
  candidateDocumentReviewLabel,
} from '@/src/lib/candidate-document-display';
import CandidateIntakeProgress from './CandidateIntakeProgress';

type FieldDefinition = { key: string; label: string };
type SectionDefinition = { title: string; fields: FieldDefinition[] };

const sections: SectionDefinition[] = [
  {
    title: 'Personal details',
    fields: [
      { key: 'fullName', label: 'Full name' },
      { key: 'firstName', label: 'First name' },
      { key: 'middleName', label: 'Middle name' },
      { key: 'lastName', label: 'Last name' },
      { key: 'email', label: 'Email' },
      { key: 'phone', label: 'Phone' },
      { key: 'dateOfBirth', label: 'Date of birth' },
      { key: 'gender', label: 'Gender' },
    ],
  },
  {
    title: 'Family details',
    fields: [
      { key: 'fatherName', label: "Father's name" },
      { key: 'motherName', label: "Mother's name" },
      { key: 'maritalStatus', label: 'Marital status' },
      { key: 'spouseName', label: 'Spouse name' },
      { key: 'childrenCount', label: 'Number of children' },
    ],
  },
  {
    title: 'Candidate notes',
    fields: [{ key: 'candidateNotes', label: 'Notes for the verification team' }],
  },
  {
    title: 'Identity details',
    fields: [
      { key: 'aadhaarNumber', label: 'Aadhaar number' },
      { key: 'panNumber', label: 'PAN number' },
      { key: 'uanNumber', label: 'UAN number' },
      { key: 'passportNumber', label: 'Passport number' },
      { key: 'drivingLicenseNumber', label: 'Driving licence number' },
      { key: 'voterIdNumber', label: 'Voter ID number' },
    ],
  },
  {
    title: 'Education details',
    fields: [
      { key: 'highestQualification', label: 'Highest qualification' },
      { key: 'courseName', label: 'Course or degree' },
      { key: 'institutionName', label: 'Institution' },
      { key: 'universityName', label: 'University or board' },
      { key: 'yearOfPassing', label: 'Year of passing' },
      { key: 'gradeOrPercentage', label: 'Grade or percentage' },
    ],
  },
  {
    title: 'Employment details',
    fields: [
      { key: 'currentEmployer', label: 'Current employer' },
      { key: 'employeeId', label: 'Employee ID' },
      { key: 'employeeDesignation', label: 'Designation' },
      { key: 'employeeDepartment', label: 'Department' },
      { key: 'employmentType', label: 'Employment type' },
      { key: 'joiningDate', label: 'Joining date' },
      { key: 'workLocation', label: 'Work location' },
      { key: 'employerHrName', label: 'Employer HR contact name' },
      { key: 'employerHrPhone', label: 'Employer HR contact number' },
      { key: 'employerHrEmail', label: 'Employer HR email' },
    ],
  },
  {
    title: 'Addresses',
    fields: [
      { key: 'currentAddress', label: 'Current address' },
      { key: 'permanentAddress', label: 'Permanent address' },
      { key: 'addressVerificationLocations', label: 'Addresses selected for verification' },
    ],
  },
];

const educationFields: FieldDefinition[] = [
  { key: 'qualification', label: 'Qualification' },
  { key: 'courseName', label: 'Course or degree' },
  { key: 'institutionName', label: 'Institution' },
  { key: 'universityName', label: 'University or board' },
  { key: 'yearOfPassing', label: 'Year of passing' },
  { key: 'gradeOrPercentage', label: 'Grade or percentage' },
];

const employmentFields: FieldDefinition[] = [
  { key: 'employerName', label: 'Employer' },
  { key: 'employeeId', label: 'Employee ID' },
  { key: 'designation', label: 'Designation' },
  { key: 'department', label: 'Department' },
  { key: 'employmentType', label: 'Employment type' },
  { key: 'startDate', label: 'Start date' },
  { key: 'endDate', label: 'End date' },
  { key: 'workLocation', label: 'Work location' },
  { key: 'employerHrName', label: 'Employer HR contact name' },
  { key: 'employerHrPhone', label: 'Employer HR contact number' },
  { key: 'employerHrEmail', label: 'Employer HR email' },
];

const identityKeys = new Set([
  'aadhaarNumber',
  'panNumber',
  'uanNumber',
  'passportNumber',
  'drivingLicenseNumber',
  'voterIdNumber',
]);

function isFilled(value: unknown): boolean {
  if (value === null || value === undefined) return false;
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === 'object') return Object.keys(value).length > 0;
  return String(value).trim() !== '';
}

function displayValue(value: unknown, key: string, revealIdentity: boolean): string {
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (Array.isArray(value)) {
    return value.map((item) => String(item).replaceAll('_', ' ')).join(', ');
  }
  if (value && typeof value === 'object') {
    const location = value as Record<string, unknown>;
    if (typeof location.latitude === 'number' && typeof location.longitude === 'number') {
      return `Latitude: ${location.latitude}, Longitude: ${location.longitude}${
        typeof location.accuracy === 'number' ? ` (accuracy: ${location.accuracy} m)` : ''
      }`;
    }
    return JSON.stringify(value);
  }
  const text = String(value);
  if (identityKeys.has(key) && !revealIdentity && text.length > 4) {
    return `${'•'.repeat(text.length - 4)}${text.slice(-4)}`;
  }
  if (['dateOfBirth', 'joiningDate', 'startDate', 'endDate'].includes(key)) {
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(text);
    if (match) return `${match[3]}/${match[2]}/${match[1]}`;
  }
  if (['gender', 'maritalStatus', 'employmentType'].includes(key)) {
    return text
      .replaceAll('_', ' ')
      .toLowerCase()
      .replace(/^\w/, (letter) => letter.toUpperCase());
  }
  return text;
}

function fieldRows(
  values: Map<string, unknown>,
  fields: FieldDefinition[],
  revealIdentity: boolean,
) {
  return fields
    .map(({ key, label }) => ({ key, label, value: values.get(key) }))
    .filter(({ value }) => isFilled(value))
    .map(({ key, label, value }) => (
      <div
        key={key}
        className={
          key.endsWith('Address') || key === 'candidateNotes' ? 'sm:col-span-2 lg:col-span-3' : ''
        }
      >
        <dt className="text-xs font-medium text-[var(--muted)]">{label}</dt>
        <dd className="mt-1 whitespace-pre-wrap break-words text-sm">
          {displayValue(value, key, revealIdentity)}
        </dd>
      </div>
    ));
}

function recordValues(value: unknown): Map<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return new Map<string, unknown>(Object.entries(value));
}

type DisplayRecord = { key: string; rows: ReturnType<typeof fieldRows> };
type DisplaySection = { key: string; title: string; records: DisplayRecord[] };

function configuredFields(section: Map<string, unknown>): FieldDefinition[] {
  const fields = section.get('fields');
  if (!Array.isArray(fields)) return [];
  return fields
    .map(recordValues)
    .filter(
      (field): field is Map<string, unknown> =>
        field !== null && field.get('enabled') !== false,
    )
    .flatMap((field) =>
      typeof field.get('key') === 'string' && typeof field.get('label') === 'string'
        ? [{ key: field.get('key') as string, label: field.get('label') as string }]
        : [],
    );
}

function configuredProfileSections(
  config: unknown,
  source: unknown,
  titlePrefix: string,
  revealIdentity: boolean,
): DisplaySection[] {
  const definition = recordValues(recordValues(config)?.get('definition'));
  const sections = definition?.get('sections');
  if (!Array.isArray(sections)) return [];
  const records = Array.isArray(source)
    ? source
    : source && typeof source === 'object'
      ? [source]
      : [];
  return sections
    .map(recordValues)
    .filter(
      (section): section is Map<string, unknown> =>
        section !== null && section.get('enabled') !== false,
    )
    .map((section, index) => {
      const sourceRecords =
        section.get('repeatable') === true ? records : records.slice(0, 1);
      return {
        key: `${titlePrefix}-${String(section.get('id') || index)}`,
        title: `${titlePrefix} · ${String(section.get('label') || 'Details')}`,
        records: sourceRecords
          .map(recordValues)
          .filter((record): record is Map<string, unknown> => record !== null)
          .map((record, recordIndex) => ({
            key: String(record.get('id') || record.get('__recordId') || recordIndex),
            rows: fieldRows(record, configuredFields(section), revealIdentity),
          }))
          .filter((record) => record.rows.length > 0),
      };
    })
    .filter((section) => section.records.length > 0);
}

function dynamicSubmissionSections(
  submission: unknown,
  revealIdentity: boolean,
): { key: string; title: string; sections: DisplaySection[] }[] {
  const submissionRecord = recordValues(submission);
  const responseValues = recordValues(submissionRecord?.get('responses'));
  const forms = submissionRecord?.get('forms');
  if (!Array.isArray(forms)) return [];
  return forms
    .map(recordValues)
    .filter((form): form is Map<string, unknown> => form !== null)
    .map((form, formIndex) => {
      const formKey = String(form.get('formKey') || formIndex);
      const responses = recordValues(responseValues?.get(formKey));
      const definition = recordValues(form.get('definition'));
      const sections = definition?.get('sections');
      const populatedSections = Array.isArray(sections)
        ? sections
            .map(recordValues)
            .filter((section): section is Map<string, unknown> => section !== null)
            .map((section, sectionIndex) => {
              const sectionId = String(section.get('id') || sectionIndex);
              const response = responses?.get(sectionId);
              const records =
                section.get('repeatable') === true
                  ? Array.isArray(response)
                    ? response
                    : []
                  : response && typeof response === 'object'
                    ? [response]
                    : [];
              return {
                key: sectionId,
                title: String(section.get('label') || 'Form section'),
                records: records
                  .map(recordValues)
                  .filter((record): record is Map<string, unknown> => record !== null)
                  .map((record, recordIndex) => ({
                    key: String(record.get('__recordId') || record.get('id') || recordIndex),
                    rows: fieldRows(record, configuredFields(section), revealIdentity),
                  }))
                  .filter((record) => record.rows.length > 0),
              };
            })
            .filter((section) => section.records.length > 0)
        : [];
      return {
        key: formKey,
        title: String(form.get('templateName') || form.get('checkType') || 'Candidate form'),
        sections: populatedSections,
      };
    })
    .filter((form) => form.sections.length > 0);
}

function additionalFields(
  values: Map<string, unknown>,
  knownKeys: Set<string>,
  excludedKeys: Set<string> = new Set(),
): FieldDefinition[] {
  return Array.from(values.keys())
    .filter((key) => !knownKeys.has(key) && !excludedKeys.has(key) && isFilled(values.get(key)))
    .map((key) => ({
      key,
      label: key
        .replace(/([a-z])([A-Z])/g, '$1 $2')
        .replaceAll('_', ' ')
        .replace(/^./, (character) => character.toUpperCase()),
    }));
}

export default function CandidateSubmittedDetails({ candidate }: { candidate: object }) {
  const [revealIdentity, setRevealIdentity] = useState(false);
  const values = new Map<string, unknown>(Object.entries(candidate));
  const candidateRecord = recordValues(candidate);
  const intakeProgress = candidateRecord?.get('intakeProgress');
  const clientConfig = recordValues(recordValues(candidateRecord?.get('client'))?.get('candidateFormConfig'));
  const subclientConfig = recordValues(
    recordValues(candidateRecord?.get('subclient'))?.get('candidateFormConfig'),
  );
  const dynamicForms = recordValues(
    (subclientConfig || clientConfig)?.get('dynamicForms'),
  );
  const educationRecords = Array.isArray(values.get('educationHistory'))
    ? (values.get('educationHistory') as unknown[])
    : [];
  const employmentRecords = Array.isArray(values.get('employmentHistory'))
    ? (values.get('employmentHistory') as unknown[])
    : [];
  const isFresher = employmentRecords.some((record) => {
    const fields = recordValues(record);
    return fields?.get('isCurrent') === true && fields.get('isFresher') === true;
  });
  const populatedSections = sections
    .map((section) => ({ ...section, rows: fieldRows(values, section.fields, revealIdentity) }))
    .filter((section) => section.rows.length > 0);
  const knownCandidateKeys = new Set(
    sections.flatMap((section) => section.fields.map((field) => field.key)),
  );
  const excludedCandidateKeys = new Set([
    'id',
    'companyId',
    'clientId',
    'subclientId',
    'createdById',
    'updatedById',
    'createdAt',
    'updatedAt',
    'candidateCode',
    'status',
    'isDeleted',
    'deletedAt',
    'documents',
    'consents',
    'portalInvitation',
    'client',
    'company',
    'subclient',
    'bgvCases',
    'bgvCaseCount',
    'portalLinkExpiryDays',
    'educationHistory',
    'employmentHistory',
    'addressVerificationLocations',
    'addressDetails',
    'referenceChecks',
    'policeVerificationHistory',
    'candidateDynamicForm',
    'intakeProgress',
  ]);
  const extraCandidateFields = additionalFields(values, knownCandidateKeys, excludedCandidateKeys);
  const populatedEducation = educationRecords
    .map(recordValues)
    .filter((record): record is Map<string, unknown> => record !== null)
    .map((record) => ({
      record,
      rows: fieldRows(record, educationFields, revealIdentity),
      extraRows: fieldRows(
        record,
        additionalFields(
          record,
          new Set(educationFields.map((field) => field.key)),
          new Set(['id']),
        ),
        revealIdentity,
      ),
    }))
    .filter(({ rows, extraRows }) => rows.length > 0 || extraRows.length > 0);
  const populatedEmployment = employmentRecords
    .map(recordValues)
    .filter((record): record is Map<string, unknown> => record !== null)
    .filter((record) => !isFresher || record.get('isCurrent') === true)
    .map((record) => ({
      record,
      rows: fieldRows(record, employmentFields, revealIdentity),
      extraRows: fieldRows(
        record,
        additionalFields(
          record,
          new Set(employmentFields.map((field) => field.key)),
          new Set(['id', 'isCurrent', 'isFresher']),
        ),
        revealIdentity,
      ),
    }))
    .filter(
      ({ rows, extraRows, record }) =>
        rows.length > 0 ||
        extraRows.length > 0 ||
        (record.get('isCurrent') === true && record.get('isFresher') === true),
    );
  const documentRecords = values.get('documents');
  const documents = Array.isArray(documentRecords)
    ? documentRecords
        .map(recordValues)
        .filter((record): record is Map<string, unknown> => record !== null)
    : [];
  const submittedDynamicForms = dynamicSubmissionSections(
    values.get('candidateDynamicForm'),
    revealIdentity,
  );
  const configuredSections = [
    ...configuredProfileSections(
      dynamicForms?.get('ADDRESS'),
      values.get('addressDetails'),
      'Configured address details',
      revealIdentity,
    ),
    ...configuredProfileSections(
      dynamicForms?.get('REFERENCE'),
      values.get('referenceChecks'),
      'Reference details',
      revealIdentity,
    ),
    ...(dynamicForms
      ? Array.from(dynamicForms.entries())
          .filter(([type]) => ['POLICE', 'POLICE_VERIFICATION', 'POLICE_RECORD'].includes(type))
          .flatMap(([type, formConfig]) =>
            configuredProfileSections(
              formConfig,
              values.get('policeVerificationHistory'),
              `Police verification · ${type.replaceAll('_', ' ').toLowerCase()}`,
              revealIdentity,
            ),
          )
      : []),
  ];

  if (
    !populatedSections.length &&
    !populatedEducation.length &&
    !populatedEmployment.length &&
    !extraCandidateFields.length &&
    !submittedDynamicForms.length &&
    !configuredSections.length &&
    !documents.length &&
    !intakeProgress
  ) {
    return (
      <p className="rounded-xl border border-dashed border-[var(--border)] px-4 py-8 text-center text-sm text-[var(--muted)]">
        The candidate has not submitted profile details yet.
      </p>
    );
  }

  return (
    <div className="space-y-5">
      {sections.some(
        (section) =>
          section.title === 'Identity details' &&
          fieldRows(values, section.fields, false).length > 0,
      ) && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => setRevealIdentity((current) => !current)}
            className="inline-flex items-center gap-2 rounded-lg border border-[var(--border)] px-3 py-2 text-xs font-medium"
          >
            {revealIdentity ? <EyeOff size={14} /> : <Eye size={14} />}
            {revealIdentity ? 'Hide identity numbers' : 'Reveal identity numbers'}
          </button>
        </div>
      )}
      {populatedSections.map((section) => (
        <section key={section.title} className="rounded-xl border border-[var(--border)] p-4">
          <h3 className="mb-4 text-sm font-semibold">{section.title}</h3>
          <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">{section.rows}</dl>
        </section>
      ))}
      {extraCandidateFields.length > 0 && (
        <section className="rounded-xl border border-[var(--border)] p-4">
          <h3 className="mb-4 text-sm font-semibold">Additional submitted details</h3>
          <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
            {fieldRows(values, extraCandidateFields, revealIdentity)}
          </dl>
        </section>
      )}
      <CandidateIntakeProgress progress={intakeProgress} />
      {populatedEducation.length > 0 && (
        <section className="rounded-xl border border-[var(--border)] p-4">
          <h3 className="mb-4 text-sm font-semibold">Education history</h3>
          <div className="space-y-4">
            {populatedEducation.map(({ record, rows, extraRows }, index) => (
              <dl
                key={`education-${index}`}
                className="grid gap-x-6 gap-y-4 rounded-lg border border-[var(--border)] p-4 sm:grid-cols-2 lg:grid-cols-3"
              >
                <div className="sm:col-span-2 lg:col-span-3">
                  <h4 className="text-xs font-semibold">
                    {String(record.get('qualification') || `Education record ${index + 1}`)}
                  </h4>
                </div>
                {rows}
                {extraRows}
              </dl>
            ))}
          </div>
        </section>
      )}
      {(populatedEmployment.length > 0 || isFresher) && (
        <section className="rounded-xl border border-[var(--border)] p-4">
          <h3 className="mb-2 text-sm font-semibold">Employment history</h3>
          {isFresher && (
            <p className="mb-4 text-xs text-[var(--muted)]">
              Candidate marked as a fresher; past employment details are not requested.
            </p>
          )}
          <div className="space-y-4">
            {populatedEmployment.map(({ record, rows, extraRows }, index) => (
              <dl
                key={`employment-${index}`}
                className="grid gap-x-6 gap-y-4 rounded-lg border border-[var(--border)] p-4 sm:grid-cols-2 lg:grid-cols-3"
              >
                <div className="sm:col-span-2 lg:col-span-3">
                  <h4 className="text-xs font-semibold">
                    {record.get('isCurrent')
                      ? 'Current employment'
                      : String(record.get('employerName') || `Past employment ${index}`)}
                  </h4>
                </div>
                {rows}
                {record.get('isCurrent') === true && record.get('isFresher') === true && (
                  <div>
                    <dt className="text-xs font-medium text-[var(--muted)]">Candidate type</dt>
                    <dd className="mt-1 whitespace-pre-wrap break-words text-sm">Fresher</dd>
                  </div>
                )}
                {extraRows}
              </dl>
            ))}
          </div>
        </section>
      )}
      {configuredSections.map((section) => (
        <section key={section.key} className="rounded-xl border border-[var(--border)] p-4">
          <h3 className="mb-4 text-sm font-semibold">{section.title}</h3>
          <div className="space-y-4">
            {section.records.map((record) => (
              <dl
                key={record.key}
                className="grid gap-x-6 gap-y-4 rounded-lg border border-[var(--border)] p-4 sm:grid-cols-2 lg:grid-cols-3"
              >
                {record.rows}
              </dl>
            ))}
          </div>
        </section>
      ))}
      {submittedDynamicForms.map((form) => (
        <section key={form.key} className="rounded-xl border border-[var(--border)] p-4">
          <h3 className="mb-4 text-sm font-semibold">{form.title}</h3>
          <div className="space-y-4">
            {form.sections.map((section) => (
              <div key={section.key}>
                <h4 className="mb-3 text-xs font-semibold text-[var(--muted)]">{section.title}</h4>
                <div className="space-y-3">
                  {section.records.map((record, index) => (
                    <dl
                      key={record.key}
                      className="grid gap-x-6 gap-y-4 rounded-lg border border-[var(--border)] p-4 sm:grid-cols-2 lg:grid-cols-3"
                    >
                      {section.records.length > 1 && (
                        <div className="sm:col-span-2 lg:col-span-3">
                          <h5 className="text-xs font-semibold">Record {index + 1}</h5>
                        </div>
                      )}
                      {record.rows}
                    </dl>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>
      ))}
      {documents.length > 0 && (
        <section className="rounded-xl border border-[var(--border)] p-4">
          <h3 className="mb-4 text-sm font-semibold">Uploaded documents</h3>
          <ul className="divide-y divide-[var(--border)]">
            {documents.map((document, index) => {
              const fileUrl = document.get('fileUrl');
              const fileName = document.get('fileName');
              const documentType = String(document.get('documentType') || 'OTHER');
              const documentNumber = document.get('documentNumber');
              const verificationStatus = String(document.get('verificationStatus') || 'PENDING');
              const displayName = candidateDocumentDisplayName(
                {
                  documentType,
                  documentNumber: typeof documentNumber === 'string' ? documentNumber : null,
                },
                candidate as Parameters<typeof candidateDocumentDisplayName>[1],
              );
              return (
                <li
                  key={String(document.get('id') || `${documentType}-${index}`)}
                  className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
                >
                  <div>
                    <p className="font-medium">{displayName}</p>
                    <p className="mt-0.5 text-xs text-[var(--muted)]">
                      {String(fileName || 'File name unavailable')}
                      {isFilled(document.get('uploadedAt')) &&
                        ` · Uploaded ${String(document.get('uploadedAt')).slice(0, 10)}`}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span
                      className={`rounded-full px-2.5 py-1 text-xs font-medium ${candidateDocumentReviewClass(verificationStatus)}`}
                    >
                      {candidateDocumentReviewLabel(verificationStatus)}
                    </span>
                    {typeof fileUrl === 'string' && fileUrl && (
                      <a
                        href={candidatePortalFileUrl(fileUrl)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs font-semibold text-[var(--primary)] hover:underline"
                      >
                        Open file
                      </a>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
