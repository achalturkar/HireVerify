'use strict';

const PDFDocument = require('pdfkit');
const fs = require('fs');
const path = require('path');
const https = require('https');
const http = require('http');
const sharp = require('sharp');

/* ================================================================== */
/*  Layout constants                                                    */
/* ================================================================== */

const PAGE_LEFT = 48;
const PAGE_WIDTH = 499; // usable content width (A4 minus 48pt margins each side)
const CONTENT_TOP = 100;
const FOOTER_Y = 770;
const CONTENT_BOTTOM = 735; // ensureSpace threshold before the footer rule

const COLORS = {
  navy: '#1F417A', // main section bands, label text
  subhead: '#3E5C86', // DETAILS/FINDINGS + table header rows — deliberately lighter
  // than the navy bands so the two-tier hierarchy (section band > column
  // header) is visually distinct, matching the sample report.
  labelBg: '#F4F6F8',
  valueBg: '#FFFFFF',
  border: '#D0D5DD',
  body: '#101828',
  muted: '#667085',
  green: '#16A34A',
  red: '#DC2626',
  amber: '#D97706',
  gray: '#667085',
};

const hexColor = (value) => {
  const match = String(value || '')
    .trim()
    .match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!match) return null;
  const hex =
    match[1].length === 3
      ? match[1]
          .split('')
          .map((part) => part + part)
          .join('')
      : match[1];
  return `#${hex.toUpperCase()}`;
};

const mixColor = (first, second, secondWeight) => {
  const toRgb = (color) => [1, 3, 5].map((offset) => parseInt(color.slice(offset, offset + 2), 16));
  const firstRgb = toRgb(first);
  const secondRgb = toRgb(second);
  return `#${firstRgb
    .map((value, index) =>
      Math.round(value + (secondRgb[index] - value) * secondWeight)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`.toUpperCase();
};

const reportColors = (primaryColor) => {
  const primary = hexColor(primaryColor);
  if (!primary) return COLORS;
  const rgb = [1, 3, 5].map((offset) => parseInt(primary.slice(offset, offset + 2), 16));
  const luminance = (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255;
  const navy = luminance > 0.58 ? mixColor(primary, '#000000', 0.35) : primary;
  return { ...COLORS, navy, subhead: mixColor(navy, '#FFFFFF', 0.2) };
};

const colorsFor = (doc) => doc.reportColors || COLORS;

const googleMapsHref = (value) => {
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    const url = new URL(value.trim());
    const hostname = url.hostname.toLowerCase();
    const isGoogleMapsUrl =
      hostname === 'maps.app.goo.gl' ||
      (hostname === 'goo.gl' && url.pathname.startsWith('/maps')) ||
      hostname === 'maps.google.com' ||
      (['google.com', 'www.google.com'].includes(hostname) && url.pathname.startsWith('/maps'));
    return url.protocol === 'https:' && isGoogleMapsUrl ? url.href : null;
  } catch {
    return null;
  }
};

const REPORT_CHECK_ORDER = [
  'IDENTITY',
  'ADDRESS',
  'ADDRESS_PHYSICAL',
  'UAN',
  'EDUCATION',
  'EMPLOYMENT',
  'GAP',
  'REFERENCE',
  'CV',
  'SOCIAL_MEDIA',
  'COURT',
  'CIBIL',
  'TWENTY_SIX_AS',
  'POLICE',
  'POLICE_RECORD',
  'PAN',
  'DOCUMENT',
  'DOCUMENT_FORGERY',
];

/* ================================================================== */
/*  Asset loading                                                       */
/* ================================================================== */

const readAsset = (assetUrl) =>
  new Promise((resolve) => {
    if (!assetUrl) return resolve(null);
    if (!/^https?:\/\//i.test(assetUrl)) {
      const localPath = path.resolve(process.cwd(), assetUrl.replace(/^\//, ''));
      return resolve(fs.existsSync(localPath) ? localPath : null);
    }
    const client = assetUrl.startsWith('https://') ? https : http;
    const request = client.get(assetUrl, (response) => {
      if (response.statusCode < 200 || response.statusCode >= 300) return resolve(null);
      const chunks = [];
      response.on('data', (chunk) => chunks.push(chunk));
      response.on('end', () => resolve(Buffer.concat(chunks)));
    });
    request.on('error', () => resolve(null));
    request.setTimeout(5000, () => {
      request.destroy();
      resolve(null);
    });
  });

const isWebp = (asset) => {
  if (typeof asset === 'string') return path.extname(asset).toLowerCase() === '.webp';
  return (
    Buffer.isBuffer(asset) &&
    asset.length >= 12 &&
    asset.subarray(0, 4).toString() === 'RIFF' &&
    asset.subarray(8, 12).toString() === 'WEBP'
  );
};

const normalizeLogo = async (asset) => {
  if (!asset || !isWebp(asset)) return asset;
  try {
    return await sharp(asset)
      .resize({ width: 600, height: 600, fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 82, mozjpeg: true })
      .toBuffer();
  } catch (_error) {
    return asset;
  }
};

const normalizeImage = async (asset) => {
  if (!asset) return null;
  try {
    return await sharp(asset)
      .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 82, mozjpeg: true })
      .toBuffer();
  } catch (_error) {
    return asset;
  }
};

const renderPdfPages = async (asset) => {
  const { PDFDocument, Matrix, ColorSpace } = await import('mupdf');
  const pdf = PDFDocument.openDocument(Buffer.isBuffer(asset) ? asset : fs.readFileSync(asset));
  const pages = [];
  for (let pageNumber = 1; pageNumber <= pdf.countPages(); pageNumber += 1) {
    const page = pdf.loadPage(pageNumber - 1);
    pages.push(
      await normalizeImage(
        Buffer.from(page.toPixmap(Matrix.scale(1.5, 1.5), ColorSpace.DeviceRGB).asJPEG(90)),
      ),
    );
  }
  return pages;
};

/* ================================================================== */
/*  Formatting helpers                                                  */
/* ================================================================== */

/**
 * Maps a status string to one of the four classification colors defined
 * by the report's own "Classification of Report Status" band. The old
 * code only ever rendered green or red — anything that wasn't CLEAR fell
 * through to red, which is wrong for MINOR DISCREPANCY (amber) and
 * UNABLE TO VERIFY (gray).
 */
const statusColor = (value) => {
  const normalized = String(value || '')
    .toUpperCase()
    .replaceAll('_', ' ');
  if (normalized.includes('MAJOR')) return COLORS.red;
  if (normalized.includes('MINOR')) return COLORS.amber;
  if (normalized.includes('UNABLE')) return COLORS.gray;
  if (['CLEAR', 'VERIFIED', 'COMPLETED'].some((s) => normalized.includes(s))) return COLORS.green;
  return COLORS.gray;
};

const reportStatus = (value) => {
  const normalized = String(value || 'PENDING')
    .toUpperCase()
    .replaceAll('_', ' ');
  return ['VERIFIED', 'CLEAR', 'COMPLETED'].includes(normalized) ? 'CLEAR' : normalized;
};

const reportDate = (value) =>
  value
    ? new Date(value).toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })
    : '';

