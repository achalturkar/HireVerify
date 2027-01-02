'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  CheckCircle2,
  Clock3,
  Download,
  FileCheck2,
  FileDown,
  FileText,
  Printer,
  RefreshCw,
  Target,
  TrendingUp,
  Users,
  Workflow,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAuth } from '@/src/auth/AuthProvider';
import { getCompanyAnalytics, type CompanyAnalytics } from '@/src/lib/api/companies';
import { resolveLogoUrl } from '@/src/lib/logo';

const COLORS = ['#3FDCC0', '#F2AE55', '#5EA8D9', '#B18AF2', '#FF6B6B', '#7C86C4'];
const label = (value: string) => value.replaceAll('_', ' ').replaceAll('.', ' ');
const number = (value: number) => new Intl.NumberFormat('en-IN').format(value);
const trendValue = (value: string | number | undefined) =>
  typeof value === 'number' ? value : Number(value || 0);
const csvValue = (value: string | number) => `"${String(value).replaceAll('"', '""')}"`;
const htmlValue = (value: string | number) =>
  String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
type TrendRow = {
  key: string;
  label: string;
  cases: number;
  completed: number;
  clients: number;
  candidates: number;
  checks: number;
  checksCompleted: number;
  reports: number;
};

function Metric({
  icon: Icon,
  title,
  value,
  detail,
  accent,
}: {
  icon: typeof Activity;
  title: string;
  value: string;
  detail: string;
  accent: string;
}) {
  return (
    <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm">
      <div className="flex items-center justify-between">
        <span
          className="flex h-9 w-9 items-center justify-center rounded-xl"
          style={{ backgroundColor: `${accent}1a`, color: accent }}
        >
          <Icon size={18} />
        </span>
        <TrendingUp size={15} className="text-[#3FDCC0]" />
      </div>
      <p className="mt-4 text-[12px] text-[var(--muted)]">{title}</p>
      <p className="mt-1 text-2xl font-semibold tracking-tight">{value}</p>
      <p className="mt-1 text-[11px] text-[var(--muted)]">{detail}</p>
    </div>
  );
}

