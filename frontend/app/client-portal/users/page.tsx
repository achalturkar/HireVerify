'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from 'react';
import { Loader2, UserPlus, Users } from 'lucide-react';
import { useAuth } from '@/src/auth/AuthProvider';
import {
  deleteClientPortalUser,
  hasPortalPermission,
  inviteClientPortalUser,
  listClientPortalUsers,
  updateClientPortalUser,
} from '@/src/lib/api/client-portal';
import type {
  ClientPortalAccountMethod,
  ClientPortalPermission,
  ClientPortalUser,
} from '@/src/types/client';

const fieldClass =
  'mt-1.5 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-sm text-[var(--foreground)] outline-none focus:border-[var(--primary)]';

const permissionOptions: {
  key: ClientPortalPermission;
  label: string;
  description: string;
  requires?: ClientPortalPermission;
}[] = [
  {
    key: 'clientportal.cases.view',
    label: 'View case progress',
    description: 'View BGV case status and outcomes.',
  },
  {
    key: 'clientportal.invoices.view',
    label: 'View invoices',
    description: 'View invoices and payment status.',
  },
  {
    key: 'clientportal.reports.view',
    label: 'View reports',
    description: 'View completed report listings.',
  },
  {
    key: 'clientportal.reports.download',
    label: 'Download reports',
    description: 'Download completed report PDFs.',
    requires: 'clientportal.reports.view',
  },
  {
    key: 'clientportal.candidates.view',
    label: 'View candidates',
    description: 'View candidate names and contact details.',
  },
  {
    key: 'clientportal.candidates.pdf.download',
    label: 'Download candidate PDFs',
    description: 'Download candidate profiles and document registers.',
    requires: 'clientportal.candidates.view',
  },
  {
    key: 'clientportal.candidates.create',
    label: 'Create candidates',
    description: 'Add candidate records.',
    requires: 'clientportal.candidates.view',
  },
  {
    key: 'clientportal.candidates.update',
    label: 'Update candidates',
    description: 'Edit candidate contact details.',
    requires: 'clientportal.candidates.view',
  },
  {
    key: 'clientportal.candidates.invite',
    label: 'Invite candidates',
    description: 'Send candidates a secure portal invitation.',
    requires: 'clientportal.candidates.view',
  },
  {
    key: 'clientportal.candidates.portal.manage',
    label: 'Manage candidate portal access',
    description: 'Lock and unlock candidate portal links.',
    requires: 'clientportal.candidates.view',
  },
  {
    key: 'clientportal.subclients.view',
    label: 'View subclients',
    description: 'View subclients and their configured checks.',
  },
  {
    key: 'clientportal.subclients.manage',
    label: 'Manage subclients',
    description: 'Add and update subclients.',
    requires: 'clientportal.subclients.view',
  },
  {
    key: 'clientportal.users.manage',
    label: 'Manage team users',
    description: 'Invite portal users and delegate your own permissions.',
  },
];

const permissionDependents: Partial<
  Record<ClientPortalPermission, ClientPortalPermission[]>
> = {
  'clientportal.reports.view': ['clientportal.reports.download'],
  'clientportal.candidates.view': [
    'clientportal.candidates.pdf.download',
    'clientportal.candidates.create',
    'clientportal.candidates.update',
    'clientportal.candidates.invite',
    'clientportal.candidates.portal.manage',
  ],
  'clientportal.subclients.view': ['clientportal.subclients.manage'],
};

function togglePermission(
  current: ClientPortalPermission[],
  permission: ClientPortalPermission,
  available: ClientPortalPermission[],
): ClientPortalPermission[] {
  if (current.includes(permission)) {
    const removed = new Set([
      permission,
      ...(permissionDependents[permission] || []),
    ]);
    return current.filter((item) => !removed.has(item));
  }

  const option = permissionOptions.find((item) => item.key === permission);
  const next = [...current, permission];
  if (option?.requires && available.includes(option.requires))
    next.push(option.requires);
  return [...new Set(next)];
}

