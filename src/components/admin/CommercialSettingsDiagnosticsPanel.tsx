import React, { useMemo, useState } from 'react';
import {
  AlertOctagon,
  Briefcase,
  CheckCircle2,
  ExternalLink,
  Globe,
  History,
  Layers,
  Link2,
  RefreshCw,
  ShieldAlert,
  TrendingUp,
  XCircle,
} from 'lucide-react';

function asArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

export interface DiagnosticCheckItem {
  check: string;
  passed: boolean;
  category?: 'status' | 'restriction' | 'safety';
  detail: string;
}

export interface DiagnosticGateEvaluation {
  allowed: boolean;
  statusSummary: 'active' | 'inactive' | 'restricted';
  reasons: string[];
  checks: DiagnosticCheckItem[];
}

export interface NormalizedReferralDiagnostic {
  id: number;
  referral_code: string;
  broker_name: string;
  legal_name: string;
  jurisdiction_name: string;
  iso2: string;
  product_name: string;
  customer_category: string;
  destination_url: string;
  link_enabled: number;
  click_count: number;
  programme_name: string;
  evaluation: DiagnosticGateEvaluation;
}

export interface NormalizedCommercialDiagnostics {
  links: NormalizedReferralDiagnostic[];
  restrictedJurisdictions: Array<{
    id: number;
    name: string;
    iso2: string;
    research_status: string;
    forex_regulation: string;
    cfd_regulation: string;
  }>;
  eligibilityRestrictions: Array<{
    id: number;
    broker_name: string;
    broker_slug: string;
    jurisdiction_name: string;
    iso2: string;
    customer_category: string;
    eligibility_status: string;
    leverage_cap: string;
    explanation: string;
  }>;
  products: Array<{
    id: number;
    name: string;
    slug: string;
  }>;
  preservedExistingLinks: Array<{
    broker_id: number;
    broker_name: string;
    broker_slug: string;
    official_website: string;
  }>;
  recentCommercialAudit: Array<{
    id: number;
    actor_email: string;
    actor_role: string;
    action: string;
    target_type: string;
    target_id: string;
    details_json: string;
    created_at: string;
  }>;
  summary: {
    activeManagedLinks: number;
    inactiveManagedLinks: number;
    restrictedManagedLinks: number;
    preservedDirectLinks: number;
    restrictedJurisdictionsCount: number;
    eligibilityRestrictionsCount: number;
  };
}

/**
 * Normalises commercial diagnostics responses defensively so valid, empty,
 * partial, legacy-shaped, or null/undefined payloads never throw at render time.
 */
