'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  Users,
  ShieldCheck,
  Contact,
  FileCheck2,
  FileText,
  Landmark,
  Settings,
  CircleHelp,
  ChevronLeft,
  X,
  UserCircle,
  ClipboardList,
  BarChart3,
  Receipt,
  ListChecks,
  UserRound,
  Megaphone,
  MessageSquareText,
} from 'lucide-react';
import { useAuth } from '@/src/auth/AuthProvider';
import { resolveLogoUrl } from '@/src/lib/logo';
import BrandMark from '@/src/components/ui/BrandMark';

type CompanyMenuItem = {
  name: string;
  href: string;
  icon: typeof LayoutDashboard;
  permission?: string;
};

// Menu items grouped by what they're used for, rather than one flat list —
// each group gets its own small uppercase label (hidden when collapsed).
const menuGroups: { label: string; items: CompanyMenuItem[] }[] = [
  {
    label: 'Workspace',
    items: [
      {
        name: 'Dashboard',
        href: '/company/dashboard',
        icon: LayoutDashboard,
        permission: 'company.view',
      },
      {
        name: 'Analytics',
        href: '/company/analytics',
        icon: BarChart3,
        permission: 'company.view',
      },
    ],
  },
  {
    label: 'Engagement',
    items: [
      { name: 'Clients', href: '/company/clients', icon: Users, permission: 'client.view' },
      {
        name: 'Client requests',
        href: '/company/client-requests',
        icon: MessageSquareText,
        permission: 'client.view',
      },
      {
        name: 'Candidates',
        href: '/company/candidates',
        icon: Contact,
        permission: 'candidate.view',
      },
    ],
  },
  {
    label: 'Verification',
    items: [
      {
        name: 'BGV Cases',
        href: '/company/bgv-cases',
        icon: FileCheck2,
        permission: 'bgv.case.view',
      },
      {
        name: 'Insufficiencies',
        href: '/company/insufficiencies',
        icon: MessageSquareText,
        permission: 'bgv.verification.view',
      },
      { name: 'Reports', href: '/company/reports', icon: FileText, permission: 'bgv.report.view' },
      // { name: 'Verification Checks', href: '/company/verifications', icon: ShieldCheck, permission: 'bgv.verification.view' },
      {
        name: 'Document Verification',
        href: '/company/document-verification',
        icon: FileCheck2,
        permission: 'bgv.provider.view',
      },
    ],
  },
  {
    label: 'Finance',
    items: [
      { name: 'Invoices', href: '/company/invoices', icon: Receipt, permission: 'invoice.view' },
    ],
  },
  {
    label: 'Growth',
    items: [
      {
        name: 'Marketing',
        href: '/company/marketing',
        icon: Megaphone,
        permission: 'marketing.view',
      },
    ],
  },
  {
    label: 'Actions',
    items: [
      {
        name: 'Government Portals',
        href: '/company/government-portals',
        icon: Landmark,
        permission: 'bgv.case.view',
      },
    ],
  },
  {
    label: 'Organization',
    items: [
      {
        name: 'Company Profile',
        href: '/company/profile',
        icon: UserCircle,
        permission: 'company.view',
      },
      {
        name: 'Verification Checks',
        href: '/company/verification-checks',
        icon: ListChecks,
        permission: 'bgv.case.view',
      },
      {
        name: 'Verifiers',
        href: '/company/verifiers',
        icon: UserRound,
        permission: 'company.update',
      },
      { name: 'Users', href: '/company/users', icon: Users, permission: 'users.view' },
      { name: 'Roles', href: '/company/roles', icon: ShieldCheck, permission: 'roles.view' },
      {
        name: 'Audit activity',
        href: '/company/audit',
        icon: ClipboardList,
        permission: 'audit.view',
      },
      { name: 'Settings', href: '/company/settings', icon: Settings, permission: 'company.update' },
      { name: 'Help', href: '/company/help', icon: CircleHelp },
    ],
  },
];

