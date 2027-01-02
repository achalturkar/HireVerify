'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Users,
  Contact,
  FileCheck2,
  CheckCircle2,
  Download,
  Percent,
  ArrowRight,
  Settings as SettingsIcon,
  FileBarChart,
  ShieldCheck,
  Building2,
  Sun,
  CloudSun,
  CloudMoon,
  Moon,
  Sparkles,
  Clock,
  Calendar,
  Trophy,
  Target,
  Activity,
  ClipboardList,
  CalendarClock,
  Receipt,
  type LucideIcon,
} from 'lucide-react';
import {
  PieChart,
  Pie,
  Cell,
  Tooltip,
  Legend,
  ResponsiveContainer,
  RadialBarChart,
  RadialBar,
  PolarAngleAxis,
} from 'recharts';
import { useAuth } from '@/src/auth/AuthProvider';
import {
  exportCompanyClientCaseSummary,
  getCompanyClientCaseSummary,
  getCompanyStats,
  type CompanyClientCaseSummary,
} from '@/src/lib/api/companies';
import { listBGVCases, listVerifications } from '@/src/lib/api/bgv';
import { listInvoices } from '@/src/lib/api/invoices';

/* ------------------------------------------------------------------
   Theme tokens
   ------------------------------------------------------------------
   IMPORTANT: every neutral color (card surface, borders, dividers,
   skeletons, body text) is resolved here from the `isDark` boolean
   below, and applied via inline `style`, NOT via Tailwind's `dark:`
   class variant. The `dark:` variant was silently not being applied
   to most of this page (only the hero worked, because it happened to
   branch in JS already) — every card was stuck on a white/light
   background regardless of the app's theme. Driving color from JS
   state, the same way the hero and the recharts tooltips already do,
   sidesteps that entirely and guarantees the right color every time.
   Semantic brand colors (teal primary, amber, violet, etc.) are fixed
   hex/CSS-var values that don't need to invert between themes.
------------------------------------------------------------------- */

type Tokens = {
  cardBg: string;
  cardBorder: string;
  divide: string;
  textPrimary: string;
  textMuted: string;
  textFaint: string;
  skeleton: string;
};

function getTokens(isDark: boolean): Tokens {
  return {
    cardBg: isDark ? '#161C3A' : '#FFFFFF',
    cardBorder: isDark ? 'rgba(255,255,255,0.08)' : '#E2E8F0',
    divide: isDark ? 'rgba(255,255,255,0.06)' : '#F1F5F9',
    textPrimary: isDark ? '#F2F4FA' : '#0F172A',
    textMuted: isDark ? '#8891B8' : '#64748B',
    textFaint: isDark ? '#565F8C' : '#94A3B8',
    skeleton: isDark ? 'rgba(255,255,255,0.08)' : '#E2E8F0',
  };
}

// Semantic accents — brand colors that stay the same hue in both
// themes; only the surrounding neutrals (above) need to invert.
const ACCENTS = {
  teal: 'var(--primary)',
  amber: '#F2AE55',
  amberTextLight: '#A6650F',
  violet: '#B18AF2',
  sky: '#5EA8D9',
  slate: '#8891B8',
  rose: '#FF6B6B',
  roseTextLight: '#C23B3B',
};

const CHART_COLORS = [ACCENTS.teal, ACCENTS.amber, ACCENTS.rose, ACCENTS.slate];

function chipStyle(hex: string): React.CSSProperties {
  return { background: `${hex}1f`, color: hex };
}

function cardStyle(t: Tokens): React.CSSProperties {
  return { background: t.cardBg, borderColor: t.cardBorder, borderWidth: 1, borderStyle: 'solid' };
}

function useIsDarkMode() {
  const [isDark, setIsDark] = useState(false);
  useEffect(() => {
    const root = document.documentElement;
    const update = () => setIsDark(root.classList.contains('dark'));
    update();
    const observer = new MutationObserver(update);
    observer.observe(root, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);
  return isDark;
}

/* ------------------------------------------------------------------
   Time-of-day theme
------------------------------------------------------------------- */

type Period = 'morning' | 'afternoon' | 'evening' | 'night';

const PERIOD_ORDER: Period[] = ['morning', 'afternoon', 'evening', 'night'];

const PERIODS: Record<
  Period,
  {
    greeting: string;
    icon: LucideIcon;
    heroLight: string;
    heroDark: string;
    accent: string;
    quotes: string[];
  }
> = {
  morning: {
    greeting: 'Good Morning',
    icon: Sun,
    heroLight: 'from-amber-100/70 via-orange-50/60 to-white',
    heroDark: 'from-amber-500/[0.12] via-orange-500/[0.06] to-transparent',
    accent: '#F2AE55',
    quotes: [
      'A calm start makes for a clear-headed shortlist.',
      'The best hires start with the first hour.',
      'Small progress before noon compounds by evening.',
    ],
  },
  afternoon: {
    greeting: 'Good Afternoon',
    icon: CloudSun,
    heroLight: 'from-sky-100/70 via-cyan-50/60 to-white',
    heroDark: 'from-sky-500/[0.12] via-cyan-500/[0.06] to-transparent',
    accent: '#5EA8D9',
    quotes: [
      'Midday is when most cases move from pending to done.',
      'Keep the queue moving — momentum is easy to lose after lunch.',
      'Every case you close now is one less tomorrow.',
    ],
  },
  evening: {
    greeting: 'Good Evening',
    icon: CloudMoon,
    heroLight: 'from-violet-100/70 via-pink-50/60 to-white',
    heroDark: 'from-violet-500/[0.12] via-pink-500/[0.06] to-transparent',
    accent: '#B18AF2',
    quotes: [
      'A good close to the day sets tomorrow up well.',
      'Wrap up loose threads while they\u2019re still fresh.',
      'Review, don\u2019t just react — evenings are for the former.',
    ],
  },
  night: {
    greeting: 'Good Night',
    icon: Moon,
    heroLight: 'from-slate-200/70 via-indigo-50/60 to-white',
    heroDark: 'from-indigo-500/[0.12] via-slate-500/[0.06] to-transparent',
    accent: '#7C86C4',
    quotes: [
      'Everything here will still be waiting, patiently, tomorrow.',
      'Late-night decisions benefit from a morning re-read.',
      'Rest is part of the workflow, not a break from it.',
    ],
  },
};

function getPeriod(hour: number): Period {
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 17) return 'afternoon';
  if (hour >= 17 && hour < 20) return 'evening';
  return 'night';
}

function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  return now;
}

/* ------------------------------------------------------------------
   Small count-up used by stat cards for a genuine "animated counter"
   effect, driven entirely by real values from the API (no fake data).
------------------------------------------------------------------- */

function useCountUp(target: number | undefined, duration = 700) {
  const [value, setValue] = useState(0);
  const startedFor = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (target === undefined) return;
    if (startedFor.current === target) return;
    startedFor.current = target;
    const start = performance.now();
    const from = 0;
    let frame: number;
    const tick = (t: number) => {
      const progress = Math.min((t - start) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      setValue(Math.round(from + (target - from) * eased));
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, duration]);
  return target === undefined ? undefined : value;
}

