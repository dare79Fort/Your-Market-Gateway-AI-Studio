import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Bot,
  Check,
  ClipboardCopy,
  Download,
  Edit3,
  ExternalLink,
  FileJson,
  FileText,
  Link2,
  Mail,
  PauseCircle,
  PlayCircle,
  Plus,
  Send,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { apiGet, apiSend } from '../../lib/api';
import {
  ADDRESS_TYPES,
  ADDRESS_TYPE_LABELS,
  COMMERCIAL_MODELS,
  ELIGIBILITY_LABELS,
  ELIGIBILITY_STATUSES,
  PRIORITY_TIERS,
  PROGRAMME_AVAILABILITY_STATUSES,
  PROGRAMME_TYPES,
  PROGRAMME_TYPE_LABELS,
  SIMPLE_PARTNERSHIP_STATUSES,
  SIMPLE_STATUS_LABELS,
  formatSimpleStatusLabel,
  mapLifecycleToSimpleStatus,
  type AddressType,
  type ApplicationPreparationPackage,
  type BrokerAffiliateIntelligenceRecord,
  type BrokerPartnershipRecord,
  type EligibilityStatus,
  type ExternalNetworkSyncRecord,
  type NetworkPublisherAccountRecord,
  type PartnershipAdminRecord,
  type PartnershipFlexibility,
  type PartnershipLifecycleState,
  type PriorityTier,
  type ProgrammeType,
  type SimplePartnershipStatus,
} from '../../../shared/partnerships/types';
import { resolveApplicationDateRelationship } from '../../../shared/partnerships/applicationDate';
import { ApplyPartnershipModal } from './ApplyPartnershipModal';
import { BrokerJurisdictionEligibilityTab } from './BrokerJurisdictionEligibilityTab';

export type BrokerDossierSubView = 'overview' | 'jurisdictions' | 'application' | 'lifecycle' | 'edit';

interface Props {
  brokerId: number;
  adminToken: string;
  adminRole: string;
  initialSubView?: BrokerDossierSubView;
  initialJurisdictionId?: number | null;
  onBack: () => void;
  onNotify: (type: 'ok' | 'err', text: string) => void;
  onOpenEvidenceProposals?: () => void;
}

interface DossierResponse {
  globalCommercialActive: boolean;
  broker: {
    id: number;
    slug: string;
    name: string;
    headquarters: string;
    official_website: string;
    admission_status: string;
    publication_status: string;
    commercial_enabled: number;
  };
  intelligence: BrokerAffiliateIntelligenceRecord;
  simpleStatus: SimplePartnershipStatus;
  simpleStatusLabel: string;
  hasLivePublicLink: boolean;
  allowedNextStates: PartnershipLifecycleState[];
  entities: Array<{
    id: number;
    legal_name: string;
    verification_status: string;
    jurisdiction_name: string;
    iso2: string;
    licence_number: string | null;
    regulator_abbr: string | null;
  }>;
  relationships: BrokerPartnershipRecord[];
  adminRecord?: PartnershipAdminRecord | null;
  network: {
    id: number;
    name: string;
    network_type: string;
    official_website: string;
    publisher_registration_url: string;
    comparative_assessment: string;
  } | null;
  availableNetworks?: Array<{ id: number; slug: string; name: string; network_type: string }>;
  publisherAccounts?: NetworkPublisherAccountRecord[];
  impactSyncRecords?: ExternalNetworkSyncRecord[];
  evidence: Array<{
    id: number;
    source_type: string;
    source_url: string;
    source_title: string;
    verified_fact: string;
    confidence: string;
    verification_date: string;
    status: string;
    recorded_by: string;
  }>;
  lifecycleEvents: Array<{
    id: number;
    from_state: string;
    to_state: string;
    action_type: string;
    actor_email: string;
    actor_role: string;
    owner_confirmed: number;
    evidence_reference: string;
    notes: string;
    created_at: string;
  }>;
  tasks: Array<{
    id: number;
    task_type: string;
    status: string;
    priority: string;
    summary: string;
    next_step: string;
  }>;
  applicationPackage: ApplicationPreparationPackage | null;
  affiliateLink: {
    id: number | null;
    programmeId: number | null;
    referralCode: string | null;
    referralUrl: string;
    enabled: boolean;
    approvalStatus: 'approved' | 'pending' | 'suspended' | 'terminated';
    applicantType: 'individual' | 'corporate';
    externalAffiliateId: string;
    restrictionsNote: string;
    disclosure: string;
    riskWarning: string;
    publicRedirectPath: string | null;
    preservedExistingWebsiteUrl: string | null;
    updatedAt: string | null;
  } | null;
}

function safeHttpHref(url: string | null | undefined): string | null {
  const trimmed = (url || '').trim();
  return /^https?:\/\//i.test(trimmed) ? trimmed : null;
}

