import { CANDIDATE_IDENTITY_FIELDS } from '../types/client';
import type { CandidateFormConfig } from '../types/client';
import type { Candidate } from '../types/candidate';

export interface CandidateProfileCompletenessSection {
  label: string;
  filled: number;
  total: number;
  percent: number;
}

type ValueRecord = Record<string, unknown>;

const isFilled = (value: unknown) =>
  value !== null && value !== undefined && String(value).trim() !== '';

const asRecord = (value: unknown): ValueRecord =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as ValueRecord)
    : {};

const asRecords = (value: unknown): ValueRecord[] =>
  Array.isArray(value) ? value.filter((item) => item !== null && typeof item === 'object') : [];

const makeSection = (
  label: string,
  values: unknown[],
): CandidateProfileCompletenessSection | null => {
  if (values.length === 0) return null;
  const filled = values.filter(isFilled).length;
  return {
    label,
    filled,
    total: values.length,
    percent: Math.round((filled / values.length) * 100),
  };
};

const matchesVisibility = (
  condition: { field: string; equals: string | number | boolean } | undefined,
  values: ValueRecord,
) => !condition || values[condition.field] === condition.equals;

const dynamicFields = (
  config: CandidateFormConfig,
  formKey: string,
) => {
  const form = config.dynamicForms?.[formKey];
  if (form?.enabled === false) return [];
  return (form?.definition?.sections ?? [])
    .filter((section) => section.enabled !== false)
    .flatMap((section) =>
      (section.fields ?? [])
        .filter((field) => field.enabled !== false)
        .map((field) => ({ section, field })),
    );
};

const hasDynamicSections = (config: CandidateFormConfig, formKey: string) => {
  const form = config.dynamicForms?.[formKey];
  return (
    form?.enabled !== false &&
    (form?.definition?.sections ?? []).some((section) => section.enabled !== false)
  );
};

const valuesFromDynamicSections = (
  fields: ReturnType<typeof dynamicFields>,
  records: ValueRecord[],
  defaultMinimum: number,
) => {
  const values: unknown[] = [];
  for (const { section, field } of fields) {
    const count = expectedRecordCount(section, records, defaultMinimum);
    for (let index = 0; index < count; index += 1) {
      const record = records[index] ?? {};
      if (matchesVisibility(field.visibleWhen, record)) values.push(record[field.key]);
    }
  }
  return values;
};

const expectedRecordCount = (
  section: { repeatable?: boolean; minItems?: number },
  records: ValueRecord[],
  defaultMinimum: number,
) =>
  Math.max(
    section.repeatable ? section.minItems ?? 0 : 1,
    records.length,
    defaultMinimum,
  );

const normalizeFieldKey = (key: string) => key.replace(/[^a-z0-9]/gi, '').toLowerCase();

const educationCandidateFields: Record<string, keyof Candidate> = {
  qualification: 'highestQualification',
  educationlevel: 'highestQualification',
  coursename: 'courseName',
  institutionname: 'institutionName',
  universityname: 'universityName',
  yearofpassing: 'yearOfPassing',
  gradeorpercentage: 'gradeOrPercentage',
};

const employmentCandidateFields: Record<string, keyof Candidate> = {
  employeeid: 'employeeId',
  employername: 'currentEmployer',
  currentemployer: 'currentEmployer',
  designation: 'employeeDesignation',
  jobtitle: 'employeeDesignation',
  employeedesignation: 'employeeDesignation',
  department: 'employeeDepartment',
  employeedepartment: 'employeeDepartment',
  employmenttype: 'employmentType',
  startdate: 'joiningDate',
  joiningdate: 'joiningDate',
  worklocation: 'workLocation',
  employerhrname: 'employerHrName',
  employerhrphone: 'employerHrPhone',
  employerhremail: 'employerHrEmail',
};

