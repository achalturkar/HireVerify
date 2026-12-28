'use strict';

const crypto = require('crypto');
const { prisma } = require('../../common/prisma');
const config = require('../../config');
const { hashPassword } = require('../../utils/password');
const { signResetToken } = require('../../utils/jwt');
const { sendMail, buildClientPortalInviteEmail } = require('../../utils/mailer');
const { invalidateUserAuthCache } = require('../../middleware/auth.middleware');
const authRepo = require('../auth/auth.repository');
const { NotFoundError, BadRequestError, ConflictError, ForbiddenError } = require('../../utils/errors');

const CLIENT_PERMISSIONS = [
  'clientportal.cases.view',
  'clientportal.invoices.view',
  'clientportal.reports.view',
  'clientportal.reports.download',
  'clientportal.candidates.view',
  'clientportal.candidates.pdf.download',
  'clientportal.candidates.create',
  'clientportal.candidates.update',
  'clientportal.candidates.invite',
  'clientportal.candidates.portal.manage',
  'clientportal.subclients.view',
  'clientportal.subclients.manage',
  'clientportal.users.manage',
];

const userDto = (user) => ({
  id: user.id,
  firstName: user.firstName,
  lastName: user.lastName,
  email: user.email,
  status: user.status,
  permissions: user.clientPermissions || [],
  roleId: user.clientPortalRoleId || null,
  mustChangePassword: user.mustChangePassword,
  lastLoginAt: user.lastLoginAt,
  createdAt: user.createdAt,
});

const assertClient = async (clientId, companyId, requireActive = false) => {
  const client = await prisma.client.findFirst({
    where: { id: clientId, companyId, isDeleted: false },
    include: { company: { select: { name: true, status: true, isDeleted: true } } },
  });
  if (!client) throw new NotFoundError('Client not found');
  if (
    requireActive &&
    (client.status !== 'ACTIVE' || client.company.status !== 'ACTIVE' || client.company.isDeleted)
  ) {
    throw new BadRequestError('Activate the client and company before inviting client users.');
  }
  return client;
};

const validatePermissions = (permissions, { allowEmpty = false } = {}) => {
  if (!Array.isArray(permissions) || (!allowEmpty && permissions.length === 0)) {
    throw new BadRequestError('Select at least one client portal permission.');
  }
  const invalid = permissions.find((permission) => !CLIENT_PERMISSIONS.includes(permission));
  if (invalid) throw new BadRequestError(`Unsupported client portal permission: ${invalid}`);
  const uniquePermissions = [...new Set(permissions)];
  if (
    (uniquePermissions.includes('clientportal.candidates.create') ||
      uniquePermissions.includes('clientportal.candidates.update') ||
      uniquePermissions.includes('clientportal.candidates.invite') ||
      uniquePermissions.includes('clientportal.candidates.portal.manage') ||
      uniquePermissions.includes('clientportal.candidates.pdf.download')) &&
    !uniquePermissions.includes('clientportal.candidates.view')
  ) {
    throw new BadRequestError(
      'Candidate create/update/invite/portal management access also requires view candidates permission.',
    );
  }
  if (
    uniquePermissions.includes('clientportal.subclients.manage') &&
    !uniquePermissions.includes('clientportal.subclients.view')
  ) {
    throw new BadRequestError(
      'Subclient management access also requires view subclients permission.',
    );
  }
  if (
    uniquePermissions.includes('clientportal.reports.download') &&
    !uniquePermissions.includes('clientportal.reports.view')
  ) {
    throw new BadRequestError(
      'Report download access also requires view completed reports permission.',
    );
  }
  return uniquePermissions;
};

const validateDelegatedPermissions = (permissions, actorPermissions) => {
  const delegatedPermissions = validatePermissions(permissions);
  if (delegatedPermissions.some((permission) => !actorPermissions.has(permission))) {
    throw new ForbiddenError('You cannot assign permissions that you do not have.');
  }
  return delegatedPermissions;
};

const listRoles = async ({ clientId, companyId }) => {
  const client = await assertClient(clientId, companyId);
  return Array.isArray(client.portalRolePresets) ? client.portalRolePresets : [];
};

