'use strict';

const Joi = require('joi');

const idParamValidator = { params: Joi.object({ id: Joi.string().uuid().required() }) };
const listValidator = { query: Joi.object({ includeInactive: Joi.boolean().default(false) }) };
const createValidator = {
  body: Joi.object({
    name: Joi.string().trim().min(2).max(100).required(),
    hrName: Joi.string().trim().max(150).allow('', null),
    contactEmail: Joi.string().trim().email().max(255).allow('', null),
    designation: Joi.string().trim().max(150).allow('', null),
  }).required(),
};
const updateValidator = {
  params: Joi.object({ id: Joi.string().uuid().required() }),
  body: Joi.object({
    name: Joi.string().trim().min(2).max(100),
    hrName: Joi.string().trim().max(150).allow('', null),
    contactEmail: Joi.string().trim().email().max(255).allow('', null),
    designation: Joi.string().trim().max(150).allow('', null),
    isActive: Joi.boolean(),
  })
    .min(1)
    .required(),
};

module.exports = { idParamValidator, listValidator, createValidator, updateValidator };