const educationCompleteness = (candidate: Candidate, config: CandidateFormConfig) => {
  if (!config.sections.education.enabled) return null;
  const records = asRecords(candidate.educationHistory);
  const fields = dynamicFields(config, 'EDUCATION');
  if (hasDynamicSections(config, 'EDUCATION')) {
    const values: unknown[] = [];
    for (const { section, field } of fields) {
      const count = expectedRecordCount(section, records, 1);
      for (let index = 0; index < count; index += 1) {
        const record = records[index] ?? {};
        if (matchesVisibility(field.visibleWhen, record)) {
          const candidateField = educationCandidateFields[normalizeFieldKey(field.key)];
          values.push(record[field.key] ?? (candidateField ? candidate[candidateField] : undefined));
        }
      }
    }
    return makeSection('Education', values);
  }

  const fieldConfig = config.educationFields;
  const educationKeys = [
    'qualification',
    'courseName',
    'institutionName',
    'universityName',
    'yearOfPassing',
    'gradeOrPercentage',
  ] as const;
  const aliases: Record<(typeof educationKeys)[number], keyof Candidate> = {
    qualification: 'highestQualification',
    courseName: 'courseName',
    institutionName: 'institutionName',
    universityName: 'universityName',
    yearOfPassing: 'yearOfPassing',
    gradeOrPercentage: 'gradeOrPercentage',
  };
  const enabledKeys = educationKeys.filter((key) => fieldConfig?.[key]?.enabled !== false);
  const expectedRecords = Math.max(records.length, 1);
  const values = enabledKeys.flatMap((key) =>
    Array.from({ length: expectedRecords }, (_, index) => {
      const record = records[index];
      return record?.[key] ?? record?.[aliases[key]] ?? candidate[aliases[key]];
    }),
  );
  return makeSection('Education', values);
};

const employmentCompleteness = (candidate: Candidate, config: CandidateFormConfig) => {
  if (!config.sections.employment.enabled) return null;
  const records = asRecords(candidate.employmentHistory);
  const isFresher =
    config.fresherOptionEnabled &&
    records.some((record) => record.isCurrent === true && record.isFresher === true);
  if (isFresher) return null;

  const fields = dynamicFields(config, 'EMPLOYMENT');
  const currentEnabled = config.currentEmploymentEnabled !== false;
  const pastEnabled = config.pastEmploymentEnabled !== false;
  const currentRecords = records.filter((record) => record.isCurrent === true);
  const pastRecords = records.filter((record) => record.isCurrent !== true);
  const expectedPastRecords = pastEnabled
    ? Math.max(pastRecords.length, config.minPastEmploymentRecords ?? 0)
    : 0;
  const expectedCurrentRecords = currentEnabled ? Math.max(currentRecords.length, 1) : 0;

  if (hasDynamicSections(config, 'EMPLOYMENT')) {
    const defaultMinimum = expectedCurrentRecords + expectedPastRecords;
    const selectedRecords = [
      ...(currentEnabled
        ? [currentRecords[0] ?? { isCurrent: true }, ...currentRecords.slice(1)]
        : []),
      ...(pastEnabled ? pastRecords : []),
    ];
    const values: unknown[] = [];
    for (const { section, field } of fields) {
      const count = expectedRecordCount(section, selectedRecords, defaultMinimum);
      for (let index = 0; index < count; index += 1) {
        const record = selectedRecords[index] ?? {};
        if (matchesVisibility(field.visibleWhen, record)) {
          const candidateField = employmentCandidateFields[normalizeFieldKey(field.key)];
          values.push(
            record[field.key] ??
              (record.isCurrent === true && candidateField ? candidate[candidateField] : undefined),
          );
        }
      }
    }
    return makeSection('Employment', values);
  }

  const employmentFields: (keyof Candidate)[] = [
    'employeeId',
    'currentEmployer',
    'employeeDesignation',
    'employeeDepartment',
    'employmentType',
    'joiningDate',
    'workLocation',
    'employerHrName',
    'employerHrPhone',
    'employerHrEmail',
  ];
  const values = [
    ...(currentEnabled
      ? employmentFields.map((key) => {
          const record = currentRecords[0];
          const recordKey =
            key === 'currentEmployer'
              ? 'employerName'
              : key === 'employeeDesignation'
                ? 'designation'
                : key === 'employeeDepartment'
                  ? 'department'
                  : key === 'joiningDate'
                    ? 'startDate'
                    : key;
          return record?.[recordKey] ?? candidate[key];
        })
      : []),
    ...(pastEnabled
      ? Array.from({ length: expectedPastRecords }, (_, index) =>
          employmentFields.map((key) => {
            const record = pastRecords[index] ?? {};
            const recordKey =
              key === 'currentEmployer'
                ? 'employerName'
                : key === 'employeeDesignation'
                  ? 'designation'
                  : key === 'employeeDepartment'
                    ? 'department'
                    : key === 'joiningDate'
                      ? 'startDate'
                      : key;
            return record[recordKey];
          }),
        ).flat()
      : []),
  ];
  return makeSection('Employment', values);
};