function parseJsonSafe<T>(raw: string | undefined | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function eligibilityTone(status: string): string {
  if (status === 'confirmed_accepted') return 'text-[#146C43] bg-[#F0FDF4] border-[#BBF7D0]';
  if (status === 'accepted_with_conditions') return 'text-[#9A5B13] bg-[#FFFBEB] border-[#FDE68A]';
  if (status === 'confirmed_unavailable' || status === 'restricted') return 'text-[#B42318] bg-[#FEF2F2] border-[#FECACA]';
  return 'text-[#475569] bg-[#F8FAFC] border-[#E2E8F0]';
}

export function PartnershipBrokerDetail({
  brokerId,
  adminToken,
  adminRole,
  initialSubView,
  initialJurisdictionId,
  onBack,
  onNotify,
  onOpenEvidenceProposals,
}: Props) {
  const [dossier, setDossier] = useState<DossierResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [subView, setSubView] = useState<BrokerDossierSubView>(initialSubView || 'overview');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (initialSubView) {
      setSubView(initialSubView);
    }
  }, [initialSubView, brokerId]);

  // Simplified direct partnership status state
  const [targetSimpleStatus, setTargetSimpleStatus] = useState<SimplePartnershipStatus>('not_applied');
  const [transitionPartnershipId, setTransitionPartnershipId] = useState<string>('');
  const [applicationDateDraft, setApplicationDateDraft] = useState<{ relationshipId: number; value: string } | null>(null);
  const [expectedResponseDate, setExpectedResponseDate] = useState('');
  const [confirmationReference, setConfirmationReference] = useState('');
  const [nextAction, setNextAction] = useState('');
  const [transitionNotes, setTransitionNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // New relationship form state
  const [showAddRel, setShowAddRel] = useState(false);
  const [relForm, setRelForm] = useState({
    relationship_name: '',
    applicant_type: 'corporate' as 'individual' | 'corporate',
    applicant_identity: 'Topquest Limited',
    provenance: 'owner_supplied' as 'owner_supplied' | 'ymg_application' | 'verified_official' | 'network_registration',
    is_existing_relationship: true,
    external_affiliate_id: '',
    commercial_model: 'unconfirmed',
    negotiated_terms_summary: '',
    notes: '',
    allowSeparateArrangement: false,
  });

  // Evidence form state
  const [showAddEvidence, setShowAddEvidence] = useState(false);
  const [evForm, setEvForm] = useState({
    source_type: 'official_affiliate_page',
    source_url: 'https://',
    source_title: '',
    verified_fact: '',
    confidence: 'high',
    status: 'verified',
  });
  const [editingEvidenceId, setEditingEvidenceId] = useState<number | null>(null);
  const [editEvForm, setEditEvForm] = useState({
    source_type: 'official_affiliate_page',
    source_url: '',
    source_title: '',
    verified_fact: '',
    confidence: 'high',
    status: 'verified',
  });

  // Phase 4B assisted application workflow & prep selectors
  const [showApplyModal, setShowApplyModal] = useState(false);
  const [prepProfileType, setPrepProfileType] = useState<'' | 'corporate' | 'individual'>('');
  const [prepAddressType, setPrepAddressType] = useState<'' | AddressType>('');
  const [prepTrack, setPrepTrack] = useState<'' | 'affiliate' | 'shared_network' | 'ib'>('');

  // Intelligence edit form state
  const [editForm, setEditForm] = useState<Record<string, any>>({});

  // Simplified owner-controlled affiliate link state
  const [affForm, setAffForm] = useState({
    applicantType: 'corporate' as 'individual' | 'corporate',
    approvalStatus: 'pending' as 'approved' | 'pending' | 'suspended' | 'terminated',
    referralUrl: '',
    enabled: false,
    externalAffiliateId: '',
    restrictionsNote: '',
  });
  const [savingLink, setSavingLink] = useState(false);

  // Phase 4B.6: Safe administrative record (correspondence, contacts, notes, follow-up, verified approval)
  const [editingAdminRecord, setEditingAdminRecord] = useState(false);
  const [savingAdminRecord, setSavingAdminRecord] = useState(false);
  const [adminRecordForm, setAdminRecordForm] = useState({
    partnership_approval_status: 'pending' as PartnershipAdminRecord['partnership_approval_status'],
    verification_status: 'not_started' as PartnershipAdminRecord['verification_status'],
    submission_date: '',
    application_reference: '',
    follow_up_date: '',
    manager_name: '',
    manager_email: '',
    manager_contact_notes: '',
    broker_response_summary: '',
    outstanding_actions: '',
    contractual_requirements: '',
    api_integration_notes: '',
    notes: '',
  });

  const loadDossier = useCallback(
    async (overrides?: {
      profileType?: '' | 'corporate' | 'individual';
      addressType?: '' | AddressType;
      programmeTrack?: '' | 'affiliate' | 'shared_network' | 'ib';
    }) => {
      setLoading(true);
      try {
        const effProfile = overrides?.profileType !== undefined ? overrides.profileType : prepProfileType;
        const effAddress = overrides?.addressType !== undefined ? overrides.addressType : prepAddressType;
        const effTrack = overrides?.programmeTrack !== undefined ? overrides.programmeTrack : prepTrack;
        const params = new URLSearchParams();
        if (effProfile) params.set('profileType', effProfile);
        if (effAddress) params.set('addressType', effAddress);
        if (effTrack) params.set('programmeTrack', effTrack);
        const queryStr = params.toString() ? `?${params.toString()}` : '';
        const data = await apiGet<DossierResponse>(`/api/admin/partnerships/brokers/${brokerId}${queryStr}`, adminToken);
        setDossier(data);
        setApplicationDateDraft(null);
        setTargetSimpleStatus(
          data.simpleStatus || mapLifecycleToSimpleStatus(data.intelligence.lifecycle_state, data.hasLivePublicLink)
        );
        setExpectedResponseDate(data.intelligence.follow_up_date || '');
        setNextAction(data.intelligence.recommended_next_action || '');
        if (data.affiliateLink) {
          setAffForm({
            applicantType: data.affiliateLink.applicantType || 'corporate',
            approvalStatus: data.affiliateLink.approvalStatus || 'pending',
            referralUrl: data.affiliateLink.referralUrl || '',
            enabled: Boolean(data.affiliateLink.enabled),
            externalAffiliateId: data.affiliateLink.externalAffiliateId || '',
            restrictionsNote: data.affiliateLink.restrictionsNote || '',
          });
        }
        if (data.adminRecord) {
          setAdminRecordForm({
            partnership_approval_status: data.adminRecord.partnership_approval_status || 'pending',
            verification_status: data.adminRecord.verification_status || 'not_started',
            submission_date: data.adminRecord.submission_date || '',
            application_reference: data.adminRecord.application_reference || '',
            follow_up_date: data.adminRecord.follow_up_date || '',
            manager_name: data.adminRecord.manager_name || '',
            manager_email: data.adminRecord.manager_email || '',
            manager_contact_notes: data.adminRecord.manager_contact_notes || '',
            broker_response_summary: data.adminRecord.broker_response_summary || '',
            outstanding_actions: data.adminRecord.outstanding_actions || '',
            contractual_requirements: data.adminRecord.contractual_requirements || '',
            api_integration_notes: data.adminRecord.api_integration_notes || '',
            notes: data.adminRecord.notes || '',
          });
        }
        setEditForm({
          has_affiliate_programme: data.intelligence.has_affiliate_programme,
          programme_name: data.intelligence.programme_name,
          programme_type: data.intelligence.programme_type || 'direct_portal',
          affiliate_network_id: data.intelligence.affiliate_network_id ? String(data.intelligence.affiliate_network_id) : '',
          tracking_platform_name: data.intelligence.tracking_platform_name || '',
          ib_programme_url: data.intelligence.ib_programme_url || '',
          ib_accepts_publishers: data.intelligence.ib_accepts_publishers || 'research_pending',
          affiliate_registration_url: data.intelligence.affiliate_registration_url,
          partner_portal_url: data.intelligence.partner_portal_url,
          terms_url: data.intelligence.terms_url,
          contact_email: data.intelligence.contact_email,
          corporate_eligibility_status: data.intelligence.corporate_eligibility_status,
          topquest_eligibility_assessment: data.intelligence.topquest_eligibility_assessment,
          individual_eligibility_status: data.intelligence.individual_eligibility_status,
          preferred_applicant_type: data.intelligence.preferred_applicant_type,
          priority_override: data.intelligence.priority_override || '',
          advertised_commission_summary: data.intelligence.advertised_commission_summary,
          recommended_next_action: data.intelligence.recommended_next_action,
          follow_up_date: data.intelligence.follow_up_date || '',
          research_limitations: data.intelligence.research_limitations,
        });
      } catch (err: any) {
        onNotify('err', err?.message || 'Failed to load broker partnership dossier.');
      } finally {
        setLoading(false);
      }
    },
    [brokerId, adminToken, onNotify, prepProfileType, prepAddressType, prepTrack]
  );

  useEffect(() => {
    loadDossier();
  }, [loadDossier]);

  const handleSaveAdminRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingAdminRecord(true);
    try {
      await apiSend(
        `/api/admin/partnerships/brokers/${brokerId}/admin-record`,
        'PATCH',
        {
          partnershipId: dossier?.adminRecord?.partnership_id || undefined,
          partnership_approval_status: adminRecordForm.partnership_approval_status,
          verification_status: adminRecordForm.verification_status,
          submission_date: adminRecordForm.submission_date.trim() || null,
          application_reference: adminRecordForm.application_reference.trim(),
          follow_up_date: adminRecordForm.follow_up_date.trim() || null,
          manager_name: adminRecordForm.manager_name.trim(),
          manager_email: adminRecordForm.manager_email.trim(),
          manager_contact_notes: adminRecordForm.manager_contact_notes.trim(),
          broker_response_summary: adminRecordForm.broker_response_summary.trim(),
          outstanding_actions: adminRecordForm.outstanding_actions.trim(),
          contractual_requirements: adminRecordForm.contractual_requirements.trim(),
          api_integration_notes: adminRecordForm.api_integration_notes.trim(),
          notes: adminRecordForm.notes.trim(),
        },
        adminToken
      );
      setEditingAdminRecord(false);
      onNotify(
        'ok',
        'Partnership administrative record saved. Active lifecycle status and affiliate links were preserved untouched.'
      );
      await loadDossier();
    } catch (err: any) {
      onNotify('err', err?.message || 'Failed to update partnership administrative record.');
    } finally {
      setSavingAdminRecord(false);
    }
  };

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
    } catch {
      onNotify('err', 'Clipboard write failed — copy manually from the field.');
    }
  };

  const downloadWorksheet = () => {
    if (!dossier || !dossier.applicationPackage) return;
    const pkg = dossier.applicationPackage;
    const lines = [
      `YOUR MARKET GATEWAY — PRIVATE APPLICATION PREPARATION WORKSHEET`,
      `Generated: ${pkg.generatedAt}`,
      `Broker: ${pkg.brokerName} (${pkg.brokerSlug})`,
      `Programme: ${pkg.programmeName} (${pkg.programmeTypeLabel})`,
      `Selected Track: ${pkg.selectedProgrammeTrack.toUpperCase()}`,
      `Official Registration URL: ${pkg.officialRegistrationUrl || 'Direct confirmation required'}`,
      `Selected Applicant Profile: ${pkg.selectedApplicantType.toUpperCase()} (${pkg.selectedProfileSummary.profileName})`,
      `Recommended Structure: ${pkg.recommendedApplicantType.toUpperCase()}`,
      `Selected Business Address (${pkg.selectedAddressLabel}): ${pkg.selectedAddressValue || '[Owner input required]'}`,
      ...(pkg.savedAddresses.registered ? [`  - Registered Office: ${pkg.savedAddresses.registered}`] : []),
      ...(pkg.savedAddresses.correspondence ? [`  - Correspondence: ${pkg.savedAddresses.correspondence}`] : []),
      ...(pkg.savedAddresses.courier ? [`  - Courier / Delivery: ${pkg.savedAddresses.courier}`] : []),
      ...(pkg.reusableNetworkAccount
        ? [
            `Reusable Network Account: ${pkg.reusableNetworkAccount.networkName} / ${pkg.reusableNetworkAccount.accountName} (${pkg.reusableNetworkAccount.accountStatus}) — ${pkg.reusableNetworkAccount.reusabilityNotes}`,
          ]
        : []),
      `Duplicate Registration Guard: ${pkg.duplicateRegistrationBlocked ? 'BLOCKED — EXISTING RELATIONSHIP PRESENT' : 'Clear'}`,
      ``,
      `--- SUGGESTED FORM FIELDS ---`,
      ...pkg.suggestedFormFields.map((f) => `${f.label}: ${f.suggestedValue}`),
      ``,
      `--- MISSING INFORMATION CHECKLIST ---`,
      ...(pkg.missingInformationChecklist.length ? pkg.missingInformationChecklist.map((m) => `- ${m}`) : ['- None']),
      ``,
      `--- REQUIRED KYC/KYB DOCUMENTS ---`,
      ...pkg.requiredDocumentsChecklist.map((d) => `- ${d}`),
      ``,
      `--- BROKER-SPECIFIC ENQUIRY EMAIL ---`,
      `To: ${pkg.enquiryEmailDraft.recipientHint}`,
      `Subject: ${pkg.enquiryEmailDraft.subject}`,
      ``,
      pkg.enquiryEmailDraft.body,
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ymg-application-prep-${pkg.brokerSlug}-${pkg.selectedApplicantType}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const downloadPortableJson = () => {
    if (!dossier || !dossier.applicationPackage) return;
    const pkg = dossier.applicationPackage;
    const blob = new Blob([JSON.stringify(pkg.portableAssistantPackage, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ymg-assisted-application-${pkg.brokerSlug}-${pkg.selectedApplicantType}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const dateRelationship = resolveApplicationDateRelationship(
    dossier?.relationships ?? [],
    transitionPartnershipId ? Number(transitionPartnershipId) : null
  );
  const savedApplicationDate = dateRelationship?.submission_date || '';
  const applicationDate = applicationDateDraft?.relationshipId === dateRelationship?.id && applicationDateDraft
    ? applicationDateDraft.value
    : savedApplicationDate;

  const handleTransition = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetSimpleStatus) return;
    setSubmitting(true);
    try {
      const res = await apiSend<{ simpleStatusLabel?: string }>(
        `/api/admin/partnerships/brokers/${brokerId}/transition`,
        'POST',
        {
          simpleStatus: targetSimpleStatus,
          partnershipId: transitionPartnershipId ? Number(transitionPartnershipId) : null,
          // Do not resend unchanged dates or erase an existing date with an empty input.
          applicationDate: applicationDate && applicationDate !== savedApplicationDate ? applicationDate : undefined,
          expectedResponseDate,
          confirmationReference,
          nextAction,
          notes: transitionNotes,
        },
        adminToken
      );
      onNotify('ok', `Partnership status updated to ${res.simpleStatusLabel || SIMPLE_STATUS_LABELS[targetSimpleStatus]}.`);
      setApplicationDateDraft(null);
      setConfirmationReference('');
      setTransitionNotes('');
      await loadDossier();
    } catch (err: any) {
      onNotify('err', err?.message || 'Status update rejected.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateRelationship = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await apiSend('/api/admin/partnerships/relationships', 'POST', { broker_id: brokerId, ...relForm }, adminToken);
      onNotify('ok', 'Partnership relationship recorded with full audit trail.');
      setShowAddRel(false);
      setRelForm({
        relationship_name: '',
        applicant_type: 'corporate',
        applicant_identity: 'Topquest Limited',
        provenance: 'owner_supplied',
        is_existing_relationship: true,
        external_affiliate_id: '',
        commercial_model: 'unconfirmed',
        negotiated_terms_summary: '',
        notes: '',
        allowSeparateArrangement: false,
      });
      await loadDossier();
    } catch (err: any) {
      onNotify('err', err?.message || 'Could not record partnership relationship.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateEvidence = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await apiSend('/api/admin/partnerships/evidence', 'POST', { broker_id: brokerId, ...evForm }, adminToken);
      onNotify('ok', 'Partnership evidence record added.');
      setShowAddEvidence(false);
      setEvForm({
        source_type: 'official_affiliate_page',
        source_url: 'https://',
        source_title: '',
        verified_fact: '',
        confidence: 'high',
        status: 'verified',
      });
      await loadDossier();
    } catch (err: any) {
      onNotify('err', err?.message || 'Failed to add evidence.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveEvidenceEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEvidenceId) return;
    setSubmitting(true);
    try {
      await apiSend(`/api/admin/partnerships/evidence/${editingEvidenceId}`, 'PATCH', editEvForm, adminToken);
      onNotify('ok', 'Partnership evidence record updated.');
      setEditingEvidenceId(null);
      await loadDossier();
    } catch (err: any) {
      onNotify('err', err?.message || 'Failed to update evidence record.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveIntel = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const payload = {
        ...editForm,
        affiliate_network_id: editForm.affiliate_network_id ? Number(editForm.affiliate_network_id) : null,
        priority_override: editForm.priority_override || null,
        follow_up_date: editForm.follow_up_date || null,
      };
      await apiSend(`/api/admin/partnerships/brokers/${brokerId}`, 'PATCH', payload, adminToken);
      onNotify('ok', 'Affiliate intelligence updated and priority recalculated.');
      await loadDossier();
    } catch (err: any) {
      onNotify('err', err?.message || 'Failed to save affiliate intelligence.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveAffiliateLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingLink(true);
    try {
      const res = await apiSend<{
        ok: boolean;
        affiliateLink: { enabled: boolean; publicRedirectPath: string | null };
      }>(
        `/api/admin/partnerships/brokers/${brokerId}/affiliate-link`,
        'PUT',
        affForm,
        adminToken
      );
      onNotify(
        'ok',
        res.affiliateLink?.enabled
          ? `Affiliate link saved and LIVE on the public website (${res.affiliateLink.publicRedirectPath}).`
          : 'Affiliate link saved (currently disabled on the public website).'
      );
      await loadDossier();
    } catch (err: any) {
      onNotify('err', err?.message || 'Could not save affiliate link.');
    } finally {
      setSavingLink(false);
    }
  };

  const handleToggleAffiliateLink = async (nextEnabled: boolean) => {
    setSavingLink(true);
    try {
      await apiSend(
        `/api/admin/partnerships/brokers/${brokerId}/affiliate-link/toggle`,
        'POST',
        { enabled: nextEnabled },
        adminToken
      );
      onNotify(
        'ok',
        nextEnabled
          ? 'Affiliate link reactivated and LIVE on the public website.'
          : 'Affiliate link suspended and immediately removed from public partner links.'
      );
      await loadDossier();
    } catch (err: any) {
      onNotify('err', err?.message || 'Could not toggle affiliate link.');
    } finally {
      setSavingLink(false);
    }
  };

  if (loading || !dossier) {
    return (
      <div className="bg-white border border-[#E6E2DA] p-8 text-sm text-[#5B6472]">
        Loading broker partnership dossier...
      </div>
    );
  }

  const { broker, intelligence: intel, applicationPackage: pkg, relationships, entities, evidence, lifecycleEvents, network } = dossier;
  const flex = parseJsonSafe<Partial<PartnershipFlexibility>>(intel.partnership_flexibility_json, {});
  const models = parseJsonSafe<string[]>(intel.commercial_models_json, ['unconfirmed']);
  const paymentMethods = parseJsonSafe<string[]>(intel.payment_methods_json, []);
  const individualReq = parseJsonSafe<Record<string, string>>(intel.individual_requirements_json, {});
  const corporateReq = parseJsonSafe<Record<string, string>>(intel.corporate_requirements_json, {});
  const effectivePriority = (intel.priority_override || intel.priority_tier) as PriorityTier;

  return (
    <div className="space-y-6">
      {/* Top Bar */}
      <div className="bg-white border border-[#D7D2C8] p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-4">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 border border-[#D7D2C8] px-3 py-1.5 text-xs font-mono text-[#0F1B2D] hover:bg-[#F3F1EC] cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Directory
            </button>
            <div>
              <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#5B6472]">
                Private Partnership Dossier · {broker.slug}
              </p>
              <h2 className="font-serif text-2xl text-[#0F1B2D]">{broker.name}</h2>
              <p className="text-xs text-[#4A5568] mt-0.5">
                {intel.programme_name || 'Partner programme pending research'}
                {network ? ` · Network: ${network.name}` : ' · Direct broker relationship'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs font-mono">
            {pkg && ['super_admin', 'commercial', 'compliance'].includes(adminRole) && (
              <button
                type="button"
                onClick={() => setShowApplyModal(true)}
                className="inline-flex items-center gap-1.5 bg-[#C4A269] text-[#0F1B2D] font-semibold px-4 py-2.5 hover:bg-[#b59258] transition-colors cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" /> Apply for Partnership
              </button>
            )}
            <div className="border border-[#E6E2DA] bg-[#F8F7F3] px-3 py-2 text-right">
              <p className="text-[10px] uppercase text-[#5B6472]">Priority Score</p>
              <p className="text-sm font-semibold text-[#0F1B2D] tabular-nums">
                {intel.priority_score}/100 · {effectivePriority.replace('_', ' ').toUpperCase()}
              </p>
            </div>
            <div className="border border-[#D7D2C8] bg-[#0F1B2D] text-white px-3 py-2">
              <p className="text-[10px] uppercase text-[#C4A269]">Affiliate Publication</p>
              <p className="text-xs font-semibold">
                {dossier.affiliateLink?.enabled
                  ? 'LIVE PARTNER LINK'
                  : dossier.affiliateLink?.preservedExistingWebsiteUrl
                    ? 'PRESERVED EXISTING LINK'
                    : 'OWNER CONTROLLED (OFF)'}
              </p>
            </div>
          </div>
        </div>

        {showApplyModal && pkg && (
          <ApplyPartnershipModal
            brokerId={brokerId}
            brokerName={broker.name}
            adminToken={adminToken}
            initialPackage={pkg}
            onClose={() => setShowApplyModal(false)}
            onRecorded={() => loadDossier()}
            onNotify={onNotify}
          />
        )}

        {/* Duplicate Protection Alert */}
        {pkg?.duplicateRegistrationBlocked && (
          <div className="mt-4 bg-[#FFFBEB] border border-[#F59E0B] p-3.5 flex items-start gap-3 text-xs text-[#78350F]">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-[#B45309]" />
            <div>
              <p className="font-semibold text-[#92400E]">
                Existing Owner-Supplied Relationship Recorded — Duplicate Registration Guard Active
              </p>
              <p className="mt-0.5 leading-relaxed">
                Do not submit a duplicate affiliate registration for {broker.name}. Clarify account status, adding{' '}
                <span className="font-mono">yourmarketgateway.com</span> as a tracked campaign, and corporate conversion/coexistence options using the tailored enquiry email in the Application Prep tab.
              </p>
            </div>
          </div>
        )}

        {/* Sub-view tabs */}
        <div className="mt-5 pt-4 border-t border-[#EEEAE2] flex flex-wrap gap-2">
          {(
            [
              { id: 'overview', label: 'Intelligence & Eligibility Matrix', show: true },
              { id: 'jurisdictions', label: 'Jurisdiction Eligibility', show: true },
              { id: 'application', label: 'Application Prep & Enquiry Email', show: Boolean(pkg) },
              { id: 'lifecycle', label: `Status & Audit (${lifecycleEvents.length})`, show: true },
              { id: 'edit', label: 'Update Research Record', show: true },
            ] as const
          )
            .filter((t) => t.show)
            .map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubView(t.id)}
                className={`px-3.5 py-2 text-xs font-mono transition-colors cursor-pointer border ${
                  subView === t.id
                    ? 'bg-[#0F1B2D] text-white border-[#0F1B2D]'
                    : 'bg-white text-[#2C3545] border-[#D7D2C8] hover:bg-[#F8F7F3]'
                }`}
              >
                {t.label}
              </button>
            ))}
        </div>
      </div>

      {/* SUBVIEW: JURISDICTION ELIGIBILITY (Phase 4B.7) */}
      {subView === 'jurisdictions' && (
        <BrokerJurisdictionEligibilityTab
          brokerId={brokerId}
          brokerName={broker.name}
          adminToken={adminToken}
          adminRole={adminRole}
          initialJurisdictionId={initialJurisdictionId ?? null}
          onNotify={onNotify}
          onOpenEvidenceProposals={onOpenEvidenceProposals}
        />
      )}

      {/* SUBVIEW 1: INTELLIGENCE & ELIGIBILITY MATRIX */}
      {subView === 'overview' && (
        <div className="space-y-6">
          {/* Simplified Owner-Controlled Affiliate Link & Live Publication Panel */}
          {dossier.affiliateLink && ['super_admin', 'commercial', 'compliance'].includes(adminRole) && (
            <div className="bg-white border-2 border-[#0F1B2D] p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] font-mono uppercase tracking-[0.12em] text-[#C4A269]">
                    Direct Owner Control · Immediate Public Website Reflection
                  </p>
                  <h3 className="font-serif text-xl text-[#0F1B2D] flex items-center gap-2">
                    <Link2 className="w-4 h-4 text-[#0F1B2D]" />
                    <span>Affiliate Link &amp; Publication Control</span>
                  </h3>
                  <p className="text-xs text-[#4A5568] mt-0.5">
                    Enter or update an approved broker affiliate URL and enable publication here. Changes reflect on the public website immediately — no code edit, GitHub push, or Cloudflare redeploy required. Restricted jurisdictions remain automatically protected.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {dossier.affiliateLink.enabled ? (
                    <span className="inline-flex items-center gap-1.5 border border-[#BBF7D0] bg-[#F0FDF4] text-[#146C43] px-3 py-1 text-xs font-mono font-semibold">
                      <ShieldCheck className="w-3.5 h-3.5" /> LIVE ON WEBSITE
                    </span>
                  ) : dossier.affiliateLink.preservedExistingWebsiteUrl ? (
                    <span className="inline-flex items-center gap-1.5 border border-[#FDE68A] bg-[#FFFBEB] text-[#92400E] px-3 py-1 text-xs font-mono font-semibold">
                      PRESERVED EXISTING LINK LIVE
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 border border-[#CBD5E1] bg-[#F8FAFC] text-[#475569] px-3 py-1 text-xs font-mono">
                      NOT PUBLISHED
                    </span>
                  )}
                </div>
              </div>

              {dossier.affiliateLink.preservedExistingWebsiteUrl && (
                <div className="bg-[#FAF9F5] border border-[#C4A269] p-3 text-xs text-[#2C3545] flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold text-[#0F1B2D]">
                      Preserved Owner Affiliate Link Active on Public Profile
                    </p>
                    <p className="text-[11px] text-[#4A5568] mt-0.5 break-all">
                      Current public URL:{' '}
                      <span className="font-mono text-[#0F1B2D]">{dossier.affiliateLink.preservedExistingWebsiteUrl}</span>
                      {' '}— preserved untouched. You only need to save a link below if you want to route through a new managed URL.
                    </p>
                  </div>
                </div>
              )}

              {['super_admin', 'commercial'].includes(adminRole) ? (
                <form onSubmit={handleSaveAffiliateLink} className="space-y-4 text-xs">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div>
                      <label className="block font-mono text-[11px] text-[#5B6472] mb-1">
                        Partnership Type
                      </label>
                      <select
                        value={affForm.applicantType}
                        onChange={(e) =>
                          setAffForm({ ...affForm, applicantType: e.target.value as 'individual' | 'corporate' })
                        }
                        className="w-full border border-[#D7D2C8] bg-white px-2.5 py-2"
                      >
                        <option value="corporate">Corporate (Topquest Limited)</option>
                        <option value="individual">Individual</option>
                      </select>
                    </div>

                    <div>
                      <label className="block font-mono text-[11px] text-[#5B6472] mb-1">
                        Partnership Approval Status
                      </label>
                      <select
                        value={affForm.approvalStatus}
                        onChange={(e) => {
                          const nextStatus = e.target.value as 'approved' | 'pending' | 'suspended' | 'terminated';
                          setAffForm({
                            ...affForm,
                            approvalStatus: nextStatus,
                            enabled: nextStatus === 'approved' ? affForm.enabled : false,
                          });
                        }}
                        className="w-full border border-[#D7D2C8] bg-white px-2.5 py-2"
                      >
                        <option value="approved">Approved (Ready to Publish)</option>
                        <option value="pending">Pending Broker Approval</option>
                        <option value="suspended">Suspended (Paused)</option>
                        <option value="terminated">Terminated</option>
                      </select>
                    </div>

                    <div>
                      <label className="block font-mono text-[11px] text-[#5B6472] mb-1">
                        External Affiliate / IB ID (Optional)
                      </label>
                      <input
                        value={affForm.externalAffiliateId}
                        onChange={(e) => setAffForm({ ...affForm, externalAffiliateId: e.target.value })}
                        placeholder="e.g. partner-id-12345"
                        className="w-full border border-[#D7D2C8] bg-white px-2.5 py-2"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div className="md:col-span-2">
                      <label className="block font-mono text-[11px] text-[#5B6472] mb-1">
                        Affiliate / Partner Referral URL (https://...) *
                      </label>
                      <input
                        type="url"
                        required
                        value={affForm.referralUrl}
                        onChange={(e) => setAffForm({ ...affForm, referralUrl: e.target.value })}
                        placeholder="https://broker-partner-tracking-url.example/?ref=..."
                        className="w-full border border-[#D7D2C8] bg-white px-2.5 py-2 font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label className="block font-mono text-[11px] text-[#5B6472] mb-1">
                        Restrictions / Notes (Optional)
                      </label>
                      <input
                        value={affForm.restrictionsNote}
                        onChange={(e) => setAffForm({ ...affForm, restrictionsNote: e.target.value })}
                        placeholder="e.g. UK/EU CFD risk warning required"
                        className="w-full border border-[#D7D2C8] bg-white px-2.5 py-2"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-[#EEEAE2]">
                    <label className="inline-flex items-center gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={affForm.enabled}
                        disabled={affForm.approvalStatus !== 'approved'}
                        onChange={(e) => setAffForm({ ...affForm, enabled: e.target.checked })}
                        className="w-4 h-4 accent-[#0F1B2D]"
                      />
                      <span className="font-medium text-[#0F1B2D]">
                        Enable live on public website immediately
                        {affForm.approvalStatus !== 'approved' && (
                          <span className="text-[#9A5B13] font-normal ml-1.5">
                            (Set Approval Status to Approved first)
                          </span>
                        )}
                      </span>
                    </label>

                    <div className="flex flex-wrap items-center gap-2">
                      {dossier.affiliateLink.referralCode && (
                        <button
                          type="button"
                          disabled={savingLink}
                          onClick={() => handleToggleAffiliateLink(!dossier.affiliateLink!.enabled)}
                          className={`inline-flex items-center gap-1.5 px-3 py-2 font-mono text-xs border cursor-pointer disabled:opacity-60 ${
                            dossier.affiliateLink.enabled
                              ? 'border-[#F5C2C7] bg-[#FEF2F2] text-[#B42318] hover:bg-[#FEE2E2]'
                              : 'border-[#BBF7D0] bg-[#F0FDF4] text-[#146C43] hover:bg-[#DCFCE7]'
                          }`}
                        >
                          {dossier.affiliateLink.enabled ? (
                            <>
                              <PauseCircle className="w-3.5 h-3.5" /> Suspend Link
                            </>
                          ) : (
                            <>
                              <PlayCircle className="w-3.5 h-3.5" /> Reactivate Link
                            </>
                          )}
                        </button>
                      )}
                      <button
                        type="submit"
                        disabled={savingLink}
                        className="bg-[#0F1B2D] text-white px-4 py-2 font-mono text-xs hover:bg-[#1A4B84] cursor-pointer disabled:opacity-60"
                      >
                        {savingLink ? 'Saving...' : 'Save Affiliate Link'}
                      </button>
                    </div>
                  </div>

                  {dossier.affiliateLink.publicRedirectPath && (
                    <div className="bg-[#F8F7F3] border border-[#E6E2DA] px-3 py-2 text-[11px] font-mono text-[#4A5568] flex flex-wrap items-center justify-between gap-2">
                      <span>
                        Public Redirect Endpoint:{' '}
                        <strong className="text-[#0F1B2D]">{dossier.affiliateLink.publicRedirectPath}</strong>
                      </span>
                      <a
                        href={`/brokers/${broker.slug}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[#1A4B84] hover:underline"
                      >
                        <ExternalLink className="w-3 h-3" /> Preview Public Broker Page
                      </a>
                    </div>
                  )}
                </form>
              ) : (
                <div className="text-xs text-[#4A5568] bg-[#F8F7F3] border border-[#E6E2DA] p-3">
                  Read-only compliance view. Status: <strong>{dossier.affiliateLink.approvalStatus}</strong> · Enabled:{' '}
                  <strong>{dossier.affiliateLink.enabled ? 'Yes' : 'No'}</strong>
                  {dossier.affiliateLink.referralUrl ? ` · URL: ${dossier.affiliateLink.referralUrl}` : ''}
                </div>
              )}
            </div>
          )}

          {/* Quick Links & Commercial Snapshot */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-white border border-[#E6E2DA] p-4 space-y-2">
              <p className="text-[11px] font-mono uppercase text-[#5B6472]">Official Portals & Contacts</p>
              <div className="space-y-1.5 text-xs">
                {safeHttpHref(intel.affiliate_registration_url) ? (
                  <a
                    href={safeHttpHref(intel.affiliate_registration_url)!}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1.5 text-[#1A4B84] hover:underline break-all"
                  >
                    <ExternalLink className="w-3.5 h-3.5 shrink-0" /> Registration Page
                  </a>
                ) : (
                  <p className="text-[#5B6472]">No public registration portal verified</p>
                )}
                {safeHttpHref(intel.partner_portal_url) && (
                  <a
                    href={safeHttpHref(intel.partner_portal_url)!}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1.5 text-[#1A4B84] hover:underline break-all"
                  >
                    <ExternalLink className="w-3.5 h-3.5 shrink-0" /> Partner Portal
                  </a>
                )}
                {safeHttpHref(intel.terms_url) && (
                  <a
                    href={safeHttpHref(intel.terms_url)!}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1.5 text-[#1A4B84] hover:underline break-all"
                  >
                    <ExternalLink className="w-3.5 h-3.5 shrink-0" /> Partner Terms
                  </a>
                )}
                <p className="text-[#2C3545] pt-1">
                  <span className="font-mono text-[#5B6472]">Contact: </span>
                  {intel.contact_email || intel.partnership_department_contact || 'Direct confirmation required'}
                </p>
                {intel.tracking_platform_name && (
                  <p className="text-[#2C3545]">
                    <span className="font-mono text-[#5B6472]">Tracking: </span>
                    {intel.tracking_platform_name}
                  </p>
                )}
              </div>
            </div>

            <div className="bg-white border border-[#E6E2DA] p-4 space-y-2">
              <p className="text-[11px] font-mono uppercase text-[#5B6472]">Indicative Commercial Terms</p>
              <p className="text-xs font-mono text-[#0F1B2D]">Models: {models.join(', ').toUpperCase()}</p>
              <p className="text-xs text-[#2C3545] leading-relaxed">{intel.advertised_commission_summary}</p>
              <p className="text-[11px] text-[#5B6472]">
                Payouts: {intel.payment_frequency} · Min: {intel.min_payout_threshold}
                {paymentMethods.length > 0 ? ` · Methods: ${paymentMethods.join(', ')}` : ''}
              </p>
              <p className="text-[11px] text-[#9A5B13]">
                Public figures are indicative only — not guaranteed income.
              </p>
            </div>

            <div className="bg-white border border-[#E6E2DA] p-4 space-y-2">
              <p className="text-[11px] font-mono uppercase text-[#5B6472]">Partnership Status &amp; Next Action</p>
              <p className="text-xs font-semibold text-[#0F1B2D]">
                {dossier.simpleStatusLabel || formatSimpleStatusLabel(intel.lifecycle_state, dossier.hasLivePublicLink)}
              </p>
              <p className="text-xs text-[#2C3545] leading-relaxed">{intel.recommended_next_action}</p>
              <p className="text-[11px] text-[#5B6472] pt-1">
                Priority rationale: {intel.priority_explanation}
              </p>
            </div>
          </div>

          {/* Individual vs Corporate Eligibility Matrix */}
          <div className="bg-white border border-[#E6E2DA] p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div>
                <h3 className="font-serif text-lg text-[#0F1B2D]">
                  Individual vs Corporate Partnership Eligibility (Topquest Limited Preferred)
                </h3>
                <p className="text-xs text-[#5B6472]">
                  Recommended structure: <strong className="text-[#0F1B2D]">{intel.preferred_applicant_type.replace('_', ' ').toUpperCase()}</strong> — {intel.preferred_applicant_reasoning}
                </p>
              </div>
              {intel.financial_promotion_compliance_flag === 1 && (
                <span className="inline-flex items-center gap-1.5 border border-[#F5C2C7] bg-[#FEF2F2] text-[#B42318] px-2.5 py-1 text-[11px] font-mono">
                  <AlertTriangle className="w-3.5 h-3.5" /> UK FSMA s.21 / FCA Compliance Flag
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="border border-[#D7D2C8] bg-[#FAF9F5] p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-mono font-semibold uppercase text-[#0F1B2D]">
                    Corporate (Topquest Limited, UK)
                  </p>
                  <span className={`px-2 py-0.5 text-[11px] font-mono border ${eligibilityTone(intel.corporate_eligibility_status)}`}>
                    {ELIGIBILITY_LABELS[intel.corporate_eligibility_status]}
                  </span>
                </div>
                <p className="text-xs text-[#4A5568]">
                  Topquest Limited Assessment:{' '}
                  <strong className="text-[#0F1B2D]">{ELIGIBILITY_LABELS[intel.topquest_eligibility_assessment]}</strong> · UK Accepted:{' '}
                  <strong className="text-[#0F1B2D]">{ELIGIBILITY_LABELS[intel.corporate_uk_accepted]}</strong>
                </p>
                <dl className="text-xs space-y-1.5 pt-2 border-t border-[#E6E2DA]">
                  <div>
                    <dt className="font-mono text-[11px] text-[#5B6472]">Company & Director KYB</dt>
                    <dd className="text-[#2C3545]">{corporateReq.companyVerification || 'Certificate of Incorporation + Director/UBO KYC'}</dd>
                  </div>
                  <div>
                    <dt className="font-mono text-[11px] text-[#5B6472]">Corporate Banking & Tax</dt>
                    <dd className="text-[#2C3545]">{corporateReq.corporateBankRequirements || 'Corporate bank account matching legal entity name'}</dd>
                  </div>
                  <div>
                    <dt className="font-mono text-[11px] text-[#5B6472]">Website Ownership</dt>
                    <dd className="text-[#2C3545]">{corporateReq.websiteOwnershipVerification || 'Domain & content review during onboarding'}</dd>
                  </div>
                </dl>
              </div>

              <div className="border border-[#E6E2DA] bg-white p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-mono font-semibold uppercase text-[#0F1B2D]">
                    Individual Affiliate / Partner
                  </p>
                  <span className={`px-2 py-0.5 text-[11px] font-mono border ${eligibilityTone(intel.individual_eligibility_status)}`}>
                    {ELIGIBILITY_LABELS[intel.individual_eligibility_status]}
                  </span>
                </div>
                <p className="text-xs text-[#4A5568]">
                  UK Resident Individual Accepted:{' '}
                  <strong className="text-[#0F1B2D]">{ELIGIBILITY_LABELS[intel.individual_uk_accepted]}</strong>
                </p>
                <dl className="text-xs space-y-1.5 pt-2 border-t border-[#EEEAE2]">
                  <div>
                    <dt className="font-mono text-[11px] text-[#5B6472]">Identity Verification (KYC)</dt>
                    <dd className="text-[#2C3545]">{individualReq.identityVerification || 'Passport/ID + proof of residential address'}</dd>
                  </div>
                  <div>
                    <dt className="font-mono text-[11px] text-[#5B6472]">Payment & Tax</dt>
                    <dd className="text-[#2C3545]">{individualReq.paymentArrangements || 'Personal bank/e-wallet matching applicant name'}</dd>
                  </div>
                  <div>
                    <dt className="font-mono text-[11px] text-[#5B6472]">Commercial Website Notes</dt>
                    <dd className="text-[#2C3545]">{individualReq.commercialWebsiteRestrictions || 'Verify whether corporate websites require corporate partner agreement'}</dd>
                  </div>
                </dl>
              </div>
            </div>

            {/* Flexibility Matrix */}
            <div className="mt-4 pt-4 border-t border-[#EEEAE2]">
              <p className="text-[11px] font-mono uppercase text-[#5B6472] mb-2">Partnership Flexibility Matrix</p>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-[11px]">
                {(
                  [
                    ['Coexistence (Ind + Corp)', flex.coexistence],
                    ['Ind -> Corp Conversion', flex.individualToCorporateConversion],
                    ['Preserve Referrals', flex.preserveReferralsOnConversion],
                    ['Multi-Website Support', flex.multiWebsiteSupport],
                    ['Separate Tracking Links', flex.separateTrackingLinks],
                    ['Additional Campaigns', flex.additionalCampaigns],
                    ['Corp Custom Terms', flex.corporateDifferentTerms],
                    ['Sub-Affiliate Tiers', flex.subAffiliateSupported],
                    ['Multi-Entity Agreements', flex.multiEntitySeparateAgreements],
                    ['Jurisdiction Extension', flex.jurisdictionProductExtension],
                  ] as Array<[string, EligibilityStatus | undefined]>
                ).map(([label, val]) => (
                  <div key={label} className="border border-[#EEEAE2] p-2 bg-[#FCFBF9]">
                    <p className="text-[#5B6472] truncate">{label}</p>
                    <p className="font-mono text-[#0F1B2D] mt-0.5 truncate">
                      {val ? ELIGIBILITY_LABELS[val] : 'Direct confirmation required'}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Recorded Partnerships & Existing Relationships */}
          <div className="bg-white border border-[#E6E2DA] p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div>
                <h3 className="font-serif text-lg text-[#0F1B2D]">
                  Recorded Relationships ({relationships.length})
                </h3>
                <p className="text-xs text-[#5B6472]">
                  Supports multiple arrangements per broker (existing individual, corporate Topquest Limited, multi-entity, or network).
                </p>
              </div>
              {['super_admin', 'commercial', 'compliance'].includes(adminRole) && (
                <button
                  type="button"
                  onClick={() => setShowAddRel((v) => !v)}
                  className="inline-flex items-center gap-1.5 bg-[#0F1B2D] text-white px-3 py-1.5 text-xs font-mono hover:bg-[#1A4B84] cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Record Relationship
                </button>
              )}
            </div>

            {showAddRel && (
              <form onSubmit={handleCreateRelationship} className="mb-5 p-4 bg-[#FAF9F5] border border-[#D7D2C8] space-y-3 text-xs">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-mono text-[11px] text-[#5B6472] mb-1">Relationship Name *</label>
                    <input
                      required
                      value={relForm.relationship_name}
                      onChange={(e) => setRelForm({ ...relForm, relationship_name: e.target.value })}
                      placeholder={`e.g. ${broker.name} — Existing Partner Account`}
                      className="w-full border border-[#D7D2C8] bg-white px-2.5 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="block font-mono text-[11px] text-[#5B6472] mb-1">Applicant Type</label>
                    <select
                      value={relForm.applicant_type}
                      onChange={(e) => setRelForm({ ...relForm, applicant_type: e.target.value as 'individual' | 'corporate' })}
                      className="w-full border border-[#D7D2C8] bg-white px-2.5 py-1.5"
                    >
                      <option value="corporate">Corporate (Topquest Limited)</option>
                      <option value="individual">Individual</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-mono text-[11px] text-[#5B6472] mb-1">Applicant Identity *</label>
                    <input
                      required
                      value={relForm.applicant_identity}
                      onChange={(e) => setRelForm({ ...relForm, applicant_identity: e.target.value })}
                      className="w-full border border-[#D7D2C8] bg-white px-2.5 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="block font-mono text-[11px] text-[#5B6472] mb-1">External Affiliate / IB ID</label>
                    <input
                      value={relForm.external_affiliate_id}
                      onChange={(e) => setRelForm({ ...relForm, external_affiliate_id: e.target.value })}
                      placeholder="e.g. partner-id-12345"
                      className="w-full border border-[#D7D2C8] bg-white px-2.5 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="block font-mono text-[11px] text-[#5B6472] mb-1">Provenance</label>
                    <select
                      value={relForm.provenance}
                      onChange={(e) => setRelForm({ ...relForm, provenance: e.target.value as any })}
                      className="w-full border border-[#D7D2C8] bg-white px-2.5 py-1.5"
                    >
                      <option value="owner_supplied">Owner Supplied (Unverified)</option>
                      <option value="ymg_application">YMG New Application</option>
                      <option value="network_registration">Affiliate Network Registration</option>
                      <option value="verified_official">Verified Official</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-mono text-[11px] text-[#5B6472] mb-1">Commercial Model</label>
                    <select
                      value={relForm.commercial_model}
                      onChange={(e) => setRelForm({ ...relForm, commercial_model: e.target.value })}
                      className="w-full border border-[#D7D2C8] bg-white px-2.5 py-1.5"
                    >
                      {COMMERCIAL_MODELS.map((m) => (
                        <option key={m} value={m}>
                          {m.toUpperCase()}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block font-mono text-[11px] text-[#5B6472] mb-1">Notes</label>
                  <textarea
                    rows={2}
                    value={relForm.notes}
                    onChange={(e) => setRelForm({ ...relForm, notes: e.target.value })}
                    className="w-full border border-[#D7D2C8] bg-white px-2.5 py-1.5"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-5">
                  <label className="inline-flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={relForm.is_existing_relationship}
                      onChange={(e) => setRelForm({ ...relForm, is_existing_relationship: e.target.checked })}
                    />
                    <span>Pre-existing owner relationship (blocks duplicate applications)</span>
                  </label>
                  {relationships.length > 0 && (
                    <label className="inline-flex items-center gap-2 text-[#9A5B13]">
                      <input
                        type="checkbox"
                        checked={relForm.allowSeparateArrangement}
                        onChange={(e) => setRelForm({ ...relForm, allowSeparateArrangement: e.target.checked })}
                      />
                      <span>Explicitly authorise separate arrangement alongside existing relationship</span>
                    </label>
                  )}
                </div>
                <div className="flex gap-2">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="bg-[#0F1B2D] text-white px-4 py-1.5 font-mono hover:bg-[#1A4B84] cursor-pointer disabled:opacity-60"
                  >
                    Save Relationship
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowAddRel(false)}
                    className="border border-[#D7D2C8] px-3 py-1.5 font-mono text-[#5B6472] cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}

            {relationships.length === 0 ? (
              <p className="text-xs text-[#5B6472]">
                No partnership relationships recorded yet for {broker.name}. Use the Application Prep tab to prepare a new corporate application under Topquest Limited.
              </p>
            ) : (
              <div className="space-y-3">
                {relationships.map((r) => (
                  <div key={r.id} className="border border-[#E6E2DA] p-3.5 text-xs space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-semibold text-[#0F1B2D]">
                        {r.relationship_name}
                        {r.external_affiliate_id ? ` · ID: ${r.external_affiliate_id}` : ''}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                        <span className="border border-[#D7D2C8] px-2 py-0.5 bg-[#F8F7F3] uppercase">
                          {r.applicant_type}
                        </span>
                        <span className="border border-[#FDE68A] bg-[#FFFBEB] text-[#9A5B13] px-2 py-0.5 uppercase">
                          {r.provenance.replace('_', ' ')}
                        </span>
                        <span className="border border-[#E2E8F0] px-2 py-0.5 text-[#334155]">
                          {formatSimpleStatusLabel(r.lifecycle_state, dossier.hasLivePublicLink)}
                        </span>
                      </div>
                    </div>
                    <p className="text-[#4A5568]">
                      Identity: {r.applicant_identity} · Compliance: {r.compliance_review_status} · Link Verified:{' '}
                      {r.referral_link_verified ? 'Yes' : 'No'} · Activation Authorised:{' '}
                      {r.owner_activation_authorised ? 'Yes' : 'No (Disabled)'}
                    </p>
                    {r.notes && <p className="text-[#5B6472] leading-relaxed">{r.notes}</p>}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Phase 4B.6: Partnership Correspondence, Contacts & Verified Administrative Record */}
          {dossier.adminRecord && ['super_admin', 'commercial', 'compliance'].includes(adminRole) && (
            <div className="bg-white border border-[#E6E2DA] p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="font-serif text-lg text-[#0F1B2D]">
                    Correspondence, Partner Manager &amp; Administrative Record
                  </h3>
                  <p className="text-xs text-[#5B6472]">
                    Maintain correspondence summaries, partner manager contacts, follow-up dates, outstanding actions, and verified approval metadata.
                  </p>
                </div>
                {!editingAdminRecord && (
                  <button
                    type="button"
                    onClick={() => setEditingAdminRecord(true)}
                    className="inline-flex items-center gap-1.5 border border-[#0F1B2D] px-3 py-1.5 text-xs font-mono text-[#0F1B2D] hover:bg-[#0F1B2D] hover:text-white transition-colors cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" /> Edit Administrative Record
                  </button>
                )}
              </div>

              {(dossier.hasLivePublicLink || intel.lifecycle_state === 'partnership_active') && (
                <div className="bg-[#F0FDF4] border border-[#BBF7D0] px-3.5 py-2 text-[11px] text-[#14532D]">
                  <strong>Active Partnership Protection:</strong> Updating administrative fields here preserves the{' '}
                  <strong>Active</strong> lifecycle status and never alters or disrupts live affiliate links.
                </div>
              )}

              {editingAdminRecord ? (
                <form onSubmit={handleSaveAdminRecord} className="space-y-3 text-xs bg-[#FAF9F5] border border-[#D7D2C8] p-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div>
                      <label className="block font-mono text-[10px] uppercase text-[#5B6472] mb-1">
                        Verified Approval Status
                      </label>
                      <select
                        value={adminRecordForm.partnership_approval_status}
                        onChange={(e) =>
                          setAdminRecordForm({
                            ...adminRecordForm,
                            partnership_approval_status: e.target.value as PartnershipAdminRecord['partnership_approval_status'],
                          })
                        }
                        className="w-full border border-[#D7D2C8] bg-white px-2.5 py-1.5"
                      >
                        <option value="approved">Approved</option>
                        {!(dossier.hasLivePublicLink || intel.lifecycle_state === 'partnership_active') && (
                          <>
                            <option value="pending">Pending</option>
                            <option value="under_review">Under Review</option>
                            <option value="suspended">Suspended</option>
                            <option value="rejected">Rejected</option>
                          </>
                        )}
                      </select>
                    </div>
                    <div>
                      <label className="block font-mono text-[10px] uppercase text-[#5B6472] mb-1">
                        Verification Status
                      </label>
                      <select
                        value={adminRecordForm.verification_status}
                        onChange={(e) =>
                          setAdminRecordForm({
                            ...adminRecordForm,
                            verification_status: e.target.value as PartnershipAdminRecord['verification_status'],
                          })
                        }
                        className="w-full border border-[#D7D2C8] bg-white px-2.5 py-1.5"
                      >
                        <option value="not_started">Not Started</option>
                        <option value="pending">Pending</option>
                        <option value="id_verified">ID Verified</option>
                        <option value="address_verified">Address Verified</option>
                        <option value="fully_verified">Fully Verified</option>
                        <option value="rejected">Rejected</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-mono text-[10px] uppercase text-[#5B6472] mb-1">
                        Submission Date
                      </label>
                      <input
                        type="date"
                        value={adminRecordForm.submission_date}
                        onChange={(e) => setAdminRecordForm({ ...adminRecordForm, submission_date: e.target.value })}
                        className="w-full border border-[#D7D2C8] bg-white px-2.5 py-1.5"
                      />
                    </div>
                    <div>
                      <label className="block font-mono text-[10px] uppercase text-[#5B6472] mb-1">
                        Follow-Up Date
                      </label>
                      <input
                        type="date"
                        value={adminRecordForm.follow_up_date}
                        onChange={(e) => setAdminRecordForm({ ...adminRecordForm, follow_up_date: e.target.value })}
                        className="w-full border border-[#D7D2C8] bg-white px-2.5 py-1.5"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block font-mono text-[10px] uppercase text-[#5B6472] mb-1">
                        Application Reference / Affiliate ID
                      </label>
                      <input
                        value={adminRecordForm.application_reference}
                        onChange={(e) => setAdminRecordForm({ ...adminRecordForm, application_reference: e.target.value })}
                        placeholder="e.g. Affiliate ID 43599"
                        className="w-full border border-[#D7D2C8] bg-white px-2.5 py-1.5"
                      />
                    </div>
                    <div>
                      <label className="block font-mono text-[10px] uppercase text-[#5B6472] mb-1">
                        Partner Manager Name
                      </label>
                      <input
                        value={adminRecordForm.manager_name}
                        onChange={(e) => setAdminRecordForm({ ...adminRecordForm, manager_name: e.target.value })}
                        placeholder="Partner manager full name"
                        className="w-full border border-[#D7D2C8] bg-white px-2.5 py-1.5"
                      />
                    </div>
                    <div>
                      <label className="block font-mono text-[10px] uppercase text-[#5B6472] mb-1">
                        Partner Manager Email
                      </label>
                      <input
                        type="email"
                        value={adminRecordForm.manager_email}
                        onChange={(e) => setAdminRecordForm({ ...adminRecordForm, manager_email: e.target.value })}
                        placeholder="partners@broker.com"
                        className="w-full border border-[#D7D2C8] bg-white px-2.5 py-1.5"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block font-mono text-[10px] uppercase text-[#5B6472] mb-1">
                      Manager Contact Notes
                    </label>
                    <input
                      value={adminRecordForm.manager_contact_notes}
                      onChange={(e) => setAdminRecordForm({ ...adminRecordForm, manager_contact_notes: e.target.value })}
                      placeholder="Timezone, preferred contact channel, escalation notes..."
                      className="w-full border border-[#D7D2C8] bg-white px-2.5 py-1.5"
                    />
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-mono text-[10px] uppercase text-[#5B6472] mb-1">
                        Broker Correspondence / Response Summary
                      </label>
                      <textarea
                        rows={3}
                        value={adminRecordForm.broker_response_summary}
                        onChange={(e) => setAdminRecordForm({ ...adminRecordForm, broker_response_summary: e.target.value })}
                        placeholder="Latest confirmed broker correspondence..."
                        className="w-full border border-[#D7D2C8] bg-white px-2.5 py-1.5"
                      />
                    </div>
                    <div>
                      <label className="block font-mono text-[10px] uppercase text-[#5B6472] mb-1">
                        Outstanding Actions
                      </label>
                      <textarea
                        rows={3}
                        value={adminRecordForm.outstanding_actions}
                        onChange={(e) => setAdminRecordForm({ ...adminRecordForm, outstanding_actions: e.target.value })}
                        placeholder="Remaining follow-ups or leave blank if none..."
                        className="w-full border border-[#D7D2C8] bg-white px-2.5 py-1.5"
                      />
                    </div>
                    <div>
                      <label className="block font-mono text-[10px] uppercase text-[#5B6472] mb-1">
                        Contractual Requirements
                      </label>
                      <textarea
                        rows={2}
                        value={adminRecordForm.contractual_requirements}
                        onChange={(e) => setAdminRecordForm({ ...adminRecordForm, contractual_requirements: e.target.value })}
                        placeholder="Jurisdiction restrictions, disclosures, promotional terms..."
                        className="w-full border border-[#D7D2C8] bg-white px-2.5 py-1.5"
                      />
                    </div>
                    <div>
                      <label className="block font-mono text-[10px] uppercase text-[#5B6472] mb-1">
                        API / Postback Integration Notes
                      </label>
                      <textarea
                        rows={2}
                        value={adminRecordForm.api_integration_notes}
                        onChange={(e) => setAdminRecordForm({ ...adminRecordForm, api_integration_notes: e.target.value })}
                        placeholder="Reporting API or S2S postback configuration notes..."
                        className="w-full border border-[#D7D2C8] bg-white px-2.5 py-1.5"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block font-mono text-[10px] uppercase text-[#5B6472] mb-1">
                      Internal Administrative Notes
                    </label>
                    <textarea
                      rows={2}
                      value={adminRecordForm.notes}
                      onChange={(e) => setAdminRecordForm({ ...adminRecordForm, notes: e.target.value })}
                      className="w-full border border-[#D7D2C8] bg-white px-2.5 py-1.5"
                    />
                  </div>

                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="submit"
                      disabled={savingAdminRecord}
                      className="bg-[#0F1B2D] text-white px-4 py-1.5 font-mono hover:bg-[#1A4B84] cursor-pointer disabled:opacity-60"
                    >
                      {savingAdminRecord ? 'Saving...' : 'Save Administrative Record'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingAdminRecord(false)}
                      className="border border-[#D7D2C8] bg-white px-3 py-1.5 font-mono text-[#5B6472] cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                  <div className="bg-[#FAF9F5] border border-[#EEEAE2] p-3">
                    <p className="font-mono text-[10px] uppercase text-[#5B6472]">Approval Status</p>
                    <p className="font-mono font-semibold text-[#0F1B2D] mt-0.5 uppercase">
                      {dossier.adminRecord.partnership_approval_status.replace(/_/g, ' ')}
                    </p>
                  </div>
                  <div className="bg-[#FAF9F5] border border-[#EEEAE2] p-3">
                    <p className="font-mono text-[10px] uppercase text-[#5B6472]">Verification Status</p>
                    <p className="font-mono font-semibold text-[#0F1B2D] mt-0.5 uppercase">
                      {dossier.adminRecord.verification_status.replace(/_/g, ' ')}
                    </p>
                  </div>
                  <div className="bg-[#FAF9F5] border border-[#EEEAE2] p-3">
                    <p className="font-mono text-[10px] uppercase text-[#5B6472]">Reference / Affiliate ID</p>
                    <p className="font-mono text-[#0F1B2D] mt-0.5">
                      {dossier.adminRecord.application_reference || 'Not recorded'}
                    </p>
                  </div>
                  <div className="bg-[#FAF9F5] border border-[#EEEAE2] p-3">
                    <p className="font-mono text-[10px] uppercase text-[#5B6472]">Follow-Up / Submitted</p>
                    <p className="font-mono text-[#0F1B2D] mt-0.5">
                      {dossier.adminRecord.follow_up_date || 'No follow-up'} ·{' '}
                      {dossier.adminRecord.submission_date || 'No date'}
                    </p>
                  </div>
                  <div className="md:col-span-2 bg-[#FCFBF9] border border-[#EEEAE2] p-3 space-y-1">
                    <p className="font-mono text-[10px] uppercase text-[#5B6472]">Broker Correspondence Summary</p>
                    <p className="text-[#2C3545] whitespace-pre-wrap">
                      {dossier.adminRecord.broker_response_summary || 'No correspondence recorded yet.'}
                    </p>
                  </div>
                  <div className="md:col-span-2 bg-[#FCFBF9] border border-[#EEEAE2] p-3 space-y-1">
                    <p className="font-mono text-[10px] uppercase text-[#5B6472]">Outstanding Actions</p>
                    <p className="text-[#2C3545] whitespace-pre-wrap">
                      {dossier.adminRecord.outstanding_actions || 'No outstanding actions recorded.'}
                    </p>
                  </div>
                  <div className="md:col-span-2 bg-[#FCFBF9] border border-[#EEEAE2] p-3 space-y-1">
                    <p className="font-mono text-[10px] uppercase text-[#5B6472]">Partner Manager Contact</p>
                    <p className="text-[#0F1B2D]">
                      {dossier.adminRecord.manager_name || 'Not recorded'}
                      {dossier.adminRecord.manager_email ? ` · ${dossier.adminRecord.manager_email}` : ''}
                    </p>
                    {dossier.adminRecord.manager_contact_notes && (
                      <p className="text-[#5B6472]">{dossier.adminRecord.manager_contact_notes}</p>
                    )}
                  </div>
                  <div className="md:col-span-2 bg-[#FCFBF9] border border-[#EEEAE2] p-3 space-y-1">
                    <p className="font-mono text-[10px] uppercase text-[#5B6472]">Contractual &amp; API Notes</p>
                    <p className="text-[#2C3545]">
                      {dossier.adminRecord.contractual_requirements || dossier.adminRecord.api_integration_notes || 'None recorded.'}
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Regulated Legal Entities & Partnership Evidence Ledger */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-[#E6E2DA] p-5">
              <h3 className="font-serif text-lg text-[#0F1B2D] mb-3">
                Verified Broker Legal Entities ({entities.length})
              </h3>
              <div className="divide-y divide-[#EEEAE2] text-xs max-h-72 overflow-y-auto">
                {entities.map((e) => (
                  <div key={e.id} className="py-2 flex items-center justify-between gap-2">
                    <div>
                      <p className="font-medium text-[#0F1B2D]">{e.legal_name}</p>
                      <p className="text-[#5B6472]">
                        {e.jurisdiction_name} ({e.iso2}) {e.regulator_abbr ? `· ${e.regulator_abbr}` : ''}{' '}
                        {e.licence_number ? `· ${e.licence_number}` : ''}
                      </p>
                    </div>
                    <span className="font-mono text-[11px] text-[#146C43]">{e.verification_status}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white border border-[#E6E2DA] p-5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-serif text-lg text-[#0F1B2D]">
                  Partnership Evidence Ledger ({evidence.length})
                </h3>
                <button
                  type="button"
                  onClick={() => setShowAddEvidence((v) => !v)}
                  className="text-xs font-mono text-[#1A4B84] hover:underline cursor-pointer"
                >
                  + Add Evidence
                </button>
              </div>
              {showAddEvidence && (
                <form onSubmit={handleCreateEvidence} className="mb-3 p-3 bg-[#FAF9F5] border border-[#D7D2C8] space-y-2 text-xs">
                  <input
                    required
                    type="url"
                    value={evForm.source_url}
                    onChange={(e) => setEvForm({ ...evForm, source_url: e.target.value })}
                    placeholder="https://official-broker-partner-page..."
                    className="w-full border border-[#D7D2C8] bg-white px-2.5 py-1.5"
                  />
                  <input
                    required
                    value={evForm.verified_fact}
                    onChange={(e) => setEvForm({ ...evForm, verified_fact: e.target.value })}
                    placeholder="Verified factual statement from official source..."
                    className="w-full border border-[#D7D2C8] bg-white px-2.5 py-1.5"
                  />
                  <div className="flex gap-2">
                    <button type="submit" disabled={submitting} className="bg-[#0F1B2D] text-white px-3 py-1 font-mono cursor-pointer">
                      Save Evidence
                    </button>
                    <button type="button" onClick={() => setShowAddEvidence(false)} className="border border-[#D7D2C8] px-3 py-1 font-mono cursor-pointer">
                      Cancel
                    </button>
                  </div>
                </form>
              )}
              <div className="divide-y divide-[#EEEAE2] text-xs max-h-80 overflow-y-auto">
                {evidence.map((ev) => {
                  const isEditingThis = editingEvidenceId === ev.id;
                  return (
                    <div key={ev.id} className="py-2.5 space-y-1">
                      {isEditingThis ? (
                        <form onSubmit={handleSaveEvidenceEdit} className="p-2.5 bg-[#FAF9F5] border border-[#D7D2C8] space-y-2">
                          <div className="grid grid-cols-2 gap-2">
                            <select
                              value={editEvForm.source_type}
                              onChange={(e) => setEditEvForm({ ...editEvForm, source_type: e.target.value })}
                              className="border border-[#D7D2C8] bg-white px-2 py-1"
                            >
                              <option value="official_affiliate_page">official affiliate page</option>
                              <option value="official_ib_page">official ib page</option>
                              <option value="official_terms">official terms</option>
                              <option value="affiliate_network_listing">affiliate network listing</option>
                              <option value="direct_broker_email">direct broker email</option>
                              <option value="owner_supplied">owner supplied</option>
                            </select>
                            <select
                              value={editEvForm.status}
                              onChange={(e) => setEditEvForm({ ...editEvForm, status: e.target.value })}
                              className="border border-[#D7D2C8] bg-white px-2 py-1"
                            >
                              <option value="verified">verified</option>
                              <option value="needs_reverification">needs reverification</option>
                              <option value="superseded">superseded</option>
                            </select>
                          </div>
                          <input
                            required
                            type="url"
                            value={editEvForm.source_url}
                            onChange={(e) => setEditEvForm({ ...editEvForm, source_url: e.target.value })}
                            className="w-full border border-[#D7D2C8] bg-white px-2 py-1"
                          />
                          <textarea
                            required
                            rows={2}
                            value={editEvForm.verified_fact}
                            onChange={(e) => setEditEvForm({ ...editEvForm, verified_fact: e.target.value })}
                            className="w-full border border-[#D7D2C8] bg-white px-2 py-1"
                          />
                          <div className="flex gap-2">
                            <button type="submit" disabled={submitting} className="bg-[#0F1B2D] text-white px-2.5 py-1 font-mono cursor-pointer">
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingEvidenceId(null)}
                              className="border border-[#D7D2C8] px-2.5 py-1 font-mono cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        </form>
                      ) : (
                        <>
                          <div className="flex items-center justify-between gap-2 font-mono text-[11px] text-[#5B6472]">
                            <span>{ev.source_type.replace(/_/g, ' ')}</span>
                            <div className="flex items-center gap-2">
                              <span>
                                {ev.verification_date} · {ev.status}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingEvidenceId(ev.id);
                                  setEditEvForm({
                                    source_type: ev.source_type,
                                    source_url: ev.source_url,
                                    source_title: ev.source_title || '',
                                    verified_fact: ev.verified_fact,
                                    confidence: ev.confidence || 'high',
                                    status: ev.status || 'verified',
                                  });
                                }}
                                className="inline-flex items-center gap-0.5 text-[#1A4B84] hover:underline cursor-pointer"
                              >
                                <Edit3 className="w-3 h-3" /> Edit
                              </button>
                            </div>
                          </div>
                          <p className="text-[#2C3545]">{ev.verified_fact}</p>
                          {safeHttpHref(ev.source_url) ? (
                            <a
                              href={safeHttpHref(ev.source_url)!}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[#1A4B84] hover:underline break-all"
                            >
                              <ExternalLink className="w-3 h-3 shrink-0" /> {ev.source_url}
                            </a>
                          ) : (
                            <span className="text-[#5B6472] break-all">{ev.source_url}</span>
                          )}
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Synced Impact.com Records for this Broker (if any) */}
          {dossier.impactSyncRecords && dossier.impactSyncRecords.length > 0 && (
            <div className="bg-white border border-[#D7D2C8] p-5 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <h3 className="font-serif text-lg text-[#0F1B2D]">
                  Synced Impact.com Records ({dossier.impactSyncRecords.length})
                </h3>
                <span className="font-mono text-[10px] uppercase text-[#5B6472]">
                  Draft / Reference Only — Never Auto-Published
                </span>
              </div>
              <div className="divide-y divide-[#EEEAE2]">
                {dossier.impactSyncRecords.map((rec) => (
                  <div key={rec.id} className="py-2.5 flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-0.5">
                      <p className="font-semibold text-[#0F1B2D]">
                        {rec.external_name}{' '}
                        <span className="font-mono text-[10px] uppercase px-1.5 py-0.5 border border-[#D7D2C8] bg-[#FAF9F5] ml-1">
                          {rec.record_type.replace('_', ' ')} · {rec.status} · {rec.synced_mode}
                        </span>
                      </p>
                      {rec.commercial_terms_summary && <p className="text-[#4A5568]">{rec.commercial_terms_summary}</p>}
                      {rec.tracking_link_url && (
                        <p className="font-mono text-[11px] text-[#1A4B84] break-all">
                          Draft Link: {rec.tracking_link_url}
                        </p>
                      )}
                    </div>
                    {rec.tracking_link_url && ['super_admin', 'commercial'].includes(adminRole) && (
                      <button
                        type="button"
                        onClick={() => {
                          setAffForm((prev) => ({ ...prev, referralUrl: rec.tracking_link_url }));
                          onNotify('ok', 'Draft Impact.com link loaded into the Affiliate Link form above. Review and save explicitly to publish.');
                        }}
                        className="border border-[#0F1B2D] px-2.5 py-1 font-mono text-[11px] text-[#0F1B2D] hover:bg-[#0F1B2D] hover:text-white cursor-pointer"
                      >
                        Load Draft URL into Form
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* SUBVIEW 2: INTELLIGENT APPLICATION PREP PACKAGE & TAILORED ENQUIRY EMAIL */}
      {subView === 'application' && pkg && (
        <div className="space-y-6">
          <div className="bg-white border border-[#E6E2DA] p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div>
                <h3 className="font-serif text-lg text-[#0F1B2D]">
                  Structured Application Preparation Package
                </h3>
                <p className="text-xs text-[#5B6472]">
                  No automated external submission occurs. Copy prepared fields, review checklists, and complete KYC/KYB directly inside the broker&apos;s official portal.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => copyText('assistant-prompt', pkg.portableAssistantPackage.assistantPromptText)}
                  className="inline-flex items-center gap-1.5 border border-[#0F1B2D] bg-[#FAF9F5] px-3 py-1.5 text-xs font-mono text-[#0F1B2D] hover:bg-[#F3F1EC] cursor-pointer"
                >
                  {copiedKey === 'assistant-prompt' ? <Check className="w-3.5 h-3.5 text-[#146C43]" /> : <Bot className="w-3.5 h-3.5" />}
                  Copy ChatGPT Work Prompt
                </button>
                <button
                  type="button"
                  onClick={() => copyText('portable-pkg', JSON.stringify(pkg.portableAssistantPackage, null, 2))}
                  className="inline-flex items-center gap-1.5 border border-[#D7D2C8] px-3 py-1.5 text-xs font-mono text-[#0F1B2D] hover:bg-[#F3F1EC] cursor-pointer"
                >
                  {copiedKey === 'portable-pkg' ? <Check className="w-3.5 h-3.5 text-[#146C43]" /> : <FileJson className="w-3.5 h-3.5" />}
                  Copy Portable JSON
                </button>
                <button
                  type="button"
                  onClick={downloadPortableJson}
                  className="inline-flex items-center gap-1.5 border border-[#D7D2C8] px-3 py-1.5 text-xs font-mono text-[#0F1B2D] hover:bg-[#F3F1EC] cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> Portable JSON
                </button>
                <button
                  type="button"
                  onClick={downloadWorksheet}
                  className="inline-flex items-center gap-1.5 bg-[#0F1B2D] text-white px-3 py-1.5 text-xs font-mono hover:bg-[#1A4B84] cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> Download Worksheet (.txt)
                </button>
              </div>
            </div>

            {/* Phase 4B Explicit Corporate/Individual, Address & Track Selectors */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-4 p-3.5 bg-[#FAF9F5] border border-[#E6E2DA] text-xs">
              <div>
                <label className="block font-mono text-[10px] uppercase text-[#5B6472] mb-1">Applicant Profile</label>
                <select
                  value={prepProfileType || pkg.selectedApplicantType}
                  onChange={(e) => {
                    const next = e.target.value as 'corporate' | 'individual';
                    setPrepProfileType(next);
                    loadDossier({ profileType: next });
                  }}
                  className="w-full border border-[#D7D2C8] bg-white px-2.5 py-1.5"
                >
                  <option value="corporate">Corporate (Topquest Limited — UK)</option>
                  <option value="individual">Individual (Founder / Personal)</option>
                </select>
              </div>
              <div>
                <label className="block font-mono text-[10px] uppercase text-[#5B6472] mb-1">Business Address Selection</label>
                <select
                  value={prepAddressType || pkg.selectedAddressType}
                  onChange={(e) => {
                    const next = e.target.value as AddressType;
                    setPrepAddressType(next);
                    loadDossier({ addressType: next });
                  }}
                  className="w-full border border-[#D7D2C8] bg-white px-2.5 py-1.5"
                >
                  {ADDRESS_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {ADDRESS_TYPE_LABELS[t]}
                      {pkg.savedAddresses[t] ? '' : ' (not saved)'}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-mono text-[10px] uppercase text-[#5B6472] mb-1">Programme Track</label>
                <select
                  value={prepTrack || pkg.selectedProgrammeTrack}
                  onChange={(e) => {
                    const next = e.target.value as 'affiliate' | 'shared_network' | 'ib';
                    setPrepTrack(next);
                    loadDossier({ programmeTrack: next });
                  }}
                  className="w-full border border-[#D7D2C8] bg-white px-2.5 py-1.5"
                >
                  {pkg.availableProgrammeTracks.map((t) => (
                    <option key={t.track} value={t.track}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {pkg.reusableNetworkAccount && (
              <div
                className={`mb-4 p-3 border text-xs ${
                  pkg.reusableNetworkAccount.reusabilityConfirmed
                    ? 'bg-[#F0FDF4] border-[#BBF7D0] text-[#14532D]'
                    : 'bg-[#FFFBEB] border-[#FDE68A] text-[#78350F]'
                }`}
              >
                <p className="font-mono text-[10px] uppercase font-semibold">
                  Network Publisher Account: {pkg.reusableNetworkAccount.networkName} — {pkg.reusableNetworkAccount.accountName} (
                  {pkg.reusableNetworkAccount.accountStatus.replace(/_/g, ' ')})
                </p>
                <p className="mt-1">{pkg.reusableNetworkAccount.reusabilityNotes}</p>
              </div>
            )}

            <div className="divide-y divide-[#EEEAE2] border border-[#E6E2DA]">
              {pkg.suggestedFormFields.map((field) => (
                <div key={field.fieldName} className="p-3 flex flex-col sm:flex-row sm:items-start justify-between gap-3 text-xs">
                  <div className="flex-1">
                    <p className="font-mono text-[11px] uppercase text-[#5B6472]">
                      {field.label} {field.required ? '*' : ''}
                      {field.needsOwnerInput && (
                        <span className="ml-2 text-[#B42318]">· OWNER INPUT REQUIRED</span>
                      )}
                    </p>
                    <p className={`mt-1 whitespace-pre-wrap ${field.needsOwnerInput ? 'text-[#9A5B13] font-mono' : 'text-[#0F1B2D]'}`}>
                      {field.suggestedValue}
                    </p>
                    {field.notes && <p className="mt-1 text-[11px] text-[#5B6472]">{field.notes}</p>}
                  </div>
                  <button
                    type="button"
                    onClick={() => copyText(field.fieldName, field.suggestedValue)}
                    className="shrink-0 inline-flex items-center gap-1 border border-[#D7D2C8] px-2.5 py-1 font-mono text-[11px] text-[#0F1B2D] hover:bg-[#F3F1EC] cursor-pointer"
                  >
                    {copiedKey === field.fieldName ? <Check className="w-3 h-3 text-[#146C43]" /> : <ClipboardCopy className="w-3 h-3" />}
                    Copy
                  </button>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-5">
              <div className="border border-[#FDE68A] bg-[#FFFBEB] p-4 text-xs space-y-2">
                <p className="font-mono font-semibold text-[#92400E] uppercase text-[11px]">
                  Missing Information & Owner Decisions ({pkg.missingInformationChecklist.length})
                </p>
                <ul className="list-disc pl-4 space-y-1 text-[#78350F]">
                  {pkg.missingInformationChecklist.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                  {pkg.ownerDecisionsRequired.map((d, i) => (
                    <li key={`d-${i}`}>{d}</li>
                  ))}
                </ul>
              </div>

              <div className="border border-[#E6E2DA] bg-[#FAF9F5] p-4 text-xs space-y-2">
                <p className="font-mono font-semibold text-[#0F1B2D] uppercase text-[11px]">
                  KYC / KYB Checklist & Manual Checkpoints
                </p>
                <ul className="list-disc pl-4 space-y-1 text-[#2C3545]">
                  {pkg.requiredDocumentsChecklist.map((doc, i) => (
                    <li key={i}>{doc}</li>
                  ))}
                </ul>
                <p className="text-[11px] text-[#5B6472] pt-2 border-t border-[#E6E2DA]">
                  Automation readiness: {pkg.automationReadiness.automationEligible ? 'Form fields mapped (manual CAPTCHA, email, KYC/KYB & contract sign-off mandatory)' : 'Manual enquiry / review required first'}
                </p>
              </div>
            </div>
          </div>

          {/* Broker-Specific Tailored Enquiry Email */}
          <div className="bg-white border border-[#E6E2DA] p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Mail className="w-4 h-4 text-[#C4A269]" />
                <h3 className="font-serif text-lg text-[#0F1B2D]">
                  Tailored Broker-Specific Enquiry Email ({pkg.enquiryEmailDraft.purpose.replace(/_/g, ' ')})
                </h3>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => copyText('email-subject', pkg.enquiryEmailDraft.subject)}
                  className="inline-flex items-center gap-1 border border-[#D7D2C8] px-2.5 py-1 text-xs font-mono hover:bg-[#F3F1EC] cursor-pointer"
                >
                  {copiedKey === 'email-subject' ? <Check className="w-3.5 h-3.5 text-[#146C43]" /> : <ClipboardCopy className="w-3.5 h-3.5" />}
                  Copy Subject
                </button>
                <button
                  type="button"
                  onClick={() => copyText('email-body', pkg.enquiryEmailDraft.body)}
                  className="inline-flex items-center gap-1 bg-[#0F1B2D] text-white px-3 py-1 text-xs font-mono hover:bg-[#1A4B84] cursor-pointer"
                >
                  {copiedKey === 'email-body' ? <Check className="w-3.5 h-3.5" /> : <ClipboardCopy className="w-3.5 h-3.5" />}
                  Copy Full Email
                </button>
              </div>
            </div>
            <p className="text-xs text-[#5B6472]">
              <strong className="font-mono text-[#0F1B2D]">Recipient:</strong> {pkg.enquiryEmailDraft.recipientHint}
            </p>
            <p className="text-xs text-[#0F1B2D] bg-[#F8F7F3] border border-[#E6E2DA] px-3 py-2 font-medium">
              Subject: {pkg.enquiryEmailDraft.subject}
            </p>
            <pre className="text-xs text-[#2C3545] bg-[#FCFBF9] border border-[#E6E2DA] p-4 whitespace-pre-wrap font-sans leading-relaxed">
              {pkg.enquiryEmailDraft.body}
            </pre>
            <p className="text-[11px] text-[#5B6472]">
              Draft only — no email is sent automatically. Review, populate any owner contact details, and send from your official Topquest Limited mailbox.
            </p>
          </div>
        </div>
      )}

      {/* SUBVIEW 3: SIMPLIFIED PARTNERSHIP STATUS & AUDIT HISTORY */}
      {subView === 'lifecycle' && (
        <div className="space-y-6">
          <div className="bg-white border border-[#E6E2DA] p-5">
            <h3 className="font-serif text-lg text-[#0F1B2D] mb-1">Partnership Status &amp; Application Tracking</h3>
            <p className="text-xs text-[#5B6472] mb-2">
              Current status:{' '}
              <strong className="text-[#0F1B2D]">
                {dossier.simpleStatusLabel || formatSimpleStatusLabel(intel.lifecycle_state, dossier.hasLivePublicLink)}
              </strong>
              . Select any practical status directly without intermediate steps.
            </p>
            <p className="text-[11px] text-[#4A5568] bg-[#FAF9F5] border border-[#E6E2DA] px-3 py-2 mb-4">
              Application tracking is separate from public affiliate link publication. Selecting <strong>Submitted</strong>,{' '}
              <strong>Under Review</strong>, or <strong>Approved</strong> never automatically publishes a referral link.{' '}
              <strong>Active</strong> reflects an actually published affiliate link enabled in the Affiliate Link &amp; Publication Control panel.
            </p>

            {['super_admin', 'commercial', 'compliance'].includes(adminRole) ? (
              <form onSubmit={handleTransition} className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div>
                  <label className="block font-mono text-[11px] uppercase text-[#5B6472] mb-1">Partnership Status *</label>
                  <select
                    required
                    value={targetSimpleStatus}
                    onChange={(e) => setTargetSimpleStatus(e.target.value as SimplePartnershipStatus)}
                    className="w-full border border-[#D7D2C8] bg-white px-3 py-2"
                  >
                    {SIMPLE_PARTNERSHIP_STATUSES.map((st) => {
                      const activeBlocked = st === 'active' && !dossier.hasLivePublicLink;
                      return (
                        <option key={st} value={st} disabled={activeBlocked}>
                          {SIMPLE_STATUS_LABELS[st]}
                          {activeBlocked ? ' (enable affiliate link first)' : ''}
                        </option>
                      );
                    })}
                  </select>
                </div>

                <div>
                  <label className="block font-mono text-[11px] uppercase text-[#5B6472] mb-1">Apply To Relationship (optional)</label>
                  <select
                    value={transitionPartnershipId}
                    onChange={(e) => {
                      setTransitionPartnershipId(e.target.value);
                      setApplicationDateDraft(null);
                    }}
                    className="w-full border border-[#D7D2C8] bg-white px-3 py-2"
                  >
                    <option value="">Broker-level partnership record</option>
                    {relationships.map((r) => (
                      <option key={r.id} value={String(r.id)}>
                        #{r.id} — {r.relationship_name} ({r.applicant_type})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-mono text-[11px] uppercase text-[#5B6472] mb-1">Application Date (optional)</label>
                  <input
                    type="date"
                    value={applicationDate}
                    disabled={!dateRelationship}
                    onChange={(e) => {
                      if (dateRelationship) setApplicationDateDraft({ relationshipId: dateRelationship.id, value: e.target.value });
                    }}
                    className="w-full border border-[#D7D2C8] px-3 py-2 disabled:bg-gray-100"
                  />
                  {!dateRelationship && (
                    <p className="text-xs text-[#5B6472] mt-1">
                      {relationships.length ? 'Select a relationship to record its application date.' : 'Create a partnership relationship to record its application date.'}
                    </p>
                  )}
                  {dateRelationship && <p className="text-xs text-[#5B6472] mt-1">Leaving this blank preserves any saved application date.</p>}
                </div>

                <div>
                  <label className="block font-mono text-[11px] uppercase text-[#5B6472] mb-1">Expected Response / Follow-Up Date (optional)</label>
                  <input
                    type="date"
                    value={expectedResponseDate}
                    onChange={(e) => setExpectedResponseDate(e.target.value)}
                    className="w-full border border-[#D7D2C8] px-3 py-2"
                  />
                </div>

                <div>
                  <label className="block font-mono text-[11px] uppercase text-[#5B6472] mb-1">Confirmation / Portal Reference (optional)</label>
                  <input
                    value={confirmationReference}
                    onChange={(e) => setConfirmationReference(e.target.value)}
                    placeholder="e.g. impact.com campaign ID, email date, or ticket ref"
                    className="w-full border border-[#D7D2C8] px-3 py-2"
                  />
                </div>

                <div>
                  <label className="block font-mono text-[11px] uppercase text-[#5B6472] mb-1">Next Action (optional)</label>
                  <input
                    value={nextAction}
                    onChange={(e) => setNextAction(e.target.value)}
                    placeholder="e.g. Await partner manager approval email"
                    className="w-full border border-[#D7D2C8] px-3 py-2"
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="block font-mono text-[11px] uppercase text-[#5B6472] mb-1">Notes (optional)</label>
                  <textarea
                    rows={2}
                    value={transitionNotes}
                    onChange={(e) => setTransitionNotes(e.target.value)}
                    placeholder="Optional notes recorded in the audit trail..."
                    className="w-full border border-[#D7D2C8] px-3 py-2"
                  />
                </div>

                <div className="md:col-span-2 flex justify-end pt-1">
                  <button
                    type="submit"
                    disabled={submitting || !targetSimpleStatus}
                    className="inline-flex items-center gap-1.5 bg-[#0F1B2D] text-white px-4 py-2 font-mono hover:bg-[#1A4B84] cursor-pointer disabled:opacity-60"
                  >
                    <ShieldCheck className="w-4 h-4" /> {submitting ? 'Saving...' : 'Save Partnership Status'}
                  </button>
                </div>
              </form>
            ) : (
              <p className="text-xs text-[#5B6472]">
                Read-only view. Status updates require Commercial, Compliance, or Super Admin permissions.
              </p>
            )}
          </div>

          <div className="bg-white border border-[#E6E2DA] p-5">
            <h3 className="font-serif text-lg text-[#0F1B2D] mb-3">Partnership Audit History</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E6E2DA] font-mono text-[11px] text-[#5B6472] uppercase">
                    <th className="py-2 pr-3">Timestamp</th>
                    <th className="py-2 pr-3">Status Change</th>
                    <th className="py-2 pr-3">Actor</th>
                    <th className="py-2">Notes &amp; Reference</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEEAE2]">
                  {lifecycleEvents.map((ev) => (
                    <tr key={ev.id}>
                      <td className="py-2 pr-3 font-mono text-[#5B6472] whitespace-nowrap">{ev.created_at}</td>
                      <td className="py-2 pr-3 font-mono text-[#0F1B2D]" title={`${ev.from_state || 'initial'} -> ${ev.to_state}`}>
                        {ev.from_state ? `${formatSimpleStatusLabel(ev.from_state)} -> ` : ''}
                        {formatSimpleStatusLabel(ev.to_state)}
                      </td>
                      <td className="py-2 pr-3">{ev.actor_email}</td>
                      <td className="py-2 text-[#4A5568]">
                        {ev.notes}
                        {ev.evidence_reference ? ` [Ref: ${ev.evidence_reference}]` : ''}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SUBVIEW 4: UPDATE RESEARCH RECORD */}
      {subView === 'edit' && (
        <form onSubmit={handleSaveIntel} className="bg-white border border-[#E6E2DA] p-5 space-y-4 text-xs">
          <div className="flex items-center justify-between">
            <h3 className="font-serif text-lg text-[#0F1B2D]">Update Broker Affiliate Intelligence</h3>
            <FileText className="w-4 h-4 text-[#C4A269]" />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block font-mono text-[11px] uppercase text-[#5B6472] mb-1">Programme Name</label>
              <input
                value={editForm.programme_name || ''}
                onChange={(e) => setEditForm({ ...editForm, programme_name: e.target.value })}
                placeholder="e.g. Pepperstone Partners (via impact.com)"
                className="w-full border border-[#D7D2C8] px-2.5 py-2"
              />
            </div>
            <div>
              <label className="block font-mono text-[11px] uppercase text-[#5B6472] mb-1">Programme Classification</label>
              <select
                value={editForm.programme_type || 'direct_portal'}
                onChange={(e) => setEditForm({ ...editForm, programme_type: e.target.value as ProgrammeType })}
                className="w-full border border-[#D7D2C8] bg-white px-2.5 py-2"
              >
                {PROGRAMME_TYPES.map((pt) => (
                  <option key={pt} value={pt}>
                    {PROGRAMME_TYPE_LABELS[pt]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-mono text-[11px] uppercase text-[#5B6472] mb-1">Affiliate Network Association</label>
              <select
                value={editForm.affiliate_network_id || ''}
                onChange={(e) => setEditForm({ ...editForm, affiliate_network_id: e.target.value })}
                className="w-full border border-[#D7D2C8] bg-white px-2.5 py-2"
              >
                <option value="">Direct Broker / None</option>
                {(dossier.availableNetworks || []).map((n) => (
                  <option key={n.id} value={String(n.id)}>
                    {n.name} ({n.network_type.replace(/_/g, ' ')})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-mono text-[11px] uppercase text-[#5B6472] mb-1">Programme Availability</label>
              <select
                value={editForm.has_affiliate_programme || ''}
                onChange={(e) => setEditForm({ ...editForm, has_affiliate_programme: e.target.value })}
                className="w-full border border-[#D7D2C8] bg-white px-2.5 py-2"
              >
                {PROGRAMME_AVAILABILITY_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-mono text-[11px] uppercase text-[#5B6472] mb-1">Corporate Eligibility</label>
              <select
                value={editForm.corporate_eligibility_status || ''}
                onChange={(e) => setEditForm({ ...editForm, corporate_eligibility_status: e.target.value })}
                className="w-full border border-[#D7D2C8] bg-white px-2.5 py-2"
              >
                {ELIGIBILITY_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {ELIGIBILITY_LABELS[s]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-mono text-[11px] uppercase text-[#5B6472] mb-1">Topquest Limited Assessment</label>
              <select
                value={editForm.topquest_eligibility_assessment || ''}
                onChange={(e) => setEditForm({ ...editForm, topquest_eligibility_assessment: e.target.value })}
                className="w-full border border-[#D7D2C8] bg-white px-2.5 py-2"
              >
                {ELIGIBILITY_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {ELIGIBILITY_LABELS[s]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-mono text-[11px] uppercase text-[#5B6472] mb-1">Individual Eligibility</label>
              <select
                value={editForm.individual_eligibility_status || ''}
                onChange={(e) => setEditForm({ ...editForm, individual_eligibility_status: e.target.value })}
                className="w-full border border-[#D7D2C8] bg-white px-2.5 py-2"
              >
                {ELIGIBILITY_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {ELIGIBILITY_LABELS[s]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-mono text-[11px] uppercase text-[#5B6472] mb-1">IB Accepts Publishers?</label>
              <select
                value={editForm.ib_accepts_publishers || 'research_pending'}
                onChange={(e) => setEditForm({ ...editForm, ib_accepts_publishers: e.target.value })}
                className="w-full border border-[#D7D2C8] bg-white px-2.5 py-2"
              >
                {ELIGIBILITY_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {ELIGIBILITY_LABELS[s]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-mono text-[11px] uppercase text-[#5B6472] mb-1">Tracking Platform (e.g. Cellxpert)</label>
              <input
                value={editForm.tracking_platform_name || ''}
                onChange={(e) => setEditForm({ ...editForm, tracking_platform_name: e.target.value })}
                placeholder="e.g. Cellxpert, MyAffiliates, impact.com"
                className="w-full border border-[#D7D2C8] px-2.5 py-2"
              />
            </div>
            <div>
              <label className="block font-mono text-[11px] uppercase text-[#5B6472] mb-1">Owner Priority Override</label>
              <select
                value={editForm.priority_override || ''}
                onChange={(e) => setEditForm({ ...editForm, priority_override: e.target.value })}
                className="w-full border border-[#D7D2C8] bg-white px-2.5 py-2"
              >
                <option value="">Automatic transparent score ({intel.priority_tier})</option>
                {PRIORITY_TIERS.map((t) => (
                  <option key={t} value={t}>
                    {t.replace('_', ' ').toUpperCase()}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-mono text-[11px] uppercase text-[#5B6472] mb-1">Follow-Up Date</label>
              <input
                type="date"
                value={editForm.follow_up_date || ''}
                onChange={(e) => setEditForm({ ...editForm, follow_up_date: e.target.value })}
                className="w-full border border-[#D7D2C8] px-2.5 py-2"
              />
            </div>
            <div>
              <label className="block font-mono text-[11px] uppercase text-[#5B6472] mb-1">Partner Desk Email</label>
              <input
                value={editForm.contact_email || ''}
                onChange={(e) => setEditForm({ ...editForm, contact_email: e.target.value })}
                className="w-full border border-[#D7D2C8] px-2.5 py-2"
              />
            </div>
            <div>
              <label className="block font-mono text-[11px] uppercase text-[#5B6472] mb-1">Official Registration URL</label>
              <input
                value={editForm.affiliate_registration_url || ''}
                onChange={(e) => setEditForm({ ...editForm, affiliate_registration_url: e.target.value })}
                className="w-full border border-[#D7D2C8] px-2.5 py-2"
              />
            </div>
            <div>
              <label className="block font-mono text-[11px] uppercase text-[#5B6472] mb-1">Partner Portal URL</label>
              <input
                value={editForm.partner_portal_url || ''}
                onChange={(e) => setEditForm({ ...editForm, partner_portal_url: e.target.value })}
                className="w-full border border-[#D7D2C8] px-2.5 py-2"
              />
            </div>
            <div>
              <label className="block font-mono text-[11px] uppercase text-[#5B6472] mb-1">IB Programme URL (if separate)</label>
              <input
                value={editForm.ib_programme_url || ''}
                onChange={(e) => setEditForm({ ...editForm, ib_programme_url: e.target.value })}
                className="w-full border border-[#D7D2C8] px-2.5 py-2"
              />
            </div>
            <div className="md:col-span-3">
              <label className="block font-mono text-[11px] uppercase text-[#5B6472] mb-1">Terms &amp; Conditions URL</label>
              <input
                value={editForm.terms_url || ''}
                onChange={(e) => setEditForm({ ...editForm, terms_url: e.target.value })}
                className="w-full border border-[#D7D2C8] px-2.5 py-2"
              />
            </div>
          </div>

          <div>
            <label className="block font-mono text-[11px] uppercase text-[#5B6472] mb-1">Advertised Commercial Summary (Indicative Only)</label>
            <textarea
              rows={2}
              value={editForm.advertised_commission_summary || ''}
              onChange={(e) => setEditForm({ ...editForm, advertised_commission_summary: e.target.value })}
              className="w-full border border-[#D7D2C8] px-2.5 py-2"
            />
          </div>

          <div>
            <label className="block font-mono text-[11px] uppercase text-[#5B6472] mb-1">Recommended Next Action</label>
            <input
              value={editForm.recommended_next_action || ''}
              onChange={(e) => setEditForm({ ...editForm, recommended_next_action: e.target.value })}
              className="w-full border border-[#D7D2C8] px-2.5 py-2"
            />
          </div>

          <div>
            <label className="block font-mono text-[11px] uppercase text-[#5B6472] mb-1">Research Limitations &amp; Caveats</label>
            <textarea
              rows={2}
              value={editForm.research_limitations || ''}
              onChange={(e) => setEditForm({ ...editForm, research_limitations: e.target.value })}
              className="w-full border border-[#D7D2C8] px-2.5 py-2"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="bg-[#0F1B2D] text-white px-5 py-2 font-mono hover:bg-[#1A4B84] cursor-pointer disabled:opacity-60"
          >
            Save Research Updates & Recalculate Priority
          </button>
        </form>
      )}
    </div>
  );
}