const saveRole = async ({ clientId, companyId, roleId, payload }) => {
  const client = await assertClient(clientId, companyId);
  const roles = Array.isArray(client.portalRolePresets) ? client.portalRolePresets : [];
  const permissions = validatePermissions(payload.permissions);
  const name = String(payload.name || '').trim();
  if (!name || name.length > 100) throw new BadRequestError('Role name must be 1–100 characters.');
  const duplicate = roles.find(
    (role) => role.name.toLowerCase() === name.toLowerCase() && role.id !== roleId,
  );
  if (duplicate) throw new ConflictError('A client portal role with this name already exists.');

  const existing = roleId ? roles.find((role) => role.id === roleId) : null;
  if (roleId && !existing) throw new NotFoundError('Client portal role not found.');
  const role = {
    id: existing?.id || crypto.randomUUID(),
    name,
    description: String(payload.description || '').trim() || null,
    permissions,
  };
  const nextRoles = existing
    ? roles.map((item) => (item.id === roleId ? role : item))
    : [...roles, role];
  const assignedUsers = existing
    ? await prisma.user.findMany({
        where: { clientId, clientPortalRoleId: role.id, isDeleted: false },
        select: { id: true },
      })
    : [];
  await prisma.$transaction(async (tx) => {
    await tx.client.update({
      where: { id: clientId },
      data: { portalRolePresets: nextRoles },
    });
    if (existing) {
      await tx.user.updateMany({
        where: { clientId, clientPortalRoleId: role.id, isDeleted: false },
        data: { clientPermissions: permissions },
      });
    }
  });
  await Promise.all(assignedUsers.map(({ id }) => invalidateUserAuthCache(id)));
  return role;
};

const removeRole = async ({ clientId, companyId, roleId }) => {
  const client = await assertClient(clientId, companyId);
  const roles = Array.isArray(client.portalRolePresets) ? client.portalRolePresets : [];
  if (!roles.some((role) => role.id === roleId)) throw new NotFoundError('Client portal role not found.');
  const assigned = await prisma.user.count({
    where: { clientId, clientPortalRoleId: roleId, isDeleted: false },
  });
  if (assigned) {
    throw new ConflictError(`This role is assigned to ${assigned} portal user(s). Reassign them first.`);
  }
  await prisma.client.update({
    where: { id: clientId },
    data: { portalRolePresets: roles.filter((role) => role.id !== roleId) },
  });
};

const permissionsForRole = (client, roleId, fallbackPermissions) => {
  if (!roleId) return { roleId: null, permissions: validatePermissions(fallbackPermissions) };
  const role = (Array.isArray(client.portalRolePresets) ? client.portalRolePresets : []).find(
    (item) => item.id === roleId,
  );
  if (!role) throw new BadRequestError('Choose a valid client portal role.');
  return { roleId: role.id, permissions: validatePermissions(role.permissions) };
};

const list = async ({ clientId, companyId }) => {
  await assertClient(clientId, companyId);
  const users = await prisma.user.findMany({
    where: { clientId, companyId, isDeleted: false, role: { isClientUser: true } },
    orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
  });
  return users.map(userDto);
};

