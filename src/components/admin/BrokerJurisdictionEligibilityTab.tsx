import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CheckCircle2,
  Clock,
  ExternalLink,
  FilePlus2,
  Flag,
  Globe,
  Info,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { apiGet, apiSend } from '../../lib/api';
import {
  FRESHNESS_LABELS,
  type BrokerJurisdictionEligibilityRow,
  type FreshnessStatus,
} from '../../../shared/governance/types';

interface Props {
  brokerId: number;
  brokerName: string;
  adminToken: string;
  adminRole: string;
  initialJurisdictionId?: number | null;
  onNotify: (type: 'ok' | 'err', text: string) => void;
  onOpenEvidenceProposals?: () => void;
}

type FilterKey =
  | 'all'
  | 'eligible'
  | 'restricted'
  | 'informational_only'
  | 'unknown'
  | 'affiliate_permitted'
  | 'affiliate_restricted'
  | 'affiliate_unknown'
  | 'referral_available'
  | 'overdue';

interface MatrixResponse {
  broker: {
    id: number;
    slug: string;
    name: string;
    publication_status: string;
    admission_status: string;
    official_website: string;
    hasActiveAffiliateLink: boolean;
    hasSavedUnpublishedLink: boolean;
    partnershipSummary: {
      lifecycleState: string | null;
      applicantType: string | null;
      externalAffiliateId: string | null;
      commercialModel: string | null;
      approvalStatus: string | null;
      notes: string | null;
    };
  };
  summary: {
    totalJurisdictions: number;
    eligibleCount: number;
    restrictedCount: number;
    informationalCount: number;
    unknownCount: number;
    affiliatePermittedCount: number;
    affiliateRestrictedCount: number;
    affiliateUnknownCount: number;
    referralAvailableCount: number;
    referralSuppressedCount: number;
    currentEvidenceCount: number;
    approachingEvidenceCount: number;
    overdueEvidenceCount: number;
  };
  rows: BrokerJurisdictionEligibilityRow[];
}

function safeHref(url: string | null | undefined): string | null {
  const t = (url || '').trim();
  return /^https?:\/\//i.test(t) ? t : null;
}

function freshnessBadgeClass(status: FreshnessStatus, neverVerified: boolean): string {
  if (neverVerified) return 'bg-[#F3F4F6] text-[#4B5563] border-[#D1D5DB]';
  if (status === 'current') return 'bg-[#ECFDF5] text-[#065F46] border-[#A7F3D0]';
  if (status === 'review_approaching') return 'bg-[#FFFBEB] text-[#92400E] border-[#FDE68A]';
  return 'bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]';
}

function clientStatusBadgeClass(status: string): string {
  if (status === 'verified_available') return 'bg-[#ECFDF5] text-[#065F46] border-[#A7F3D0]';
  if (status === 'informational_only') return 'bg-[#EFF6FF] text-[#1E40AF] border-[#BFDBFE]';
  if (status === 'restricted' || status === 'prohibited') return 'bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]';
  return 'bg-[#F3F4F6] text-[#4B5563] border-[#D1D5DB]';
}

function affiliateStatusBadgeClass(status: string): string {
  if (status === 'permitted') return 'bg-[#ECFDF5] text-[#065F46] border-[#A7F3D0]';
  if (status === 'restricted') return 'bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]';
  return 'bg-[#FFFBEB] text-[#92400E] border-[#FDE68A]';
}

