'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { buildReport } = require('./bgv-report.generator');

const employmentFields = [
  ['companyName', 'Name of Company'],
  ['deputedCompany', 'Deputed Company'],
  ['companyCountry', 'Company Country'],
  ['companyAddress', 'Company Address'],
  ['companyLocation', 'Company Location'],
  ['employeeName', 'Employee Name'],
  ['employeeId', 'Employee ID'],
  ['employmentType', 'Employment Type'],
  ['designation', 'Designation'],
  ['department', 'Department'],
  ['totalExperience', 'Total Experience'],
  ['dateOfJoining', 'Period of Employment - Start Date'],
  ['lastWorkingDate', 'Period of Employment - End Date'],
  ['currentlyWorking', 'Currently Working'],
  ['compensation', 'Remuneration'],
  ['jobDescription', 'Job Description'],
  ['rmName', "Reporting Manager's Name"],
  ['rmDesignation', "Reporting Manager's Designation"],
  ['rmPhone', "Reporting Manager's Contact Number"],
  ['rmEmail', "Reporting Manager's Email ID"],
  ['rmEmployeeId', "Reporting Manager's Employee ID"],
  ['reasonForLeaving', 'Reason For Leaving'],
  ['recommendToHire', 'Recommend To Hire'],
  ['integrityIssues', 'Integrity Issues'],
  ['exitFormalitiesCompleted', 'Exit Formalities Completed'],
  ['exitFormalitiesPendingFrom', 'Exit Formalities Pending From'],
  ['rehireIneligibleReason', 'Reason Ineligible for Rehire'],
  ['employerHrName', 'HR Name'],
  ['employerHrDesignation', 'HR Designation'],
  ['employerHrEmail', 'HR Email ID'],
  ['employerHrPhone', 'HR Contact Number'],
  ['additionalHrComments', 'Additional HR Comments'],
  ['registeredInMCA', 'Registered In MCA'],
  ['listedOnline', 'Listed Online'],
  ['domainName', 'Domain Name'],
  ['familyOwnedBusiness', 'Family Owned Business'],
  ['documentType', 'Document Type'],
  ['verifierDesignation', 'Verifier Designation'],
  ['verifierName', 'Verifier Name'],
  ['verifierEmail', 'Verifier Email'],
  ['verifierPhone', 'Verifier Contact Number'],
  ['source', 'Source'],
  ['requestedDate', 'Requested Date'],
  ['completedDate', 'Completed Date'],
  ['comments', 'Comments'],
];

const renderPages = async (item) => {
  const doc = await buildReport(item);
  const chunks = [];
  const buffer = await new Promise((resolve, reject) => {
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    doc.end();
  });
  const { PDFDocument } = await import('mupdf');
  const pdf = PDFDocument.openDocument(buffer, 'application/pdf');
  return Array.from({ length: pdf.countPages() }, (_, index) =>
    pdf.loadPage(index).toStructuredText().asText(),
  );
};

