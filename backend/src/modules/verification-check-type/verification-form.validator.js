'use strict';

const Joi = require('joi');

const params = Joi.object({
  id: Joi.string()
    .pattern(/^[A-Z][A-Z0-9_]{1,59}$/)
    .required(),
  templateId: Joi.string().uuid(),
});

const definition = Joi.object().unknown(true).required();
const createValidator = {
  params,
  body: Joi.object({
    code: Joi.string()
      .trim()
      .pattern(/^[A-Z][A-Z0-9_]{1,59}$/)
      .required(),
    name: Joi.string().trim().min(2).max(120).required(),
    description: Joi.string().trim().max(1000).allow('', null),
    definition,
  }).required(),
};
const draftValidator = {
  params,
  body: Joi.object({
    name: Joi.string().trim().min(2).max(120),
    description: Joi.string().trim().max(1000).allow('', null),
    definition: definition.required(),
  })
    .min(1)
    .required(),
};
const listValidator = { params, query: Joi.object({ includeDraft: Joi.string().valid('true', 'false') }) };
const publishValidator = { params };

module.exports = { createValidator, draftValidator, listValidator, publishValidator };
