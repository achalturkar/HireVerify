'use strict';

const { BadRequestError } = require('../../utils/errors');
const { validateFormDefinition } = require('../verification-check-type/verification-form-definition');

const IDENTITY_FIELDS = [
  { key: 'aadhaarNumber', documentType: 'AADHAAR', label: 'Aadhaar', pattern: /^\d{12}$/ },
  { key: 'panNumber', documentType: 'PAN', label: 'PAN', pattern: /^[A-Z]{5}\d{4}[A-Z]$/ },
  { key: 'uanNumber', documentType: 'UAN', label: 'UAN', pattern: /^\d{12}$/ },
  {
    key: 'passportNumber',
    documentType: 'PASSPORT',
    label: 'Passport',
    pattern: /^[A-PR-WY][1-9]\d{6}$/,
  },
  {
    key: 'drivingLicenseNumber',
    documentType: 'DRIVING_LICENSE',
    label: 'Driving licence',
    pattern: /^[A-Z]{2}\d{2}\d{4,11}$/,
  },
  { key: 'voterIdNumber', documentType: 'VOTER_ID', label: 'Voter ID', pattern: /^[A-Z]{3}\d{7}$/ },
];

const CANDIDATE_FORM_SECTIONS = [
  'family',
  'education',
  'employment',
  'policeVerification',
  'address',
  'identity',
  'bgv',
  'reference',
  'court',
  'cibil',
  'world',
  'socialMedia',
  'otherChecks',
];
const ADDRESS_DOCUMENT_TYPES = [
  'ADDRESS_PROOF',
  'AADHAAR',
  'PASSPORT',
  'DRIVING_LICENSE',
  'VOTER_ID',
  'BANK_STATEMENT',
  'ELECTRICITY_BILL',
  'GAS_BILL',
  'WATER_BILL',
  'INTERNET_BILL',
  'TELEPHONE_BILL',
  'UTILITY_BILL',
  'RENT_AGREEMENT',
  'SALE_DEED',
  'RATION_CARD',
  'BANK_PASSBOOK',
  'CREDIT_CARD_STATEMENT',
  'VEHICLE_REGISTRATION_CERTIFICATE',
  'SOCIETY_MAINTENANCE_BILL',
  'RENT_RECEIPT',
  'AFFIDAVIT',
  'GPS_ADDRESS_PHOTO',
];
const EMPLOYMENT_DOCUMENT_TYPES = [
  'SALARY_SLIP',
  'FORM_16',
  'EXPERIENCE_LETTER',
  'RELIEVING_LETTER',
  'OFFER_LETTER',
  'APPOINTMENT_LETTER',
  'INCREMENT_LETTER',
  'PROMOTION_LETTER',
  'BANK_STATEMENT',
  'PF_STATEMENT',
  'EMPLOYMENT_CONTRACT',
  'RESIGNATION_ACCEPTANCE',
  'FULL_FINAL_SETTLEMENT',
  'INTERNSHIP_EXPERIENCE_LETTER',
  'INTERNSHIP_OFFER_LETTER',
  'ARTICLESHIP_DOCUMENT',
  'FREELANCER_INVOICE',
  'CONTRACT_COMPLETION_LETTER',
  'TERMINATION_LETTER',
  'OTHER',
];
const EDUCATION_DOCUMENT_TYPES = [
  'EDUCATION_CERTIFICATE',
  'DEGREE_CERTIFICATE',
  'DEGREE_FINAL_YEAR_MARKSHEET',
  'ALL_YEAR_MARKSHEETS',
  'CONSOLIDATED_MARKSHEET',
  'PROVISIONAL_CERTIFICATE',
  'FINAL_YEAR_MARKSHEET',
  'ONLINE_RESULT_DOCUMENT',
];
const EDUCATION_DOCUMENT_LABELS = {
  EDUCATION_CERTIFICATE: 'Education certificate',
  DEGREE_CERTIFICATE: 'Degree certificate',
  DEGREE_FINAL_YEAR_MARKSHEET: 'Degree certificate with final-year marksheet',
  ALL_YEAR_MARKSHEETS: 'All-year pass marksheets',
  CONSOLIDATED_MARKSHEET: 'Consolidated marksheet',
  PROVISIONAL_CERTIFICATE: 'Provisional certificate',
  FINAL_YEAR_MARKSHEET: 'Final-year marksheet',
  ONLINE_RESULT_DOCUMENT: 'Online result document (issued within one year)',
};
const EDUCATION_FIELDS = [
  {
    key: 'qualification',
    label: 'Education',
    options: [
      '10th',
      '12th',
      'Diploma',
      "Bachelor's",
      'Graduate',
      "Master's",
      'Post graduate',
      'Doctorate',
    ],
  },
  {
    key: 'courseName',
    label: 'Course or degree',
    placeholder: 'For example B.Tech Computer Science',
    options: [
      'BCA',
      'B.Sc',
      'B.Com',
      'B.A',
      'BBA',
      'B.Tech',
      'B.E',
      'B.Ed',
      'B.Pharm',
      'B.Arch',
      'LLB',
      'MBBS',
      'MCA',
      'M.Sc',
      'M.Com',
      'M.A',
      'MBA',
      'M.Tech',
      'Ph.D.',
      'Other',
    ],
  },
  { key: 'institutionName', label: 'College or school' },
  { key: 'universityName', label: 'University or board' },
  { key: 'yearOfPassing', label: 'Year of passing', placeholder: '2021' },
  {
    key: 'gradeOrPercentage',
    label: 'Percentage or CGPA',
    placeholder: 'For example 78% or 8.4 CGPA',
  },
];
const EDUCATION_ATTENDANCE_OPTIONS = [
  'Regular',
  'Part-time',
  'Distance / Online',
  'Correspondence',
  'Other',
];
const CUSTOM_FORM_CATEGORIES = [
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
];
const DEFAULT_REFERENCE_DESCRIPTION = `Professional Reference Verification
Contact a previous manager, team leader, reporting manager or senior colleague.`;
const REFERENCE_FIELDS = [
  { key: 'name', label: 'Full Name', required: true },
  { key: 'designation', label: 'Designation', required: true },
  { key: 'organization', label: 'Company Name', required: true },
  { key: 'email', label: 'Official Email ID', required: false },
  { key: 'phone', label: 'Contact Number', required: true },
  {
    key: 'relationship',
    label: 'Relationship',
    required: true,
    options: ['Reporting Manager', 'Team Leader', 'Colleague'],
  },
  { key: 'workingPeriodFrom', label: 'Working Period – From', required: true },
  { key: 'workingPeriodTo', label: 'Working Period – To', required: true },
  { key: 'candidateDesignation', label: "Candidate's Designation", required: true },
  {
    key: 'candidateDepartment',
    label: "Candidate's Department",
    required: true,
    placeholder: 'IT, HR, Finance, Sales, etc.',
  },
  {
    key: 'linkedInProfile',
    label: 'LinkedIn Profile',
    required: false,
    placeholder: 'https://www.linkedin.com/in/...',
  },
];
const CANDIDATE_FORM_REQUIRED_FIELDS = {
  phone: true,
  dateOfBirth: true,
  gender: false,
  candidateNotes: false,
  fatherName: false,
  motherName: false,
  maritalStatus: false,
  spouseName: false,
  childrenCount: false,
  qualification: false,
  courseName: false,
  institutionName: false,
  universityName: false,
  yearOfPassing: false,
  gradeOrPercentage: false,
  employerName: false,
  employeeId: false,
  designation: false,
  department: false,
  employmentType: false,
  startDate: false,
  endDate: false,
  workLocation: false,
  employerHrName: false,
  employerHrPhone: false,
  employerHrEmail: false,
};
const EMPLOYMENT_FIELD_KEYS = [
  'employerName',
  'employeeId',
  'designation',
  'department',
  'employmentType',
  'startDate',
  'endDate',
  'workLocation',
  'employerHrName',
  'employerHrPhone',
  'employerHrEmail',
];
const DEFAULT_SECTION_CONFIG = Object.fromEntries(
  CANDIDATE_FORM_SECTIONS.map((key) => [
    key,
    { enabled: key !== 'policeVerification' && key !== 'bgv' },
  ]),
);
const DEFAULT_CANDIDATE_FORM_CONFIG = Object.fromEntries(
  IDENTITY_FIELDS.map(({ key }) => [
    key,
    { enabled: true, required: false, documentRequired: false },
  ]),
);
DEFAULT_CANDIDATE_FORM_CONFIG.sections = DEFAULT_SECTION_CONFIG;
DEFAULT_CANDIDATE_FORM_CONFIG.referenceDescription = DEFAULT_REFERENCE_DESCRIPTION;
DEFAULT_CANDIDATE_FORM_CONFIG.referenceFields = Object.fromEntries(
  REFERENCE_FIELDS.map(({ key, label, required, placeholder, options }) => [
    key,
    {
      enabled: true,
      required,
      label,
      ...(placeholder ? { placeholder } : {}),
      ...(options ? { options: [...options] } : {}),
    },
  ]),
);
DEFAULT_CANDIDATE_FORM_CONFIG.address = {
  showVerificationLocationSelector: false,
  verificationLocations: [],
  currentAddressEnabled: true,
  currentAddressRequired: true,
  permanentAddressEnabled: true,
  permanentAddressRequired: false,
  requireAnyDocument: false,
  documents: ADDRESS_DOCUMENT_TYPES.map((type) => ({ type, enabled: true, required: false })),
};
DEFAULT_CANDIDATE_FORM_CONFIG.customForms = [];
DEFAULT_CANDIDATE_FORM_CONFIG.employmentDocuments = EMPLOYMENT_DOCUMENT_TYPES.map((type) => ({
  type,
  enabled: true,
  required: false,
}));
DEFAULT_CANDIDATE_FORM_CONFIG.currentEmploymentEnabled = true;
DEFAULT_CANDIDATE_FORM_CONFIG.pastEmploymentEnabled = true;
DEFAULT_CANDIDATE_FORM_CONFIG.fresherOptionEnabled = true;
DEFAULT_CANDIDATE_FORM_CONFIG.minPastEmploymentRecords = 1;
DEFAULT_CANDIDATE_FORM_CONFIG.maxPastEmploymentRecords = 9;
DEFAULT_CANDIDATE_FORM_CONFIG.requireEmploymentDocumentPerEmployer = false;
DEFAULT_CANDIDATE_FORM_CONFIG.requiredEmploymentEmployerCount = 3;
DEFAULT_CANDIDATE_FORM_CONFIG.includeCurrentEmployerInDocumentRequirements = true;
DEFAULT_CANDIDATE_FORM_CONFIG.educationDocuments = EDUCATION_DOCUMENT_TYPES.map((type) => ({
  type,
  enabled: true,
  required: false,
  label: EDUCATION_DOCUMENT_LABELS[type],
}));
DEFAULT_CANDIDATE_FORM_CONFIG.dynamicForms = {};
DEFAULT_CANDIDATE_FORM_CONFIG.fields = Object.fromEntries(
  Object.entries(CANDIDATE_FORM_REQUIRED_FIELDS).map(([key, required]) => [key, { required }]),
);
DEFAULT_CANDIDATE_FORM_CONFIG.educationFields = Object.fromEntries(
  EDUCATION_FIELDS.map(({ key, label, placeholder, options }) => [
    key,
    {
      enabled: true,
      required: false,
      label,
      ...(placeholder ? { placeholder } : {}),
      ...(options ? { options: [...options] } : {}),
    },
  ]),
);
const normalizeConfig = (value) => {
  const source = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  let dynamicForms =
    source.dynamicForms &&
    typeof source.dynamicForms === 'object' &&
    !Array.isArray(source.dynamicForms)
      ? source.dynamicForms
      : {};
  const invitationExpiryDays =
    Number.isInteger(source.invitationExpiryDays) &&
    source.invitationExpiryDays >= 1 &&
    source.invitationExpiryDays <= 30
      ? source.invitationExpiryDays
      : 2;
  const referenceDescription =
    typeof source.referenceDescription === 'string'
      ? source.referenceDescription.trim()
      : DEFAULT_REFERENCE_DESCRIPTION;
  const sourceReferenceFields =
    source.referenceFields &&
    typeof source.referenceFields === 'object' &&
    !Array.isArray(source.referenceFields)
      ? source.referenceFields
      : {};
  const referenceFields = Object.fromEntries(
    REFERENCE_FIELDS.map(({ key, label, required, placeholder, options }) => {
      const field =
        sourceReferenceFields[key] &&
        typeof sourceReferenceFields[key] === 'object' &&
        !Array.isArray(sourceReferenceFields[key])
          ? sourceReferenceFields[key]
          : {};
      const enabled = typeof field.enabled === 'boolean' ? field.enabled : true;
      const configuredLabel =
        typeof field.label === 'string' && field.label.trim().length <= 100
          ? field.label.trim()
          : label;
      const configuredPlaceholder =
        typeof field.placeholder === 'string' && field.placeholder.length <= 200
          ? field.placeholder
          : placeholder;
      const configuredOptions =
        key === 'relationship' && Array.isArray(field.options)
          ? [
              ...new Set(
                field.options
                  .filter((option) => typeof option === 'string')
                  .map((option) => option.trim())
                  .filter(Boolean),
              ),
            ].slice(0, 50)
          : options;
      return [
        key,
        {
          enabled,
          required: enabled && (typeof field.required === 'boolean' ? field.required : required),
          label: configuredLabel || label,
          ...(configuredPlaceholder !== undefined ? { placeholder: configuredPlaceholder } : {}),
          ...(configuredOptions?.length ? { options: configuredOptions } : {}),
        },
      ];
    }),
  );
  const sourceFields =
    source.fields && typeof source.fields === 'object' && !Array.isArray(source.fields)
      ? source.fields
      : {};
  const fields = Object.fromEntries(
    Object.entries(CANDIDATE_FORM_REQUIRED_FIELDS).map(([key, defaultRequired]) => {
      const field =
        sourceFields[key] && typeof sourceFields[key] === 'object' ? sourceFields[key] : {};
      return [
        key,
        { required: typeof field.required === 'boolean' ? field.required : defaultRequired },
      ];
    }),
  );
  const sourceEducationFields =
    source.educationFields &&
    typeof source.educationFields === 'object' &&
    !Array.isArray(source.educationFields)
      ? source.educationFields
      : {};
  const educationFields = Object.fromEntries(
    EDUCATION_FIELDS.map(({ key, label, placeholder, options }) => {
      const field =
        sourceEducationFields[key] &&
        typeof sourceEducationFields[key] === 'object' &&
        !Array.isArray(sourceEducationFields[key])
          ? sourceEducationFields[key]
          : {};
      const enabled = typeof field.enabled === 'boolean' ? field.enabled : true;
      const required = enabled && (
        typeof field.required === 'boolean' ? field.required : fields[key]?.required ?? false
      );
      fields[key] = { required };
      return [
        key,
        {
          enabled,
          required,
          label:
            typeof field.label === 'string' && field.label.trim() && field.label.trim().length <= 100
              ? field.label.trim()
              : label,
          placeholder:
            typeof field.placeholder === 'string' && field.placeholder.length <= 200
              ? field.placeholder
              : placeholder ?? '',
          ...(options
            ? {
                options:
                  Array.isArray(field.options) && field.options.length
                    ? [
                        ...new Set(
                          field.options
                            .filter((option) => typeof option === 'string')
                            .map((option) => option.trim())
                            .filter(Boolean),
                        ),
                      ].slice(0, 50)
                    : [...options],
              }
            : {}),
        },
      ];
    }),
  );
  const educationForm = dynamicForms.EDUCATION;
  const educationSections = educationForm?.definition?.sections;
  if (Array.isArray(educationSections) && educationSections.length > 0) {
    const sections = educationSections.map((section) => ({
      ...section,
      fields: section && Array.isArray(section.fields) ? [...section.fields] : [],
    }));
    const descriptors = [
      {
        aliases: ['qualification', 'education_level', 'qualification_level'],
        key: 'qualification',
        label: 'Course Type (Qualification)',
        type: 'select',
        options: educationFields.qualification.options,
        enabled: educationFields.qualification.enabled,
        legacyLabels: ['Qualification', 'Education'],
      },
      {
        aliases: ['courseName', 'course_name', 'degree_name'],
        key: 'course_name',
        label: 'Course Name',
        type: 'select',
        options: educationFields.courseName.options,
        enabled: educationFields.courseName.enabled,
        legacyLabels: ['Course or degree', 'Course name'],
      },
      {
        aliases: ['institution_name', 'institutionName', 'school_name'],
        key: 'institution_name',
        label: 'Institute Name',
        type: 'text',
        enabled: true,
        legacyLabels: ['School or institution', 'College or school', 'Institution name'],
      },
      {
        aliases: ['attendance_type', 'attendanceType'],
        key: 'attendance_type',
        label: 'Attendance Type',
        type: 'select',
        options: EDUCATION_ATTENDANCE_OPTIONS,
        enabled: true,
        legacyLabels: [],
      },
      {
        aliases: ['start_date', 'startDate'],
        key: 'start_date',
        label: 'Starting date',
        type: 'date',
        enabled: true,
        legacyLabels: ['Start date', 'Starting Date'],
      },
      {
        aliases: ['completion_date', 'completionDate', 'end_date'],
        key: 'completion_date',
        label: 'Completion date',
        type: 'date',
        enabled: true,
        legacyLabels: ['Completion Date', 'End date'],
      },
    ];
    const isCoreField = (field) =>
      descriptors.some((descriptor) => descriptor.aliases.includes(field?.key));
    const existingFields = sections.flatMap((section) => section.fields).filter(Boolean);
    const orderedFields = descriptors.map((descriptor) => {
      const current = existingFields.find((field) => descriptor.aliases.includes(field.key));
      const enabled = current?.enabled !== false && descriptor.enabled;
      const type = descriptor.type;
      const options =
        type === 'select'
          ? current?.type === 'select' && Array.isArray(current.options) && current.options.length
            ? current.options
            : descriptor.options
          : undefined;
      const legacyLabel = descriptor.legacyLabels.includes(current?.label);
      return {
        ...(current ?? {}),
        key: current?.key ?? descriptor.key,
        label: !current?.label || legacyLabel ? descriptor.label : current.label,
        type,
        required: enabled && (current?.required ?? false),
        enabled,
        ...(options ? { options } : {}),
      };
    });
    const targetSectionIndex = Math.max(
      0,
      sections.findIndex((section) => section && section.enabled !== false),
    );
    sections[targetSectionIndex].fields = [
      ...orderedFields,
      ...sections[targetSectionIndex].fields.filter((field) => !isCoreField(field)),
    ];
    for (let sectionIndex = 0; sectionIndex < sections.length; sectionIndex += 1) {
      if (sectionIndex !== targetSectionIndex) {
        sections[sectionIndex].fields = sections[sectionIndex].fields.filter(
          (field) => !isCoreField(field),
        );
      }
    }
    dynamicForms = {
      ...dynamicForms,
      EDUCATION: {
        ...educationForm,
        definition: { ...educationForm.definition, sections },
      },
    };
  }
  const sourceEmploymentRequirements =
    source.employmentFieldRequirements &&
    typeof source.employmentFieldRequirements === 'object' &&
    !Array.isArray(source.employmentFieldRequirements)
      ? source.employmentFieldRequirements
      : {};
  const employmentFieldRequirements = Object.fromEntries(
    ['current', 'past'].map((employerType) => {
      const sourceRequirements =
        sourceEmploymentRequirements[employerType] &&
        typeof sourceEmploymentRequirements[employerType] === 'object' &&
        !Array.isArray(sourceEmploymentRequirements[employerType])
          ? sourceEmploymentRequirements[employerType]
          : {};
      return [
        employerType,
        Object.fromEntries(
          EMPLOYMENT_FIELD_KEYS.map((key) => [
            key,
            employerType === 'current' && key === 'endDate'
              ? false
              : typeof sourceRequirements[key] === 'boolean'
                ? sourceRequirements[key]
                : (fields[key]?.required ?? false),
          ]),
        ),
      ];
    }),
  );
  const identities = Object.fromEntries(
    IDENTITY_FIELDS.map(({ key }) => {
      const field = source[key] && typeof source[key] === 'object' ? source[key] : {};
      const enabled = typeof field.enabled === 'boolean' ? field.enabled : true;
      return [
        key,
        {
          enabled,
          required: enabled && field.required === true,
          documentRequired: enabled && field.documentRequired === true,
        },
      ];
    }),
  );
  const sourceSections =
    source.sections && typeof source.sections === 'object' && !Array.isArray(source.sections)
      ? source.sections
      : {};
  const sections = Object.fromEntries(
    CANDIDATE_FORM_SECTIONS.map((key) => {
      const section =
        sourceSections[key] && typeof sourceSections[key] === 'object' ? sourceSections[key] : {};
      return [
        key,
        {
          enabled:
            typeof section.enabled === 'boolean'
              ? section.enabled
              : DEFAULT_SECTION_CONFIG[key].enabled,
        },
      ];
    }),
  );
  const customForms = Array.isArray(source.customForms)
    ? source.customForms
        .filter((form) => form && typeof form === 'object' && !Array.isArray(form))
        .map((form) => ({
          id: form.id,
          name: form.name,
          category: form.category,
          enabled: form.enabled !== false,
          required: form.enabled !== false && form.required === true,
          fileName: form.fileName,
        }))
    : [];
  const sourceEmploymentDocuments = Array.isArray(source.employmentDocuments)
    ? source.employmentDocuments
    : [];
  const employmentDocuments = EMPLOYMENT_DOCUMENT_TYPES.map((type) => {
    const document = sourceEmploymentDocuments.find((item) => item && item.type === type);
    const enabled = document ? document.enabled === true : true;
    return { type, enabled, required: enabled && document?.required === true };
  });
  const requireEmploymentDocumentPerEmployer = source.requireEmploymentDocumentPerEmployer === true;
  const currentEmploymentEnabled = source.currentEmploymentEnabled !== false;
  const pastEmploymentEnabled = source.pastEmploymentEnabled !== false;
  const fresherOptionEnabled = source.fresherOptionEnabled !== false;
  const maxPastEmploymentRecords =
    Number.isInteger(source.maxPastEmploymentRecords) &&
    source.maxPastEmploymentRecords >= 1 &&
    source.maxPastEmploymentRecords <= 50
      ? source.maxPastEmploymentRecords
      : 9;
  const minPastEmploymentRecords =
    Number.isInteger(source.minPastEmploymentRecords) &&
    source.minPastEmploymentRecords >= 1 &&
    source.minPastEmploymentRecords <= maxPastEmploymentRecords
      ? source.minPastEmploymentRecords
      : 1;
  const requiredEmploymentEmployerCount =
    Number.isInteger(source.requiredEmploymentEmployerCount) &&
    source.requiredEmploymentEmployerCount >= 1 &&
    source.requiredEmploymentEmployerCount <= 10
      ? source.requiredEmploymentEmployerCount
      : 3;
  const includeCurrentEmployerInDocumentRequirements =
    source.includeCurrentEmployerInDocumentRequirements !== false;
  const sourceEducationDocuments = Array.isArray(source.educationDocuments)
    ? source.educationDocuments
    : [];
  const educationDocuments = EDUCATION_DOCUMENT_TYPES.map((type) => {
    const document = sourceEducationDocuments.find((item) => item && item.type === type);
    const enabled = document ? document.enabled === true : true;
    return {
      type,
      enabled,
      required: enabled && document?.required === true,
      label:
        typeof document?.label === 'string' &&
        document.label.trim().length > 0 &&
        document.label.trim().length <= 100
          ? document.label.trim()
          : EDUCATION_DOCUMENT_LABELS[type],
    };
  });
  const sourceAddress =
    source.address && typeof source.address === 'object' && !Array.isArray(source.address)
      ? source.address
      : {};
  const sourceAddressDocuments = Array.isArray(sourceAddress.documents)
    ? sourceAddress.documents
    : [];
  const address = {
    showVerificationLocationSelector: sourceAddress.showVerificationLocationSelector === true,
    verificationLocations: Array.isArray(sourceAddress.verificationLocations)
      ? [
          ...new Set(
            sourceAddress.verificationLocations.filter((location) =>
              ['current', 'permanent'].includes(location),
            ),
          ),
        ]
      : [],
    currentAddressEnabled: sourceAddress.currentAddressEnabled !== false,
    currentAddressRequired:
      sourceAddress.currentAddressEnabled !== false &&
      sourceAddress.currentAddressRequired !== false,
    permanentAddressEnabled: sourceAddress.permanentAddressEnabled !== false,
    permanentAddressRequired:
      sourceAddress.permanentAddressEnabled !== false &&
      sourceAddress.permanentAddressRequired === true,
    requireAnyDocument: sourceAddress.requireAnyDocument === true,
    documents: ADDRESS_DOCUMENT_TYPES.map((type) => {
      const document = sourceAddressDocuments.find((item) => item && item.type === type);
      const enabled = document ? document.enabled === true : true;
      return { type, enabled, required: enabled && document?.required === true };
    }),
  };
  return {
    ...identities,
    invitationExpiryDays,
    referenceDescription,
    referenceFields,
    fields,
    educationFields,
    employmentFieldRequirements,
    sections,
    address,
    customForms,
    employmentDocuments,
    currentEmploymentEnabled,
    pastEmploymentEnabled,
    fresherOptionEnabled,
    minPastEmploymentRecords,
    maxPastEmploymentRecords,
    requireEmploymentDocumentPerEmployer,
    requiredEmploymentEmployerCount,
    includeCurrentEmployerInDocumentRequirements,
    educationDocuments,
    dynamicForms,
  };
};

