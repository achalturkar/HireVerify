import type { Candidate, CandidateDynamicFormSubmission } from '@/src/types/candidate';

type CandidateFormData = Partial<
  Pick<
    Candidate,
    | 'candidateDynamicForm'
    | 'addressDetails'
    | 'currentAddress'
    | 'permanentAddress'
    | 'educationHistory'
    | 'highestQualification'
    | 'courseName'
    | 'institutionName'
    | 'universityName'
    | 'yearOfPassing'
    | 'gradeOrPercentage'
    | 'employmentHistory'
    | 'currentEmployer'
    | 'employeeId'
    | 'employeeDesignation'
    | 'employeeDepartment'
    | 'employmentType'
    | 'joiningDate'
    | 'workLocation'
    | 'employerHrName'
    | 'employerHrPhone'
    | 'employerHrEmail'
    | 'policeVerificationHistory'
    | 'referenceChecks'
  >
>;

type FormResponse = Record<string, unknown>;
type ResponseMap = CandidateDynamicFormSubmission['responses'];

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);

const hasValue = (value: unknown) =>
  value !== null &&
  value !== undefined &&
  !(typeof value === 'string' && value.trim() === '');

const normalizeKey = (key: string) => key.toLowerCase().replace(/[^a-z0-9]/g, '');

const FIELD_ALIASES: Record<string, string[]> = {
  address_line: ['currentAddress'],
  current_address_line: ['currentAddress'],
  permanent_address_line: ['permanentAddress'],
  qualification: ['highestQualification'],
  education_level: ['highestQualification', 'qualification'],
  course_name: ['courseName'],
  degree_name: ['courseName'],
  institution_name: ['institutionName'],
  school_name: ['institutionName'],
  university_name: ['universityName'],
  board_name: ['universityName'],
  year_of_passing: ['yearOfPassing'],
  completion_year: ['yearOfPassing'],
  grade_or_percentage: ['gradeOrPercentage'],
  percentage: ['gradeOrPercentage'],
  cgpa: ['gradeOrPercentage'],
  employer_name: ['employerName', 'currentEmployer'],
  company_name: ['employerName', 'currentEmployer'],
  job_title: ['designation', 'employeeDesignation'],
  employment_start_date: ['startDate', 'joiningDate'],
  employment_end_date: ['endDate'],
};

const getFormResponses = (
  form: CandidateDynamicFormSubmission['forms'][number],
  responses: ResponseMap,
): FormResponse => {
  const templateCode = form.formKey.slice(form.checkType.length + 1);
  const legacyFormKey = `${form.checkType}_${templateCode}`;
  const legacy = responses[legacyFormKey];
  const current = responses[form.formKey];
  return {
    ...(isRecord(legacy) ? legacy : {}),
    ...(isRecord(current) ? current : {}),
  };
};

const fallbackRecordsFor = (
  checkType: string,
  candidate: CandidateFormData,
): Record<string, unknown>[] => {
  const type = checkType.toUpperCase();
  if (['POLICE', 'POLICE_VERIFICATION', 'POLICE_RECORD'].includes(type)) {
    return (candidate.policeVerificationHistory ?? []).filter(isRecord);
  }
  if (type.includes('ADDRESS')) {
    return [
      {
        ...candidate,
        ...(candidate.addressDetails ?? {}),
      },
    ];
  }
  if (type.includes('EDUCATION')) {
    if (candidate.educationHistory?.length) {
      return candidate.educationHistory.map((record) => ({ ...candidate, ...record }));
    }
    return [{ ...candidate }];
  }
  if (type.includes('EMPLOYMENT')) {
    if (candidate.employmentHistory?.length) {
      return candidate.employmentHistory.map((record) => ({ ...candidate, ...record }));
    }
    return [{ ...candidate }];
  }
  if (type.includes('REFERENCE')) {
    return (candidate.referenceChecks ?? []).map((record) => ({ ...record }));
  }
  return [{ ...candidate }];
};

const fallbackValueFor = (
  key: string,
  candidateRecord: Record<string, unknown>,
  sourceRecord: Record<string, unknown>,
) => {
  const aliases = FIELD_ALIASES[key] ?? [];
  const keys = [key, ...aliases];
  for (const candidateKey of keys) {
    if (hasValue(sourceRecord[candidateKey])) return sourceRecord[candidateKey];
    if (hasValue(candidateRecord[candidateKey])) return candidateRecord[candidateKey];
  }

  const normalizedKey = normalizeKey(key);
  for (const record of [sourceRecord, candidateRecord]) {
    const matchedKey = Object.keys(record).find(
      (recordKey) => normalizeKey(recordKey) === normalizedKey && hasValue(record[recordKey]),
    );
    if (matchedKey) return record[matchedKey];
  }
  return undefined;
};

export const createCandidateFormPreviewResponses = (
  candidate: CandidateFormData,
): ResponseMap => {
  const forms = candidate.candidateDynamicForm?.forms ?? [];
  const savedResponses = candidate.candidateDynamicForm?.responses ?? {};
  const candidateRecord = Object.fromEntries(
    Object.entries(candidate).filter(([, value]) => value !== undefined),
  );
  const responseMap: ResponseMap = { ...savedResponses };

  forms.forEach((form) => {
    const formResponse = getFormResponses(form, savedResponses);
    const fallbackRecords = fallbackRecordsFor(form.checkType, candidate);

    form.definition.sections
      .filter((section) => section.enabled !== false)
      .forEach((section) => {
        const current = formResponse[section.id];
        const submittedRecords = section.repeatable
          ? Array.isArray(current)
            ? current.filter(isRecord)
            : []
          : [isRecord(current) ? current : {}];
        const recordCount = section.repeatable
          ? Math.max(submittedRecords.length, fallbackRecords.length)
          : 1;
        const fields = section.fields.filter((field) => field.enabled !== false);
        const mergedRecords = Array.from({ length: recordCount }, (_, index) => {
          const submitted = submittedRecords[index] ?? {};
          const source = fallbackRecords[index] ?? fallbackRecords[0] ?? {};
          const merged = { ...submitted };

          fields.forEach((field) => {
            if (hasValue(submitted[field.key])) return;
            const fallbackValue = fallbackValueFor(field.key, candidateRecord, source);
            if (fallbackValue !== undefined) merged[field.key] = fallbackValue;
          });
          return merged;
        });

        if (section.repeatable) {
          formResponse[section.id] = mergedRecords;
        } else {
          formResponse[section.id] = mergedRecords[0] ?? {};
        }
      });

    responseMap[form.formKey] = formResponse;
  });

  return responseMap;
};