export function normalizeCommercialDiagnosticsData(
  activation: unknown,
  affiliates: unknown
): NormalizedCommercialDiagnostics {
  const actObj = activation && typeof activation === 'object' ? (activation as Record<string, unknown>) : {};
  const affObj = affiliates && typeof affiliates === 'object' ? (affiliates as Record<string, unknown>) : {};

  const rawAffLinks = asArray<Record<string, unknown>>(affObj.links as any);
  const rawActLinks = asArray<Record<string, unknown>>(actObj.links as any);
  const sourceLinks = rawAffLinks.length > 0 ? rawAffLinks : rawActLinks;

  const links: NormalizedReferralDiagnostic[] = sourceLinks.map((raw, idx) => {
    const rawEval =
      raw && typeof raw.gateEvaluation === 'object' && raw.gateEvaluation !== null
        ? (raw.gateEvaluation as Record<string, unknown>)
        : {};

    const allowed = Boolean(rawEval.allowed);
    const reasons = asArray<string>(rawEval.reasons as any).filter((r) => typeof r === 'string' && r.trim().length > 0);

    // Support both current `checks`, legacy `gates`, or fallback derived from `reasons`
    const rawChecks = asArray<Record<string, unknown>>(rawEval.checks as any);
    const rawLegacyGates = asArray<Record<string, unknown>>(rawEval.gates as any);

    let checks: DiagnosticCheckItem[];
    if (rawChecks.length > 0) {
      checks = rawChecks.map((c) => ({
        check: typeof c?.check === 'string' ? c.check : 'Check',
        passed: Boolean(c?.passed),
        category:
          c?.category === 'restriction' || c?.category === 'safety' || c?.category === 'status'
            ? c.category
            : 'status',
        detail: typeof c?.detail === 'string' ? c.detail : '',
      }));
    } else if (rawLegacyGates.length > 0) {
      checks = rawLegacyGates.map((g) => ({
        check: typeof g?.gate === 'string' ? g.gate : 'Check',
        passed: Boolean(g?.passed),
        category: 'status',
        detail: typeof g?.detail === 'string' ? g.detail : '',
      }));
    } else if (allowed) {
      checks = [
        {
          check: 'Publication Status',
          passed: true,
          category: 'status',
          detail: 'All server-side commercial checks passed; redirect is active (302).',
        },
      ];
    } else if (reasons.length > 0) {
      checks = reasons.map((reason, rIdx) => ({
        check: `Diagnostic Reason ${rIdx + 1}`,
        passed: false,
        category: reason.toLowerCase().includes('disabled') ? 'status' : 'restriction',
        detail: reason,
      }));
    } else {
      checks = [
        {
          check: 'Owner Link Publication',
          passed: Number(raw.link_enabled) === 1,
          category: 'status',
          detail:
            Number(raw.link_enabled) === 1
              ? 'Enabled for public referral publication.'
              : 'Disabled by owner or emergency suspension.',
        },
      ];
    }

    let statusSummary: 'active' | 'inactive' | 'restricted';
    if (rawEval.statusSummary === 'active' || rawEval.statusSummary === 'inactive' || rawEval.statusSummary === 'restricted') {
      statusSummary = rawEval.statusSummary;
    } else if (allowed) {
      statusSummary = 'active';
    } else if (
      reasons.some((r) => !r.toLowerCase().includes('disabled')) ||
      checks.some((c) => !c.passed && (c.category === 'restriction' || c.category === 'safety'))
    ) {
      statusSummary = 'restricted';
    } else {
      statusSummary = 'inactive';
    }

    return {
      id: Number(raw.id ?? idx + 1),
      referral_code: typeof raw.referral_code === 'string' ? raw.referral_code : `link-${idx + 1}`,
      broker_name: typeof raw.broker_name === 'string' && raw.broker_name ? raw.broker_name : 'Unknown Broker',
      legal_name: typeof raw.legal_name === 'string' ? raw.legal_name : '',
      jurisdiction_name: typeof raw.jurisdiction_name === 'string' ? raw.jurisdiction_name : '',
      iso2: typeof raw.iso2 === 'string' ? raw.iso2 : '',
      product_name: typeof raw.product_name === 'string' ? raw.product_name : '',
      customer_category: typeof raw.customer_category === 'string' ? raw.customer_category : 'retail',
      destination_url: typeof raw.destination_url === 'string' ? raw.destination_url : '',
      link_enabled: Number(raw.link_enabled ?? 0),
      click_count: Number(raw.click_count ?? 0),
      programme_name: typeof raw.programme_name === 'string' ? raw.programme_name : '',
      evaluation: {
        allowed,
        statusSummary,
        reasons,
        checks,
      },
    };
  });

  const allJurisdictions = asArray<Record<string, unknown>>(actObj.jurisdictions as any);
  const rawRestrictedJur = asArray<Record<string, unknown>>(actObj.restrictedJurisdictions as any);
  const restrictedSource =
    rawRestrictedJur.length > 0
      ? rawRestrictedJur
      : allJurisdictions.filter((j) => j.research_status === 'restricted');

  const restrictedJurisdictions = restrictedSource.map((j, idx) => ({
    id: Number(j.id ?? idx + 1),
    name: typeof j.name === 'string' ? j.name : 'Unknown Jurisdiction',
    iso2: typeof j.iso2 === 'string' ? j.iso2 : '',
    research_status: typeof j.research_status === 'string' ? j.research_status : 'restricted',
    forex_regulation: typeof j.forex_regulation === 'string' ? j.forex_regulation : '',
    cfd_regulation: typeof j.cfd_regulation === 'string' ? j.cfd_regulation : '',
  }));

  const eligibilityRestrictions = asArray<Record<string, unknown>>(actObj.eligibilityRestrictions as any).map(
    (r, idx) => ({
      id: Number(r.id ?? idx + 1),
      broker_name: typeof r.broker_name === 'string' ? r.broker_name : 'Unknown Broker',
      broker_slug: typeof r.broker_slug === 'string' ? r.broker_slug : '',
      jurisdiction_name: typeof r.jurisdiction_name === 'string' ? r.jurisdiction_name : 'Unknown',
      iso2: typeof r.iso2 === 'string' ? r.iso2 : '',
      customer_category: typeof r.customer_category === 'string' ? r.customer_category : 'retail',
      eligibility_status: typeof r.eligibility_status === 'string' ? r.eligibility_status : 'restricted',
      leverage_cap: typeof r.leverage_cap === 'string' ? r.leverage_cap : '',
      explanation: typeof r.explanation === 'string' ? r.explanation : '',
    })
  );

  const products = asArray<Record<string, unknown>>(actObj.products as any).map((p, idx) => ({
    id: Number(p.id ?? idx + 1),
    name: typeof p.name === 'string' ? p.name : 'Financial Product',
    slug: typeof p.slug === 'string' ? p.slug : '',
  }));

  const allBrokers = asArray<Record<string, unknown>>(actObj.brokers as any);
  const rawPreserved = asArray<Record<string, unknown>>(actObj.preservedExistingLinks as any);
  const preservedSource =
    rawPreserved.length > 0
      ? rawPreserved
      : allBrokers
          .filter((b) =>
            /[?&](camp|ref|aff|bta|partner|clickid)=|\/rc\/|\/go\/|\/visit\//i.test(
              typeof b.official_website === 'string' ? b.official_website : ''
            )
          )
          .map((b) => ({
            broker_id: b.id,
            broker_name: b.name,
            broker_slug: b.slug,
            official_website: b.official_website,
          }));

  const preservedExistingLinks = preservedSource.map((p, idx) => ({
    broker_id: Number(p.broker_id ?? idx + 1),
    broker_name: typeof p.broker_name === 'string' ? p.broker_name : 'Partner Broker',
    broker_slug: typeof p.broker_slug === 'string' ? p.broker_slug : '',
    official_website: typeof p.official_website === 'string' ? p.official_website : '',
  }));

  const recentCommercialAudit = asArray<Record<string, unknown>>(actObj.recentCommercialAudit as any).map(
    (a, idx) => ({
      id: Number(a.id ?? idx + 1),
      actor_email: typeof a.actor_email === 'string' ? a.actor_email : 'system',
      actor_role: typeof a.actor_role === 'string' ? a.actor_role : '',
      action: typeof a.action === 'string' ? a.action : 'COMMERCIAL_EVENT',
      target_type: typeof a.target_type === 'string' ? a.target_type : '',
      target_id: typeof a.target_id === 'string' ? a.target_id : String(a.target_id ?? ''),
      details_json: typeof a.details_json === 'string' ? a.details_json : '',
      created_at: typeof a.created_at === 'string' ? a.created_at : '',
    })
  );

  const activeManagedLinks = links.filter((l) => l.evaluation.allowed).length;
  const restrictedManagedLinks = links.filter(
    (l) => !l.evaluation.allowed && l.evaluation.statusSummary === 'restricted'
  ).length;
  const inactiveManagedLinks = links.length - activeManagedLinks - restrictedManagedLinks;

  return {
    links,
    restrictedJurisdictions,
    eligibilityRestrictions,
    products,
    preservedExistingLinks,
    recentCommercialAudit,
    summary: {
      activeManagedLinks,
      inactiveManagedLinks,
      restrictedManagedLinks,
      preservedDirectLinks: preservedExistingLinks.length,
      restrictedJurisdictionsCount: restrictedJurisdictions.length,
      eligibilityRestrictionsCount: eligibilityRestrictions.length,
    },
  };
}