const formatLabel = (key) =>
  key.replaceAll(/([A-Z])/g, ' $1').replace(/^./, (letter) => letter.toUpperCase());

/* ================================================================== */
/*  Low-level drawing primitives                                        */
/* ================================================================== */

/** Full-width navy section band, e.g. "CANDIDATE VERIFICATION INFORMATION". */
const drawBand = (doc, title, color) => {
  const colors = colorsFor(doc);
  color ||= colors.navy;
  const y = doc.y;
  doc.fillColor(color).rect(PAGE_LEFT, y, PAGE_WIDTH, 26).fill();
  doc
    .fillColor('#FFFFFF')
    .font('Helvetica-Bold')
    .fontSize(13)
    .text(title, PAGE_LEFT + 10, y + 7, {
      width: PAGE_WIDTH - 20,
      align: 'center',
    });
  doc.y = y + 26; // keep the following content close to the section header
};

/** A column-header row (e.g. "DETAILS | FINDINGS" or the 3-col Executive Summary header). */
const drawHeaderRow = (doc, columns, widths) => {
  const y = doc.y;
  const height = 24;
  let x = PAGE_LEFT;
  columns.forEach((label, i) => {
    doc.fillColor(colorsFor(doc).subhead).rect(x, y, widths[i], height).fill();
    doc
      .fillColor('#FFFFFF')
      .font('Helvetica-Bold')
      .fontSize(9)
      .text(label, x + 6, y + 7, {
        width: widths[i] - 12,
        align: i === 0 ? 'left' : 'center',
      });
    x += widths[i];
  });
  doc.strokeColor(colorsFor(doc).border).rect(PAGE_LEFT, y, PAGE_WIDTH, height).stroke();
  doc.y = y + height;
};

/**
 * A single label/value row. If `status` is passed, the value cell is
 * filled with statusColor(status) and the text goes white/bold instead
 * of the normal label/value styling — used for every "Status" row and
 * for the Executive Summary's per-check status column.
 */
const drawRow = (
  doc,
  label,
  value,
  { status, labelWidth = 245, valueBold = false, linkUrl } = {},
) => {
  const colors = colorsFor(doc);
  const valueWidth = PAGE_WIDTH - labelWidth;
  const y = doc.y;
  const height = measureRowHeight(doc, label, value, labelWidth);

  doc.fillColor(colors.labelBg).rect(PAGE_LEFT, y, labelWidth, height).fill();
  const valueBg = status ? statusColor(status) : colors.valueBg;
  doc
    .fillColor(valueBg)
    .rect(PAGE_LEFT + labelWidth, y, valueWidth, height)
    .fill();
  doc.strokeColor(colors.border).rect(PAGE_LEFT, y, PAGE_WIDTH, height).stroke();

  doc
    .fillColor(colors.navy)
    .font('Helvetica-Bold')
    .fontSize(9.5)
    .text(label, PAGE_LEFT + 8, y + 7, {
      width: labelWidth - 16,
    });
  doc
    .fillColor(linkUrl ? '#1D4ED8' : status ? '#FFFFFF' : colors.body)
    .font(status || valueBold ? 'Helvetica-Bold' : 'Helvetica')
    .fontSize(9.5)
    .text(String(value ?? '-'), PAGE_LEFT + labelWidth + 9, y + 7, {
      width: valueWidth - 18,
      underline: Boolean(linkUrl),
    });
  if (linkUrl) doc.link(PAGE_LEFT + labelWidth + 9, y + 7, valueWidth - 18, height - 12, linkUrl);

  doc.y = y + height;
};

/** A row holding TWO label/value pairs side by side — used for the
 *  Candidate Verification Information table's paired fields (GENDER +
 *  DATE OF BIRTH on one row, etc). The old drawTable had no way to
 *  express this and could only render one full-width pair per row.
 */
const drawPairedRow = (doc, left, right) => {
  const colors = colorsFor(doc);
  const colWidths = [130, 120, 130, 119]; // sums to 499 — labels widened from 120→130 so long
  // labels like "DATE OF COMPLETION" are less likely to wrap in the first place.
  const y = doc.y;

  // Measure every one of the four cells — the old version only measured
  // the two value cells, so a wrapped label (bold, narrower column) could
  // be taller than the row height it was given and get clipped.
  doc.font('Helvetica-Bold').fontSize(9.5);
  const leftLabelH = doc.heightOfString(String(left.label), { width: colWidths[0] - 16 }) + 12;
  const rightLabelH = doc.heightOfString(String(right.label), { width: colWidths[2] - 16 }) + 12;
  doc.font('Helvetica').fontSize(9.5);
  const leftValueH =
    doc.heightOfString(String(left.value ?? '-'), { width: colWidths[1] - 16 }) + 12;
  const rightValueH =
    doc.heightOfString(String(right.value ?? '-'), { width: colWidths[3] - 16 }) + 12;
  const height = Math.max(24, leftLabelH, rightLabelH, leftValueH, rightValueH);

  let x = PAGE_LEFT;
  const cells = [
    { text: left.label, bg: colors.labelBg, textColor: colors.navy, bold: true },
    { text: left.value, bg: colors.valueBg, textColor: colors.body, bold: false },
    { text: right.label, bg: colors.labelBg, textColor: colors.navy, bold: true },
    {
      text: right.value,
      bg: right.status ? statusColor(right.status) : colors.valueBg,
      textColor: right.status ? '#FFFFFF' : colors.body,
      bold: Boolean(right.status),
    },
  ];

  cells.forEach((cell, i) => {
    doc
      .fillColor(cell.bg ?? colors.valueBg)
      .rect(x, y, colWidths[i], height)
      .fill();
    doc
      .font(cell.bold ? 'Helvetica-Bold' : 'Helvetica')
      .fontSize(9.5)
      .fillColor(cell.textColor);
    doc.text(String(cell.text ?? '-'), x + 8, y + 7, { width: colWidths[i] - 16 });
    x += colWidths[i];
  });

  doc.strokeColor(colors.border).rect(PAGE_LEFT, y, PAGE_WIDTH, height).stroke();
  let dividerX = PAGE_LEFT;
  colWidths.slice(0, -1).forEach((w) => {
    dividerX += w;
    doc
      .strokeColor(colors.border)
      .moveTo(dividerX, y)
      .lineTo(dividerX, y + height)
      .stroke();
  });

  doc.y = y + height;
};

/** Full-width single row (used for NAME OF CANDIDATE, which spans the whole table width). */
const drawFullRow = (doc, label, value) => {
  const colors = colorsFor(doc);
  const labelWidth = 130;
  const valueWidth = PAGE_WIDTH - labelWidth;
  const y = doc.y;
  doc.font('Helvetica-Bold').fontSize(9.5);
  const labelHeight = doc.heightOfString(String(label), { width: labelWidth - 16 }) + 12;
  doc.font('Helvetica').fontSize(9.5);
  const valueHeight = doc.heightOfString(String(value ?? '-'), { width: valueWidth - 16 }) + 12;
  const height = Math.max(24, labelHeight, valueHeight);

  doc.fillColor(colors.labelBg).rect(PAGE_LEFT, y, labelWidth, height).fill();
  doc
    .fillColor(colors.valueBg)
    .rect(PAGE_LEFT + labelWidth, y, valueWidth, height)
    .fill();
  doc.strokeColor(colors.border).rect(PAGE_LEFT, y, PAGE_WIDTH, height).stroke();
  doc
    .strokeColor(colors.border)
    .moveTo(PAGE_LEFT + labelWidth, y)
    .lineTo(PAGE_LEFT + labelWidth, y + height)
    .stroke();
  doc
    .fillColor(colors.navy)
    .font('Helvetica-Bold')
    .fontSize(9.5)
    .text(label, PAGE_LEFT + 8, y + 7, { width: labelWidth - 16 });
  doc
    .fillColor(colors.body)
    .font('Helvetica-Bold')
    .fontSize(9.5)
    .text(String(value ?? '-'), PAGE_LEFT + labelWidth + 8, y + 7, { width: valueWidth - 16 });
  doc.y = y + height;
};