const addressCompleteness = (candidate: Candidate, config: CandidateFormConfig) => {
  if (!config.sections.address.enabled) return null;
  const savedAddressDetails = asRecord(candidate.addressDetails);
  const addressValues: ValueRecord = {
    ...savedAddressDetails,
    current_address_line:
      savedAddressDetails.current_address_line ?? candidate.currentAddress,
    permanent_address_line:
      savedAddressDetails.permanent_address_line ?? candidate.permanentAddress,
  };
  const sameAsCurrent =
    addressValues.permanent_same_as_current === true ||
    ['true', 'yes', 'same'].includes(
      String(addressValues.permanent_same_as_current ?? '').trim().toLowerCase(),
    ) ||
    (isFilled(addressValues.current_address_line) &&
      isFilled(addressValues.permanent_address_line) &&
      String(addressValues.current_address_line).trim().toLowerCase() ===
        String(addressValues.permanent_address_line).trim().toLowerCase());
  const fields = dynamicFields(config, 'ADDRESS').filter(
    ({ field }) =>
      matchesVisibility(field.visibleWhen, addressValues) &&
      !(sameAsCurrent && field.key.startsWith('permanent_')),
  );
  if (hasDynamicSections(config, 'ADDRESS')) {
    return makeSection('Addresses', fields.map(({ field }) => addressValues[field.key]));
  }

  const values: unknown[] = [];
  if (config.address.currentAddressEnabled) values.push(addressValues.current_address_line);
  if (config.address.permanentAddressEnabled && !sameAsCurrent) {
    values.push(addressValues.permanent_address_line);
  }
  return makeSection('Addresses', values);
};

const POLICE_FORM_TYPES = new Set(['POLICE', 'POLICE_VERIFICATION', 'POLICE_RECORD']);

const checkTypeLabel = (checkType: string) => {
  const type = checkType.toUpperCase();
  if (type.includes('POLICE')) return 'Police verification';
  if (type.includes('REFERENCE')) return 'Reference';
  if (type.includes('PERSONAL')) return 'Personal';
  if (type.includes('FAMILY')) return 'Family';
  if (type.includes('IDENTITY') || ['AADHAAR', 'PAN', 'UAN'].some((key) => type.includes(key))) {
    return 'Identity';
  }
  if (type.includes('ADDRESS')) return 'Addresses';
  if (type.includes('EDUCATION')) return 'Education';
  if (type.includes('EMPLOYMENT')) return 'Employment';
  if (type.includes('COURT')) return 'Court';
  if (type.includes('CIBIL') || type.includes('CREDIT')) return 'CIBIL';
  if (type.includes('WORLD') || type.includes('GLOBAL')) return 'World check';
  if (type.includes('SOCIAL')) return 'Social media';
  if (type.includes('BGV') || type.includes('BACKGROUND')) return 'BGV';
  if (type.includes('OTHER')) return 'Other checks';
  return checkType
    .replaceAll('_', ' ')
    .toLowerCase()
    .replace(/^\w/, (letter) => letter.toUpperCase());
};

const snapshotFormCompleteness = (candidate: Candidate) => {
  const submission = candidate.candidateDynamicForm;
  if (!submission) return [];

  const valuesByLabel = new Map<string, unknown[]>();
  for (const form of submission.forms) {
    const label = checkTypeLabel(form.checkType);
    const response = asRecord(submission.responses[form.formKey]);
    for (const section of form.definition.sections.filter((item) => item.enabled !== false)) {
      const responseValue = response[section.id];
      const records = section.repeatable
        ? asRecords(responseValue)
        : Object.keys(asRecord(responseValue)).length > 0
          ? [asRecord(responseValue)]
          : [];
      const sectionFields = (section.fields ?? []).filter((field) => field.enabled !== false);
      const defaultMinimum = section.repeatable ? Math.max(section.minItems ?? 0, 1) : 1;
      const values = valuesFromDynamicSections(
        sectionFields.map((field) => ({ section, field })),
        records,
        defaultMinimum,
      );
      if (values.length > 0) {
        valuesByLabel.set(label, [...(valuesByLabel.get(label) ?? []), ...values]);
      }
    }
  }
  return Array.from(valuesByLabel, ([label, values]) => makeSection(label, values)).filter(
    (section): section is CandidateProfileCompletenessSection => section !== null,
  );
};

