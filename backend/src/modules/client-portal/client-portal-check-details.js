'use strict';

const COMMON_FIELDS = [
  { key: 'verifierName', aliases: ['verifiedBy'], label: 'Verified by' },
  { key: 'modeOfVerification', label: 'Mode of verification' },
  { key: 'source', label: 'Source' },
];

const CHECK_FIELDS = {
  IDENTITY: [
    { key: 'aadhaarNumber', aliases: ['identityNumber'], label: 'Aadhaar number' },
    { key: 'fullName', label: 'Name on identity record' },
    { key: 'dob', aliases: ['dateOfBirth'], label: 'Date of birth on record' },
    { key: 'gender', label: 'Gender on record' },
  ],
  ADDRESS: [
    { key: 'currentAddress', label: 'Current address' },
    { key: 'permanentAddress', label: 'Permanent address' },
    { key: 'googleMapsUrl', label: 'Location map' },
  ],
  ADDRESS_PHYSICAL: [
    { key: 'currentAddress', label: 'Physical address visited' },
    { key: 'permanentAddress', label: 'Visit findings' },
    { key: 'googleMapsUrl', label: 'Location map' },
  ],
  UAN: [{ key: 'uanNumber', aliases: ['uan'], label: 'UAN number' }],
  PAN: [
    { key: 'panNumber', aliases: ['pan'], label: 'PAN number' },
    { key: 'fullName', label: 'Name on PAN record' },
    { key: 'category', label: 'Category' },
    { key: 'dob', label: 'Date of birth on record' },
    { key: 'gender', label: 'Gender on record' },
    { key: 'aadhaarLinked', label: 'Aadhaar linked' },
  ],
  GAP: [
    { key: 'gapFrom', label: 'Gap from' },
    { key: 'gapTo', label: 'Gap to' },
    { key: 'gapReason', label: 'Gap reason' },
  ],
  REFERENCE: [
    { key: 'refereeName', label: 'Referee name' },
    { key: 'relationship', label: 'Relationship' },
    { key: 'contact', label: 'Contact' },
    { key: 'companyName', aliases: ['organization'], label: 'Company name' },
    {
      key: 'reportingManagerDesignation',
      aliases: ['managerDesignation', 'designation'],
      label: "Reporting manager's designation",
    },
  ],
  CV: [
    { key: 'candidateName', label: 'Candidate name on CV' },
    { key: 'cvReference', label: 'CV reference' },
  ],
  SOCIAL_MEDIA: [
    { key: 'platform', label: 'Platform' },
    { key: 'profileUrl', label: 'Profile URL' },
  ],
  CIBIL: [
    { key: 'creditScore', aliases: ['score'], label: 'Credit score' },
    { key: 'reportDate', label: 'Report date' },
  ],
  TWENTY_SIX_AS: [
    { key: 'assessmentYear', label: 'Assessment year' },
    { key: 'taxStatus', label: 'Tax status' },
    { key: 'totalIncome', label: 'Total income' },
  ],
  POLICE: [
    { key: 'policeStation', label: 'Police station' },
    { key: 'policeReportNumber', label: 'Police report number' },
    { key: 'verificationStatus', label: 'Police verification status' },
  ],
  POLICE_RECORD: [
    { key: 'policeStation', label: 'Police station' },
    { key: 'policeReportNumber', label: 'Police report number' },
    { key: 'verificationStatus', label: 'Police record status' },
  ],
  COURT: [
    { key: 'civilProceedings', label: 'Civil proceedings' },
    { key: 'criminalProceedings', label: 'Criminal proceedings' },
  ],
  DOCUMENT: [
    { key: 'documentName', label: 'Document name' },
    { key: 'documentType', label: 'Document type' },
    { key: 'documentNumber', label: 'Document number' },
  ],
  DOCUMENT_FORGERY: [
    { key: 'documentName', label: 'Document name' },
    { key: 'documentType', label: 'Document type' },
    { key: 'documentNumber', label: 'Document number' },
  ],
};