const drawFooter = (doc, companyName) => {
  const colors = colorsFor(doc);
  doc.save().strokeColor('#CBD5E1').moveTo(PAGE_LEFT, FOOTER_Y).lineTo(547, FOOTER_Y).stroke();
  doc
    .fillColor(colors.muted)
    .font('Helvetica')
    .fontSize(8)
    .text(`Confidential - ${companyName} - All rights reserved`, PAGE_LEFT, FOOTER_Y + 8, {
      width: PAGE_WIDTH,
      align: 'center',
    });
  doc.restore();
};

const drawPageChrome = (doc, logo) => {
  const logos = Array.isArray(logo) ? logo : logo ? [logo] : [];
  const logoLayouts = logos.flatMap((asset) => {
    try {
      const image = doc.openImage(asset);
      const isWide = image.width / image.height >= 1.8;
      return [{ asset, fit: isWide ? [132, 52] : [60, 60], width: isWide ? 132 : 60 }];
    } catch (_error) {}
    return [];
  });
  const logoGap = 6;
  const totalLogoWidth =
    logoLayouts.reduce((total, { width }) => total + width, 0) +
    Math.max(0, logoLayouts.length - 1) * logoGap;
  let logoX = PAGE_LEFT + PAGE_WIDTH - totalLogoWidth;
  logoLayouts.forEach(({ asset, fit, width }) => {
    try {
      doc.image(asset, logoX, 35, { fit, align: 'center', valign: 'center' });
    } catch (_error) {}
    logoX += width + logoGap;
  });
  doc.y = CONTENT_TOP; // tighter top gap; logo (35 + up to 60 tall) still clears this comfortably
};

const measureRowHeight = (doc, label, value, labelWidth = 245) => {
  const valueWidth = PAGE_WIDTH - labelWidth;
  doc.font('Helvetica-Bold').fontSize(9.5);
  const labelHeight = doc.heightOfString(String(label), { width: labelWidth - 16 }) + 12;
  doc.font('Helvetica').fontSize(9.5);
  const valueHeight = doc.heightOfString(String(value ?? '-'), { width: valueWidth - 18 }) + 12;
  return Math.max(24, labelHeight, valueHeight);
};

/** Breaks to a fresh page (with logo + footer handled) only if `requiredHeight` won't fit before the footer. */
const ensureSpace = (doc, requiredHeight, companyName, logo) => {
  if (doc.y + requiredHeight <= CONTENT_BOTTOM) return;
  drawFooter(doc, companyName);
  doc.addPage();
  drawPageChrome(doc, logo);
};

/* ================================================================== */
/*  Section builders                                                    */
/* ================================================================== */

const resultData = (check) =>
  check.resultData && typeof check.resultData === 'object' ? check.resultData : {};

const structuredEntriesFor = (check) => {
  const data = resultData(check);
  return Array.isArray(data.entries) && data.entries.length
    ? data.entries
    : check.type === 'EMPLOYMENT'
      ? [data]
      : [];
};

const orderedChecks = (checks) =>
  checks
    .map((check, index) => ({ check, index }))
    .sort((left, right) => {
      const leftOrder = REPORT_CHECK_ORDER.indexOf(left.check.type);
      const rightOrder = REPORT_CHECK_ORDER.indexOf(right.check.type);
      return (
        (leftOrder === -1 ? REPORT_CHECK_ORDER.length : leftOrder) -
          (rightOrder === -1 ? REPORT_CHECK_ORDER.length : rightOrder) || left.index - right.index
      );
    })
    .map(({ check }) => check);

const overallVerificationStatus = (checks, fallback) => {
  const statuses = checks.map((check) => reportStatus(checkStatus(check)));
  if (statuses.some((status) => status === 'MAJOR DISCREPANCY')) return 'MAJOR DISCREPANCY';
  if (statuses.some((status) => status === 'MINOR DISCREPANCY')) return 'MINOR DISCREPANCY';
  if (statuses.some((status) => status === 'UNABLE TO VERIFY')) return 'UNABLE TO VERIFY';
  if (statuses.some((status) => status === 'REQUIRES REVIEW')) return 'REQUIRES REVIEW';
  if (statuses.length && statuses.every((status) => status === 'CLEAR')) return 'CLEAR';
  return reportStatus(fallback);
};

const fieldValue = (source, key, fallback = '-') => {
  const value = source[key];
  return value === undefined || value === null || value === '' ? fallback : value;
};

const checkStatus = (check, source = resultData(check)) =>
  fieldValue(
    source,
    'status',
    fieldValue(source, 'outcome', check.result || check.status || 'PENDING'),
  );

const commonRows = (source, check, { includeStatus = true } = {}) => {
  const rows =
    check.type === 'EMPLOYMENT'
      ? [['Verified By', fieldValue(source, 'verifiedBy')]]
      : [['Verified By', fieldValue(source, 'verifiedBy', fieldValue(source, 'verifierName'))]];
  rows.push(
    ['Mode of Verification', fieldValue(source, 'modeOfVerification')],
    ['Remarks', fieldValue(source, 'remarks', fieldValue(check, 'remarks'))],
  );
  if (includeStatus) rows.push(['Status', reportStatus(checkStatus(check, source))]);
  return rows;
};

const rowsForFields = (source, fields) =>
  fields.flatMap(({ key, label, aliases = [] }) => {
    const valueKey = [key, ...aliases].find((candidateKey) => {
      const value = source[candidateKey];
      return (
        value !== undefined &&
        value !== null &&
        (typeof value !== 'string' || value.trim() !== '') &&
        typeof value !== 'object'
      );
    });
    if (!valueKey) return [];
    const value = source[valueKey];
    return [
      [
        label,
        typeof value === 'string'
          ? value.trim()
          : typeof value === 'boolean'
            ? value
              ? 'Yes'
              : 'No'
            : value,
      ],
    ];
  });

const firstAvailableField = (source, fields) => {
  const field = fields.find(
    ({ key }) =>
      source[key] !== undefined &&
      source[key] !== null &&
      source[key] !== '' &&
      typeof source[key] !== 'object',
  );
  return field ? [[field.label, source[field.key]]] : [];
};

const summaryDetail = (check) => {
  const data = resultData(check);
  const briefDetails = typeof data.briefDetails === 'string' ? data.briefDetails.trim() : '';
  return briefDetails || 'Verified';
};