const invite = async ({ clientId, companyId, payload }) => {
  const client = await assertClient(clientId, companyId, true);
  const email = payload.email.trim().toLowerCase();
  const accountMethod = payload.accountMethod || 'INVITATION';
  const access = permissionsForRole(client, payload.roleId, payload.permissions);
  if (await prisma.user.findUnique({ where: { email }, select: { id: true } })) {
    throw new ConflictError('An account with this email already exists.');
  }

  const role = await prisma.role.findFirst({ where: { companyId: null, isClientUser: true } });
  if (!role)
    throw new BadRequestError(
      'Client portal access is not configured yet. Restart the backend after applying migrations.',
    );

  const initialPassword =
    accountMethod === 'PASSWORD' ? payload.password : crypto.randomBytes(48).toString('base64url');
  const passwordHash = await hashPassword(initialPassword);
  const user = await prisma.user.create({
    data: {
      companyId,
      clientId,
      roleId: role.id,
      clientPermissions: access.permissions,
      clientPortalRoleId: access.roleId,
      firstName: payload.firstName.trim(),
      lastName: payload.lastName.trim(),
      email,
      passwordHash,
      mustChangePassword: accountMethod === 'INVITATION',
      status: 'ACTIVE',
    },
  });

  if (accountMethod === 'PASSWORD') return userDto(user);

  const token = signResetToken({ sub: user.id, email: user.email });
  const resetUrl = `${config.frontendUrl.replace(/\/$/, '')}/reset-password?token=${encodeURIComponent(token)}`;
  try {
    const mail = buildClientPortalInviteEmail({
      name: `${user.firstName} ${user.lastName}`.trim(),
      clientName: client.name,
      resetUrl,
      expiresIn: config.jwt.resetExpiresIn,
    });
    await sendMail({ to: user.email, ...mail });
  } catch (error) {
    await prisma.user.delete({ where: { id: user.id } });
    throw error;
  }

  return userDto(user);
};

const update = async ({ clientId, companyId, userId, payload }) => {
  await assertClient(clientId, companyId);
  const existing = await prisma.user.findFirst({
    where: { id: userId, companyId, clientId, isDeleted: false, role: { isClientUser: true } },
  });
  if (!existing) throw new NotFoundError('Client portal user not found');

  const data = {};
  const passwordChanged = payload.password !== undefined && payload.password !== '';
  if (payload.firstName !== undefined) data.firstName = payload.firstName.trim();
  if (payload.lastName !== undefined) data.lastName = payload.lastName.trim();
  if (payload.email !== undefined) {
    const email = payload.email.trim().toLowerCase();
    if (email !== existing.email.toLowerCase()) {
      const conflictingUser = await prisma.user.findUnique({
        where: { email },
        select: { id: true },
      });
      if (conflictingUser && conflictingUser.id !== userId) {
        throw new ConflictError('An account with this email already exists.');
      }
      data.email = email;
    }
  }
  if (passwordChanged) {
    data.passwordHash = await hashPassword(payload.password);
    data.mustChangePassword = false;
  }
  if (payload.permissions !== undefined) {
    data.clientPermissions = validatePermissions(payload.permissions, { allowEmpty: true });
    data.clientPortalRoleId = null;
  }
  if (payload.roleId !== undefined) {
    const access = permissionsForRole(
      await assertClient(clientId, companyId),
      payload.roleId,
      payload.permissions,
    );
    data.clientPermissions = access.permissions;
    data.clientPortalRoleId = access.roleId;
  }
  if (payload.status !== undefined) data.status = payload.status;
  if (Object.keys(data).length === 0)
    throw new BadRequestError('No client portal user fields to update.');

  let user;
  try {
    user = await prisma.user.update({ where: { id: userId }, data });
  } catch (error) {
    if (error.code === 'P2002' && error.meta?.target?.includes('email')) {
      throw new ConflictError('An account with this email already exists.');
    }
    throw error;
  }
  if (passwordChanged || data.status === 'INACTIVE') {
    await authRepo.revokeAllUserRefreshTokens(userId);
  }
  await invalidateUserAuthCache(userId);
  return userDto(user);
};

const remove = async ({ clientId, companyId, userId }) => {
  await assertClient(clientId, companyId);
  const user = await prisma.user.findFirst({
    where: { id: userId, companyId, clientId, isDeleted: false, role: { isClientUser: true } },
    select: { id: true },
  });
  if (!user) throw new NotFoundError('Client portal user not found');
  await prisma.user.update({
    where: { id: userId },
    data: { isDeleted: true, deletedAt: new Date(), status: 'INACTIVE' },
  });
  await authRepo.revokeAllUserRefreshTokens(userId);
  await invalidateUserAuthCache(userId);
};

module.exports = {
  CLIENT_PERMISSIONS,
  validateDelegatedPermissions,
  list,
  listRoles,
  saveRole,
  removeRole,
  invite,
  update,
  remove,
};