const validateConfig = (value, clientId) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new BadRequestError('Candidate form configuration must be an object.');
  }
  const allowedKeys = new Set([
    ...IDENTITY_FIELDS.map(({ key }) => key),
    'invitationExpiryDays',
    'referenceDescription',
    'referenceFields',
    'fields',
    'educationFields',
    'employmentFieldRequirements',
    'sections',
    'address',
    'customForms',
    'employmentDocuments',
    'currentEmploymentEnabled',
    'pastEmploymentEnabled',
    'fresherOptionEnabled',
    'minPastEmploymentRecords',
    'maxPastEmploymentRecords',
    'requireEmploymentDocumentPerEmployer',
    'requiredEmploymentEmployerCount',
    'includeCurrentEmployerInDocumentRequirements',
    'educationDocuments',
    'dynamicForms',
  ]);
  for (const [key, field] of Object.entries(value)) {
    if (key === 'invitationExpiryDays') {
      if (!Number.isInteger(field) || field < 1 || field > 30) {
        throw new BadRequestError(
          'Candidate portal link validity must be a whole number from 1 to 30 days.',
        );
      }
      continue;
    }
    if (key === 'requireEmploymentDocumentPerEmployer') {
      if (typeof field !== 'boolean') {
        throw new BadRequestError(
          'The legacy employment document requirement setting must be a boolean.',
        );
      }
      continue;
    }
    if (key === 'currentEmploymentEnabled') {
      if (typeof field !== 'boolean') {
        throw new BadRequestError('Current employment visibility setting must be a boolean.');
      }
      continue;
    }
    if (key === 'pastEmploymentEnabled') {
      if (typeof field !== 'boolean') {
        throw new BadRequestError('Past employment visibility setting must be a boolean.');
      }
      continue;
    }
    if (key === 'fresherOptionEnabled') {
      if (typeof field !== 'boolean') {
        throw new BadRequestError('Fresher option setting must be a boolean.');
      }
      continue;
    }
    if (key === 'minPastEmploymentRecords') {
      if (!Number.isInteger(field) || field < 1 || field > 50) {
        throw new BadRequestError(
          'The minimum number of past employer records must be a whole number from 1 to 50.',
        );
      }
      continue;
    }
    if (key === 'maxPastEmploymentRecords') {
      if (!Number.isInteger(field) || field < 1 || field > 50) {
        throw new BadRequestError(
          'The maximum number of past employer records must be a whole number from 1 to 50.',
        );
      }
      continue;
    }
    if (key === 'requiredEmploymentEmployerCount') {
      if (!Number.isInteger(field) || field < 1 || field > 10) {
        throw new BadRequestError(
          'The number of employers requiring documents must be a whole number from 1 to 10.',
        );
      }
      continue;
    }
    if (key === 'includeCurrentEmployerInDocumentRequirements') {
      if (typeof field !== 'boolean') {
        throw new BadRequestError(
          'The current employer document requirement setting must be a boolean.',
        );
      }
      continue;
    }
    if (key === 'dynamicForms') {
      if (!field || typeof field !== 'object' || Array.isArray(field)) {
        throw new BadRequestError('Dynamic candidate forms must be an object.');
      }
      for (const [checkType, form] of Object.entries(field)) {
        if (
          !/^[A-Z][A-Z0-9_]{1,59}$/.test(checkType) ||
          !form ||
          typeof form !== 'object' ||
          Array.isArray(form) ||
          Object.keys(form).some(
            (property) => !['enabled', 'templateId', 'definition'].includes(property),
          ) ||
          (form.enabled !== undefined && typeof form.enabled !== 'boolean') ||
          (form.templateId !== undefined &&
            form.templateId !== null &&
            !/^[0-9a-f-]{36}$/i.test(form.templateId)) ||
          (form.definition !== undefined && !form.templateId)
        ) {
          throw new BadRequestError(`Dynamic form settings for ${checkType} are invalid.`);
        }
        if (form.definition !== undefined) validateFormDefinition(form.definition);
      }
      continue;
    }
    if (key === 'referenceDescription') {
      if (typeof field !== 'string' || field.length > 2000) {
        throw new BadRequestError(
          'Reference check description must be text no longer than 2,000 characters.',
        );
      }
      continue;
    }
    if (key === 'referenceFields') {
      if (
        !field ||
        typeof field !== 'object' ||
        Array.isArray(field) ||
        Object.keys(field).some(
          (fieldKey) =>
            !REFERENCE_FIELDS.some(({ key: allowedField }) => allowedField === fieldKey),
        )
      ) {
        throw new BadRequestError(
          'Reference check field settings must be an object containing supported fields.',
        );
      }
      for (const [fieldKey, setting] of Object.entries(field)) {
        if (
          !setting ||
          typeof setting !== 'object' ||
          Array.isArray(setting) ||
          typeof setting.enabled !== 'boolean' ||
          typeof setting.required !== 'boolean' ||
          typeof setting.label !== 'string' ||
          !setting.label.trim() ||
          setting.label.trim().length > 100 ||
          (setting.placeholder !== undefined &&
            (typeof setting.placeholder !== 'string' || setting.placeholder.length > 200)) ||
          (setting.options !== undefined &&
            (fieldKey !== 'relationship' ||
              !Array.isArray(setting.options) ||
              setting.options.length < 1 ||
              setting.options.length > 50 ||
              setting.options.some(
                (option) =>
                  typeof option !== 'string' ||
                  !option.trim() ||
                  option.trim().length > 100,
              ) ||
              new Set(setting.options.map((option) => option.trim().toLowerCase())).size !==
                setting.options.length)) ||
          Object.keys(setting).some(
            (property) =>
              !['enabled', 'required', 'label', 'placeholder', 'options'].includes(property),
          ) ||
          (setting.required && !setting.enabled)
        ) {
          throw new BadRequestError(`Reference check field settings are invalid for ${fieldKey}.`);
        }
      }
      continue;
    }
    if (key === 'sections') {
      if (!field || typeof field !== 'object' || Array.isArray(field)) {
        throw new BadRequestError('Candidate form sections must be an object.');
      }
      for (const [sectionKey, section] of Object.entries(field)) {
        if (
          !CANDIDATE_FORM_SECTIONS.includes(sectionKey) ||
          !section ||
          typeof section !== 'object' ||
          Array.isArray(section) ||
          Object.keys(section).some(
            (property) => property !== 'enabled' || typeof section[property] !== 'boolean',
          )
        ) {
          throw new BadRequestError(`Invalid candidate form section: ${sectionKey}.`);
        }
      }
      continue;
    }
    if (key === 'fields') {
      if (!field || typeof field !== 'object' || Array.isArray(field)) {
        throw new BadRequestError('Candidate field requirements must be an object.');
      }
      for (const [fieldKey, requirement] of Object.entries(field)) {
        if (
          !Object.prototype.hasOwnProperty.call(CANDIDATE_FORM_REQUIRED_FIELDS, fieldKey) ||
          !requirement ||
          typeof requirement !== 'object' ||
          Array.isArray(requirement) ||
          typeof requirement.required !== 'boolean' ||
          Object.keys(requirement).some((property) => property !== 'required')
        ) {
          throw new BadRequestError(`Invalid required setting for candidate field: ${fieldKey}.`);
        }
      }
      continue;
    }
    if (key === 'educationFields') {
      if (
        !field ||
        typeof field !== 'object' ||
        Array.isArray(field) ||
        Object.keys(field).some((fieldKey) => !EDUCATION_FIELDS.some((item) => item.key === fieldKey))
      ) {
        throw new BadRequestError('Education field settings must contain supported fields.');
      }
      for (const [fieldKey, setting] of Object.entries(field)) {
        if (
          !setting ||
          typeof setting !== 'object' ||
          Array.isArray(setting) ||
          typeof setting.enabled !== 'boolean' ||
          typeof setting.required !== 'boolean' ||
          typeof setting.label !== 'string' ||
          !setting.label.trim() ||
          setting.label.trim().length > 100 ||
          (setting.placeholder !== undefined &&
            (typeof setting.placeholder !== 'string' || setting.placeholder.length > 200)) ||
          (setting.options !== undefined &&
            (!['qualification', 'courseName'].includes(fieldKey) ||
              !Array.isArray(setting.options) ||
              setting.options.length < 1 ||
              setting.options.length > 50 ||
              setting.options.some(
                (option) =>
                  typeof option !== 'string' ||
                  !option.trim() ||
                  option.trim().length > 100,
              ) ||
              new Set(setting.options.map((option) => option.trim().toLowerCase())).size !==
                setting.options.length)) ||
          Object.keys(setting).some(
            (property) =>
              !['enabled', 'required', 'label', 'placeholder', 'options'].includes(property),
          ) ||
          (setting.required && !setting.enabled)
        ) {
          throw new BadRequestError(`Education field settings are invalid for ${fieldKey}.`);
        }
      }
      continue;
    }
    if (key === 'employmentFieldRequirements') {
      if (
        !field ||
        typeof field !== 'object' ||
        Array.isArray(field) ||
        Object.keys(field).some((employerType) => !['current', 'past'].includes(employerType))
      ) {
        throw new BadRequestError(
          'Current and past employment field requirements must be an object.',
        );
      }
      for (const [employerType, requirements] of Object.entries(field)) {
        if (
          !requirements ||
          typeof requirements !== 'object' ||
          Array.isArray(requirements) ||
          Object.keys(requirements).some((fieldKey) => !EMPLOYMENT_FIELD_KEYS.includes(fieldKey)) ||
          Object.values(requirements).some((required) => typeof required !== 'boolean')
        ) {
          throw new BadRequestError(`Invalid required fields for ${employerType} employment.`);
        }
      }
      continue;
    }
    if (key === 'address') {
      if (!field || typeof field !== 'object' || Array.isArray(field)) {
        throw new BadRequestError('Candidate address settings must be an object.');
      }
      const allowedAddressKeys = new Set([
        'showVerificationLocationSelector',
        'verificationLocations',
        'currentAddressEnabled',
        'currentAddressRequired',
        'permanentAddressEnabled',
        'permanentAddressRequired',
        'requireAnyDocument',
        'documents',
      ]);
      for (const property of Object.keys(field)) {
        if (!allowedAddressKeys.has(property))
          throw new BadRequestError(`Invalid candidate address setting: ${property}.`);
      }
      for (const property of [
        'showVerificationLocationSelector',
        'currentAddressEnabled',
        'currentAddressRequired',
        'permanentAddressEnabled',
        'permanentAddressRequired',
        'requireAnyDocument',
      ]) {
        if (field[property] !== undefined && typeof field[property] !== 'boolean') {
          throw new BadRequestError(`Invalid ${property} setting for candidate address.`);
        }
      }
      if (
        field.verificationLocations !== undefined &&
        (!Array.isArray(field.verificationLocations) ||
          field.verificationLocations.some(
            (location) => !['current', 'permanent'].includes(location),
          ) ||
          new Set(field.verificationLocations).size !== field.verificationLocations.length)
      ) {
        throw new BadRequestError('Select valid, unique address locations for verification.');
      }
      if (
        field.verificationLocations?.length &&
        (value.sections?.address?.enabled === false ||
          field.verificationLocations.some((location) =>
            location === 'current'
              ? field.currentAddressEnabled === false
              : field.permanentAddressEnabled === false,
          ))
      ) {
        throw new BadRequestError(
          'A verified address location must be enabled in the candidate form.',
        );
      }
      if (
        field.verificationLocations?.length &&
        Array.isArray(field.documents) &&
        !field.documents.some((document) => document?.enabled === true)
      ) {
        throw new BadRequestError(
          'Enable at least one address document type for address verification.',
        );
      }
      if (
        (field.currentAddressRequired && field.currentAddressEnabled === false) ||
        (field.permanentAddressRequired && field.permanentAddressEnabled === false)
      ) {
        throw new BadRequestError('A required address field must be enabled.');
      }
      if (field.documents !== undefined) {
        if (
          !Array.isArray(field.documents) ||
          field.documents.length !== ADDRESS_DOCUMENT_TYPES.length
        ) {
          throw new BadRequestError('Address document settings are invalid.');
        }
        const types = new Set();
        for (const document of field.documents) {
          if (
            !document ||
            typeof document !== 'object' ||
            Array.isArray(document) ||
            !ADDRESS_DOCUMENT_TYPES.includes(document.type) ||
            typeof document.enabled !== 'boolean' ||
            typeof document.required !== 'boolean' ||
            (document.required && !document.enabled) ||
            Object.keys(document).some(
              (property) => !['type', 'enabled', 'required'].includes(property),
            )
          ) {
            throw new BadRequestError('An address document setting is invalid.');
          }
          if (types.has(document.type))
            throw new BadRequestError('Address document types must be unique.');
          types.add(document.type);
        }
      }
      continue;
    }
    if (key === 'customForms') {
      if (!Array.isArray(field) || field.length > 20) {
        throw new BadRequestError(
          'Candidate form templates must be an array with at most 20 items.',
        );
      }
      const ids = new Set();
      for (const form of field) {
        if (
          !form ||
          typeof form !== 'object' ||
          Array.isArray(form) ||
          !/^[0-9a-f-]{36}$/i.test(form.id || '') ||
          typeof form.name !== 'string' ||
          !form.name.trim() ||
          form.name.trim().length > 100 ||
          !CUSTOM_FORM_CATEGORIES.includes(form.category) ||
          typeof form.enabled !== 'boolean' ||
          typeof form.required !== 'boolean' ||
          typeof form.fileName !== 'string' ||
          !form.fileName.trim() ||
          form.fileName.length > 255 ||
          /[\u0000-\u001f\u007f]/.test(form.fileName) ||
          !/\.(pdf|doc|docx)$/i.test(form.fileName) ||
          Object.keys(form).some(
            (property) =>
              !['id', 'name', 'category', 'enabled', 'required', 'fileName', 'fileUrl'].includes(
                property,
              ),
          ) ||
          (form.fileUrl !== undefined &&
            (!clientId ||
              typeof form.fileUrl !== 'string' ||
              !new RegExp(
                `^/uploads/clients/${clientId}/candidate-forms/[0-9a-f-]{36}\\.pdf$`,
                'i',
              ).test(form.fileUrl)))
        ) {
          throw new BadRequestError('A candidate form template has invalid details.');
        }
        if (ids.has(form.id))
          throw new BadRequestError('Candidate form template IDs must be unique.');
        if (form.required && !form.enabled)
          throw new BadRequestError(`${form.name} must be enabled when it is required.`);
        ids.add(form.id);
      }
      continue;
    }
    if (key === 'employmentDocuments') {
      if (!Array.isArray(field) || field.length !== EMPLOYMENT_DOCUMENT_TYPES.length) {
        throw new BadRequestError('Employment document settings are invalid.');
      }
      const types = new Set();
      for (const document of field) {
        if (
          !document ||
          typeof document !== 'object' ||
          Array.isArray(document) ||
          !EMPLOYMENT_DOCUMENT_TYPES.includes(document.type) ||
          typeof document.enabled !== 'boolean' ||
          (document.required !== undefined && typeof document.required !== 'boolean') ||
          (document.required === true && !document.enabled) ||
          Object.keys(document).some(
            (property) => !['type', 'enabled', 'required'].includes(property),
          )
        ) {
          throw new BadRequestError('An employment document setting is invalid.');
        }
        if (types.has(document.type))
          throw new BadRequestError('Employment document types must be unique.');
        types.add(document.type);
      }
      continue;
    }
    if (key === 'educationDocuments') {
      if (!Array.isArray(field) || field.length !== EDUCATION_DOCUMENT_TYPES.length) {
        throw new BadRequestError('Education document settings are invalid.');
      }
      const types = new Set();
      for (const document of field) {
        if (
          !document ||
          typeof document !== 'object' ||
          Array.isArray(document) ||
          !EDUCATION_DOCUMENT_TYPES.includes(document.type) ||
          typeof document.enabled !== 'boolean' ||
          typeof document.required !== 'boolean' ||
          (document.required && !document.enabled) ||
          (document.label !== undefined &&
            (typeof document.label !== 'string' ||
              !document.label.trim() ||
              document.label.trim().length > 100)) ||
          Object.keys(document).some(
            (property) => !['type', 'enabled', 'required', 'label'].includes(property),
          )
        ) {
          throw new BadRequestError('An education document setting is invalid.');
        }
        if (types.has(document.type))
          throw new BadRequestError('Education document types must be unique.');
        types.add(document.type);
      }
      continue;
    }
    if (!allowedKeys.has(key) || !field || typeof field !== 'object' || Array.isArray(field)) {
      throw new BadRequestError(
        `Candidate form configuration contains an unsupported field: ${key}.`,
      );
    }
    for (const property of Object.keys(field)) {
      if (
        !['enabled', 'required', 'documentRequired'].includes(property) ||
        typeof field[property] !== 'boolean'
      ) {
        throw new BadRequestError(`Invalid ${property} setting for ${key}.`);
      }
    }
    if ((field.required || field.documentRequired) && field.enabled === false) {
      throw new BadRequestError(`${key} must be enabled when it is required.`);
    }
  }
  if (
    Number.isInteger(value.minPastEmploymentRecords) &&
    Number.isInteger(value.maxPastEmploymentRecords) &&
    value.minPastEmploymentRecords > value.maxPastEmploymentRecords
  ) {
    throw new BadRequestError(
      'The minimum number of past employer records cannot exceed the maximum.',
    );
  }
  const normalized = normalizeConfig(value);
  if (normalized.minPastEmploymentRecords > normalized.maxPastEmploymentRecords) {
    throw new BadRequestError(
      'The minimum number of past employer records cannot exceed the maximum.',
    );
  }
  if (
    normalized.requireEmploymentDocumentPerEmployer &&
    !normalized.employmentDocuments.some((document) => document.enabled)
  ) {
    throw new BadRequestError(
      'Enable at least one employment document type before requiring one document per employer.',
    );
  }
  if (
    normalized.address.requireAnyDocument &&
    (!normalized.sections.address.enabled ||
      !normalized.address.documents.some((document) => document.enabled))
  ) {
    throw new BadRequestError(
      'Enable the address section and at least one address document type before requiring an address document.',
    );
  }
  for (const form of normalized.customForms) {
    if (
      !/^[0-9a-f-]{36}$/i.test(form.id || '') ||
      typeof form.name !== 'string' ||
      !form.name.trim() ||
      form.name.trim().length > 100 ||
      !CUSTOM_FORM_CATEGORIES.includes(form.category) ||
      typeof form.enabled !== 'boolean' ||
      typeof form.required !== 'boolean' ||
      typeof form.fileName !== 'string' ||
      !form.fileName.trim() ||
      form.fileName.length > 255 ||
      /[\u0000-\u001f\u007f]/.test(form.fileName) ||
      !/\.(pdf|doc|docx)$/i.test(form.fileName)
    ) {
      throw new BadRequestError('A candidate form template has invalid details.');
    }
  }
  return normalized;
};

