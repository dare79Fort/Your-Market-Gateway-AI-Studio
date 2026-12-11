import React, { useCallback, useEffect, useState } from 'react';
import {
  Briefcase,
  Building2,
  Check,
  ClipboardCopy,
  Download,
  ExternalLink,
  Layers,
  ListChecks,
  Network,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  UserCheck,
} from 'lucide-react';
import { apiGet, apiSend, asArray } from '../../lib/api';
import {
  COMMERCIAL_MODELS,
  ELIGIBILITY_LABELS,
  ELIGIBILITY_STATUSES,
  PRIORITY_TIERS,
  PROGRAMME_AVAILABILITY_STATUSES,
  SIMPLE_PARTNERSHIP_STATUSES,
  SIMPLE_STATUS_LABELS,
  mapLifecycleToSimpleStatus,
  type AffiliateNetworkRecord,
  type ApplicationPreparationPackage,
  type BrokerAffiliateIntelligenceRecord,
  type MarketingChannelRecord,
  type PartnerProfileRecord,
  type SimplePartnershipStatus,
} from '../../../shared/partnerships/types';
import { PartnershipBrokerDetail } from './PartnershipBrokerDetail';

interface Props {
  adminToken: string;
  adminRole: string;
  onNotify: (type: 'ok' | 'err', text: string) => void;
}

type SubTab = 'directory' | 'networks' | 'profiles' | 'queue';

interface DashboardMetrics {
  totalBrokersInUniverse: number;
  brokersResearched: number;
  initialResearchCompleted?: number;
  brokersResearchPending: number;
  confirmedProgrammes: number;
  programmeAvailabilityVerified?: number;
  verifiedOfficialRecords?: number;
  partialOfficialRecords?: number;
  noSuitableProgramme: number;
  directConfirmationRequired: number;
  corporateEligible: number;
  individualEligible: number;
  bothStructuresSupported: number;
  ukApplicantEligibilityVerified?: number;
  topquestPreferredEligible: number;
  applicationReady?: number;
  existingPartnershipsCount: number;
  applicationsPrepared: number;
  applicationsSubmitted: number;
  awaitingVerificationOrApproval: number;
  partnershipsApproved: number;
  complianceReviewPending: number;
  commercialActivationEligible: number;
  commercialActivationAuthorised: number;
  activeAffiliateLinksCount?: number;
  preservedExistingLinksCount?: number;
  sharedNetworkConsolidatedBrokers: number;
  openResearchTasks: number;
  quickWinCount: number;
  highPriorityCount: number;
}

function safeHttpHref(url: string | null | undefined): string | null {
  const trimmed = (url || '').trim();
  return /^https?:\/\//i.test(trimmed) ? trimmed : null;
}

function tierBadgeClass(tier: string): string {
  switch (tier) {
    case 'quick_win':
      return 'bg-[#0F1B2D] text-[#C4A269] border-[#0F1B2D]';
    case 'high':
      return 'bg-[#F0FDF4] text-[#146C43] border-[#BBF7D0]';
    case 'medium':
      return 'bg-[#F8FAFC] text-[#334155] border-[#CBD5E1]';
    case 'low':
    case 'deferred':
      return 'bg-[#FFFBEB] text-[#9A5B13] border-[#FDE68A]';
    default:
      return 'bg-[#F3F4F6] text-[#6B7280] border-[#E5E7EB]';
  }
}

function simpleStatusBadgeClass(status: SimplePartnershipStatus): string {
  switch (status) {
    case 'active':
      return 'bg-[#F0FDF4] text-[#146C43] border-[#BBF7D0]';
    case 'approved':
      return 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]';
    case 'submitted':
    case 'under_review':
    case 'application_in_progress':
      return 'bg-[#FFFBEB] text-[#9A5B13] border-[#FDE68A]';
    case 'rejected':
    case 'suspended':
    case 'terminated':
      return 'bg-[#FEF2F2] text-[#B42318] border-[#FECACA]';
    default:
      return 'bg-[#F8FAFC] text-[#475569] border-[#E2E8F0]';
  }
}