interface CompanyStats {
  users?: number;
  clients?: number;
  candidates?: number;
  bgvCases?: number;
  pendingCases?: number;
  inProgressCases?: number;
  completedCases?: number;
  reports?: number;
  // Not returned by getCompanyStats today — wire these up on the backend
  // and the sections below (Analytics, Schedule, Activity) will switch
  // from real-but-limited data / empty states to full detail on their own.
  usersByRole?: { name: string; value: number }[];
  clientsByStatus?: { name: string; value: number }[];
  upcomingSchedule?: {
    time: string;
    title: string;
    subtitle: string;
    status: 'confirmed' | 'tentative' | 'due';
  }[];
  recentActivity?: {
    id: string;
    label: string;
    actor: string;
    timestamp: string;
    kind: 'success' | 'info' | 'warning';
  }[];
}

interface ActionCounts {
  awaitingReview: number | null;
  checksInProgress: number | null;
  completedReports: number | null;
  outstandingInvoices: number | null;
  overdueInvoices: number | null;
}

const QUICK_LINKS: {
  label: string;
  href: string;
  description: string;
  icon: LucideIcon;
  accent: string;
}[] = [
  {
    label: 'Clients',
    href: '/company/clients',
    description: 'Manage client accounts',
    icon: Contact,
    accent: ACCENTS.sky,
  },
  {
    label: 'Users',
    href: '/company/users',
    description: 'Team members & roles',
    icon: Users,
    accent: ACCENTS.violet,
  },
  {
    label: 'BGV Cases',
    href: '/company/bgv-cases',
    description: 'Track verification cases',
    icon: FileCheck2,
    accent: ACCENTS.teal,
  },
  {
    label: 'Reports',
    href: '/company/reports',
    description: 'Approved client reports',
    icon: FileBarChart,
    accent: ACCENTS.amber,
  },
  {
    label: 'Settings',
    href: '/company/settings',
    description: 'Workspace configuration',
    icon: SettingsIcon,
    accent: ACCENTS.slate,
  },
];