const summaryCheckLabel = (check) => {
  const type = check.type;
  const builtInLabel = {
    IDENTITY: 'Identity Verification (Aadhar Card)',
    ADDRESS: 'Address Verification',
    ADDRESS_PHYSICAL: 'Address Verification (Physical)',
    UAN: 'UAN Verification',
    EDUCATION: 'Education Verification',
    GAP: 'Gap Verification',
    REFERENCE: 'Reference Verification',
    CV: 'CV Validation',
    SOCIAL_MEDIA: 'Social Media Verification',
    COURT: 'Court Record Verification',
    CIBIL: 'CIBIL Verification',
    TWENTY_SIX_AS: '26AS Verification',
    POLICE: 'Police Verification',
    POLICE_RECORD: 'Police Record Verification',
    PAN: 'PAN Verification',
    EMPLOYMENT: 'Employment Verification',
    DOCUMENT: 'Document Verification',
    DOCUMENT_FORGERY: 'Document Authenticity Verification',
  }[type];
  return builtInLabel || check.checkType?.label || `${type.replaceAll('_', ' ')} Verification`;
};

const resultRows = (check, candidateFullName) => {
  const data = resultData(check);
  const fieldsByType = {
    IDENTITY: [{ key: 'aadhaarNumber', label: 'Aadhar Card Number' }],
    ADDRESS: [
      { key: 'currentAddress', label: 'Current Address' },
      { key: 'permanentAddress', label: 'Permanent Address' },
    ],
    ADDRESS_PHYSICAL: [
      { key: 'currentAddress', label: 'Physical Address Visited' },
      { key: 'permanentAddress', label: 'Visit Findings' },
    ],
    UAN: [
      { key: 'uanNumber', label: 'UAN Number' },
      { key: 'uan', label: 'UAN Number' },
    ],
    PAN: [
      { key: 'panNumber', label: 'PAN Number' },
      { key: 'pan', label: 'PAN Number' },
    ],
    GAP: [
      { key: 'gapFrom', label: 'Gap From' },
      { key: 'gapTo', label: 'Gap To' },
      { key: 'gapReason', label: 'Gap Reason' },
    ],
    REFERENCE: [
      { key: 'candidateName', aliases: ['candidateFullName', 'fullName'], label: 'Candidate Name' },
      { key: 'companyName', aliases: ['organization'], label: 'Company Name' },
      {
        key: 'reportingManagerDesignation',
        aliases: ['managerDesignation', 'designation'],
        label: "Reporting Manager's Designation",
      },
      { key: 'refereeName', label: 'Referee Name' },
      { key: 'relationship', label: 'Relationship' },
      { key: 'contact', label: 'Reference Contact' },
    ],
    CV: [
      { key: 'candidateName', label: 'Candidate Name on CV' },
      { key: 'cvReference', label: 'CV Reference' },
    ],
    SOCIAL_MEDIA: [
      { key: 'platform', label: 'Social Media Platform' },
      { key: 'profileUrl', label: 'Profile URL' },
    ],
    CIBIL: [
      { key: 'creditScore', label: 'CIBIL Score' },
      { key: 'score', label: 'CIBIL Score' },
      { key: 'reportDate', label: 'Report Date' },
    ],
    TWENTY_SIX_AS: [
      { key: 'assessmentYear', label: 'Assessment Year' },
      { key: 'taxStatus', label: 'Tax Status' },
      { key: 'totalIncome', label: 'Total Income' },
    ],
    POLICE: [
      { key: 'policeStation', label: 'Police Station' },
      { key: 'policeReportNumber', label: 'Police Report Number' },
      { key: 'verificationStatus', label: 'Police Verification Status' },
      { key: 'remarks', label: 'Police Remarks' },
    ],
    POLICE_RECORD: [
      { key: 'policeStation', label: 'Police Station' },
      { key: 'policeReportNumber', label: 'Police Report Number' },
      { key: 'verificationStatus', label: 'Police Record Status' },
    ],
    DOCUMENT: [
      { key: 'documentName', label: 'Document Name' },
      { key: 'documentType', label: 'Document Type' },
      { key: 'documentNumber', label: 'Document Number' },
    ],
    DOCUMENT_FORGERY: [
      { key: 'documentName', label: 'Document Name' },
      { key: 'documentType', label: 'Document Type' },
      { key: 'documentNumber', label: 'Document Number' },
    ],
    EDUCATION: [{ key: 'documentName', label: 'Document Name' }],
    COURT: [
      { key: 'civilProceedings', label: 'Civil Proceedings' },
      { key: 'criminalProceedings', label: 'Criminal Proceedings' },
    ],
  };
  const fields = fieldsByType[check.type] || [];
  const reportData =
    check.type === 'REFERENCE'
      ? { ...data, candidateName: candidateFullName || data.candidateName }
      : data;
  const rows =
    check.type === 'PAN' || check.type === 'UAN'
      ? firstAvailableField(reportData, fields)
      : rowsForFields(reportData, fields);
  const mapUrl = ['ADDRESS', 'ADDRESS_PHYSICAL'].includes(check.type)
    ? googleMapsHref(data.googleMapsUrl)
    : null;
  if (mapUrl) rows.push(['Google Maps', 'View Location', mapUrl]);
  rows.push(...commonRows(data, check));
  return rows;
};

