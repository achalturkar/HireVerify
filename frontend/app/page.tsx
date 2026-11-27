import Link from 'next/link';
import {
  Mail,
  ArrowRight,
  BarChart3,
  Lock,
  FileEdit,
  Send,
  Timer,
  TrendingUp,
  FileText,
  Sparkles,
  ShieldCheck,
  Fingerprint,
  Landmark,
  Briefcase,
  GraduationCap,
  Gavel,
  Siren,
  Users2,
  CreditCard,
  FlaskConical,
  Globe2,
  BadgeCheck,
  IdCard,
  Building2,
  UserCheck,
  Home,
  Truck,
  MessageSquareWarning,
  Database,
  DoorOpen,
  Factory,
  Award,
  Clock3,
  Code2,
  ShoppingBag,
  Headset,
  HeartPulse,
  ClipboardCheck,
  Quote,
  CheckCircle2,
} from 'lucide-react';
import PublicNav from '@/src/components/ui/publicnav';
import FaqAccordion from '@/src/components/ui/FaqAccordion';
import BrandMark from '@/src/components/ui/BrandMark';
import { Metadata } from 'next';

export const metadata: Metadata = {
  title: {
    absolute: 'BGV Services for Indian Employers | HireVerify',
  },

  description:
    'HireVerify by Brainhunt Ventures provides employee background verification services for employers and screening teams, including employment, address, identity, education and more.',

  keywords: [
    'background verification services India',
    'BGV services India',
    'candidate background verification',
    'employee background verification',
    'pre employment verification',
    'PAN verification',
    'UAN verification',
    'court verification',
    'employment verification',
    'address verification',
    'CIBIL verification',
    'reference checks',
    'employee screening',
  ],

  alternates: {
    canonical: '/',
  },

  openGraph: {
    title: 'BGV Services for Indian Employers | HireVerify',
    description:
      'HireVerify by Brainhunt Ventures helps employers arrange candidate background checks, including employment, address, identity, education, PAN, UAN and court verification.',
    url: 'https://hireverify.brainhuntventures.com/',
    siteName: 'HireVerify by Brainhunt Ventures',
    locale: 'en_IN',
    type: 'website',
    images: [
      {
        url: '/opengraph-image',
        width: 1200,
        height: 630,
        alt: 'HireVerify background verification services by Brainhunt Ventures',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'BGV Services for Indian Employers | HireVerify',
    description: 'Arrange candidate background checks with HireVerify by Brainhunt Ventures.',
    images: ['/opengraph-image'],
  },
};

// Shared accent palette — reused across sections for consistent, deliberate color coding
const PALETTE = [
  'var(--primary)', // identity/core accent follows platform branding
  '#0ea5e9', // sky — financial (PAN)
  'color-mix(in srgb, var(--primary) 82%, white)', // employment accent follows platform branding
  '#f59e0b', // amber — court/legal
  '#22c55e', // green — clear/verified
  '#a855f7', // purple — documents
  '#ef4444', // red — flagged/discrepancy
  '#64748b', // slate — neutral/coming soon
];

const translucent = (color: string, opacity: number) =>
  `color-mix(in srgb, ${color} ${opacity}%, transparent)`;

// ---------------------------------------------------------------------------
// Core value proposition
// ---------------------------------------------------------------------------
const FEATURES = [
  {
    icon: Timer,
    title: 'Faster verification',
    description:
      'Reduce manual coordination with digital workflows that move a case from creation to final report without spreadsheets or email chains.',
    color: PALETTE[2],
  },
  {
    icon: ShieldCheck,
    title: 'Multiple verification checks',
    description:
      'Choose checks that fit the role, including identity, address, employment, education, financial and court verification.',
    color: PALETTE[1],
  },
  {
    icon: ClipboardCheck,
    title: 'Centralized case management',
    description:
      'Every candidate, check and case lives in one dashboard, scoped correctly to the right company and client.',
    color: PALETTE[0],
  },
  {
    icon: FileText,
    title: 'Client-ready reports',
    description:
      'Generate clear, structured verification summaries for authorized client users — never shared with the candidate.',
    color: PALETTE[3],
  },
  {
    icon: Lock,
    title: 'Secure data handling',
    description:
      'Sensitive candidate information and verification findings stay behind role-based, tenant-isolated access control.',
    color: PALETTE[5],
  },
  {
    icon: BarChart3,
    title: 'Complete audit trail',
    description:
      'Every verification action, review and report event is logged — so status is always traceable, end to end.',
    color: PALETTE[4],
  },
];

// ---------------------------------------------------------------------------
// Background verification services offered to business clients.
// ---------------------------------------------------------------------------
const SERVICES: { icon: typeof ShieldCheck; title: string; description: string }[] = [
  {
    icon: ShieldCheck,
    title: 'PAN Verification',
    description: 'Review PAN details as part of a candidate identity check.',
  },
  {
    icon: Briefcase,
    title: 'UAN Verification',
    description: 'Review employment-related UAN information as part of a candidate screening.',
  },
  {
    icon: Gavel,
    title: 'Court / Litigation Verification',
    description: 'Check relevant court and litigation records for potential verification concerns.',
  },
  {
    icon: Fingerprint,
    title: 'Identity Verification',
    description: 'Compare submitted identity documents and candidate details.',
  },
  {
    icon: IdCard,
    title: 'Aadhaar Verification',
    description: 'Aadhaar checks can be arranged with required authorization and consent.',
  },
  {
    icon: Home,
    title: 'Address Verification',
    description: 'Verify current or permanent address details supplied by a candidate.',
  },
  {
    icon: Building2,
    title: 'Employment Verification',
    description: 'Verify employment history, tenure and designation with previous employers.',
  },
  {
    icon: GraduationCap,
    title: 'Education Verification',
    description: 'Check degrees, certificates and education history.',
  },
  {
    icon: Siren,
    title: 'Criminal Record Check',
    description: 'Screen relevant criminal-record sources for potential concerns.',
  },
  {
    icon: BadgeCheck,
    title: 'Police Verification',
    description: 'Coordinate police verification through applicable local processes.',
  },
  {
    icon: Users2,
    title: 'Reference Check',
    description: 'Collect structured feedback from professional references.',
  },
  {
    icon: CreditCard,
    title: 'Credit / CIBIL Check',
    description: 'Credit checks for roles where they are appropriate and authorized.',
  },
  {
    icon: FlaskConical,
    title: 'Drug Test Verification',
    description: 'Coordinate drug testing and verification of results.',
  },
  {
    icon: Globe2,
    title: 'Global Database Check',
    description: 'Screen relevant international databases and watchlists.',
  },
  {
    icon: FileText,
    title: 'Passport Verification',
    description: 'Review passport details through applicable verification channels.',
  },
  {
    icon: Truck,
    title: 'Driving Licence Verification',
    description: 'Check driving licence details where relevant to the role.',
  },
  {
    icon: Landmark,
    title: 'Vendor Verification',
    description: 'Review vendor registration and business details.',
  },
  {
    icon: UserCheck,
    title: 'Director Due Diligence',
    description: 'Review company director and signatory information.',
  },
  {
    icon: DoorOpen,
    title: 'Tenant Verification',
    description: 'Combine relevant identity, address and background checks for tenant screening.',
  },
  {
    icon: MessageSquareWarning,
    title: 'Social Media Screening',
    description: 'Review relevant public profile information.',
  },
  {
    icon: Database,
    title: 'Watchlist / DNH Check',
    description: 'Compare details with relevant watchlists and do-not-hire lists.',
  },
  {
    icon: Factory,
    title: 'Business Verification',
    description: 'Review company registration, address and ownership information.',
  },
];
const SERVICE_COUNT = SERVICES.length;

// ---------------------------------------------------------------------------
// How it works — candidate is verified, client receives the report
// ---------------------------------------------------------------------------
const STEPS = [
  {
    icon: FileEdit,
    title: 'Define the screening scope',
    description: 'Choose checks that match the role and share your required candidate details.',
    color: PALETTE[0],
  },
  {
    icon: Send,
    title: 'Collect consent and documents',
    description:
      'Get candidate authorization and gather the information needed for the selected checks.',
    color: PALETTE[1],
  },
  {
    icon: Timer,
    title: 'Complete the checks',
    description: 'Our team coordinates the selected verification checks and tracks case progress.',
    color: PALETTE[3],
  },
  {
    icon: TrendingUp,
    title: 'Review the report',
    description: 'Receive a structured summary of findings for authorized hiring decision-makers.',
    color: PALETTE[4],
  },
];

// ---------------------------------------------------------------------------
// Business teams served by HireVerify
// ---------------------------------------------------------------------------
const USE_CASES = [
  {
    icon: Users2,
    title: 'Recruitment Agencies',
    description:
      'Manage verification for candidates placed across multiple clients, without mixing data between them.',
    color: PALETTE[0],
  },
  {
    icon: Briefcase,
    title: 'Staffing Companies',
    description: 'Run the same repeatable verification workflow at scale, across every assignment.',
    color: PALETTE[1],
  },
  {
    icon: Headset,
    title: 'HR Teams',
    description: 'Streamline pre-employment verification alongside your existing hiring process.',
    color: PALETTE[3],
  },
  {
    icon: Building2,
    title: 'Enterprises',
    description: 'Centralize verification across teams and business units under one account.',
    color: PALETTE[5],
  },
  {
    icon: ShieldCheck,
    title: 'Background Verification Agencies',
    description: 'Manage cases, checks and client-facing reports from one operating system.',
    color: PALETTE[6],
  },
];

// ---------------------------------------------------------------------------
// Industries that commonly need candidate screening
// ---------------------------------------------------------------------------
const INDUSTRIES = [
  {
    icon: Code2,
    title: 'Technology & IT',
    description: 'Candidate checks for fast-moving hiring teams and technical roles.',
    color: PALETTE[0],
  },
  {
    icon: HeartPulse,
    title: 'Healthcare',
    description: 'Credential and background checks for patient-facing and clinical support roles.',
    color: PALETTE[6],
  },
  {
    icon: Landmark,
    title: 'BFSI',
    description:
      'Banking, financial services and insurance hiring with integrity-sensitive checks.',
    color: PALETTE[1],
  },
  {
    icon: ShoppingBag,
    title: 'Retail & E-commerce',
    description: 'Candidate screening for high-volume and seasonal hiring.',
    color: PALETTE[3],
  },
  {
    icon: Factory,
    title: 'Manufacturing',
    description: 'Checks for large, distributed and shop-floor workforces.',
    color: PALETTE[5],
  },
  {
    icon: Headset,
    title: 'BPO & ITES',
    description: 'Standardized screening processes for large applicant pools.',
    color: PALETTE[2],
  },
  {
    icon: Truck,
    title: 'Logistics & Supply Chain',
    description: 'Address, identity and role-related checks for field and delivery workforces.',
    color: PALETTE[7],
  },
  {
    icon: Building2,
    title: 'Real Estate & Construction',
    description: 'Personnel and vendor checks for site-based teams.',
    color: PALETTE[4],
  },
  {
    icon: GraduationCap,
    title: 'Education',
    description: 'Background and education-credential checks for academic and campus staff.',
    color: PALETTE[0],
  },
];

const INDUSTRY_STATS = [
  { value: `${INDUSTRIES.length}`, label: 'Hiring sectors' },
  { value: `${SERVICE_COUNT}`, label: 'Verification categories' },
  { value: 'Consent-led', label: 'Candidate screening' },
];

const TRUST_STATS = [
  {
    icon: ShieldCheck,
    value: `${SERVICE_COUNT}`,
    label: 'Verification service categories',
    color: PALETTE[0],
  },
  { icon: Lock, value: 'Isolated', label: 'Company & client-level tenancy', color: PALETTE[2] },
  { icon: BarChart3, value: 'Audited', label: 'Every action, tracked', color: PALETTE[3] },
  { icon: Clock3, value: '1 place', label: 'Cases, checks & reports', color: PALETTE[4] },
];

const SECURITY_POINTS = [
  {
    icon: Lock,
    title: 'Role-based access control',
    description:
      'Company admins, super admins and custom roles only see what their permissions allow.',
  },
  {
    icon: Building2,
    title: 'Company-level tenant isolation',
    description: 'One company\u2019s candidates, cases and reports are never visible to another.',
  },
  {
    icon: FileText,
    title: 'Controlled document access',
    description:
      'Candidate documents are stored and served through access-controlled, expiring links.',
  },
  {
    icon: BarChart3,
    title: 'Audit logs',
    description: 'Verification actions, reviews and report events are logged for traceability.',
  },
  {
    icon: ShieldCheck,
    title: 'Secure authentication',
    description:
      'Token-based authentication with rotation, designed to protect staff and client accounts.',
  },
];

const FAQS = [
  {
    question: 'What is HireVerify?',
    answer:
      'HireVerify by Brainhunt Ventures provides background verification services for employers and screening teams. Share your hiring requirements with us and we will help scope the checks, candidate information and reporting needed for your process.',
  },
  {
    question: 'Which verification checks are supported?',
    answer:
      'Our screening services include identity, PAN, Aadhaar, address, employment, UAN, education, court, criminal-record, police, reference, credit/CIBIL, drug-test, global database, passport, driving-licence, vendor, director, tenant, social-media, watchlist and business verification. The exact scope is confirmed with you before a case starts.',
  },
  {
    question: 'Can clients receive verification reports?',
    answer:
      'Yes. We provide a structured summary of verification findings to the authorized business contact for the engagement. Report contents depend on the checks requested and the information available for review.',
  },
  {
    question: 'Can I manage verification for multiple clients?',
    answer:
      'Yes. Recruitment agencies and screening teams can discuss workflows for multiple business clients when requesting a quotation.',
  },
  {
    question: 'Can individuals request a personal verification?',
    answer:
      'HireVerify focuses on employer and business screening requests. Contact our team to discuss an individual verification requirement.',
  },
  {
    question: 'How is candidate data protected?',
    answer:
      'We request candidate authorization for checks that require it and restrict access to candidate information to authorized people involved in the verification engagement. Contact us for details about data handling for your requirements.',
  },
  {
    question: 'Which verification providers do you use?',
    answer:
      'The process and sources vary by check type and location. We confirm the applicable verification approach with you when scoping an engagement.',
  },
  {
    question: 'How do I get a quotation?',
    answer:
      'Use the quotation form to tell us about your organization, expected candidate volume and required checks. Our team will contact you to discuss the scope and pricing.',
  },
];

function Eyebrow({ children }: { children: React.ReactNode }) {
  return (
    <p
      className="text-[11px] uppercase tracking-[0.16em] text-[var(--primary)] mb-2.5"
      style={{ fontFamily: 'var(--font-mono)' }}
    >
      {children}
    </p>
  );
}

// A quiet horizontal rule used between major sections instead of a color band —
// keeps the page reading as one continuous surface.
function SectionDivider() {
  return (
    <div className="max-w-6xl mx-auto w-full px-6">
      <div className="h-px bg-[var(--border)]" />
    </div>
  );
}

export default function HomePage() {
  return (
    <div className="public-brand-surface min-h-screen flex flex-col bg-[var(--background)] text-[var(--foreground)]">
      <PublicNav />

      <main className="flex-1">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              '@context': 'https://schema.org',
              '@type': 'Service',
              '@id': 'https://hireverify.brainhuntventures.com/#bgv-service',
              name: 'HireVerify Background Verification Services',
              serviceType: 'Employee background verification and candidate screening',
              description:
                'Background verification services for employers and screening teams, including identity, address, employment, education, financial, reference and court checks.',
              url: 'https://hireverify.brainhuntventures.com/',
              provider: {
                '@id': 'https://hireverify.brainhuntventures.com/#organization',
              },
            }),
          }}
        />
        {/* ================= HERO ================= */}
        <section className="relative overflow-hidden">
          <div className="absolute inset-x-0 -top-24 h-96 bg-[radial-gradient(circle_at_top,color-mix(in_srgb,var(--primary)_16%,transparent),transparent_60%)] pointer-events-none" />
          <div className="relative max-w-6xl mx-auto w-full px-6 pt-20 pb-16">
            <div className="grid lg:grid-cols-[1.05fr_0.95fr] gap-14 items-center">
              {/* Left: copy */}
              <div className="text-center lg:text-left">
                <div className="flex items-center justify-center lg:justify-start gap-3 mb-7">
                  <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-3xl bg-[var(--primary)]/12">
                    <BrandMark size={34} />
                  </span>
                  <span
                    className="text-[17px] font-semibold tracking-tight"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    HireVerify
                  </span>
                </div>

                <span
                  className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] text-[11px] font-medium px-3 py-1.5 mb-5"
                  style={{ color: PALETTE[4] }}
                >
                  <Award size={12} />
                  Background verification services for Indian employers
                </span>

                <h1
                  className="text-[42px] sm:text-[60px] font-bold tracking-tight leading-[1.04] text-[var(--foreground)]"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  Employee background checks
                  <br />
                  for confident{' '}
                  <span className="relative whitespace-nowrap">
                    <span className="relative z-10">hiring.</span>
                    <span
                      className="absolute left-0 right-0 bottom-[0.1em] h-[0.3em] rounded-sm -z-0"
                      style={{
                        background:
                          'linear-gradient(90deg, var(--primary), color-mix(in srgb, var(--primary) 55%, white))',
                        opacity: 0.25,
                      }}
                      aria-hidden="true"
                    />
                  </span>
                </h1>

                <p className="text-[16px] text-[var(--muted)] mt-6 max-w-xl mx-auto lg:mx-0 leading-relaxed">
                  HireVerify by Brainhunt Ventures provides candidate background verification for
                  employers and screening teams. Request identity, address, employment, education,
                  credit/CIBIL, reference, court and other checks for your hiring process.
                </p>

                <div className="flex flex-col sm:flex-row items-center justify-center lg:justify-start gap-3 mt-8">
                  <Link
                    href="/contact#contact-form"
                    className="flex items-center gap-2 rounded-full bg-[var(--primary)] text-[var(--primary-foreground)] text-[13.5px] font-semibold px-6 py-3 hover:opacity-90 transition-opacity"
                  >
                    <Quote size={16} />
                    Request a BGV quotation
                  </Link>
                  <Link
                    href="#verifications"
                    className="flex items-center gap-2 text-[13.5px] font-medium px-3 py-3 text-[var(--muted)] hover:text-[var(--foreground)] transition-colors"
                  >
                    Explore services
                    <ArrowRight size={14} />
                  </Link>
                </div>

                <div className="flex flex-wrap items-center justify-center lg:justify-start gap-x-6 gap-y-2 mt-9 text-[12.5px] text-[var(--muted)]">
                  <span className="flex items-center gap-1.5">
                    <Sparkles size={13} style={{ color: 'var(--primary)' }} />
                    Multi-tenant, company & client scoped
                  </span>
                  <span className="flex items-center gap-1.5">
                    <Sparkles size={13} style={{ color: 'var(--primary)' }} />
                    Role-based access
                  </span>
                  <span className="flex items-center gap-1.5">
                    <Sparkles size={13} style={{ color: 'var(--primary)' }} />
                    Client-ready reports
                  </span>
                  <span className="flex items-center gap-1.5">
                    <Sparkles size={13} style={{ color: 'var(--primary)' }} />
                    Full audit trail
                  </span>
                </div>
              </div>

              {/* Right: signature element — a live-looking BGV case dashboard */}
              <div className="relative mx-auto w-full max-w-sm lg:max-w-none">
                <div className="absolute -inset-6 bg-[radial-gradient(circle,color-mix(in_srgb,var(--primary)_14%,transparent),transparent_70%)] pointer-events-none" />
                <div className="relative rounded-3xl border border-[var(--border)] bg-[var(--surface)] shadow-xl p-6">
                  <div className="flex items-center justify-between mb-5">
                    <div>
                      <p
                        className="text-[10px] uppercase tracking-[0.14em] text-[var(--muted)]"
                        style={{ fontFamily: 'var(--font-mono)' }}
                      >
                        BGV Dashboard
                      </p>
                      <p
                        className="text-[14.5px] font-semibold mt-0.5"
                        style={{ fontFamily: 'var(--font-display)' }}
                      >
                        Case overview — demo data
                      </p>
                    </div>
                    <span className="flex items-center gap-1.5 rounded-full bg-[var(--primary)]/12 text-[var(--primary)] text-[11px] font-semibold px-3 py-1.5">
                      <BarChart3 size={12} />
                      Live
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mb-5">
                    {[
                      { label: 'Total cases', value: 24, color: PALETTE[0] },
                      { label: 'In progress', value: 8, color: PALETTE[1] },
                      { label: 'Completed', value: 13, color: PALETTE[4] },
                      { label: 'Needs review', value: 3, color: PALETTE[3] },
                    ].map((s) => (
                      <div
                        key={s.label}
                        className="flex flex-col items-center justify-center rounded-xl bg-[var(--surface-muted)] px-2 py-3 text-center min-h-[64px]"
                      >
                        <p
                          className="text-[19px] font-semibold leading-none"
                          style={{ fontFamily: 'var(--font-display)', color: s.color }}
                        >
                          {s.value}
                        </p>
                        <p className="text-[10px] text-[var(--muted)] leading-tight mt-1.5">
                          {s.label}
                        </p>
                      </div>
                    ))}
                  </div>

                  <div className="space-y-3 pt-1">
                    {[
                      { label: 'PAN', result: 'Verified', color: PALETTE[4] },
                      { label: 'UAN', result: 'Verified', color: PALETTE[4] },
                      { label: 'Court', result: 'No record found', color: PALETTE[2] },
                    ].map((c) => (
                      <div
                        key={c.label}
                        className="flex items-center justify-between text-[12.5px]"
                      >
                        <span className="flex items-center gap-2 text-[var(--foreground)] font-medium">
                          <CheckCircle2 size={14} style={{ color: c.color }} />
                          {c.label} verification
                        </span>
                        <span
                          className="font-semibold"
                          style={{ fontFamily: 'var(--font-mono)', color: c.color }}
                        >
                          {c.result}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="flex items-center justify-between mt-5 pt-5 border-t border-[var(--border)]">
                    <span className="text-[11.5px] text-[var(--muted)]">Overall case result</span>
                    <span
                      className="text-[15px] font-semibold px-3 py-1 rounded-full"
                      style={{
                        fontFamily: 'var(--font-display)',
                        color: PALETTE[4],
                        background: `${PALETTE[4]}1a`,
                      }}
                    >
                      Clear
                    </span>
                  </div>
                  <p className="text-[10px] text-[var(--muted)] mt-3 text-center">
                    Illustrative data — not a real candidate
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ================= TRUST STRIP ================= */}
        <section className="max-w-6xl mx-auto w-full px-6 py-10">
          <p
            className="text-center text-[12.5px] text-[var(--muted)] mb-8"
            style={{ fontFamily: 'var(--font-mono)' }}
          >
            Built for teams that take hiring seriously
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-4 divide-x divide-y sm:divide-y-0 divide-[var(--border)] rounded-2xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
            {TRUST_STATS.map(({ icon: Icon, value, label, color }) => (
              <div key={label} className="flex flex-col items-center text-center gap-2.5 px-4 py-6">
                <span
                  className="w-9 h-9 rounded-full flex items-center justify-center"
                  style={{ background: translucent(color, 12), color }}
                >
                  <Icon size={15} />
                </span>
                <p
                  className="text-[20px] font-semibold leading-none"
                  style={{ fontFamily: 'var(--font-display)', color }}
                >
                  {value}
                </p>
                <p className="text-[11.5px] text-[var(--muted)] leading-snug max-w-[9rem]">
                  {label}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* ================= CORE VALUE PROPOSITION ================= */}
        <section id="features" className="max-w-6xl mx-auto w-full px-6 py-20 scroll-mt-20">
          <div className="text-center mb-12">
            <Eyebrow>Why HireVerify</Eyebrow>
            <h2
              className="text-[26px] sm:text-[30px] font-semibold tracking-tight"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Everything you need for modern background verification
            </h2>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {FEATURES.map(({ icon: Icon, title, description, color }) => (
              <div
                key={title}
                className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-6 py-6 transition-all hover:-translate-y-0.5 hover:shadow-md"
                style={{ borderColor: translucent(color, 25) }}
              >
                <span
                  className="w-10 h-10 rounded-lg flex items-center justify-center mb-4"
                  style={{ background: translucent(color, 12), color }}
                >
                  <Icon size={18} />
                </span>
                <h3
                  className="text-[15px] font-semibold mb-1.5"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  {title}
                </h3>
                <p className="text-[13.5px] text-[var(--muted)] leading-relaxed">{description}</p>
              </div>
            ))}
          </div>
        </section>

        <SectionDivider />

        {/* ================= VERIFICATION SERVICES ================= */}
        <section id="verifications" className="max-w-6xl mx-auto w-full px-6 py-20 scroll-mt-20">
          <div className="text-center mb-4">
            <Eyebrow>Verify what matters</Eyebrow>
            <h2
              className="text-[26px] sm:text-[30px] font-semibold tracking-tight"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Background verification services
            </h2>
            <p className="text-[14px] text-[var(--muted)] mt-3 max-w-xl mx-auto leading-relaxed">
              Select the checks that fit your hiring needs. Our team will confirm the scope,
              information required and pricing for your request.
            </p>
          </div>

          <div
            className="flex items-center justify-center gap-2 mb-10 text-[12px] font-medium"
            style={{ color: PALETTE[4] }}
          >
            <CheckCircle2 size={13} />
            Discuss your required checks with our team
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {SERVICES.map(({ icon: Icon, title, description }, i) => {
              const color = PALETTE[i % PALETTE.length];
              return (
                <div
                  key={title}
                  className="group relative rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-5 py-5 transition-all hover:-translate-y-0.5 hover:shadow-md overflow-hidden"
                  style={{ borderColor: translucent(color, 25) }}
                >
                  <div
                    className="absolute -right-5 -top-5 h-16 w-16 rounded-full opacity-0 group-hover:opacity-[0.10] transition-opacity pointer-events-none"
                    style={{ background: color }}
                  />
                  <div className="flex items-start justify-between mb-3">
                    <span
                      className="w-9 h-9 rounded-lg flex items-center justify-center"
                      style={{ background: translucent(color, 12), color }}
                    >
                      <Icon size={16} />
                    </span>
                    <span
                      className="flex items-center gap-1 text-[10px] font-semibold px-2 py-1 rounded-full"
                      style={{ background: translucent(PALETTE[4], 10), color: PALETTE[4] }}
                    >
                      <CheckCircle2 size={10} />
                      On request
                    </span>
                  </div>
                  <h3
                    className="text-[13.5px] font-semibold mb-1.5"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    {title}
                  </h3>
                  <p className="text-[12.5px] text-[var(--muted)] leading-relaxed">{description}</p>
                </div>
              );
            })}
          </div>
        </section>

        <SectionDivider />

        {/* ================= HOW IT WORKS ================= */}
        <section id="how-it-works" className="max-w-5xl mx-auto w-full px-6 py-20 scroll-mt-20">
          <div className="text-center mb-12">
            <Eyebrow>How it works</Eyebrow>
            <h2
              className="text-[26px] sm:text-[30px] font-semibold tracking-tight"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Background verification, simplified
            </h2>
          </div>

          <div className="relative">
            <div
              className="hidden sm:block absolute top-5 left-[12%] right-[12%] h-px bg-gradient-to-r from-[var(--primary)] via-[#f59e0b] to-[var(--primary)] opacity-40"
              aria-hidden="true"
            />
            <div className="grid gap-8 sm:grid-cols-4 sm:gap-4 relative">
              {STEPS.map(({ icon: Icon, title, description, color }, i) => (
                <div
                  key={title}
                  className="flex flex-col items-center text-center sm:items-start sm:text-left"
                >
                  <span
                    className="relative z-10 w-10 h-10 rounded-full ring-[6px] ring-[var(--background)] flex items-center justify-center mb-3.5"
                    style={{ background: translucent(color, 13), color }}
                  >
                    <Icon size={17} />
                  </span>
                  <p
                    className="text-[10.5px] uppercase tracking-[0.12em] mb-1 font-semibold"
                    style={{ fontFamily: 'var(--font-mono)', color }}
                  >
                    Step {String(i + 1).padStart(2, '0')}
                  </p>
                  <h3
                    className="text-[14.5px] font-semibold mb-1.5"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    {title}
                  </h3>
                  <p className="text-[13px] text-[var(--muted)] leading-relaxed">{description}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ================= CLIENT BGV FLOW ================= */}
        <section className="max-w-6xl mx-auto w-full px-6 pb-20">
          <div className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] px-8 py-10">
            <div className="grid lg:grid-cols-[0.9fr_1.1fr] gap-10 items-center">
              <div>
                <Eyebrow>Client-centric verification</Eyebrow>
                <h2
                  className="text-[22px] sm:text-[26px] font-semibold tracking-tight mb-3"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  Built for client-centric verification
                </h2>
                <p className="text-[14px] text-[var(--muted)] leading-relaxed">
                  We coordinate candidate checks for your client, review the available findings and
                  provide a structured report to the authorized business contact.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2.5 text-[12px]">
                {[
                  'Client',
                  'Candidate',
                  'BGV case',
                  'Selected checks',
                  'Verification',
                  'Review',
                  'Final report',
                  'Client',
                ].map((step, i, arr) => (
                  <div key={`${step}-${i}`} className="flex items-center gap-2.5">
                    <span className="rounded-full border border-[var(--border)] bg-[var(--surface-muted)] px-3.5 py-2 font-medium whitespace-nowrap">
                      {step}
                    </span>
                    {i < arr.length - 1 && (
                      <ArrowRight size={13} className="text-[var(--muted)] shrink-0" />
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* ================= INDIVIDUAL BGV (secondary) ================= */}
        <section className="max-w-4xl mx-auto w-full px-6 pb-20">
          <div className="rounded-2xl border border-dashed border-[var(--border)] px-8 py-8 text-center">
            <h3
              className="text-[16px] font-semibold mb-1.5"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Need a personal background verification?
            </h3>
            <p className="text-[13.5px] text-[var(--muted)] max-w-lg mx-auto leading-relaxed mb-5">
              Contact our team to discuss an individual background verification requirement.
            </p>
            <Link
              href="/contact?intent=individual"
              className="inline-flex items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground)] text-[13px] font-medium px-5 py-2.5 hover:bg-[var(--surface-muted)] transition-colors"
            >
              Start individual verification
              <ArrowRight size={14} />
            </Link>
          </div>
        </section>

        <SectionDivider />

        {/* ================= DASHBOARD PREVIEW ================= */}
        <section id="dashboard" className="max-w-6xl mx-auto w-full px-6 py-20 scroll-mt-20">
          <div className="text-center mb-10">
            <Eyebrow>Product preview</Eyebrow>
            <h2
              className="text-[26px] sm:text-[30px] font-semibold tracking-tight"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              One dashboard. Complete visibility.
            </h2>
          </div>

          <div className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-6 sm:p-8 shadow-sm">
            <div className="grid sm:grid-cols-4 gap-4 mb-8">
              {[
                { label: 'Total candidates', value: 156, color: PALETTE[0] },
                { label: 'Active cases', value: 42, color: PALETTE[1] },
                { label: 'Completed', value: 103, color: PALETTE[4] },
                { label: 'Pending review', value: 11, color: PALETTE[3] },
              ].map((s) => (
                <div
                  key={s.label}
                  className="rounded-2xl bg-[var(--surface-muted)] px-4 py-4 text-center sm:text-left"
                >
                  <p
                    className="text-[24px] font-semibold"
                    style={{ fontFamily: 'var(--font-display)', color: s.color }}
                  >
                    {s.value}
                  </p>
                  <p className="text-[11.5px] text-[var(--muted)] mt-0.5">{s.label}</p>
                </div>
              ))}
            </div>

            <div className="grid lg:grid-cols-[0.8fr_1.2fr] gap-8">
              <div>
                <p
                  className="text-[11px] uppercase tracking-[0.12em] text-[var(--muted)] mb-4"
                  style={{ fontFamily: 'var(--font-mono)' }}
                >
                  Verification breakdown
                </p>
                <div className="space-y-4">
                  {[
                    { label: 'PAN', pct: 98, color: PALETTE[1] },
                    { label: 'UAN', pct: 91, color: PALETTE[2] },
                    { label: 'Court', pct: 87, color: PALETTE[3] },
                  ].map((row) => (
                    <div key={row.label}>
                      <div className="flex items-center justify-between text-[12.5px] mb-1.5">
                        <span className="font-medium">{row.label}</span>
                        <span
                          className="font-semibold"
                          style={{ fontFamily: 'var(--font-mono)', color: row.color }}
                        >
                          {row.pct}%
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-[var(--border)]/60 overflow-hidden">
                        <div
                          className="h-full rounded-full"
                          style={{ width: `${row.pct}%`, background: row.color }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <p
                  className="text-[11px] uppercase tracking-[0.12em] text-[var(--muted)] mb-4"
                  style={{ fontFamily: 'var(--font-mono)' }}
                >
                  Recent cases — demo data
                </p>
                <div className="overflow-x-auto -mx-2">
                  <table className="w-full text-[12.5px] min-w-[420px]">
                    <thead>
                      <tr className="text-left text-[var(--muted)]">
                        <th className="font-medium px-2 pb-2">Candidate</th>
                        <th className="font-medium px-2 pb-2">Verification</th>
                        <th className="font-medium px-2 pb-2">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[
                        {
                          name: 'Candidate A',
                          checks: 'PAN + UAN',
                          status: 'Verified',
                          color: PALETTE[4],
                        },
                        {
                          name: 'Candidate B',
                          checks: 'PAN + Court',
                          status: 'Under review',
                          color: PALETTE[3],
                        },
                        {
                          name: 'Candidate C',
                          checks: 'PAN + UAN + Court',
                          status: 'Completed',
                          color: PALETTE[0],
                        },
                      ].map((row) => (
                        <tr key={row.name} className="border-t border-[var(--border)]">
                          <td className="px-2 py-2.5">{row.name}</td>
                          <td className="px-2 py-2.5 text-[var(--muted)]">{row.checks}</td>
                          <td className="px-2 py-2.5">
                            <span
                              className="font-semibold px-2 py-0.5 rounded-full text-[11px]"
                              style={{ color: row.color, background: `${row.color}1a` }}
                            >
                              {row.status}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="text-[10.5px] text-[var(--muted)] mt-3">
                  Fictional data for illustration only.
                </p>
              </div>
            </div>
          </div>
        </section>

        <SectionDivider />

        {/* ================= SECURITY ================= */}
        <section id="security" className="max-w-6xl mx-auto w-full px-6 py-20 scroll-mt-20">
          <div className="text-center mb-10">
            <Eyebrow>Security</Eyebrow>
            <h2
              className="text-[26px] sm:text-[30px] font-semibold tracking-tight"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Built with security in mind
            </h2>
            <p className="text-[14px] text-[var(--muted)] mt-3 max-w-xl mx-auto leading-relaxed">
              Candidate documents and findings should be shared only with people authorized for the
              verification engagement.
            </p>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {SECURITY_POINTS.map(({ icon: Icon, title, description }) => (
              <div
                key={title}
                className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-5 py-5"
              >
                <span className="w-9 h-9 rounded-lg flex items-center justify-center mb-3.5 bg-[var(--primary)]/12 text-[var(--primary)]">
                  <Icon size={16} />
                </span>
                <h3
                  className="text-[13.5px] font-semibold mb-1.5"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  {title}
                </h3>
                <p className="text-[12.5px] text-[var(--muted)] leading-relaxed">{description}</p>
              </div>
            ))}
          </div>
        </section>

        {/* ================= USE CASES ================= */}
        <section id="use-cases" className="max-w-6xl mx-auto w-full px-6 pb-20 scroll-mt-20">
          <div className="text-center mb-10">
            <Eyebrow>Who it&apos;s for</Eyebrow>
            <h2
              className="text-[26px] sm:text-[30px] font-semibold tracking-tight"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Built for every hiring environment
            </h2>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {USE_CASES.map(({ icon: Icon, title, description, color }) => (
              <div
                key={title}
                className="relative rounded-3xl border border-[var(--border)] bg-[var(--surface)] px-5 py-6 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md overflow-hidden"
              >
                <div
                  className="absolute -right-6 -top-6 h-20 w-20 rounded-full opacity-[0.10] pointer-events-none"
                  style={{ background: color }}
                />
                <span
                  className="w-9 h-9 rounded-xl flex items-center justify-center mb-3.5"
                  style={{ background: translucent(color, 12), color }}
                >
                  <Icon size={16} />
                </span>
                <h3
                  className="text-[14px] font-semibold mb-1.5"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  {title}
                </h3>
                <p className="text-[13.5px] text-[var(--muted)] leading-relaxed">{description}</p>
              </div>
            ))}
          </div>
        </section>

        <SectionDivider />

        {/* ================= INDUSTRIES ================= */}
        <section id="industries" className="max-w-6xl mx-auto w-full px-6 py-20 scroll-mt-20">
          <div className="text-center mb-8">
            <Eyebrow>Built for every industry</Eyebrow>
            <h2
              className="text-[26px] sm:text-[30px] font-semibold tracking-tight"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Verification workflows that fit your sector
            </h2>
            <p className="text-[14px] text-[var(--muted)] mt-3 max-w-lg mx-auto leading-relaxed">
              Screening needs vary by role and industry. Tell us which checks matter to your hiring
              process and we will discuss the appropriate scope.
            </p>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-6 mt-7">
              <div className="flex items-center -space-x-2.5">
                {INDUSTRIES.slice(0, 6).map(({ title, color }) => (
                  <span
                    key={title}
                    title={title}
                    className="w-9 h-9 rounded-full ring-2 ring-[var(--background)] flex items-center justify-center text-[11px] font-semibold text-white shadow-sm"
                    style={{ background: color, fontFamily: 'var(--font-mono)' }}
                  >
                    {title.slice(0, 2).toUpperCase()}
                  </span>
                ))}
                <span
                  className="w-9 h-9 rounded-full ring-2 ring-[var(--background)] bg-[var(--primary)]/15 text-[var(--primary)] flex items-center justify-center text-[10.5px] font-semibold shadow-sm"
                  style={{ fontFamily: 'var(--font-mono)' }}
                >
                  +{INDUSTRIES.length - 6}
                </span>
              </div>
              <div className="hidden sm:block h-8 w-px bg-[var(--border)]" />
              <div className="flex items-center gap-5 sm:gap-7">
                {INDUSTRY_STATS.map(({ value, label }) => (
                  <div key={label} className="text-center">
                    <p
                      className="text-[17px] font-semibold text-[var(--primary)]"
                      style={{ fontFamily: 'var(--font-display)' }}
                    >
                      {value}
                    </p>
                    <p className="text-[10.5px] text-[var(--muted)] leading-snug whitespace-nowrap">
                      {label}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {INDUSTRIES.map(({ icon: Icon, title, description, color }) => (
              <div
                key={title}
                className="group relative rounded-3xl border border-[var(--border)] bg-[var(--surface)] px-5 py-6 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md overflow-hidden"
              >
                <div
                  className="absolute -right-6 -top-6 h-20 w-20 rounded-full opacity-[0.10] group-hover:opacity-[0.16] transition-opacity pointer-events-none"
                  style={{ background: color }}
                />
                <span
                  className="w-9 h-9 rounded-xl flex items-center justify-center mb-3.5"
                  style={{ background: translucent(color, 12), color }}
                >
                  <Icon size={16} />
                </span>
                <h3
                  className="text-[14px] font-semibold mb-1.5"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  {title}
                </h3>
                <p className="text-[13.5px] text-[var(--muted)] leading-relaxed">{description}</p>
              </div>
            ))}
          </div>
        </section>

        {/* ================= FAQ ================= */}
        <section id="faq" className="max-w-3xl mx-auto w-full px-6 pb-20 scroll-mt-20">
          <div className="text-center mb-10">
            <Eyebrow>FAQ</Eyebrow>
            <h2
              className="text-[26px] sm:text-[30px] font-semibold tracking-tight"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Common questions
            </h2>
          </div>
          <FaqAccordion items={FAQS} />
        </section>

        {/* ================= CTA BAND ================= */}
        <section className="max-w-6xl mx-auto w-full px-6 pb-20">
          <div className="relative rounded-3xl border border-[var(--border)] bg-[var(--surface)] px-8 py-10 shadow-sm flex flex-col sm:flex-row items-center justify-between gap-6 overflow-hidden">
            <div
              className="absolute inset-0 opacity-[0.06] pointer-events-none"
              style={{
                background:
                  'linear-gradient(120deg, var(--primary), color-mix(in srgb, var(--primary) 76%, white), var(--primary))',
              }}
            />
            <div className="relative text-center sm:text-left">
              <h2
                className="text-[19px] font-semibold"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                Make every hiring decision with more confidence
              </h2>
              <p className="text-[14px] text-[var(--muted)] mt-1">
                Tell us your candidate volume and required checks. We will help scope a background
                verification service for your hiring process.
              </p>
            </div>
            <div className="relative flex flex-col sm:flex-row items-center gap-3 shrink-0">
              <Link
                href="/contact#contact-form"
                className="flex items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] text-[13.5px] font-semibold px-5 py-3 hover:bg-[var(--surface-muted)] transition-colors"
              >
                <Quote size={15} />
                Get a quotation
              </Link>
              <Link
                href="#verifications"
                className="flex items-center gap-2 rounded-full bg-[var(--primary)] text-[var(--primary-foreground)] text-[13.5px] font-semibold px-5 py-3 hover:opacity-90 transition-opacity"
              >
                Explore services
                <ArrowRight size={15} />
              </Link>
            </div>
          </div>
        </section>
      </main>

      {/* ================= FOOTER ================= */}
      <footer className="border-t border-[var(--border)] bg-[var(--surface)] mt-auto">
        <div className="max-w-6xl mx-auto px-6 py-12">
          <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-8 mb-10">
            <div className="lg:col-span-1">
              <span className="flex items-center gap-2 mb-3">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--primary)]/12">
                  <BrandMark size={20} />
                </span>
                <span
                  className="font-semibold text-[14px]"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  HireVerify
                </span>
              </span>
              <p className="text-[12.5px] text-[var(--muted)] leading-relaxed">
                Candidate background verification services for employers and screening teams.
              </p>
            </div>

            <div>
              <p
                className="text-[11px] uppercase tracking-[0.1em] text-[var(--muted)] mb-3"
                style={{ fontFamily: 'var(--font-mono)' }}
              >
                Services
              </p>
              <ul className="space-y-2 text-[13px]">
                <li>
                  <Link
                    href="/#features"
                    className="text-[var(--muted)] hover:text-[var(--foreground)] transition-colors"
                  >
                    Features
                  </Link>
                </li>
                <li>
                  <Link
                    href="/#verifications"
                    className="text-[var(--muted)] hover:text-[var(--foreground)] transition-colors"
                  >
                    Verifications
                  </Link>
                </li>
                <li>
                  <Link
                    href="/#how-it-works"
                    className="text-[var(--muted)] hover:text-[var(--foreground)] transition-colors"
                  >
                    How it works
                  </Link>
                </li>
                <li>
                  <Link
                    href="/#security"
                    className="text-[var(--muted)] hover:text-[var(--foreground)] transition-colors"
                  >
                    Security
                  </Link>
                </li>
              </ul>
            </div>

            <div>
              <p
                className="text-[11px] uppercase tracking-[0.1em] text-[var(--muted)] mb-3"
                style={{ fontFamily: 'var(--font-mono)' }}
              >
                Solutions
              </p>
              <ul className="space-y-2 text-[13px]">
                <li>
                  <Link
                    href="/#industries"
                    className="text-[var(--muted)] hover:text-[var(--foreground)] transition-colors"
                  >
                    Industries
                  </Link>
                </li>
                <li>
                  <Link
                    href="/#use-cases"
                    className="text-[var(--muted)] hover:text-[var(--foreground)] transition-colors"
                  >
                    Recruitment Agencies
                  </Link>
                </li>
                <li>
                  <Link
                    href="/#use-cases"
                    className="text-[var(--muted)] hover:text-[var(--foreground)] transition-colors"
                  >
                    HR Teams
                  </Link>
                </li>
                <li>
                  <Link
                    href="/#use-cases"
                    className="text-[var(--muted)] hover:text-[var(--foreground)] transition-colors"
                  >
                    Staffing Companies
                  </Link>
                </li>
                <li>
                  <Link
                    href="/#use-cases"
                    className="text-[var(--muted)] hover:text-[var(--foreground)] transition-colors"
                  >
                    Enterprises
                  </Link>
                </li>
              </ul>
            </div>

            <div>
              <p
                className="text-[11px] uppercase tracking-[0.1em] text-[var(--muted)] mb-3"
                style={{ fontFamily: 'var(--font-mono)' }}
              >
                Company
              </p>
              <ul className="space-y-2 text-[13px]">
                <li>
                  <Link
                    href="/contact"
                    className="text-[var(--muted)] hover:text-[var(--foreground)] transition-colors"
                  >
                    Contact
                  </Link>
                </li>
                <li>
                  <Link
                    href="/contact#contact-form"
                    className="text-[var(--muted)] hover:text-[var(--foreground)] transition-colors"
                  >
                    Get a quotation
                  </Link>
                </li>
                <li>
                  <Link
                    href="/#faq"
                    className="text-[var(--muted)] hover:text-[var(--foreground)] transition-colors"
                  >
                    FAQ
                  </Link>
                </li>
              </ul>
            </div>

            <div>
              <p
                className="text-[11px] uppercase tracking-[0.1em] text-[var(--muted)] mb-3"
                style={{ fontFamily: 'var(--font-mono)' }}
              >
                Legal
              </p>
              <ul className="space-y-2 text-[13px]">
                <li>
                  <Link
                    href="/privacy"
                    className="text-[var(--muted)] hover:text-[var(--foreground)] transition-colors"
                  >
                    Privacy Policy
                  </Link>
                </li>
                <li>
                  <Link
                    href="/terms"
                    className="text-[var(--muted)] hover:text-[var(--foreground)] transition-colors"
                  >
                    Terms of Service
                  </Link>
                </li>
              </ul>
            </div>
          </div>

          <div className="pt-6 border-t border-[var(--border)] flex flex-col sm:flex-row items-center justify-between gap-4 text-[12px] text-[var(--muted)]">
            <span style={{ fontFamily: 'var(--font-mono)' }}>
              © {new Date().getFullYear()} Brainhunt Ventures Pvt. Ltd. All rights reserved.
            </span>
            <Link
              href="/login"
              className="flex items-center gap-2 text-[var(--foreground)] font-medium hover:text-[var(--primary)] transition-colors"
            >
              <Mail size={13} />
              Sign in
            </Link>
            <Link
              href="/subclient-portal"
              className="text-[var(--muted)] font-medium hover:text-[var(--primary)] transition-colors"
            >
              Subclient login
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