export function PartnershipManagementPanel({ adminToken, adminRole, onNotify }: Props) {
  const [subTab, setSubTab] = useState<SubTab>('directory');
  const [selectedBrokerId, setSelectedBrokerId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);

  // Dashboard state
  const [globalCommercialActive, setGlobalCommercialActive] = useState(false);
  const [metrics, setMetrics] = useState<DashboardMetrics | null>(null);
  const [rows, setRows] = useState<BrokerAffiliateIntelligenceRecord[]>([]);
  const [networkOptions, setNetworkOptions] = useState<Array<{ id: number; name: string; network_type: string }>>([]);

  // Filters
  const [q, setQ] = useState('');
  const [availability, setAvailability] = useState('');
  const [corporateEligibility, setCorporateEligibility] = useState('');
  const [individualEligibility, setIndividualEligibility] = useState('');
  const [simpleStatus, setSimpleStatus] = useState('');
  const [priorityTier, setPriorityTier] = useState('');
  const [networkId, setNetworkId] = useState('');
  const [commercialModel, setCommercialModel] = useState('');
  const [existingOnly, setExistingOnly] = useState(false);
  const [liveLinksOnly, setLiveLinksOnly] = useState(false);
  const [complianceFlagOnly, setComplianceFlagOnly] = useState(false);
  const [sortBy, setSortBy] = useState('priority_desc');

  // Batch preparation state
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [batchPackages, setBatchPackages] = useState<ApplicationPreparationPackage[] | null>(null);
  const [batchLoading, setBatchLoading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Networks, Profiles, Channels, Tasks
  const [networks, setNetworks] = useState<AffiliateNetworkRecord[]>([]);
  const [profiles, setProfiles] = useState<Array<PartnerProfileRecord & { computedMissingFields?: string[] }>>([]);
  const [channels, setChannels] = useState<MarketingChannelRecord[]>([]);
  const [tasks, setTasks] = useState<any[]>([]);
  const [editingProfileId, setEditingProfileId] = useState<number | null>(null);
  const [profileDraft, setProfileDraft] = useState<Record<string, string>>({});
  const [showAddChannel, setShowAddChannel] = useState(false);
  const [channelForm, setChannelForm] = useState({
    name: '',
    channel_type: 'other',
    official_url: '',
    description: '',
    audience_size_verified: 'Unverified — awaiting owner analytics confirmation',
    traffic_acquisition_methods: '',
    intended_promotional_activities: '',
  });

  const loadDirectory = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set('q', q.trim());
      if (availability) params.set('availability', availability);
      if (corporateEligibility) params.set('corporateEligibility', corporateEligibility);
      if (individualEligibility) params.set('individualEligibility', individualEligibility);
      if (simpleStatus) params.set('simpleStatus', simpleStatus);
      if (priorityTier) params.set('priorityTier', priorityTier);
      if (networkId) params.set('networkId', networkId);
      if (commercialModel) params.set('commercialModel', commercialModel);
      if (existingOnly) params.set('existingOnly', 'true');
      if (liveLinksOnly) params.set('liveLinksOnly', 'true');
      if (complianceFlagOnly) params.set('complianceFlagOnly', 'true');
      if (sortBy) params.set('sortBy', sortBy);

      const data = await apiGet<{
        globalCommercialActive: boolean;
        metrics: DashboardMetrics;
        brokers: BrokerAffiliateIntelligenceRecord[];
        networks: Array<{ id: number; name: string; network_type: string }>;
      }>(`/api/admin/partnerships/dashboard?${params.toString()}`, adminToken);

      setGlobalCommercialActive(Boolean(data.globalCommercialActive));
      setMetrics(data.metrics);
      setRows(asArray(data.brokers));
      setNetworkOptions(asArray(data.networks));
    } catch (err: any) {
      onNotify('err', err?.message || 'Failed to load partnership intelligence dashboard.');
    } finally {
      setLoading(false);
    }
  }, [
    adminToken,
    q,
    availability,
    corporateEligibility,
    individualEligibility,
    simpleStatus,
    priorityTier,
    networkId,
    commercialModel,
    existingOnly,
    liveLinksOnly,
    complianceFlagOnly,
    sortBy,
    onNotify,
  ]);

  const loadNetworks = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiGet<{ networks: AffiliateNetworkRecord[] }>('/api/admin/partnerships/networks', adminToken);
      setNetworks(asArray(data.networks));
    } catch (err: any) {
      onNotify('err', err?.message || 'Failed to load affiliate networks.');
    } finally {
      setLoading(false);
    }
  }, [adminToken, onNotify]);

  const loadProfiles = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiGet<{
        profiles: Array<PartnerProfileRecord & { computedMissingFields?: string[] }>;
        channels: MarketingChannelRecord[];
      }>('/api/admin/partnerships/profiles', adminToken);
      setProfiles(asArray(data.profiles));
      setChannels(asArray(data.channels));
    } catch (err: any) {
      onNotify('err', err?.message || 'Failed to load partner profiles and channels.');
    } finally {
      setLoading(false);
    }
  }, [adminToken, onNotify]);

  const loadTasks = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiGet<{ tasks: any[] }>('/api/admin/partnerships/tasks', adminToken);
      setTasks(asArray(data.tasks));
    } catch (err: any) {
      onNotify('err', err?.message || 'Failed to load ongoing research queue.');
    } finally {
      setLoading(false);
    }
  }, [adminToken, onNotify]);

  useEffect(() => {
    if (selectedBrokerId !== null) return;
    if (subTab === 'directory') loadDirectory();
    else if (subTab === 'networks') loadNetworks();
    else if (subTab === 'profiles') loadProfiles();
    else if (subTab === 'queue') loadTasks();
  }, [subTab, selectedBrokerId, loadDirectory, loadNetworks, loadProfiles, loadTasks]);

  const toggleSelect = (brokerId: number) => {
    setSelectedIds((prev) => (prev.includes(brokerId) ? prev.filter((id) => id !== brokerId) : [...prev, brokerId]));
  };

  const handleBatchPrepare = async () => {
    if (selectedIds.length === 0) return;
    setBatchLoading(true);
    try {
      const res = await apiSend<{ packages: ApplicationPreparationPackage[] }>(
        '/api/admin/partnerships/batch/prepare',
        'POST',
        { brokerIds: selectedIds.slice(0, 30) },
        adminToken
      );
      setBatchPackages(asArray(res.packages));
      onNotify('ok', `Prepared ${res.packages.length} structured application package(s) and broker-specific enquiry email(s).`);
    } catch (err: any) {
      onNotify('err', err?.message || 'Batch preparation failed.');
    } finally {
      setBatchLoading(false);
    }
  };

  const handleExport = async (format: 'csv' | 'json', scope: 'intelligence' | 'partnerships' | 'networks') => {
    try {
      const res = await fetch(`/api/admin/partnerships/export?format=${format}&scope=${scope}`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (!res.ok) throw new Error('Export failed.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ymg-partnerships-${scope}.${format}`;
      a.click();
      URL.revokeObjectURL(url);
      onNotify('ok', `Exported ${scope} (${format.toUpperCase()}) with audit log recorded.`);
    } catch (err: any) {
      onNotify('err', err?.message || 'Export failed.');
    }
  };

  const handleSyncQueue = async () => {
    try {
      const res = await apiSend<{ queuedNew: number; queuedStale: number }>(
        '/api/admin/partnerships/tasks/sync-queue',
        'POST',
        {},
        adminToken
      );
      onNotify('ok', `Queue synchronised: ${res.queuedNew} newly discovered broker(s), ${res.queuedStale} stale evidence review(s).`);
      await loadTasks();
    } catch (err: any) {
      onNotify('err', err?.message || 'Failed to synchronise research queue.');
    }
  };

  const handleUpdateTaskStatus = async (taskId: number, status: string) => {
    try {
      await apiSend(`/api/admin/partnerships/tasks/${taskId}`, 'PATCH', { status }, adminToken);
      onNotify('ok', `Research task #${taskId} updated to ${status}.`);
      await loadTasks();
    } catch (err: any) {
      onNotify('err', err?.message || 'Failed to update research task.');
    }
  };

  const beginEditProfile = (p: PartnerProfileRecord) => {
    setEditingProfileId(p.id);
    setProfileDraft({
      profile_name: p.profile_name,
      legal_entity_name: p.legal_entity_name,
      company_registration_number: p.company_registration_number,
      country_of_incorporation_or_residence: p.country_of_incorporation_or_residence,
      registered_address: p.registered_address,
      authorised_representative: p.authorised_representative,
      business_email: p.business_email,
      business_phone: p.business_phone,
      primary_website: p.primary_website,
      business_activities: p.business_activities,
      marketing_strategy: p.marketing_strategy,
      intended_promotional_activities: p.intended_promotional_activities,
    });
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProfileId) return;
    try {
      await apiSend('/api/admin/partnerships/profiles', 'PUT', { id: editingProfileId, ...profileDraft }, adminToken);
      onNotify('ok', 'Reusable partner profile saved and completeness checklist updated.');
      setEditingProfileId(null);
      await loadProfiles();
    } catch (err: any) {
      onNotify('err', err?.message || 'Profile save rejected (check for prohibited sensitive data).');
    }
  };

  const handleAddChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiSend('/api/admin/partnerships/channels', 'POST', channelForm, adminToken);
      onNotify('ok', 'Marketing channel added.');
      setShowAddChannel(false);
      setChannelForm({
        name: '',
        channel_type: 'other',
        official_url: '',
        description: '',
        audience_size_verified: 'Unverified — awaiting owner analytics confirmation',
        traffic_acquisition_methods: '',
        intended_promotional_activities: '',
      });
      await loadProfiles();
    } catch (err: any) {
      onNotify('err', err?.message || 'Failed to create marketing channel.');
    }
  };

  const handleToggleChannelApproval = async (c: MarketingChannelRecord) => {
    try {
      await apiSend(
        `/api/admin/partnerships/channels/${c.id}`,
        'PATCH',
        { is_approved_for_applications: c.is_approved_for_applications === 0 },
        adminToken
      );
      await loadProfiles();
    } catch (err: any) {
      onNotify('err', err?.message || 'Failed to update channel.');
    }
  };

  if (selectedBrokerId !== null) {
    return (
      <PartnershipBrokerDetail
        brokerId={selectedBrokerId}
        adminToken={adminToken}
        adminRole={adminRole}
        onBack={() => {
          setSelectedBrokerId(null);
          loadDirectory();
        }}
        onNotify={onNotify}
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Header & Sub-Navigation */}
      <div className="bg-white border border-[#D7D2C8] p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#5B6472]">
              Private Commercial Intelligence · Topquest Limited (UK)
            </p>
            <h2 className="font-serif text-2xl text-[#0F1B2D]">
              Global Affiliate Intelligence &amp; Partnership Management
            </h2>
            <p className="text-xs text-[#4A5568] mt-1 max-w-2xl">
              Broker affiliate research, application preparation, and direct owner-controlled affiliate link management. Open any broker to save, enable, update, or suspend an approved affiliate link with immediate public website reflection. Public editorial rankings remain strictly independent.
            </p>
          </div>
          <div className="border border-[#0F1B2D] bg-[#0F1B2D] text-white px-3.5 py-2 text-xs font-mono">
            <p className="text-[10px] uppercase text-[#C4A269]">Affiliate Publication Mode</p>
            <p className="font-semibold">PER-BROKER OWNER CONTROLLED</p>
            <p className="text-[10px] text-[#CBD5E1] mt-0.5">
              {metrics
                ? `${metrics.activeAffiliateLinksCount ?? 0} managed live · ${metrics.preservedExistingLinksCount ?? 0} preserved live`
                : globalCommercialActive
                  ? 'Active'
                  : 'Ready'}
            </p>
          </div>
        </div>

        <div className="mt-5 pt-4 border-t border-[#EEEAE2] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            {(
              [
                { id: 'directory', label: 'Overview & Broker Directory', icon: Briefcase, allowResearcher: true },
                { id: 'networks', label: 'Affiliate Networks', icon: Network, allowResearcher: true },
                { id: 'profiles', label: 'Profiles & Channels', icon: UserCheck, allowResearcher: false },
                { id: 'queue', label: `Research Queue${metrics ? ` (${metrics.openResearchTasks})` : ''}`, icon: ListChecks, allowResearcher: true },
              ] as const
            )
              .filter((tab) => tab.allowResearcher || ['super_admin', 'commercial', 'compliance'].includes(adminRole))
              .map((tab) => {
                const Icon = tab.icon;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setSubTab(tab.id)}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-mono border transition-colors cursor-pointer ${
                      subTab === tab.id
                        ? 'bg-[#0F1B2D] text-white border-[#0F1B2D]'
                        : 'bg-white text-[#2C3545] border-[#D7D2C8] hover:bg-[#F8F7F3]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {tab.label}
                  </button>
                );
              })}
          </div>

          {['super_admin', 'commercial', 'compliance'].includes(adminRole) && (
            <div className="flex flex-wrap gap-2 text-xs font-mono">
              <button
                type="button"
                onClick={() => handleExport('csv', 'intelligence')}
                className="inline-flex items-center gap-1 border border-[#D7D2C8] px-2.5 py-1.5 text-[#0F1B2D] hover:bg-[#F3F1EC] cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> CSV
              </button>
              <button
                type="button"
                onClick={() => handleExport('json', 'intelligence')}
                className="inline-flex items-center gap-1 border border-[#D7D2C8] px-2.5 py-1.5 text-[#0F1B2D] hover:bg-[#F3F1EC] cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> JSON
              </button>
            </div>
          )}
        </div>
      </div>

      {/* TAB 1: OVERVIEW (RESEARCH COMPLETENESS FUNNEL & PIPELINE METRICS) & BROKER DIRECTORY */}
      {subTab === 'directory' && (
        <div className="space-y-6">
          {metrics && (
            <div className="space-y-3">
              {/* Row 1: Research Discovery vs Evidence Verification */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                {[
                  { label: 'Published Universe', val: metrics.totalBrokersInUniverse, sub: 'Dynamic DB count' },
                  {
                    label: 'Initial Scan Done',
                    val: metrics.initialResearchCompleted ?? metrics.brokersResearched,
                    sub: `${metrics.brokersResearchPending} unstarted · discovery pass`,
                  },
                  {
                    label: 'Programme Confirmed',
                    val: metrics.confirmedProgrammes,
                    sub: `${metrics.verifiedOfficialRecords ?? 0} verified official · ${metrics.partialOfficialRecords ?? 0} partial`,
                  },
                  {
                    label: 'Application Ready',
                    val: metrics.applicationReady ?? 0,
                    sub: 'Official URL + UK path verified',
                  },
                  {
                    label: 'Direct Confirm Req.',
                    val: metrics.directConfirmationRequired,
                    sub: 'UK/terms enquiry still needed',
                  },
                  {
                    label: 'Existing / Unavailable',
                    val: `${metrics.existingPartnershipsCount} / ${metrics.noSuitableProgramme}`,
                    sub: 'Guarded / editorial only',
                  },
                ].map((m) => (
                  <div key={m.label} className="bg-white border border-[#E6E2DA] p-3.5">
                    <p className="text-[10px] font-mono uppercase text-[#5B6472]">{m.label}</p>
                    <p className="mt-1 text-2xl font-serif text-[#0F1B2D] tabular-nums">{m.val}</p>
                    <p className="text-[11px] text-[#5B6472] mt-0.5">{m.sub}</p>
                  </div>
                ))}
              </div>

              {/* Row 2: Eligibility Verification & Application Lifecycle */}
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
                {[
                  { label: 'Corp. Eligible', val: metrics.corporateEligible },
                  { label: 'Ind. Eligible', val: metrics.individualEligible },
                  { label: 'UK Applicant Ver.', val: metrics.ukApplicantEligibilityVerified ?? 0 },
                  { label: 'Topquest Eligible', val: metrics.topquestPreferredEligible },
                  { label: 'Apps Prepared', val: metrics.applicationsPrepared },
                  { label: 'Submitted / Review', val: `${metrics.applicationsSubmitted} / ${metrics.awaitingVerificationOrApproval}` },
                  { label: 'Approved / Active', val: `${metrics.partnershipsApproved} / ${metrics.commercialActivationAuthorised}` },
                ].map((m) => (
                  <div key={m.label} className="bg-[#FAF9F5] border border-[#E6E2DA] px-3 py-2.5">
                    <p className="text-[10px] font-mono uppercase text-[#5B6472] truncate">{m.label}</p>
                    <p className="mt-0.5 text-lg font-mono font-semibold text-[#0F1B2D] tabular-nums">{m.val}</p>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 bg-[#F8F7F3] border border-[#E6E2DA] px-4 py-2 text-[11px] font-mono text-[#4A5568]">
                <span>
                  Quick Wins: <strong className="text-[#0F1B2D]">{metrics.quickWinCount}</strong> · High Priority:{' '}
                  <strong className="text-[#0F1B2D]">{metrics.highPriorityCount}</strong> · Both Structures:{' '}
                  <strong className="text-[#0F1B2D]">{metrics.bothStructuresSupported}</strong> · Shared Networks:{' '}
                  <strong className="text-[#0F1B2D]">{metrics.sharedNetworkConsolidatedBrokers}</strong> · Live Links:{' '}
                  <strong className="text-[#146C43]">
                    {(metrics.activeAffiliateLinksCount ?? 0) + (metrics.preservedExistingLinksCount ?? 0)}
                  </strong>{' '}
                  ({metrics.activeAffiliateLinksCount ?? 0} managed + {metrics.preservedExistingLinksCount ?? 0} preserved)
                </span>
                <span>Open Research &amp; Confirmation Tasks: {metrics.openResearchTasks}</span>
              </div>
              <p className="text-[11px] text-[#5B6472] px-1">
                Note: <strong>Initial Scan Done ({metrics.initialResearchCompleted ?? metrics.brokersResearched})</strong> reflects initial programme discovery across the published registry — not full verification. Only <strong>Application Ready ({metrics.applicationReady ?? 0})</strong> brokers have both a verified dedicated partner portal and established UK/Topquest corporate eligibility; <strong>{metrics.directConfirmationRequired}</strong> brokers still require direct broker confirmation before application.
              </p>
            </div>
          )}

          {/* Filter & Batch Bar */}
          <div className="bg-white border border-[#E6E2DA] p-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#5B6472] absolute left-3 top-2.5" />
                <input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Search broker, programme, network..."
                  className="w-full border border-[#D7D2C8] pl-8 pr-3 py-2"
                />
              </div>

              <select value={availability} onChange={(e) => setAvailability(e.target.value)} className="border border-[#D7D2C8] bg-white px-2.5 py-2">
                <option value="">All Programme Availability</option>
                {PROGRAMME_AVAILABILITY_STATUSES.map((s) => (
                  <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>
                ))}
              </select>

              <select value={corporateEligibility} onChange={(e) => setCorporateEligibility(e.target.value)} className="border border-[#D7D2C8] bg-white px-2.5 py-2">
                <option value="">All Corporate Eligibility</option>
                {ELIGIBILITY_STATUSES.map((s) => (
                  <option key={s} value={s}>Corp: {ELIGIBILITY_LABELS[s]}</option>
                ))}
              </select>

              <select value={individualEligibility} onChange={(e) => setIndividualEligibility(e.target.value)} className="border border-[#D7D2C8] bg-white px-2.5 py-2">
                <option value="">All Individual Eligibility</option>
                {ELIGIBILITY_STATUSES.map((s) => (
                  <option key={s} value={s}>Ind: {ELIGIBILITY_LABELS[s]}</option>
                ))}
              </select>

              <select value={simpleStatus} onChange={(e) => setSimpleStatus(e.target.value)} className="border border-[#D7D2C8] bg-white px-2.5 py-2">
                <option value="">All Partnership Statuses</option>
                {SIMPLE_PARTNERSHIP_STATUSES.map((s) => (
                  <option key={s} value={s}>{SIMPLE_STATUS_LABELS[s]}</option>
                ))}
              </select>

              <select value={priorityTier} onChange={(e) => setPriorityTier(e.target.value)} className="border border-[#D7D2C8] bg-white px-2.5 py-2">
                <option value="">All Priority Tiers</option>
                {PRIORITY_TIERS.map((t) => (
                  <option key={t} value={t}>{t.replace('_', ' ').toUpperCase()}</option>
                ))}
              </select>

              <select value={networkId} onChange={(e) => setNetworkId(e.target.value)} className="border border-[#D7D2C8] bg-white px-2.5 py-2">
                <option value="">All Networks &amp; Direct</option>
                <option value="direct">Direct Broker Only</option>
                {networkOptions.map((n) => (
                  <option key={n.id} value={String(n.id)}>{n.name}</option>
                ))}
              </select>

              <select value={sortBy} onChange={(e) => setSortBy(e.target.value)} className="border border-[#D7D2C8] bg-white px-2.5 py-2">
                <option value="priority_desc">Sort: Priority High to Low</option>
                <option value="priority_asc">Sort: Priority Low to High</option>
                <option value="name_asc">Sort: Broker A to Z</option>
                <option value="name_desc">Sort: Broker Z to A</option>
                <option value="state_asc">Sort: Partnership Status</option>
                <option value="followup_asc">Sort: Follow-Up Date</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#EEEAE2] text-xs">
              <div className="flex flex-wrap items-center gap-4">
                <select value={commercialModel} onChange={(e) => setCommercialModel(e.target.value)} className="border border-[#D7D2C8] bg-white px-2.5 py-1.5 text-xs">
                  <option value="">All Commercial Models</option>
                  {COMMERCIAL_MODELS.map((m) => (
                    <option key={m} value={m}>{m.toUpperCase()}</option>
                  ))}
                </select>
                <label className="inline-flex items-center gap-1.5">
                  <input type="checkbox" checked={existingOnly} onChange={(e) => setExistingOnly(e.target.checked)} />
                  <span>Existing Partnerships Only</span>
                </label>
                <label className="inline-flex items-center gap-1.5">
                  <input type="checkbox" checked={liveLinksOnly} onChange={(e) => setLiveLinksOnly(e.target.checked)} />
                  <span>Live Affiliate Links Only</span>
                </label>
                <label className="inline-flex items-center gap-1.5">
                  <input type="checkbox" checked={complianceFlagOnly} onChange={(e) => setComplianceFlagOnly(e.target.checked)} />
                  <span>UK FSMA Compliance Flagged</span>
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {selectedIds.length > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={handleBatchPrepare}
                      disabled={batchLoading}
                      className="inline-flex items-center gap-1.5 bg-[#0F1B2D] text-white px-3 py-1.5 font-mono hover:bg-[#1A4B84] cursor-pointer disabled:opacity-60"
                    >
                      <Layers className="w-3.5 h-3.5" />
                      {batchLoading ? 'Preparing...' : `Prepare Batch (${selectedIds.length})`}
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedIds([])}
                      className="border border-[#D7D2C8] px-2.5 py-1.5 font-mono text-[#5B6472] cursor-pointer"
                    >
                      Clear
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Batch Preparation Output Panel */}
          {batchPackages && (
            <div className="bg-[#FAF9F5] border border-[#C4A269] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-serif text-lg text-[#0F1B2D]">
                    Batch Application Preparation Output ({batchPackages.length} Brokers)
                  </h3>
                  <p className="text-xs text-[#5B6472]">
                    No external applications or emails have been sent. Review each tailored package and copy drafts individually.
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const blob = new Blob([JSON.stringify(batchPackages, null, 2)], { type: 'application/json' });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = `ymg-batch-prep-${batchPackages.length}-brokers.json`;
                      a.click();
                      URL.revokeObjectURL(url);
                    }}
                    className="inline-flex items-center gap-1 bg-[#0F1B2D] text-white px-3 py-1.5 text-xs font-mono cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" /> Download Batch JSON
                  </button>
                  <button
                    type="button"
                    onClick={() => setBatchPackages(null)}
                    className="border border-[#D7D2C8] bg-white px-3 py-1.5 text-xs font-mono cursor-pointer"
                  >
                    Close
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-96 overflow-y-auto">
                {batchPackages.map((bp) => (
                  <div key={bp.brokerId} className="bg-white border border-[#E6E2DA] p-3.5 text-xs space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-semibold text-[#0F1B2D]">{bp.brokerName}</p>
                      <span className="font-mono text-[10px] uppercase px-2 py-0.5 border border-[#D7D2C8]">
                        {bp.duplicateRegistrationBlocked ? 'REVIEW EXISTING' : bp.recommendedApplicantType}
                      </span>
                    </div>
                    <p className="text-[#5B6472]">{bp.recommendedNextAction}</p>
                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        onClick={async () => {
                          await navigator.clipboard.writeText(`Subject: ${bp.enquiryEmailDraft.subject}\n\n${bp.enquiryEmailDraft.body}`);
                          setCopiedId(`b-${bp.brokerId}`);
                          setTimeout(() => setCopiedId(null), 1600);
                        }}
                        className="inline-flex items-center gap-1 border border-[#D7D2C8] px-2 py-1 font-mono text-[11px] hover:bg-[#F3F1EC] cursor-pointer"
                      >
                        {copiedId === `b-${bp.brokerId}` ? <Check className="w-3 h-3 text-[#146C43]" /> : <ClipboardCopy className="w-3 h-3" />}
                        Copy Enquiry Email
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedBrokerId(bp.brokerId)}
                        className="text-[#1A4B84] font-mono text-[11px] hover:underline cursor-pointer"
                      >
                        Open Dossier -&gt;
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Directory Table */}
          <div className="bg-white border border-[#E6E2DA] overflow-hidden">
            <div className="px-4 py-3 border-b border-[#EEEAE2] flex items-center justify-between text-xs font-mono text-[#5B6472]">
              <span>Showing {rows.length} published broker(s)</span>
              <span>Click any broker to open full dossier, application prep &amp; enquiry email</span>
            </div>
            {loading ? (
              <div className="p-8 text-sm text-[#5B6472]">Loading broker affiliate intelligence...</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left border-collapse">
                  <thead>
                    <tr className="bg-[#FAF9F5] border-b border-[#E6E2DA] font-mono text-[11px] uppercase text-[#5B6472]">
                      <th className="py-2.5 pl-4 pr-2 w-8">
                        <input
                          type="checkbox"
                          aria-label="Select visible brokers"
                          checked={rows.length > 0 && selectedIds.length === Math.min(rows.length, 30)}
                          onChange={(e) => setSelectedIds(e.target.checked ? rows.slice(0, 30).map((r) => r.broker_id) : [])}
                        />
                      </th>
                      <th className="py-2.5 px-3">Broker &amp; Programme</th>
                      <th className="py-2.5 px-3">Priority</th>
                      <th className="py-2.5 px-3">Corp (Topquest)</th>
                      <th className="py-2.5 px-3">Individual</th>
                      <th className="py-2.5 px-3">Network / Route</th>
                      <th className="py-2.5 px-3">Affiliate Link</th>
                      <th className="py-2.5 px-3">Partnership Status</th>
                      <th className="py-2.5 pr-4 pl-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEEAE2]">
                    {rows.map((r) => {
                      const tier = r.priority_override || r.priority_tier;
                      const isExisting = Number(r.existing_relationship_count) > 0;
                      return (
                        <tr key={r.broker_id} className="hover:bg-[#FAF9F5] transition-colors">
                          <td className="py-2.5 pl-4 pr-2">
                            <input
                              type="checkbox"
                              checked={selectedIds.includes(r.broker_id)}
                              onChange={() => toggleSelect(r.broker_id)}
                              aria-label={`Select ${r.broker_name}`}
                            />
                          </td>
                          <td className="py-2.5 px-3">
                            <button
                              type="button"
                              onClick={() => setSelectedBrokerId(r.broker_id)}
                              className="text-left group cursor-pointer"
                            >
                              <p className="font-semibold text-[#0F1B2D] group-hover:text-[#1A4B84] group-hover:underline">
                                {r.broker_name}
                                {isExisting && (
                                  <span className="ml-2 font-mono text-[10px] uppercase px-1.5 py-0.5 bg-[#FFFBEB] border border-[#F59E0B] text-[#92400E]">
                                    Existing
                                  </span>
                                )}
                              </p>
                              <p className="text-[11px] text-[#5B6472] truncate max-w-[260px]">
                                {r.programme_name || r.has_affiliate_programme}
                              </p>
                            </button>
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <span className={`inline-block font-mono text-[10px] uppercase px-2 py-0.5 border ${tierBadgeClass(tier)}`}>
                              {tier.replace('_', ' ')} · {r.priority_score}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-[11px] text-[#2C3545]">
                            {ELIGIBILITY_LABELS[r.corporate_eligibility_status]}
                          </td>
                          <td className="py-2.5 px-3 text-[11px] text-[#2C3545]">
                            {ELIGIBILITY_LABELS[r.individual_eligibility_status]}
                          </td>
                          <td className="py-2.5 px-3 text-[11px] text-[#4A5568]">
                            {r.network_name || (r.tracking_platform_name ? `Direct (${r.tracking_platform_name})` : 'Direct')}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            {(r.active_referral_link_count || 0) > 0 ? (
                              <span className="inline-block font-mono text-[10px] uppercase px-2 py-0.5 border border-[#BBF7D0] bg-[#F0FDF4] text-[#146C43]">
                                Live
                              </span>
                            ) : r.preserved_existing_link ? (
                              <span className="inline-block font-mono text-[10px] uppercase px-2 py-0.5 border border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]">
                                Preserved
                              </span>
                            ) : r.lifecycle_state === 'partnership_suspended' ? (
                              <span className="inline-block font-mono text-[10px] uppercase px-2 py-0.5 border border-[#FECACA] bg-[#FEF2F2] text-[#B42318]">
                                Suspended
                              </span>
                            ) : (
                              <span className="text-[11px] font-mono text-[#94A3B8]">—</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            {(() => {
                              const st =
                                r.simple_status ||
                                mapLifecycleToSimpleStatus(
                                  r.lifecycle_state,
                                  (r.active_referral_link_count || 0) > 0 || Boolean(r.preserved_existing_link)
                                );
                              return (
                                <span className={`inline-block font-mono text-[10px] px-2 py-0.5 border ${simpleStatusBadgeClass(st)}`}>
                                  {SIMPLE_STATUS_LABELS[st]}
                                </span>
                              );
                            })()}
                          </td>
                          <td className="py-2.5 pr-4 pl-3 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => setSelectedBrokerId(r.broker_id)}
                              className="border border-[#D7D2C8] px-2.5 py-1 font-mono text-[11px] text-[#0F1B2D] hover:bg-[#0F1B2D] hover:text-white transition-colors cursor-pointer"
                            >
                              Open
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: AFFILIATE NETWORKS & MULTI-BROKER CONSOLIDATION */}
      {subTab === 'networks' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-xs text-[#4A5568]">
              Comparing shared affiliate networks, corporate multi-brand hubs, and direct broker SaaS tracking platforms (e.g. Cellxpert).
            </p>
            <button
              type="button"
              onClick={() => handleExport('csv', 'networks')}
              className="inline-flex items-center gap-1 border border-[#D7D2C8] bg-white px-3 py-1.5 text-xs font-mono cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> Export Networks CSV
            </button>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {networks.map((net) => (
              <div key={net.id} className="bg-white border border-[#E6E2DA] p-5 space-y-3 text-xs">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-mono text-[10px] uppercase text-[#C4A269]">
                      {net.network_type.replace('_', ' ')} · {net.participating_broker_count || 0} YMG Broker(s)
                    </p>
                    <h3 className="font-serif text-lg text-[#0F1B2D]">{net.name}</h3>
                  </div>
                  {safeHttpHref(net.publisher_registration_url) && (
                    <a
                      href={safeHttpHref(net.publisher_registration_url)!}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 border border-[#D7D2C8] px-2.5 py-1 font-mono text-[11px] text-[#1A4B84] hover:bg-[#F3F1EC]"
                    >
                      <ExternalLink className="w-3 h-3" /> Portal
                    </a>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-2 font-mono text-[11px] bg-[#FAF9F5] border border-[#EEEAE2] p-2.5">
                  <div>
                    <p className="text-[#5B6472]">Corporate</p>
                    <p className="text-[#0F1B2D]">{ELIGIBILITY_LABELS[net.corporate_eligibility]}</p>
                  </div>
                  <div>
                    <p className="text-[#5B6472]">Individual</p>
                    <p className="text-[#0F1B2D]">{ELIGIBILITY_LABELS[net.individual_eligibility]}</p>
                  </div>
                  <div>
                    <p className="text-[#5B6472]">UK Publishers</p>
                    <p className="text-[#0F1B2D]">{ELIGIBILITY_LABELS[net.uk_publisher_eligibility]}</p>
                  </div>
                </div>

                <p className="text-[#2C3545] leading-relaxed">{net.comparative_assessment}</p>
                <p className="text-[#5B6472]">
                  <strong className="text-[#0F1B2D]">Fees:</strong> {net.network_fees} ·{' '}
                  <strong className="text-[#0F1B2D]">Payouts:</strong> {net.commission_payment_arrangements}
                </p>

                {net.participating_brokers && net.participating_brokers.length > 0 && (
                  <div className="pt-2 border-t border-[#EEEAE2]">
                    <p className="font-mono text-[10px] uppercase text-[#5B6472] mb-1.5">Participating YMG Brokers</p>
                    <div className="flex flex-wrap gap-1.5">
                      {net.participating_brokers.map((pb) => (
                        <button
                          key={pb.broker_id}
                          type="button"
                          onClick={() => setSelectedBrokerId(pb.broker_id)}
                          className="border border-[#D7D2C8] bg-[#F8F7F3] px-2 py-0.5 font-mono text-[11px] text-[#0F1B2D] hover:bg-[#0F1B2D] hover:text-white cursor-pointer"
                        >
                          {pb.broker_name}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: REUSABLE PARTNER PROFILES & MARKETING CHANNELS */}
      {subTab === 'profiles' && (
        <div className="space-y-6">
          <div className="bg-[#FEF2F2] border border-[#F5C2C7] p-4 flex items-start gap-3 text-xs text-[#991B1B]">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Sensitive Data Minimisation Policy Enforced</p>
              <p className="mt-0.5">
                Never enter passwords, passport/national ID numbers, bank account numbers, IBANs, UK sort codes, or payment card numbers. The server automatically blocks prohibited sensitive patterns. Upload KYC/KYB documents directly inside official broker portals only.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {profiles.map((p) => {
              const isEditing = editingProfileId === p.id;
              const missing = p.computedMissingFields || [];
              return (
                <div key={p.id} className="bg-white border border-[#E6E2DA] p-5 space-y-3 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-mono text-[10px] uppercase text-[#C4A269]">
                        {p.profile_type} profile {p.is_preferred ? '· PREFERRED FOR NEW YMG PARTNERSHIPS' : ''}
                      </p>
                      <h3 className="font-serif text-lg text-[#0F1B2D] flex items-center gap-2">
                        <Building2 className="w-4 h-4 text-[#0F1B2D]" /> {p.profile_name}
                      </h3>
                    </div>
                    {!isEditing && ['super_admin', 'commercial', 'compliance'].includes(adminRole) && (
                      <button
                        type="button"
                        onClick={() => beginEditProfile(p)}
                        className="border border-[#D7D2C8] px-3 py-1 font-mono text-[11px] hover:bg-[#F3F1EC] cursor-pointer"
                      >
                        Edit Profile
                      </button>
                    )}
                  </div>

                  {missing.length > 0 && (
                    <div className="bg-[#FFFBEB] border border-[#FDE68A] p-3 text-[#92400E]">
                      <p className="font-mono text-[10px] uppercase font-semibold">
                        Owner Input Still Required ({missing.length} field{missing.length === 1 ? '' : 's'})
                      </p>
                      <p className="mt-1">{missing.join(' · ')}</p>
                    </div>
                  )}

                  {isEditing ? (
                    <form onSubmit={handleSaveProfile} className="space-y-2.5">
                      {(
                        [
                          ['legal_entity_name', p.profile_type === 'corporate' ? 'Registered Company Name' : 'Full Legal Name'],
                          ...(p.profile_type === 'corporate' ? [['company_registration_number', 'Companies House Registration Number']] : []),
                          ['country_of_incorporation_or_residence', 'Country'],
                          ['registered_address', 'Registered / Business Address'],
                          ['authorised_representative', 'Authorised Representative / Director'],
                          ['business_email', 'Business Email'],
                          ['business_phone', 'Business Phone'],
                          ['primary_website', 'Primary Website URL'],
                        ] as Array<[string, string]>
                      ).map(([k, lbl]) => (
                        <div key={k}>
                          <label className="block font-mono text-[10px] uppercase text-[#5B6472] mb-0.5">{lbl}</label>
                          <input
                            value={profileDraft[k] || ''}
                            onChange={(e) => setProfileDraft({ ...profileDraft, [k]: e.target.value })}
                            className="w-full border border-[#D7D2C8] px-2.5 py-1.5"
                          />
                        </div>
                      ))}
                      <div>
                        <label className="block font-mono text-[10px] uppercase text-[#5B6472] mb-0.5">Intended Promotional Activities</label>
                        <textarea
                          rows={2}
                          value={profileDraft.intended_promotional_activities || ''}
                          onChange={(e) => setProfileDraft({ ...profileDraft, intended_promotional_activities: e.target.value })}
                          className="w-full border border-[#D7D2C8] px-2.5 py-1.5"
                        />
                      </div>
                      <div className="flex gap-2 pt-2">
                        <button type="submit" className="bg-[#0F1B2D] text-white px-4 py-1.5 font-mono cursor-pointer">
                          Save Profile
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingProfileId(null)}
                          className="border border-[#D7D2C8] px-3 py-1.5 font-mono cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  ) : (
                    <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-[#EEEAE2]">
                      <div>
                        <dt className="font-mono text-[10px] uppercase text-[#5B6472]">Legal Name</dt>
                        <dd className="text-[#0F1B2D]">{p.legal_entity_name || 'Not entered'}</dd>
                      </div>
                      {p.profile_type === 'corporate' && (
                        <div>
                          <dt className="font-mono text-[10px] uppercase text-[#5B6472]">Registration No.</dt>
                          <dd className="text-[#0F1B2D] font-mono">{p.company_registration_number || 'Owner input required'}</dd>
                        </div>
                      )}
                      <div>
                        <dt className="font-mono text-[10px] uppercase text-[#5B6472]">Representative</dt>
                        <dd className="text-[#0F1B2D]">{p.authorised_representative || 'Owner input required'}</dd>
                      </div>
                      <div>
                        <dt className="font-mono text-[10px] uppercase text-[#5B6472]">Business Email</dt>
                        <dd className="text-[#0F1B2D]">{p.business_email || 'Owner input required'}</dd>
                      </div>
                      <div className="sm:col-span-2">
                        <dt className="font-mono text-[10px] uppercase text-[#5B6472]">Primary Website</dt>
                        <dd className="text-[#0F1B2D]">{p.primary_website || 'https://yourmarketgateway.com'}</dd>
                      </div>
                      <div className="sm:col-span-2">
                        <dt className="font-mono text-[10px] uppercase text-[#5B6472]">Intended Promotional Activities</dt>
                        <dd className="text-[#4A5568] leading-relaxed">{p.intended_promotional_activities}</dd>
                      </div>
                    </dl>
                  )}
                </div>
              );
            })}
          </div>

          {/* Marketing Channels */}
          <div className="bg-white border border-[#E6E2DA] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-serif text-lg text-[#0F1B2D]">
                  Marketing Assets &amp; Promotional Channels ({channels.length})
                </h3>
                <p className="text-xs text-[#5B6472]">
                  Approved channels automatically populate Application Preparation Packages. Never enter invented traffic figures.
                </p>
              </div>
              {['super_admin', 'commercial', 'compliance'].includes(adminRole) && (
                <button
                  type="button"
                  onClick={() => setShowAddChannel((v) => !v)}
                  className="inline-flex items-center gap-1 bg-[#0F1B2D] text-white px-3 py-1.5 text-xs font-mono cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Channel
                </button>
              )}
            </div>

            {showAddChannel && (
              <form onSubmit={handleAddChannel} className="p-4 bg-[#FAF9F5] border border-[#D7D2C8] grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                <input
                  required
                  value={channelForm.name}
                  onChange={(e) => setChannelForm({ ...channelForm, name: e.target.value })}
                  placeholder="Channel name (e.g. Newsletter)"
                  className="border border-[#D7D2C8] bg-white px-2.5 py-1.5"
                />
                <input
                  value={channelForm.official_url}
                  onChange={(e) => setChannelForm({ ...channelForm, official_url: e.target.value })}
                  placeholder="https://..."
                  className="border border-[#D7D2C8] bg-white px-2.5 py-1.5"
                />
                <input
                  value={channelForm.audience_size_verified}
                  onChange={(e) => setChannelForm({ ...channelForm, audience_size_verified: e.target.value })}
                  placeholder="Verified audience note"
                  className="border border-[#D7D2C8] bg-white px-2.5 py-1.5"
                />
                <div className="md:col-span-3 flex gap-2">
                  <button type="submit" className="bg-[#0F1B2D] text-white px-4 py-1.5 font-mono cursor-pointer">
                    Save Channel
                  </button>
                  <button type="button" onClick={() => setShowAddChannel(false)} className="border border-[#D7D2C8] px-3 py-1.5 font-mono cursor-pointer">
                    Cancel
                  </button>
                </div>
              </form>
            )}

            <div className="divide-y divide-[#EEEAE2] text-xs">
              {channels.map((c) => (
                <div key={c.id} className="py-3 flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1 max-w-2xl">
                    <p className="font-semibold text-[#0F1B2D]">
                      {c.name}{' '}
                      <span className="font-mono text-[10px] uppercase text-[#5B6472] ml-1">({c.channel_type.replace('_', ' ')})</span>
                    </p>
                    <p className="text-[#4A5568]">{c.description}</p>
                    <p className="text-[11px] text-[#5B6472]">
                      Audience: {c.audience_size_verified} · Analytics Verified: {c.analytics_verified ? 'Yes' : 'No (unverified)'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggleChannelApproval(c)}
                    className={`px-2.5 py-1 font-mono text-[11px] border cursor-pointer ${
                      c.is_approved_for_applications
                        ? 'bg-[#F0FDF4] border-[#BBF7D0] text-[#146C43]'
                        : 'bg-[#F8FAFC] border-[#D7D2C8] text-[#5B6472]'
                    }`}
                  >
                    {c.is_approved_for_applications ? 'Included in Applications' : 'Excluded'}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: ONGOING AFFILIATE RESEARCH QUEUE */}
      {subTab === 'queue' && (
        <div className="bg-white border border-[#E6E2DA] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-serif text-lg text-[#0F1B2D]">Ongoing Affiliate Research &amp; Follow-Up Queue</h3>
              <p className="text-xs text-[#5B6472]">
                Newly added brokers are automatically queued. Trigger a resumable sync at any time to check for unresearched brokers or stale evidence.
              </p>
            </div>
            <button
              type="button"
              onClick={handleSyncQueue}
              className="inline-flex items-center gap-1.5 bg-[#0F1B2D] text-white px-3.5 py-2 text-xs font-mono hover:bg-[#1A4B84] cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Sync New Brokers &amp; Stale Evidence
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="bg-[#FAF9F5] border-b border-[#E6E2DA] font-mono text-[11px] uppercase text-[#5B6472]">
                  <th className="py-2.5 px-3">Broker</th>
                  <th className="py-2.5 px-3">Task Type</th>
                  <th className="py-2.5 px-3">Priority</th>
                  <th className="py-2.5 px-3">Summary &amp; Next Step</th>
                  <th className="py-2.5 px-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEEAE2]">
                {tasks.map((t) => (
                  <tr key={t.id}>
                    <td className="py-2.5 px-3 font-medium">
                      <button
                        type="button"
                        onClick={() => setSelectedBrokerId(t.broker_id)}
                        className="text-[#0F1B2D] hover:text-[#1A4B84] hover:underline cursor-pointer text-left"
                      >
                        {t.broker_name}
                      </button>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px] text-[#5B6472] whitespace-nowrap">
                      {String(t.task_type).replace(/_/g, ' ')}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px] uppercase">{t.priority}</td>
                    <td className="py-2.5 px-3">
                      <p className="text-[#0F1B2D]">{t.summary}</p>
                      {t.next_step && <p className="text-[11px] text-[#5B6472] mt-0.5">{t.next_step}</p>}
                    </td>
                    <td className="py-2.5 px-3">
                      <select
                        value={t.status}
                        onChange={(e) => handleUpdateTaskStatus(t.id, e.target.value)}
                        className="border border-[#D7D2C8] bg-white px-2 py-1 font-mono text-[11px]"
                      >
                        <option value="open">Open</option>
                        <option value="in_progress">In Progress</option>
                        <option value="blocked_external">Blocked External</option>
                        <option value="completed">Completed</option>
                        <option value="dismissed">Dismissed</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