const drawStructuredEntries = async (
  doc,
  check,
  companyName,
  logo,
  candidateFullName,
  attachmentsPerPage,
) => {
  const data = resultData(check);
  const entries = structuredEntriesFor(check);
  if (!entries.length) return false;

  for (const [index, entry] of entries.entries()) {
    const fields =
      check.type === 'EMPLOYMENT'
        ? [
            { key: 'companyName', label: 'Name of Company' },
            { key: 'deputedCompany', label: 'Deputed Company' },
            { key: 'companyCountry', label: 'Company Country' },
            { key: 'companyAddress', label: 'Company Address' },
            { key: 'companyLocation', label: 'Company Location' },
            {
              key: 'employeeName',
              aliases: ['candidateName', 'candidateFullName', 'fullName'],
              label: 'Employee Name',
            },
            { key: 'employeeId', label: 'Employee ID' },
            { key: 'employmentType', label: 'Employment Type' },
            { key: 'designation', label: 'Designation' },
            { key: 'department', label: 'Department' },
            { key: 'totalExperience', label: 'Total Experience' },
            {
              key: 'dateOfJoining',
              aliases: ['periodFrom', 'startDate'],
              label: 'Period of Employment - Start Date',
            },
            {
              key: 'lastWorkingDate',
              aliases: ['periodTo', 'endDate'],
              label: 'Period of Employment - End Date',
            },
            { key: 'currentlyWorking', label: 'Currently Working' },
            { key: 'compensation', aliases: ['remuneration', 'salary'], label: 'Remuneration' },
            { key: 'jobDescription', label: 'Job Description' },
            {
              key: 'rmName',
              aliases: ['reportingManager', 'reportingManagerName', 'reportingManagerFullName'],
              label: "Reporting Manager's Name",
            },
            { key: 'rmDesignation', label: "Reporting Manager's Designation" },
            {
              key: 'rmPhone',
              aliases: ['reportingManagerPhone'],
              label: "Reporting Manager's Contact Number",
            },
            {
              key: 'rmEmail',
              aliases: ['reportingManagerEmail'],
              label: "Reporting Manager's Email ID",
            },
            { key: 'rmEmployeeId', label: "Reporting Manager's Employee ID" },
            { key: 'reasonForLeaving', label: 'Reason For Leaving' },
            {
              key: 'recommendToHire',
              aliases: ['recommendedToHire', 'rehireEligible'],
              label: 'Recommend To Hire',
            },
            { key: 'integrityIssues', label: 'Integrity Issues' },
            { key: 'exitFormalitiesCompleted', label: 'Exit Formalities Completed' },
            { key: 'exitFormalitiesPendingFrom', label: 'Exit Formalities Pending From' },
            { key: 'rehireIneligibleReason', label: 'Reason Ineligible for Rehire' },
            { key: 'employerHrName', label: 'HR Name' },
            { key: 'employerHrDesignation', label: 'HR Designation' },
            { key: 'employerHrEmail', label: 'HR Email ID' },
            { key: 'employerHrPhone', label: 'HR Contact Number' },
            { key: 'additionalHrComments', label: 'Additional HR Comments' },
            { key: 'registeredInMCA', label: 'Registered In MCA' },
            { key: 'listedOnline', label: 'Listed Online' },
            { key: 'domainName', label: 'Domain Name' },
            { key: 'familyOwnedBusiness', label: 'Family Owned Business' },
            { key: 'documentType', label: 'Document Type' },
            { key: 'verifierDesignation', label: 'Verifier Designation' },
            { key: 'verifierName', label: 'Verifier Name' },
            { key: 'verifierEmail', aliases: ['verifiedByEmail'], label: 'Verifier Email' },
            { key: 'verifierPhone', label: 'Verifier Contact Number' },
            { key: 'source', label: 'Source' },
            { key: 'requestedDate', label: 'Requested Date' },
            { key: 'completedDate', label: 'Completed Date' },
            { key: 'comments', label: 'Comments' },
          ]
        : [
            {
              key: 'courseType',
              aliases: ['educationType', 'qualification'],
              label: 'Course Type',
            },
            { key: 'courseName', label: 'Course Name' },
            { key: 'institute', aliases: ['institution', 'institutionName'], label: 'Institute' },
            { key: 'specialization', label: 'Specialization' },
            { key: 'attendanceType', label: 'Attendance Type' },
            {
              key: 'boardOrUniversity',
              aliases: ['university', 'universityName'],
              label: 'University',
            },
            {
              key: 'candidateName',
              aliases: ['candidateFullName', 'fullName'],
              label: 'Full Name',
            },
            {
              key: 'registrationNumber',
              aliases: ['registrationNo'],
              label: 'Registration Number',
            },
            {
              key: 'finalScore',
              aliases: ['finalResult', 'score', 'percentage', 'gradeOrPercentage'],
              label: 'Final Score',
            },
            { key: 'courseStartDate', aliases: ['startDate'], label: 'Course Start Date' },
            { key: 'courseEndDate', aliases: ['endDate'], label: 'Course End Date' },
            { key: 'yearOfPassing', label: 'Year Of Passing' },
          ];
    const reportEntry = {
      candidateFullName,
      ...data,
      ...entry,
      requestedDate:
        entry.requestedDate ??
        data.requestedDate ??
        check.requestedDate ??
        reportDate(check.startedAt),
      completedDate:
        entry.completedDate ??
        data.completedDate ??
        check.completedDate ??
        reportDate(check.completedAt),
    };
    const entryDocuments =
      check.type === 'EMPLOYMENT'
        ? (check.documents || []).filter(
            (document) =>
              (Boolean(entry.id) && document.employmentEntryId === entry.id) ||
              (!document.employmentEntryId && entries.length === 1),
          )
        : [];
    const entryRows = rowsForFields(reportEntry, fields);
    if (check.type === 'EMPLOYMENT') {
      entryRows.push([
        'Uploaded Documents',
        entryDocuments.length ? `${entryDocuments.length} attached` : 'None uploaded',
      ]);
    }
    const verificationRows = commonRows(reportEntry, check);
    const rows = [...entryRows, ...verificationRows];

    const entryTypeLabel = check.type === 'EMPLOYMENT' ? 'Employment' : 'Education';
    const sectionTitle =
      entries.length > 1 ? `${entryTypeLabel} ${index + 1}` : `${entryTypeLabel} Verification`;
    const showEntryNumber = entries.length > 1;
    const drawEntryHeader = (continued = false) => {
      if (showEntryNumber || continued) {
        doc
          .fillColor(colorsFor(doc).navy)
          .font('Helvetica-Bold')
          .fontSize(11)
          .text(`${sectionTitle}${continued ? ' (continued)' : ''}`, PAGE_LEFT, doc.y);
        doc.y += 16;
      }
      drawHeaderRow(doc, ['DETAILS', 'FINDINGS'], [245, 254]);
    };
    const headerHeight = (showEntryNumber ? 16 : 0) + 24;
    const firstRow = rows[0];
    const firstRowHeight = measureRowHeight(doc, firstRow[0], firstRow[1]);
    ensureSpace(doc, headerHeight + firstRowHeight, companyName, logo);
    drawEntryHeader();

    const startContinuationPage = () => {
      drawFooter(doc, companyName);
      doc.addPage();
      drawPageChrome(doc, logo);
      drawEntryHeader(true);
    };
    const drawRows = (rowsToDraw) => {
      rowsToDraw.forEach(([label, value]) => {
        const rowHeight = measureRowHeight(doc, label, value);
        if (doc.y + rowHeight > CONTENT_BOTTOM) startContinuationPage();
        drawRow(doc, label, value, {
          labelWidth: 245,
          ...(label === 'Status' ? { status: value } : {}),
        });
      });
    };
    drawRows(entryRows);
    const verificationHeight = verificationRows.reduce(
      (height, [label, value]) => height + measureRowHeight(doc, label, value),
      0,
    );
    if (doc.y + verificationHeight > CONTENT_BOTTOM) startContinuationPage();
    drawRows(verificationRows);
    doc.y += 12;
    if (check.type === 'EMPLOYMENT' && entryDocuments.length) {
      const documentsTitle =
        entries.length > 1 ? `Employment ${index + 1} documents` : 'Employment documents';
      await drawAttachmentsInline(
        doc,
        { ...check, documents: entryDocuments },
        companyName,
        logo,
        attachmentsPerPage,
        documentsTitle,
      );
    }
  }
  return true;
};

/**
 * Places every attachment preview below its check details. One-per-page
 * uses full-width previews. Two-per-page pairs pages within multi-page
 * files, keeps their odd trailing page at half width, and pairs adjacent
 * single-page files; a standalone single-page file uses full width.
 */
