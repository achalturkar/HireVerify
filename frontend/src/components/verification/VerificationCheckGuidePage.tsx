'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BriefcaseBusiness,
  Building2,
  CreditCard,
  Database,
  FileCheck2,
  FileText,
  Fingerprint,
  FlaskConical,
  Globe2,
  GraduationCap,
  IdCard,
  Loader2,
  MapPin,
  RefreshCw,
  Search,
  ShieldCheck,
  Users,
  UserRound,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useAuth } from '@/src/auth/AuthProvider';
import { listVerificationCheckTypes } from '@/src/lib/api/bgv';
import { getVerificationCheckLabel } from '@/src/lib/verification-check-catalog';
import type { VerificationCheckType } from '@/src/types/bgv';

type CheckGuideDefinition = {
  id: string;
  title: string;
  types: string[];
  description: string;
  documents: string[];
  icon: LucideIcon;
  wide?: boolean;
};

const checkGuides: CheckGuideDefinition[] = [
  {
    id: 'education',
    title: 'Education Verification',
    types: ['EDUCATION'],
    description: 'Verify qualifications directly with universities, boards, and other institutions.',
    documents: ['Degree or diploma certificates', 'Mark sheets', 'Institution and dates attended'],
    icon: GraduationCap,
  },
  {
    id: 'employment',
    title: 'Employment Verification',
    types: ['EMPLOYMENT', 'UAN', 'EMPLOYMENT_EXIT'],
    description: 'Confirm employment history, tenure, designation, and separation details.',
    documents: [
      'Relieving or experience letter',
      'Offer or appointment letter',
      'Salary slips or UAN details',
      'Employee ID and separation date, if applicable',
    ],
    icon: BriefcaseBusiness,
  },
  {
    id: 'global-database',
    title: 'Global Database Check',
    types: ['GLOBAL_DATABASE'],
    description: 'Screen relevant domestic and international databases and watchlists.',
    documents: [
      'Candidate full name and date of birth',
      'Identity proof',
      'Current and previous addresses',
    ],
    icon: Globe2,
  },
  {
    id: 'police',
    title: 'Police Verification',
    types: ['POLICE', 'POLICE_RECORD'],
    description: 'Follow the applicable local police-station or authority verification process.',
    documents: [
      'Photo identity proof',
      'Current and previous address proofs',
      'Photographs and birth proof, if requested by the authority',
      'Notarized stay or rental agreement, if applicable',
    ],
    icon: ShieldCheck,
  },
  {
    id: 'court',
    title: 'Court Record Check',
    types: ['COURT'],
    description: 'Search relevant court and tribunal records using the required jurisdiction details.',
    documents: ['Candidate full name', 'Date of birth', 'Address proof', 'Father’s name, if required'],
    icon: FileCheck2,
  },
  {
    id: 'criminal-record',
    title: 'Criminal Record Check',
    types: ['CRIMINAL_RECORD'],
    description: 'Review relevant criminal-record sources for potential verification concerns.',
    documents: ['Government photo ID', 'Date of birth', 'Address history', 'Candidate authorization'],
    icon: ShieldCheck,
  },
  {
    id: 'address',
    title: 'Address Verification',
    types: ['ADDRESS', 'ADDRESS_PHYSICAL', 'ADDRESS_DIGITAL'],
    description: 'Verify current or permanent addresses by physical visit or approved digital checks.',
    documents: [
      'Current and permanent address details',
      'Recent address proof',
      'Rental agreement for rented accommodation, if applicable',
      'Mobile/location permission for a digital check, if required',
    ],
    icon: MapPin,
  },
  {
    id: 'tenant',
    title: 'Tenant Verification',
    types: ['TENANT'],
    description: 'Verify tenant identity and residence details for the relevant property.',
    documents: ['Tenant photo ID', 'Rental or stay agreement', 'Current address', 'Landlord contact details'],
    icon: Building2,
  },
  {
    id: 'references',
    title: 'Reference Verification',
    types: ['REFERENCE'],
    description: 'Collect structured feedback from professional or personal references.',
    documents: [
      'Professional reference name and office contact',
      'Personal reference contact details, if applicable',
      'Candidate consent to contact the references',
    ],
    icon: Users,
  },
  {
    id: 'identity',
    title: 'Identity Verification',
    types: ['IDENTITY'],
    description: 'Match candidate details against the submitted identity documents.',
    documents: ['Candidate full name', 'Date of birth', 'Government-issued photo ID'],
    icon: Fingerprint,
  },
  {
    id: 'pan-aadhaar',
    title: 'PAN / Aadhaar Verification',
    types: ['PAN', 'AADHAAR'],
    description: 'Verify PAN and Aadhaar details through applicable authorized processes.',
    documents: [
      'PAN card copy',
      'Masked Aadhaar copy where accepted',
      'Registered mobile access may be needed for an authorized OTP flow',
      'Candidate authorization',
    ],
    icon: IdCard,
  },
  {
    id: 'passport-driving-license',
    title: 'Passport / Driving License Verification',
    types: ['PASSPORT', 'DRIVING_LICENSE'],
    description: 'Verify passport and driving-license details through the applicable channels.',
    documents: ['Passport photo and details pages', 'Driving-license copy', 'License number, if applicable'],
    icon: IdCard,
  },
  {
    id: 'credit',
    title: 'Credit / CIBIL Check',
    types: ['CIBIL'],
    description: 'Assess credit information only where appropriate for the role and authorized.',
    documents: ['PAN card copy', 'Date of birth and current address', 'Specific credit-check consent'],
    icon: CreditCard,
  },
  {
    id: 'tax',
    title: 'Tax / 26AS Verification',
    types: ['TWENTY_SIX_AS'],
    description: 'Review tax statement details for the assessment year relevant to the request.',
    documents: ['PAN', 'Assessment year', 'Explicit candidate consent'],
    icon: FileText,
  },
  {
    id: 'drug-test',
    title: 'Drug Test Verification',
    types: ['DRUG_TEST'],
    description: 'Coordinate sample collection and result verification through the approved provider.',
    documents: ['Photo ID at sample collection', 'Signed test consent', 'Collection center and date'],
    icon: FlaskConical,
  },
  {
    id: 'documents',
    title: 'Document Verification',
    types: ['DOCUMENT'],
    description: 'Check the authenticity and details of the certificates or records submitted.',
    documents: ['Clear copy or original of each document to be verified'],
    icon: FileText,
  },
  {
    id: 'document-forgery',
    title: 'Document Authenticity Check',
    types: ['DOCUMENT_FORGERY'],
    description: 'Review submitted documents for signs that require further authenticity checks.',
    documents: ['Clear, complete document copy', 'Document type and issuing organization'],
    icon: FileCheck2,
  },
  {
    id: 'cv',
    title: 'CV Validation',
    types: ['CV'],
    description: 'Compare the candidate’s resume claims with the relevant supporting records.',
    documents: ['Current resume or CV', 'Supporting employment and education records, if requested'],
    icon: FileText,
  },
  {
    id: 'international',
    title: 'International Verification',
    types: ['INTERNATIONAL'],
    description: 'Coordinate overseas employment, education, criminal, or identity checks.',
    documents: ['Passport copy', 'Overseas employment or education records', 'Foreign address details'],
    icon: Globe2,
  },
  {
    id: 'social-media',
    title: 'Social Media Screening',
    types: ['SOCIAL_MEDIA'],
    description: 'Review the agreed public profile scope in line with company policy and consent.',
    documents: ['Candidate name', 'Relevant public profile URLs', 'Candidate authorization'],
    icon: Users,
  },
  {
    id: 'database',
    title: 'Database Verification',
    types: ['DATABASE_VERIFICATION'],
    description: 'Check the agreed records against relevant verification databases.',
    documents: ['Candidate full name and date of birth', 'Identity and address proof', 'Candidate authorization'],
    icon: Database,
  },
  {
    id: 'employment-gap',
    title: 'Employment Gap Check',
    types: ['GAP'],
    description: 'Review dates and explanations for gaps in employment or education history.',
    documents: ['Employment or education timeline', 'Candidate explanation', 'Supporting records, if available'],
    icon: BriefcaseBusiness,
  },
  {
    id: 'gig-worker',
    title: 'Gig Worker Verification',
    types: ['GIG_WORKER'],
    description: 'Verify identity and engagement details relevant to the gig-work assignment.',
    documents: ['Government photo ID', 'Platform or engagement details', 'Candidate authorization'],
    icon: UserRound,
  },
  {
    id: 'business',
    title: 'Business / Vendor / Director Checks',
    types: ['KYB', 'VENDOR', 'DIRECTOR_DUE_DILIGENCE', 'VENDOR_DUE_DILIGENCE_360'],
    description: 'Review business identity, registration, directors, and due-diligence records.',
    documents: [
      'Company name and registration/CIN details',
      'Company PAN and GSTIN',
      'Director names and DIN',
      'Ownership or supporting business documents, if requested',
    ],
    icon: Building2,
    wide: true,
  },
];

