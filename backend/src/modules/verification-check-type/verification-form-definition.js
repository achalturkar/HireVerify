'use strict';

const { BadRequestError } = require('../../utils/errors');

const FIELD_TYPES = new Set([
  'text',
  'textarea',
  'email',
  'phone',
  'number',
  'date',
  'select',
  'checkbox',
  'gps',
]);
const FILE_TYPES = new Set(['PDF', 'DOC', 'DOCX', 'JPG', 'PNG']);
const KEY_PATTERN = /^[a-z][a-zA-Z0-9_]{0,59}$/;
const CODE_PATTERN = /^[A-Z][A-Z0-9_]{1,59}$/;

const assertObject = (value, message) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new BadRequestError(message);
  }
};

const validateCondition = (condition) => {
  if (condition === undefined) return;
  assertObject(condition, 'A form condition must be an object.');
  if (
    Object.keys(condition).some((key) => !['field', 'equals'].includes(key)) ||
    typeof condition.field !== 'string' ||
    !KEY_PATTERN.test(condition.field) ||
    !['string', 'number', 'boolean'].includes(typeof condition.equals)
  ) {
    throw new BadRequestError('A form condition is invalid.');
  }
};

const validateField = (field) => {
  assertObject(field, 'A form field must be an object.');
  if (
    Object.keys(field).some(
      (key) =>
        ![
          'key',
          'label',
          'type',
          'required',
          'enabled',
          'placeholder',
          'options',
          'visibleWhen',
        ].includes(key),
    ) ||
    typeof field.key !== 'string' ||
    !KEY_PATTERN.test(field.key) ||
    typeof field.label !== 'string' ||
    !field.label.trim() ||
    field.label.trim().length > 120 ||
    !FIELD_TYPES.has(field.type) ||
    typeof field.required !== 'boolean' ||
    (field.enabled !== undefined && typeof field.enabled !== 'boolean') ||
    (field.placeholder !== undefined &&
      (typeof field.placeholder !== 'string' || field.placeholder.length > 200))
  ) {
    throw new BadRequestError('A form field has invalid details.');
  }
  if (field.type === 'select') {
    if (
      !Array.isArray(field.options) ||
      field.options.length < 1 ||
      field.options.length > 50 ||
      field.options.some(
        (option) => typeof option !== 'string' || !option.trim() || option.length > 100,
      )
    ) {
      throw new BadRequestError(`Select field ${field.label} must have valid options.`);
    }
  } else if (field.options !== undefined) {
    throw new BadRequestError(`Options are only supported for select fields.`);
  }
  validateCondition(field.visibleWhen);
};

const validateDocument = (document) => {
  assertObject(document, 'A document requirement must be an object.');
  if (
    Object.keys(document).some(
      (key) =>
        ![
          'code',
          'label',
          'required',
          'enabled',
          'acceptedTypes',
          'maxFileSizeMb',
          'instructions',
          'visibleWhen',
        ].includes(key),
    ) ||
    typeof document.code !== 'string' ||
    !CODE_PATTERN.test(document.code) ||
    typeof document.label !== 'string' ||
    !document.label.trim() ||
    document.label.trim().length > 120 ||
    typeof document.required !== 'boolean' ||
    (document.enabled !== undefined && typeof document.enabled !== 'boolean') ||
    !Array.isArray(document.acceptedTypes) ||
    document.acceptedTypes.length < 1 ||
    document.acceptedTypes.length > FILE_TYPES.size ||
    document.acceptedTypes.some((type) => !FILE_TYPES.has(type)) ||
    new Set(document.acceptedTypes).size !== document.acceptedTypes.length ||
    (document.maxFileSizeMb !== undefined &&
      (!Number.isInteger(document.maxFileSizeMb) ||
        document.maxFileSizeMb < 1 ||
        document.maxFileSizeMb > 50)) ||
    (document.instructions !== undefined &&
      (typeof document.instructions !== 'string' || document.instructions.length > 500))
  ) {
    throw new BadRequestError('A document requirement has invalid details.');
  }
  validateCondition(document.visibleWhen);
};

const validateFormDefinition = (definition) => {
  assertObject(definition, 'The form definition must be an object.');
  if (
    Object.keys(definition).some((key) => !['description', 'sections'].includes(key)) ||
    (definition.description !== undefined &&
      (typeof definition.description !== 'string' || definition.description.length > 1000)) ||
    !Array.isArray(definition.sections) ||
    definition.sections.length < 1 ||
    definition.sections.length > 20
  ) {
    throw new BadRequestError('The form definition must contain 1 to 20 sections.');
  }
  const sectionIds = new Set();
  const allFieldKeys = new Set();
  const allDocumentCodes = new Set();
  for (const section of definition.sections) {
    assertObject(section, 'A form section must be an object.');
    if (
      Object.keys(section).some(
        (key) =>
          ![
            'id',
            'label',
            'enabled',
            'repeatable',
            'minItems',
            'maxItems',
            'fields',
            'documents',
          ].includes(key),
      ) ||
      typeof section.id !== 'string' ||
      !KEY_PATTERN.test(section.id) ||
      typeof section.label !== 'string' ||
      !section.label.trim() ||
      section.label.trim().length > 120 ||
      (section.enabled !== undefined && typeof section.enabled !== 'boolean') ||
      (section.repeatable !== undefined && typeof section.repeatable !== 'boolean') ||
      !Array.isArray(section.fields) ||
      section.fields.length > 100 ||
      (section.documents !== undefined &&
        (!Array.isArray(section.documents) || section.documents.length > 50))
    ) {
      throw new BadRequestError('A form section has invalid details.');
    }
    if (sectionIds.has(section.id)) throw new BadRequestError('Form section IDs must be unique.');
    sectionIds.add(section.id);
    if (section.repeatable) {
      const minimum = section.minItems ?? 0;
      const maximum = section.maxItems ?? 10;
      if (!Number.isInteger(minimum) || minimum < 0 || !Number.isInteger(maximum) || maximum < 1 || maximum > 50 || minimum > maximum) {
        throw new BadRequestError(`Repeatable section ${section.label} has invalid item limits.`);
      }
    } else if (section.minItems !== undefined || section.maxItems !== undefined) {
      throw new BadRequestError(`Item limits are only supported for repeatable sections.`);
    }
    const sectionFields = new Set();
    for (const field of section.fields) {
      validateField(field);
      if (sectionFields.has(field.key) || allFieldKeys.has(field.key)) {
        throw new BadRequestError('Form field keys must be unique.');
      }
      sectionFields.add(field.key);
      allFieldKeys.add(field.key);
    }
    const sectionDocuments = new Set();
    for (const document of section.documents || []) {
      validateDocument(document);
      if (sectionDocuments.has(document.code) || allDocumentCodes.has(document.code)) {
        throw new BadRequestError('Document requirement codes must be unique.');
      }
      sectionDocuments.add(document.code);
      allDocumentCodes.add(document.code);
    }
  }
  for (const section of definition.sections) {
    for (const field of section.fields) {
      if (field.visibleWhen && !allFieldKeys.has(field.visibleWhen.field)) {
        throw new BadRequestError(`Condition for ${field.label} references an unknown field.`);
      }
    }
    for (const document of section.documents || []) {
      if (document.visibleWhen && !allFieldKeys.has(document.visibleWhen.field)) {
        throw new BadRequestError(
          `Condition for ${document.label} references an unknown field.`,
        );
      }
    }
  }
  return definition;
};

module.exports = { validateFormDefinition };