export default function PortalUsersPage() {
  const { accessToken, permissions, user } = useAuth();
  const isCompanyAdmin = user?.role.isCompanyAdmin ?? false;
  const canManageUsers = hasPortalPermission(
    permissions,
    'clientportal.users.manage',
    isCompanyAdmin,
  );
  const [users, setUsers] = useState<ClientPortalUser[]>([]);
  const [inviteFormOpen, setInviteFormOpen] = useState(false);
  const [selectedPermissions, setSelectedPermissions] = useState<
    ClientPortalPermission[]
  >([]);
  const [accountMethod, setAccountMethod] =
    useState<ClientPortalAccountMethod>('INVITATION');
  const [password, setPassword] = useState('');
  const [passwordConfirm, setPasswordConfirm] = useState('');
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [editingPermissions, setEditingPermissions] = useState<
    ClientPortalPermission[]
  >([]);
  const [editingPassword, setEditingPassword] = useState('');
  const [editingPasswordConfirm, setEditingPasswordConfirm] = useState('');
  const [userActionId, setUserActionId] = useState<string | null>(null);
  const [draft, setDraft] = useState({
    firstName: '',
    lastName: '',
    email: '',
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const availablePermissions = useMemo(
    () =>
      permissionOptions
        .map(({ key }) => key)
        .filter((permission) => permissions.includes(permission)),
    [permissions],
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setUsers(await listClientPortalUsers(accessToken));
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Could not load client portal users.',
      );
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const createUser = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (selectedPermissions.length === 0) {
      setError('Select at least one permission for this team member.');
      return;
    }
    if (
      accountMethod === 'PASSWORD' &&
      (password.length < 8 ||
        password.length > 128 ||
        password !== passwordConfirm)
    ) {
      setError(
        password !== passwordConfirm
          ? 'Passwords do not match.'
          : 'Password must be between 8 and 128 characters.',
      );
      return;
    }
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      await inviteClientPortalUser(
        {
          firstName: draft.firstName.trim(),
          lastName: draft.lastName.trim(),
          email: draft.email.trim(),
          permissions: selectedPermissions,
          accountMethod,
          ...(accountMethod === 'PASSWORD' ? { password } : {}),
        },
        accessToken,
      );
      setDraft({ firstName: '', lastName: '', email: '' });
      setSelectedPermissions([]);
      setPassword('');
      setPasswordConfirm('');
      setInviteFormOpen(false);
      setMessage(
        accountMethod === 'INVITATION'
          ? 'Invitation sent. The user can set their password using the email link.'
          : 'Team member added with the password you set.',
      );
      await load();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : 'Could not invite this user.',
      );
    } finally {
      setSaving(false);
    }
  };

  const closeInviteForm = () => {
    setInviteFormOpen(false);
    setDraft({ firstName: '', lastName: '', email: '' });
    setSelectedPermissions([]);
    setPassword('');
    setPasswordConfirm('');
    setError(null);
  };

  const startEditingUser = (portalUser: ClientPortalUser) => {
    setEditingUserId(portalUser.id);
    setEditingPermissions(
      portalUser.permissions.filter((permission) =>
        availablePermissions.includes(permission),
      ),
    );
    setEditingPassword('');
    setEditingPasswordConfirm('');
    setError(null);
    setMessage(null);
  };

  const saveUserChanges = async (portalUser: ClientPortalUser) => {
    if (editingPermissions.length === 0) {
      setError('Select at least one permission for this team member.');
      return;
    }
    if (
      editingPassword &&
      (editingPassword.length < 8 ||
        editingPassword.length > 128 ||
        editingPassword !== editingPasswordConfirm)
    ) {
      setError(
        editingPassword !== editingPasswordConfirm
          ? 'Passwords do not match.'
          : 'Password must be between 8 and 128 characters.',
      );
      return;
    }

    setUserActionId(portalUser.id);
    setError(null);
    setMessage(null);
    try {
      const updated = await updateClientPortalUser(
        portalUser.id,
        {
          permissions: editingPermissions,
          ...(editingPassword ? { password: editingPassword } : {}),
        },
        accessToken,
      );
      setUsers((current) =>
        current.map((item) => (item.id === updated.id ? updated : item)),
      );
      setEditingUserId(null);
      setMessage('Team member updated.');
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Could not update this team member.',
      );
    } finally {
      setUserActionId(null);
    }
  };

  const toggleUserStatus = async (portalUser: ClientPortalUser) => {
    setUserActionId(portalUser.id);
    setError(null);
    setMessage(null);
    try {
      const updated = await updateClientPortalUser(
        portalUser.id,
        { status: portalUser.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE' },
        accessToken,
      );
      setUsers((current) =>
        current.map((item) => (item.id === updated.id ? updated : item)),
      );
      setMessage(
        updated.status === 'ACTIVE'
          ? 'Team member activated.'
          : 'Team member deactivated.',
      );
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Could not update this team member status.',
      );
    } finally {
      setUserActionId(null);
    }
  };

  const removeUser = async (portalUser: ClientPortalUser) => {
    if (
      !window.confirm(
        `Delete ${portalUser.firstName} ${portalUser.lastName} from this client portal?`,
      )
    ) {
      return;
    }
    setUserActionId(portalUser.id);
    setError(null);
    setMessage(null);
    try {
      await deleteClientPortalUser(portalUser.id, accessToken);
      setUsers((current) =>
        current.filter((item) => item.id !== portalUser.id),
      );
      setMessage('Team member deleted.');
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Could not delete this team member.',
      );
    } finally {
      setUserActionId(null);
    }
  };

  if (!canManageUsers) {
    return (
      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6">
        <h1 className="text-xl font-semibold">Add Team</h1>
        <p className="mt-2 text-sm text-[var(--muted)]">
          Your portal role does not include permission to manage users.
        </p>
      </section>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <header>
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--primary)]">
          Client workspace
        </p>
        <h1 className="mt-1 text-2xl font-semibold">Add Team</h1>
        <p className="mt-1 text-sm text-[var(--muted)]">
          Invite colleagues and give them some or all of the permissions
          available to your account.
        </p>
      </header>

      {error && (
        <p
          role="alert"
          className="rounded-lg border border-rose-500/25 bg-rose-500/10 px-4 py-3 text-sm text-rose-700"
        >
          {error}
        </p>
      )}
      {message && (
        <p
          role="status"
          className="rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-700"
        >
          {message}
        </p>
      )}

      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold">
              <UserPlus size={18} className="text-[var(--primary)]" />
              {inviteFormOpen ? 'Invite a user' : 'Team access'}
            </h2>
            {!inviteFormOpen && (
              <p className="mt-1 text-sm text-[var(--muted)]">
                Add a colleague to this client portal.
              </p>
            )}
          </div>
          {!inviteFormOpen ? (
            <button
              type="button"
              onClick={() => {
                setError(null);
                setInviteFormOpen(true);
              }}
              className="inline-flex items-center gap-2 rounded-lg bg-[var(--primary)] px-4 py-2.5 text-sm font-semibold text-[var(--primary-foreground)]"
            >
              <UserPlus size={16} />
              Add team member
            </button>
          ) : (
            <button
              type="button"
              onClick={closeInviteForm}
              disabled={saving}
              className="rounded-lg border border-[var(--border)] px-3 py-2 text-sm font-medium disabled:opacity-50"
            >
              Cancel
            </button>
          )}
        </div>
        {inviteFormOpen && (
          <form
            className="mt-4 grid gap-4 sm:grid-cols-2"
            onSubmit={createUser}
          >
            <label className="text-sm font-medium">
              First name
              <input
                required
                maxLength={100}
                autoComplete="given-name"
                className={fieldClass}
                value={draft.firstName}
                onChange={(event) =>
                  setDraft({ ...draft, firstName: event.target.value })
                }
              />
            </label>
            <label className="text-sm font-medium">
              Last name
              <input
                required
                maxLength={100}
                autoComplete="family-name"
                className={fieldClass}
                value={draft.lastName}
                onChange={(event) =>
                  setDraft({ ...draft, lastName: event.target.value })
                }
              />
            </label>
            <label className="text-sm font-medium">
              Work email
              <input
                required
                type="email"
                autoComplete="email"
                className={fieldClass}
                value={draft.email}
                onChange={(event) =>
                  setDraft({ ...draft, email: event.target.value })
                }
              />
            </label>
            <label className="text-sm font-medium">
              Password setup
              <select
                className={fieldClass}
                value={accountMethod}
                onChange={(event) =>
                  setAccountMethod(
                    event.target.value as ClientPortalAccountMethod,
                  )
                }
              >
                <option value="INVITATION">Email password setup link</option>
                <option value="PASSWORD">Set password manually</option>
              </select>
            </label>
            {accountMethod === 'PASSWORD' && (
              <>
                <label className="text-sm font-medium">
                  Set password
                  <input
                    required
                    type="password"
                    minLength={8}
                    maxLength={128}
                    autoComplete="new-password"
                    className={fieldClass}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                  />
                </label>
                <label className="text-sm font-medium">
                  Confirm password
                  <input
                    required
                    type="password"
                    minLength={8}
                    maxLength={128}
                    autoComplete="new-password"
                    className={fieldClass}
                    value={passwordConfirm}
                    onChange={(event) => setPasswordConfirm(event.target.value)}
                  />
                </label>
              </>
            )}
            <fieldset className="sm:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <legend className="text-sm font-medium">
                  Permissions for this team member
                </legend>
                <button
                  type="button"
                  onClick={() => setSelectedPermissions(availablePermissions)}
                  className="text-xs font-semibold text-[var(--primary)]"
                >
                  Select all I can assign
                </button>
              </div>
              <p className="mt-1 text-xs text-[var(--muted)]">
                You can assign any subset of your own permissions, but cannot
                grant permissions you don’t have.
              </p>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {permissionOptions
                  .filter(({ key }) => availablePermissions.includes(key))
                  .map((option) => (
                    <label
                      key={option.key}
                      className="flex cursor-pointer items-start gap-2 rounded-lg border border-[var(--border)] p-3 text-sm"
                    >
                      <input
                        type="checkbox"
                        checked={selectedPermissions.includes(option.key)}
                        onChange={() =>
                          setSelectedPermissions((current) =>
                            togglePermission(
                              current,
                              option.key,
                              availablePermissions,
                            ),
                          )
                        }
                        className="mt-0.5 accent-[var(--primary)]"
                      />
                      <span>
                        <span className="block font-medium">
                          {option.label}
                        </span>
                        <span className="mt-0.5 block text-xs text-[var(--muted)]">
                          {option.description}
                        </span>
                      </span>
                    </label>
                  ))}
              </div>
            </fieldset>
            <div className="sm:col-span-2">
              <button
                type="submit"
                disabled={saving || selectedPermissions.length === 0}
                className="inline-flex items-center gap-2 rounded-lg bg-[var(--primary)] px-4 py-2.5 text-sm font-semibold text-[var(--primary-foreground)] disabled:opacity-60"
              >
                {saving ? (
                  <Loader2 size={16} className="animate-spin" />
                ) : (
                  <UserPlus size={16} />
                )}
                {accountMethod === 'INVITATION'
                  ? 'Send invitation'
                  : 'Create team member'}
              </button>
            </div>
          </form>
        )}
      </section>

      <section className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
        <div className="flex items-center gap-2 border-b border-[var(--border)] px-5 py-4">
          <Users size={18} className="text-[var(--primary)]" />
          <h2 className="font-semibold">Portal users</h2>
          <span className="text-sm text-[var(--muted)]">({users.length})</span>
        </div>
        {loading ? (
          <div className="flex items-center gap-2 p-5 text-sm text-[var(--muted)]">
            <Loader2 size={16} className="animate-spin" />
            Loading users...
          </div>
        ) : users.length === 0 ? (
          <p className="p-5 text-sm text-[var(--muted)]">
            No portal users found.
          </p>
        ) : (
          <div className="divide-y divide-[var(--border)]">
            {users.map((portalUser) => (
              <article key={portalUser.id} className="px-5 py-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="text-sm font-medium">
                      {portalUser.firstName} {portalUser.lastName}
                      {portalUser.id === user?.id && (
                        <span className="ml-2 text-xs text-[var(--muted)]">
                          (you)
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-[var(--muted)]">
                      {portalUser.email}
                    </p>
                    <p className="mt-1 text-xs text-[var(--muted)]">
                      {portalUser.permissions.length} permission
                      {portalUser.permissions.length === 1 ? '' : 's'}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                        portalUser.status === 'ACTIVE'
                          ? 'bg-emerald-500/10 text-emerald-700'
                          : 'bg-slate-500/10 text-slate-600'
                      }`}
                    >
                      {portalUser.status === 'ACTIVE' ? 'Active' : 'Inactive'}
                    </span>
                    {portalUser.id !== user?.id && (
                      <>
                        <button
                          type="button"
                          disabled={userActionId !== null}
                          onClick={() =>
                            editingUserId === portalUser.id
                              ? setEditingUserId(null)
                              : startEditingUser(portalUser)
                          }
                          className="rounded-lg border border-[var(--border)] px-3 py-2 text-xs font-medium disabled:opacity-50"
                        >
                          {editingUserId === portalUser.id
                            ? 'Cancel edit'
                            : 'Edit'}
                        </button>
                        <button
                          type="button"
                          disabled={userActionId !== null}
                          onClick={() => void toggleUserStatus(portalUser)}
                          className="rounded-lg border border-[var(--border)] px-3 py-2 text-xs font-medium disabled:opacity-50"
                        >
                          {portalUser.status === 'ACTIVE'
                            ? 'Deactivate'
                            : 'Activate'}
                        </button>
                        <button
                          type="button"
                          disabled={userActionId !== null}
                          onClick={() => void removeUser(portalUser)}
                          className="rounded-lg border border-rose-500/30 px-3 py-2 text-xs font-medium text-rose-700 disabled:opacity-50"
                        >
                          Delete
                        </button>
                      </>
                    )}
                  </div>
                </div>
                {editingUserId === portalUser.id && (
                  <div className="mt-4 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/40 p-4">
                    <h3 className="text-sm font-semibold">
                      Edit permissions and password
                    </h3>
                    <p className="mt-1 text-xs text-[var(--muted)]">
                      Only permissions you have can be assigned. Leave the
                      password blank to keep the current password.
                    </p>
                    {portalUser.permissions.some(
                      (permission) =>
                        !availablePermissions.includes(permission),
                    ) && (
                      <p className="mt-2 text-xs text-amber-700">
                        This account has permissions you do not have. Saving
                        will remove those permissions.
                      </p>
                    )}
                    <div className="mt-3 grid gap-2 sm:grid-cols-2">
                      {permissionOptions
                        .filter(({ key }) => availablePermissions.includes(key))
                        .map((option) => (
                          <label
                            key={option.key}
                            className="flex cursor-pointer items-start gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3 text-sm"
                          >
                            <input
                              type="checkbox"
                              checked={editingPermissions.includes(option.key)}
                              onChange={() =>
                                setEditingPermissions((current) =>
                                  togglePermission(
                                    current,
                                    option.key,
                                    availablePermissions,
                                  ),
                                )
                              }
                              className="mt-0.5 accent-[var(--primary)]"
                            />
                            <span>
                              <span className="block font-medium">
                                {option.label}
                              </span>
                              <span className="mt-0.5 block text-xs text-[var(--muted)]">
                                {option.description}
                              </span>
                            </span>
                          </label>
                        ))}
                    </div>
                    <div className="mt-4 grid gap-3 sm:grid-cols-2">
                      <label className="text-sm font-medium">
                        Set a new password (optional)
                        <input
                          type="password"
                          minLength={8}
                          maxLength={128}
                          autoComplete="new-password"
                          className={fieldClass}
                          value={editingPassword}
                          onChange={(event) =>
                            setEditingPassword(event.target.value)
                          }
                        />
                      </label>
                      <label className="text-sm font-medium">
                        Confirm new password
                        <input
                          type="password"
                          minLength={8}
                          maxLength={128}
                          autoComplete="new-password"
                          className={fieldClass}
                          value={editingPasswordConfirm}
                          onChange={(event) =>
                            setEditingPasswordConfirm(event.target.value)
                          }
                        />
                      </label>
                    </div>
                    <button
                      type="button"
                      disabled={
                        userActionId !== null || editingPermissions.length === 0
                      }
                      onClick={() => void saveUserChanges(portalUser)}
                      className="mt-4 inline-flex items-center gap-2 rounded-lg bg-[var(--primary)] px-4 py-2.5 text-sm font-semibold text-[var(--primary-foreground)] disabled:opacity-60"
                    >
                      {userActionId === portalUser.id && (
                        <Loader2 size={15} className="animate-spin" />
                      )}
                      Save changes
                    </button>
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