interface CompanySidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export default function CompanySidebar({
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
}: CompanySidebarProps) {
  const pathname = usePathname();
  const { user } = useAuth();
  const companyName = user?.company?.name;
  const companyLogo = resolveLogoUrl(user?.company?.logoUrl);
  const isSuperAdmin = user?.role?.isSuperAdmin ?? false;
  const visibleMenuGroups = menuGroups
    .map((group) => ({
      ...group,
      items: group.items.filter(
        (item) => !item.permission || isSuperAdmin || user?.permissions?.includes(item.permission),
      ),
    }))
    .filter((group) => group.items.length > 0);

  const content = (
    <div className="admin-sidebar-surface flex h-full flex-col text-[var(--foreground)]">
      {/* Logo row */}
      <div
        className={`flex items-center gap-2.5 px-5 h-16 shrink-0 border-b border-[var(--border)] ${collapsed ? 'justify-center px-0' : ''}`}
      >
        {companyLogo ? (
          <img
            src={companyLogo}
            alt={`${companyName || 'Company'} logo`}
            title={`${companyName || 'Company'} logo`}
            className="h-9 w-9 shrink-0 rounded-lg object-contain"
          />
        ) : (
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--primary)] text-sm font-bold text-[var(--primary-foreground)]">
            {companyName?.trim().charAt(0).toUpperCase() || 'H'}
          </div>
        )}
        {!collapsed && (
          <div className="min-w-0">
            <span
              className="block truncate text-[15px] font-semibold tracking-tight"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {companyName || 'Company Portal'}
            </span>
          </div>
        )}
        <button
          onClick={onToggleCollapse}
          className="ml-auto hidden h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--muted)] transition-colors hover:bg-[var(--surface-muted)] hover:text-[var(--primary)] md:flex"
          aria-label={collapsed ? 'Expand HireVerify portal' : 'Collapse HireVerify portal'}
          title={collapsed ? 'Expand HireVerify portal' : 'Collapse HireVerify portal'}
        >
          <ChevronLeft
            size={16}
            className={`transition-transform ${collapsed ? 'rotate-180' : ''}`}
          />
        </button>
        <button
          onClick={onCloseMobile}
          className="ml-auto md:hidden text-[var(--muted)] hover:text-[var(--foreground)]"
          aria-label="Close menu"
        >
          <X size={20} />
        </button>
      </div>

      {/* Menu */}
      <nav className="flex-1 overflow-y-auto px-3 py-5 space-y-5">
        {visibleMenuGroups.map((group) => (
          <div key={group.label}>
            {!collapsed ? (
              <p
                className="px-3 mb-2 text-[10.5px] font-medium uppercase tracking-[0.12em] text-[var(--muted)]"
                style={{ fontFamily: 'var(--font-mono)' }}
              >
                {group.label}
              </p>
            ) : (
              <div className="mx-3 mb-2 border-t border-[var(--border)] first:border-t-0 first:mt-0" />
            )}
            <div className="space-y-1">
              {group.items.map((menu) => {
                const active = pathname === menu.href.split('?')[0];
                const Icon = menu.icon;
                return (
                  <Link
                    key={menu.href}
                    href={menu.href}
                    onClick={onCloseMobile}
                    title={collapsed ? menu.name : undefined}
                    className={`group flex items-center gap-3 rounded-lg px-3 py-2.5 text-[13.5px] transition-colors ${
                      collapsed ? 'justify-center' : ''
                    } ${
                      active
                        ? 'bg-[var(--primary)]/[0.12] text-[var(--primary)]'
                        : 'text-[var(--muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--foreground)]'
                    }`}
                  >
                    <Icon
                      size={18}
                      className={
                        active
                          ? 'text-[var(--primary)]'
                          : 'text-[var(--muted)] group-hover:text-[var(--foreground)]'
                      }
                    />
                    {!collapsed && <span className="truncate">{menu.name}</span>}
                    {active && !collapsed && (
                      <span className="ml-auto w-1.5 h-1.5 rounded-full bg-[var(--primary)]" />
                    )}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Company badge */}
      <div className="shrink-0 border-t border-[var(--border)] p-3">
        {/* {companyName && (
          <div className={`flex items-center gap-2.5 px-2 py-2 mb-1 ${collapsed ? 'justify-center px-0' : ''}`}>
            <div className="w-8 h-8 rounded-full flex items-center justify-center text-[11px] font-semibold shrink-0 bg-[var(--primary)]/15 text-[var(--primary)]">
              {initials(companyName)}
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <p className="text-[10.5px] uppercase tracking-[0.1em] text-[var(--muted)]" style={{ fontFamily: 'var(--font-mono)' }}>
                  Company
                </p>
                <p className="text-[13px] text-[var(--foreground)] truncate mt-0.5">{companyName}</p>
              </div>
            )}
          </div>
        )} */}
        <div
          className={`flex items-center gap-2 px-2 pt-2 ${collapsed ? 'justify-center px-0' : ''}`}
        >
          <span
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--primary)]/15"
            title="HireVerify"
          >
            <BrandMark size={16} />
          </span>
          {!collapsed && (
            <span className="text-[12px] font-semibold tracking-tight text-[var(--foreground)]">
              HireVerify
            </span>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop */}
      <aside
        className={`hidden md:block sticky top-0 h-screen shrink-0 border-r border-[var(--border)] transition-[width] duration-200 ${
          collapsed ? 'w-[76px]' : 'w-64'
        }`}
      >
        {content}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="md:hidden fixed inset-0 z-40">
          <div className="absolute inset-0 bg-black/60" onClick={onCloseMobile} />
          <div className="absolute inset-y-0 left-0 w-72 shadow-2xl">{content}</div>
        </div>
      )}
    </>
  );
}