const PRODUCT_REGULATORY_NOTES: Record<string, string> = {
  cfds: 'Retail CFDs are prohibited for US residents and subject to leverage caps and mandatory risk warnings in UK/EU/AU jurisdictions.',
  'crypto-derivatives': 'Retail cryptocurrency derivatives are banned in the UK (FCA) and restricted in several EEA jurisdictions.',
  forex: 'Retail spot/margin FX is restricted in India (RBI FEMA) and subject to leverage limits in US, UK, EU, AU, and Japan.',
};

interface Props {
  activation: unknown;
  affiliates: unknown;
  loadError: string | null;
  loading: boolean;
  onRetry: () => void;
  onKillSwitch: () => Promise<void>;
  onToggleLinkEnabled: (linkId: number, enabled: boolean) => Promise<void>;
  onNavigateTab: (tab: 'partnerships' | 'reports') => void;
}

export function CommercialSettingsDiagnosticsPanel({
  activation,
  affiliates,
  loadError,
  loading,
  onRetry,
  onKillSwitch,
  onToggleLinkEnabled,
  onNavigateTab,
}: Props) {
  const [confirmingKillSwitch, setConfirmingKillSwitch] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [restrictionFilter, setRestrictionFilter] = useState('');
  const [showAllEligibility, setShowAllEligibility] = useState(false);

  const data = useMemo(
    () => normalizeCommercialDiagnosticsData(activation, affiliates),
    [activation, affiliates]
  );

  const filteredEligibility = useMemo(() => {
    const q = restrictionFilter.trim().toLowerCase();
    if (!q) return data.eligibilityRestrictions;
    return data.eligibilityRestrictions.filter(
      (r) =>
        r.broker_name.toLowerCase().includes(q) ||
        r.jurisdiction_name.toLowerCase().includes(q) ||
        r.iso2.toLowerCase().includes(q) ||
        r.eligibility_status.toLowerCase().includes(q)
    );
  }, [data.eligibilityRestrictions, restrictionFilter]);

  const visibleEligibility = showAllEligibility
    ? filteredEligibility
    : filteredEligibility.slice(0, 12);

  const isUnavailable = !activation && !affiliates && Boolean(loadError);

  return (
    <div className="space-y-6">
      {/* Header & Role Differentiation */}
      <div className="bg-white border border-[#E6E2DA] p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#5B6472]">
              Commercial Governance &amp; Diagnostics
            </p>
            <h2 className="font-serif text-xl text-[#0F1B2D] mt-0.5">
              Commercial Settings &amp; Diagnostics
            </h2>
            <p className="text-xs text-[#5B6472] mt-1 max-w-3xl">
              Emergency commercial suspension, geographical and product restriction visibility, live
              referral link diagnostics, and commercial audit history. Ordinary broker partnership
              applications and affiliate link publication are managed directly in{' '}
              <strong className="text-[#0F1B2D]">Partnerships &amp; Affiliates</strong>.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => onNavigateTab('partnerships')}
              className="inline-flex items-center gap-1.5 border border-[#0F1B2D] bg-[#0F1B2D] text-white px-3 py-1.5 hover:bg-[#1A2D4A] cursor-pointer"
            >
              <Briefcase className="w-3.5 h-3.5" />
              Partnerships &amp; Affiliates
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('reports')}
              className="inline-flex items-center gap-1.5 border border-[#D7D2C8] text-[#0F1B2D] px-3 py-1.5 hover:bg-[#F3F1EC] cursor-pointer"
            >
              <TrendingUp className="w-3.5 h-3.5" />
              Commercial Reports
            </button>
            <button
              type="button"
              onClick={onRetry}
              disabled={loading}
              className="inline-flex items-center gap-1.5 border border-[#D7D2C8] text-[#0F1B2D] px-3 py-1.5 hover:bg-[#F3F1EC] cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>

        {loadError && (
          <div className="border border-[#F5C2C7] bg-[#FDF2F2] text-[#842029] px-4 py-3 text-xs flex flex-wrap items-center justify-between gap-3">
            <span>
              <strong>Diagnostics warning:</strong> {loadError}
              {!isUnavailable && ' Showing available data below.'}
            </span>
            <button
              type="button"
              onClick={onRetry}
              className="border border-[#842029] px-2.5 py-1 font-mono uppercase hover:bg-[#842029] hover:text-white cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 pt-2 border-t border-[#EEEAE2]">
          <div className="border border-[#E6E2DA] bg-[#FCFBF9] p-3">
            <p className="text-[10px] font-mono uppercase text-[#5B6472]">Active Managed</p>
            <p className="font-mono text-xl font-semibold text-[#146C43] tabular-nums mt-0.5">
              {data.summary.activeManagedLinks}
            </p>
          </div>
          <div className="border border-[#E6E2DA] bg-[#FCFBF9] p-3">
            <p className="text-[10px] font-mono uppercase text-[#5B6472]">Inactive Managed</p>
            <p className="font-mono text-xl font-semibold text-[#5B6472] tabular-nums mt-0.5">
              {data.summary.inactiveManagedLinks}
            </p>
          </div>
          <div className="border border-[#E6E2DA] bg-[#FCFBF9] p-3">
            <p className="text-[10px] font-mono uppercase text-[#5B6472]">Restricted</p>
            <p className="font-mono text-xl font-semibold text-[#B42318] tabular-nums mt-0.5">
              {data.summary.restrictedManagedLinks}
            </p>
          </div>
          <div className="border border-[#E6E2DA] bg-[#FCFBF9] p-3">
            <p className="text-[10px] font-mono uppercase text-[#5B6472]">Preserved Direct</p>
            <p className="font-mono text-xl font-semibold text-[#1A4B84] tabular-nums mt-0.5">
              {data.summary.preservedDirectLinks}
            </p>
          </div>
          <div className="border border-[#E6E2DA] bg-[#FCFBF9] p-3">
            <p className="text-[10px] font-mono uppercase text-[#5B6472]">Restricted Countries</p>
            <p className="font-mono text-xl font-semibold text-[#9A5B13] tabular-nums mt-0.5">
              {data.summary.restrictedJurisdictionsCount}
            </p>
          </div>
          <div className="border border-[#E6E2DA] bg-[#FCFBF9] p-3">
            <p className="text-[10px] font-mono uppercase text-[#5B6472]">Broker-Geo Rules</p>
            <p className="font-mono text-xl font-semibold text-[#0F1B2D] tabular-nums mt-0.5">
              {data.summary.eligibilityRestrictionsCount}
            </p>
          </div>
        </div>
      </div>

      {isUnavailable ? (
        <div className="bg-white border border-[#E6E2DA] p-8 text-center space-y-3">
          <ShieldAlert className="w-8 h-8 text-[#B42318] mx-auto" />
          <h3 className="font-serif text-lg text-[#0F1B2D]">
            Commercial diagnostics data is temporarily unavailable
          </h3>
          <p className="text-xs text-[#5B6472] max-w-md mx-auto">
            Your administrator session may lack commercial/compliance permissions or the API did not
            respond. No commercial settings were changed.
          </p>
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center gap-1.5 border border-[#0F1B2D] px-4 py-2 text-xs font-medium text-[#0F1B2D] hover:bg-[#F3F1EC] cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Retry Loading Diagnostics
          </button>
        </div>
      ) : (
        <>
          {/* 1. Emergency Commercial Suspension & Preserved Existing Links */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-[#E6E2DA] p-6 space-y-4">
              <div className="flex items-start gap-3">
                <AlertOctagon className="w-5 h-5 text-[#B42318] shrink-0 mt-0.5" />
                <div>
                  <h3 className="font-serif text-lg text-[#0F1B2D]">
                    Emergency Commercial Suspension
                  </h3>
                  <p className="text-xs text-[#5B6472] mt-1 leading-relaxed">
                    Immediately disables all managed{' '}
                    <span className="font-mono">/api/referrals/go/*</span> referral links across the
                    platform and records an audit entry. Preserved established direct affiliate links
                    (IC Markets, Blueberry Markets, Tickmill) are not deleted.
                  </p>
                </div>
              </div>

              <div className="border-t border-[#EEEAE2] pt-4 flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-[#5B6472]">
                  Currently active managed links:{' '}
                  <strong className="font-mono text-[#0F1B2D]">
                    {data.summary.activeManagedLinks}
                  </strong>
                </p>

                {!confirmingKillSwitch ? (
                  <button
                    type="button"
                    onClick={() => setConfirmingKillSwitch(true)}
                    disabled={busyAction === 'kill-switch'}
                    className="inline-flex items-center gap-1.5 bg-[#B42318] text-white px-3.5 py-2 text-xs font-mono uppercase hover:bg-[#8E1B12] cursor-pointer disabled:opacity-50"
                  >
                    <AlertOctagon className="w-3.5 h-3.5" />
                    Emergency Kill Switch
                  </button>
                ) : (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={busyAction === 'kill-switch'}
                      onClick={async () => {
                        setBusyAction('kill-switch');
                        try {
                          await onKillSwitch();
                        } finally {
                          setBusyAction(null);
                          setConfirmingKillSwitch(false);
                        }
                      }}
                      className="bg-[#B42318] text-white px-3 py-1.5 text-xs font-mono uppercase hover:bg-[#8E1B12] cursor-pointer disabled:opacity-50"
                    >
                      {busyAction === 'kill-switch' ? 'Suspending...' : 'Confirm Suspend All'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmingKillSwitch(false)}
                      className="border border-[#D7D2C8] px-3 py-1.5 text-xs text-[#0F1B2D] hover:bg-[#F3F1EC] cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Preserved Established Affiliate Links */}
            <div className="bg-white border border-[#E6E2DA] p-6 space-y-4">
              <div className="flex items-start gap-3">
                <Link2 className="w-5 h-5 text-[#1A4B84] shrink-0 mt-0.5" />
                <div>
                  <h3 className="font-serif text-lg text-[#0F1B2D]">
                    Preserved Existing Affiliate Links
                  </h3>
                  <p className="text-xs text-[#5B6472] mt-1 leading-relaxed">
                    Intentional established partner links maintained directly on broker profiles.
                    These remain active without legacy gate interference.
                  </p>
                </div>
              </div>

              {data.preservedExistingLinks.length === 0 ? (
                <p className="text-xs text-[#5B6472] border-t border-[#EEEAE2] pt-3">
                  No direct preserved affiliate links detected in current response.
                </p>
              ) : (
                <div className="border-t border-[#EEEAE2] pt-3 space-y-2">
                  {data.preservedExistingLinks.map((item) => (
                    <div
                      key={item.broker_id}
                      className="flex items-center justify-between gap-3 text-xs border border-[#EEEAE2] bg-[#FCFBF9] px-3 py-2"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-[#0F1B2D]">{item.broker_name}</p>
                        <p className="font-mono text-[11px] text-[#5B6472] truncate">
                          {item.official_website}
                        </p>
                      </div>
                      <span className="shrink-0 inline-flex items-center gap-1 text-[10px] font-mono uppercase text-[#146C43] border border-[#ABEFC6] bg-[#ECFDF3] px-2 py-0.5">
                        <ExternalLink className="w-3 h-3" />
                        Preserved
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* 2. Managed Referral Link Diagnostics */}
          <div className="bg-white border border-[#E6E2DA] p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#EEEAE2]">
              <div>
                <h3 className="font-serif text-lg text-[#0F1B2D]">
                  Referral Link Diagnostics ({data.links.length})
                </h3>
                <p className="text-xs text-[#5B6472] mt-0.5">
                  Explains why each managed referral link is currently Active, Inactive, or
                  Restricted under the simplified owner-controlled publication model. To add or edit
                  affiliate URLs, use{' '}
                  <button
                    type="button"
                    onClick={() => onNavigateTab('partnerships')}
                    className="text-[#1A4B84] underline cursor-pointer"
                  >
                    Partnerships &amp; Affiliates
                  </button>
                  .
                </p>
              </div>
            </div>

            {data.links.length === 0 ? (
              <p className="text-sm text-[#5B6472] py-2">
                No managed referral links recorded yet. Create and enable broker affiliate links
                from Partnerships &amp; Affiliates.
              </p>
            ) : (
              <div className="space-y-4">
                {data.links.map((link) => {
                  const ev = link.evaluation;
                  const badgeStyle =
                    ev.statusSummary === 'active'
                      ? 'bg-[#ECFDF3] text-[#146C43] border-[#ABEFC6]'
                      : ev.statusSummary === 'restricted'
                      ? 'bg-[#FDF2F2] text-[#B42318] border-[#F5C2C7]'
                      : 'bg-[#F8F7F3] text-[#5B6472] border-[#D7D2C8]';
                  const badgeLabel =
                    ev.statusSummary === 'active'
                      ? 'ACTIVE (302 LIVE)'
                      : ev.statusSummary === 'restricted'
                      ? 'RESTRICTED (403)'
                      : 'INACTIVE (DISABLED)';
                  const busyKey = `link-${link.id}`;

                  return (
                    <div key={link.id} className="border border-[#E6E2DA] p-4 space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-mono text-xs text-[#1A4B84]">
                            /api/referrals/go/{link.referral_code}
                          </p>
                          <p className="font-medium text-sm text-[#0F1B2D] mt-0.5">
                            {link.broker_name}
                            {link.legal_name ? ` · ${link.legal_name}` : ''}
                            {link.jurisdiction_name
                              ? ` · ${link.jurisdiction_name}${link.iso2 ? ` (${link.iso2})` : ''}`
                              : ''}
                            {link.product_name ? ` · ${link.product_name}` : ''}
                          </p>
                          <p className="text-xs text-[#5B6472] mt-0.5">
                            Category: {link.customer_category} · Logged clicks:{' '}
                            <span className="font-mono tabular-nums">{link.click_count}</span>
                            {link.destination_url && (
                              <>
                                {' '}
                                · Target:{' '}
                                <span className="font-mono text-[11px]">{link.destination_url}</span>
                              </>
                            )}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className={`font-mono font-semibold px-2.5 py-1 border ${badgeStyle}`}>
                            {badgeLabel}
                          </span>
                          <button
                            type="button"
                            disabled={busyAction === busyKey}
                            onClick={async () => {
                              setBusyAction(busyKey);
                              try {
                                await onToggleLinkEnabled(link.id, link.link_enabled !== 1);
                              } finally {
                                setBusyAction(null);
                              }
                            }}
                            className={`border px-2.5 py-1 font-mono cursor-pointer disabled:opacity-50 ${
                              link.link_enabled === 1
                                ? 'border-[#B42318] text-[#B42318] hover:bg-[#FDF2F2]'
                                : 'border-[#146C43] text-[#146C43] hover:bg-[#ECFDF3]'
                            }`}
                          >
                            {link.link_enabled === 1 ? 'Suspend Link' : 'Enable Link'}
                          </button>
                        </div>
                      </div>

                      {!ev.allowed && ev.reasons.length > 0 && (
                        <div className="bg-[#FCFBF9] border border-[#EEEAE2] px-3 py-2 text-xs text-[#4A5568]">
                          <strong className="text-[#0F1B2D]">Why not live:</strong>{' '}
                          {ev.reasons.join(' ')}
                        </div>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 pt-2 border-t border-[#EEEAE2]">
                        {ev.checks.map((c, idx) => (
                          <div key={`${c.check}-${idx}`} className="text-[11px] flex items-start gap-1.5">
                            {c.passed ? (
                              <CheckCircle2 className="w-3.5 h-3.5 text-[#146C43] shrink-0 mt-0.5" />
                            ) : (
                              <XCircle className="w-3.5 h-3.5 text-[#B42318] shrink-0 mt-0.5" />
                            )}
                            <div>
                              <p className="font-mono text-[#0F1B2D]">{c.check}</p>
                              <p className="text-[#5B6472]">{c.detail}</p>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* 3. Applicable Geographical & Product Restrictions */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Geographical Restrictions */}
            <div className="bg-white border border-[#E6E2DA] p-6 space-y-4">
              <div className="flex items-start gap-3">
                <Globe className="w-5 h-5 text-[#9A5B13] shrink-0 mt-0.5" />
                <div>
                  <h3 className="font-serif text-lg text-[#0F1B2D]">
                    Applicable Geographical Restrictions ({data.restrictedJurisdictions.length})
                  </h3>
                  <p className="text-xs text-[#5B6472] mt-0.5">
                    Public commercial referrals are automatically suppressed for visitors located in
                    restricted jurisdictions.
                  </p>
                </div>
              </div>

              {data.restrictedJurisdictions.length === 0 ? (
                <p className="text-xs text-[#5B6472] border-t border-[#EEEAE2] pt-3">
                  No globally restricted jurisdictions returned.
                </p>
              ) : (
                <div className="space-y-2.5 border-t border-[#EEEAE2] pt-3">
                  {data.restrictedJurisdictions.map((j) => (
                    <div key={j.id} className="border border-[#EEEAE2] bg-[#FCFBF9] p-3 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-[#0F1B2D]">
                          {j.name} ({j.iso2})
                        </p>
                        <span className="text-[10px] font-mono uppercase px-2 py-0.5 bg-[#FDF2F2] text-[#B42318] border border-[#F5C2C7]">
                          Restricted
                        </span>
                      </div>
                      {j.forex_regulation && (
                        <p className="text-[11px] text-[#5B6472] leading-snug">{j.forex_regulation}</p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Product Restrictions */}
            <div className="bg-white border border-[#E6E2DA] p-6 space-y-4">
              <div className="flex items-start gap-3">
                <Layers className="w-5 h-5 text-[#365B78] shrink-0 mt-0.5" />
                <div>
                  <h3 className="font-serif text-lg text-[#0F1B2D]">
                    Applicable Product Restrictions ({data.products.length})
                  </h3>
                  <p className="text-xs text-[#5B6472] mt-0.5">
                    Server-side referral filtering respects each broker’s verified permitted product
                    list per jurisdiction (e.g., UK retail crypto-derivatives and US retail CFDs).
                    Legacy global/product switches are retained in storage only and do not block
                    owner-enabled links.
                  </p>
                </div>
              </div>

              {data.products.length === 0 ? (
                <p className="text-xs text-[#5B6472] border-t border-[#EEEAE2] pt-3">
                  No financial product catalogue returned.
                </p>
              ) : (
                <div className="space-y-2 border-t border-[#EEEAE2] pt-3 max-h-72 overflow-y-auto pr-1">
                  {data.products.map((p) => (
                    <div key={p.id} className="border border-[#EEEAE2] bg-[#FCFBF9] px-3 py-2">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-medium text-[#0F1B2D]">{p.name}</p>
                        <span className="text-[10px] font-mono text-[#5B6472]">{p.slug}</span>
                      </div>
                      {PRODUCT_REGULATORY_NOTES[p.slug] && (
                        <p className="text-[11px] text-[#9A5B13] mt-0.5">
                          {PRODUCT_REGULATORY_NOTES[p.slug]}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Broker-Jurisdiction Regulatory Prohibitions & Restrictions */}
          <div className="bg-white border border-[#E6E2DA] p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-serif text-lg text-[#0F1B2D]">
                  Broker–Jurisdiction Prohibitions &amp; Restrictions (
                  {data.eligibilityRestrictions.length})
                </h3>
                <p className="text-xs text-[#5B6472] mt-0.5">
                  Verified regulatory pairings where commercial referral promotion is automatically
                  blocked for visitors in the specified jurisdiction and client category.
                </p>
              </div>
              <input
                type="text"
                value={restrictionFilter}
                onChange={(e) => setRestrictionFilter(e.target.value)}
                placeholder="Filter broker or country (e.g. US, GB, IG)..."
                className="border border-[#D7D2C8] bg-[#FCFBF9] px-3 py-1.5 text-xs w-64"
              />
            </div>

            {visibleEligibility.length === 0 ? (
              <p className="text-xs text-[#5B6472]">No matching broker-jurisdiction restrictions.</p>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#E6E2DA] font-mono text-[11px] text-[#5B6472] uppercase">
                        <th className="py-2 pr-3">Broker</th>
                        <th className="py-2 pr-3">Jurisdiction</th>
                        <th className="py-2 pr-3">Category</th>
                        <th className="py-2 pr-3">Status</th>
                        <th className="py-2">Regulatory Note</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EEEAE2]">
                      {visibleEligibility.map((r) => (
                        <tr key={r.id}>
                          <td className="py-2 pr-3 font-medium text-[#0F1B2D] whitespace-nowrap">
                            {r.broker_name}
                          </td>
                          <td className="py-2 pr-3 whitespace-nowrap">
                            {r.jurisdiction_name} ({r.iso2})
                          </td>
                          <td className="py-2 pr-3 font-mono text-[#5B6472]">{r.customer_category}</td>
                          <td className="py-2 pr-3">
                            <span
                              className={`text-[10px] font-mono uppercase px-1.5 py-0.5 border ${
                                r.eligibility_status === 'prohibited'
                                  ? 'bg-[#FDF2F2] text-[#B42318] border-[#F5C2C7]'
                                  : 'bg-[#FFF8EB] text-[#9A5B13] border-[#F5D69B]'
                              }`}
                            >
                              {r.eligibility_status}
                            </span>
                          </td>
                          <td className="py-2 text-[#5B6472] max-w-md">{r.explanation || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {filteredEligibility.length > 12 && (
                  <button
                    type="button"
                    onClick={() => setShowAllEligibility((v) => !v)}
                    className="text-xs font-mono text-[#1A4B84] hover:underline cursor-pointer"
                  >
                    {showAllEligibility
                      ? 'Show fewer restrictions'
                      : `Show all ${filteredEligibility.length} restricted pairings`}
                  </button>
                )}
              </>
            )}
          </div>

          {/* 4. Relevant Commercial Audit Log */}
          <div className="bg-white border border-[#E6E2DA] p-6 space-y-4">
            <div className="flex items-start gap-3">
              <History className="w-5 h-5 text-[#5B6472] shrink-0 mt-0.5" />
              <div>
                <h3 className="font-serif text-lg text-[#0F1B2D]">
                  Recent Commercial Audit Trail ({data.recentCommercialAudit.length})
                </h3>
                <p className="text-xs text-[#5B6472] mt-0.5">
                  Latest emergency suspensions, affiliate link publications, and partnership status
                  updates.
                </p>
              </div>
            </div>

            {data.recentCommercialAudit.length === 0 ? (
              <p className="text-xs text-[#5B6472] border-t border-[#EEEAE2] pt-3">
                No commercial audit events recorded yet.
              </p>
            ) : (
              <div className="overflow-x-auto border-t border-[#EEEAE2] pt-2">
                <table className="w-full text-xs text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#E6E2DA] font-mono text-[11px] text-[#5B6472] uppercase">
                      <th className="py-2 pr-3">Timestamp</th>
                      <th className="py-2 pr-3">Actor</th>
                      <th className="py-2 pr-3">Action</th>
                      <th className="py-2">Target</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEEAE2]">
                    {data.recentCommercialAudit.map((entry) => (
                      <tr key={entry.id}>
                        <td className="py-2 pr-3 font-mono text-[#5B6472] whitespace-nowrap">
                          {entry.created_at || '—'}
                        </td>
                        <td className="py-2 pr-3 text-[#0F1B2D] whitespace-nowrap">
                          {entry.actor_email}{' '}
                          {entry.actor_role && (
                            <span className="font-mono text-[10px] text-[#5B6472]">
                              ({entry.actor_role})
                            </span>
                          )}
                        </td>
                        <td className="py-2 pr-3 font-mono text-[11px] text-[#1A4B84]">
                          {entry.action}
                        </td>
                        <td className="py-2 font-mono text-[11px] text-[#5B6472]">
                          {entry.target_type}
                          {entry.target_id ? ` #${entry.target_id}` : ''}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
