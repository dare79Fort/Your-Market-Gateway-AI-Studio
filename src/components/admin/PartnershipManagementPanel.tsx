import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Archive,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Bot,
  Briefcase,
  Building2,
  Check,
  ClipboardCopy,
  Download,
  Edit3,
  ExternalLink,
  Layers,
  Link2,
  ListChecks,
  Network,
  Plug,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  UserCheck,
} from 'lucide-react';
import { apiGet, apiSend, asArray } from '../../lib/api';
import { CORPORATE_INFO } from '../../../shared/corporate';
import {
  ADDRESS_TYPES,
  ADDRESS_TYPE_LABELS,
  COMMERCIAL_MODELS,
  ELIGIBILITY_LABELS,
  ELIGIBILITY_STATUSES,
  NETWORK_TYPE_LABELS,
  PRIORITY_TIERS,
  PROGRAMME_AVAILABILITY_STATUSES,
  SIMPLE_PARTNERSHIP_STATUSES,
  SIMPLE_STATUS_LABELS,
  mapLifecycleToSimpleStatus,
  type AddressType,
  type AffiliateNetworkRecord,
  type ApplicationPreparationPackage,
  type BrokerAffiliateIntelligenceRecord,
  type ExternalNetworkSyncRecord,
  type ImpactIntegrationStatus,
  type MarketingChannelRecord,
  type NetworkPublisherAccountRecord,
  type PartnerProfileRecord,
  type SimplePartnershipStatus,
} from '../../../shared/partnerships/types';
import {
  DEFAULT_DIRECTORY_SORT_BY,
  DIRECTORY_SORT_COLUMN_LABELS,
  formatDirectorySortBy,
  getNextDirectoryColumnSort,
  isDefaultDirectorySort,
  parseDirectorySortBy,
  sortPartnershipDirectoryRows,
  type DirectorySortColumn,
} from '../../../shared/partnerships/sorting';
import { PartnershipBrokerDetail, type BrokerDossierSubView } from './PartnershipBrokerDetail';

interface Props {
  adminToken: string;
  adminRole: string;
  onNotify: (type: 'ok' | 'err', text: string) => void;
  initialBrokerId?: number | null;
  initialBrokerSubView?: BrokerDossierSubView;
  initialJurisdictionId?: number | null;
  onConsumedNavigation?: () => void;
  onOpenEvidenceProposals?: () => void;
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

export function PartnershipManagementPanel({
  adminToken,
  adminRole,
  onNotify,
  initialBrokerId,
  initialBrokerSubView,
  initialJurisdictionId,
  onConsumedNavigation,
  onOpenEvidenceProposals,
}: Props) {
  const [subTab, setSubTab] = useState<SubTab>('directory');
  const [selectedBrokerId, setSelectedBrokerId] = useState<number | null>(initialBrokerId ?? null);
  const [detailInitialSubView, setDetailInitialSubView] = useState<BrokerDossierSubView | undefined>(initialBrokerSubView);
  const [detailInitialJurisdictionId, setDetailInitialJurisdictionId] = useState<number | null>(initialJurisdictionId ?? null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (typeof initialBrokerId === 'number' && initialBrokerId > 0) {
      setSelectedBrokerId(initialBrokerId);
      setDetailInitialSubView(initialBrokerSubView || 'jurisdictions');
      setDetailInitialJurisdictionId(initialJurisdictionId ?? null);
      onConsumedNavigation?.();
    }
  }, [initialBrokerId, initialBrokerSubView, initialJurisdictionId, onConsumedNavigation]);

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
  const [sortBy, setSortBy] = useState(DEFAULT_DIRECTORY_SORT_BY);

  const sortSpec = useMemo(() => parseDirectorySortBy(sortBy), [sortBy]);
  const isDefaultSort = useMemo(() => isDefaultDirectorySort(sortSpec), [sortSpec]);
  const sortedRows = useMemo(() => sortPartnershipDirectoryRows(rows, sortSpec), [rows, sortSpec]);

  const handleColumnSort = useCallback((column: DirectorySortColumn) => {
    setSortBy((prev) => {
      const nextSpec = getNextDirectoryColumnSort(parseDirectorySortBy(prev), column);
      return formatDirectorySortBy(nextSpec);
    });
  }, []);

  const handleResetSorting = useCallback(() => {
    setSortBy(DEFAULT_DIRECTORY_SORT_BY);
  }, []);