export function BrokerJurisdictionEligibilityTab({
  brokerId,
  brokerName,
  adminToken,
  adminRole,
  initialJurisdictionId,
  onNotify,
  onOpenEvidenceProposals,
}: Props) {
  const [data, setData] = useState<MatrixResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FilterKey>('all');
  const [sortBy, setSortBy] = useState('eligibility');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [expandedJurId, setExpandedJurId] = useState<number | null>(initialJurisdictionId ?? null);

  // Proposal / Priority review quick modal state
  const [proposeRow, setProposeRow] = useState<BrokerJurisdictionEligibilityRow | null>(null);
  const [propForm, setPropForm] = useState({
    eligibility_status: 'verified_available',
    affiliate_promotion_status: 'unknown',
    cpa_tier_summary: '',
    commercial_restrictions_note: '',
    explanation: '',
    supportingEvidence: '',
    officialSourceUrl: '',
    observationDate: new Date().toISOString().slice(0, 10),
    reason: '',
  });
  const [submittingProposal, setSubmittingProposal] = useState(false);

  const [flagRow, setFlagRow] = useState<BrokerJurisdictionEligibilityRow | null>(null);
  const [flagForm, setFlagForm] = useState({
    eventType: 'new_jurisdiction_restriction',
    priority: 'critical',
    title: '',
    summary: '',
    sourceUrl: '',
  });

  const loadMatrix = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set('q', search.trim());
      if (filter !== 'all') qs.set('filter', filter);
      qs.set('sortBy', sortBy);
      qs.set('sortDir', sortDir);
      const res = await apiGet<MatrixResponse>(
        `/api/admin/partnerships/brokers/${brokerId}/jurisdictions?${qs.toString()}`,
        adminToken
      );
      setData(res);
    } catch (err: any) {
      onNotify('err', err?.message || 'Could not load broker jurisdiction eligibility.');
    } finally {
      setLoading(false);
    }
  }, [brokerId, adminToken, search, filter, sortBy, sortDir, onNotify]);

  useEffect(() => {
    loadMatrix();
  }, [loadMatrix]);

  const toggleSort = (col: string) => {
    if (sortBy === col) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(col);
      setSortDir('asc');
    }
  };

  const renderSortIcon = (col: string) => {
    if (sortBy !== col) return <ArrowUpDown className="w-3 h-3 opacity-45" />;
    return sortDir === 'asc' ? (
      <ArrowUp className="w-3 h-3 text-[#C4A269]" />
    ) : (
      <ArrowDown className="w-3 h-3 text-[#C4A269]" />
    );
  };

  const openProposeModal = (row: BrokerJurisdictionEligibilityRow) => {
    setProposeRow(row);
    setPropForm({
      eligibility_status: row.clientEligibilityStatus,
      affiliate_promotion_status: row.affiliatePromotionStatus,
      cpa_tier_summary: row.cpaTierSummary || '',
      commercial_restrictions_note: row.commercialRestrictions[0] || '',
      explanation: row.explanation || '',
      supportingEvidence: '',
      officialSourceUrl: row.supportingEvidence[0]?.source_url || data?.broker.official_website || '',
      observationDate: new Date().toISOString().slice(0, 10),
      reason: `Verified jurisdiction eligibility update for ${brokerName} in ${row.countryName} (${row.iso2}).`,
    });
  };

  const handleSubmitJurisdictionProposal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!proposeRow) return;
    setSubmittingProposal(true);
    try {
      await apiSend(
        '/api/admin/governance/proposals',
        'POST',
        {
          brokerId,
          jurisdictionId: proposeRow.jurisdictionId,
          title: `${brokerName} — ${proposeRow.countryName} (${proposeRow.iso2}) Jurisdiction Eligibility Update`,
          summary: propForm.reason,
          sourceOrigin: 'manual',
          changes: [
            {
              brokerId,
              jurisdictionId: proposeRow.jurisdictionId,
              targetTable: 'broker_jurisdiction_eligibility',
              targetRecordId: proposeRow.eligibilityRecordId,
              targetField: '__jurisdiction_upsert__',
              targetLookup: {
                broker_id: brokerId,
                jurisdiction_id: proposeRow.jurisdictionId,
                customer_category: 'retail',
              },
              proposedValue: {
                legal_entity_id: proposeRow.legalEntityId,
                eligibility_status: propForm.eligibility_status,
                affiliate_promotion_status: propForm.affiliate_promotion_status,
                commercial_promotion_permitted: propForm.affiliate_promotion_status === 'permitted' ? 1 : 0,
                products_available_json: JSON.stringify(proposeRow.productsAvailable),
                leverage_cap: proposeRow.leverageCap,
                cpa_tier_summary: propForm.cpa_tier_summary.trim(),
                commercial_restrictions_note: propForm.commercial_restrictions_note.trim(),
                explanation: propForm.explanation.trim(),
                last_verified_at: propForm.observationDate,
              },
              supportingEvidence: propForm.supportingEvidence.trim(),
              officialSourceUrl: propForm.officialSourceUrl.trim(),
              observationDate: propForm.observationDate,
              reason: propForm.reason.trim(),
              changeCategory:
                propForm.affiliate_promotion_status !== proposeRow.affiliatePromotionStatus
                  ? 'affiliate_promotional_permissions'
                  : 'active_affiliate_jurisdiction_eligibility',
              riskClassification:
                propForm.eligibility_status === 'restricted' ||
                propForm.eligibility_status === 'prohibited' ||
                propForm.affiliate_promotion_status === 'restricted'
                  ? 'high'
                  : 'medium',
            },
          ],
        },
        adminToken
      );
      onNotify(
        'ok',
        `Granular research proposal created for ${proposeRow.countryName} — awaiting explicit owner approval in Evidence Queue.`
      );
      setProposeRow(null);
      await loadMatrix();
    } catch (err: any) {
      onNotify('err', err?.message || 'Could not create research proposal.');
    } finally {
      setSubmittingProposal(false);
    }
  };

  const handleProposeRevalidation = async (row: BrokerJurisdictionEligibilityRow) => {
    if (!row.eligibilityRecordId) {
      onNotify('err', 'No authoritative eligibility row exists yet for this jurisdiction — use "Propose Update" instead.');
      return;
    }
    const obsDate = new Date().toISOString().slice(0, 10);
    try {
      await apiSend(
        '/api/admin/governance/proposals',
        'POST',
        {
          brokerId,
          jurisdictionId: row.jurisdictionId,
          title: `${brokerName} — ${row.countryName} (${row.iso2}) Evidence Revalidation`,
          summary: `Revalidation confirming existing authoritative eligibility record remains accurate as of ${obsDate}.`,
          sourceOrigin: 'manual',
          changes: [
            {
              brokerId,
              jurisdictionId: row.jurisdictionId,
              targetTable: 'broker_jurisdiction_eligibility',
              targetRecordId: row.eligibilityRecordId,
              targetField: '__revalidation__',
              proposedValue: {
                eligibility_status: row.clientEligibilityStatus,
                affiliate_promotion_status: row.affiliatePromotionStatus,
                last_verified_at: obsDate,
              },
              supportingEvidence: `Confirmed against official broker/regulator disclosures on ${obsDate} — existing factual eligibility unchanged.`,
              officialSourceUrl: row.supportingEvidence[0]?.source_url || data?.broker.official_website || '',
              observationDate: obsDate,
              reason: 'Routine risk-based evidence revalidation preserving existing factual record.',
              changeCategory: 'evidence_revalidation',
              riskClassification: 'low',
            },
          ],
        },
        adminToken
      );
      onNotify('ok', `Evidence revalidation proposal queued for owner approval (${row.countryName}).`);
      await loadMatrix();
    } catch (err: any) {
      onNotify('err', err?.message || 'Could not queue revalidation proposal.');
    }
  };

  const handleCreatePriorityFlag = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!flagRow) return;
    try {
      await apiSend(
        '/api/admin/governance/tasks',
        'POST',
        {
          eventType: flagForm.eventType,
          priority: flagForm.priority,
          brokerId,
          jurisdictionId: flagRow.jurisdictionId,
          sourceUrl: flagForm.sourceUrl,
          title: flagForm.title || `${brokerName} (${flagRow.iso2}): Immediate jurisdiction review`,
          summary: flagForm.summary,
        },
        adminToken
      );
      onNotify('ok', `Event-driven priority review logged for ${flagRow.countryName}.`);
      setFlagRow(null);
      await loadMatrix();
    } catch (err: any) {
      onNotify('err', err?.message || 'Could not create priority review task.');
    }
  };

  if (loading && !data) {
    return (
      <div className="bg-white border border-[#E6E2DA] p-6 text-sm text-[#5B6472]">
        Loading authoritative jurisdiction eligibility matrix...
      </div>
    );
  }

  if (!data) return null;

  const canPropose = ['super_admin', 'researcher', 'compliance', 'commercial', 'editor'].includes(adminRole);

  return (
    <div className="space-y-5">
      {/* Authoritative Single-Source-of-Truth Banner */}
      <div className="bg-[#F8F7F3] border border-[#D7D2C8] p-4 flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1 max-w-3xl">
          <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-[0.12em] text-[#0F1B2D]">
            <Globe className="w-3.5 h-3.5 text-[#C4A269]" />
            Single Authoritative Source of Truth · Synced with Public Website Eligibility Engine
          </div>
          <p className="text-xs text-[#4A5568] leading-relaxed">
            Every row reads live authoritative records from <span className="font-mono">jurisdictions</span>,{' '}
            <span className="font-mono">broker_jurisdiction_eligibility</span>,{' '}
            <span className="font-mono">legal_entities</span>,{' '}
            <span className="font-mono">regulatory_licences</span>, and{' '}
            <span className="font-mono">referral_links</span>. Affiliate promotional permission is{' '}
            <strong>never inferred</strong> from client registration availability or commission tables — unverified entries are shown explicitly as{' '}
            <span className="font-mono">Unknown / Not Confirmed</span>. Internal freshness badges are Admin Portal only and never exposed publicly.
          </p>
          {data.broker.hasSavedUnpublishedLink && !data.broker.hasActiveAffiliateLink && (
            <p className="text-xs text-[#92400E] bg-[#FFFBEB] border border-[#FDE68A] px-2.5 py-1.5 inline-block mt-1">
              <AlertTriangle className="w-3.5 h-3.5 inline mr-1.5 -mt-0.5" />
              Saved affiliate link exists for <strong>{data.broker.name}</strong> but remains{' '}
              <strong>unpublished</strong> (owner activation disabled). Public referral availability is suppressed across all jurisdictions until explicitly authorised.
            </p>
          )}
        </div>
        <div className="flex items-center gap-2">
          {onOpenEvidenceProposals && (
            <button
              type="button"
              onClick={onOpenEvidenceProposals}
              className="border border-[#0F1B2D] text-[#0F1B2D] bg-white px-3 py-1.5 text-xs font-mono hover:bg-[#0F1B2D] hover:text-white cursor-pointer"
            >
              Open Research Proposals
            </button>
          )}
          <button
            type="button"
            onClick={loadMatrix}
            className="inline-flex items-center gap-1.5 border border-[#D7D2C8] bg-white px-3 py-1.5 text-xs font-mono text-[#0F1B2D] hover:bg-[#F3F1EC] cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
        </div>
      </div>

      {/* Real DB-derived Summary KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5 text-xs">
        {[
          { label: 'Total Jurisdictions', val: data.summary.totalJurisdictions, tone: 'text-[#0F1B2D]' },
          { label: 'Client Eligible', val: data.summary.eligibleCount, tone: 'text-[#065F46]' },
          { label: 'Restricted / Prohib.', val: data.summary.restrictedCount, tone: 'text-[#991B1B]' },
          { label: 'Informational Only', val: data.summary.informationalCount, tone: 'text-[#1E40AF]' },
          { label: 'Client Unknown', val: data.summary.unknownCount, tone: 'text-[#4B5563]' },
          { label: 'Affiliate Permitted', val: data.summary.affiliatePermittedCount, tone: 'text-[#065F46]' },
          { label: 'Affiliate Unknown', val: data.summary.affiliateUnknownCount, tone: 'text-[#92400E]' },
          { label: 'Live Public Referral', val: data.summary.referralAvailableCount, tone: 'text-[#0F1B2D]' },
        ].map((kpi) => (
          <div key={kpi.label} className="bg-white border border-[#E6E2DA] p-3">
            <p className="text-[10px] font-mono uppercase tracking-wider text-[#5B6472]">{kpi.label}</p>
            <p className={`text-xl font-serif font-semibold tabular-nums mt-0.5 ${kpi.tone}`}>{kpi.val}</p>
          </div>
        ))}
      </div>

      {/* Search + Filters */}
      <div className="bg-white border border-[#E6E2DA] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[240px] max-w-md">
            <Search className="w-3.5 h-3.5 text-[#5B6472] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search country, ISO code, legal entity, regulator, or licence..."
              className="w-full border border-[#D7D2C8] pl-8 pr-3 py-1.5 text-xs focus:outline-none focus:border-[#0F1B2D]"
            />
          </div>
          <p className="text-xs font-mono text-[#5B6472]">
            Showing <strong className="text-[#0F1B2D]">{data.rows.length}</strong> of{' '}
            {data.summary.totalJurisdictions} jurisdictions
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 'all', label: 'All Jurisdictions' },
              { id: 'eligible', label: `Eligible (${data.summary.eligibleCount})` },
              { id: 'restricted', label: `Restricted (${data.summary.restrictedCount})` },
              { id: 'informational_only', label: `Informational Only (${data.summary.informationalCount})` },
              { id: 'unknown', label: `Unknown (${data.summary.unknownCount})` },
              { id: 'affiliate_permitted', label: `Affiliate Permitted (${data.summary.affiliatePermittedCount})` },
              { id: 'affiliate_restricted', label: `Affiliate Restricted (${data.summary.affiliateRestrictedCount})` },
              { id: 'affiliate_unknown', label: `Affiliate Unknown (${data.summary.affiliateUnknownCount})` },
              { id: 'overdue', label: `Review Overdue` },
            ] as Array<{ id: FilterKey; label: string }>
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={`px-2.5 py-1 text-[11px] font-mono border cursor-pointer transition-colors ${
                filter === f.id
                  ? 'bg-[#0F1B2D] text-white border-[#0F1B2D]'
                  : 'bg-white text-[#2C3545] border-[#D7D2C8] hover:bg-[#F8F7F3]'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Jurisdiction Eligibility Table */}
      <div className="bg-white border border-[#E6E2DA] overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-[#F8F7F3] border-b border-[#D7D2C8] text-[10px] font-mono uppercase tracking-wider text-[#4A5568]">
              {[
                { key: 'country', label: 'Country & ISO' },
                { key: 'entity', label: 'Legal Entity & Regulator' },
                { key: 'eligibility', label: 'Client & Product Eligibility' },
                { key: 'affiliate', label: 'Affiliate Promotion & CPA' },
                { key: 'referral', label: 'Effective Public Referral' },
                { key: 'last_verified', label: 'Verified / Next Review' },
                { key: 'freshness', label: 'Freshness (Internal)' },
              ].map((col) => (
                <th key={col.key} className="p-3 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => toggleSort(col.key)}
                    className={`inline-flex items-center gap-1 cursor-pointer hover:text-[#0F1B2D] ${
                      sortBy === col.key ? 'text-[#0F1B2D] font-bold' : ''
                    }`}
                  >
                    {col.label}
                    {renderSortIcon(col.key)}
                  </button>
                </th>
              ))}
              <th className="p-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EEEAE2]">
            {data.rows.map((row) => {
              const isExpanded = expandedJurId === row.jurisdictionId;
              return (
                <React.Fragment key={row.jurisdictionId}>
                  <tr
                    className={`hover:bg-[#FAF9F6] ${
                      isExpanded ? 'bg-[#FAF8F2]' : ''
                    }`}
                  >
                    <td className="p-3 align-top">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedJurId(isExpanded ? null : row.jurisdictionId)
                        }
                        className="text-left cursor-pointer group"
                      >
                        <p className="font-semibold text-[#0F1B2D] group-hover:underline">
                          {row.flagEmoji ? `${row.flagEmoji} ` : ''}
                          {row.countryName}
                        </p>
                        <p className="text-[11px] font-mono text-[#5B6472]">
                          {row.iso2} / {row.iso3} · {row.continent}
                        </p>
                        {(row.openReviewTaskCount > 0 || row.pendingProposalChangeCount > 0) && (
                          <div className="flex flex-wrap gap-1 mt-1">
                            {row.openReviewTaskCount > 0 && (
                              <span className="px-1.5 py-0.5 text-[10px] font-mono bg-[#FEF3C7] text-[#92400E] border border-[#FDE68A]">
                                {row.openReviewTaskCount} open task
                              </span>
                            )}
                            {row.pendingProposalChangeCount > 0 && (
                              <span className="px-1.5 py-0.5 text-[10px] font-mono bg-[#EFF6FF] text-[#1E40AF] border border-[#BFDBFE]">
                                {row.pendingProposalChangeCount} proposal
                              </span>
                            )}
                          </div>
                        )}
                      </button>
                    </td>

                    <td className="p-3 align-top max-w-[220px]">
                      {row.legalEntityName ? (
                        <>
                          <p className="font-medium text-[#0F1B2D]">{row.legalEntityName}</p>
                          <p className="text-[11px] text-[#5B6472] mt-0.5">
                            {row.regulatorAbbr || 'Regulator Not Confirmed'}
                            {row.licenceNumber ? ` · ${row.licenceNumber}` : ''}
                          </p>
                          {row.licenceStatus && (
                            <span className="inline-block mt-1 px-1.5 py-0.5 text-[10px] font-mono border border-[#D7D2C8] bg-[#F8F7F3] text-[#2C3545]">
                              Licence: {row.licenceStatus}
                            </span>
                          )}
                        </>
                      ) : (
                        <p className="text-[#6B7280] italic">Unknown / Not Confirmed</p>
                      )}
                    </td>

                    <td className="p-3 align-top max-w-[230px]">
                      <span
                        className={`inline-block px-2 py-0.5 text-[10px] font-mono border ${clientStatusBadgeClass(
                          row.clientEligibilityStatus
                        )}`}
                      >
                        {row.clientEligibilityLabel}
                      </span>
                      <p className="text-[10px] font-mono text-[#5B6472] mt-1">
                        Certainty:{' '}
                        <span className="uppercase font-semibold text-[#0F1B2D]">
                          {row.factCertainty}
                        </span>
                      </p>
                      {row.productsAvailable.length > 0 ? (
                        <p className="text-[11px] text-[#4A5568] mt-1">
                          Products: {row.productsAvailable.join(', ')}
                        </p>
                      ) : (
                        <p className="text-[11px] text-[#6B7280] mt-1">Products: Not Confirmed</p>
                      )}
                    </td>

                    <td className="p-3 align-top max-w-[230px]">
                      <span
                        className={`inline-block px-2 py-0.5 text-[10px] font-mono border ${affiliateStatusBadgeClass(
                          row.affiliatePromotionStatus
                        )}`}
                      >
                        {row.affiliatePromotionLabel}
                      </span>
                      <p className="text-[11px] text-[#4A5568] mt-1">
                        CPA / Rate:{' '}
                        {row.cpaTierSummary ? (
                          <strong className="text-[#0F1B2D]">{row.cpaTierSummary}</strong>
                        ) : (
                          <span className="text-[#6B7280] italic">Not Confirmed</span>
                        )}
                      </p>
                      {row.commercialRestrictions.length > 0 && (
                        <p className="text-[10px] text-[#7F1D1D] mt-1 line-clamp-2">
                          {row.commercialRestrictions[0]}
                        </p>
                      )}
                    </td>

                    <td className="p-3 align-top max-w-[240px]">
                      <div className="flex items-center gap-1.5">
                        {row.effectiveReferralAvailability === 'available' ? (
                          <ShieldCheck className="w-3.5 h-3.5 text-[#065F46] shrink-0" />
                        ) : (
                          <ShieldAlert className="w-3.5 h-3.5 text-[#92400E] shrink-0" />
                        )}
                        <span className="font-semibold text-[#0F1B2D]">
                          {row.effectiveReferralLabel}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#4A5568] mt-1 leading-snug">
                        {row.effectiveReferralReasons[0]}
                      </p>
                    </td>

                    <td className="p-3 align-top whitespace-nowrap font-mono text-[11px]">
                      <p className="text-[#0F1B2D]">
                        Verified: {row.lastVerifiedAt || 'Not Verified'}
                      </p>
                      <p className="text-[#5B6472] mt-0.5">
                        Next: {row.nextReviewDate || 'Immediate'}
                      </p>
                      <p className="text-[10px] text-[#6B7280] mt-0.5">
                        {row.supportingEvidence.length} evidence link(s)
                      </p>
                    </td>

                    <td className="p-3 align-top whitespace-nowrap">
                      <span
                        className={`inline-block px-2 py-0.5 text-[10px] font-mono border ${freshnessBadgeClass(
                          row.freshnessStatus,
                          row.neverVerified
                        )}`}
                      >
                        {row.neverVerified
                          ? 'Unverified'
                          : FRESHNESS_LABELS[row.freshnessStatus]}
                      </span>
                      {!row.neverVerified && row.daysOverdue != null && row.daysOverdue > 0 && (
                        <p className="text-[10px] font-mono text-[#991B1B] mt-1">
                          {row.daysOverdue}d overdue
                        </p>
                      )}
                    </td>

                    <td className="p-3 align-top text-right whitespace-nowrap space-y-1">
                      {canPropose && (
                        <div className="flex flex-col items-end gap-1">
                          <button
                            type="button"
                            onClick={() => openProposeModal(row)}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[10px] font-mono bg-[#0F1B2D] text-white hover:bg-[#1A4B84] cursor-pointer"
                          >
                            <FilePlus2 className="w-3 h-3" /> Propose Update
                          </button>
                          {row.eligibilityRecordId && (
                            <button
                              type="button"
                              onClick={() => handleProposeRevalidation(row)}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[10px] font-mono border border-[#D7D2C8] bg-white text-[#0F1B2D] hover:bg-[#F3F1EC] cursor-pointer"
                            >
                              <CheckCircle2 className="w-3 h-3 text-[#065F46]" /> Revalidate
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setFlagRow(row);
                              setFlagForm({
                                eventType: 'new_jurisdiction_restriction',
                                priority: 'critical',
                                title: `${brokerName} (${row.iso2}): Jurisdiction eligibility review`,
                                summary: '',
                                sourceUrl: row.supportingEvidence[0]?.source_url || '',
                              });
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[10px] font-mono border border-[#FECACA] bg-[#FEF2F2] text-[#991B1B] hover:bg-[#FEE2E2] cursor-pointer"
                          >
                            <Flag className="w-3 h-3" /> Priority Review
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>

                  {/* Expanded Evidence & Full Explanation Row */}
                  {isExpanded && (
                    <tr className="bg-[#FAF8F2]">
                      <td colSpan={8} className="p-4 border-t border-[#E6E2DA]">
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                          <div className="space-y-1.5">
                            <p className="font-mono text-[10px] uppercase tracking-wider text-[#5B6472]">
                              Authoritative Assessment & Certainty
                            </p>
                            <p className="text-[#0F1B2D] leading-relaxed">{row.explanation}</p>
                            <p className="text-[#5B6472] italic">{row.factCertaintyNote}</p>
                            <p className="text-[#4A5568]">
                              <strong>Leverage Cap:</strong> {row.leverageCap}
                            </p>
                            {row.consumerProtectionSummary && (
                              <p className="text-[#4A5568]">
                                <strong>Protection:</strong> {row.consumerProtectionSummary}
                              </p>
                            )}
                          </div>

                          <div className="space-y-1.5">
                            <p className="font-mono text-[10px] uppercase tracking-wider text-[#5B6472]">
                              Commercial Restrictions & Referral Decision
                            </p>
                            {row.effectiveReferralReasons.map((reason, idx) => (
                              <p key={idx} className="text-[#0F1B2D] flex items-start gap-1.5">
                                <Info className="w-3.5 h-3.5 text-[#1A4B84] shrink-0 mt-0.5" />
                                <span>{reason}</span>
                              </p>
                            ))}
                            {row.commercialRestrictions.length > 0 ? (
                              <ul className="list-disc pl-4 text-[#4A5568] space-y-1 mt-2">
                                {row.commercialRestrictions.map((c, idx) => (
                                  <li key={idx}>{c}</li>
                                ))}
                              </ul>
                            ) : (
                              <p className="text-[#6B7280] italic">No specific commercial restriction notes recorded.</p>
                            )}
                          </div>

                          <div className="space-y-1.5">
                            <p className="font-mono text-[10px] uppercase tracking-wider text-[#5B6472]">
                              Supporting Evidence & Source Links ({row.supportingEvidence.length})
                            </p>
                            {row.supportingEvidence.length === 0 ? (
                              <p className="text-[#6B7280] italic">
                                No direct evidence links recorded for this jurisdiction yet.
                              </p>
                            ) : (
                              <div className="space-y-2 max-h-48 overflow-y-auto">
                                {row.supportingEvidence.map((ev) => {
                                  const href = safeHref(ev.source_url);
                                  return (
                                    <div key={ev.id} className="bg-white border border-[#E6E2DA] p-2">
                                      <p className="font-mono text-[10px] text-[#5B6472]">
                                        {ev.source_organisation} · {ev.verification_date} ({ev.evidence_status})
                                      </p>
                                      <p className="text-[#0F1B2D] mt-0.5">{ev.verified_fact}</p>
                                      {href && (
                                        <a
                                          href={href}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="inline-flex items-center gap-1 text-[#1A4B84] underline mt-1 break-all"
                                        >
                                          Official Source <ExternalLink className="w-3 h-3" />
                                        </a>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Modal: Propose Granular Jurisdiction Eligibility Update */}
      {proposeRow && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmitJurisdictionProposal}
            className="bg-white border-2 border-[#0F1B2D] max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[10px] font-mono uppercase tracking-wider text-[#C4A269]">
                  Draft Research Proposal · Requires Owner Approval Before Applying
                </p>
                <h3 className="font-serif text-xl text-[#0F1B2D]">
                  {brokerName} — {proposeRow.countryName} ({proposeRow.iso2})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setProposeRow(null)}
                className="text-xs font-mono text-[#5B6472] hover:text-[#0F1B2D] cursor-pointer"
              >
                Close
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <label className="space-y-1">
                <span className="font-mono text-[10px] uppercase text-[#5B6472]">
                  Client Registration Eligibility
                </span>
                <select
                  value={propForm.eligibility_status}
                  onChange={(e) => setPropForm({ ...propForm, eligibility_status: e.target.value })}
                  className="w-full border border-[#D7D2C8] bg-white px-2.5 py-1.5"
                >
                  <option value="verified_available">Eligible (Verified Available)</option>
                  <option value="informational_only">Informational Only</option>
                  <option value="restricted">Restricted</option>
                  <option value="prohibited">Prohibited</option>
                  <option value="unverified">Unknown / Unverified</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="font-mono text-[10px] uppercase text-[#5B6472]">
                  Affiliate Promotional Permission
                </span>
                <select
                  value={propForm.affiliate_promotion_status}
                  onChange={(e) =>
                    setPropForm({ ...propForm, affiliate_promotion_status: e.target.value })
                  }
                  className="w-full border border-[#D7D2C8] bg-white px-2.5 py-1.5"
                >
                  <option value="unknown">Unknown / Not Confirmed</option>
                  <option value="permitted">Permitted (Confirmed)</option>
                  <option value="restricted">Restricted (Confirmed)</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="font-mono text-[10px] uppercase text-[#5B6472]">
                  Confirmed CPA Tier / Rate (leave blank if unconfirmed)
                </span>
                <input
                  type="text"
                  value={propForm.cpa_tier_summary}
                  onChange={(e) => setPropForm({ ...propForm, cpa_tier_summary: e.target.value })}
                  placeholder="e.g. Tier 2 — $400 CPA (only if confirmed)"
                  className="w-full border border-[#D7D2C8] px-2.5 py-1.5"
                />
              </label>

              <label className="space-y-1">
                <span className="font-mono text-[10px] uppercase text-[#5B6472]">
                  Research / Observation Date
                </span>
                <input
                  type="date"
                  required
                  value={propForm.observationDate}
                  onChange={(e) => setPropForm({ ...propForm, observationDate: e.target.value })}
                  className="w-full border border-[#D7D2C8] px-2.5 py-1.5 font-mono"
                />
              </label>
            </div>

            <label className="block space-y-1 text-xs">
              <span className="font-mono text-[10px] uppercase text-[#5B6472]">
                Commercial Restrictions Note
              </span>
              <input
                type="text"
                value={propForm.commercial_restrictions_note}
                onChange={(e) =>
                  setPropForm({ ...propForm, commercial_restrictions_note: e.target.value })
                }
                placeholder="e.g. No active UK retail solicitation; FSCA disclaimer required"
                className="w-full border border-[#D7D2C8] px-2.5 py-1.5"
              />
            </label>

            <label className="block space-y-1 text-xs">
              <span className="font-mono text-[10px] uppercase text-[#5B6472]">
                Authoritative Eligibility Explanation
              </span>
              <textarea
                rows={2}
                value={propForm.explanation}
                onChange={(e) => setPropForm({ ...propForm, explanation: e.target.value })}
                className="w-full border border-[#D7D2C8] px-2.5 py-1.5"
              />
            </label>

            <label className="block space-y-1 text-xs">
              <span className="font-mono text-[10px] uppercase text-[#5B6472]">
                Official Source URL
              </span>
              <input
                type="url"
                value={propForm.officialSourceUrl}
                onChange={(e) => setPropForm({ ...propForm, officialSourceUrl: e.target.value })}
                placeholder="https://..."
                className="w-full border border-[#D7D2C8] px-2.5 py-1.5"
              />
            </label>

            <label className="block space-y-1 text-xs">
              <span className="font-mono text-[10px] uppercase text-[#5B6472]">
                Supporting Evidence (required)
              </span>
              <textarea
                required
                minLength={5}
                rows={2}
                value={propForm.supportingEvidence}
                onChange={(e) => setPropForm({ ...propForm, supportingEvidence: e.target.value })}
                placeholder="Cite exact regulatory register entry, partner agreement clause, or broker confirmation email..."
                className="w-full border border-[#D7D2C8] px-2.5 py-1.5"
              />
            </label>

            <label className="block space-y-1 text-xs">
              <span className="font-mono text-[10px] uppercase text-[#5B6472]">
                Reason for Proposed Change (required)
              </span>
              <input
                type="text"
                required
                minLength={3}
                value={propForm.reason}
                onChange={(e) => setPropForm({ ...propForm, reason: e.target.value })}
                className="w-full border border-[#D7D2C8] px-2.5 py-1.5"
              />
            </label>

            <div className="flex justify-end gap-2 pt-2 border-t border-[#EEEAE2]">
              <button
                type="button"
                onClick={() => setProposeRow(null)}
                className="border border-[#D7D2C8] px-4 py-2 text-xs font-mono cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submittingProposal}
                className="bg-[#0F1B2D] text-white px-4 py-2 text-xs font-mono uppercase tracking-wider hover:bg-[#1A4B84] disabled:opacity-50 cursor-pointer"
              >
                {submittingProposal ? 'Submitting...' : 'Submit Proposal for Owner Approval'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Event-Driven Priority Review */}
      {flagRow && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreatePriorityFlag}
            className="bg-white border-2 border-[#991B1B] max-w-lg w-full p-6 space-y-4 text-xs"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-mono text-[10px] uppercase tracking-wider text-[#991B1B]">
                  Event-Driven Priority Review · Immediate Queueing
                </p>
                <h3 className="font-serif text-lg text-[#0F1B2D]">
                  {brokerName} — {flagRow.countryName} ({flagRow.iso2})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setFlagRow(null)}
                className="font-mono text-[#5B6472] hover:text-[#0F1B2D] cursor-pointer"
              >
                Close
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1">
                <span className="font-mono text-[10px] uppercase text-[#5B6472]">Trigger Event</span>
                <select
                  value={flagForm.eventType}
                  onChange={(e) => setFlagForm({ ...flagForm, eventType: e.target.value })}
                  className="w-full border border-[#D7D2C8] bg-white px-2 py-1.5"
                >
                  <option value="regulatory_warning">Regulatory Warning</option>
                  <option value="licence_suspension_or_change">Licence Suspension / Change</option>
                  <option value="new_jurisdiction_restriction">New Jurisdiction Restriction</option>
                  <option value="broker_correspondence">Broker Correspondence</option>
                  <option value="affiliate_agreement_change">Affiliate Agreement Change</option>
                  <option value="commercial_terms_change">Commercial Terms Change</option>
                  <option value="new_legal_entity">New Legal Entity</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-mono text-[10px] uppercase text-[#5B6472]">Priority</span>
                <select
                  value={flagForm.priority}
                  onChange={(e) => setFlagForm({ ...flagForm, priority: e.target.value })}
                  className="w-full border border-[#D7D2C8] bg-white px-2 py-1.5"
                >
                  <option value="critical">Critical</option>
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                </select>
              </label>
            </div>

            <label className="block space-y-1">
              <span className="font-mono text-[10px] uppercase text-[#5B6472]">Title</span>
              <input
                type="text"
                required
                value={flagForm.title}
                onChange={(e) => setFlagForm({ ...flagForm, title: e.target.value })}
                className="w-full border border-[#D7D2C8] px-2.5 py-1.5"
              />
            </label>

            <label className="block space-y-1">
              <span className="font-mono text-[10px] uppercase text-[#5B6472]">Summary & Details</span>
              <textarea
                rows={3}
                required
                value={flagForm.summary}
                onChange={(e) => setFlagForm({ ...flagForm, summary: e.target.value })}
                placeholder="Describe regulatory notice, broker email, or restriction change..."
                className="w-full border border-[#D7D2C8] px-2.5 py-1.5"
              />
            </label>

            <label className="block space-y-1">
              <span className="font-mono text-[10px] uppercase text-[#5B6472]">Source URL (optional)</span>
              <input
                type="url"
                value={flagForm.sourceUrl}
                onChange={(e) => setFlagForm({ ...flagForm, sourceUrl: e.target.value })}
                className="w-full border border-[#D7D2C8] px-2.5 py-1.5"
              />
            </label>

            <div className="flex justify-end gap-2 pt-2 border-t border-[#EEEAE2]">
              <button
                type="button"
                onClick={() => setFlagRow(null)}
                className="border border-[#D7D2C8] px-4 py-2 font-mono cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="bg-[#991B1B] text-white px-4 py-2 font-mono uppercase tracking-wider hover:bg-[#7F1D1D] cursor-pointer"
              >
                Log Priority Review
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