const attachmentTitle = (attachment, index, check) => {
  const documentType = String(attachment.documentType || '').trim();
  const checkLabel =
    check.type === 'ADDRESS_PHYSICAL'
      ? 'Address'
      : summaryCheckLabel(check).replace(/\s+Verification(?:\s+\([^)]*\))?$/i, '');
  const rawType =
    check.type === 'EMPLOYMENT' && (!documentType || documentType.toLowerCase() === 'other')
      ? 'Employment'
      : documentType.toLowerCase() === 'other'
        ? checkLabel || check.type
        : documentType || String(attachment.fileName || 'Attachment').replace(/\.[^.]+$/, '');
  const typeLabel = String(rawType)
    .replace(/[_-]+/g, ' ')
    .trim()
    .split(/\s+/)
    .map((word) => `${word.charAt(0).toUpperCase()}${word.slice(1).toLowerCase()}`)
    .join(' ');
  return `Document ${index + 1} - ${typeLabel || 'Attachment'}`;
};

const drawAttachmentsInline = async (
  doc,
  check,
  companyName,
  logo,
  attachmentsPerPage,
  sectionTitle = 'Documents',
) => {
  const documents = check.documents || [];
  const contentHeight = CONTENT_BOTTOM - CONTENT_TOP;
  const contentAboveAttachments = doc.y - CONTENT_TOP;
  if (
    documents.length &&
    (attachmentsPerPage === 1 ||
      documents.length > 1 ||
      contentAboveAttachments > contentHeight / 2)
  ) {
    drawFooter(doc, companyName);
    doc.addPage();
    drawPageChrome(doc, logo);
  }

  const imageDocuments = [];
  const nonImageDocuments = [];

  for (const [index, attachment] of documents.entries()) {
    const title = attachmentTitle(attachment, index, check);
    const isPdf =
      attachment.mimeType === 'application/pdf' ||
      /\.pdf$/i.test(String(attachment.fileName || ''));
    if (isPdf) {
      const asset = await readAsset(attachment.fileUrl);
      if (!asset) {
        nonImageDocuments.push({ title, fileName: attachment.fileName });
        continue;
      }
      try {
        const pages = await renderPdfPages(asset);
        if (pages.length) imageDocuments.push({ pages, title });
      } catch (_error) {
        nonImageDocuments.push({ title, fileName: attachment.fileName });
      }
      continue;
    }
    if (!String(attachment.mimeType || '').startsWith('image/')) {
      nonImageDocuments.push({ title, fileName: attachment.fileName });
      continue;
    }
    const asset = await readAsset(attachment.fileUrl);
    if (asset) imageDocuments.push({ pages: [await normalizeImage(asset)], title });
    else nonImageDocuments.push({ title, fileName: attachment.fileName });
  }

  let documentsHeadingPage = null;
  const drawDocumentsHeading = () => {
    if (documentsHeadingPage === doc.page) return;
    doc.y += 6;
    const y = doc.y;
    doc
      .fillColor(colorsFor(doc).navy)
      .rect(PAGE_LEFT, y + 1, 3, 12)
      .fill();
    doc
      .fillColor(colorsFor(doc).navy)
      .font('Helvetica-Bold')
      .fontSize(10)
      .text(sectionTitle, PAGE_LEFT + 8, y, { width: PAGE_WIDTH - 8 });
    doc.y = y + 20;
    documentsHeadingPage = doc.page;
  };

  if (nonImageDocuments.length) {
    ensureSpace(doc, 20 + 13 * nonImageDocuments.length + 6, companyName, logo);
    drawDocumentsHeading();
    doc.fillColor(colorsFor(doc).muted).font('Helvetica').fontSize(9);
    nonImageDocuments.forEach(({ title, fileName }) => {
      const fileLabel =
        check.type === 'EMPLOYMENT' || !fileName ? '' : ` (${fileName})`;
      doc.text(`${title}${fileLabel} (available from the case workspace)`, PAGE_LEFT, doc.y);
      doc.y += 13;
    });
  }

  if (!imageDocuments.length) return;

  const MIN_USABLE = 180;
  const startFreshPage = () => {
    drawFooter(doc, companyName);
    doc.addPage();
    drawPageChrome(doc, logo);
  };
  const preparePreviewPage = () => {
    if (CONTENT_BOTTOM - doc.y - 6 < MIN_USABLE + 20) {
      startFreshPage();
    }
    drawDocumentsHeading();
    return CONTENT_BOTTOM - doc.y - 6;
  };

  const previewPages = [];
  if (attachmentsPerPage === 1) {
    imageDocuments.forEach(({ pages, title }) => {
      pages.forEach((asset) =>
        previewPages.push({ previews: [{ asset, title }], fullWidth: true }),
      );
    });
  } else {
    for (let index = 0; index < imageDocuments.length;) {
      const current = imageDocuments[index];
      const next = imageDocuments[index + 1];
      if (current.pages.length === 1 && next?.pages.length === 1) {
        previewPages.push({
          previews: [
            { asset: current.pages[0], title: current.title },
            { asset: next.pages[0], title: next.title },
          ],
          fullWidth: false,
        });
        index += 2;
        continue;
      }

      for (let pageIndex = 0; pageIndex < current.pages.length; pageIndex += 2) {
        const pagePreviews = [{ asset: current.pages[pageIndex], title: current.title }];
        if (current.pages[pageIndex + 1]) {
          pagePreviews.push({ asset: current.pages[pageIndex + 1], title: current.title });
        }
        previewPages.push({ previews: pagePreviews, fullWidth: current.pages.length === 1 });
      }
      index += 1;
    }
  }

  const gap = 12;
  for (let pageIndex = 0; pageIndex < previewPages.length; pageIndex += 1) {
    if (pageIndex > 0) startFreshPage();
    const avail = preparePreviewPage();
    doc.y += 4;
    const rowY = doc.y;
    const { previews: pageAssets, fullWidth: isFullWidth } = previewPages[pageIndex];
    const cellGap = pageAssets.length > 1 ? gap : 0;
    const cellWidth = isFullWidth ? PAGE_WIDTH : (PAGE_WIDTH - cellGap) / 2;

    for (let slot = 0; slot < pageAssets.length; slot += 1) {
      const x = PAGE_LEFT + slot * (cellWidth + cellGap);
      doc
        .fillColor(colorsFor(doc).body)
        .font('Helvetica-Bold')
        .fontSize(8.5)
        .text(pageAssets[slot].title, x, rowY, {
          width: cellWidth,
          height: 12,
          align: 'center',
          lineBreak: false,
          ellipsis: true,
        });
      try {
        doc.image(pageAssets[slot].asset, x, rowY + 16, {
          fit: [cellWidth, avail - 20],
          align: 'center',
          valign: 'top',
        });
      } catch (_error) {
        doc
          .fillColor(colorsFor(doc).muted)
          .font('Helvetica')
          .fontSize(8)
          .text('Attachment preview unavailable', x, rowY + 16, {
            width: cellWidth,
            align: 'center',
          });
      }
    }
    doc.y = CONTENT_BOTTOM;
  }
};

/* ================================================================== */
/*  Report generation                                                   */
/* ================================================================== */

