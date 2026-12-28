'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import {
  Bell,
  Building2,
  CheckCheck,
  ChevronLeft,
  FileCheck2,
  FileText,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Mail,
  Menu,
  MessageSquareText,
  Phone,
  Receipt,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '@/src/auth/AuthProvider';
import { ClientPortalBrandProvider } from '@/src/auth/ClientPortalBrandContext';
import { listClients } from '@/src/lib/api/clients';
import { ThemeToggle } from '@/src/components/layout/theme-toggle';
import BrandMark from '@/src/components/ui/BrandMark';
import {
  getClientPortalScope,
  getPortalNotifications,
  hasPortalPermission,
  setClientPortalScope,
  type PortalNotification,
} from '@/src/lib/api/client-portal';
import { resolveLogoUrl } from '@/src/lib/logo';
import type { Client, ClientPortalPermission } from '@/src/types/client';

const sections: {
  id: string;
  label: string;
  icon: typeof Users;
  permission?: ClientPortalPermission;
}[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  {
    id: 'subclients',
    label: 'Subclients',
    icon: Building2,
    permission: 'clientportal.subclients.view',
  },
  {
    id: 'candidates',
    label: 'Candidates',
    icon: Users,
    permission: 'clientportal.candidates.view',
  },
  { id: 'cases', label: 'BGV cases', icon: FileCheck2, permission: 'clientportal.cases.view' },
  { id: 'reports', label: 'Reports', icon: FileText, permission: 'clientportal.reports.view' },
  { id: 'invoices', label: 'Invoices', icon: Receipt, permission: 'clientportal.invoices.view' },
  { id: 'requests', label: 'My requests', icon: MessageSquareText },
];

function Brand({
  src,
  name,
  fallback,
  collapsed = false,
}: {
  src: string | null | undefined;
  name: string;
  fallback: ReactNode;
  collapsed?: boolean;
}) {
  const logoUrl = resolveLogoUrl(src);
  return (
    <div className={`flex min-w-0 items-center ${collapsed ? 'justify-center' : 'gap-2.5'}`}>
      {logoUrl ? (
        <Image
          src={logoUrl}
          alt={`${name} logo`}
          width={34}
          height={34}
          unoptimized
          className="h-8 w-8 shrink-0 rounded-lg border border-[var(--border)] bg-white object-contain p-0.5"
        />
      ) : (
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--primary)]/10 text-[var(--primary)]">
          {fallback}
        </span>
      )}
      {!collapsed && (
        <span className="truncate text-[12px] font-semibold text-[var(--foreground)]">{name}</span>
      )}
    </div>
  );
}