export default function CompanyDashboardPage() {
  const { user, accessToken } = useAuth();
  const [stats, setStats] = useState<CompanyStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [clientCaseSummary, setClientCaseSummary] = useState<CompanyClientCaseSummary | null>(null);
  const [clientCaseSummaryLoading, setClientCaseSummaryLoading] = useState(true);
  const [clientCaseSummaryError, setClientCaseSummaryError] = useState<string | null>(null);
  const [exportingClientSummary, setExportingClientSummary] = useState(false);
  const [candidateAddedFrom, setCandidateAddedFrom] = useState('');
  const [candidateAddedTo, setCandidateAddedTo] = useState('');
  const [appliedCandidateDateRange, setAppliedCandidateDateRange] = useState<{
    addedFrom?: string;
    addedTo?: string;
  }>({});
  const [actionCounts, setActionCounts] = useState<ActionCounts | null>(null);
  const [actionCountsLoading, setActionCountsLoading] = useState(true);
  const [actionCountsError, setActionCountsError] = useState<string | null>(null);
  const isDark = useIsDarkMode();
  const t = useMemo(() => getTokens(isDark), [isDark]);
  const now = useNow();

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      setLoading(true);
      try {
        if (!user?.company?.id || !accessToken) return;
        const s = await getCompanyStats(user.company.id, accessToken);
        if (mounted) setStats(s);
      } catch {
        // dashboard falls back to empty/placeholder states below
      } finally {
        if (mounted) setLoading(false);
      }
    };
    load();
    return () => {
      mounted = false;
    };
  }, [user?.company?.id, accessToken]);

  useEffect(() => {
    let mounted = true;
    const loadClientCaseSummary = async () => {
      if (!user?.company?.id || !accessToken) {
        setClientCaseSummaryLoading(false);
        return;
      }
      setClientCaseSummaryLoading(true);
      setClientCaseSummaryError(null);
      try {
        const summary = await getCompanyClientCaseSummary(
          user.company.id,
          accessToken,
          appliedCandidateDateRange,
        );
        if (mounted) setClientCaseSummary(summary);
      } catch (error) {
        if (mounted) {
          setClientCaseSummaryError(
            error instanceof Error ? error.message : 'Could not load client case summary.',
          );
        }
      } finally {
        if (mounted) setClientCaseSummaryLoading(false);
      }
    };
    void loadClientCaseSummary();
    return () => {
      mounted = false;
    };
  }, [user?.company?.id, accessToken, appliedCandidateDateRange]);

  useEffect(() => {
    let mounted = true;
    const loadActionCounts = async () => {
      if (!user?.company?.id || !accessToken) {
        setActionCountsLoading(false);
        return;
      }
      setActionCountsLoading(true);
      setActionCountsError(null);
      try {
        const [
          reviewCases,
          activeChecks,
          completedCases,
          sentInvoices,
          partialInvoices,
          overdueInvoices,
        ] = await Promise.allSettled([
          listBGVCases({ page: 1, limit: 1, status: 'UNDER_REVIEW' }, accessToken),
          listVerifications(undefined, accessToken, undefined, 'IN_PROGRESS'),
          listBGVCases({ page: 1, limit: 1, status: 'COMPLETED' }, accessToken),
          listInvoices({ page: 1, limit: 1, status: 'SENT' }, accessToken),
          listInvoices({ page: 1, limit: 1, status: 'PARTIALLY_PAID' }, accessToken),
          listInvoices({ page: 1, limit: 1, status: 'OVERDUE' }, accessToken),
        ]);
        if (mounted) {
          const failures = [
            reviewCases,
            activeChecks,
            completedCases,
            sentInvoices,
            partialInvoices,
            overdueInvoices,
          ].filter((result) => result.status === 'rejected').length;
          setActionCounts({
            awaitingReview:
              reviewCases.status === 'fulfilled' ? reviewCases.value.meta.total : null,
            checksInProgress:
              activeChecks.status === 'fulfilled' ? activeChecks.value.length : null,
            completedReports:
              completedCases.status === 'fulfilled' ? completedCases.value.meta.total : null,
            outstandingInvoices:
              sentInvoices.status === 'fulfilled' && partialInvoices.status === 'fulfilled'
                ? sentInvoices.value.meta.total + partialInvoices.value.meta.total
                : null,
            overdueInvoices:
              overdueInvoices.status === 'fulfilled' ? overdueInvoices.value.meta.total : null,
          });
          if (failures)
            setActionCountsError(
              'Some action counts could not be loaded. Check your access or try refreshing the dashboard.',
            );
        }
      } catch (error) {
        if (mounted)
          setActionCountsError(
            error instanceof Error ? error.message : 'Could not load dashboard actions.',
          );
      } finally {
        if (mounted) setActionCountsLoading(false);
      }
    };
    void loadActionCounts();
    return () => {
      mounted = false;
    };
  }, [user?.company?.id, accessToken]);

  const period = getPeriod(now.getHours());
  const theme = PERIODS[period];
  const quote = useMemo(() => theme.quotes[now.getDate() % theme.quotes.length], [theme, now]);

  const dateLabel = now.toLocaleDateString(undefined, {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
  const timeLabel = now.toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  const completionRate = useMemo(() => {
    if (!stats?.bgvCases) return null;
    return Math.round(((stats.completedCases ?? 0) / stats.bgvCases) * 100);
  }, [stats]);

  const compositionData = useMemo(() => {
    if (!stats) return [];
    return [
      { name: 'Users', value: stats.users ?? 0 },
      { name: 'Clients', value: stats.clients ?? 0 },
      { name: 'Candidates', value: stats.candidates ?? 0 },
      { name: 'BGV Cases', value: stats.bgvCases ?? 0 },
    ].filter((d) => d.value > 0);
  }, [stats]);

  const attemptStatusData = useMemo(() => {
    if (!stats?.bgvCases) return [];
    const completed = stats.completedCases ?? 0;
    const pending = Math.max(stats.bgvCases - completed, 0);
    return [
      { name: 'Completed', value: completed },
      { name: 'Pending', value: pending },
    ].filter((d) => d.value > 0);
  }, [stats]);

  // KPIs derived entirely from real counts already returned by the API —
  // no invented targets or fabricated history.
  const kpis = useMemo(() => {
    if (!stats) return [];
    const pct = (num: number, den: number) => (den > 0 ? Math.round((num / den) * 100) : 0);
    return [
      {
        label: 'Verification Completion',
        value: pct(stats.completedCases ?? 0, stats.bgvCases ?? 0),
        fill: ACCENTS.teal,
      },
      {
        label: 'Active Workload',
        value: pct(stats.inProgressCases ?? 0, stats.bgvCases ?? 0),
        fill: ACCENTS.amber,
      },
      {
        label: 'Cases per Candidate',
        value: Math.min(pct(stats.bgvCases ?? 0, stats.candidates ?? 0), 100),
        fill: ACCENTS.slate,
      },
      {
        label: 'Report Issuance',
        value: Math.min(pct(stats.reports ?? 0, stats.completedCases ?? 0), 100),
        fill: ACCENTS.rose,
      },
    ];
  }, [stats]);

  // Insight sentences built from the numbers that actually exist —
  // nothing here is generated by a model, it's just plain-language math.
  const insights = useMemo(() => {
    if (!stats) return [];
    const out: string[] = [];
    if (completionRate !== null) {
      out.push(
        `Verification completion is at ${completionRate}% across ${stats.bgvCases} tracked case${stats.bgvCases === 1 ? '' : 's'}.`,
      );
    }
    if (stats.pendingCases) {
      out.push(
        `${stats.pendingCases} case${stats.pendingCases === 1 ? ' is' : 's are'} still pending out of ${stats.bgvCases ?? 0} total.`,
      );
    }
    if (stats.clients && stats.users) {
      out.push(
        `Your workspace supports ${stats.clients} client account${stats.clients === 1 ? '' : 's'} with a team of ${stats.users}.`,
      );
    }
    if (stats.reports && stats.completedCases) {
      out.push(
        `${stats.reports} report${stats.reports === 1 ? '' : 's'} issued against ${stats.completedCases} completed case${stats.completedCases === 1 ? '' : 's'}.`,
      );
    }
    return out.slice(0, 3);
  }, [stats, completionRate]);

  const downloadClientCaseSummary = async () => {
    if (!user?.company?.id) return;
    setExportingClientSummary(true);
    setClientCaseSummaryError(null);
    try {
      const blob = await exportCompanyClientCaseSummary(
        user.company.id,
        accessToken,
        appliedCandidateDateRange,
      );
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'client-wise-case-summary.xlsx';
      link.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      setClientCaseSummaryError(
        error instanceof Error ? error.message : 'Could not download client summary.',
      );
    } finally {
      setExportingClientSummary(false);
    }
  };
  const applyCandidateDateFilter = () => {
    if (candidateAddedFrom && candidateAddedTo && candidateAddedFrom > candidateAddedTo) {
      setClientCaseSummaryError('The candidate added-from date must be on or before the added-to date.');
      return;
    }
    setClientCaseSummaryError(null);
    setAppliedCandidateDateRange({
      addedFrom: candidateAddedFrom || undefined,
      addedTo: candidateAddedTo || undefined,
    });
  };
  const clearCandidateDateFilter = () => {
    setCandidateAddedFrom('');
    setCandidateAddedTo('');
    setClientCaseSummaryError(null);
    setAppliedCandidateDateRange({});
  };

  return (
    <div className="max-w-6xl mx-auto space-y-7">
      <HeroGreeting
        period={period}
        theme={theme}
        quote={quote}
        dateLabel={dateLabel}
        timeLabel={timeLabel}
        displayName={
          user?.role?.isCompanyAdmin && user.company?.name
            ? user.company.name
            : `${user?.firstName ?? ''} ${user?.lastName ?? ''}`.trim()
        }
        role={user?.role?.name}
        isDark={isDark}
        t={t}
      />

      {/* Quick action center */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {QUICK_LINKS.map((link, i) => (
          <motion.div
            key={link.href}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.04, duration: 0.35 }}
          >
            <Link
              href={link.href}
              className="group relative overflow-hidden rounded-2xl p-4 hover:-translate-y-0.5 hover:shadow-lg transition-all duration-200 block"
              style={cardStyle(t)}
              onMouseEnter={(e) => (e.currentTarget.style.borderColor = `${link.accent}55`)}
              onMouseLeave={(e) => (e.currentTarget.style.borderColor = t.cardBorder)}
            >
              <div
                className="absolute -right-6 -top-6 h-16 w-16 rounded-full opacity-0 group-hover:opacity-[0.14] transition-opacity pointer-events-none"
                style={{ background: link.accent }}
              />
              <div
                className="relative w-8 h-8 rounded-lg flex items-center justify-center mb-3"
                style={chipStyle(link.accent)}
              >
                <link.icon size={15} />
              </div>
              <p
                className="relative text-[13px] font-medium flex items-center gap-1"
                style={{ color: t.textPrimary }}
              >
                {link.label}
                <ArrowRight
                  size={12}
                  className="opacity-0 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all"
                  style={{ color: link.accent }}
                />
              </p>
              <p className="relative text-[11px] mt-0.5" style={{ color: t.textFaint }}>
                {link.description}
              </p>
            </Link>
          </motion.div>
        ))}
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <StatCard
          title="Total Users"
          value={stats?.users}
          icon={Users}
          accent={ACCENTS.violet}
          loading={loading}
          t={t}
        />
        <StatCard
          title="Clients"
          value={stats?.clients}
          icon={Contact}
          accent={ACCENTS.sky}
          loading={loading}
          t={t}
        />
        <StatCard
          title="BGV Cases"
          value={stats?.bgvCases}
          icon={FileCheck2}
          accent={ACCENTS.teal}
          loading={loading}
          t={t}
        />
        <StatCard
          title="Completed Cases"
          value={stats?.completedCases}
          icon={CheckCircle2}
          accent={ACCENTS.amber}
          loading={loading}
          t={t}
        />
        <StatCard
          title="Reports Generated"
          value={stats?.reports}
          icon={FileBarChart}
          accent={ACCENTS.rose}
          loading={loading}
          t={t}
        />
      </div>

      <section className="overflow-hidden rounded-2xl border" style={cardStyle(t)}>
        <div
          className="flex flex-col gap-4 border-b px-5 py-4 xl:flex-row xl:items-center xl:justify-between"
          style={{ borderColor: t.cardBorder }}
        >
          <div>
            <h2 className="text-[15px] font-semibold" style={{ color: t.textPrimary }}>
              Client-wise verification summary
            </h2>
            <p className="mt-1 text-[12px]" style={{ color: t.textMuted }}>
              Candidate and verification totals grouped by client.
            </p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-end">
            <label className="flex flex-col gap-1 text-[10px] font-medium" style={{ color: t.textMuted }}>
              Candidates added from
              <input
                type="date"
                value={candidateAddedFrom}
                max={candidateAddedTo || undefined}
                onChange={(event) => setCandidateAddedFrom(event.target.value)}
                className="min-h-10 rounded-lg border bg-transparent px-2.5 text-xs"
                style={{ borderColor: t.cardBorder, color: t.textPrimary }}
              />
            </label>
            <label className="flex flex-col gap-1 text-[10px] font-medium" style={{ color: t.textMuted }}>
              Candidates added to
              <input
                type="date"
                value={candidateAddedTo}
                min={candidateAddedFrom || undefined}
                onChange={(event) => setCandidateAddedTo(event.target.value)}
                className="min-h-10 rounded-lg border bg-transparent px-2.5 text-xs"
                style={{ borderColor: t.cardBorder, color: t.textPrimary }}
              />
            </label>
            <button
              type="button"
              onClick={applyCandidateDateFilter}
              disabled={clientCaseSummaryLoading}
              className="min-h-10 rounded-lg bg-[var(--primary)] px-3 py-2 text-xs font-semibold text-[var(--primary-foreground)] disabled:opacity-50"
            >
              Apply
            </button>
            <button
              type="button"
              onClick={clearCandidateDateFilter}
              disabled={clientCaseSummaryLoading && !candidateAddedFrom && !candidateAddedTo}
              className="min-h-10 rounded-lg border px-3 py-2 text-xs font-semibold disabled:opacity-50"
              style={{ borderColor: t.cardBorder, color: t.textPrimary }}
            >
              Clear
            </button>
            <button
              type="button"
              onClick={() => void downloadClientCaseSummary()}
              disabled={exportingClientSummary || clientCaseSummaryLoading}
              className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold disabled:opacity-50"
              style={{ borderColor: t.cardBorder, color: t.textPrimary }}
            >
              <Download size={14} />
              {exportingClientSummary ? 'Preparing Excel…' : 'Download Excel'}
            </button>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-px border-b sm:grid-cols-4" style={{ borderColor: t.cardBorder, background: t.cardBorder }}>
          {[
            { label: 'Candidates', value: clientCaseSummary?.totals.candidates ?? 0, accent: ACCENTS.sky },
            { label: 'Cases proceeded', value: clientCaseSummary?.totals.casesProceeded ?? 0, accent: ACCENTS.violet },
            { label: 'Cases completed', value: clientCaseSummary?.totals.casesCompleted ?? 0, accent: ACCENTS.teal },
            { label: 'Checks completed', value: `${clientCaseSummary?.totals.checksCompleted ?? 0} / ${clientCaseSummary?.totals.checksTotal ?? 0}`, accent: ACCENTS.amber },
          ].map((metric) => (
            <div key={metric.label} className="px-4 py-3" style={{ background: t.cardBg }}>
              <p className="text-[10px] font-semibold uppercase tracking-wide" style={{ color: t.textMuted }}>
                {metric.label}
              </p>
              <p className="mt-1 text-lg font-bold tabular-nums" style={{ color: metric.accent }}>
                {clientCaseSummaryLoading ? '—' : metric.value}
              </p>
            </div>
          ))}
        </div>
        {clientCaseSummaryError && (
          <p role="alert" className="px-5 py-3 text-xs text-rose-600">
            {clientCaseSummaryError}
          </p>
        )}
        <div className="max-w-full overflow-x-auto overscroll-x-contain">
          <table className="w-full min-w-[1000px] text-left text-xs">
            <thead className="text-[10px] uppercase tracking-wider" style={{ background: t.divide, color: t.textMuted }}>
              <tr>
                {[
                  'Client',
                  'Candidates',
                  'Cases proceeded',
                  'In progress',
                  'Completed',
                  'Case completion',
                  'Checks done / total',
                  'Check completion',
                ].map((heading) => (
                  <th key={heading} className="whitespace-nowrap px-4 py-3 font-semibold">
                    {heading}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {clientCaseSummaryLoading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center" style={{ color: t.textMuted }}>
                    Loading client case summary…
                  </td>
                </tr>
              ) : clientCaseSummary?.clients.length ? (
                clientCaseSummary.clients.map((client) => (
                  <tr
                    key={client.clientId}
                    className="border-t"
                    style={{ borderColor: t.cardBorder, color: t.textPrimary }}
                  >
                    <td className="whitespace-nowrap px-4 py-3 font-semibold">{client.clientName}</td>
                    <td className="px-4 py-3 text-center font-bold tabular-nums" style={{ color: ACCENTS.sky }}>
                      {client.candidates}
                    </td>
                    <td className="px-4 py-3 text-center font-semibold tabular-nums">{client.casesProceeded}</td>
                    <td className="px-4 py-3 text-center font-semibold tabular-nums" style={{ color: ACCENTS.amber }}>
                      {client.casesInProgress}
                    </td>
                    <td className="px-4 py-3 text-center font-semibold tabular-nums" style={{ color: ACCENTS.teal }}>
                      {client.casesCompleted}
                    </td>
                    <td className="px-4 py-3 text-center font-semibold tabular-nums">
                      {client.casesProceeded
                        ? `${Math.round((client.casesCompleted / client.casesProceeded) * 100)}%`
                        : '0%'}
                    </td>
                    <td className="px-4 py-3 text-center font-semibold tabular-nums">
                      <span style={{ color: ACCENTS.teal }}>{client.checksCompleted}</span>
                      <span style={{ color: t.textMuted }}> / {client.checksTotal}</span>
                    </td>
                    <td className="px-4 py-3 text-center font-semibold tabular-nums">
                      {client.checksTotal
                        ? `${Math.round((client.checksCompleted / client.checksTotal) * 100)}%`
                        : '0%'}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center" style={{ color: t.textMuted }}>
                    No client or candidate records found.
                  </td>
                </tr>
              )}
            </tbody>
            {clientCaseSummary && !clientCaseSummaryLoading && (
              <tfoot>
                <tr className="border-t-2 font-bold" style={{ borderColor: t.cardBorder, background: t.divide, color: t.textPrimary }}>
                  <td className="whitespace-nowrap px-4 py-3">All clients</td>
                  <td className="px-4 py-3 text-center tabular-nums">{clientCaseSummary.totals.candidates}</td>
                  <td className="px-4 py-3 text-center tabular-nums">{clientCaseSummary.totals.casesProceeded}</td>
                  <td className="px-4 py-3 text-center tabular-nums">{clientCaseSummary.totals.casesInProgress}</td>
                  <td className="px-4 py-3 text-center tabular-nums">{clientCaseSummary.totals.casesCompleted}</td>
                  <td className="px-4 py-3 text-center tabular-nums">
                    {clientCaseSummary.totals.casesProceeded
                      ? `${Math.round((clientCaseSummary.totals.casesCompleted / clientCaseSummary.totals.casesProceeded) * 100)}%`
                      : '0%'}
                  </td>
                  <td className="px-4 py-3 text-center tabular-nums">
                    {clientCaseSummary.totals.checksCompleted} / {clientCaseSummary.totals.checksTotal}
                  </td>
                  <td className="px-4 py-3 text-center tabular-nums">
                    {clientCaseSummary.totals.checksTotal
                      ? `${Math.round((clientCaseSummary.totals.checksCompleted / clientCaseSummary.totals.checksTotal) * 100)}%`
                      : '0%'}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
        {clientCaseSummary && clientCaseSummary.clients.length > 0 && (
          <p className="border-t px-4 py-2 text-[10px] sm:px-5" style={{ borderColor: t.cardBorder, color: t.textFaint }}>
            Candidate totals follow the selected added-date range. Cases proceeded excludes drafts and cancelled cases. Scroll horizontally to see all columns.
          </p>
        )}
      </section>

      <section aria-labelledby="action-queue-title" className="space-y-3">
        <div>
          <h2
            id="action-queue-title"
            className="text-[16px] font-semibold"
            style={{ color: t.textPrimary }}
          >
            Action queue
          </h2>
          <p className="mt-1 text-[12px]" style={{ color: t.textMuted }}>
            Open an item to continue work that needs attention.
          </p>
        </div>
        {actionCountsError && (
          <p
            role="alert"
            className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-[12px] text-rose-600"
          >
            {actionCountsError}
          </p>
        )}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
          {[
            {
              title: 'Cases awaiting review',
              value: actionCounts?.awaitingReview,
              description: 'Cases in review',
              href: '/company/bgv-cases?status=UNDER_REVIEW',
              icon: FileCheck2,
              accent: ACCENTS.amber,
            },
            {
              title: 'Checks in progress',
              value: actionCounts?.checksInProgress,
              description: 'Active verification checks',
              href: '/company/verifications',
              icon: Clock,
              accent: ACCENTS.sky,
            },
            {
              title: 'Completed reports',
              value: actionCounts?.completedReports,
              description: 'Open the report queue',
              href: '/company/reports',
              icon: FileBarChart,
              accent: ACCENTS.teal,
            },
            {
              title: 'Outstanding invoices',
              value: actionCounts?.outstandingInvoices,
              description: 'Sent or partially paid',
              href: '/company/invoices?tab=invoices',
              icon: Receipt,
              accent: ACCENTS.violet,
            },
            {
              title: 'Overdue invoices',
              value: actionCounts?.overdueInvoices,
              description: 'Past their due date',
              href: '/company/invoices?status=OVERDUE',
              icon: CalendarClock,
              accent: ACCENTS.rose,
            },
          ].map((item) => (
            <Link
              key={item.title}
              href={item.href}
              className="group rounded-2xl border p-4 transition-all hover:-translate-y-0.5 hover:shadow-md"
              style={cardStyle(t)}
            >
              <div className="flex items-start justify-between gap-3">
                <span
                  className="flex h-9 w-9 items-center justify-center rounded-lg"
                  style={chipStyle(item.accent)}
                >
                  <item.icon size={17} />
                </span>
                <ArrowRight
                  size={15}
                  className="mt-1 opacity-50 transition group-hover:translate-x-0.5 group-hover:opacity-100"
                  style={{ color: item.accent }}
                />
              </div>
              <p className="mt-4 text-[12px] font-medium" style={{ color: t.textMuted }}>
                {item.title}
              </p>
              <p
                className="mt-1 text-[26px] font-semibold tabular-nums"
                style={{ color: t.textPrimary }}
              >
                {actionCountsLoading ? (
                  <span
                    className="inline-block h-7 w-10 animate-pulse rounded"
                    style={{ background: t.skeleton }}
                  />
                ) : (
                  (item.value ?? '—')
                )}
              </p>
              <p className="mt-1 text-[10px]" style={{ color: t.textFaint }}>
                {item.description}
              </p>
            </Link>
          ))}
        </div>
        <p className="text-[11px]" style={{ color: t.textFaint }}>
          Overdue work tasks are not included yet because tasks do not currently have due dates;
          overdue invoices are tracked separately.
        </p>
      </section>

      {/* Secondary metrics strip */}
      <div
        className="rounded-2xl px-5 py-4 flex flex-wrap items-center gap-x-8 gap-y-3"
        style={cardStyle(t)}
      >
        <MiniStat label="Candidates" value={stats?.candidates} loading={loading} t={t} />
        <span className="hidden sm:block h-6 w-px" style={{ background: t.divide }} />
        <MiniStat label="Pending Cases" value={stats?.pendingCases} loading={loading} t={t} />
        <span className="hidden sm:block h-6 w-px" style={{ background: t.divide }} />
        <MiniStat label="In progress" value={stats?.inProgressCases} loading={loading} t={t} />
      </div>

      {/* AI-style insight widget (real numbers, plain-language phrasing) */}
      <AIInsightCard insights={insights} loading={loading} isDark={isDark} t={t} />

      {/* Analytics */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <PieCard
          title="Workspace Composition"
          description="Share of users, clients, candidates and BGV cases"
          data={compositionData}
          loading={loading}
          emptyLabel="No workspace data yet."
          isDark={isDark}
          accent={ACCENTS.teal}
          t={t}
        />
        <PieCard
          title="BGV Case Status"
          description="Completed vs. pending across verification cases"
          data={attemptStatusData}
          loading={loading}
          emptyLabel="No cases recorded yet."
          isDark={isDark}
          accent={ACCENTS.amber}
          t={t}
        />
      </div>

      {/* Performance overview */}
      <PerformanceOverview kpis={kpis} loading={loading} isDark={isDark} t={t} />

      {/* Schedule + activity */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <ScheduleCard items={stats?.upcomingSchedule} loading={loading} t={t} isDark={isDark} />
        <ActivityCard items={stats?.recentActivity} loading={loading} t={t} />
      </div>

      {/* Milestones */}
      <MilestonesCard completionRate={completionRate} kpis={kpis} loading={loading} t={t} />

      {/* Company snapshot */}
      <div className="rounded-2xl overflow-hidden" style={cardStyle(t)}>
        <div
          className="px-5 py-4 border-b flex items-center gap-2.5"
          style={{ borderColor: t.cardBorder }}
        >
          <div
            className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
            style={chipStyle(ACCENTS.teal)}
          >
            <Building2 size={15} />
          </div>
          <h2
            className="text-[14px] font-semibold"
            style={{ fontFamily: 'var(--font-display)', color: t.textPrimary }}
          >
            Company Snapshot
          </h2>
        </div>
        <dl>
          <Row label="Company" value={user?.company?.name ?? '—'} t={t} first />
          <Row label="Client accounts" value={loading ? '—' : String(stats?.clients ?? 0)} t={t} />
          <Row label="Team members" value={loading ? '—' : String(stats?.users ?? 0)} t={t} />
          <Row label="BGV cases" value={loading ? '—' : String(stats?.bgvCases ?? 0)} t={t} />
        </dl>
      </div>

      {/* Logged-in user */}
      <div className="rounded-2xl overflow-hidden" style={cardStyle(t)}>
        <div
          className="px-5 py-4 border-b flex items-center gap-2.5"
          style={{ borderColor: t.cardBorder }}
        >
          <div
            className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
            style={chipStyle(ACCENTS.amber)}
          >
            <ShieldCheck size={15} />
          </div>
          <h2
            className="text-[14px] font-semibold"
            style={{ fontFamily: 'var(--font-display)', color: t.textPrimary }}
          >
            Your Account
          </h2>
        </div>
        <dl>
          <Row
            label="Name"
            value={`${user?.firstName ?? ''} ${user?.lastName ?? ''}`.trim() || '—'}
            t={t}
            first
          />
          <Row label="Email" value={user?.email || '—'} t={t} />
          <Row label="Role" value={user?.role?.name || '—'} t={t} />
          <Row
            label="Status"
            t={t}
            value={
              <span
                className="inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-medium"
                style={
                  user?.status === 'ACTIVE'
                    ? chipStyle(ACCENTS.teal)
                    : {
                        background: `${ACCENTS.rose}1f`,
                        color: isDark ? ACCENTS.rose : ACCENTS.roseTextLight,
                      }
                }
              >
                {user?.status || '—'}
              </span>
            }
          />
          <Row label="Company" value={user?.company?.name ?? '—'} t={t} />
        </dl>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------
   Hero greeting
------------------------------------------------------------------- */

function DayCycleTrack({ period, accent, t }: { period: Period; accent: string; t: Tokens }) {
  return (
    <div className="flex items-center">
      {PERIOD_ORDER.map((p, i) => {
        const P = PERIODS[p];
        const active = p === period;
        return (
          <div key={p} className="flex items-center">
            <span
              title={P.greeting}
              className={`flex items-center justify-center rounded-full transition-all duration-300 ${
                active ? 'w-7 h-7' : 'w-5 h-5 opacity-50'
              }`}
              style={active ? { background: `${accent}22`, color: accent } : undefined}
            >
              <P.icon size={active ? 13 : 11} style={active ? undefined : { color: t.textFaint }} />
            </span>
            {i < PERIOD_ORDER.length - 1 && (
              <span className="h-px w-3 sm:w-4" style={{ background: `${accent}30` }} />
            )}
          </div>
        );
      })}
    </div>
  );
}

function HeroGreeting({
  period,
  theme,
  quote,
  dateLabel,
  timeLabel,
  displayName,
  role,
  isDark,
  t,
}: {
  period: Period;
  theme: (typeof PERIODS)[Period];
  quote: string;
  dateLabel: string;
  timeLabel: string;
  displayName: string;
  role?: string;
  isDark: boolean;
  t: Tokens;
}) {
  const Icon = theme.icon;
  return (
    <div
      className={`relative overflow-hidden rounded-3xl border bg-gradient-to-br ${isDark ? theme.heroDark : theme.heroLight}`}
      style={{ borderColor: t.cardBorder, background: t.cardBg }}
    >
      {/* Floating particles — ambient, decorative, low-cost CSS animation */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        {Array.from({ length: 10 }).map((_, i) => (
          <span
            key={i}
            className="absolute rounded-full opacity-[0.18] animate-[float_ease-in-out_infinite]"
            style={{
              backgroundColor: theme.accent,
              width: 6 + (i % 4) * 4,
              height: 6 + (i % 4) * 4,
              left: `${(i * 9.7) % 100}%`,
              top: `${(i * 17.3) % 100}%`,
              animationDuration: `${6 + (i % 5)}s`,
              animationDelay: `${i * 0.4}s`,
            }}
          />
        ))}
        {/* soft ambient glow anchored to the theme accent */}
        <div
          className="absolute -right-24 -top-24 h-64 w-64 rounded-full blur-3xl opacity-[0.25] pointer-events-none"
          style={{ background: theme.accent }}
        />
      </div>

      <div className="relative z-10 flex flex-col gap-5 p-6 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex items-center gap-3 mb-3">
            <div className="relative w-9 h-9 shrink-0">
              <span
                className="absolute inset-[-4px] rounded-xl animate-[spin_7s_linear_infinite] opacity-70"
                style={{
                  background: `conic-gradient(from 0deg, ${theme.accent}66, transparent 55%)`,
                  filter: 'blur(3px)',
                }}
                aria-hidden="true"
              />
              <motion.div
                initial={{ rotate: -8, scale: 0.9 }}
                animate={{ rotate: 0, scale: 1 }}
                transition={{ type: 'spring', stiffness: 200, damping: 12 }}
                className="relative w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                style={{
                  background: t.cardBg,
                  color: theme.accent,
                  border: `1px solid ${theme.accent}33`,
                }}
              >
                <Icon size={18} />
              </motion.div>
            </div>
            <div>
              <p
                className="text-[11px] uppercase tracking-[0.14em]"
                style={{ color: theme.accent, fontFamily: 'var(--font-mono)' }}
              >
                {theme.greeting}
              </p>
              <DayCycleTrack period={period} accent={theme.accent} t={t} />
            </div>
          </div>
          <h1
            className="text-[26px] font-semibold tracking-tight"
            style={{ fontFamily: 'var(--font-display)', color: t.textPrimary }}
          >
            {theme.greeting}, {displayName}
          </h1>
          <p className="text-[13.5px] mt-1" style={{ color: t.textMuted }}>
            {quote}
          </p>
          {role && (
            <span
              className="inline-flex items-center mt-3 rounded-full px-2.5 py-1 text-[11px] font-medium"
              style={chipStyle(theme.accent)}
            >
              {role}
            </span>
          )}
        </div>

        <div className="flex gap-3">
          <div className="rounded-2xl px-4 py-3 text-[13px] shrink-0" style={cardStyle(t)}>
            <span className="flex items-center gap-1.5 text-[11px]" style={{ color: t.textMuted }}>
              <Clock size={11} /> Time
            </span>
            <span
              className="text-[18px] font-semibold tabular-nums"
              style={{ fontFamily: 'var(--font-display)', color: t.textPrimary }}
            >
              {timeLabel}
            </span>
          </div>
          <div className="rounded-2xl px-4 py-3 text-[13px] shrink-0" style={cardStyle(t)}>
            <span className="flex items-center gap-1.5 text-[11px]" style={{ color: t.textMuted }}>
              <Calendar size={11} /> Date
            </span>
            <span className="text-[13px] font-medium" style={{ color: t.textPrimary }}>
              {dateLabel}
            </span>
          </div>
        </div>
      </div>

      <style>{`
        @keyframes float {
          0%, 100% { transform: translate(0, 0); }
          50% { transform: translate(6px, -10px); }
        }
      `}</style>
    </div>
  );
}

/* ------------------------------------------------------------------
   Stat cards
------------------------------------------------------------------- */

function StatCard({
  title,
  value,
  icon: Icon,
  accent,
  loading,
  t,
}: {
  title: string;
  value?: number;
  icon: LucideIcon;
  accent: string;
  loading: boolean;
  t: Tokens;
}) {
  const animated = useCountUp(value);
  return (
    <div
      className="group relative overflow-hidden rounded-2xl p-5 hover:-translate-y-0.5 hover:shadow-lg transition-all duration-200"
      style={cardStyle(t)}
    >
      <div
        className="absolute -right-8 -top-8 h-24 w-24 rounded-full opacity-[0.08] group-hover:opacity-[0.14] transition-opacity pointer-events-none"
        style={{ background: accent }}
      />
      <div
        className="relative w-9 h-9 rounded-lg flex items-center justify-center mb-4"
        style={chipStyle(accent)}
      >
        <Icon size={17} />
      </div>
      {loading ? (
        <div
          className="relative h-[26px] w-14 rounded animate-pulse"
          style={{ background: t.skeleton }}
        />
      ) : (
        <p
          className="relative text-[26px] font-semibold tracking-tight tabular-nums"
          style={{ fontFamily: 'var(--font-display)', color: t.textPrimary }}
        >
          {animated ?? '—'}
        </p>
      )}
      <p className="relative text-[12.5px] mt-1" style={{ color: t.textMuted }}>
        {title}
      </p>
    </div>
  );
}

function MiniStat({
  label,
  value,
  loading,
  t,
}: {
  label: string;
  value?: number;
  loading: boolean;
  t: Tokens;
}) {
  return (
    <div className="flex items-baseline gap-2">
      {loading ? (
        <div className="h-[18px] w-8 rounded animate-pulse" style={{ background: t.skeleton }} />
      ) : (
        <span
          className="text-[16px] font-semibold"
          style={{ fontFamily: 'var(--font-display)', color: t.textPrimary }}
        >
          {value ?? '—'}
        </span>
      )}
      <span className="text-[11.5px]" style={{ color: t.textFaint }}>
        {label}
      </span>
    </div>
  );
}

/* ------------------------------------------------------------------
   AI insight widget — typewriter over real, computed sentences
------------------------------------------------------------------- */

function AIInsightCard({
  insights,
  loading,
  isDark,
  t,
}: {
  insights: string[];
  loading: boolean;
  isDark: boolean;
  t: Tokens;
}) {
  const [index, setIndex] = useState(0);
  const [typed, setTyped] = useState('');

  useEffect(() => {
    if (insights.length === 0) return;
    setTyped('');
    const text = insights[index % insights.length];
    let i = 0;
    const typeId = setInterval(() => {
      i += 1;
      setTyped(text.slice(0, i));
      if (i >= text.length) clearInterval(typeId);
    }, 18);
    const rotateId = setTimeout(() => setIndex((v) => v + 1), 5200);
    return () => {
      clearInterval(typeId);
      clearTimeout(rotateId);
    };
  }, [index, insights]);

  if (!loading && insights.length === 0) return null;

  return (
    <div
      className="relative overflow-hidden rounded-2xl p-5 border"
      style={{
        borderColor: t.cardBorder,
        background: isDark
          ? `linear-gradient(to right, color-mix(in srgb, ${ACCENTS.teal} 8%, transparent), color-mix(in srgb, ${ACCENTS.slate} 5%, transparent))`
          : `linear-gradient(to right, color-mix(in srgb, ${ACCENTS.teal} 6%, transparent), ${t.divide})`,
      }}
    >
      {insights.length > 1 && (
        <div className="absolute top-4 right-5 flex items-center gap-1">
          {insights.map((_, i) => (
            <span
              key={i}
              className="h-1 rounded-full transition-all duration-300"
              style={{
                width: i === index % insights.length ? 14 : 5,
                background:
                  i === index % insights.length
                    ? ACCENTS.teal
                    : `color-mix(in srgb, ${ACCENTS.teal} 30%, transparent)`,
              }}
            />
          ))}
        </div>
      )}
      <div className="flex items-start gap-3">
        <div
          className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
          style={chipStyle(ACCENTS.teal)}
        >
          <Sparkles size={15} />
        </div>
        <div className="min-h-[20px] flex-1 pr-10">
          <p
            className="text-[11px] uppercase tracking-[0.1em] mb-1"
            style={{ fontFamily: 'var(--font-mono)', color: t.textFaint }}
          >
            Insight
          </p>
          {loading ? (
            <div
              className="h-[16px] w-2/3 rounded animate-pulse"
              style={{ background: t.skeleton }}
            />
          ) : (
            <p className="text-[13.5px]" style={{ color: t.textPrimary }}>
              {typed}
              <span
                className="inline-block w-[2px] h-[14px] ml-0.5 align-middle animate-pulse"
                style={{ background: ACCENTS.teal }}
              />
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------
   Pie charts
------------------------------------------------------------------- */

function PieCard({
  title,
  description,
  data,
  loading,
  emptyLabel,
  isDark,
  accent,
  t,
}: {
  title: string;
  description: string;
  data: { name: string; value: number }[];
  loading: boolean;
  emptyLabel: string;
  isDark: boolean;
  accent: string;
  t: Tokens;
}) {
  const total = data.reduce((sum, d) => sum + d.value, 0);

  return (
    <div className="rounded-2xl overflow-hidden" style={cardStyle(t)}>
      <div
        className="px-5 py-4 border-b flex items-center gap-2.5"
        style={{ borderColor: t.cardBorder }}
      >
        <div
          className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
          style={chipStyle(accent)}
        >
          <FileCheck2 size={15} />
        </div>
        <div>
          <h2
            className="text-[14px] font-semibold"
            style={{ fontFamily: 'var(--font-display)', color: t.textPrimary }}
          >
            {title}
          </h2>
          <p className="text-[11.5px]" style={{ color: t.textFaint }}>
            {description}
          </p>
        </div>
      </div>

      <div className="p-5">
        {loading ? (
          <div className="h-[220px] rounded-xl animate-pulse" style={{ background: t.skeleton }} />
        ) : total === 0 ? (
          <div
            className="h-[220px] flex items-center justify-center text-[12.5px] text-center px-6"
            style={{ color: t.textFaint }}
          >
            {emptyLabel}
          </div>
        ) : (
          <ResponsiveContainer width="100%" height={240}>
            <PieChart>
              <Pie
                data={data}
                dataKey="value"
                nameKey="name"
                cx="50%"
                cy="50%"
                innerRadius={55}
                outerRadius={85}
                paddingAngle={3}
                stroke="none"
              >
                {data.map((_, i) => (
                  <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                ))}
              </Pie>
              <Tooltip
                contentStyle={{
                  background: t.cardBg,
                  border: `1px solid ${t.cardBorder}`,
                  borderRadius: 10,
                  fontSize: 12.5,
                  color: t.textPrimary,
                }}
                itemStyle={{ color: t.textPrimary }}
              />
              <Legend
                verticalAlign="bottom"
                height={32}
                iconType="circle"
                iconSize={8}
                formatter={(value) => (
                  <span style={{ color: t.textMuted, fontSize: 12 }}>{value}</span>
                )}
              />
            </PieChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------
   Performance overview — radial KPI charts
------------------------------------------------------------------- */

function PerformanceOverview({
  kpis,
  loading,
  isDark,
  t,
}: {
  kpis: { label: string; value: number; fill: string }[];
  loading: boolean;
  isDark: boolean;
  t: Tokens;
}) {
  return (
    <div className="rounded-2xl overflow-hidden" style={cardStyle(t)}>
      <div
        className="px-5 py-4 border-b flex items-center gap-2.5"
        style={{ borderColor: t.cardBorder }}
      >
        <div
          className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
          style={chipStyle(ACCENTS.amber)}
        >
          <Activity size={15} />
        </div>
        <div>
          <h2
            className="text-[14px] font-semibold"
            style={{ fontFamily: 'var(--font-display)', color: t.textPrimary }}
          >
            Performance Overview
          </h2>
          <p className="text-[11.5px]" style={{ color: t.textFaint }}>
            Key ratios derived from current case data
          </p>
        </div>
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 p-5">
        {(loading ? Array.from({ length: 4 }) : kpis).map((kpi: any, i: number) => (
          <div key={i} className="flex flex-col items-center">
            {loading ? (
              <div
                className="h-[110px] w-[110px] rounded-full animate-pulse"
                style={{ background: t.skeleton }}
              />
            ) : (
              <ResponsiveContainer width={110} height={110}>
                <RadialBarChart
                  cx="50%"
                  cy="50%"
                  innerRadius="70%"
                  outerRadius="100%"
                  barSize={8}
                  data={[{ value: kpi.value }]}
                  startAngle={90}
                  endAngle={-270}
                >
                  <PolarAngleAxis type="number" domain={[0, 100]} angleAxisId={0} tick={false} />
                  <RadialBar
                    background={{ fill: t.divide }}
                    dataKey="value"
                    cornerRadius={8}
                    fill={kpi.fill}
                  />
                  <text
                    x="50%"
                    y="50%"
                    textAnchor="middle"
                    dominantBaseline="middle"
                    style={{ fontSize: 16, fontWeight: 600, fill: t.textPrimary }}
                  >
                    {kpi.value}%
                  </text>
                </RadialBarChart>
              </ResponsiveContainer>
            )}
            <p className="text-[11.5px] text-center mt-1" style={{ color: t.textMuted }}>
              {loading ? (
                <span
                  className="inline-block h-[12px] w-16 rounded animate-pulse"
                  style={{ background: t.skeleton }}
                />
              ) : (
                kpi.label
              )}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------
   Schedule + activity — real data when the backend provides it,
   an honest empty state otherwise (no fabricated placeholder rows).
------------------------------------------------------------------- */

function ScheduleCard({
  items,
  loading,
  t,
  isDark,
}: {
  items?: {
    time: string;
    title: string;
    subtitle: string;
    status: 'confirmed' | 'tentative' | 'due';
  }[];
  loading: boolean;
  t: Tokens;
  isDark: boolean;
}) {
  const statusStyle = (status: string): React.CSSProperties => {
    if (status === 'confirmed') return chipStyle(ACCENTS.teal);
    if (status === 'tentative')
      return {
        background: `${ACCENTS.amber}1f`,
        color: isDark ? ACCENTS.amber : ACCENTS.amberTextLight,
      };
    return {
      background: `${ACCENTS.rose}1f`,
      color: isDark ? ACCENTS.rose : ACCENTS.roseTextLight,
    };
  };
  return (
    <div className="rounded-2xl overflow-hidden" style={cardStyle(t)}>
      <div
        className="px-5 py-4 border-b flex items-center gap-2.5"
        style={{ borderColor: t.cardBorder }}
      >
        <div
          className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
          style={chipStyle(ACCENTS.sky)}
        >
          <CalendarClock size={15} />
        </div>
        <h2
          className="text-[14px] font-semibold"
          style={{ fontFamily: 'var(--font-display)', color: t.textPrimary }}
        >
          Today's Schedule
        </h2>
      </div>
      <div className="p-5">
        {loading ? (
          <div className="space-y-3">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="h-[44px] rounded-xl animate-pulse"
                style={{ background: t.skeleton }}
              />
            ))}
          </div>
        ) : !items || items.length === 0 ? (
          <div className="py-8 text-center text-[12.5px]" style={{ color: t.textFaint }}>
            Nothing scheduled for today.
          </div>
        ) : (
          <ul className="space-y-1">
            {items.map((item, i) => (
              <li
                key={i}
                className="flex items-center gap-3 py-2.5"
                style={i < items.length - 1 ? { borderBottom: `1px solid ${t.divide}` } : undefined}
              >
                <span
                  className="text-[11.5px] w-16 shrink-0 tabular-nums"
                  style={{ color: t.textFaint }}
                >
                  {item.time}
                </span>
                <div className="flex-1 min-w-0">
                  <p className="text-[13px] font-medium truncate" style={{ color: t.textPrimary }}>
                    {item.title}
                  </p>
                  <p className="text-[11.5px] truncate" style={{ color: t.textFaint }}>
                    {item.subtitle}
                  </p>
                </div>
                <span
                  className="shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-medium"
                  style={statusStyle(item.status)}
                >
                  {item.status}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function ActivityCard({
  items,
  loading,
  t,
}: {
  items?: {
    id: string;
    label: string;
    actor: string;
    timestamp: string;
    kind: 'success' | 'info' | 'warning';
  }[];
  loading: boolean;
  t: Tokens;
}) {
  const dotColor: Record<string, string> = {
    success: ACCENTS.teal,
    info: ACCENTS.slate,
    warning: ACCENTS.amber,
  };
  return (
    <div className="rounded-2xl overflow-hidden" style={cardStyle(t)}>
      <div
        className="px-5 py-4 border-b flex items-center gap-2.5"
        style={{ borderColor: t.cardBorder }}
      >
        <div
          className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
          style={chipStyle(ACCENTS.violet)}
        >
          <ClipboardList size={15} />
        </div>
        <h2
          className="text-[14px] font-semibold"
          style={{ fontFamily: 'var(--font-display)', color: t.textPrimary }}
        >
          Recent Activity
        </h2>
      </div>
      <div className="p-5">
        {loading ? (
          <div className="space-y-3">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="h-[36px] rounded-xl animate-pulse"
                style={{ background: t.skeleton }}
              />
            ))}
          </div>
        ) : !items || items.length === 0 ? (
          <div className="py-8 text-center text-[12.5px]" style={{ color: t.textFaint }}>
            No recent activity to show yet.
          </div>
        ) : (
          <ul className="relative pl-4">
            <span
              className="absolute left-[5px] top-1 bottom-1 w-px"
              style={{ background: t.divide }}
            />
            {items.map((item) => (
              <li key={item.id} className="relative pb-4 last:pb-0">
                <span
                  className="absolute -left-4 top-1 w-2 h-2 rounded-full"
                  style={{ background: dotColor[item.kind] }}
                />
                <p className="text-[13px]" style={{ color: t.textPrimary }}>
                  <span className="font-medium">{item.actor}</span> {item.label}
                </p>
                <p className="text-[11px]" style={{ color: t.textFaint }}>
                  {item.timestamp}
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------
   Milestones — real progress toward defined targets, no fake badges
------------------------------------------------------------------- */

function MilestonesCard({
  completionRate,
  kpis,
  loading,
  t,
}: {
  completionRate: number | null;
  kpis: { label: string; value: number; fill: string }[];
  loading: boolean;
  t: Tokens;
}) {
  const reportKpi = kpis.find((k) => k.label === 'Report Issuance');
  const milestones = [
    {
      icon: Trophy,
      label: 'Verification completion',
      value: completionRate ?? 0,
      goal: 100,
      celebratory: (completionRate ?? 0) >= 90,
    },
    {
      icon: Target,
      label: 'Report issuance coverage',
      value: reportKpi?.value ?? 0,
      goal: 100,
      celebratory: (reportKpi?.value ?? 0) >= 90,
    },
  ];

  return (
    <div className="rounded-2xl overflow-hidden" style={cardStyle(t)}>
      <div
        className="px-5 py-4 border-b flex items-center gap-2.5"
        style={{ borderColor: t.cardBorder }}
      >
        <div
          className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
          style={chipStyle(ACCENTS.teal)}
        >
          <Trophy size={15} />
        </div>
        <h2
          className="text-[14px] font-semibold"
          style={{ fontFamily: 'var(--font-display)', color: t.textPrimary }}
        >
          Milestones
        </h2>
      </div>
      <div className="p-5 space-y-4">
        {milestones.map((m, i) => (
          <div key={i}>
            <div className="flex items-center justify-between mb-1.5">
              <span
                className="flex items-center gap-1.5 text-[12.5px]"
                style={{ color: t.textPrimary }}
              >
                <m.icon size={13} style={{ color: m.celebratory ? ACCENTS.teal : t.textFaint }} />
                {m.label}
              </span>
              <span
                className="text-[12px] tabular-nums font-medium"
                style={{ color: m.celebratory ? ACCENTS.teal : t.textMuted }}
              >
                {loading ? '—' : `${m.value}%`}
              </span>
            </div>
            <div className="h-2 rounded-full overflow-hidden" style={{ background: t.divide }}>
              <motion.div
                initial={{ width: 0 }}
                animate={{ width: loading ? 0 : `${m.value}%` }}
                transition={{ duration: 0.8, ease: 'easeOut' }}
                className="h-full rounded-full"
                style={{
                  background: m.celebratory ? ACCENTS.teal : ACCENTS.slate,
                  boxShadow: m.celebratory ? `0 0 10px ${ACCENTS.teal}` : undefined,
                }}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function Row({
  label,
  value,
  t,
  first,
}: {
  label: string;
  value: React.ReactNode;
  t: Tokens;
  first?: boolean;
}) {
  return (
    <div
      className="flex items-center justify-between px-5 py-3.5"
      style={first ? undefined : { borderTop: `1px solid ${t.divide}` }}
    >
      <dt className="text-[13px]" style={{ color: t.textMuted }}>
        {label}
      </dt>
      <dd className="text-[13.5px]" style={{ color: t.textPrimary }}>
        {value}
      </dd>
    </div>
  );
}