const referenceCompleteness = (candidate: Candidate, config: CandidateFormConfig) => {
  const fresher =
    config.fresherOptionEnabled &&
    asRecords(candidate.employmentHistory).some(
      (record) => record.isCurrent === true && record.isFresher === true,
    );
  const hasSnapshotReference =
    candidate.candidateDynamicForm?.forms.some((form) =>
      form.checkType.toUpperCase().includes('REFERENCE'),
    ) ?? false;
  if (
    fresher ||
    hasSnapshotReference ||
    (!config.sections.reference.enabled && !hasDynamicSections(config, 'REFERENCE'))
  ) {
    return null;
  }

  const records = asRecords(candidate.referenceChecks);
  if (hasDynamicSections(config, 'REFERENCE')) {
    const values = valuesFromDynamicSections(dynamicFields(config, 'REFERENCE'), records, 1);
    return makeSection('Reference', values);
  }

  const fields = Object.entries(config.referenceFields ?? {})
    .filter(([, field]) => field.enabled)
    .map(([key]) => key);
  const expectedRecords = Math.max(records.length, 1);
  return makeSection(
    'Reference',
    Array.from({ length: expectedRecords }, (_, index) =>
      fields.map((key) => records[index]?.[key]),
    ).flat(),
  );
};

const policeCompleteness = (candidate: Candidate, config: CandidateFormConfig) => {
  const hasSnapshotPolice =
    candidate.candidateDynamicForm?.forms.some((form) =>
      POLICE_FORM_TYPES.has(form.checkType.toUpperCase()),
    ) ?? false;
  if (!config.sections.policeVerification.enabled || hasSnapshotPolice) return null;

  const selectedTypes =
    candidate.candidateFormCheckTypes?.filter((type) =>
      POLICE_FORM_TYPES.has(type.toUpperCase()),
    ) ?? [];
  const configuredTypes = selectedTypes.length
    ? selectedTypes
    : ['POLICE', 'POLICE_VERIFICATION', 'POLICE_RECORD'].filter((type) =>
        hasDynamicSections(config, type),
      ).slice(0, 1);
  const records = asRecords(candidate.policeVerificationHistory);
  const values = configuredTypes.flatMap((type) => {
    if (!hasDynamicSections(config, type)) return [];
    return valuesFromDynamicSections(
      dynamicFields(config, type),
      records,
      1,
    );
  });
  return makeSection('Police verification', values);
};

export function getCandidateProfileCompleteness(
  candidate: Candidate,
  config: CandidateFormConfig,
): CandidateProfileCompletenessSection[] {
  const personal = makeSection('Personal', [
    candidate.fullName,
    candidate.email,
    candidate.phone,
    candidate.dateOfBirth,
    candidate.gender,
    candidate.candidateNotes,
  ]);
  const family = config.sections.family.enabled
    ? makeSection('Family', [
        candidate.fatherName,
        candidate.motherName,
        candidate.maritalStatus,
        ...(candidate.maritalStatus?.toUpperCase() === 'MARRIED' ? [candidate.spouseName] : []),
        candidate.childrenCount,
      ])
    : null;
  const identity = config.sections.identity.enabled
    ? makeSection(
        'Identity',
          CANDIDATE_IDENTITY_FIELDS.filter(({ key }) => config[key].enabled).map(
            ({ key }) => candidate[key],
          ),
      )
    : null;

  return [
    personal,
    family,
    identity,
    educationCompleteness(candidate, config),
    employmentCompleteness(candidate, config),
    addressCompleteness(candidate, config),
    referenceCompleteness(candidate, config),
    policeCompleteness(candidate, config),
    ...snapshotFormCompleteness(candidate),
  ].filter((section): section is CandidateProfileCompletenessSection => section !== null);
}