export default function ClientPortalLayout({ children }: { children: ReactNode }) {
  const { user, loading, permissions, logout, accessToken } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const isCompanyAdmin = user?.role.isCompanyAdmin ?? false;
  const [availableClients, setAvailableClients] = useState<Client[]>([]);
  const [selectedClient, setSelectedClient] = useState<Client | null>(null);
  const [clientScopeLoading, setClientScopeLoading] = useState(true);
  const [clientScopeError, setClientScopeError] = useState<string | null>(null);
  const client = isCompanyAdmin ? selectedClient : user?.client;
  const company = user?.company;
  const notificationScope = client?.id || user?.client?.id || '';
  const notificationReadKey = `hireverify-client-portal-read-${notificationScope || 'unknown'}`;
  const [notifications, setNotifications] = useState<PortalNotification[]>([]);
  const [readNotificationIds, setReadNotificationIds] = useState<string[]>([]);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notificationError, setNotificationError] = useState<string | null>(null);
  const notificationsRef = useRef<HTMLDivElement>(null);
  const links = sections.filter(
    (item) =>
      !item.permission ||
      hasPortalPermission(permissions, item.permission, isCompanyAdmin) ||
      (item.id === 'subclients' &&
        hasPortalPermission(permissions, 'clientportal.subclients.manage', isCompanyAdmin)),
  );
  const section = pathname.split('/')[2] || 'dashboard';
  const canManagePortalUsers = hasPortalPermission(
    permissions,
    'clientportal.users.manage',
    isCompanyAdmin,
  );
  const configuredColor = client?.primaryColor || company?.primaryColor || '#3FDCC0';
  const primaryColor = /^#[0-9a-f]{3}(?:[0-9a-f]{3})?$/i.test(configuredColor)
    ? configuredColor
    : '#3FDCC0';
  const normalizedColor =
    primaryColor.length === 4
      ? primaryColor
          .slice(1)
          .split('')
          .map((part) => part + part)
          .join('')
      : primaryColor.slice(1);
  const [red, green, blue] = [0, 2, 4].map((offset) =>
    parseInt(normalizedColor.slice(offset, offset + 2), 16),
  );
  const primaryForeground =
    0.299 * red + 0.587 * green + 0.114 * blue > 150 ? '#0B0F26' : '#FFFFFF';
  const activeLabel = pathname.includes('/candidates/')
    ? 'Candidate details'
    : pathname.includes('/cases/')
      ? 'Case details'
      : section === 'account'
        ? 'Account settings'
        : section === 'users'
          ? 'Add Team'
          : sections.find((item) => item.id === section)?.label || 'Client workspace';

  useEffect(() => {
    if (!isCompanyAdmin) return;
    let active = true;
    const loadClients = async () => {
      try {
        const firstPage = await listClients(
          { page: 1, limit: 200, status: 'ACTIVE', sortBy: 'name', sortOrder: 'asc' },
          accessToken,
        );
        const allClients = firstPage.items.filter((item) => !item.parentClientId);
        for (let page = 2; page <= firstPage.meta.totalPages; page += 1) {
          const result = await listClients(
            { page, limit: 200, status: 'ACTIVE', sortBy: 'name', sortOrder: 'asc' },
            accessToken,
          );
          allClients.push(...result.items.filter((item) => !item.parentClientId));
        }
        if (!active) return;
        setAvailableClients(allClients);
        const savedId = getClientPortalScope();
        const nextClient = allClients.find((item) => item.id === savedId) || allClients[0] || null;
        setSelectedClient(nextClient);
        setClientPortalScope(nextClient?.id || null);
      } catch (error) {
        if (active)
          setClientScopeError(
            error instanceof Error ? error.message : 'Could not load clients for portal access.',
          );
      } finally {
        if (active) setClientScopeLoading(false);
      }
    };
    void loadClients();
    return () => {
      active = false;
    };
  }, [accessToken, isCompanyAdmin]);

  useEffect(() => {
    if (!notificationScope || !accessToken || (!user?.role.isClientUser && !isCompanyAdmin)) return;
    let active = true;
    const task = Promise.resolve().then(() => {
      const stored = window.localStorage.getItem(notificationReadKey);
      if (active) setReadNotificationIds(stored ? stored.split(',').filter(Boolean) : []);
    });
    return () => {
      active = false;
      void task;
    };
  }, [
    accessToken,
    isCompanyAdmin,
    notificationReadKey,
    notificationScope,
    user?.role.isClientUser,
  ]);

  useEffect(() => {
    if (!notificationScope || !accessToken || (!user?.role.isClientUser && !isCompanyAdmin)) return;
    let active = true;
    const loadNotifications = async () => {
      try {
        const result = await getPortalNotifications(accessToken);
        if (active) {
          setNotifications(result);
          setNotificationError(null);
        }
      } catch (error) {
        if (active)
          setNotificationError(
            error instanceof Error ? error.message : 'Could not load notifications.',
          );
      }
    };
    void loadNotifications();
    const timer = window.setInterval(() => {
      void loadNotifications();
    }, 60_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [accessToken, isCompanyAdmin, notificationScope, user?.role.isClientUser]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (notificationsRef.current && !notificationsRef.current.contains(event.target as Node))
        setNotificationsOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const unreadCount = notifications.filter((item) => !readNotificationIds.includes(item.id)).length;
  const markNotificationRead = (id: string) => {
    const next = [...new Set([...readNotificationIds, id])];
    setReadNotificationIds(next);
    window.localStorage.setItem(notificationReadKey, next.join(','));
  };
  const markAllNotificationsRead = () => {
    const next = notifications.map((item) => item.id);
    setReadNotificationIds(next);
    window.localStorage.setItem(notificationReadKey, next.join(','));
  };

  if (loading || (!user?.role.isClientUser && !isCompanyAdmin))
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-[var(--muted)]">
        Loading client portal…
      </div>
    );
  if (isCompanyAdmin && clientScopeLoading)
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-[var(--muted)]">
        Loading company clients…
      </div>
    );
  if (isCompanyAdmin && !selectedClient)
    return (
      <div className="mx-auto flex min-h-screen max-w-lg flex-col items-center justify-center gap-3 px-6 text-center">
        <Building2 size={28} className="text-[var(--muted)]" />
        <h1 className="text-lg font-semibold">Client portal unavailable</h1>
        <p className="text-sm text-[var(--muted)]">
          {clientScopeError || 'No active clients are available in your company.'}
        </p>
        <Link
          href="/company/dashboard"
          className="text-sm font-semibold text-[var(--primary)] hover:underline"
        >
          Return to company dashboard
        </Link>
      </div>
    );

  const sidebar = (
    <div className="client-portal-sidebar flex h-full flex-col bg-gradient-to-b from-blue-50 via-cyan-50 to-emerald-50 dark:from-[#0B0F26] dark:via-[#10243A] dark:to-[#0B302D]">
      <div className={`client-portal-sidebar-header shrink-0 space-y-3 border-b border-blue-100/80 py-4 dark:border-white/[0.08] ${sidebarCollapsed ? 'px-2' : 'px-4'}`}>
        <Brand
          src={company?.logoUrl}
          name={company?.name || 'Verification provider'}
          fallback={<Building2 size={17} />}
          collapsed={sidebarCollapsed}
        />
        {!sidebarCollapsed && <div className="flex items-center gap-2 pl-1">
          <span className="client-portal-sidebar-divider h-px flex-1 bg-blue-200/80 dark:bg-slate-700" />
          <span className="client-portal-sidebar-label text-[9px] font-semibold uppercase tracking-[0.13em] text-slate-500 dark:text-slate-400">
            Client workspace
          </span>
          <span className="client-portal-sidebar-divider h-px flex-1 bg-blue-200/80 dark:bg-slate-700" />
        </div>}
        <Brand
          src={client?.logoUrl}
          name={client?.name || 'Client'}
          fallback={<Building2 size={17} />}
          collapsed={sidebarCollapsed}
        />
      </div>
      <nav
        aria-label="Client portal navigation"
        className={`min-h-0 flex-1 space-y-1 overflow-y-auto ${sidebarCollapsed ? 'p-2' : 'p-3'}`}
      >
        {!sidebarCollapsed && <p className="client-portal-sidebar-label px-3 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-500 dark:text-slate-400">
          Workspace
        </p>}
        {links.map(({ id, label, icon: Icon }) => (
          <Link
            key={id}
            href={id === 'dashboard' ? '/client-portal' : `/client-portal/${id}`}
            onClick={() => setMobileOpen(false)}
            aria-current={section === id ? 'page' : undefined}
            title={sidebarCollapsed ? label : undefined}
            className={`client-portal-sidebar-link flex items-center rounded-lg py-2.5 text-[13px] font-medium transition-colors ${sidebarCollapsed ? 'justify-center px-2' : 'gap-3 px-3'} ${section === id ? 'bg-gradient-to-r from-blue-100 to-emerald-100 text-blue-800 ring-1 ring-blue-200/70 dark:from-blue-500/20 dark:to-emerald-500/20 dark:text-blue-200 dark:ring-white/10' : 'text-slate-600 hover:bg-white/70 hover:text-blue-800 dark:text-slate-300 dark:hover:bg-white/5 dark:hover:text-blue-200'}`}
          >
            <Icon size={17} />
            {!sidebarCollapsed && <span className="flex-1">{label}</span>}
            {section === id && !sidebarCollapsed && <span className="client-portal-sidebar-active-dot h-1.5 w-1.5 rounded-full bg-blue-600 dark:bg-blue-400" />}
          </Link>
        ))}
        {!sidebarCollapsed && <p className="client-portal-sidebar-label px-3 pb-1 pt-5 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-500 dark:text-slate-400">
          Account
        </p>}
        <Link
          href="/client-portal/account"
          onClick={() => setMobileOpen(false)}
          aria-current={section === 'account' ? 'page' : undefined}
          title={sidebarCollapsed ? 'Account settings' : undefined}
          className={`client-portal-sidebar-link flex items-center rounded-lg py-2.5 text-[13px] font-medium transition-colors ${sidebarCollapsed ? 'justify-center px-2' : 'gap-3 px-3'} ${section === 'account' ? 'bg-gradient-to-r from-blue-100 to-emerald-100 text-blue-800 ring-1 ring-blue-200/70 dark:from-blue-500/20 dark:to-emerald-500/20 dark:text-blue-200 dark:ring-white/10' : 'text-slate-600 hover:bg-white/70 hover:text-blue-800 dark:text-slate-300 dark:hover:bg-white/5 dark:hover:text-blue-200'}`}
        >
          <KeyRound size={17} />
          {!sidebarCollapsed && <span className="flex-1">Account settings</span>}
          {section === 'account' && !sidebarCollapsed && (
            <span className="client-portal-sidebar-active-dot h-1.5 w-1.5 rounded-full bg-blue-600 dark:bg-blue-400" />
          )}
        </Link>
        {canManagePortalUsers && (
          <Link
            href="/client-portal/users"
            onClick={() => setMobileOpen(false)}
            aria-current={section === 'users' ? 'page' : undefined}
            title={sidebarCollapsed ? 'Add Team' : undefined}
            className={`client-portal-sidebar-link flex items-center rounded-lg py-2.5 text-[13px] font-medium transition-colors ${sidebarCollapsed ? 'justify-center px-2' : 'gap-3 px-3'} ${section === 'users' ? 'bg-gradient-to-r from-blue-100 to-emerald-100 text-blue-800 ring-1 ring-blue-200/70 dark:from-blue-500/20 dark:to-emerald-500/20 dark:text-blue-200 dark:ring-white/10' : 'text-slate-600 hover:bg-white/70 hover:text-blue-800 dark:text-slate-300 dark:hover:bg-white/5 dark:hover:text-blue-200'}`}
          >
            <Users size={17} />
            {!sidebarCollapsed && <span className="flex-1">Add Team</span>}
            {section === 'users' && !sidebarCollapsed && (
              <span className="client-portal-sidebar-active-dot h-1.5 w-1.5 rounded-full bg-blue-600 dark:bg-blue-400" />
            )}
          </Link>
        )}
      </nav>
      <div className={`client-portal-sidebar-footer shrink-0 border-t border-blue-100/80 py-3 dark:border-white/[0.08] ${sidebarCollapsed ? 'px-2' : 'px-4'}`}>
        {!sidebarCollapsed && (client?.supportEmail || client?.supportPhone) && (
          <section
            aria-label="Candidate support contacts"
            className="client-portal-sidebar-support mb-3 rounded-xl border border-blue-100 bg-white/70 p-3 dark:border-white/[0.08] dark:bg-white/[0.04]"
          >
            <h2 className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--muted)]">
              Support contacts
            </h2>
            <div className="mt-2 space-y-2">
              {client.supportEmail && (
                <a
                  href={`mailto:${client.supportEmail}`}
                  className="flex min-w-0 items-center gap-2 text-[11px] font-medium text-[var(--foreground)] hover:text-[var(--primary)]"
                >
                  <Mail size={13} className="shrink-0" />
                  <span className="truncate">{client.supportEmail}</span>
                </a>
              )}
              {client.supportPhone && (
                <a
                  href={`tel:${client.supportPhone.replace(/[^\d+]/g, '')}`}
                  className="flex min-w-0 items-center gap-2 text-[11px] font-medium text-[var(--foreground)] hover:text-[var(--primary)]"
                >
                  <Phone size={13} className="shrink-0" />
                  <span className="truncate">{client.supportPhone}</span>
                </a>
              )}
            </div>
          </section>
        )}
        {!sidebarCollapsed && <div className="truncate text-[11px] font-semibold text-[var(--foreground)]">
          {user ? `${user.firstName} ${user.lastName}`.trim() || user.email : 'Client account'}
        </div>}
        {!sidebarCollapsed && <div className="mt-1 truncate text-[10px] text-[var(--muted)]">
          {client?.industry || client?.clientCode || 'Client account'}
        </div>}
        <div className={`flex items-center gap-2 border-t border-[var(--border)] pt-3 ${sidebarCollapsed ? 'justify-center' : 'mt-3'}`}>
          <span
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--primary)]/15"
            title="HireVerify"
          >
            <BrandMark size={16} />
          </span>
          {!sidebarCollapsed && <span className="text-[12px] font-semibold tracking-tight text-[var(--foreground)]">
            HireVerify
          </span>}
        </div>
      </div>
    </div>
  );

  return (
    <div
      className="flex min-h-screen bg-[var(--background)] text-[var(--foreground)]"
      style={
        { '--primary': primaryColor, '--primary-foreground': primaryForeground } as CSSProperties
      }
    >
      <aside className={`sticky top-0 hidden h-screen shrink-0 border-r border-[var(--border)] transition-[width] duration-200 md:block ${sidebarCollapsed ? 'w-16' : 'w-64'}`}>
        {sidebar}
      </aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden">
          <button
            type="button"
            aria-label="Close navigation"
            className="absolute inset-0 bg-black/50"
            onClick={() => setMobileOpen(false)}
          />
          <div className="absolute inset-y-0 left-0 w-72 shadow-xl">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="absolute right-3 top-3 z-10 rounded-md p-1 text-[var(--muted)]"
              aria-label="Close menu"
            >
              <X size={18} />
            </button>
            {sidebar}
          </div>
        </div>
      )}
      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-[var(--border)] bg-[var(--surface)]/90 px-4 backdrop-blur md:px-6">
          <button
            type="button"
            onClick={() => setSidebarCollapsed((collapsed) => !collapsed)}
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="hidden rounded-md p-1.5 text-[var(--muted)] transition hover:bg-[var(--surface-muted)] hover:text-[var(--foreground)] md:inline-flex"
          >
            <ChevronLeft
              size={20}
              className={`transition-transform duration-200 ${sidebarCollapsed ? 'rotate-180' : ''}`}
            />
          </button>
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Open navigation"
            className="rounded-md p-1.5 text-[var(--muted)] md:hidden"
          >
            <Menu size={20} />
          </button>
          <h1 className="text-[14px] font-semibold">{activeLabel}</h1>
          <div className="ml-auto flex items-center gap-3">
            {isCompanyAdmin && (
              <label className="flex items-center gap-2 text-[10px] text-[var(--muted)]">
                <span className="hidden sm:inline">Client portal</span>
                <select
                  aria-label="Choose client portal account"
                  value={selectedClient?.id || ''}
                  onChange={(event) => {
                    const nextClient =
                      availableClients.find((item) => item.id === event.target.value) || null;
                    setSelectedClient(nextClient);
                    setClientPortalScope(nextClient?.id || null);
                    window.location.reload();
                  }}
                  className="max-w-40 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 text-[11px] font-medium text-[var(--foreground)]"
                >
                  {availableClients.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <div className="hidden items-center gap-2 border-r border-[var(--border)] pr-3 sm:flex">
              <span className="max-w-36 truncate text-[11px] text-[var(--muted)]">
                {company?.name}
              </span>
              <span className="text-[var(--muted)]">/</span>
              <span className="max-w-36 truncate text-[11px] font-medium">{client?.name}</span>
            </div>
            <ThemeToggle />
            <div className="relative" ref={notificationsRef}>
              <button
                type="button"
                onClick={() => setNotificationsOpen((open) => !open)}
                aria-label="Notifications"
                title="Notifications"
                className="relative flex h-9 w-9 items-center justify-center rounded-lg text-[var(--muted)] transition hover:bg-[var(--surface-muted)] hover:text-[var(--foreground)]"
              >
                <Bell size={17} />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-bold text-white">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>
              {notificationsOpen && (
                <div className="absolute right-0 z-40 mt-2 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-2xl">
                  <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-3">
                    <div>
                      <p className="text-[13px] font-semibold">Notifications</p>
                      <p className="text-[10px] text-[var(--muted)]">
                        Updates for your client workspace
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={markAllNotificationsRead}
                      disabled={unreadCount === 0}
                      className="inline-flex items-center gap-1 text-[10px] font-semibold text-[var(--primary)] disabled:opacity-40"
                    >
                      <CheckCheck size={13} />
                      Mark all read
                    </button>
                  </div>
                  {notificationError && (
                    <p
                      role="alert"
                      className="border-b border-rose-500/15 bg-rose-500/5 px-4 py-2 text-[10px] text-rose-700"
                    >
                      {notificationError}
                    </p>
                  )}
                  <div className="max-h-80 overflow-y-auto">
                    {notifications.length === 0 ? (
                      <p className="px-4 py-8 text-center text-[11px] text-[var(--muted)]">
                        {notificationError
                          ? 'Notifications are temporarily unavailable.'
                          : 'You’re all caught up. New candidates, cases, reports, invoices, and payments will appear here.'}
                      </p>
                    ) : (
                      notifications.map((item) => {
                        const isRead = readNotificationIds.includes(item.id);
                        return (
                          <Link
                            key={item.id}
                            href={item.href}
                            onClick={() => {
                              markNotificationRead(item.id);
                              setNotificationsOpen(false);
                            }}
                            className={`flex gap-3 border-b border-[var(--border)] px-4 py-3 transition hover:bg-[var(--surface-muted)] ${isRead ? 'opacity-60' : ''}`}
                          >
                            <span
                              className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${isRead ? 'bg-[var(--muted)]' : 'bg-[var(--primary)]'}`}
                            />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-[11px] font-semibold">
                                {item.title}
                              </span>
                              <span className="mt-0.5 block truncate text-[10px] text-[var(--muted)]">
                                {item.description}
                              </span>
                              <span className="mt-1 block text-[9px] text-[var(--muted)]">
                                {new Intl.DateTimeFormat('en-IN', {
                                  dateStyle: 'medium',
                                  timeStyle: 'short',
                                }).format(new Date(item.createdAt))}
                              </span>
                            </span>
                          </Link>
                        );
                      })
                    )}
                  </div>
                  <Link
                    href="/client-portal"
                    onClick={() => setNotificationsOpen(false)}
                    className="block px-4 py-3 text-center text-[10px] font-semibold text-[var(--primary)] hover:bg-[var(--surface-muted)]"
                  >
                    View workspace activity
                  </Link>
                </div>
              )}
            </div>
            {isCompanyAdmin ? (
              <Link
                href="/company/dashboard"
                className="hidden rounded-lg border border-[var(--border)] px-3 py-2 text-[11px] font-medium hover:bg-[var(--surface-muted)] sm:block"
              >
                Company admin
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => router.push('/client-portal/account')}
                className="rounded-lg border border-[var(--border)] px-3 py-2 text-[11px] font-medium hover:bg-[var(--surface-muted)]"
              >
                Account
              </button>
            )}
            <button
              type="button"
              onClick={() => void logout()}
              className="inline-flex items-center gap-1.5 rounded-lg px-2 py-2 text-[11px] text-rose-600 hover:bg-rose-500/10"
            >
              <LogOut size={15} />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </header>
        <ClientPortalBrandProvider
          client={
            client
              ? {
                  name: client.name,
                  logoUrl: client.logoUrl,
                  primaryColor: client.primaryColor,
                  clientCode: client.clientCode,
                  industry: client.industry,
                  supportEmail: client.supportEmail,
                  supportPhone: client.supportPhone,
                  website: client.website,
                  addressLine1: client.addressLine1,
                  addressLine2: client.addressLine2,
                  city: client.city,
                  state: client.state,
                  postalCode: client.postalCode,
                  country: client.country,
                }
              : null
          }
        >
          <main className="mx-auto w-full max-w-[1400px] px-4 py-6 md:px-6 lg:px-8">
            {children}
          </main>
        </ClientPortalBrandProvider>
      </div>
    </div>
  );
}