const normalizeIdentityValue = (key, value) => {
  const raw = String(value ?? '').trim();
  if (!raw) return '';
  if (key === 'aadhaarNumber' || key === 'uanNumber') return raw.replace(/\D/g, '');
  if (key === 'drivingLicenseNumber') return raw.toUpperCase().replace(/[\s-]/g, '');
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
};

const validateIdentityValues = (values) => {
  for (const field of IDENTITY_FIELDS) {
    if (values[field.key] === undefined || values[field.key] === null || values[field.key] === '')
      continue;
    const normalized = normalizeIdentityValue(field.key, values[field.key]);
    if (!field.pattern.test(normalized)) {
      throw new BadRequestError(`${field.label} number is invalid.`);
    }
  }
};

module.exports = {
  IDENTITY_FIELDS,
  CANDIDATE_FORM_SECTIONS,
  EMPLOYMENT_DOCUMENT_TYPES,
  EDUCATION_DOCUMENT_TYPES,
  CANDIDATE_FORM_REQUIRED_FIELDS,
  CUSTOM_FORM_CATEGORIES,
  ADDRESS_DOCUMENT_TYPES,
  DEFAULT_CANDIDATE_FORM_CONFIG,
  normalizeConfig,
  validateConfig,
  normalizeIdentityValue,
  validateIdentityValues,
};