const RECORD_FIELDS = {
  EMPLOYMENT: [
    { key: 'companyName', label: 'Name of company' },
    { key: 'deputedCompany', label: 'Deputed company' },
    { key: 'companyCountry', label: 'Company country' },
    { key: 'companyAddress', label: 'Company address' },
    { key: 'companyLocation', label: 'Company location' },
    { key: 'employeeName', aliases: ['candidateName', 'candidateFullName', 'fullName'], label: 'Employee name' },
    { key: 'employeeId', label: 'Employee ID' },
    { key: 'employmentType', label: 'Employment type' },
    { key: 'designation', label: 'Designation' },
    { key: 'department', label: 'Department' },
    { key: 'totalExperience', label: 'Total experience' },
    { key: 'employerHrName', label: 'Employer HR contact name' },
    { key: 'employerHrEmail', label: 'Employer HR contact email' },
    { key: 'employerHrPhone', label: 'Employer HR contact phone' },
    { key: 'employerHrDesignation', label: 'Employer HR designation' },
    { key: 'additionalHrComments', label: 'Additional HR comments' },
    {
      key: 'dateOfJoining',
      aliases: ['periodFrom', 'startDate'],
      label: 'Period of employment - start date',
    },
    {
      key: 'lastWorkingDate',
      aliases: ['periodTo', 'endDate'],
      label: 'Period of employment - end date',
    },
    { key: 'compensation', aliases: ['remuneration', 'salary'], label: 'Remuneration' },
    {
      key: 'rmName',
      aliases: ['reportingManager', 'reportingManagerName', 'reportingManagerFullName'],
      label: 'Reporting Manager Full Name',
    },
    { key: 'rmDesignation', label: "Reporting manager's designation" },
    { key: 'rmEmail', aliases: ['reportingManagerEmail'], label: "Reporting manager's email ID" },
    { key: 'rmPhone', aliases: ['reportingManagerPhone'], label: "Reporting manager's contact number" },
    { key: 'rmEmployeeId', label: "Reporting manager's employee ID" },
    { key: 'reasonForLeaving', label: 'Reason for leaving' },
    { key: 'recommendToHire', aliases: ['recommendedToHire', 'rehireEligible'], label: 'Recommend to hire' },
    { key: 'rehireIneligibleReason', label: 'Reason ineligible for rehire' },
    { key: 'exitFormalitiesCompleted', label: 'Exit formalities completed' },
    { key: 'exitFormalitiesPendingFrom', label: 'Exit formalities pending from' },
    { key: 'integrityIssues', label: 'Integrity or disciplinary issues' },
    { key: 'verifierName', aliases: ['verifiedBy'], label: "Verifier's name" },
    { key: 'documentType', label: 'Document type' },
    { key: 'verifierDesignation', label: 'Verifier designation' },
    { key: 'verifierEmail', aliases: ['verifiedByEmail'], label: 'Verifier email' },
    { key: 'verifierPhone', label: 'Verifier contact number' },
    { key: 'source', label: 'Source' },
    { key: 'currentlyWorking', label: 'Currently working' },
    { key: 'jobDescription', label: 'Job description' },
    { key: 'registeredInMCA', label: 'Registered in MCA' },
    { key: 'listedOnline', label: 'Listed online' },
    { key: 'domainName', label: 'Domain name' },
    { key: 'familyOwnedBusiness', label: 'Family-owned business' },
    { key: 'remarks', label: 'Remarks' },
    { key: 'comments', label: 'Comments' },
  ],
  EDUCATION: [
    { key: 'courseType', aliases: ['educationType', 'qualification'], label: 'Course type' },
    { key: 'courseName', label: 'Course name' },
    { key: 'institute', aliases: ['institution', 'institutionName'], label: 'Institute' },
    { key: 'specialization', label: 'Specialization' },
    { key: 'attendanceType', label: 'Attendance type' },
    { key: 'boardOrUniversity', aliases: ['university', 'universityName'], label: 'University' },
    { key: 'candidateName', aliases: ['candidateFullName', 'fullName'], label: 'Name on record' },
    { key: 'registrationNumber', aliases: ['registrationNo'], label: 'Registration number' },
    { key: 'finalScore', aliases: ['finalResult', 'score', 'percentage', 'gradeOrPercentage'], label: 'Final score' },
    { key: 'courseStartDate', aliases: ['startDate'], label: 'Course start date' },
    { key: 'courseEndDate', aliases: ['endDate'], label: 'Course end date' },
    { key: 'yearOfPassing', label: 'Year of passing' },
  ],
};

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const sensitiveField = /^(aadhaar(number)?|identity(number)?|pan(number)?|uan(number)?|passport(number)?|drivinglicence(number)?|drivinglicense(number)?|voterid(number)?)$/i;

const displayValue = (value, key) => {
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const text = String(value).trim();
  if (!text) return null;
  return sensitiveField.test(key) && text.length > 4 ? `****${text.slice(-4)}` : text;
};

const mapFields = (source, fields) =>
  fields.flatMap(({ key, aliases = [], label }) => {
    const sourceKey = [key, ...aliases].find((candidateKey) => {
      const value = source[candidateKey];
      return (
        value !== undefined &&
        value !== null &&
        (typeof value !== 'string' || value.trim() !== '') &&
        typeof value !== 'object'
      );
    });
    if (!sourceKey) return [];
    const value = displayValue(source[sourceKey], sourceKey);
    return value === null ? [] : [{ label, value }];
  });

const buildClientPortalCheckDetails = (type, resultData) => {
  const data = isRecord(resultData) ? resultData : {};
  const nested = isRecord(data.data) ? data.data : isRecord(data.result) ? data.result : {};
  const source = { ...nested, ...data };
  const fields = mapFields(source, [...COMMON_FIELDS, ...(CHECK_FIELDS[type] || [])]);
  const recordFields = RECORD_FIELDS[type] || [];
  const rawRecords = Array.isArray(source.entries)
    ? source.entries
    : type === 'EMPLOYMENT'
      ? [source]
      : [];
  const records = rawRecords
    .filter(isRecord)
    .map((record) => ({ fields: mapFields(record, recordFields) }))
    .filter((record) => record.fields.length > 0);

  return { fields, records };
};

module.exports = { buildClientPortalCheckDetails };