const knownCheckTypes = new Set(checkGuides.flatMap((guide) => guide.types));

function RequirementCard({
  guide,
  checkNames,
}: {
  guide: CheckGuideDefinition;
  checkNames: string[];
}) {
  const Icon = guide.icon;
  return (
    <article
      className={`rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm transition-shadow hover:shadow-md ${
        guide.wide ? 'lg:col-span-2' : ''
      }`}
    >
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--primary)] text-[var(--primary-foreground)]">
          <Icon size={19} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[13px] font-semibold text-[var(--foreground)]">{guide.title}</h2>
          <p className="mt-1 text-[11px] leading-5 text-[var(--muted)]">{guide.description}</p>
        </div>
      </div>
      {checkNames.length > 1 && (
        <p className="mt-3 text-[10px] text-[var(--muted)]">
          Includes: {checkNames.join(' · ')}
        </p>
      )}
      <div className="mt-3">
        <p className="mb-1.5 text-[9px] font-semibold uppercase tracking-wide text-[var(--muted)]">
          Documents / details
        </p>
        <div className="flex flex-wrap gap-1.5">
          {guide.documents.map((document) => (
            <span
              key={document}
              className="rounded-full bg-[var(--primary)]/10 px-2.5 py-1 text-[10px] font-medium leading-4 text-[var(--primary)]"
            >
              {document}
            </span>
          ))}
        </div>
      </div>
    </article>
  );
}