async function buildReport(item) {
  const company = item.client?.company;
  const client = item.client;
  const attachmentsPerPage = client?.reportAttachmentsPerPage ?? 2;
  if (attachmentsPerPage !== 1 && attachmentsPerPage !== 2) {
    throw new Error(`Unsupported attachments-per-page setting: ${attachmentsPerPage}`);
  }
  const showCompanyBranding = client?.reportShowCompanyBranding !== false;
  const showClientBranding = client?.reportShowClientBranding === true;
  const companyName = company?.name || 'Background Verification Provider';
  const clientName = client?.name || 'Client';
  const reportBrandName =
    [
      ...(showCompanyBranding ? [companyName] : []),
      ...(showClientBranding ? [clientName] : []),
    ].join(' | ') || companyName;
  const portalName = 'Hireverify Brainhunt Ventures';
  const companyCode = company?.shortCode || 'BGV';
  const candidate = item.candidate || {};
  const candidateFullName =
    candidate.fullName ||
    [candidate.firstName, candidate.middleName, candidate.lastName]
      .filter(Boolean)
      .join(' ')
      .trim();
  const doc = new PDFDocument({ size: 'A4', margin: 48, autoFirstPage: false });
  doc._root.data.PageLayout = 'OneColumn';
  doc.reportColors = reportColors(company?.primaryColor);
  const logoAssets = await Promise.all([
    showCompanyBranding ? readAsset(company?.logoUrl) : null,
    showClientBranding ? readAsset(client?.logoUrl) : null,
  ]);
  const logos = (await Promise.all(logoAssets.map(normalizeLogo))).filter(Boolean);
  const logo = logos.length ? logos : null;
  const checks = orderedChecks(item.checks || []);
  const verificationStatus = overallVerificationStatus(checks, item.overallResult);

  /* ---------------------------- Page 1: cover + summary ---------------------------- */

  doc.addPage();
  drawPageChrome(doc, logo);

  // Company name band
  doc.fillColor(colorsFor(doc).navy).rect(PAGE_LEFT, doc.y, PAGE_WIDTH, 54).fill();
  const brandFontSize = reportBrandName.length > 48 ? 12 : reportBrandName.length > 32 ? 15 : 18;
  doc
    .fillColor('#FFFFFF')
    .font('Helvetica-Bold')
    .fontSize(brandFontSize)
    .text(reportBrandName.toUpperCase(), PAGE_LEFT + 10, doc.y + 13, {
      width: PAGE_WIDTH - 20,
      align: 'center',
    });
  doc
    .font('Helvetica')
    .fontSize(10)
    .text('Background Verification Final Report', PAGE_LEFT + 10, doc.y, {
      width: PAGE_WIDTH - 20,
      align: 'center',
    });
  doc.y += 18;

  drawBand(doc, 'CANDIDATE VERIFICATION INFORMATION');
  drawFullRow(doc, 'NAME OF CANDIDATE', candidateFullName || '-');
  drawPairedRow(
    doc,
    { label: 'GENDER', value: candidate.gender || '-' },
    { label: 'DATE OF BIRTH', value: reportDate(candidate.dateOfBirth) || '-' },
  );
  drawPairedRow(
    doc,
    { label: 'DATE INITIATED', value: reportDate(item.initiatedAt) || '-' },
    { label: 'DATE OF COMPLETION', value: reportDate(item.completedAt) || '-' },
  );
  drawPairedRow(
    doc,
    { label: `${companyCode} REF NO`, value: item.caseNumber },
    { label: 'CLIENT REF NO', value: item.clientReference || '-' },
  );
  // drawPairedRow(doc, { label: 'CLIENT', value: clientName }, { label: 'SUBCLIENT', value: item.subclient?.name || '-' });
  drawPairedRow(
    doc,
    { label: 'ENTITY / PACKAGE', value: item.packageName || '-' },
    { label: 'VERIFICATION STATUS', value: verificationStatus, status: verificationStatus },
  );
  doc.y += 10;

  // Classification legend
  drawBand(doc, 'CLASSIFICATION OF REPORT STATUS');
  const classification = [
    ['MAJOR DISCREPANCY', COLORS.red],
    ['MINOR DISCREPANCY', COLORS.amber],
    ['UNABLE TO VERIFY', COLORS.gray],
    ['CLEAR', COLORS.green],
  ];
  const legendWidth = PAGE_WIDTH / classification.length;
  const legendY = doc.y;
  classification.forEach(([label, color], index) => {
    doc
      .fillColor(color)
      .rect(PAGE_LEFT + index * legendWidth, legendY, legendWidth, 30)
      .fill();
    doc
      .fillColor('#FFFFFF')
      .font('Helvetica-Bold')
      .fontSize(8.5)
      .text(label, PAGE_LEFT + index * legendWidth + 4, legendY + 10, {
        width: legendWidth - 8,
        align: 'center',
      });
  });
  doc.y = legendY + 30 + 10;

  // Executive summary — real 3-column table with header row, not the
  // old fake 2-column pairing.
  drawBand(doc, 'EXECUTIVE SUMMARY');
  const summaryWidths = [195, 205, 99]; // sums to 499; balanced for long names and concise details
  drawHeaderRow(doc, ['TYPE OF CHECK', 'BRIEF DETAILS', 'STATUS'], summaryWidths);
  checks.forEach((check) => {
    const detail = summaryDetail(check);
    const status = checkStatus(check);
    const label = summaryCheckLabel(check);
    doc.font('Helvetica-Bold').fontSize(8.5);
    const labelHeight = doc.heightOfString(String(label), { width: summaryWidths[0] - 12 });
    doc.font('Helvetica').fontSize(8.5);
    const detailHeight = doc.heightOfString(String(detail), { width: summaryWidths[1] - 16 });
    const height = Math.max(25, labelHeight + 8, detailHeight + 8);

    if (doc.y + height > CONTENT_BOTTOM) {
      drawFooter(doc, reportBrandName);
      doc.addPage();
      drawPageChrome(doc, logo);
      drawBand(doc, 'EXECUTIVE SUMMARY');
      drawHeaderRow(doc, ['TYPE OF CHECK', 'BRIEF DETAILS', 'STATUS'], summaryWidths);
    }

    const y = doc.y;
    let x = PAGE_LEFT;
    doc.fillColor(colorsFor(doc).labelBg).rect(x, y, summaryWidths[0], height).fill();
    doc
      .fillColor(colorsFor(doc).valueBg)
      .rect(x + summaryWidths[0], y, summaryWidths[1], height)
      .fill();
    doc
      .fillColor(statusColor(status))
      .rect(x + summaryWidths[0] + summaryWidths[1], y, summaryWidths[2], height)
      .fill();
    doc.strokeColor(colorsFor(doc).border).rect(PAGE_LEFT, y, PAGE_WIDTH, height).stroke();

    doc
      .fillColor(colorsFor(doc).navy)
      .font('Helvetica-Bold')
      .fontSize(8.5)
      .text(label, x + 6, y + 6, { width: summaryWidths[0] - 12 });
    doc
      .fillColor(colorsFor(doc).body)
      .font('Helvetica')
      .fontSize(8.5)
      .text(String(detail), x + summaryWidths[0] + 8, y + 6, { width: summaryWidths[1] - 16 });
    doc
      .fillColor('#FFFFFF')
      .font('Helvetica-Bold')
      .fontSize(8.5)
      .text(reportStatus(status), x + summaryWidths[0] + summaryWidths[1], y + 6, {
        width: summaryWidths[2],
        align: 'center',
      });

    doc.y = y + height;
  });

  drawFooter(doc, reportBrandName);

  /* ---------------------------- One page per selected check ---------------------------- */

  for (const check of checks) {
    doc.addPage();
    drawPageChrome(doc, logo);
    drawBand(doc, `${summaryCheckLabel(check).toUpperCase()}`);

    const renderedStructured =
      check.type === 'EMPLOYMENT' || check.type === 'EDUCATION'
        ? await drawStructuredEntries(
            doc,
            check,
            reportBrandName,
            logo,
            candidateFullName,
            attachmentsPerPage,
          )
        : false;
    if (!renderedStructured) {
      const rows = resultRows(check, candidateFullName);
      ensureSpace(doc, 24 + Math.min(400, 30 + rows.length * 27), reportBrandName, logo);
      drawHeaderRow(doc, ['DETAILS', 'FINDINGS'], [245, 254]);
      rows.forEach(([label, value, linkUrl]) =>
        drawRow(doc, label, value, {
          labelWidth: 245,
          ...(label === 'Status' ? { status: value } : {}),
          ...(linkUrl ? { linkUrl } : {}),
        }),
      );
    }
    const hasSingleEmploymentEntry =
      check.type === 'EMPLOYMENT' &&
      renderedStructured &&
      structuredEntriesFor(check).length === 1;
    const unassignedDocuments =
      check.type === 'EMPLOYMENT' && renderedStructured
        ? (check.documents || []).filter(
            (document) => !document.employmentEntryId && !hasSingleEmploymentEntry,
          )
        : check.documents || [];
    await drawAttachmentsInline(
      doc,
      { ...check, documents: unassignedDocuments },
      reportBrandName,
      logo,
      attachmentsPerPage,
      'Documents',
    );
    drawFooter(doc, reportBrandName);
  }

  /* ---------------------------- Final completion page ---------------------------- */

  const stamp = showCompanyBranding
    ? await normalizeImage(await readAsset(company?.stampUrl))
    : null;
  doc.addPage();
  drawPageChrome(doc, stamp ? null : logo);
  if (stamp) {
    try {
      doc.image(stamp, 475, 35, { fit: [72, 72], align: 'right' });
    } catch (_error) {
      /* keep text completion mark */
    }
  }
  drawBand(doc, 'FINAL DECLARATION');
  doc.y += 12;
  const declColors = colorsFor(doc);
  const boxTop = doc.y;
  const boxHeight = 102;
  doc.fillColor('#F0FDF5').roundedRect(PAGE_LEFT, boxTop, PAGE_WIDTH, boxHeight, 6).fill();
  doc
    .strokeColor('#BBF0CE')
    .lineWidth(1)
    .roundedRect(PAGE_LEFT, boxTop, PAGE_WIDTH, boxHeight, 6)
    .stroke();
  doc.save().strokeColor(COLORS.green).lineWidth(5).lineCap('round').lineJoin('round');
  doc
    .moveTo(PAGE_LEFT + 232, boxTop + 39)
    .lineTo(PAGE_LEFT + 242, boxTop + 49)
    .lineTo(PAGE_LEFT + 268, boxTop + 23)
    .stroke();
  doc.restore();
  doc
    .fillColor(COLORS.green)
    .font('Helvetica-Bold')
    .fontSize(15)
    .text('VERIFICATION COMPLETE', PAGE_LEFT, boxTop + 67, {
      width: PAGE_WIDTH,
      align: 'center',
      lineBreak: false,
    });
  doc
    .fillColor(declColors.body)
    .font('Helvetica')
    .fontSize(9)
    .text(
      `All checks have been successfully completed  \u00B7  Report Date: ${reportDate(item.completedAt) || reportDate(new Date())}`,
      PAGE_LEFT,
      boxTop + 91,
      { width: PAGE_WIDTH, align: 'center' },
    );
  doc.y = boxTop + boxHeight + 20;

  doc
    .fillColor(declColors.navy)
    .font('Helvetica-Bold')
    .fontSize(12)
    .text('IMPORTANT DISCLAIMER', PAGE_LEFT, doc.y);
  doc.y += 18;
  const disclaimerParagraphs = [
    `This report has been prepared by ${portalName} based on the information and documents provided by the candidate and verified through available official sources, third-party databases, and field verification wherever applicable. The verification provider has exercised due diligence; however, the information is subject to limitations in accuracy, completeness, and availability of records at the time of verification.`,
    `This report is intended to serve as a supporting document from ${portalName} to assist the client in making hiring or engagement decisions regarding the candidate. The verification provider does not guarantee or certify the character, integrity, or future conduct of the individual. Where the report indicates \u201CNo Record Found,\u201D it signifies that no adverse information was available in the databases accessed during the verification process and should not be construed as confirmation of a clean background.`,
    `The verification has been conducted by ${portalName} strictly within the defined scope and lawful data sources. Any checks not included within the agreed scope have not been performed. The information contained in this report is confidential and intended solely for the use of the client who requested the verification. Any reproduction, distribution, or unauthorized use of this report is strictly prohibited. The verification provider and ${portalName} shall not be held liable for any direct or indirect losses, damages, or consequences arising from decisions made based on this report. All decisions, including hiring or engagement, remain solely at the discretion and responsibility of the client.`,
  ];
  doc.font('Helvetica').fontSize(8.5);
  const paragraphHeights = disclaimerParagraphs.map((paragraph) =>
    doc.heightOfString(paragraph, { width: PAGE_WIDTH - 28, lineGap: 3 }),
  );
  const disclaimerBoxHeight = paragraphHeights.reduce((sum, height) => sum + height + 12, 0) + 12;
  const disclaimerTop = doc.y;
  doc
    .fillColor('#FEF9EC')
    .roundedRect(PAGE_LEFT, disclaimerTop, PAGE_WIDTH, disclaimerBoxHeight, 6)
    .fill();
  doc
    .strokeColor('#F2D9A0')
    .lineWidth(1)
    .roundedRect(PAGE_LEFT, disclaimerTop, PAGE_WIDTH, disclaimerBoxHeight, 6)
    .stroke();
  let textY = disclaimerTop + 12;
  doc.font('Helvetica').fontSize(8.5).fillColor('#8A6210');
  disclaimerParagraphs.forEach((paragraph, index) => {
    doc.text(paragraph, PAGE_LEFT + 14, textY, { width: PAGE_WIDTH - 28, lineGap: 3 });
    textY += paragraphHeights[index] + 12;
  });
  doc.y = disclaimerTop + disclaimerBoxHeight + 30;
  doc
    .fillColor(declColors.muted)
    .font('Helvetica-Bold')
    .fontSize(9)
    .text('\u00B7 YOUR DIGITAL PARTNER', PAGE_LEFT, doc.y, {
      width: PAGE_WIDTH,
      align: 'center',
      characterSpacing: 1,
    });
  doc.y += 18;
  doc
    .fillColor(declColors.navy)
    .font('Helvetica-Bold')
    .fontSize(32)
    .text('THANK YOU', PAGE_LEFT, doc.y, {
      width: PAGE_WIDTH,
      align: 'center',
      characterSpacing: 3,
    });
  drawFooter(doc, reportBrandName);

  return doc;
}

module.exports = {
  buildReport,
  getOverallVerificationStatus: (checks, fallback) =>
    overallVerificationStatus(orderedChecks(checks || []), fallback),
};
