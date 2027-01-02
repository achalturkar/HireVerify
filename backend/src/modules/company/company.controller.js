'use strict';

const asyncHandler = require('../../utils/asyncHandler');
const { success, created } = require('../../utils/response');
const { parsePagination, buildMeta } = require('../../utils/pagination');
const { writeAudit } = require('../../utils/audit');
const XLSX = require('xlsx');
const service = require('./company.service');

const createCompany = asyncHandler(async (req, res) => {
  const result = await service.create({ payload: req.body, currentUser: req.user, req });
  await writeAudit({
    req,
    action: 'company.create',
    entity: 'Company',
    entityId: result.company.id,
    metadata: { name: result.company.name, adminUserId: result.admin.id },
  });
  return created(res, { message: 'Company created', data: result });
});

const getCompany = asyncHandler(async (req, res) => {
  const data = await service.getById({ id: req.params.id });
  return success(res, { message: 'Company', data });
});

const listCompanies = asyncHandler(async (req, res) => {
  const pagination = parsePagination(req.query);
  const { items, total } = await service.list({
    query: {
      ...pagination,
      companyId: req.user.role?.isSuperAdmin ? undefined : req.user.companyId,
      status: req.query.status,
      includeDeleted: req.query.includeDeleted,
    },
  });
  return success(res, {
    message: 'Companies',
    data: items,
    meta: buildMeta({ page: pagination.page, limit: pagination.limit, total }),
  });
});

const updateCompany = asyncHandler(async (req, res) => {
  const data = await service.update({ id: req.params.id, payload: req.body, req });
  await writeAudit({ req, action: 'company.update', entity: 'Company', entityId: req.params.id });
  return success(res, { message: 'Company updated', data });
});

const deleteCompany = asyncHandler(async (req, res) => {
  await service.remove({ id: req.params.id });
  await writeAudit({ req, action: 'company.delete', entity: 'Company', entityId: req.params.id });
  return success(res, { message: 'Company deleted (soft)' });
});

const suspendCompany = asyncHandler(async (req, res) => {
  const data = await service.suspend({ id: req.params.id });
  await writeAudit({ req, action: 'company.suspend', entity: 'Company', entityId: req.params.id });
  return success(res, { message: 'Company suspended', data });
});

const activateCompany = asyncHandler(async (req, res) => {
  const data = await service.activate({ id: req.params.id });
  await writeAudit({ req, action: 'company.activate', entity: 'Company', entityId: req.params.id });
  return success(res, { message: 'Company activated', data });
});

const getCompanyStats = asyncHandler(async (req, res) => {
  const data = await service.getStats({ id: req.params.id });
  return success(res, { message: 'Company stats', data });
});
const getClientCaseSummary = asyncHandler(async (req, res) => {
  const data = await service.getClientCaseSummary({
    id: req.params.id,
    addedFrom: req.query.addedFrom,
    addedTo: req.query.addedTo,
  });
  return success(res, { message: 'Client case summary', data });
});
const exportClientCaseSummary = asyncHandler(async (req, res) => {
  const data = await service.getClientCaseSummary({
    id: req.params.id,
    addedFrom: req.query.addedFrom,
    addedTo: req.query.addedTo,
  });
  const clientRows = data.clients.map((client) => ({
    Client: client.clientName,
    'Client Code': client.clientCode,
    Candidates: client.candidates,
    'Cases Proceeded': client.casesProceeded,
    'Cases In Progress': client.casesInProgress,
    'Cases Completed': client.casesCompleted,
    'Case Completion %': client.casesProceeded
      ? `${Math.round((client.casesCompleted / client.casesProceeded) * 100)}%`
      : '0%',
    'Checks Completed': client.checksCompleted,
    'Total Checks': client.checksTotal,
    'Check Completion %': client.checksTotal
      ? `${Math.round((client.checksCompleted / client.checksTotal) * 100)}%`
      : '0%',
  }));
  clientRows.push({
    Client: 'TOTAL',
    'Client Code': '',
    Candidates: data.totals.candidates,
    'Cases Proceeded': data.totals.casesProceeded,
    'Cases In Progress': data.totals.casesInProgress,
    'Cases Completed': data.totals.casesCompleted,
    'Case Completion %': data.totals.casesProceeded
      ? `${Math.round((data.totals.casesCompleted / data.totals.casesProceeded) * 100)}%`
      : '0%',
    'Checks Completed': data.totals.checksCompleted,
    'Total Checks': data.totals.checksTotal,
    'Check Completion %': data.totals.checksTotal
      ? `${Math.round((data.totals.checksCompleted / data.totals.checksTotal) * 100)}%`
      : '0%',
  });
  const workbook = XLSX.utils.book_new();
  const clientSheet = XLSX.utils.json_to_sheet(clientRows);
  clientSheet['!cols'] = [
    { wch: 32 },
    { wch: 18 },
    { wch: 14 },
    { wch: 18 },
    { wch: 18 },
    { wch: 18 },
    { wch: 18 },
    { wch: 18 },
    { wch: 14 },
    { wch: 18 },
  ];
  clientSheet['!autofilter'] = { ref: clientSheet['!ref'] };
  XLSX.utils.book_append_sheet(workbook, clientSheet, 'Client Summary');
  const file = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
  res.setHeader(
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  );
  res.setHeader('Content-Disposition', 'attachment; filename="client-wise-case-summary.xlsx"');
  res.send(file);
});
const getCompanyAnalytics = asyncHandler(async (req, res) => {
  const data = await service.getAnalytics({
    id: req.user.companyId,
    period: req.query.period,
    year: req.query.year,
    allYears: req.query.allYears === 'true',
  });
  return success(res, { message: 'Company analytics', data });
});

const getCompanyDetails = asyncHandler(async (req, res) => {
  const data = await service.getDetails({ id: req.params.id });
  return success(res, { message: 'Company details', data });
});

module.exports = {
  createCompany,
  getCompany,
  listCompanies,
  updateCompany,
  deleteCompany,
  suspendCompany,
  activateCompany,
  getCompanyStats,
  getClientCaseSummary,
  exportClientCaseSummary,
  getCompanyAnalytics,
  getCompanyDetails,
};