  // Batch preparation state
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [batchProfileType, setBatchProfileType] = useState<'' | 'corporate' | 'individual'>('');
  const [batchAddressType, setBatchAddressType] = useState<'' | AddressType>('');
  const [batchPackages, setBatchPackages] = useState<ApplicationPreparationPackage[] | null>(null);
  const [batchLoading, setBatchLoading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Networks, Publisher Accounts, Impact.com Integration, Profiles, Channels, Tasks
  const [networks, setNetworks] = useState<AffiliateNetworkRecord[]>([]);
  const [addingAccountNetworkId, setAddingAccountNetworkId] = useState<number | null>(null);
  const [editingAccountId, setEditingAccountId] = useState<number | null>(null);
  const [accountForm, setAccountForm] = useState({
    account_name: '',
    applicant_type: 'unverified' as NetworkPublisherAccountRecord['applicant_type'],
    account_identifier: '',
    account_status: 'pending_verification' as NetworkPublisherAccountRecord['account_status'],
    reusability_confirmed: false,
    reusability_notes: '',
    portal_url: '',
    notes: '',
  });
  const [impactStatus, setImpactStatus] = useState<ImpactIntegrationStatus | null>(null);
  const [impactRecords, setImpactRecords] = useState<ExternalNetworkSyncRecord[]>([]);
  const [impactBusy, setImpactBusy] = useState(false);
  const [draftLinkForm, setDraftLinkForm] = useState({
    programId: '',
    brokerId: '',
    deepLink: '',
    subId1: '',
    sharedId: 'yourmarketgateway',
  });

  const [profiles, setProfiles] = useState<Array<PartnerProfileRecord & { computedMissingFields?: string[] }>>([]);
  const [channels, setChannels] = useState<MarketingChannelRecord[]>([]);
  const [showArchivedChannels, setShowArchivedChannels] = useState(false);
  const [editingChannelId, setEditingChannelId] = useState<number | null>(null);
  const [channelEditForm, setChannelEditForm] = useState({
    name: '',
    channel_type: 'website' as MarketingChannelRecord['channel_type'],
    official_url: '',
    description: '',
    audience_size_verified: '',
    audience_geography_verified: '',
    analytics_verified: false,
    analytics_notes: '',
    traffic_acquisition_methods: '',
    intended_promotional_activities: '',
  });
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
    audience_geography_verified: '',
    analytics_verified: false,
    analytics_notes: '',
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
      if (['super_admin', 'commercial', 'compliance'].includes(adminRole)) {
        try {
          const impact = await apiGet<{
            status: ImpactIntegrationStatus;
            syncRecords?: ExternalNetworkSyncRecord[];
            records?: ExternalNetworkSyncRecord[];
          }>('/api/admin/partnerships/integrations/impact/status', adminToken);
          setImpactStatus(impact.status);
          setImpactRecords(asArray(impact.syncRecords ?? impact.records));
        } catch {
          // Non-fatal if Impact status endpoint is unavailable for this role
        }
      }
    } catch (err: any) {
      onNotify('err', err?.message || 'Failed to load affiliate networks.');
    } finally {
      setLoading(false);
    }
  }, [adminToken, adminRole, onNotify]);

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
        {
          brokerIds: selectedIds.slice(0, 30),
          profileType: batchProfileType || undefined,
          addressType: batchAddressType || undefined,
        },
        adminToken
      );
      setBatchPackages(asArray(res.packages));
      onNotify('ok', `Prepared ${res.packages.length} structured application package(s) and portable assistant bundle.`);
    } catch (err: any) {
      onNotify('err', err?.message || 'Batch preparation failed.');
    } finally {
      setBatchLoading(false);
    }
  };

  const handleSaveNetworkAccount = async (e: React.FormEvent, networkIdForAdd?: number) => {
    e.preventDefault();
    try {
      if (editingAccountId) {
        await apiSend(
          `/api/admin/partnerships/network-accounts/${editingAccountId}`,
          'PATCH',
          accountForm,
          adminToken
        );
        onNotify('ok', 'Network publisher account updated.');
      } else if (networkIdForAdd) {
        await apiSend(
          `/api/admin/partnerships/networks/${networkIdForAdd}/accounts`,
          'POST',
          accountForm,
          adminToken
        );
        onNotify('ok', 'Reusable network publisher account added.');
      }
      setAddingAccountNetworkId(null);
      setEditingAccountId(null);
      await loadNetworks();
    } catch (err: any) {
      onNotify('err', err?.message || 'Could not save network publisher account.');
    }
  };

  const handleImpactAction = async (action: 'test' | 'sync-programmes' | 'sync-partnerships') => {
    setImpactBusy(true);
    try {
      const res = await apiSend<{
        ok?: boolean;
        message?: string;
        mode?: string;
        syncedCount?: number;
        syncedContracts?: number;
      }>(`/api/admin/partnerships/integrations/impact/${action}`, 'POST', {}, adminToken);
      if (action === 'test') {
        onNotify(res.ok ? 'ok' : 'err', res.message || `Impact.com connection checked (${res.mode || 'mock'}).`);
      } else if (action === 'sync-programmes') {
        onNotify('ok', `Synced ${res.syncedCount ?? 0} Impact.com programme(s) in ${(res.mode || 'mock').toUpperCase()} mode.`);
      } else {
        onNotify('ok', `Synced ${res.syncedCount ?? 0} Impact.com contract(s) in ${(res.mode || 'mock').toUpperCase()} mode.`);
      }
      await loadNetworks();
    } catch (err: any) {
      onNotify('err', err?.message || 'Impact.com action failed.');
    } finally {
      setImpactBusy(false);
    }
  };

  const handleGenerateDraftLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setImpactBusy(true);
    try {
      const res = await apiSend<{ draftLink?: { trackingUrl?: string } }>(
        '/api/admin/partnerships/integrations/impact/tracking-links',
        'POST',
        {
          programId: draftLinkForm.programId,
          brokerId: draftLinkForm.brokerId ? Number(draftLinkForm.brokerId) : null,
          deepLink: draftLinkForm.deepLink,
          subId1: draftLinkForm.subId1,
          sharedId: draftLinkForm.sharedId,
        },
        adminToken
      );
      onNotify(
        'ok',
        `Draft Impact.com tracking link generated (NOT published publicly): ${res.draftLink?.trackingUrl || 'saved'}`
      );
      await loadNetworks();
    } catch (err: any) {
      onNotify('err', err?.message || 'Failed to generate draft Impact.com tracking link.');
    } finally {
      setImpactBusy(false);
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
      registered_address: p.registered_address || '',
      correspondence_address: p.correspondence_address || '',
      courier_address: p.courier_address || '',
      default_address_type: p.default_address_type || 'registered',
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
      onNotify('ok', 'Reusable partner profile & saved business addresses updated.');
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
        audience_geography_verified: '',
        analytics_verified: false,
        analytics_notes: '',
        traffic_acquisition_methods: '',
        intended_promotional_activities: '',
      });
      await loadProfiles();
    } catch (err: any) {
      onNotify('err', err?.message || 'Failed to create marketing channel.');
    }
  };

  const beginEditChannel = (c: MarketingChannelRecord) => {
    setEditingChannelId(c.id);
    setChannelEditForm({
      name: c.name || '',
      channel_type: c.channel_type || 'other',
      official_url: c.official_url || '',
      description: c.description || '',
      audience_size_verified: c.audience_size_verified || '',
      audience_geography_verified: c.audience_geography_verified || '',
      analytics_verified: Boolean(c.analytics_verified),
      analytics_notes: c.analytics_notes || '',
      traffic_acquisition_methods: c.traffic_acquisition_methods || '',
      intended_promotional_activities: c.intended_promotional_activities || '',
    });
  };

  const handleSaveChannelEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingChannelId) return;
    try {
      await apiSend(`/api/admin/partnerships/channels/${editingChannelId}`, 'PATCH', channelEditForm, adminToken);
      onNotify('ok', 'Marketing channel and audience analytics updated.');
      setEditingChannelId(null);
      await loadProfiles();
    } catch (err: any) {
      onNotify('err', err?.message || 'Failed to update marketing channel.');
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
      onNotify('ok', c.is_approved_for_applications === 0 ? `Included "${c.name}" in applications.` : `Excluded "${c.name}" from applications.`);
      await loadProfiles();
    } catch (err: any) {
      onNotify('err', err?.message || 'Failed to update channel.');
    }
  };

  const handleToggleArchiveChannel = async (c: MarketingChannelRecord) => {
    const nextArchived = !c.is_archived;
    try {
      await apiSend(
        `/api/admin/partnerships/channels/${c.id}`,
        'PATCH',
        {
          is_archived: nextArchived,
          ...(nextArchived ? { is_approved_for_applications: false } : {}),
        },
        adminToken
      );
      onNotify('ok', nextArchived ? `Archived channel "${c.name}".` : `Restored channel "${c.name}".`);
      await loadProfiles();
    } catch (err: any) {
      onNotify('err', err?.message || 'Failed to update channel archive state.');
    }
  };

  if (selectedBrokerId !== null) {
    return (
      <PartnershipBrokerDetail
        brokerId={selectedBrokerId}
        adminToken={adminToken}
        adminRole={adminRole}
        initialSubView={detailInitialSubView}
        initialJurisdictionId={detailInitialJurisdictionId}
        onBack={() => {
          setSelectedBrokerId(null);
          setDetailInitialSubView(undefined);
          setDetailInitialJurisdictionId(null);
          loadDirectory();
        }}
        onNotify={onNotify}
        onOpenEvidenceProposals={onOpenEvidenceProposals}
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

              <select
                aria-label="Sort directory"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                className="border border-[#D7D2C8] bg-white px-2.5 py-2"
              >
                <option value="priority_desc">Sort: Priority High to Low (Default)</option>
                <option value="priority_asc">Sort: Priority Low to High</option>
                <option value="name_asc">Sort: Broker A to Z</option>
                <option value="name_desc">Sort: Broker Z to A</option>
                <option value="corporate_eligibility_asc">Sort: Corporate Eligibility (Best First)</option>
                <option value="corporate_eligibility_desc">Sort: Corporate Eligibility (Restricted First)</option>
                <option value="individual_eligibility_asc">Sort: Individual Eligibility (Best First)</option>
                <option value="individual_eligibility_desc">Sort: Individual Eligibility (Restricted First)</option>
                <option value="network_asc">Sort: Network / Route A to Z</option>
                <option value="network_desc">Sort: Network / Route Z to A</option>
                <option value="link_status_asc">Sort: Affiliate Link Status (Live First)</option>
                <option value="link_status_desc">Sort: Affiliate Link Status (Unconfigured First)</option>
                <option value="state_asc">Sort: Partnership Status (Active First)</option>
                <option value="state_desc">Sort: Partnership Status (Reverse)</option>
                <option value="followup_asc">Sort: Follow-Up Date (Soonest)</option>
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
                    <select
                      aria-label="Batch applicant profile"
                      value={batchProfileType}
                      onChange={(e) => setBatchProfileType(e.target.value as '' | 'corporate' | 'individual')}
                      className="border border-[#D7D2C8] bg-white px-2 py-1.5 text-xs font-mono"
                    >
                      <option value="">Profile: Auto</option>
                      <option value="corporate">Corporate (Topquest)</option>
                      <option value="individual">Individual</option>
                    </select>
                    <select
                      aria-label="Batch address type"
                      value={batchAddressType}
                      onChange={(e) => setBatchAddressType(e.target.value as '' | AddressType)}
                      className="border border-[#D7D2C8] bg-white px-2 py-1.5 text-xs font-mono"
                    >
                      <option value="">Address: Default</option>
                      {ADDRESS_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {ADDRESS_TYPE_LABELS[t]}
                        </option>
                      ))}
                    </select>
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
                    No external applications or emails have been sent. Copy the portable assistant bundle or download JSON for human-in-the-loop completion.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      const portableBundle = batchPackages.map((bp) => bp.portableAssistantPackage);
                      await navigator.clipboard.writeText(JSON.stringify(portableBundle, null, 2));
                      setCopiedId('batch-portable');
                      setTimeout(() => setCopiedId(null), 1800);
                      onNotify('ok', `Copied portable ChatGPT Work JSON bundle for ${batchPackages.length} broker(s).`);
                    }}
                    className="inline-flex items-center gap-1 border border-[#0F1B2D] bg-white text-[#0F1B2D] px-3 py-1.5 text-xs font-mono hover:bg-[#F3F1EC] cursor-pointer"
                  >
                    {copiedId === 'batch-portable' ? <Check className="w-3.5 h-3.5 text-[#146C43]" /> : <Bot className="w-3.5 h-3.5" />}
                    Copy Assistant Bundle JSON
                  </button>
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
                        {bp.duplicateRegistrationBlocked ? 'REVIEW EXISTING' : `${bp.selectedApplicantType} · ${bp.selectedAddressType}`}
                      </span>
                    </div>
                    <p className="text-[#5B6472]">{bp.recommendedNextAction}</p>
                    {bp.selectedAddressValue && (
                      <p className="text-[11px] text-[#4A5568]">
                        <strong className="font-mono text-[#0F1B2D]">{bp.selectedAddressLabel}:</strong> {bp.selectedAddressValue}
                      </p>
                    )}
                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        onClick={async () => {
                          await navigator.clipboard.writeText(bp.portableAssistantPackage.assistantPromptText);
                          setCopiedId(`p-${bp.brokerId}`);
                          setTimeout(() => setCopiedId(null), 1600);
                        }}
                        className="inline-flex items-center gap-1 border border-[#0F1B2D] px-2 py-1 font-mono text-[11px] text-[#0F1B2D] hover:bg-[#F3F1EC] cursor-pointer"
                      >
                        {copiedId === `p-${bp.brokerId}` ? <Check className="w-3 h-3 text-[#146C43]" /> : <Bot className="w-3 h-3" />}
                        Copy Prompt
                      </button>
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
            <div className="px-4 py-3 border-b border-[#EEEAE2] flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-[#5B6472]">
              <div className="flex flex-wrap items-center gap-3">
                <span>Showing {sortedRows.length} published broker(s)</span>
                <span className="text-[11px] text-[#0F1B2D]">
                  Sorted by:{' '}
                  <strong>
                    {DIRECTORY_SORT_COLUMN_LABELS[sortSpec.column]} ({sortSpec.direction === 'asc' ? 'Asc' : 'Desc'})
                  </strong>
                </span>
                {!isDefaultSort && (
                  <button
                    type="button"
                    onClick={handleResetSorting}
                    className="inline-flex items-center gap-1 border border-[#C4A269] bg-[#FAF9F5] px-2 py-0.5 text-[11px] font-mono text-[#0F1B2D] hover:bg-[#0F1B2D] hover:text-white transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" /> Reset Sorting
                  </button>
                )}
              </div>
              <span>Click column headings to sort · Click any broker to open full dossier</span>
            </div>
            {loading && rows.length === 0 ? (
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
                          checked={sortedRows.length > 0 && selectedIds.length === Math.min(sortedRows.length, 30)}
                          onChange={(e) =>
                            setSelectedIds(e.target.checked ? sortedRows.slice(0, 30).map((r) => r.broker_id) : [])
                          }
                        />
                      </th>
                      {(
                        [
                          { col: 'broker', label: 'Broker & Programme' },
                          { col: 'priority', label: 'Priority' },
                          { col: 'corporate_eligibility', label: 'Corp (Topquest)' },
                          { col: 'individual_eligibility', label: 'Individual' },
                          { col: 'network', label: 'Network / Route' },
                          { col: 'link_status', label: 'Affiliate Link' },
                          { col: 'status', label: 'Partnership Status' },
                        ] as Array<{ col: DirectorySortColumn; label: string }>
                      ).map(({ col, label }) => {
                        const isActive = sortSpec.column === col;
                        const ariaSort: 'ascending' | 'descending' | 'none' = isActive
                          ? sortSpec.direction === 'asc'
                            ? 'ascending'
                            : 'descending'
                          : 'none';
                        return (
                          <th
                            key={col}
                            aria-sort={ariaSort}
                            className={`py-2.5 px-3 whitespace-nowrap transition-colors ${
                              isActive ? 'bg-[#F2EFE8] text-[#0F1B2D] border-b-2 border-b-[#C4A269]' : ''
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => handleColumnSort(col)}
                              className={`inline-flex items-center gap-1.5 uppercase font-mono text-[11px] tracking-wide cursor-pointer hover:text-[#0F1B2D] ${
                                isActive ? 'font-semibold text-[#0F1B2D]' : 'text-[#5B6472]'
                              }`}
                              title={`Sort by ${DIRECTORY_SORT_COLUMN_LABELS[col]} (${
                                isActive && sortSpec.direction === 'asc' ? 'descending' : 'ascending'
                              })`}
                            >
                              <span>{label}</span>
                              {isActive ? (
                                sortSpec.direction === 'asc' ? (
                                  <ArrowUp className="w-3.5 h-3.5 text-[#0F1B2D] shrink-0" aria-hidden="true" />
                                ) : (
                                  <ArrowDown className="w-3.5 h-3.5 text-[#0F1B2D] shrink-0" aria-hidden="true" />
                                )
                              ) : (
                                <ArrowUpDown className="w-3 h-3 text-[#94A3B8] shrink-0" aria-hidden="true" />
                              )}
                            </button>
                          </th>
                        );
                      })}
                      <th className="py-2.5 pr-4 pl-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEEAE2]">
                    {sortedRows.map((r) => {
                      const tier = r.priority_override || r.priority_tier;
                      const isExisting = Number(r.existing_relationship_count) > 0;
                      const activeColBg = (col: DirectorySortColumn) =>
                        sortSpec.column === col ? 'bg-[#FCFBF8]' : '';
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
                          <td className={`py-2.5 px-3 ${activeColBg('broker')}`}>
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
                          <td className={`py-2.5 px-3 whitespace-nowrap ${activeColBg('priority')}`}>
                            <span className={`inline-block font-mono text-[10px] uppercase px-2 py-0.5 border ${tierBadgeClass(tier)}`}>
                              {tier.replace('_', ' ')} · {r.priority_score}
                            </span>
                          </td>
                          <td className={`py-2.5 px-3 text-[11px] text-[#2C3545] ${activeColBg('corporate_eligibility')}`}>
                            {ELIGIBILITY_LABELS[r.corporate_eligibility_status]}
                          </td>
                          <td className={`py-2.5 px-3 text-[11px] text-[#2C3545] ${activeColBg('individual_eligibility')}`}>
                            {ELIGIBILITY_LABELS[r.individual_eligibility_status]}
                          </td>
                          <td className={`py-2.5 px-3 text-[11px] text-[#4A5568] ${activeColBg('network')}`}>
                            {r.network_name || (r.tracking_platform_name ? `Direct (${r.tracking_platform_name})` : 'Direct')}
                          </td>
                          <td className={`py-2.5 px-3 whitespace-nowrap ${activeColBg('link_status')}`}>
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
                          <td className={`py-2.5 px-3 whitespace-nowrap ${activeColBg('status')}`}>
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

      {/* TAB 2: AFFILIATE NETWORKS, REUSABLE PUBLISHER ACCOUNTS & IMPACT.COM INTEGRATION */}
      {subTab === 'networks' && (
        <div className="space-y-6">
          <div className="bg-white border border-[#E6E2DA] p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="space-y-1 max-w-3xl">
              <p className="font-semibold text-[#0F1B2D]">
                Distinguishing Shared Marketplaces, Direct Portals, Tracking Technology &amp; IB Programmes
              </p>
              <p className="text-[#4A5568]">
                Only <strong>Shared Affiliate Marketplaces</strong> (such as impact.com) can reuse a single publisher account across multiple participating brokers (still subject to each broker&apos;s own approval). <strong>Shared Tracking Technology Providers</strong> (such as Cellxpert or MyAffiliates) are software vendors only — each broker still requires its own separate registration.
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleExport('csv', 'networks')}
              className="inline-flex items-center gap-1 border border-[#D7D2C8] bg-white px-3 py-1.5 text-xs font-mono cursor-pointer hover:bg-[#F3F1EC]"
            >
              <Download className="w-3.5 h-3.5" /> Export Networks CSV
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {networks.map((net) => {
              const canManage = ['super_admin', 'commercial', 'compliance'].includes(adminRole);
              const accounts = net.publisher_accounts || [];
              return (
                <div key={net.id} className="bg-white border border-[#E6E2DA] p-5 space-y-3 text-xs">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-mono text-[10px] uppercase text-[#C4A269]">
                        {NETWORK_TYPE_LABELS[net.network_type] || net.network_type.replace('_', ' ')} ·{' '}
                        {net.participating_broker_count || 0} YMG Broker(s)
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

                  {/* Reusable Publisher Accounts on this Network */}
                  <div className="pt-2.5 border-t border-[#EEEAE2] space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-mono text-[10px] uppercase text-[#0F1B2D] font-semibold">
                        Saved Publisher Accounts ({accounts.length})
                      </p>
                      {canManage && net.network_type !== 'tracking_platform' && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingAccountId(null);
                            setAddingAccountNetworkId(addingAccountNetworkId === net.id ? null : net.id);
                            setAccountForm({
                              account_name: '',
                              applicant_type: 'unverified',
                              account_identifier: '',
                              account_status: 'pending_verification',
                              reusability_confirmed: false,
                              reusability_notes: '',
                              portal_url: net.publisher_registration_url || '',
                              notes: '',
                            });
                          }}
                          className="inline-flex items-center gap-1 font-mono text-[11px] text-[#1A4B84] hover:underline cursor-pointer"
                        >
                          <Plus className="w-3 h-3" /> Add Account
                        </button>
                      )}
                    </div>

                    {accounts.length === 0 ? (
                      <p className="text-[11px] text-[#5B6472]">
                        {net.network_type === 'tracking_platform'
                          ? 'SaaS tracking technology only — brokers do not share a single reusable publisher login.'
                          : 'No saved publisher account recorded for this network yet.'}
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {accounts.map((acc) => (
                          <div key={acc.id} className="bg-[#FAF9F5] border border-[#E6E2DA] p-2.5 space-y-1">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="font-semibold text-[#0F1B2D]">
                                {acc.account_name}{' '}
                                <span className="font-mono text-[10px] uppercase px-1.5 py-0.5 border border-[#D7D2C8] bg-white ml-1">
                                  {acc.applicant_type} · {acc.account_status.replace(/_/g, ' ')}
                                </span>
                              </p>
                              {canManage && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setAddingAccountNetworkId(net.id);
                                    setEditingAccountId(acc.id);
                                    setAccountForm({
                                      account_name: acc.account_name,
                                      applicant_type: acc.applicant_type,
                                      account_identifier: acc.account_identifier || '',
                                      account_status: acc.account_status,
                                      reusability_confirmed: Boolean(acc.reusability_confirmed),
                                      reusability_notes: acc.reusability_notes || '',
                                      portal_url: acc.portal_url || '',
                                      notes: acc.notes || '',
                                    });
                                  }}
                                  className="inline-flex items-center gap-0.5 font-mono text-[10px] text-[#1A4B84] hover:underline cursor-pointer"
                                >
                                  <Edit3 className="w-3 h-3" /> Edit
                                </button>
                              )}
                            </div>
                            {acc.reusability_notes && <p className="text-[11px] text-[#4A5568]">{acc.reusability_notes}</p>}
                          </div>
                        ))}
                      </div>
                    )}

                    {addingAccountNetworkId === net.id && (
                      <form
                        onSubmit={(e) => handleSaveNetworkAccount(e, net.id)}
                        className="p-3 bg-[#FAF9F5] border border-[#0F1B2D] space-y-2"
                      >
                        <p className="font-mono text-[10px] uppercase font-semibold text-[#0F1B2D]">
                          {editingAccountId ? 'Edit Publisher Account' : `Add Publisher Account on ${net.name}`}
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <input
                            required
                            value={accountForm.account_name}
                            onChange={(e) => setAccountForm({ ...accountForm, account_name: e.target.value })}
                            placeholder="Account name (e.g. Your Market Gateway)"
                            className="border border-[#D7D2C8] bg-white px-2 py-1"
                          />
                          <select
                            value={accountForm.applicant_type}
                            onChange={(e) =>
                              setAccountForm({
                                ...accountForm,
                                applicant_type: e.target.value as NetworkPublisherAccountRecord['applicant_type'],
                              })
                            }
                            className="border border-[#D7D2C8] bg-white px-2 py-1"
                          >
                            <option value="unverified">Unverified (Confirm Corporate vs Individual)</option>
                            <option value="corporate">Corporate (Verified)</option>
                            <option value="individual">Individual (Verified)</option>
                          </select>
                          <select
                            value={accountForm.account_status}
                            onChange={(e) =>
                              setAccountForm({
                                ...accountForm,
                                account_status: e.target.value as NetworkPublisherAccountRecord['account_status'],
                              })
                            }
                            className="border border-[#D7D2C8] bg-white px-2 py-1"
                          >
                            <option value="active">Active</option>
                            <option value="pending_verification">Pending Verification</option>
                            <option value="not_registered">Not Registered</option>
                            <option value="suspended">Suspended</option>
                            <option value="inactive">Inactive</option>
                          </select>
                          <input
                            value={accountForm.account_identifier}
                            onChange={(e) => setAccountForm({ ...accountForm, account_identifier: e.target.value })}
                            placeholder="Public Media Partner ID (never passwords)"
                            className="border border-[#D7D2C8] bg-white px-2 py-1"
                          />
                        </div>
                        <input
                          value={accountForm.reusability_notes}
                          onChange={(e) => setAccountForm({ ...accountForm, reusability_notes: e.target.value })}
                          placeholder="Reusability notes across broker programmes..."
                          className="w-full border border-[#D7D2C8] bg-white px-2 py-1"
                        />
                        <label className="inline-flex items-center gap-2 text-[11px]">
                          <input
                            type="checkbox"
                            checked={accountForm.reusability_confirmed}
                            onChange={(e) => setAccountForm({ ...accountForm, reusability_confirmed: e.target.checked })}
                          />
                          <span>Reusability confirmed for additional broker programmes</span>
                        </label>
                        <div className="flex gap-2">
                          <button type="submit" className="bg-[#0F1B2D] text-white px-3 py-1 font-mono cursor-pointer">
                            Save Account
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setAddingAccountNetworkId(null);
                              setEditingAccountId(null);
                            }}
                            className="border border-[#D7D2C8] bg-white px-3 py-1 font-mono cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      </form>
                    )}
                  </div>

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
              );
            })}
          </div>

          {/* Modular Optional Impact.com Media Partner API Integration Panel */}
          {impactStatus && ['super_admin', 'commercial', 'compliance'].includes(adminRole) && (
            <div className="bg-white border-2 border-[#0F1B2D] p-5 space-y-4 text-xs">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#C4A269]">
                    Modular Optional Network API · Server-Side Secrets Only
                  </p>
                  <h3 className="font-serif text-xl text-[#0F1B2D] flex items-center gap-2">
                    <Plug className="w-4 h-4 text-[#0F1B2D]" />
                    <span>Impact.com Media Partner API ({impactStatus.apiVersion})</span>
                  </h3>
                  <p className="text-[#4A5568] mt-0.5 max-w-3xl">{impactStatus.securityNote}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                  <span
                    className={`px-2.5 py-1 border font-semibold ${
                      impactStatus.mode === 'live'
                        ? 'bg-[#F0FDF4] border-[#BBF7D0] text-[#146C43]'
                        : impactStatus.mode === 'mock'
                          ? 'bg-[#FFFBEB] border-[#FDE68A] text-[#9A5B13]'
                          : 'bg-[#F3F4F6] border-[#D1D5DB] text-[#374151]'
                    }`}
                  >
                    {impactStatus.mode === 'live'
                      ? `LIVE CONNECTED (${impactStatus.accountSidPreview})`
                      : impactStatus.mode === 'mock'
                        ? 'MOCKED DEV/TEST MODE (NON-PRODUCTION ONLY)'
                        : 'NOT CONNECTED'}
                  </span>
                </div>
              </div>

              {impactStatus.mode === 'not_connected' && (
                <div className="bg-[#FAF9F5] border border-[#D7D2C8] px-3.5 py-2.5 text-[#374151]">
                  <p className="font-semibold text-[#0F1B2D]">Impact.com API is Not Connected</p>
                  <p className="mt-0.5 text-[#4A5568]">
                    Optional live synchronisation is disabled because <code className="font-mono">IMPACT_ACCOUNT_SID</code> and{' '}
                    <code className="font-mono">IMPACT_AUTH_TOKEN</code> are not set in Cloudflare Worker secrets. Simulated data is
                    never written in production. All assisted application workflows continue normally without API credentials.
                  </p>
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={impactBusy || impactStatus.mode === 'not_connected'}
                  onClick={() => handleImpactAction('test')}
                  className="inline-flex items-center gap-1.5 border border-[#0F1B2D] bg-white text-[#0F1B2D] px-3 py-1.5 font-mono hover:bg-[#F3F1EC] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> Test Connection
                </button>
                <button
                  type="button"
                  disabled={impactBusy || impactStatus.mode === 'not_connected'}
                  onClick={() => handleImpactAction('sync-programmes')}
                  className="inline-flex items-center gap-1.5 bg-[#0F1B2D] text-white px-3 py-1.5 font-mono hover:bg-[#1A4B84] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> Sync Programmes ({impactStatus.counts.programmes})
                </button>
                <button
                  type="button"
                  disabled={impactBusy || impactStatus.mode === 'not_connected'}
                  onClick={() => handleImpactAction('sync-partnerships')}
                  className="inline-flex items-center gap-1.5 bg-[#0F1B2D] text-white px-3 py-1.5 font-mono hover:bg-[#1A4B84] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> Sync Partnerships &amp; Contracts ({impactStatus.counts.contracts})
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-[#FAF9F5] border border-[#E6E2DA] p-3.5">
                <div>
                  <p className="font-mono text-[10px] uppercase font-semibold text-[#0F1B2D] mb-1">Verified Capabilities</p>
                  <ul className="list-disc pl-4 space-y-0.5 text-[#2C3545]">
                    {impactStatus.capabilities.map((c, idx) => (
                      <li key={idx}>{c}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <p className="font-mono text-[10px] uppercase font-semibold text-[#9A5B13] mb-1">Verified API Limitations</p>
                  <ul className="list-disc pl-4 space-y-0.5 text-[#5B6472]">
                    {impactStatus.limitations.map((l, idx) => (
                      <li key={idx}>{l}</li>
                    ))}
                  </ul>
                </div>
              </div>

              {impactStatus.requiredPermissions && impactStatus.requiredPermissions.length > 0 && (
                <div className="bg-[#FAF9F5] border border-[#E6E2DA] p-3.5">
                  <p className="font-mono text-[10px] uppercase font-semibold text-[#0F1B2D] mb-1.5">
                    Minimum Impact.com API Permissions Required
                  </p>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-[11px]">
                      <thead>
                        <tr className="border-b border-[#E6E2DA] font-mono text-[10px] uppercase text-[#5B6472]">
                          <th className="py-1 pr-3">Function</th>
                          <th className="py-1 pr-3">v16 Endpoint</th>
                          <th className="py-1">Minimum Permission</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EEEAE2]">
                        {impactStatus.requiredPermissions.map((perm, idx) => (
                          <tr key={idx}>
                            <td className="py-1.5 pr-3 font-medium text-[#0F1B2D] whitespace-nowrap">{perm.action}</td>
                            <td className="py-1.5 pr-3 font-mono text-[10px] text-[#4A5568]">{perm.endpoint}</td>
                            <td className="py-1.5 text-[#2C3545]">{perm.permission}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Generate Draft Tracking Link (Owner-Requested Only, Never Auto-Published) */}
              {['super_admin', 'commercial'].includes(adminRole) && (
                <form
                  onSubmit={handleGenerateDraftLink}
                  className="border border-[#D7D2C8] bg-[#FAF9F5] p-3.5 space-y-2.5"
                >
                  <p className="font-mono text-[10px] uppercase font-semibold text-[#0F1B2D] flex items-center gap-1.5">
                    <Link2 className="w-3.5 h-3.5" /> Generate Draft Tracking Link (Saved Strictly as Draft — Never Auto-Published)
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                    <input
                      required
                      disabled={impactStatus.mode === 'not_connected'}
                      value={draftLinkForm.programId}
                      onChange={(e) => setDraftLinkForm({ ...draftLinkForm, programId: e.target.value })}
                      placeholder="Impact Program ID"
                      className="border border-[#D7D2C8] bg-white px-2.5 py-1.5 disabled:bg-[#F3F4F6]"
                    />
                    <input
                      disabled={impactStatus.mode === 'not_connected'}
                      value={draftLinkForm.deepLink}
                      onChange={(e) => setDraftLinkForm({ ...draftLinkForm, deepLink: e.target.value })}
                      placeholder="Optional deep link https://..."
                      className="border border-[#D7D2C8] bg-white px-2.5 py-1.5 disabled:bg-[#F3F4F6]"
                    />
                    <input
                      disabled={impactStatus.mode === 'not_connected'}
                      value={draftLinkForm.subId1}
                      onChange={(e) => setDraftLinkForm({ ...draftLinkForm, subId1: e.target.value })}
                      placeholder="SubId1 (optional)"
                      className="border border-[#D7D2C8] bg-white px-2.5 py-1.5 disabled:bg-[#F3F4F6]"
                    />
                    <button
                      type="submit"
                      disabled={impactBusy || impactStatus.mode === 'not_connected'}
                      className="bg-[#C4A269] text-[#0F1B2D] font-semibold px-3 py-1.5 font-mono hover:bg-[#b59258] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      Generate Draft Link
                    </button>
                  </div>
                </form>
              )}

              {/* Synced Impact.com Records Table */}
              {impactRecords.length > 0 && (
                <div className="overflow-x-auto border border-[#E6E2DA]">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-[#FAF9F5] border-b border-[#E6E2DA] font-mono text-[10px] uppercase text-[#5B6472]">
                        <th className="py-2 px-3">Type</th>
                        <th className="py-2 px-3">Programme / Record</th>
                        <th className="py-2 px-3">Matched YMG Broker</th>
                        <th className="py-2 px-3">Status &amp; Mode</th>
                        <th className="py-2 px-3">Terms / Draft Link</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EEEAE2]">
                      {impactRecords.map((rec) => (
                        <tr key={rec.id}>
                          <td className="py-2 px-3 font-mono text-[10px] uppercase whitespace-nowrap">
                            {rec.record_type.replace('_', ' ')}
                          </td>
                          <td className="py-2 px-3 font-medium text-[#0F1B2D]">{rec.external_name}</td>
                          <td className="py-2 px-3">
                            {rec.broker_id ? (
                              <button
                                type="button"
                                onClick={() => setSelectedBrokerId(rec.broker_id!)}
                                className="text-[#1A4B84] hover:underline font-mono text-[11px] cursor-pointer"
                              >
                                {rec.broker_name || `Broker #${rec.broker_id}`}
                              </button>
                            ) : (
                              <span className="text-[#5B6472]">Unmatched</span>
                            )}
                          </td>
                          <td className="py-2 px-3 font-mono text-[10px] whitespace-nowrap">
                            {rec.status} · {rec.synced_mode.toUpperCase()}
                            {rec.is_draft_link ? ' · DRAFT ONLY' : ''}
                          </td>
                          <td className="py-2 px-3 max-w-md">
                            {rec.commercial_terms_summary && <p className="text-[#4A5568]">{rec.commercial_terms_summary}</p>}
                            {rec.tracking_link_url && (
                              <p className="font-mono text-[11px] text-[#1A4B84] break-all">{rec.tracking_link_url}</p>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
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
                      {p.profile_type === 'corporate' && (
                        <div className="bg-[#F8F7F3] border border-[#E6E2DA] px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] text-[#5B6472]">
                            Verified defaults available: Company No.{' '}
                            <strong className="font-mono text-[#0F1B2D]">{CORPORATE_INFO.companyRegistrationNumber}</strong>{' '}
                            · Correspondence: <strong className="text-[#0F1B2D]">{CORPORATE_INFO.correspondenceAddress.singleLine}</strong>
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setProfileDraft((prev) => ({
                                ...prev,
                                company_registration_number:
                                  (prev.company_registration_number || '').trim() ||
                                  CORPORATE_INFO.companyRegistrationNumber,
                                correspondence_address:
                                  (prev.correspondence_address || '').trim() ||
                                  CORPORATE_INFO.correspondenceAddress.singleLine,
                              }))
                            }
                            className="border border-[#365B78] text-[#365B78] hover:bg-[#365B78] hover:text-white px-2.5 py-1 text-[10px] font-mono uppercase cursor-pointer"
                          >
                            Fill Blank Corporate Defaults
                          </button>
                        </div>
                      )}
                      {(
                        [
                          ['legal_entity_name', p.profile_type === 'corporate' ? 'Registered Company Name' : 'Full Legal Name'],
                          ...(p.profile_type === 'corporate' ? [['company_registration_number', 'Companies House Registration Number']] : []),
                          ['country_of_incorporation_or_residence', 'Country'],
                          ['registered_address', 'Registered Office / Primary Address'],
                          ['correspondence_address', 'Correspondence Address (if different)'],
                          ['courier_address', 'Courier / Physical Delivery Address (if different)'],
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
                            placeholder={
                              p.profile_type === 'corporate' && k === 'company_registration_number'
                                ? CORPORATE_INFO.companyRegistrationNumber
                                : p.profile_type === 'corporate' && k === 'correspondence_address'
                                  ? CORPORATE_INFO.correspondenceAddress.singleLine
                                  : undefined
                            }
                            onChange={(e) => setProfileDraft({ ...profileDraft, [k]: e.target.value })}
                            className="w-full border border-[#D7D2C8] px-2.5 py-1.5"
                          />
                        </div>
                      ))}
                      <div>
                        <label className="block font-mono text-[10px] uppercase text-[#5B6472] mb-0.5">
                          Default Address for New Applications
                        </label>
                        <select
                          value={profileDraft.default_address_type || 'registered'}
                          onChange={(e) => setProfileDraft({ ...profileDraft, default_address_type: e.target.value })}
                          className="w-full border border-[#D7D2C8] bg-white px-2.5 py-1.5"
                        >
                          {ADDRESS_TYPES.map((t) => (
                            <option key={t} value={t}>
                              {ADDRESS_TYPE_LABELS[t]}
                            </option>
                          ))}
                        </select>
                      </div>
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
                          <dd className="text-[#0F1B2D] font-mono">
                            {p.company_registration_number || (
                              <span className="text-[#5B6472]">
                                {CORPORATE_INFO.companyRegistrationNumber} (central default — save in Edit Profile)
                              </span>
                            )}
                          </dd>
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
                        <dt className="font-mono text-[10px] uppercase text-[#5B6472]">
                          Registered Office Address {(!p.default_address_type || p.default_address_type === 'registered') ? '(Default)' : ''}
                        </dt>
                        <dd className="text-[#0F1B2D]">{p.registered_address || 'Owner input required'}</dd>
                      </div>
                      {(p.correspondence_address || p.profile_type === 'corporate') && (
                        <div className="sm:col-span-2">
                          <dt className="font-mono text-[10px] uppercase text-[#5B6472]">
                            Correspondence Address {p.default_address_type === 'correspondence' ? '(Default)' : ''}
                          </dt>
                          <dd className="text-[#0F1B2D]">
                            {p.correspondence_address || (
                              <span className="text-[#5B6472]">
                                {CORPORATE_INFO.correspondenceAddress.singleLine} (central default — save in Edit Profile)
                              </span>
                            )}
                          </dd>
                        </div>
                      )}
                      {p.courier_address && (
                        <div className="sm:col-span-2">
                          <dt className="font-mono text-[10px] uppercase text-[#5B6472]">
                            Courier / Delivery Address {p.default_address_type === 'courier' ? '(Default)' : ''}
                          </dt>
                          <dd className="text-[#0F1B2D]">{p.courier_address}</dd>
                        </div>
                      )}
                      <div className="sm:col-span-2">
                        <dt className="font-mono text-[10px] uppercase text-[#5B6472]">Primary Website</dt>
                        <dd className="text-[#0F1B2D]">{p.primary_website || CORPORATE_INFO.websiteUrl}</dd>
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
                  Marketing Assets &amp; Promotional Channels ({channels.filter((c) => !c.is_archived).length} active)
                </h3>
                <p className="text-xs text-[#5B6472]">
                  Active approved channels automatically populate Application Preparation Packages. Edit verified analytics or archive unused channels below.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-1.5 text-xs text-[#5B6472]">
                  <input
                    type="checkbox"
                    checked={showArchivedChannels}
                    onChange={(e) => setShowArchivedChannels(e.target.checked)}
                  />
                  <span>Show archived ({channels.filter((c) => c.is_archived).length})</span>
                </label>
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
                <select
                  value={channelForm.channel_type}
                  onChange={(e) => setChannelForm({ ...channelForm, channel_type: e.target.value })}
                  className="border border-[#D7D2C8] bg-white px-2.5 py-1.5"
                >
                  <option value="website">Website</option>
                  <option value="education_brand">Education Brand</option>
                  <option value="youtube">YouTube</option>
                  <option value="telegram">Telegram</option>
                  <option value="editorial_content">Editorial Content</option>
                  <option value="seo_organic">SEO / Organic</option>
                  <option value="other">Other</option>
                </select>
                <input
                  value={channelForm.official_url}
                  onChange={(e) => setChannelForm({ ...channelForm, official_url: e.target.value })}
                  placeholder="https://..."
                  className="border border-[#D7D2C8] bg-white px-2.5 py-1.5"
                />
                <input
                  value={channelForm.audience_size_verified}
                  onChange={(e) => setChannelForm({ ...channelForm, audience_size_verified: e.target.value })}
                  placeholder="Verified audience size"
                  className="border border-[#D7D2C8] bg-white px-2.5 py-1.5"
                />
                <input
                  value={channelForm.audience_geography_verified}
                  onChange={(e) => setChannelForm({ ...channelForm, audience_geography_verified: e.target.value })}
                  placeholder="Verified audience geography (e.g. UK, EU, AU)"
                  className="border border-[#D7D2C8] bg-white px-2.5 py-1.5"
                />
                <label className="inline-flex items-center gap-2 px-1">
                  <input
                    type="checkbox"
                    checked={channelForm.analytics_verified}
                    onChange={(e) => setChannelForm({ ...channelForm, analytics_verified: e.target.checked })}
                  />
                  <span>Analytics verified</span>
                </label>
                <input
                  value={channelForm.description}
                  onChange={(e) => setChannelForm({ ...channelForm, description: e.target.value })}
                  placeholder="Channel description..."
                  className="md:col-span-3 border border-[#D7D2C8] bg-white px-2.5 py-1.5"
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
              {channels
                .filter((c) => showArchivedChannels || !c.is_archived)
                .map((c) => {
                  const isEditingThis = editingChannelId === c.id;
                  const canEdit = ['super_admin', 'commercial', 'compliance'].includes(adminRole);
                  return (
                    <div key={c.id} className={`py-3 ${c.is_archived ? 'opacity-65 bg-[#FAF9F5] px-3' : ''}`}>
                      {isEditingThis ? (
                        <form onSubmit={handleSaveChannelEdit} className="p-3 bg-[#FAF9F5] border border-[#0F1B2D] space-y-2.5">
                          <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                            <input
                              required
                              value={channelEditForm.name}
                              onChange={(e) => setChannelEditForm({ ...channelEditForm, name: e.target.value })}
                              placeholder="Channel name"
                              className="border border-[#D7D2C8] bg-white px-2.5 py-1.5"
                            />
                            <select
                              value={channelEditForm.channel_type}
                              onChange={(e) =>
                                setChannelEditForm({
                                  ...channelEditForm,
                                  channel_type: e.target.value as MarketingChannelRecord['channel_type'],
                                })
                              }
                              className="border border-[#D7D2C8] bg-white px-2.5 py-1.5"
                            >
                              <option value="website">Website</option>
                              <option value="education_brand">Education Brand</option>
                              <option value="youtube">YouTube</option>
                              <option value="telegram">Telegram</option>
                              <option value="editorial_content">Editorial Content</option>
                              <option value="seo_organic">SEO / Organic</option>
                              <option value="other">Other</option>
                            </select>
                            <input
                              value={channelEditForm.official_url}
                              onChange={(e) => setChannelEditForm({ ...channelEditForm, official_url: e.target.value })}
                              placeholder="Official URL"
                              className="border border-[#D7D2C8] bg-white px-2.5 py-1.5"
                            />
                            <input
                              value={channelEditForm.audience_size_verified}
                              onChange={(e) =>
                                setChannelEditForm({ ...channelEditForm, audience_size_verified: e.target.value })
                              }
                              placeholder="Verified audience size"
                              className="border border-[#D7D2C8] bg-white px-2.5 py-1.5"
                            />
                            <input
                              value={channelEditForm.audience_geography_verified}
                              onChange={(e) =>
                                setChannelEditForm({ ...channelEditForm, audience_geography_verified: e.target.value })
                              }
                              placeholder="Verified geography"
                              className="border border-[#D7D2C8] bg-white px-2.5 py-1.5"
                            />
                            <label className="inline-flex items-center gap-2 px-1">
                              <input
                                type="checkbox"
                                checked={channelEditForm.analytics_verified}
                                onChange={(e) =>
                                  setChannelEditForm({ ...channelEditForm, analytics_verified: e.target.checked })
                                }
                              />
                              <span>Analytics Verified</span>
                            </label>
                          </div>
                          <input
                            value={channelEditForm.analytics_notes}
                            onChange={(e) => setChannelEditForm({ ...channelEditForm, analytics_notes: e.target.value })}
                            placeholder="Verified analytics source / date note (e.g. Cloudflare Analytics Q4 2026)"
                            className="w-full border border-[#D7D2C8] bg-white px-2.5 py-1.5"
                          />
                          <textarea
                            rows={2}
                            value={channelEditForm.description}
                            onChange={(e) => setChannelEditForm({ ...channelEditForm, description: e.target.value })}
                            placeholder="Description..."
                            className="w-full border border-[#D7D2C8] bg-white px-2.5 py-1.5"
                          />
                          <div className="flex gap-2">
                            <button type="submit" className="bg-[#0F1B2D] text-white px-3.5 py-1.5 font-mono cursor-pointer">
                              Save Channel
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingChannelId(null)}
                              className="border border-[#D7D2C8] bg-white px-3 py-1.5 font-mono cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        </form>
                      ) : (
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="space-y-1 max-w-2xl">
                            <p className="font-semibold text-[#0F1B2D]">
                              {c.name}{' '}
                              <span className="font-mono text-[10px] uppercase text-[#5B6472] ml-1">
                                ({c.channel_type.replace('_', ' ')})
                              </span>
                              {c.is_archived ? (
                                <span className="ml-2 font-mono text-[10px] uppercase px-1.5 py-0.5 border border-[#D7D2C8] bg-white text-[#5B6472]">
                                  Archived
                                </span>
                              ) : null}
                            </p>
                            {c.official_url && (
                              <p className="font-mono text-[11px] text-[#1A4B84] break-all">{c.official_url}</p>
                            )}
                            <p className="text-[#4A5568]">{c.description}</p>
                            <p className="text-[11px] text-[#5B6472]">
                              Audience: {c.audience_size_verified}
                              {c.audience_geography_verified ? ` · Geo: ${c.audience_geography_verified}` : ''} · Analytics Verified:{' '}
                              {c.analytics_verified ? 'Yes' : 'No (unverified)'}
                            </p>
                            {c.analytics_notes && (
                              <p className="text-[11px] text-[#4A5568]">Analytics Notes: {c.analytics_notes}</p>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            {!c.is_archived && (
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
                            )}
                            {canEdit && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => beginEditChannel(c)}
                                  className="inline-flex items-center gap-1 border border-[#D7D2C8] px-2.5 py-1 font-mono text-[11px] text-[#0F1B2D] hover:bg-[#F3F1EC] cursor-pointer"
                                >
                                  <Edit3 className="w-3 h-3" /> Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleToggleArchiveChannel(c)}
                                  className="inline-flex items-center gap-1 border border-[#D7D2C8] px-2.5 py-1 font-mono text-[11px] text-[#5B6472] hover:bg-[#F3F1EC] cursor-pointer"
                                >
                                  {c.is_archived ? (
                                    <>
                                      <RotateCcw className="w-3 h-3" /> Restore
                                    </>
                                  ) : (
                                    <>
                                      <Archive className="w-3 h-3" /> Archive
                                    </>
                                  )}
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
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