function Panel({
  title,
  subtitle,
  children,
  className = '',
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm ${className}`}
    >
      <div className="mb-5">
        <h2 className="text-[15px] font-semibold">{title}</h2>
        <p className="mt-1 text-[12px] text-[var(--muted)]">{subtitle}</p>
      </div>
      {children}
    </section>
  );
}

export default function CompanyAnalyticsPage() {
  const { accessToken, user } = useAuth();
  const [period, setPeriod] = useState<'monthly' | 'yearly'>('monthly');
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());
  const [allYears, setAllYears] = useState(false);
  const [selectedBucket, setSelectedBucket] = useState('');
  const [data, setData] = useState<CompanyAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (quiet = false) => {
      if (!accessToken) return;
      if (quiet) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        setData(
          await getCompanyAnalytics(
            period,
            accessToken,
            period === 'monthly' && !allYears ? selectedYear : undefined,
            allYears,
          ),
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load company analytics.');
      } finally {
        if (quiet) setRefreshing(false);
        else setLoading(false);
      }
    },
    [accessToken, period, selectedYear, allYears],
  );

  useEffect(() => {
    const initial = window.setTimeout(() => void load(), 0);
    const timer = window.setInterval(() => void load(true), 60_000);
    return () => {
      window.clearTimeout(initial);
      window.clearInterval(timer);
    };
  }, [load]);

  if (loading)
    return (
      <div className="mx-auto max-w-7xl py-20 text-center text-[13px] text-[var(--muted)]">
        Loading company intelligence...
      </div>
    );
  if (error || !data)
    return (
      <div className="mx-auto max-w-7xl rounded-2xl border border-[#FF6B6B]/25 bg-[#FF6B6B]/10 px-5 py-4 text-[13px] text-[#FF6B6B]">
        {error || 'Analytics are unavailable.'}
      </div>
    );
  const trend: TrendRow[] = data.trends.cases.map((item, index) => ({
    key: String(item.key || ''),
    label: String(item.label || ''),
    cases: trendValue(item.cases),
    completed: trendValue(item.completed),
    clients: trendValue(data.trends.clients[index]?.clients),
    candidates: trendValue(data.trends.candidates[index]?.candidates),
    checks: trendValue(data.trends.checks[index]?.checks),
    checksCompleted: trendValue(data.trends.checks[index]?.completed),
    reports: trendValue(data.trends.reports[index]?.reports),
  }));
  const displayTrend = [...trend].reverse();
  const completed = data.summary.completedCases;
  const active = Math.max(data.summary.cases - completed, 0);
  const selected: TrendRow = displayTrend.find((item) => item.key === selectedBucket) ||
    displayTrend[0] || {
      key: '',
      label: 'Selected period',
      cases: 0,
      clients: 0,
      candidates: 0,
      checks: 0,
      checksCompleted: 0,
      reports: 0,
      completed: 0,
    };
  const selectedCheckCompletion = selected.checks
    ? Math.round((trendValue(selected.checksCompleted) / selected.checks) * 100)
    : 0;
  const failedChecks = data.summary.failedChecks;
  const pendingChecks = data.summary.pendingChecks;
  const peakMonth = trend.reduce(
    (peak, item) => (trendValue(item.checks) > trendValue(peak.checks) ? item : peak),
    trend[0] || selected,
  );
  const checkSuccessRate =
    data.summary.completedChecks + data.summary.failedChecks > 0
      ? Math.round(
          (data.summary.completedChecks /
            (data.summary.completedChecks + data.summary.failedChecks)) *
            100,
        )
      : 0;
  const reportCoverage =
    data.summary.cases > 0 ? Math.round((data.summary.reports / data.summary.cases) * 100) : 0;
  const activeWorkloadRate =
    data.summary.cases > 0 ? Math.round((active / data.summary.cases) * 100) : 0;
  const topClient = data.clients[0];
  const reportTitle =
    allYears
      ? 'All years analytics report'
      : period === 'monthly'
        ? `Monthly analytics report - ${selectedYear}`
        : 'Yearly analytics report';
  const companyName = user?.company?.name || 'Company workspace';
  const companyLogo = resolveLogoUrl(user?.company?.logoUrl);
  const reportRows = displayTrend.map((item) => [
    item.label,
    item.cases,
    item.completed,
    item.clients,
    item.candidates,
    item.checks,
    item.checksCompleted,
    item.reports,
  ]);
  const downloadReport = () => {
    const headers = [
      'Period',
      'Cases started',
      'Cases completed',
      'New clients',
      'New candidates',
      'Checks started',
      'Checks completed',
      'Reports generated',
    ];
    const csv = [headers, ...reportRows].map((row) => row.map(csvValue).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${allYears ? 'all-years' : period}-analytics-${period === 'monthly' ? selectedYear : 'history'}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };
  const downloadPdf = () => {
    const statusRows = data.statusMix
      .map(
        (item) =>
          `<div class="metric-row"><span>${htmlValue(label(item.status))}</span><strong>${item.value}</strong></div>`,
      )
      .join('');
    const checkRows = data.checkTypes
      .map(
        (item) =>
          `<tr><td>${htmlValue(label(item.type))}</td><td>${item.total}</td><td>${item.completed}</td><td>${item.failed}</td><td><div class="bar"><i style="width:${item.total ? Math.round((item.completed / item.total) * 100) : 0}%"></i></div></td></tr>`,
      )
      .join('');
    const clientRows = data.clients
      .map(
        (item) =>
          `<tr><td>${htmlValue(item.name)}</td><td>${item.cases}</td><td>${item.completed}</td><td>${item.cases ? Math.round((item.completed / item.cases) * 100) : 0}%</td></tr>`,
      )
      .join('');
    const trendRows = reportRows
      .map((row) => `<tr>${row.map((value) => `<td>${htmlValue(value)}</td>`).join('')}</tr>`)
      .join('');
    const logoMarkup = companyLogo
      ? `<img class="logo" src="${htmlValue(companyLogo)}" alt="${htmlValue(companyName)} logo">`
      : `<span class="logo-fallback">${htmlValue(companyName.slice(0, 1).toUpperCase())}</span>`;
    const reportHtml = `<!doctype html><html><head><title>${htmlValue(reportTitle)}</title><style>@page{size:A4 landscape;margin:14mm}*{box-sizing:border-box}body{font-family:Arial,Helvetica,sans-serif;color:#132238;margin:0;font-size:11px;background:#fff}.logo{width:46px;height:46px;object-fit:contain;border-radius:10px;background:#fff;padding:5px}.logo-fallback{display:flex;width:46px;height:46px;align-items:center;justify-content:center;border-radius:10px;background:#3fdcc0;color:#073b36;font-size:23px;font-weight:bold}.identity{display:flex;align-items:center;gap:12px}.company{font-size:15px;font-weight:bold;color:#132238}.eyebrow{color:#0e8c78;font-size:9px;font-weight:bold;text-transform:uppercase;letter-spacing:1.5px;margin-bottom:4px}h1{font-size:26px;margin:0 0 5px;color:#132238}h2{font-size:15px;margin:22px 0 8px;color:#0e8c78;border-bottom:2px solid #3fdcc0;padding-bottom:6px}p{color:#62738a;margin:4px 0}.header{display:flex;justify-content:space-between;border-radius:12px;background:linear-gradient(120deg,#e9fffa,#eef5ff 60%,#fff1da);border:1px solid #b8e9df;padding:16px 18px}.generated{text-align:right;color:#62738a}.cards{display:grid;grid-template-columns:repeat(5,1fr);gap:9px;margin-top:16px}.card{border:1px solid #d9e2ec;border-top:4px solid #3fdcc0;border-radius:8px;padding:11px;background:#f8fbfd}.card:nth-child(2){border-top-color:#f2ae55}.card:nth-child(3){border-top-color:#5ea8d9}.card:nth-child(4){border-top-color:#b18af2}.card:nth-child(5){border-top-color:#ff6b6b}.card b{display:block;font-size:20px;margin-top:7px;color:#132238}.label{color:#62738a;font-size:10px;text-transform:uppercase;letter-spacing:.6px}.grid{display:grid;grid-template-columns:1.2fr .8fr;gap:18px}.panel{border:1px solid #d9e2ec;border-radius:8px;padding:12px;background:#fff}.bars{display:flex;align-items:end;gap:7px;height:130px;border-bottom:1px solid #b9c6d4;padding:8px 4px 0}.bar-col{flex:1;text-align:center;height:100%;display:flex;flex-direction:column;justify-content:end}.bar-col i{display:block;background:linear-gradient(180deg,#3fdcc0,#5ea8d9);border-radius:4px 4px 0 0;min-height:2px}.bar-col small{font-size:8px;color:#62738a;margin-top:4px;white-space:nowrap}.bar-col em{font-style:normal;font-size:8px;color:#132238;margin-bottom:3px}table{border-collapse:collapse;width:100%;margin-top:8px}th,td{border:1px solid #d9e2ec;padding:7px;text-align:left}th{background:#eaf7f5;color:#0e6f64;font-size:9px;text-transform:uppercase;letter-spacing:.4px}.metric-row{display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid #edf1f5}.metric-row span{color:#62738a}.bar{width:90px;height:6px;background:#edf1f5;border-radius:4px}.bar i{display:block;height:100%;background:#f2ae55;border-radius:4px}.footer{margin-top:25px;border-top:1px solid #d9e2ec;padding-top:10px;color:#62738a;font-size:9px}</style></head><body><div class="header"><div class="identity">${logoMarkup}<div><div class="eyebrow">${htmlValue(companyName)} · Company intelligence</div><h1>${htmlValue(reportTitle)}</h1><p>Operational performance report covering cases, candidates, clients, checks, and generated reports.</p></div></div><div class="generated">Generated<br>${htmlValue(new Date().toLocaleString())}<br>${data.summary.cases} total cases</div></div><div class="cards"><div class="card"><span class="label">Cases</span><b>${data.summary.cases}</b><p>${active} active</p></div><div class="card"><span class="label">Cases completed</span><b>${data.summary.completedCases}</b><p>${data.summary.completionRate}% completion rate</p></div><div class="card"><span class="label">Checks completed</span><b>${data.summary.completedChecks}</b><p>${data.summary.pendingChecks} pending · ${data.summary.failedChecks} failed</p></div><div class="card"><span class="label">Candidates</span><b>${data.summary.candidates}</b><p>${data.growth.candidates} new in range</p></div><div class="card"><span class="label">Reports</span><b>${data.summary.reports}</b><p>${reportCoverage}% case coverage</p></div></div><h2>Trend overview</h2><div class="panel"><div class="bars">${displayTrend
      .map((item) => {
        const max = Math.max(...displayTrend.map((entry) => entry.cases), 1);
        return `<div class="bar-col"><em>${item.cases}</em><i style="height:${Math.max(3, Math.round((item.cases / max) * 100))}%"></i><small>${htmlValue(item.label)}</small></div>`;
      })
      .join(
        '',
      )}</div><p>Bars show cases started by period. Completed cases: ${completed}; average turnaround: ${data.summary.averageTurnaroundDays} days.</p></div><h2>Case and check detail</h2><div class="grid"><div class="panel"><table><thead><tr><th>Period</th><th>Cases started</th><th>Cases done</th><th>Clients</th><th>Candidates</th><th>Checks started</th><th>Checks done</th><th>Reports</th></tr></thead><tbody>${trendRows}</tbody></table></div><div class="panel"><div class="label">Case status mix</div>${statusRows}</div></div><h2>Verification performance</h2><div class="panel"><table><thead><tr><th>Check type</th><th>Total</th><th>Completed</th><th>Failed</th><th>Completion</th></tr></thead><tbody>${checkRows || '<tr><td colspan="5">No verification checks recorded.</td></tr>'}</tbody></table></div><h2>Client performance</h2><div class="panel"><table><thead><tr><th>Client</th><th>Cases</th><th>Completed</th><th>Completion rate</th></tr></thead><tbody>${clientRows || '<tr><td colspan="4">No client activity recorded.</td></tr>'}</tbody></table></div><div class="footer">${htmlValue(companyName)} · This report is generated from the company analytics workspace and reflects the selected month/year scope.</div></body></html>`;
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      window.alert('Please allow pop-ups to generate the PDF report.');
      return;
    }
    printWindow.document.open();
    printWindow.document.write(reportHtml);
    printWindow.document.close();
    let printed = false;
    const printWhenReady = () => {
      if (printed || printWindow.closed) return;
      printed = true;
      printWindow.focus();
      printWindow.print();
    };
    printWindow.addEventListener('load', printWhenReady, { once: true });
    window.setTimeout(printWhenReady, 800);
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-[var(--primary)]/25 bg-[var(--primary)]/10 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--primary)]">
            <BarChart3 size={13} /> Company intelligence
          </div>
          <h1 className="text-[30px] font-semibold tracking-tight">Performance analytics</h1>
          <p className="mt-1 text-[13px] text-[var(--muted)]">
            See how your verification operation grows, performs, and delivers.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg border border-[var(--border)] bg-[var(--surface)] p-1">
            <button
              type="button"
              onClick={() => {
                setPeriod('monthly');
                setAllYears(false);
              }}
              className={`rounded-md px-3 py-1.5 text-[12px] font-semibold ${period === 'monthly' ? 'bg-[var(--primary)] text-[var(--primary-foreground)]' : 'text-[var(--muted)]'}`}
            >
              Monthly
            </button>
            <button
              type="button"
              onClick={() => {
                setPeriod('yearly');
                setAllYears(false);
              }}
              className={`rounded-md px-3 py-1.5 text-[12px] font-semibold ${period === 'yearly' ? 'bg-[var(--primary)] text-[var(--primary-foreground)]' : 'text-[var(--muted)]'}`}
            >
              Yearly
            </button>
          </div>
          {(period === 'monthly' || allYears) && (
            <select
              value={allYears ? 'all' : selectedYear}
              onChange={(event) => {
                if (event.target.value === 'all') {
                  setPeriod('yearly');
                  setAllYears(true);
                  setSelectedBucket('');
                  return;
                }
                setSelectedYear(Number(event.target.value));
                setPeriod('monthly');
                setAllYears(false);
                setSelectedBucket('');
              }}
              className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-[12px] font-semibold"
            >
              <option value="all">All years</option>
              {Array.from({ length: 6 }, (_, index) => new Date().getFullYear() - index).map(
                (year) => (
                  <option key={year} value={year}>
                    {year}
                  </option>
                ),
              )}
            </select>
          )}
          <button
            type="button"
            onClick={() => void load(true)}
            disabled={refreshing}
            aria-label="Refresh analytics"
            title="Refresh analytics"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--foreground)] disabled:opacity-50"
          >
            <RefreshCw size={15} className={refreshing ? 'animate-spin' : ''} />
          </button>
        </div>
      </header>
      <section className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] px-5 py-4">
          <div>
            <p className="text-[13px] font-semibold">
              {period === 'monthly'
                ? `Historical months in ${selectedYear}`
                : allYears
                  ? 'All historical years'
                  : 'Historical year-by-year view'}
            </p>
            <p className="mt-1 text-[11px] text-[var(--muted)]">
              Actual recorded activity only, with the latest available period first.
            </p>
          </div>
          <span className="rounded-full bg-[var(--primary)]/10 px-3 py-1 text-[11px] font-semibold text-[var(--primary)]">
            Selected: {selected.label}
          </span>
        </div>
        <div className="flex gap-2 overflow-x-auto p-3">
          {displayTrend.map((item) => (
            <button
              type="button"
              key={item.key}
              onClick={() => setSelectedBucket(String(item.key))}
              className={`min-w-[110px] rounded-xl border px-3 py-2.5 text-left transition-colors ${selected.key === item.key ? 'border-[var(--primary)] bg-[var(--primary)]/10' : 'border-[var(--border)] hover:bg-[var(--surface-muted)]'}`}
            >
              <span className="block text-[11px] font-semibold text-[var(--muted)]">
                {item.label}
              </span>
              <span className="mt-1 block text-lg font-semibold">
                {number(trendValue(item.cases))}
              </span>
              <span className="block text-[10px] text-[var(--muted)]">cases started</span>
              <span className="mt-1 block text-[10px] font-semibold text-[#3FDCC0]">
                {number(trendValue(item.completed))} cases done
              </span>
              <span className="block text-[10px] text-[var(--muted)]">
                {number(trendValue(item.checksCompleted))} checks done
              </span>
            </button>
          ))}
        </div>
      </section>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <Metric
          icon={FileCheck2}
          title="Total BGV cases"
          value={number(data.summary.cases)}
          detail={`${number(active)} currently active`}
          accent="#3FDCC0"
        />
        <Metric
          icon={CheckCircle2}
          title="Checks completed"
          value={number(data.summary.completedChecks)}
          detail={`${number(data.summary.checks)} total checks recorded`}
          accent="#F2AE55"
        />
        <Metric
          icon={Users}
          title="Candidates"
          value={number(data.summary.candidates)}
          detail={`+${number(data.growth.candidates)} new candidates in period`}
          accent="#5EA8D9"
        />
        <Metric
          icon={Target}
          title="Reports issued"
          value={number(data.summary.reports)}
          detail={`${number(data.summary.auditEvents)} tracked audit events`}
          accent="#B18AF2"
        />
        <Metric
          icon={Clock3}
          title="Avg. turnaround"
          value={`${data.summary.averageTurnaroundDays}d`}
          detail="From initiation to completion"
          accent="#FF6B6B"
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <Metric
          icon={FileCheck2}
          title={`${selected.label} cases`}
          value={number(trendValue(selected.cases))}
          detail={`${number(trendValue(selected.completed))} cases completed`}
          accent="#3FDCC0"
        />
        <Metric
          icon={CheckCircle2}
          title={`${selected.label} checks`}
          value={number(trendValue(selected.checksCompleted))}
          detail={`${number(trendValue(selected.checks))} checks started`}
          accent="#F2AE55"
        />
        <Metric
          icon={Target}
          title="Selected-period rate"
          value={`${selectedCheckCompletion}%`}
          detail="Checks completed against started"
          accent="#5EA8D9"
        />
        <Metric
          icon={Workflow}
          title="Pending checks"
          value={number(pendingChecks)}
          detail={`${number(failedChecks)} failed checks need attention`}
          accent="#FF6B6B"
        />
        <Metric
          icon={TrendingUp}
          title="Peak verification period"
          value={String(peakMonth.label)}
          detail={`${number(trendValue(peakMonth.checksCompleted))} checks completed`}
          accent="#B18AF2"
        />
      </div>
      <Panel
        title="Executive insights"
        subtitle="A quick operating readout for workload planning and service quality decisions."
      >
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] p-4">
            <div className="flex items-center justify-between">
              <p className="text-[12px] font-semibold">Case completion</p>
              <CheckCircle2 size={16} className="text-[#3FDCC0]" />
            </div>
            <p className="mt-3 text-2xl font-semibold">{data.summary.completionRate}%</p>
            <p className="mt-1 text-[11px] text-[var(--muted)]">
              {number(completed)} of {number(data.summary.cases)} cases done
            </p>
            <div className="mt-3 h-1.5 rounded-full bg-[var(--border)]">
              <div
                className="h-full rounded-full bg-[#3FDCC0]"
                style={{ width: `${data.summary.completionRate}%` }}
              />
            </div>
          </div>
          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] p-4">
            <div className="flex items-center justify-between">
              <p className="text-[12px] font-semibold">Check success rate</p>
              <Target size={16} className="text-[#F2AE55]" />
            </div>
            <p className="mt-3 text-2xl font-semibold">{checkSuccessRate}%</p>
            <p className="mt-1 text-[11px] text-[var(--muted)]">
              Completed checks versus failed checks
            </p>
            <div className="mt-3 h-1.5 rounded-full bg-[var(--border)]">
              <div
                className="h-full rounded-full bg-[#F2AE55]"
                style={{ width: `${checkSuccessRate}%` }}
              />
            </div>
          </div>
          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] p-4">
            <div className="flex items-center justify-between">
              <p className="text-[12px] font-semibold">Active workload</p>
              <Workflow size={16} className="text-[#FF6B6B]" />
            </div>
            <p className="mt-3 text-2xl font-semibold">{activeWorkloadRate}%</p>
            <p className="mt-1 text-[11px] text-[var(--muted)]">
              {number(active)} cases still in progress
            </p>
            <div className="mt-3 h-1.5 rounded-full bg-[var(--border)]">
              <div
                className="h-full rounded-full bg-[#FF6B6B]"
                style={{ width: `${activeWorkloadRate}%` }}
              />
            </div>
          </div>
          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] p-4">
            <div className="flex items-center justify-between">
              <p className="text-[12px] font-semibold">Report coverage</p>
              <FileCheck2 size={16} className="text-[#B18AF2]" />
            </div>
            <p className="mt-3 text-2xl font-semibold">{reportCoverage}%</p>
            <p className="mt-1 text-[11px] text-[var(--muted)]">
              {number(data.summary.reports)} reports across {number(data.summary.cases)} cases
            </p>
            <div className="mt-3 h-1.5 rounded-full bg-[var(--border)]">
              <div
                className="h-full rounded-full bg-[#B18AF2]"
                style={{ width: `${Math.min(reportCoverage, 100)}%` }}
              />
            </div>
          </div>
        </div>
        <div className="mt-4 grid gap-3 md:grid-cols-3">
          <div className="rounded-xl border border-[var(--border)] px-4 py-3">
            <p className="text-[11px] uppercase tracking-[0.1em] text-[var(--muted)]">
              Attention queue
            </p>
            <p className="mt-1 text-[13px] font-semibold">
              {number(pendingChecks + failedChecks)} checks need review
            </p>
            <p className="mt-1 text-[11px] text-[var(--muted)]">
              Pending plus failed verification work.
            </p>
          </div>
          <div className="rounded-xl border border-[var(--border)] px-4 py-3">
            <p className="text-[11px] uppercase tracking-[0.1em] text-[var(--muted)]">
              Largest client workload
            </p>
            <p className="mt-1 truncate text-[13px] font-semibold">
              {topClient?.name || 'No client data'}
            </p>
            <p className="mt-1 text-[11px] text-[var(--muted)]">
              {topClient
                ? `${topClient.cases} cases · ${topClient.completed} complete`
                : 'No cases recorded.'}
            </p>
          </div>
          <div className="rounded-xl border border-[var(--border)] px-4 py-3">
            <p className="text-[11px] uppercase tracking-[0.1em] text-[var(--muted)]">
              Planning signal
            </p>
            <p className="mt-1 text-[13px] font-semibold">
              {data.summary.averageTurnaroundDays <= 7
                ? 'Healthy turnaround'
                : 'Review turnaround time'}
            </p>
            <p className="mt-1 text-[11px] text-[var(--muted)]">
              Average completion time: {data.summary.averageTurnaroundDays} days.
            </p>
          </div>
        </div>
      </Panel>
      <Panel
        title="Operational momentum"
        subtitle={`Cases, candidates, checks, and reports across the selected ${period} view.`}
        className="min-h-[360px]"
      >
        <ResponsiveContainer width="100%" height={270}>
          <AreaChart data={trend} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
            <defs>
              <linearGradient id="caseFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#3FDCC0" stopOpacity={0.32} />
                <stop offset="100%" stopColor="#3FDCC0" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke="var(--border)" vertical={false} />
            <XAxis
              dataKey="label"
              tick={{ fontSize: 11, fill: 'var(--muted)' }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              tick={{ fontSize: 11, fill: 'var(--muted)' }}
              axisLine={false}
              tickLine={false}
              allowDecimals={false}
            />
            <Tooltip
              contentStyle={{
                borderRadius: 10,
                border: '1px solid var(--border)',
                background: 'var(--surface)',
                fontSize: 12,
              }}
            />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            <Area
              type="monotone"
              dataKey="cases"
              name="Cases"
              stroke="#3FDCC0"
              fill="url(#caseFill)"
              strokeWidth={2}
            />
            <Line
              type="monotone"
              dataKey="candidates"
              name="Candidates"
              stroke="#5EA8D9"
              strokeWidth={2}
              dot={false}
            />
            <Line
              type="monotone"
              dataKey="checks"
              name="Checks"
              stroke="#F2AE55"
              strokeWidth={2}
              dot={false}
            />
            <Line
              type="monotone"
              dataKey="reports"
              name="Reports"
              stroke="#B18AF2"
              strokeWidth={2}
              dot={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      </Panel>
      <Panel
        title="Client and candidate growth"
        subtitle={`New clients and candidates added in each ${period === 'monthly' ? 'month' : 'year'}.`}
      >
        <ResponsiveContainer width="100%" height={270}>
          <BarChart data={trend} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
            <CartesianGrid stroke="var(--border)" vertical={false} />
            <XAxis
              dataKey="label"
              tick={{ fontSize: 11, fill: 'var(--muted)' }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              tick={{ fontSize: 11, fill: 'var(--muted)' }}
              axisLine={false}
              tickLine={false}
              allowDecimals={false}
            />
            <Tooltip
              contentStyle={{
                borderRadius: 10,
                border: '1px solid var(--border)',
                background: 'var(--surface)',
                fontSize: 12,
              }}
            />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            <Bar dataKey="clients" name="Clients" fill="#F2AE55" radius={[4, 4, 0, 0]} />
            <Bar dataKey="candidates" name="Candidates" fill="#5EA8D9" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <div className="rounded-lg bg-[var(--surface-muted)] px-3 py-2">
            <p className="text-[10px] uppercase tracking-[0.1em] text-[var(--muted)]">
              Selected period clients
            </p>
            <p className="mt-1 text-lg font-semibold">{number(selected.clients)}</p>
          </div>
          <div className="rounded-lg bg-[var(--surface-muted)] px-3 py-2">
            <p className="text-[10px] uppercase tracking-[0.1em] text-[var(--muted)]">
              Selected period candidates
            </p>
            <p className="mt-1 text-lg font-semibold">{number(selected.candidates)}</p>
          </div>
        </div>
      </Panel>
      <Panel
        title="Generate analytics report"
        subtitle={`Create a PDF or CSV report for ${period === 'monthly' ? selectedYear : 'all available years'}.`}
      >
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] p-4">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--primary)]/10 text-[var(--primary)]">
              <FileText size={19} />
            </span>
            <div>
              <p className="text-[13px] font-semibold">{reportTitle}</p>
              <p className="mt-1 text-[11px] text-[var(--muted)]">
                Full report: {reportRows.length} periods, charts, cases, checks, clients,
                candidates, pending work, and reports
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={downloadPdf}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--primary)] px-3.5 py-2.5 text-[12px] font-semibold text-[var(--primary-foreground)]"
            >
              <FileDown size={14} />
              Download PDF
            </button>
            <button
              type="button"
              onClick={downloadReport}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-[12px] font-semibold"
            >
              <Download size={14} />
              Download CSV
            </button>
            <button
              type="button"
              onClick={downloadPdf}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-[12px] font-semibold"
            >
              <Printer size={14} />
              Print report
            </button>
          </div>
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[820px] text-left text-[12px]">
            <thead className="border-b border-[var(--border)] text-[10px] uppercase tracking-wider text-[var(--muted)]">
              <tr>
                <th className="px-3 py-2">Period</th>
                <th className="px-3 py-2">Cases started</th>
                <th className="px-3 py-2">Cases done</th>
                <th className="px-3 py-2">New clients</th>
                <th className="px-3 py-2">New candidates</th>
                <th className="px-3 py-2">Checks started</th>
                <th className="px-3 py-2">Checks done</th>
                <th className="px-3 py-2">Reports</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {displayTrend.map((item) => (
                <tr
                  key={`report-${item.key}`}
                  className={item.key === selected.key ? 'bg-[var(--primary)]/5 font-semibold' : ''}
                >
                  <td className="px-3 py-2.5">{item.label}</td>
                  <td className="px-3 py-2.5">{number(item.cases)}</td>
                  <td className="px-3 py-2.5 text-[#3FDCC0]">{number(item.completed)}</td>
                  <td className="px-3 py-2.5">{number(item.clients)}</td>
                  <td className="px-3 py-2.5">{number(item.candidates)}</td>
                  <td className="px-3 py-2.5">{number(item.checks)}</td>
                  <td className="px-3 py-2.5 text-[#F2AE55]">{number(item.checksCompleted)}</td>
                  <td className="px-3 py-2.5">{number(item.reports)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
      <div className="grid gap-6 xl:grid-cols-[1.15fr_0.85fr]">
        <Panel
          title="Verification mix"
          subtitle="Which checks your operation runs most often, and how they perform."
        >
          <div className="grid gap-5 md:grid-cols-[220px_1fr]">
            <div className="h-[220px]">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={data.checkTypes}
                    dataKey="total"
                    nameKey="type"
                    innerRadius={58}
                    outerRadius={86}
                    paddingAngle={3}
                  >
                    {data.checkTypes.map((item, index) => (
                      <Cell key={item.type} fill={COLORS[index % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      borderRadius: 10,
                      border: '1px solid var(--border)',
                      background: 'var(--surface)',
                      fontSize: 12,
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="space-y-3">
              {data.checkTypes.slice(0, 6).map((item, index) => (
                <div key={item.type}>
                  <div className="mb-1 flex items-center justify-between text-[12px]">
                    <span className="flex items-center gap-2">
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ background: COLORS[index % COLORS.length] }}
                      />
                      {label(item.type)}
                    </span>
                    <span className="font-semibold">{number(item.total)}</span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-[var(--surface-muted)]">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${item.total ? (item.completed / item.total) * 100 : 0}%`,
                        background: COLORS[index % COLORS.length],
                      }}
                    />
                  </div>
                  <p className="mt-1 text-[10px] text-[var(--muted)]">
                    {item.completed} completed · {item.failed} failed
                  </p>
                </div>
              ))}
            </div>
          </div>
        </Panel>
        <Panel title="Case status mix" subtitle="Current workload distribution across every case.">
          <div className="h-[250px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={data.statusMix.map((item) => ({ ...item, status: label(item.status) }))}
                layout="vertical"
                margin={{ left: 12, right: 12 }}
              >
                <CartesianGrid stroke="var(--border)" horizontal={false} />
                <XAxis
                  type="number"
                  allowDecimals={false}
                  tick={{ fontSize: 11, fill: 'var(--muted)' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="status"
                  width={105}
                  tick={{ fontSize: 10, fill: 'var(--muted)' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    borderRadius: 10,
                    border: '1px solid var(--border)',
                    background: 'var(--surface)',
                    fontSize: 12,
                  }}
                />
                <Bar dataKey="value" name="Cases" radius={[0, 5, 5, 0]} fill="#3FDCC0" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </div>
      <div className="grid gap-6 xl:grid-cols-[1.1fr_0.9fr]">
        <Panel
          title="Client performance"
          subtitle="Top clients by case volume, with completion progress."
        >
          <div className="space-y-4">
            {data.clients.length === 0 ? (
              <p className="py-8 text-center text-[13px] text-[var(--muted)]">
                No client activity yet.
              </p>
            ) : (
              data.clients.map((client, index) => (
                <div key={client.name} className="flex items-center gap-3">
                  <span className="w-5 text-center text-[11px] font-semibold text-[var(--muted)]">
                    {index + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="mb-1 flex justify-between gap-3 text-[12px]">
                      <span className="truncate font-semibold">{client.name}</span>
                      <span className="text-[var(--muted)]">
                        {client.completed}/{client.cases} complete
                      </span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-[var(--surface-muted)]">
                      <div
                        className="h-full rounded-full bg-[var(--primary)]"
                        style={{
                          width: `${client.cases ? (client.completed / client.cases) * 100 : 0}%`,
                        }}
                      />
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </Panel>
        <Panel
          title="Workspace growth"
          subtitle="New operating capacity in the selected time window."
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] p-4">
              <Users size={18} className="text-[#5EA8D9]" />
              <p className="mt-4 text-[11px] text-[var(--muted)]">New team users</p>
              <p className="text-2xl font-semibold">{number(data.growth.users)}</p>
            </div>
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] p-4">
              <Workflow size={18} className="text-[#F2AE55]" />
              <p className="mt-4 text-[11px] text-[var(--muted)]">New clients</p>
              <p className="text-2xl font-semibold">{number(data.growth.clients)}</p>
            </div>
          </div>
          <div className="mt-4 rounded-xl border border-[var(--border)] p-4">
            <div className="flex items-center gap-2 text-[12px] font-semibold">
              <Activity size={15} className="text-[var(--primary)]" /> Live data health
            </div>
            <p className="mt-2 text-[12px] text-[var(--muted)]">
              Updated {new Date(data.generatedAt).toLocaleString()}. Refreshes automatically every
              minute.
            </p>
          </div>
        </Panel>
      </div>
      <p className="text-center text-[11px] text-[var(--muted)]">
        Analytics are based on your company workspace data and are intended for operational
        planning, workload balancing, and service quality review.
      </p>
    </div>
  );
}