test('paginates employment rows under a repeated section header without orphaning fields', async () => {
  const entry = Object.fromEntries(
    employmentFields.map(([key]) => [key, `Example ${key}`]),
  );
  entry.verifierName = 'Employment verifier name';
  const pages = await renderPages({
    caseNumber: 'BGV-TEST-1',
    initiatedAt: new Date('2026-01-01'),
    completedAt: new Date('2026-01-02'),
    candidate: { firstName: 'Sample', lastName: 'Candidate' },
    client: { name: 'Example Client', company: { name: 'Example Provider' } },
    checks: [
      {
        type: 'EMPLOYMENT',
        status: 'COMPLETED',
        result: 'CLEAR',
        resultData: {
          entries: [{ id: 'employment-1', ...entry }],
          status: 'CLEAR',
          verifiedBy: 'Case verified by',
          modeOfVerification: 'Email',
          remarks: 'Example remarks',
        },
        documents: [],
      },
      {
        type: 'EDUCATION',
        status: 'COMPLETED',
        result: 'CLEAR',
        resultData: {
          entries: [{ id: 'education-1', courseName: 'Example Course' }],
          status: 'CLEAR',
        },
        documents: [],
      },
    ],
  });

  const employmentTablePages = pages.filter(
    (page) =>
      page.includes('EMPLOYMENT VERIFICATION') ||
      page.includes('Employment Verification (continued)'),
  );
  const employmentDataPages = pages.filter((page) =>
    employmentFields.some(([, label]) => page.includes(label)),
  );

  assert.ok(
    employmentTablePages.length > 1,
    'long employment tables should continue onto another page',
  );
  assert.ok(
    employmentDataPages.every(
      (page) =>
        (page.includes('EMPLOYMENT VERIFICATION') ||
          page.includes('Employment Verification (continued)')) &&
        page.includes('DETAILS') &&
        page.includes('FINDINGS'),
    ),
    'employment fields should remain under a repeated employment table header',
  );
  assert.ok(!pages.join('\n').includes('Employment 1'));
  assert.ok(!pages.join('\n').includes('Education 1'));
  assert.ok(
    pages.some((page) => page.includes('EDUCATION VERIFICATION') && page.includes('Course Name')),
    'a single education entry should omit its number',
  );
  assert.ok(
    employmentFields.every(([, label]) =>
      employmentTablePages.some((page) => page.includes(label)),
    ),
    'every employment field should appear in the report',
  );
  const employmentText = employmentTablePages.join('\n');
  assert.ok(
    employmentText.indexOf('Verifier Name') < employmentText.indexOf('Verifier Email'),
    'employer verifier name should appear beside verifier contact details',
  );
  const finalTablePage = employmentTablePages.at(-1);
  for (const label of ['Verified By', 'Mode of Verification', 'Remarks', 'Status']) {
    assert.ok(finalTablePage.includes(label), `${label} should stay together at the end`);
  }
  assert.ok(finalTablePage.includes('Case verified by'));
  assert.ok(!finalTablePage.includes('Employment verifier name'));
});

test('numbers employment and education entries when a check has multiple entries', async () => {
  const pages = await renderPages({
    caseNumber: 'BGV-TEST-2',
    candidate: { firstName: 'Sample', lastName: 'Candidate' },
    client: { name: 'Example Client', company: { name: 'Example Provider' } },
    checks: [
      {
        type: 'EMPLOYMENT',
        status: 'COMPLETED',
        result: 'CLEAR',
        resultData: {
          entries: [
            { id: 'employment-1', companyName: 'First Employer' },
            { id: 'employment-2', companyName: 'Second Employer' },
          ],
          status: 'CLEAR',
        },
        documents: [
          {
            documentType: 'OTHER',
            fileName: 'Legacy employment file.pdf',
            mimeType: 'application/octet-stream',
          },
        ],
      },
      {
        type: 'EDUCATION',
        status: 'COMPLETED',
        result: 'CLEAR',
        resultData: {
          entries: [
            { id: 'education-1', courseName: 'First Course' },
            { id: 'education-2', courseName: 'Second Course' },
          ],
          status: 'CLEAR',
        },
        documents: [],
      },
    ],
  });
  const reportText = pages.join('\n');

  for (const title of ['Employment 1', 'Employment 2', 'Education 1', 'Education 2']) {
    assert.ok(reportText.includes(title), `${title} should appear for multiple entries`);
  }
  assert.ok(reportText.includes('Documents'));
  assert.ok(reportText.includes('Document 1 - Employment'));
});

test('groups legacy employment documents with a single employment entry without showing filenames', async () => {
  const pages = await renderPages({
    caseNumber: 'BGV-TEST-3',
    candidate: { firstName: 'Sample', lastName: 'Candidate' },
    client: { name: 'Example Client', company: { name: 'Example Provider' } },
    checks: [
      {
        type: 'EMPLOYMENT',
        status: 'COMPLETED',
        result: 'CLEAR',
        resultData: {
          entries: [{ id: 'employment-1', companyName: 'Example Employer' }],
          status: 'CLEAR',
        },
        documents: [
          {
            documentType: 'OTHER',
            fileName: 'Screenshot 2026 12 31 141238.png',
            mimeType: 'application/octet-stream',
          },
        ],
      },
    ],
  });
  const reportText = pages.join('\n');

  assert.ok(reportText.includes('Employment documents'));
  assert.ok(reportText.includes('Document 1 - Employment'));
  assert.ok(!reportText.includes('Unassigned verification documents'));
  assert.ok(!reportText.includes('Screenshot 2026 12 31 141238'));
});