export default function VerificationCheckGuidePage() {
  const { accessToken } = useAuth();
  const [checkTypes, setCheckTypes] = useState<VerificationCheckType[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  const loadCheckTypes = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setCheckTypes(await listVerificationCheckTypes(accessToken));
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : 'Could not load the verification check catalog.',
      );
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadCheckTypes();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadCheckTypes]);

  const cards = useMemo(() => {
    const activeChecks = checkTypes.filter((check) => check.isActive);
    const checksByType = new Map(activeChecks.map((check) => [check.type, check]));
    const configuredCards = checkGuides.flatMap((guide) => {
      const cardChecks = guide.types
        .map((type) => checksByType.get(type))
        .filter((check): check is VerificationCheckType => Boolean(check));
      if (!cardChecks.length) return [];
      return [
        {
          guide,
          checkNames: cardChecks.map((check) =>
            getVerificationCheckLabel(check.type, check.label),
          ),
        },
      ];
    });
    const customChecks = activeChecks
      .filter((check) => !knownCheckTypes.has(check.type))
      .map((check) => ({
        guide: {
          id: check.type,
          title: getVerificationCheckLabel(check.type, check.label),
          types: [check.type],
          description:
            check.description ||
            'Requirements depend on the verification scope and the provider handling this check.',
          documents: ['Candidate consent or authorization', 'Supporting records requested for this check'],
          icon: FileCheck2,
        },
        checkNames: [getVerificationCheckLabel(check.type, check.label)],
      }));
    return [...configuredCards, ...customChecks];
  }, [checkTypes]);

  const filteredCards = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return cards;
    return cards.filter(({ guide, checkNames }) =>
      [guide.title, guide.description, ...checkNames, ...guide.documents]
        .join(' ')
        .toLowerCase()
        .includes(query),
    );
  }, [cards, search]);

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--primary)]">
            Verification guidance
          </p>
          <h1 className="mt-1 text-[24px] font-semibold tracking-tight text-[var(--foreground)]">
            Verification checks &amp; required documents
          </h1>
          <p className="mt-1 text-[12px] text-[var(--muted)]">
            Browse the active checks and prepare the information needed for each verification.
          </p>
        </div>
        <div className="relative w-full sm:max-w-xs">
          <Search
            size={15}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search checks or documents"
            aria-label="Search verification checks and documents"
            className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] py-2.5 pl-9 pr-3 text-[12px] text-[var(--foreground)] outline-none focus:border-[var(--primary)]"
          />
        </div>
      </header>

      <section className="flex gap-3 overflow-hidden rounded-2xl border-l-4 border-[#F2AE55] bg-gradient-to-r from-[#143B83] to-[#194BB5] p-4 text-white shadow-sm sm:items-center sm:p-5">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/10 text-[#FFD37A]">
          <FileCheck2 size={22} aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h2 className="text-[14px] font-semibold">Required for every case</h2>
          <p className="mt-1 text-[11px] leading-5 text-blue-50">
            Obtain signed candidate consent or authorization, an updated resume, and accurate
            candidate details including full name, date of birth, mobile number, and email. Clear,
            complete documents help avoid verification delays.
          </p>
        </div>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] text-[var(--muted)]">
          {loading
            ? 'Loading available checks…'
            : `${checkTypes.filter((check) => check.isActive).length} active verification checks`}
        </p>
        <p className="text-[10px] text-[var(--muted)]">
          Requirements vary by provider, role, and jurisdiction. Collect only what is needed and
          obtain consent.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-500/25 bg-rose-500/5 p-4"
        >
          <p className="text-[12px] text-rose-600">{error}</p>
          <button
            type="button"
            onClick={() => void loadCheckTypes()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] px-3 py-2 text-[11px] font-semibold text-[var(--foreground)]"
          >
            <RefreshCw size={13} /> Retry
          </button>
        </div>
      )}

      {loading ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {Array.from({ length: 8 }, (_, index) => (
            <div
              key={index}
              className="h-36 animate-pulse rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)]"
            />
          ))}
          <span className="sr-only">
            <Loader2 className="animate-spin" />
            Loading verification checks
          </span>
        </div>
      ) : filteredCards.length ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {filteredCards.map(({ guide, checkNames }) => (
            <RequirementCard key={guide.id} guide={guide} checkNames={checkNames} />
          ))}
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-[var(--border)] bg-[var(--surface)] p-10 text-center">
          <p className="text-[13px] font-semibold text-[var(--foreground)]">
            {checkTypes.length ? 'No matching checks' : 'No active verification checks'}
          </p>
          <p className="mt-1 text-[11px] text-[var(--muted)]">
            {checkTypes.length
              ? 'Try another check name or document keyword.'
              : 'Ask your administrator to enable the verification checks you need.'}
          </p>
        </div>
      )}
    </div>
  );
}
