import { Router } from 'express';
import type Database from 'better-sqlite3';
import { z } from 'zod';
import {
  createAuthMiddleware,
  isSafeHttpUrl,
  recordAuditLog,
} from '../services/security.ts';
import {
  ADDRESS_TYPES,
  COMMERCIAL_MODELS,
  ELIGIBILITY_STATUSES,
  LIFECYCLE_STATES,
  PRIORITY_TIERS,
  PROGRAMME_AVAILABILITY_STATUSES,
  PROGRAMME_TYPES,
  SIMPLE_PARTNERSHIP_STATUSES,
  SIMPLE_STATUS_LABELS,
  SIMPLE_TO_CANONICAL_LIFECYCLE,
  VERIFICATION_STATUSES,
  mapLifecycleToSimpleStatus,
  type AddressType,
  type AffiliateNetworkRecord,
  type BrokerAffiliateIntelligenceRecord,
  type BrokerPartnershipRecord,
  type ExternalNetworkSyncRecord,
  type MarketingChannelRecord,
  type NetworkPublisherAccountRecord,
  type PartnerProfileRecord,
  type PartnershipLifecycleState,
} from '../../shared/partnerships/types.ts';
import {
  buildApplicationPackage,
  computePartnershipPriority,
  computeProfileMissingFields,
  detectForbiddenSensitiveData,
  escapeSafeCsvCell,
  getAllowedNextStates,
  safeJsonParse,
  validateLifecycleTransition,
} from '../../shared/partnerships/engine.ts';
import {
  buildImpactStatus,
  createImpactTrackingLink,
  fetchImpactCampaigns,
  fetchImpactContracts,
  testImpactConnection,
  type ImpactClientConfig,
} from '../../shared/partnerships/impactClient.ts';
import {
  parseDirectorySortBy,
  sortPartnershipDirectoryRows,
} from '../../shared/partnerships/sorting.ts';

import { isValidApplicationDate, resolveApplicationDateRelationship, UPSERT_APPLICATION_DATE_SQL } from '../../shared/partnerships/applicationDate.ts';

type ExtApprovalStatus = 'pending' | 'under_review' | 'approved' | 'rejected' | 'suspended';

function mapOwnerApprovalToExtStatus(approvalStatus: 'approved' | 'pending' | 'suspended' | 'terminated'): ExtApprovalStatus {
  if (approvalStatus === 'approved') return 'approved';
  if (approvalStatus === 'suspended' || approvalStatus === 'terminated') return 'suspended';
  return 'pending';
}

function mapLifecycleToExtApprovalStatus(state: PartnershipLifecycleState): ExtApprovalStatus | null {
  switch (state) {
    case 'partnership_active':
    case 'partnership_approved':
    case 'referral_links_received':
    case 'referral_links_verified':
    case 'commercial_activation_eligible':
    case 'commercial_activation_authorised':
      return 'approved';
    case 'partnership_suspended':
    case 'partnership_terminated':
      return 'suspended';
    case 'application_rejected':
      return 'rejected';
    case 'awaiting_broker_approval':
    case 'commercial_terms_under_review':
    case 'compliance_review_required':
      return 'under_review';
    case 'application_submitted':
    case 'email_verification_required':
    case 'identity_verification_required':
    case 'corporate_verification_required':
      return 'pending';
    default:
      return null;
  }
}

function hasAutomationExtTable(db: Database.Database): boolean {
  const row = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'broker_partnership_automation_ext'")
    .get() as { name: string } | undefined;
  return Boolean(row);
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

function isOptionalSafeUrl(url: string | undefined): boolean {
  if (!url || !url.trim()) return true;
  return isSafeHttpUrl(url.trim());
}

function isGlobalCommercialActive(db: Database.Database): boolean {
  const row = db
    .prepare("SELECT is_enabled FROM activation_controls WHERE scope_type = 'global' AND scope_key = 'platform'")
    .get() as { is_enabled: number } | undefined;
  return row?.is_enabled === 1;
}

export function ensureBrokerQueuedForAffiliateResearch(
  db: Database.Database,
  brokerId: number,
  brokerName: string,
  actorEmail: string,
  actorRole: string
): void {
  const existing = db
    .prepare('SELECT id FROM broker_affiliate_intelligence WHERE broker_id = ?')
    .get(brokerId) as { id: number } | undefined;
  if (existing) return;

  const info = db
    .prepare(
      `INSERT INTO broker_affiliate_intelligence (
        broker_id, has_affiliate_programme, programme_name, lifecycle_state,
        priority_score, priority_tier, priority_explanation, recommended_next_action,
        verification_status, research_confidence, research_limitations
      ) VALUES (?, 'research_pending', ?, 'programme_research_pending', 30, 'medium', ?, ?, 'unverified', 'pending', ?)`
    )
    .run(
      brokerId,
      `${brokerName} Partner Programme (Pending Research)`,
      'Newly added broker queued automatically for affiliate programme discovery.',
      `Research official affiliate / IB programme, corporate Topquest Limited eligibility, and network availability for ${brokerName}.`,
      'Initial affiliate research not yet performed.'
    );
  const intelId = Number(info.lastInsertRowid);

  db.prepare(
    `INSERT INTO partnership_research_tasks (broker_id, task_type, status, priority, summary, next_step)
     VALUES (?, 'new_broker_discovery', 'open', 'high', ?, ?)`
  ).run(
    brokerId,
    `New broker added (${brokerName}): complete affiliate programme discovery and UK corporate eligibility check.`,
    'Verify official partner portal, affiliate terms, corporate/individual eligibility, and shared network availability.'
  );

  db.prepare(
    `INSERT INTO partnership_lifecycle_events (broker_id, intelligence_id, from_state, to_state, action_type, actor_email, actor_role, owner_confirmed, notes)
     VALUES (?, ?, '', 'programme_research_pending', 'auto_queued_new_broker', ?, ?, 0, ?)`
  ).run(
    brokerId,
    intelId,
    actorEmail,
    actorRole,
    `Automatically queued ${brokerName} for Phase 4A affiliate intelligence discovery upon broker creation.`
  );
}

export function createPartnershipRouter(db: Database.Database): Router {
  const router = Router();
  const { requireAuth, requireRole } = createAuthMiddleware(db);

  // Enforce authentication + private no-store/noindex headers on every partnership endpoint
  router.use('/api/admin/partnerships', requireAuth, (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
    next();
  });

  // 1. DASHBOARD OVERVIEW, 19 METRICS & FILTERABLE/SORTABLE DIRECTORY
  router.get('/api/admin/partnerships/dashboard', requireRole('commercial', 'compliance', 'researcher'), (req, res) => {
    const globalCommercialActive = isGlobalCommercialActive(db);

    const isPreservedTrackingUrl = (url: string | null | undefined) =>
      /[?&](camp|ref|aff|bta|partner|clickid)=|\/rc\/|\/go\/|\/visit\//i.test(url || '');
    const canViewPrivateLinkUrls = ['super_admin', 'commercial', 'compliance'].includes(req.admin!.role);

    const allRows = db
      .prepare(
        `SELECT bai.*,
                b.slug as broker_slug,
                b.name as broker_name,
                b.publication_status as broker_publication_status,
                b.official_website as broker_official_website,
                b.headquarters as broker_headquarters,
                an.name as network_name,
                an.slug as network_slug,
                an.network_type as network_type,
                (SELECT COUNT(*) FROM broker_partnerships bp WHERE bp.broker_id = b.id AND bp.is_existing_relationship = 1) as existing_relationship_count,
                (SELECT COUNT(*) FROM broker_partnerships bp WHERE bp.broker_id = b.id) as total_relationship_count,
                (SELECT COUNT(*) FROM partnership_research_tasks prt WHERE prt.broker_id = b.id AND prt.status IN ('open','in_progress','blocked_external')) as open_task_count,
                (SELECT COUNT(*) FROM legal_entities le WHERE le.broker_id = b.id AND le.verification_status = 'verified') as verified_entity_count,
                (SELECT COUNT(*) FROM referral_links rl WHERE rl.broker_id = b.id AND rl.link_enabled = 1) as active_referral_link_count,
                (SELECT rl.referral_code FROM referral_links rl WHERE rl.broker_id = b.id ORDER BY rl.link_enabled DESC, rl.updated_at DESC, rl.id DESC LIMIT 1) as primary_referral_code,
                (SELECT rl.destination_url FROM referral_links rl WHERE rl.broker_id = b.id ORDER BY rl.link_enabled DESC, rl.updated_at DESC, rl.id DESC LIMIT 1) as primary_referral_url
         FROM broker_affiliate_intelligence bai
         JOIN brokers b ON b.id = bai.broker_id
         LEFT JOIN affiliate_networks an ON an.id = bai.affiliate_network_id
         WHERE b.publication_status = 'published'
         ORDER BY bai.priority_score DESC, b.name ASC`
      )
      .all()
      .map((row: any) => {
        const preserved = isPreservedTrackingUrl(row.broker_official_website);
        const hasLivePublicLink = Number(row.active_referral_link_count || 0) > 0 || preserved;
        return {
          ...row,
          preserved_existing_link: preserved,
          simple_status: mapLifecycleToSimpleStatus(row.lifecycle_state, hasLivePublicLink),
          primary_referral_url: canViewPrivateLinkUrls ? row.primary_referral_url || '' : '',
        };
      }) as Array<
      BrokerAffiliateIntelligenceRecord & {
        network_type?: string | null;
        total_relationship_count?: number;
        verified_entity_count?: number;
        active_referral_link_count?: number;
        primary_referral_code?: string | null;
        primary_referral_url?: string;
        preserved_existing_link?: boolean;
      }
    >;

    const publishedBrokersCount = (
      db.prepare("SELECT COUNT(*) as c FROM brokers WHERE publication_status = 'published'").get() as { c: number }
    ).c;
    const existingPartnershipsCount = (
      db.prepare('SELECT COUNT(*) as c FROM broker_partnerships WHERE is_existing_relationship = 1').get() as { c: number }
    ).c;
    const openResearchTasksCount = (
      db.prepare("SELECT COUNT(*) as c FROM partnership_research_tasks WHERE status IN ('open','in_progress','blocked_external')").get() as { c: number }
    ).c;

    const inProgressSubmissionStates = new Set<string>([
      'application_submitted',
      'email_verification_required',
      'identity_verification_required',
      'corporate_verification_required',
      'awaiting_broker_approval',
      'commercial_terms_under_review',
    ]);
    const awaitingVerificationStates = new Set<string>([
      'email_verification_required',
      'identity_verification_required',
      'corporate_verification_required',
      'awaiting_broker_approval',
      'commercial_terms_under_review',
    ]);
    const approvedStates = new Set<string>([
      'partnership_approved',
      'referral_links_received',
      'referral_links_verified',
      'compliance_review_required',
      'commercial_activation_eligible',
      'commercial_activation_authorised',
      'partnership_active',
    ]);

    const brokersResearched = allRows.filter((r) => r.has_affiliate_programme !== 'research_pending').length;
    const missingIntelCount = Math.max(0, publishedBrokersCount - allRows.length);

    const metrics = {
      totalBrokersInUniverse: publishedBrokersCount,
      brokersResearched,
      initialResearchCompleted: brokersResearched,
      brokersResearchPending: allRows.filter((r) => r.has_affiliate_programme === 'research_pending').length + missingIntelCount,
      confirmedProgrammes: allRows.filter((r) => r.has_affiliate_programme === 'confirmed').length,
      programmeAvailabilityVerified: allRows.filter(
        (r) => r.has_affiliate_programme === 'confirmed' || r.has_affiliate_programme === 'confirmed_unavailable'
      ).length,
      verifiedOfficialRecords: allRows.filter((r) => r.verification_status === 'verified_official').length,
      partialOfficialRecords: allRows.filter((r) => r.verification_status === 'partial_official').length,
      noSuitableProgramme: allRows.filter((r) => r.has_affiliate_programme === 'confirmed_unavailable').length,
      directConfirmationRequired: allRows.filter(
        (r) => r.has_affiliate_programme === 'direct_confirmation_required' || r.lifecycle_state === 'direct_confirmation_required'
      ).length,
      corporateEligible: allRows.filter((r) =>
        ['confirmed_accepted', 'accepted_with_conditions'].includes(r.corporate_eligibility_status)
      ).length,
      individualEligible: allRows.filter((r) =>
        ['confirmed_accepted', 'accepted_with_conditions'].includes(r.individual_eligibility_status)
      ).length,
      bothStructuresSupported: allRows.filter(
        (r) =>
          ['confirmed_accepted', 'accepted_with_conditions'].includes(r.corporate_eligibility_status) &&
          ['confirmed_accepted', 'accepted_with_conditions'].includes(r.individual_eligibility_status)
      ).length,
      ukApplicantEligibilityVerified: allRows.filter(
        (r) =>
          ['confirmed_accepted', 'accepted_with_conditions'].includes(r.corporate_uk_accepted) ||
          ['confirmed_accepted', 'accepted_with_conditions'].includes(r.individual_uk_accepted)
      ).length,
      topquestPreferredEligible: allRows.filter((r) =>
        ['confirmed_accepted', 'accepted_with_conditions'].includes(r.topquest_eligibility_assessment)
      ).length,
      applicationReady: allRows.filter((r) => r.lifecycle_state === 'application_eligibility_established').length,
      existingPartnershipsCount,
      applicationsPrepared: allRows.filter((r) => ['application_prepared', 'owner_review_required'].includes(r.lifecycle_state)).length,
      applicationsSubmitted: allRows.filter((r) => inProgressSubmissionStates.has(r.lifecycle_state)).length,
      awaitingVerificationOrApproval: allRows.filter((r) => awaitingVerificationStates.has(r.lifecycle_state)).length,
      partnershipsApproved: allRows.filter((r) => approvedStates.has(r.lifecycle_state)).length,
      complianceReviewPending: allRows.filter(
        (r) => r.lifecycle_state === 'compliance_review_required' || (r.financial_promotion_compliance_flag === 1 && approvedStates.has(r.lifecycle_state))
      ).length,
      commercialActivationEligible: allRows.filter((r) =>
        ['commercial_activation_eligible', 'commercial_activation_authorised', 'partnership_active'].includes(r.lifecycle_state)
      ).length,
      commercialActivationAuthorised: allRows.filter(
        (r) =>
          (r.active_referral_link_count || 0) > 0 ||
          ['commercial_activation_authorised', 'partnership_active'].includes(r.lifecycle_state)
      ).length,
      activeAffiliateLinksCount: allRows.filter((r) => (r.active_referral_link_count || 0) > 0).length,
      preservedExistingLinksCount: allRows.filter((r) => Boolean(r.preserved_existing_link)).length,
      sharedNetworkConsolidatedBrokers: allRows.filter((r) => r.affiliate_network_id !== null && r.network_type === 'shared_network').length,
      openResearchTasks: openResearchTasksCount,
      quickWinCount: allRows.filter((r) => (r.priority_override || r.priority_tier) === 'quick_win').length,
      highPriorityCount: allRows.filter((r) => (r.priority_override || r.priority_tier) === 'high').length,
    };

    // Filtering
    const q = String(req.query.q || '').trim().toLowerCase();
    const availability = String(req.query.availability || '');
    const corporateEligibility = String(req.query.corporateEligibility || '');
    const individualEligibility = String(req.query.individualEligibility || '');
    const lifecycleState = String(req.query.lifecycleState || '');
    const simpleStatus = String(req.query.simpleStatus || '');
    const priorityTier = String(req.query.priorityTier || '');
    const networkId = String(req.query.networkId || '');
    const existingOnly = req.query.existingOnly === 'true';
    const complianceFlagOnly = req.query.complianceFlagOnly === 'true';
    const commercialModel = String(req.query.commercialModel || '');
    const sortBy = String(req.query.sortBy || 'priority_desc');
    const sortColumn = typeof req.query.sortColumn === 'string' ? req.query.sortColumn : undefined;
    const sortDir = typeof req.query.sortDir === 'string' ? req.query.sortDir : undefined;

    let filtered = allRows.filter((row) => {
      if (q) {
        const hay = `${row.broker_name} ${row.broker_slug} ${row.programme_name} ${row.network_name || ''} ${row.tracking_platform_name} ${row.recommended_next_action}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (availability && row.has_affiliate_programme !== availability) return false;
      if (corporateEligibility && row.corporate_eligibility_status !== corporateEligibility) return false;
      if (individualEligibility && row.individual_eligibility_status !== individualEligibility) return false;
      if (lifecycleState && row.lifecycle_state !== lifecycleState) return false;
      if (simpleStatus && row.simple_status !== simpleStatus) return false;
      if (priorityTier && (row.priority_override || row.priority_tier) !== priorityTier) return false;
      if (networkId === 'direct' && row.affiliate_network_id !== null) return false;
      if (networkId && networkId !== 'direct' && String(row.affiliate_network_id || '') !== networkId) return false;
      if (existingOnly && !(row.existing_relationship_count && row.existing_relationship_count > 0)) return false;
      if (req.query.liveLinksOnly === 'true' && !((row.active_referral_link_count || 0) > 0 || row.preserved_existing_link)) return false;
      if (complianceFlagOnly && row.financial_promotion_compliance_flag !== 1) return false;
      if (commercialModel) {
        const models = safeJsonParse<string[]>(row.commercial_models_json, []);
        if (!models.includes(commercialModel)) return false;
      }
      return true;
    });

    const sortSpec = parseDirectorySortBy(sortBy, sortColumn, sortDir);
    filtered = sortPartnershipDirectoryRows(filtered, sortSpec);

    const networks = db.prepare('SELECT id, slug, name, network_type FROM affiliate_networks ORDER BY name ASC').all();

    res.json({
      globalCommercialActive,
      metrics,
      totalFiltered: filtered.length,
      brokers: filtered,
      networks,
    });
  });

  // 2. SINGLE BROKER FULL PARTNERSHIP DOSSIER + APPLICATION PREP PACKAGE
  router.get('/api/admin/partnerships/brokers/:brokerId', requireRole('commercial', 'compliance', 'researcher'), (req, res) => {
    const brokerId = Number(req.params.brokerId);
    if (!Number.isInteger(brokerId) || brokerId <= 0) {
      res.status(400).json({ error: 'Invalid broker ID.' });
      return;
    }

    const broker = db
      .prepare('SELECT id, slug, name, headquarters, official_website, admission_status, publication_status, commercial_enabled FROM brokers WHERE id = ?')
      .get(brokerId) as Record<string, any> | undefined;
    if (!broker) {
      res.status(404).json({ error: 'Broker not found.' });
      return;
    }

    let intel = db
      .prepare('SELECT * FROM broker_affiliate_intelligence WHERE broker_id = ?')
      .get(brokerId) as BrokerAffiliateIntelligenceRecord | undefined;

    if (!intel) {
      ensureBrokerQueuedForAffiliateResearch(db, brokerId, broker.name, req.admin!.email, req.admin!.role);
      intel = db
        .prepare('SELECT * FROM broker_affiliate_intelligence WHERE broker_id = ?')
        .get(brokerId) as BrokerAffiliateIntelligenceRecord;
    }

    const entities = db
      .prepare(
        `SELECT le.id, le.legal_name, le.verification_status, j.name as jurisdiction_name, j.iso2,
                rl.licence_number, r.abbreviation as regulator_abbr
         FROM legal_entities le
         JOIN jurisdictions j ON j.id = le.jurisdiction_id
         LEFT JOIN regulatory_licences rl ON rl.legal_entity_id = le.id
         LEFT JOIN regulators r ON r.id = rl.regulator_id
         WHERE le.broker_id = ?
         ORDER BY le.id ASC`
      )
      .all(brokerId);

    const hasExtTable = hasAutomationExtTable(db);
    const relationships = (hasExtTable
      ? db
          .prepare(
            `SELECT bp.*, le.legal_name as legal_entity_name,
                    bpa.submission_date, bpa.application_reference, bpa.verification_status,
                    bpa.partnership_approval_status, bpa.broker_response_summary,
                    bpa.outstanding_actions, bpa.contractual_requirements,
                    bpa.manager_name, bpa.manager_email, bpa.manager_contact_notes,
                    bpa.api_integration_notes, bpa.last_external_update_at, bpa.last_external_actor
             FROM broker_partnerships bp
             LEFT JOIN legal_entities le ON le.id = bp.legal_entity_id
             LEFT JOIN broker_partnership_automation_ext bpa ON bpa.partnership_id = bp.id
             WHERE bp.broker_id = ?
             ORDER BY bp.is_existing_relationship DESC, bp.id DESC`
          )
          .all(brokerId)
      : db
          .prepare(
            `SELECT bp.*, le.legal_name as legal_entity_name
             FROM broker_partnerships bp
             LEFT JOIN legal_entities le ON le.id = bp.legal_entity_id
             WHERE bp.broker_id = ?
             ORDER BY bp.is_existing_relationship DESC, bp.id DESC`
          )
          .all(brokerId)) as BrokerPartnershipRecord[];

    const network = intel.affiliate_network_id
      ? (db.prepare('SELECT * FROM affiliate_networks WHERE id = ?').get(intel.affiliate_network_id) as AffiliateNetworkRecord | undefined) || null
      : null;

    const evidence = db
      .prepare('SELECT * FROM partnership_evidence WHERE broker_id = ? ORDER BY verification_date DESC, id DESC')
      .all(brokerId);

    const lifecycleEvents = db
      .prepare('SELECT * FROM partnership_lifecycle_events WHERE broker_id = ? ORDER BY id DESC LIMIT 50')
      .all(brokerId);

    const tasks = db
      .prepare('SELECT * FROM partnership_research_tasks WHERE broker_id = ? ORDER BY id DESC')
      .all(brokerId);

    const canAccessPrivateOwnerData = ['super_admin', 'commercial', 'compliance'].includes(req.admin!.role);

    const visibleRelationships = canAccessPrivateOwnerData
      ? relationships
      : relationships.map((r) => ({
          ...r,
          applicant_identity: '[Restricted to Commercial / Compliance / Super Admin]',
          external_affiliate_id: '',
          application_reference: '',
          negotiated_terms_summary: '[Restricted to Commercial / Compliance / Super Admin]',
          manager_name: '',
          manager_email: '',
          manager_contact_notes: '',
          broker_response_summary: '',
          notes: 'Existing partnership recorded (private commercial details restricted for researcher role).',
        }));

    const availableNetworks = db
      .prepare('SELECT id, slug, name, network_type FROM affiliate_networks ORDER BY network_type ASC, name ASC')
      .all();

    let applicationPackage = null;
    let publisherAccounts: NetworkPublisherAccountRecord[] = [];
    let impactSyncRecords: ExternalNetworkSyncRecord[] = [];
    if (canAccessPrivateOwnerData) {
      const profiles = db.prepare('SELECT * FROM partner_profiles ORDER BY is_preferred DESC, id ASC').all() as PartnerProfileRecord[];
      const channels = db.prepare('SELECT * FROM marketing_channels ORDER BY id ASC').all() as MarketingChannelRecord[];
      publisherAccounts = db
        .prepare(
          `SELECT npa.*, an.name as network_name, an.slug as network_slug
           FROM network_publisher_accounts npa
           JOIN affiliate_networks an ON an.id = npa.affiliate_network_id
           ORDER BY npa.is_default DESC, npa.id ASC`
        )
        .all() as NetworkPublisherAccountRecord[];
      const allowMockImpactInExpress =
        process.env.NODE_ENV !== 'production' || process.env.YMG_ALLOW_MOCK_IMPACT === 'true';
      impactSyncRecords = db
        .prepare(
          `SELECT * FROM external_network_sync_records
           WHERE broker_id = ?${allowMockImpactInExpress ? '' : " AND synced_mode = 'live'"}
           ORDER BY synced_at DESC, id DESC LIMIT 20`
        )
        .all(brokerId) as ExternalNetworkSyncRecord[];

      const reqProfileType = String(req.query.profileType || '');
      const selectedProfileType =
        reqProfileType === 'corporate' || reqProfileType === 'individual' ? reqProfileType : undefined;
      const reqAddressType = String(req.query.addressType || '');
      const selectedAddressType = (ADDRESS_TYPES as readonly string[]).includes(reqAddressType)
        ? (reqAddressType as AddressType)
        : undefined;
      const reqTrack = String(req.query.programmeTrack || '');
      const selectedProgrammeTrack =
        reqTrack === 'affiliate' || reqTrack === 'shared_network' || reqTrack === 'ib' ? reqTrack : undefined;

      applicationPackage = buildApplicationPackage({
        intel,
        brokerName: broker.name,
        brokerSlug: broker.slug,
        profiles,
        channels,
        existingRelationships: relationships,
        network,
        publisherAccounts,
        selectedProfileType,
        selectedAddressType,
        selectedProgrammeTrack,
      });
    }

    let affiliateLink: Record<string, unknown> | null = null;
    if (canAccessPrivateOwnerData) {
      const linkRow = db
        .prepare(
          `SELECT rl.*, ap.agreement_status, ap.promotional_restrictions
           FROM referral_links rl
           LEFT JOIN affiliate_programmes ap ON ap.id = rl.programme_id
           WHERE rl.broker_id = ?
           ORDER BY rl.link_enabled DESC, rl.updated_at DESC, rl.id DESC
           LIMIT 1`
        )
        .get(brokerId) as any;
      const primaryRel = relationships[0] || null;
      const preservedExistingWebsiteUrl = /[?&](camp|ref|aff|bta|partner|clickid)=|\/rc\/|\/go\/|\/visit\//i.test(
        broker.official_website || ''
      )
        ? broker.official_website
        : null;

      const deriveApprovalStatus = (): 'approved' | 'pending' | 'suspended' | 'terminated' => {
        if (linkRow?.agreement_status === 'suspended' || primaryRel?.lifecycle_state === 'partnership_suspended') {
          return 'suspended';
        }
        if (linkRow?.agreement_status === 'expired' || primaryRel?.lifecycle_state === 'partnership_terminated') {
          return 'terminated';
        }
        if (
          linkRow?.agreement_status === 'active' ||
          linkRow?.link_enabled === 1 ||
          primaryRel?.lifecycle_state === 'partnership_approved' ||
          primaryRel?.lifecycle_state === 'partnership_active' ||
          preservedExistingWebsiteUrl
        ) {
          return 'approved';
        }
        return 'pending';
      };

      affiliateLink = {
        id: linkRow?.id ?? null,
        programmeId: linkRow?.programme_id ?? null,
        referralCode: linkRow?.referral_code ?? null,
        referralUrl: linkRow?.destination_url ?? '',
        enabled: linkRow?.link_enabled === 1,
        approvalStatus: deriveApprovalStatus(),
        applicantType: primaryRel?.applicant_type || (intel.preferred_applicant_type === 'individual' ? 'individual' : 'corporate'),
        externalAffiliateId: primaryRel?.external_affiliate_id || '',
        restrictionsNote: linkRow?.promotional_restrictions || intel.promotional_restrictions || '',
        disclosure: linkRow?.required_disclosure || '',
        riskWarning: linkRow?.required_risk_warning || '',
        publicRedirectPath: linkRow?.referral_code ? `/api/referrals/go/${linkRow.referral_code}` : null,
        preservedExistingWebsiteUrl,
        updatedAt: linkRow?.updated_at ?? primaryRel?.updated_at ?? null,
      };
    }

    const activeManagedLinkCount = (
      db.prepare('SELECT COUNT(*) as c FROM referral_links WHERE broker_id = ? AND link_enabled = 1').get(brokerId) as { c: number }
    ).c;
    const hasPreservedWebsiteLink = /[?&](camp|ref|aff|bta|partner|clickid)=|\/rc\/|\/go\/|\/visit\//i.test(
      broker.official_website || ''
    );
    const hasLivePublicLink = activeManagedLinkCount > 0 || hasPreservedWebsiteLink;
    const simpleStatus = mapLifecycleToSimpleStatus(intel.lifecycle_state, hasLivePublicLink);

    const primaryAdminRel = relationships[0] || null;
    const adminRecord = canAccessPrivateOwnerData
      ? {
          partnership_id: primaryAdminRel?.id ?? null,
          lifecycle_state: (primaryAdminRel?.lifecycle_state || intel.lifecycle_state) as PartnershipLifecycleState,
          submission_date: primaryAdminRel?.submission_date ?? null,
          application_reference: primaryAdminRel?.application_reference || primaryAdminRel?.external_affiliate_id || '',
          verification_status: primaryAdminRel?.verification_status || 'not_started',
          partnership_approval_status:
            primaryAdminRel?.partnership_approval_status ||
            mapLifecycleToExtApprovalStatus((primaryAdminRel?.lifecycle_state || intel.lifecycle_state) as PartnershipLifecycleState) ||
            'pending',
          broker_response_summary: primaryAdminRel?.broker_response_summary || '',
          outstanding_actions: primaryAdminRel?.outstanding_actions || intel.recommended_next_action || '',
          contractual_requirements: primaryAdminRel?.contractual_requirements || '',
          manager_name: primaryAdminRel?.manager_name || '',
          manager_email: primaryAdminRel?.manager_email || '',
          manager_contact_notes: primaryAdminRel?.manager_contact_notes || '',
          api_integration_notes: primaryAdminRel?.api_integration_notes || '',
          follow_up_date: primaryAdminRel?.follow_up_date ?? intel.follow_up_date ?? null,
          notes: primaryAdminRel?.notes || '',
          last_external_update_at: primaryAdminRel?.last_external_update_at ?? null,
          last_external_actor: primaryAdminRel?.last_external_actor || '',
          updated_at: primaryAdminRel?.updated_at ?? intel.updated_at ?? null,
        }
      : null;

    res.json({
      globalCommercialActive: isGlobalCommercialActive(db),
      broker,
      intelligence: { ...intel, simple_status: simpleStatus },
      simpleStatus,
      simpleStatusLabel: SIMPLE_STATUS_LABELS[simpleStatus],
      hasLivePublicLink,
      allowedNextStates: getAllowedNextStates(intel.lifecycle_state),
      entities,
      relationships: visibleRelationships,
      adminRecord,
      network,
      availableNetworks,
      publisherAccounts,
      impactSyncRecords,
      evidence,
      lifecycleEvents,
      tasks,
      applicationPackage,
      affiliateLink,
    });
  });

  // 2B. SIMPLE OWNER-CONTROLLED AFFILIATE LINK SAVE / PUBLISH / UPDATE
  const affiliateLinkUpsertSchema = z.object({
    applicantType: z.enum(['corporate', 'individual']).default('corporate'),
    approvalStatus: z.enum(['approved', 'pending', 'suspended', 'terminated']).default('approved'),
    referralUrl: z.string().trim().max(600),
    enabled: z.boolean().default(false),
    externalAffiliateId: z.string().trim().max(120).optional().default(''),
    restrictionsNote: z.string().trim().max(1500).optional().default(''),
    disclosure: z.string().trim().max(1000).optional().default(''),
    riskWarning: z.string().trim().max(1000).optional().default(''),
  });

  router.put('/api/admin/partnerships/brokers/:brokerId/affiliate-link', requireRole('commercial'), (req, res) => {
    const brokerId = Number(req.params.brokerId);
    if (!Number.isInteger(brokerId) || brokerId <= 0) {
      res.status(400).json({ error: 'Invalid broker ID.' });
      return;
    }

    const parsed = affiliateLinkUpsertSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid affiliate link payload.', details: parsed.error.flatten() });
      return;
    }

    const d = parsed.data;
    if (d.enabled && d.approvalStatus !== 'approved') {
      res.status(400).json({
        error: 'Partnership approval status must be set to Approved before enabling the public affiliate link.',
      });
      return;
    }
    if ((d.enabled || d.referralUrl.length > 0) && !isSafeHttpUrl(d.referralUrl)) {
      res.status(400).json({ error: 'Affiliate referral URL must be a valid http:// or https:// address.' });
      return;
    }
    if (d.enabled && !d.referralUrl) {
      res.status(400).json({ error: 'An approved affiliate referral URL is required before enabling the link.' });
      return;
    }

    const broker = db.prepare('SELECT id, slug, name, official_website FROM brokers WHERE id = ?').get(brokerId) as
      | { id: number; slug: string; name: string; official_website: string }
      | undefined;
    if (!broker) {
      res.status(404).json({ error: 'Broker not found.' });
      return;
    }

    const intel = db
      .prepare('SELECT id, programme_name, lifecycle_state FROM broker_affiliate_intelligence WHERE broker_id = ?')
      .get(brokerId) as { id: number; programme_name: string; lifecycle_state: string } | undefined;

    const agreementStatus =
      d.approvalStatus === 'approved'
        ? 'active'
        : d.approvalStatus === 'suspended'
        ? 'suspended'
        : d.approvalStatus === 'terminated'
        ? 'expired'
        : 'pending';
    const nextLifecycleState: PartnershipLifecycleState = d.enabled
      ? 'partnership_active'
      : d.approvalStatus === 'suspended'
      ? 'partnership_suspended'
      : d.approvalStatus === 'terminated'
      ? 'partnership_terminated'
      : d.approvalStatus === 'approved'
      ? 'partnership_approved'
      : 'awaiting_broker_approval';

    const defaultDisclosure =
      d.disclosure ||
      'Affiliate disclosure: Your Market Gateway may earn a referral fee if you open an account via an enabled partner link. Commercial relationships do not influence our independent research, regulatory assessments, or broker rankings.';
    const defaultRiskWarning =
      d.riskWarning ||
      'Trading leveraged financial instruments (including forex and CFDs) carries a high risk of losing money rapidly. Ensure you understand how these products work and whether you can afford to take the high risk of losing your money.';

    let linkId = 0;
    let programmeId = 0;
    let referralCode = `${broker.slug}-partner`;

    const tx = db.transaction(() => {
      // 1. Resolve or create affiliate_programmes row
      const existingProg = db
        .prepare('SELECT id FROM affiliate_programmes WHERE broker_id = ? ORDER BY id DESC LIMIT 1')
        .get(brokerId) as { id: number } | undefined;
      const entityRow =
        (db.prepare('SELECT id, jurisdiction_id FROM legal_entities WHERE broker_id = ? ORDER BY id ASC LIMIT 1').get(brokerId) as
          | { id: number; jurisdiction_id: number }
          | undefined) ||
        (db.prepare('SELECT id, jurisdiction_id FROM legal_entities ORDER BY id ASC LIMIT 1').get() as {
          id: number;
          jurisdiction_id: number;
        });
      const productRow =
        (db.prepare("SELECT id FROM financial_products WHERE slug IN ('forex','cfds') ORDER BY id ASC LIMIT 1").get() as
          | { id: number }
          | undefined) || (db.prepare('SELECT id FROM financial_products ORDER BY id ASC LIMIT 1').get() as { id: number });

      if (existingProg) {
        programmeId = existingProg.id;
        db.prepare(
          `UPDATE affiliate_programmes
           SET agreement_status = ?, compliance_status = ?, campaign_enabled = ?,
               affiliate_id = ?, promotional_restrictions = ?,
               required_disclosure = ?, required_risk_warning = ?, updated_at = datetime('now')
           WHERE id = ?`
        ).run(
          agreementStatus,
          d.approvalStatus === 'approved' ? 'approved' : 'pending',
          d.enabled ? 1 : 0,
          d.externalAffiliateId,
          d.restrictionsNote,
          defaultDisclosure,
          defaultRiskWarning,
          programmeId
        );
      } else {
        const progInfo = db
          .prepare(
            `INSERT INTO affiliate_programmes (
              broker_id, legal_entity_id, programme_name, affiliate_id,
              agreement_status, compliance_status, promotional_restrictions,
              required_disclosure, required_risk_warning, campaign_enabled, notes
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            brokerId,
            entityRow.id,
            intel?.programme_name || `${broker.name} Partner Programme`,
            d.externalAffiliateId,
            agreementStatus,
            d.approvalStatus === 'approved' ? 'approved' : 'pending',
            d.restrictionsNote,
            defaultDisclosure,
            defaultRiskWarning,
            d.enabled ? 1 : 0,
            'Managed directly via YMG Owner Partnership Dashboard.'
          );
        programmeId = Number(progInfo.lastInsertRowid);
      }

      // 2. Resolve or create primary referral_links row
      const existingLink = db
        .prepare('SELECT id, referral_code FROM referral_links WHERE broker_id = ? ORDER BY link_enabled DESC, id DESC LIMIT 1')
        .get(brokerId) as { id: number; referral_code: string } | undefined;

      if (existingLink) {
        linkId = existingLink.id;
        referralCode = existingLink.referral_code;
        db.prepare(
          `UPDATE referral_links
           SET programme_id = ?, destination_url = ?, link_enabled = ?, compliance_approved = ?,
               required_disclosure = ?, required_risk_warning = ?, updated_at = datetime('now')
           WHERE id = ?`
        ).run(
          programmeId,
          d.referralUrl,
          d.enabled ? 1 : 0,
          d.approvalStatus === 'approved' ? 1 : 0,
          defaultDisclosure,
          defaultRiskWarning,
          linkId
        );
      } else if (d.referralUrl) {
        const codeTaken = db.prepare('SELECT id FROM referral_links WHERE referral_code = ?').get(referralCode);
        if (codeTaken) {
          referralCode = `${broker.slug}-partner-${Date.now().toString(36)}`;
        }
        const linkInfo = db
          .prepare(
            `INSERT INTO referral_links (
              programme_id, broker_id, legal_entity_id, jurisdiction_id, product_id,
              customer_category, referral_code, campaign_name, destination_url,
              link_enabled, compliance_approved, required_disclosure, required_risk_warning
            ) VALUES (?, ?, ?, ?, ?, 'retail', ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            programmeId,
            brokerId,
            entityRow.id,
            entityRow.jurisdiction_id,
            productRow.id,
            referralCode,
            `${broker.name} Owner Partner Link`,
            d.referralUrl,
            d.enabled ? 1 : 0,
            d.approvalStatus === 'approved' ? 1 : 0,
            defaultDisclosure,
            defaultRiskWarning
          );
        linkId = Number(linkInfo.lastInsertRowid);
      }

      // 3. Synchronise broker_partnerships record (without creating duplicates)
      const existingRel = db
        .prepare('SELECT id, lifecycle_state FROM broker_partnerships WHERE broker_id = ? ORDER BY is_existing_relationship DESC, id ASC LIMIT 1')
        .get(brokerId) as { id: number; lifecycle_state: string } | undefined;
      const applicantIdentity = d.applicantType === 'corporate' ? 'Topquest Limited' : 'Owner Individual Account';

      let resolvedPartnershipId: number;
      if (existingRel) {
        resolvedPartnershipId = existingRel.id;
        db.prepare(
          `UPDATE broker_partnerships
           SET applicant_type = ?, existing_affiliate_programme_id = ?,
               external_affiliate_id = CASE WHEN ? != '' THEN ? ELSE external_affiliate_id END,
               lifecycle_state = ?, referral_link_verified = ?,
               compliance_review_status = CASE WHEN ? = 'approved' THEN 'approved' ELSE compliance_review_status END,
               owner_activation_authorised = ?, commercial_activation_eligible = ?,
               updated_at = datetime('now')
           WHERE id = ?`
        ).run(
          d.applicantType,
          programmeId,
          d.externalAffiliateId,
          d.externalAffiliateId,
          nextLifecycleState,
          d.referralUrl ? 1 : 0,
          d.approvalStatus,
          d.enabled ? 1 : 0,
          d.approvalStatus === 'approved' ? 1 : 0,
          existingRel.id
        );
      } else {
        const relInsert = db.prepare(
          `INSERT INTO broker_partnerships (
            broker_id, intelligence_id, legal_entity_id, existing_affiliate_programme_id,
            relationship_name, programme_operator, applicant_type, applicant_identity,
            provenance, is_existing_relationship, external_affiliate_id,
            lifecycle_state, commercial_model, referral_link_verified,
            compliance_review_status, owner_activation_authorised, commercial_activation_eligible,
            duplicate_guard_key, notes
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ymg_application', 0, ?, ?, 'unconfirmed', ?, ?, ?, ?, ?, ?)`
        ).run(
          brokerId,
          intel?.id ?? null,
          entityRow.id,
          programmeId,
          `${broker.name} — ${d.applicantType === 'corporate' ? 'Corporate' : 'Individual'} Partnership`,
          intel?.programme_name || `${broker.name} Partner Programme`,
          d.applicantType,
          applicantIdentity,
          d.externalAffiliateId,
          nextLifecycleState,
          d.referralUrl ? 1 : 0,
          d.approvalStatus === 'approved' ? 'approved' : 'not_started',
          d.enabled ? 1 : 0,
          d.approvalStatus === 'approved' ? 1 : 0,
          `${broker.slug}:${d.applicantType}:owner-managed`,
          d.restrictionsNote
        );
        resolvedPartnershipId = Number(relInsert.lastInsertRowid);
      }

      // 3B. Phase 4B.6: Keep broker_partnership_automation_ext.partnership_approval_status consistent
      // with owner-approved affiliate link activation/suspension without overwriting correspondence or notes.
      if (hasAutomationExtTable(db)) {
        const syncedExtApprovalStatus = mapOwnerApprovalToExtStatus(d.approvalStatus);
        const existingExtRow = db
          .prepare('SELECT id FROM broker_partnership_automation_ext WHERE partnership_id = ?')
          .get(resolvedPartnershipId) as { id: number } | undefined;
        if (existingExtRow) {
          db.prepare(
            `UPDATE broker_partnership_automation_ext
             SET partnership_approval_status = ?,
                 application_reference = CASE WHEN ? != '' THEN ? ELSE application_reference END,
                 updated_at = datetime('now')
             WHERE partnership_id = ?`
          ).run(syncedExtApprovalStatus, d.externalAffiliateId, d.externalAffiliateId, resolvedPartnershipId);
        } else {
          db.prepare(
            `INSERT INTO broker_partnership_automation_ext (
              partnership_id, application_reference, partnership_approval_status, updated_at
            ) VALUES (?, ?, ?, datetime('now'))`
          ).run(resolvedPartnershipId, d.externalAffiliateId, syncedExtApprovalStatus);
        }
        if (syncedExtApprovalStatus === 'approved' || syncedExtApprovalStatus === 'suspended') {
          db.prepare(
            `UPDATE broker_partnership_automation_ext
             SET partnership_approval_status = ?,
                 updated_at = datetime('now')
             WHERE partnership_id IN (SELECT id FROM broker_partnerships WHERE broker_id = ?)`
          ).run(syncedExtApprovalStatus, brokerId);
        }
      }

      // 4. Update intelligence lifecycle state & promotional restrictions (never blocked by incomplete research)
      if (intel) {
        db.prepare(
          `UPDATE broker_affiliate_intelligence
           SET lifecycle_state = ?,
               promotional_restrictions = CASE WHEN ? != '' THEN ? ELSE promotional_restrictions END,
               updated_at = datetime('now')
           WHERE id = ?`
        ).run(nextLifecycleState, d.restrictionsNote, d.restrictionsNote, intel.id);

        db.prepare(
          `INSERT INTO partnership_lifecycle_events (
            broker_id, intelligence_id, from_state, to_state, action_type,
            actor_email, actor_role, owner_confirmed, notes
          ) VALUES (?, ?, ?, ?, 'owner_affiliate_link_update', ?, ?, 1, ?)`
        ).run(
          brokerId,
          intel.id,
          intel.lifecycle_state,
          nextLifecycleState,
          req.admin!.email,
          req.admin!.role,
          `Owner saved ${d.applicantType} affiliate link (${d.approvalStatus}, enabled=${d.enabled}).`
        );
      }
    });
    tx();

    recordAuditLog(db, req.admin!, 'UPSERT_BROKER_AFFILIATE_LINK', 'referral_links', linkId || brokerId, {
      brokerId,
      brokerSlug: broker.slug,
      applicantType: d.applicantType,
      approvalStatus: d.approvalStatus,
      enabled: d.enabled,
      referralCode,
    });

    res.json({
      ok: true,
      affiliateLink: {
        id: linkId || null,
        programmeId,
        referralCode: linkId ? referralCode : null,
        referralUrl: d.referralUrl,
        enabled: d.enabled,
        approvalStatus: d.approvalStatus,
        applicantType: d.applicantType,
        externalAffiliateId: d.externalAffiliateId,
        restrictionsNote: d.restrictionsNote,
        publicRedirectPath: linkId ? `/api/referrals/go/${referralCode}` : null,
      },
      lifecycleState: nextLifecycleState,
    });
  });

  // 2C. FAST PER-BROKER SUSPEND / REACTIVATE AFFILIATE LINK TOGGLE
  router.post('/api/admin/partnerships/brokers/:brokerId/affiliate-link/toggle', requireRole('commercial'), (req, res) => {
    const brokerId = Number(req.params.brokerId);
    const parsed = z
      .object({
        enabled: z.boolean(),
        reason: z.string().trim().max(400).optional().default(''),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid toggle payload.' });
      return;
    }

    const link = db
      .prepare('SELECT id, programme_id, referral_code, destination_url FROM referral_links WHERE broker_id = ? ORDER BY id DESC LIMIT 1')
      .get(brokerId) as { id: number; programme_id: number; referral_code: string; destination_url: string } | undefined;
    if (!link) {
      res.status(404).json({ error: 'No affiliate link is configured for this broker yet. Enter an approved affiliate URL first.' });
      return;
    }
    if (parsed.data.enabled && !isSafeHttpUrl(link.destination_url)) {
      res.status(400).json({ error: 'Cannot enable affiliate link because the saved destination URL is invalid.' });
      return;
    }

    const nextState: PartnershipLifecycleState = parsed.data.enabled ? 'partnership_active' : 'partnership_suspended';
    const tx = db.transaction(() => {
      db.prepare("UPDATE referral_links SET link_enabled = ?, updated_at = datetime('now') WHERE id = ?").run(
        parsed.data.enabled ? 1 : 0,
        link.id
      );
      db.prepare(
        "UPDATE affiliate_programmes SET campaign_enabled = ?, agreement_status = ?, updated_at = datetime('now') WHERE id = ?"
      ).run(parsed.data.enabled ? 1 : 0, parsed.data.enabled ? 'active' : 'suspended', link.programme_id);
      db.prepare(
        "UPDATE broker_partnerships SET owner_activation_authorised = ?, lifecycle_state = ?, updated_at = datetime('now') WHERE broker_id = ?"
      ).run(parsed.data.enabled ? 1 : 0, nextState, brokerId);
      if (hasAutomationExtTable(db)) {
        db.prepare(
          `UPDATE broker_partnership_automation_ext
           SET partnership_approval_status = ?, updated_at = datetime('now')
           WHERE partnership_id IN (SELECT id FROM broker_partnerships WHERE broker_id = ?)`
        ).run(parsed.data.enabled ? 'approved' : 'suspended', brokerId);
      }

      const intel = db
        .prepare('SELECT id, lifecycle_state FROM broker_affiliate_intelligence WHERE broker_id = ?')
        .get(brokerId) as { id: number; lifecycle_state: string } | undefined;
      if (intel) {
        db.prepare("UPDATE broker_affiliate_intelligence SET lifecycle_state = ?, updated_at = datetime('now') WHERE id = ?").run(
          nextState,
          intel.id
        );
        db.prepare(
          `INSERT INTO partnership_lifecycle_events (
            broker_id, intelligence_id, from_state, to_state, action_type,
            actor_email, actor_role, owner_confirmed, notes
          ) VALUES (?, ?, ?, ?, 'owner_affiliate_link_toggle', ?, ?, 1, ?)`
        ).run(
          brokerId,
          intel.id,
          intel.lifecycle_state,
          nextState,
          req.admin!.email,
          req.admin!.role,
          parsed.data.reason || (parsed.data.enabled ? 'Owner reactivated broker affiliate link.' : 'Owner suspended broker affiliate link.')
        );
      }
    });
    tx();

    recordAuditLog(db, req.admin!, 'TOGGLE_BROKER_AFFILIATE_LINK', 'referral_links', link.id, {
      brokerId,
      enabled: parsed.data.enabled,
      reason: parsed.data.reason,
    });

    res.json({
      ok: true,
      enabled: parsed.data.enabled,
      referralCode: link.referral_code,
      lifecycleState: nextState,
    });
  });

  // 2C-B. PHASE 4B.6 — SAFE ADMINISTRATIVE RECORD UPDATE (CORRESPONDENCE, CONTACTS, NOTES, FOLLOW-UP, VERIFIED APPROVAL)
  // Allows authorised updates for active (and non-active) partnerships WITHOUT altering active lifecycle_state or referral_links.
  const adminRecordPatchSchema = z.object({
    partnershipId: z.number().int().positive().optional(),
    submission_date: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/).or(z.literal('')).nullable().optional(),
    application_reference: z.string().trim().max(160).optional(),
    verification_status: z
      .enum(['not_started', 'pending', 'id_verified', 'address_verified', 'fully_verified', 'rejected'])
      .optional(),
    partnership_approval_status: z.enum(['pending', 'under_review', 'approved', 'rejected', 'suspended']).optional(),
    broker_response_summary: z.string().trim().max(3000).optional(),
    outstanding_actions: z.string().trim().max(2000).optional(),
    contractual_requirements: z.string().trim().max(2000).optional(),
    manager_name: z.string().trim().max(160).optional(),
    manager_email: z.string().trim().email().max(180).or(z.literal('')).optional(),
    manager_contact_notes: z.string().trim().max(1000).optional(),
    api_integration_notes: z.string().trim().max(2000).optional(),
    follow_up_date: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/).or(z.literal('')).nullable().optional(),
    notes: z.string().trim().max(3000).optional(),
  });

  router.patch('/api/admin/partnerships/brokers/:brokerId/admin-record', requireRole('commercial', 'compliance'), (req, res) => {
    const brokerId = Number(req.params.brokerId);
    if (!Number.isInteger(brokerId) || brokerId <= 0) {
      res.status(400).json({ error: 'Invalid broker ID.' });
      return;
    }

    const parsed = adminRecordPatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid administrative record update payload.', issues: parsed.error.issues });
      return;
    }

    const d = parsed.data;
    const forbidden = detectForbiddenSensitiveData(d as Record<string, unknown>);
    if (forbidden.length > 0) {
      res.status(400).json({ error: `Prohibited sensitive data detected: ${forbidden.join('; ')}` });
      return;
    }

    const broker = db
      .prepare('SELECT id, slug, name, official_website FROM brokers WHERE id = ?')
      .get(brokerId) as { id: number; slug: string; name: string; official_website: string } | undefined;
    if (!broker) {
      res.status(404).json({ error: 'Broker not found.' });
      return;
    }

    const intel = db
      .prepare('SELECT id, lifecycle_state, programme_name, preferred_applicant_type FROM broker_affiliate_intelligence WHERE broker_id = ?')
      .get(brokerId) as { id: number; lifecycle_state: string; programme_name: string; preferred_applicant_type: string } | undefined;

    let partnership = d.partnershipId
      ? (db
          .prepare('SELECT * FROM broker_partnerships WHERE id = ? AND broker_id = ?')
          .get(d.partnershipId, brokerId) as BrokerPartnershipRecord | undefined)
      : (db
          .prepare('SELECT * FROM broker_partnerships WHERE broker_id = ? ORDER BY is_existing_relationship DESC, id DESC LIMIT 1')
          .get(brokerId) as BrokerPartnershipRecord | undefined);

    if (d.partnershipId && !partnership) {
      res.status(404).json({ error: 'Specified partnership relationship not found for this broker.' });
      return;
    }

    const activeManagedCount = (
      db.prepare('SELECT COUNT(*) as c FROM referral_links WHERE broker_id = ? AND link_enabled = 1').get(brokerId) as { c: number }
    ).c;
    const hasPreservedLink = /[?&](camp|ref|aff|bta|partner|clickid)=|\/rc\/|\/go\/|\/visit\//i.test(
      broker.official_website || ''
    );
    const isActivePartnership =
      partnership?.lifecycle_state === 'partnership_active' ||
      intel?.lifecycle_state === 'partnership_active' ||
      activeManagedCount > 0 ||
      hasPreservedLink;

    if (
      isActivePartnership &&
      d.partnership_approval_status !== undefined &&
      d.partnership_approval_status !== 'approved'
    ) {
      res.status(400).json({
        error:
          'Active partnerships must retain verified "approved" approval status. Use the Affiliate Link Suspension control to suspend or disable an active partnership.',
      });
      return;
    }

    const normalizedSubmissionDate = d.submission_date === '' ? null : d.submission_date;
    const normalizedFollowUpDate = d.follow_up_date === '' ? null : d.follow_up_date;

    let resolvedPartnershipId = partnership?.id ?? 0;
    const preservedLifecycle = (partnership?.lifecycle_state || intel?.lifecycle_state || 'application_preparation_pending') as PartnershipLifecycleState;

    const tx = db.transaction(() => {
      if (!partnership) {
        const applicantType = intel?.preferred_applicant_type === 'individual' ? 'individual' : 'corporate';
        const ins = db
          .prepare(
            `INSERT INTO broker_partnerships (
              broker_id, intelligence_id, relationship_name, programme_operator,
              applicant_type, applicant_identity, provenance, is_existing_relationship,
              external_affiliate_id, lifecycle_state, follow_up_date, notes, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, 'ymg_application', 0, ?, ?, ?, ?, datetime('now'))`
          )
          .run(
            brokerId,
            intel?.id ?? null,
            `${broker.name} — ${applicantType === 'corporate' ? 'Corporate' : 'Individual'} Partnership`,
            intel?.programme_name || `${broker.name} Partner Programme`,
            applicantType,
            applicantType === 'corporate' ? 'Topquest Limited' : 'Owner Individual Account',
            d.application_reference ?? '',
            preservedLifecycle,
            normalizedFollowUpDate ?? null,
            d.notes ?? ''
          );
        resolvedPartnershipId = Number(ins.lastInsertRowid);
      } else {
        resolvedPartnershipId = partnership.id;
        const bpSets: string[] = ["updated_at = datetime('now')"];
        const bpVals: unknown[] = [];
        if (d.application_reference !== undefined) {
          bpSets.push('external_affiliate_id = ?');
          bpVals.push(d.application_reference);
        }
        if (d.follow_up_date !== undefined) {
          bpSets.push('follow_up_date = ?');
          bpVals.push(normalizedFollowUpDate ?? null);
        }
        if (d.notes !== undefined) {
          bpSets.push('notes = ?');
          bpVals.push(d.notes);
        }
        // Strictly NEVER modify lifecycle_state, owner_activation_authorised, or referral_links here!
        if (bpVals.length > 0) {
          bpVals.push(resolvedPartnershipId);
          db.prepare(`UPDATE broker_partnerships SET ${bpSets.join(', ')} WHERE id = ?`).run(...bpVals);
        }
      }

      const existingExt = db
        .prepare('SELECT id FROM broker_partnership_automation_ext WHERE partnership_id = ?')
        .get(resolvedPartnershipId) as { id: number } | undefined;

      if (!existingExt) {
        db.prepare(
          `INSERT INTO broker_partnership_automation_ext (
            partnership_id, submission_date, application_reference, verification_status,
            partnership_approval_status, broker_response_summary, outstanding_actions,
            contractual_requirements, manager_name, manager_email, manager_contact_notes,
            api_integration_notes, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))`
        ).run(
          resolvedPartnershipId,
          normalizedSubmissionDate ?? null,
          d.application_reference ?? '',
          d.verification_status ?? 'not_started',
          d.partnership_approval_status ?? (isActivePartnership ? 'approved' : 'pending'),
          d.broker_response_summary ?? '',
          d.outstanding_actions ?? '',
          d.contractual_requirements ?? '',
          d.manager_name ?? '',
          d.manager_email ?? '',
          d.manager_contact_notes ?? '',
          d.api_integration_notes ?? ''
        );
      } else {
        const extSets: string[] = ["updated_at = datetime('now')"];
        const extVals: unknown[] = [];
        if (d.submission_date !== undefined) {
          extSets.push('submission_date = ?');
          extVals.push(normalizedSubmissionDate ?? null);
        }
        if (d.application_reference !== undefined) {
          extSets.push('application_reference = ?');
          extVals.push(d.application_reference);
        }
        if (d.verification_status !== undefined) {
          extSets.push('verification_status = ?');
          extVals.push(d.verification_status);
        }
        if (d.partnership_approval_status !== undefined) {
          extSets.push('partnership_approval_status = ?');
          extVals.push(d.partnership_approval_status);
        }
        if (d.broker_response_summary !== undefined) {
          extSets.push('broker_response_summary = ?');
          extVals.push(d.broker_response_summary);
        }
        if (d.outstanding_actions !== undefined) {
          extSets.push('outstanding_actions = ?');
          extVals.push(d.outstanding_actions);
        }
        if (d.contractual_requirements !== undefined) {
          extSets.push('contractual_requirements = ?');
          extVals.push(d.contractual_requirements);
        }
        if (d.manager_name !== undefined) {
          extSets.push('manager_name = ?');
          extVals.push(d.manager_name);
        }
        if (d.manager_email !== undefined) {
          extSets.push('manager_email = ?');
          extVals.push(d.manager_email);
        }
        if (d.manager_contact_notes !== undefined) {
          extSets.push('manager_contact_notes = ?');
          extVals.push(d.manager_contact_notes);
        }
        if (d.api_integration_notes !== undefined) {
          extSets.push('api_integration_notes = ?');
          extVals.push(d.api_integration_notes);
        }
        if (extVals.length > 0) {
          extVals.push(resolvedPartnershipId);
          db.prepare(`UPDATE broker_partnership_automation_ext SET ${extSets.join(', ')} WHERE partnership_id = ?`).run(
            ...extVals
          );
        }
      }

      if (intel) {
        const intelSets: string[] = ["updated_at = datetime('now')"];
        const intelVals: unknown[] = [];
        if (d.follow_up_date !== undefined) {
          intelSets.push('follow_up_date = ?');
          intelVals.push(normalizedFollowUpDate ?? null);
        }
        if (d.outstanding_actions !== undefined) {
          intelSets.push('recommended_next_action = ?');
          intelVals.push(d.outstanding_actions.slice(0, 500));
        }
        if (intelVals.length > 0) {
          intelVals.push(intel.id);
          db.prepare(`UPDATE broker_affiliate_intelligence SET ${intelSets.join(', ')} WHERE id = ?`).run(...intelVals);
        }

        db.prepare(
          `INSERT INTO partnership_lifecycle_events (
            broker_id, intelligence_id, partnership_id, from_state, to_state,
            action_type, actor_email, actor_role, owner_confirmed, notes
          ) VALUES (?, ?, ?, ?, ?, 'admin_record_update', ?, ?, 1, ?)`
        ).run(
          brokerId,
          intel.id,
          resolvedPartnershipId,
          preservedLifecycle,
          preservedLifecycle,
          req.admin!.email,
          req.admin!.role,
          d.broker_response_summary || d.notes || 'Updated partnership administrative record without altering commercial status.'
        );
      }
    });
    tx();

    recordAuditLog(db, req.admin!, 'UPDATE_PARTNERSHIP_ADMIN_RECORD', 'broker_partnership', resolvedPartnershipId, {
      brokerId,
      brokerSlug: broker.slug,
      preservedLifecycle,
      isActivePartnership,
      updatedFields: Object.keys(d).filter((k) => k !== 'partnershipId' && (d as Record<string, unknown>)[k] !== undefined),
    });

    const updatedRow = db
      .prepare(
        `SELECT bp.id as partnership_id, bp.lifecycle_state, bp.follow_up_date, bp.notes,
                bp.external_affiliate_id, bp.updated_at,
                bpa.submission_date, bpa.application_reference, bpa.verification_status,
                bpa.partnership_approval_status, bpa.broker_response_summary,
                bpa.outstanding_actions, bpa.contractual_requirements,
                bpa.manager_name, bpa.manager_email, bpa.manager_contact_notes,
                bpa.api_integration_notes, bpa.last_external_update_at, bpa.last_external_actor
         FROM broker_partnerships bp
         LEFT JOIN broker_partnership_automation_ext bpa ON bpa.partnership_id = bp.id
         WHERE bp.id = ?`
      )
      .get(resolvedPartnershipId);

    res.json({
      ok: true,
      partnershipId: resolvedPartnershipId,
      lifecycleState: preservedLifecycle,
      activeStatusPreserved: isActivePartnership,
      adminRecord: updatedRow,
    });
  });

  // 2D. REMOVE CUSTOM MANAGED AFFILIATE LINK (SUPER_ADMIN ONLY; NEVER MODIFIES brokers.official_website)
  router.delete('/api/admin/partnerships/brokers/:brokerId/affiliate-link', requireRole(), (req, res) => {
    const brokerId = Number(req.params.brokerId);
    const existing = db.prepare('SELECT id, referral_code FROM referral_links WHERE broker_id = ?').all(brokerId) as Array<{
      id: number;
      referral_code: string;
    }>;
    if (existing.length === 0) {
      res.status(404).json({ error: 'No managed affiliate link found for this broker.' });
      return;
    }
    db.prepare('DELETE FROM referral_links WHERE broker_id = ?').run(brokerId);
    recordAuditLog(db, req.admin!, 'DELETE_BROKER_AFFILIATE_LINK', 'referral_links', brokerId, {
      removedCodes: existing.map((e) => e.referral_code),
    });
    res.json({ ok: true, removedCount: existing.length });
  });

  // 3. UPDATE BROKER AFFILIATE INTELLIGENCE RECORD
  const intelPatchSchema = z.object({
    has_affiliate_programme: z.enum(PROGRAMME_AVAILABILITY_STATUSES).optional(),
    programme_name: z.string().trim().max(200).optional(),
    programme_type: z.enum(PROGRAMME_TYPES).optional(),
    ib_accepts_publishers: z.enum(ELIGIBILITY_STATUSES).optional(),
    programme_operator: z.string().trim().max(200).optional(),
    contracting_entity_name: z.string().trim().max(240).optional(),
    affiliate_registration_url: z.string().trim().max(400).optional(),
    partner_portal_url: z.string().trim().max(400).optional(),
    ib_programme_url: z.string().trim().max(400).optional(),
    corporate_application_url: z.string().trim().max(400).optional(),
    individual_application_url: z.string().trim().max(400).optional(),
    contact_email: z.string().trim().max(200).optional(),
    partnership_department_contact: z.string().trim().max(240).optional(),
    affiliate_network_id: z.number().int().positive().nullable().optional(),
    tracking_platform_name: z.string().trim().max(120).optional(),
    partner_countries_accepted: z.string().trim().max(600).optional(),
    referred_client_countries_accepted: z.string().trim().max(600).optional(),
    website_publisher_requirements: z.string().trim().max(1000).optional(),
    min_traffic_requirements: z.string().trim().max(400).optional(),
    onboarding_procedure: z.string().trim().max(1500).optional(),
    estimated_approval_time: z.string().trim().max(200).optional(),
    advertised_commission_summary: z.string().trim().max(1000).optional(),
    payment_frequency: z.string().trim().max(200).optional(),
    min_payout_threshold: z.string().trim().max(200).optional(),
    promotional_restrictions: z.string().trim().max(1500).optional(),
    financial_promotion_compliance_flag: z.boolean().optional(),
    terms_url: z.string().trim().max(400).optional(),
    individual_eligibility_status: z.enum(ELIGIBILITY_STATUSES).optional(),
    individual_uk_accepted: z.enum(ELIGIBILITY_STATUSES).optional(),
    corporate_eligibility_status: z.enum(ELIGIBILITY_STATUSES).optional(),
    corporate_uk_accepted: z.enum(ELIGIBILITY_STATUSES).optional(),
    topquest_eligibility_assessment: z.enum(ELIGIBILITY_STATUSES).optional(),
    preferred_applicant_type: z.enum(['corporate', 'individual', 'review_existing', 'undecided', 'not_applicable']).optional(),
    preferred_applicant_reasoning: z.string().trim().max(1200).optional(),
    priority_override: z.enum(PRIORITY_TIERS).nullable().optional(),
    recommended_next_action: z.string().trim().max(800).optional(),
    follow_up_date: z.string().trim().max(30).nullable().optional(),
    verification_status: z.enum(VERIFICATION_STATUSES).optional(),
    research_confidence: z.enum(['high', 'medium', 'low', 'pending']).optional(),
    research_limitations: z.string().trim().max(1500).optional(),
  });

  router.patch('/api/admin/partnerships/brokers/:brokerId', requireRole('commercial', 'compliance', 'researcher'), (req, res) => {
    const brokerId = Number(req.params.brokerId);
    const parsed = intelPatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid affiliate intelligence update payload.', details: parsed.error.flatten() });
      return;
    }

    const d = parsed.data;
    const urlChecks = [
      d.affiliate_registration_url,
      d.partner_portal_url,
      d.ib_programme_url,
      d.corporate_application_url,
      d.individual_application_url,
      d.terms_url,
    ];
    if (urlChecks.some((u) => !isOptionalSafeUrl(u))) {
      res.status(400).json({ error: 'All provided URLs must use http:// or https://.' });
      return;
    }

    const existing = db
      .prepare('SELECT * FROM broker_affiliate_intelligence WHERE broker_id = ?')
      .get(brokerId) as BrokerAffiliateIntelligenceRecord | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Broker affiliate intelligence record not found.' });
      return;
    }

    const updates: string[] = [];
    const values: unknown[] = [];
    for (const [k, v] of Object.entries(d)) {
      if (v === undefined) continue;
      if (k === 'financial_promotion_compliance_flag') {
        updates.push('financial_promotion_compliance_flag = ?');
        values.push(v ? 1 : 0);
      } else {
        updates.push(`${k} = ?`);
        values.push(v);
      }
    }

    if (updates.length > 0) {
      updates.push("last_researched_at = date('now')");
      updates.push("updated_at = datetime('now')");
      values.push(brokerId);
      db.prepare(`UPDATE broker_affiliate_intelligence SET ${updates.join(', ')} WHERE broker_id = ?`).run(...values);
    }

    // Recompute transparent priority score & tier
    const updated = db
      .prepare('SELECT * FROM broker_affiliate_intelligence WHERE broker_id = ?')
      .get(brokerId) as BrokerAffiliateIntelligenceRecord;
    const hasExisting = (
      db.prepare('SELECT COUNT(*) as c FROM broker_partnerships WHERE broker_id = ? AND is_existing_relationship = 1').get(brokerId) as { c: number }
    ).c > 0;
    const verifiedEntities = (
      db.prepare("SELECT COUNT(*) as c FROM legal_entities WHERE broker_id = ? AND verification_status = 'verified'").get(brokerId) as { c: number }
    ).c;
    const network = updated.affiliate_network_id
      ? (db.prepare('SELECT * FROM affiliate_networks WHERE id = ?').get(updated.affiliate_network_id) as AffiliateNetworkRecord | undefined) || null
      : null;

    const prio = computePartnershipPriority({
      intel: updated,
      hasExistingRelationship: hasExisting,
      network,
      verifiedEntityCount: verifiedEntities,
    });

    db.prepare(
      `UPDATE broker_affiliate_intelligence SET priority_score = ?, priority_tier = ?, priority_explanation = ?, updated_at = datetime('now') WHERE broker_id = ?`
    ).run(prio.score, prio.tier, prio.explanation, brokerId);

    recordAuditLog(db, req.admin!, 'UPDATE_PARTNERSHIP_INTELLIGENCE', 'broker_affiliate_intelligence', brokerId, d);
    res.json({ ok: true, priority: prio });
  });

  // 4. SIMPLIFIED DIRECT PARTNERSHIP STATUS UPDATE (Phase 4A.1)
  const transitionSchema = z
    .object({
      simpleStatus: z.enum(SIMPLE_PARTNERSHIP_STATUSES).optional(),
      toState: z.enum(LIFECYCLE_STATES).optional(),
      partnershipId: z.number().int().positive().nullable().optional(),
      ownerConfirmed: z.boolean().optional().default(true),
      applicationDate: z.string().trim().refine((value) => !value || isValidApplicationDate(value), { message: 'Application date must be a valid YYYY-MM-DD date.' }).optional().default(''),
      expectedResponseDate: z.string().trim().max(30).optional().default(''),
      confirmationReference: z.string().trim().max(200).optional().default(''),
      evidenceReference: z.string().trim().max(500).optional().default(''),
      nextAction: z.string().trim().max(600).optional().default(''),
      notes: z.string().trim().max(1500).optional().default(''),
    })
    .refine((d) => Boolean(d.simpleStatus || d.toState), {
      message: 'Either simpleStatus or toState is required.',
    });

  router.post('/api/admin/partnerships/brokers/:brokerId/transition', requireRole('commercial', 'compliance'), (req, res) => {
    const brokerId = Number(req.params.brokerId);
    const parsed = transitionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid partnership status update payload.', details: parsed.error.flatten() });
      return;
    }

    const d = parsed.data;
    const targetState: PartnershipLifecycleState = d.simpleStatus
      ? SIMPLE_TO_CANONICAL_LIFECYCLE[d.simpleStatus]
      : d.toState!;

    const broker = db.prepare('SELECT id, slug, name, official_website FROM brokers WHERE id = ?').get(brokerId) as
      | { id: number; slug: string; name: string; official_website: string }
      | undefined;
    if (!broker) {
      res.status(404).json({ error: 'Broker not found.' });
      return;
    }

    const intel = db
      .prepare('SELECT * FROM broker_affiliate_intelligence WHERE broker_id = ?')
      .get(brokerId) as BrokerAffiliateIntelligenceRecord | undefined;
    if (!intel) {
      res.status(404).json({ error: 'Broker affiliate intelligence record not found.' });
      return;
    }

    const partnership = d.partnershipId
      ? (db.prepare('SELECT * FROM broker_partnerships WHERE id = ? AND broker_id = ?').get(d.partnershipId, brokerId) as BrokerPartnershipRecord | undefined)
      : undefined;
    if (d.partnershipId && !partnership) {
      res.status(404).json({ error: 'Referenced partnership record not found for this broker.' });
      return;
    }

    const fromState = (partnership ? partnership.lifecycle_state : intel.lifecycle_state) as PartnershipLifecycleState;
    const globalActive = isGlobalCommercialActive(db);

    if (
      (targetState === 'commercial_activation_authorised' || targetState === 'partnership_active') &&
      !['super_admin', 'commercial'].includes(req.admin!.role)
    ) {
      res.status(403).json({ error: 'Only Super Admin or Commercial role may set Active publication status.' });
      return;
    }

    const activeManagedCount = (
      db.prepare('SELECT COUNT(*) as c FROM referral_links WHERE broker_id = ? AND link_enabled = 1').get(brokerId) as { c: number }
    ).c;
    const hasPreservedLink = /[?&](camp|ref|aff|bta|partner|clickid)=|\/rc\/|\/go\/|\/visit\//i.test(
      broker.official_website || ''
    );
    const hasLivePublicLink = activeManagedCount > 0 || hasPreservedLink;

    const check = validateLifecycleTransition({
      fromState,
      toState: targetState,
      ownerConfirmed: d.ownerConfirmed,
      globalCommercialActive: globalActive,
      hasLivePublicLink,
    });

    if (!check.allowed) {
      res.status(400).json({ error: check.reason, requiresOwnerConfirmation: check.requiresOwnerConfirmation });
      return;
    }

    const hasExtTable = hasAutomationExtTable(db);
    let datePartnershipId: number | null = null;
    if (d.applicationDate) {
      if (!hasExtTable) {
        res.status(409).json({ error: 'Application date storage is unavailable. Complete the partnership metadata migration first.' });
        return;
      }
      const candidates = partnership ? [partnership] : db.prepare(
        'SELECT id FROM broker_partnerships WHERE broker_id = ? LIMIT 2'
      ).all(brokerId) as { id: number }[];
      const dateRelationship = resolveApplicationDateRelationship(candidates, d.partnershipId ?? null);
      if (!dateRelationship) {
        res.status(400).json({ error: 'Select or create a partnership relationship before recording an application date.' });
        return;
      }
      datePartnershipId = dateRelationship.id;
    }

    const referenceText = d.confirmationReference || d.evidenceReference || '';
    const noteParts: string[] = [];
    if (d.applicationDate) noteParts.push(`Application date: ${d.applicationDate}`);
    if (d.expectedResponseDate) noteParts.push(`Expected response: ${d.expectedResponseDate}`);
    if (d.nextAction) noteParts.push(`Next action: ${d.nextAction}`);
    if (d.notes) noteParts.push(d.notes);
    const combinedNotes = noteParts.join(' · ');

    const isPausingOrEnding = targetState === 'partnership_suspended' || targetState === 'partnership_terminated';

    const tx = db.transaction(() => {
      if (partnership) {
        db.prepare(
          `UPDATE broker_partnerships
           SET lifecycle_state = ?,
               follow_up_date = CASE WHEN ? != '' THEN ? ELSE follow_up_date END,
               updated_at = datetime('now')
           WHERE id = ?`
        ).run(targetState, d.expectedResponseDate, d.expectedResponseDate, partnership.id);
      }

      db.prepare(
        `UPDATE broker_affiliate_intelligence
         SET lifecycle_state = ?,
             follow_up_date = CASE WHEN ? != '' THEN ? ELSE follow_up_date END,
             recommended_next_action = CASE WHEN ? != '' THEN ? ELSE recommended_next_action END,
             updated_at = datetime('now')
         WHERE broker_id = ?`
      ).run(
        targetState,
        d.expectedResponseDate,
        d.expectedResponseDate,
        d.nextAction,
        d.nextAction,
        brokerId
      );

      // Keep Active publication truthful: suspending or terminating disables managed links
      // (without touching preserved brokers.official_website). Non-active statuses NEVER auto-enable links.
      if (isPausingOrEnding) {
        db.prepare("UPDATE referral_links SET link_enabled = 0, updated_at = datetime('now') WHERE broker_id = ?").run(brokerId);
        db.prepare(
          "UPDATE affiliate_programmes SET campaign_enabled = 0, agreement_status = ?, updated_at = datetime('now') WHERE broker_id = ?"
        ).run(targetState === 'partnership_terminated' ? 'expired' : 'suspended', brokerId);
      }

      const syncedExtFromTransition = mapLifecycleToExtApprovalStatus(targetState);
      if (datePartnershipId !== null) {
        db.prepare(UPSERT_APPLICATION_DATE_SQL).run(datePartnershipId, d.applicationDate, syncedExtFromTransition || 'pending');
      }
      if (syncedExtFromTransition && hasExtTable) {
        if (partnership) {
          db.prepare(
            `UPDATE broker_partnership_automation_ext
             SET partnership_approval_status = ?, updated_at = datetime('now')
             WHERE partnership_id = ?`
          ).run(syncedExtFromTransition, partnership.id);
        } else {
          db.prepare(
            `UPDATE broker_partnership_automation_ext
             SET partnership_approval_status = ?, updated_at = datetime('now')
             WHERE partnership_id IN (SELECT id FROM broker_partnerships WHERE broker_id = ?)`
          ).run(syncedExtFromTransition, brokerId);
        }
      }

      db.prepare(
        `INSERT INTO partnership_lifecycle_events (
          broker_id, intelligence_id, partnership_id, from_state, to_state,
          action_type, actor_email, actor_role, owner_confirmed, evidence_reference, notes
        ) VALUES (?, ?, ?, ?, ?, 'status_update', ?, ?, ?, ?, ?)`
      ).run(
        brokerId,
        intel.id,
        partnership?.id ?? null,
        fromState,
        targetState,
        req.admin!.email,
        req.admin!.role,
        d.ownerConfirmed ? 1 : 0,
        referenceText,
        combinedNotes
      );
    });
    tx();

    const effectiveLiveLink = isPausingOrEnding ? hasPreservedLink : hasLivePublicLink;
    const resolvedSimpleStatus = mapLifecycleToSimpleStatus(targetState, effectiveLiveLink);

    recordAuditLog(db, req.admin!, 'PARTNERSHIP_LIFECYCLE_TRANSITION', 'broker_affiliate_intelligence', brokerId, {
      fromState,
      toState: targetState,
      simpleStatus: resolvedSimpleStatus,
      partnershipId: partnership?.id ?? null,
      applicationDate: d.applicationDate || null,
      applicationDatePartnershipId: datePartnershipId,
      expectedResponseDate: d.expectedResponseDate || null,
      confirmationReference: referenceText || null,
      nextAction: d.nextAction || null,
    });

    res.json({
      ok: true,
      fromState,
      toState: targetState,
      simpleStatus: resolvedSimpleStatus,
      simpleStatusLabel: SIMPLE_STATUS_LABELS[resolvedSimpleStatus],
      hasLivePublicLink: effectiveLiveLink,
      allowedNextStates: getAllowedNextStates(targetState),
    });
  });

  // 5. CREATE PARTNERSHIP RELATIONSHIP (WITH STRICT DUPLICATE-REGISTRATION PROTECTION)
  const relationshipCreateSchema = z.object({
    broker_id: z.number().int().positive(),
    legal_entity_id: z.number().int().positive().nullable().optional(),
    affiliate_network_id: z.number().int().positive().nullable().optional(),
    partner_profile_id: z.number().int().positive().nullable().optional(),
    relationship_name: z.string().trim().min(2).max(200),
    programme_operator: z.string().trim().max(200).optional().default(''),
    contracting_counterparty: z.string().trim().max(240).optional().default(''),
    applicant_type: z.enum(['individual', 'corporate']),
    applicant_identity: z.string().trim().min(2).max(200),
    provenance: z.enum(['owner_supplied', 'ymg_application', 'verified_official', 'network_registration']).default('owner_supplied'),
    is_existing_relationship: z.boolean().default(false),
    external_affiliate_id: z.string().trim().max(120).optional().default(''),
    approved_channels: z.array(z.string().trim().max(120)).optional().default([]),
    permitted_jurisdictions: z.array(z.string().trim().max(120)).optional().default([]),
    permitted_products: z.array(z.string().trim().max(120)).optional().default([]),
    commercial_model: z.enum(COMMERCIAL_MODELS).default('unconfirmed'),
    negotiated_terms_summary: z.string().trim().max(1500).optional().default(''),
    follow_up_date: z.string().trim().max(30).nullable().optional(),
    notes: z.string().trim().max(2000).optional().default(''),
    allowSeparateArrangement: z.boolean().optional().default(false),
  });

  router.post('/api/admin/partnerships/relationships', requireRole('commercial', 'compliance'), (req, res) => {
    const parsed = relationshipCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid partnership relationship payload.', details: parsed.error.flatten() });
      return;
    }

    const d = parsed.data;
    const broker = db.prepare('SELECT id, slug, name FROM brokers WHERE id = ?').get(d.broker_id) as
      | { id: number; slug: string; name: string }
      | undefined;
    if (!broker) {
      res.status(404).json({ error: 'Broker not found.' });
      return;
    }

    // Duplicate registration protection (Section 9)
    const existingList = db
      .prepare('SELECT * FROM broker_partnerships WHERE broker_id = ?')
      .all(d.broker_id) as BrokerPartnershipRecord[];

    if (existingList.length > 0 && !d.allowSeparateArrangement) {
      res.status(409).json({
        error: `Duplicate registration blocked: ${broker.name} already has ${existingList.length} recorded partnership relationship(s). Confirm existing account status or explicitly authorise a separate arrangement (e.g. distinct corporate/legal-entity contract).`,
        existingRelationships: existingList.map((r) => ({
          id: r.id,
          relationship_name: r.relationship_name,
          applicant_type: r.applicant_type,
          external_affiliate_id: r.external_affiliate_id,
          provenance: r.provenance,
        })),
      });
      return;
    }

    const intel = db
      .prepare('SELECT id FROM broker_affiliate_intelligence WHERE broker_id = ?')
      .get(d.broker_id) as { id: number } | undefined;

    const lifecycleState: PartnershipLifecycleState = d.is_existing_relationship
      ? 'existing_partnership_identified'
      : 'application_preparation_pending';
    const guardKey = `${broker.slug}:${d.applicant_type}:${d.external_affiliate_id || Date.now().toString(36)}`;

    // Existing owner-supplied relationships NEVER start as verified, approved, or commercially active
    const info = db
      .prepare(
        `INSERT INTO broker_partnerships (
          broker_id, intelligence_id, legal_entity_id, affiliate_network_id, partner_profile_id,
          relationship_name, programme_operator, contracting_counterparty, applicant_type, applicant_identity,
          provenance, is_existing_relationship, external_affiliate_id,
          approved_channels_json, permitted_jurisdictions_json, permitted_products_json,
          lifecycle_state, commercial_model, negotiated_terms_summary,
          referral_link_verified, compliance_review_status, owner_activation_authorised, commercial_activation_eligible,
          duplicate_guard_key, follow_up_date, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'not_started', 0, 0, ?, ?, ?)`
      )
      .run(
        d.broker_id,
        intel?.id ?? null,
        d.legal_entity_id ?? null,
        d.affiliate_network_id ?? null,
        d.partner_profile_id ?? null,
        d.relationship_name,
        d.programme_operator,
        d.contracting_counterparty,
        d.applicant_type,
        d.applicant_identity,
        d.provenance,
        d.is_existing_relationship ? 1 : 0,
        d.external_affiliate_id,
        JSON.stringify(d.approved_channels),
        JSON.stringify(d.permitted_jurisdictions),
        JSON.stringify(d.permitted_products),
        lifecycleState,
        d.commercial_model,
        d.negotiated_terms_summary,
        guardKey,
        d.follow_up_date ?? null,
        d.notes
      );

    const partnershipId = Number(info.lastInsertRowid);

    if (d.is_existing_relationship && intel) {
      db.prepare(
        `UPDATE broker_affiliate_intelligence
         SET lifecycle_state = 'existing_partnership_identified',
             preferred_applicant_type = 'review_existing',
             updated_at = datetime('now')
         WHERE id = ?`
      ).run(intel.id);
    }

    db.prepare(
      `INSERT INTO partnership_lifecycle_events (
        broker_id, intelligence_id, partnership_id, from_state, to_state,
        action_type, actor_email, actor_role, owner_confirmed, notes
      ) VALUES (?, ?, ?, '', ?, 'create_relationship', ?, ?, 1, ?)`
    ).run(
      d.broker_id,
      intel?.id ?? null,
      partnershipId,
      lifecycleState,
      req.admin!.email,
      req.admin!.role,
      `Recorded ${d.provenance} ${d.applicant_type} relationship '${d.relationship_name}'.`
    );

    recordAuditLog(db, req.admin!, 'CREATE_BROKER_PARTNERSHIP', 'broker_partnerships', partnershipId, {
      broker_id: d.broker_id,
      applicant_type: d.applicant_type,
      provenance: d.provenance,
      is_existing: d.is_existing_relationship,
    });

    res.status(201).json({ id: partnershipId, lifecycle_state: lifecycleState });
  });

  // 6. UPDATE PARTNERSHIP RELATIONSHIP
  const relationshipPatchSchema = z.object({
    relationship_name: z.string().trim().min(2).max(200).optional(),
    applicant_type: z.enum(['individual', 'corporate']).optional(),
    applicant_identity: z.string().trim().max(200).optional(),
    contracting_counterparty: z.string().trim().max(240).optional(),
    external_affiliate_id: z.string().trim().max(120).optional(),
    approved_channels: z.array(z.string().trim().max(120)).optional(),
    permitted_jurisdictions: z.array(z.string().trim().max(120)).optional(),
    permitted_products: z.array(z.string().trim().max(120)).optional(),
    commercial_model: z.enum(COMMERCIAL_MODELS).optional(),
    negotiated_terms_summary: z.string().trim().max(1500).optional(),
    agreement_effective_date: z.string().trim().max(30).nullable().optional(),
    agreement_expiry_date: z.string().trim().max(30).nullable().optional(),
    termination_provisions: z.string().trim().max(1000).optional(),
    referral_link_verified: z.boolean().optional(),
    compliance_review_status: z.enum(['not_started', 'pending', 'legal_review_flagged', 'approved', 'rejected']).optional(),
    owner_activation_authorised: z.boolean().optional(),
    follow_up_date: z.string().trim().max(30).nullable().optional(),
    notes: z.string().trim().max(2000).optional(),
  });

  router.patch('/api/admin/partnerships/relationships/:id', requireRole('commercial', 'compliance'), (req, res) => {
    const id = Number(req.params.id);
    const parsed = relationshipPatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid partnership update payload.', details: parsed.error.flatten() });
      return;
    }

    const existing = db.prepare('SELECT * FROM broker_partnerships WHERE id = ?').get(id) as BrokerPartnershipRecord | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Partnership record not found.' });
      return;
    }

    if (parsed.data.compliance_review_status && !['compliance', 'super_admin'].includes(req.admin!.role)) {
      res.status(403).json({ error: 'Only Compliance or Super Admin may modify compliance review status.' });
      return;
    }

    if (parsed.data.owner_activation_authorised === true) {
      if (req.admin!.role !== 'super_admin') {
        res.status(403).json({ error: 'Only Super Admin may authorise commercial activation.' });
        return;
      }
      if (!isGlobalCommercialActive(db)) {
        res.status(400).json({
          error: 'Cannot authorise partnership activation while Global Platform commercial switch is disabled (fail-closed safeguard).',
        });
        return;
      }
    }

    const updates: string[] = [];
    const values: unknown[] = [];
    const d = parsed.data;

    if (d.relationship_name !== undefined) { updates.push('relationship_name = ?'); values.push(d.relationship_name); }
    if (d.applicant_type !== undefined) { updates.push('applicant_type = ?'); values.push(d.applicant_type); }
    if (d.applicant_identity !== undefined) { updates.push('applicant_identity = ?'); values.push(d.applicant_identity); }
    if (d.contracting_counterparty !== undefined) { updates.push('contracting_counterparty = ?'); values.push(d.contracting_counterparty); }
    if (d.external_affiliate_id !== undefined) { updates.push('external_affiliate_id = ?'); values.push(d.external_affiliate_id); }
    if (d.approved_channels !== undefined) { updates.push('approved_channels_json = ?'); values.push(JSON.stringify(d.approved_channels)); }
    if (d.permitted_jurisdictions !== undefined) { updates.push('permitted_jurisdictions_json = ?'); values.push(JSON.stringify(d.permitted_jurisdictions)); }
    if (d.permitted_products !== undefined) { updates.push('permitted_products_json = ?'); values.push(JSON.stringify(d.permitted_products)); }
    if (d.commercial_model !== undefined) { updates.push('commercial_model = ?'); values.push(d.commercial_model); }
    if (d.negotiated_terms_summary !== undefined) { updates.push('negotiated_terms_summary = ?'); values.push(d.negotiated_terms_summary); }
    if (d.agreement_effective_date !== undefined) { updates.push('agreement_effective_date = ?'); values.push(d.agreement_effective_date); }
    if (d.agreement_expiry_date !== undefined) { updates.push('agreement_expiry_date = ?'); values.push(d.agreement_expiry_date); }
    if (d.termination_provisions !== undefined) { updates.push('termination_provisions = ?'); values.push(d.termination_provisions); }
    if (d.referral_link_verified !== undefined) { updates.push('referral_link_verified = ?'); values.push(d.referral_link_verified ? 1 : 0); }
    if (d.compliance_review_status !== undefined) { updates.push('compliance_review_status = ?'); values.push(d.compliance_review_status); }
    if (d.owner_activation_authorised !== undefined) { updates.push('owner_activation_authorised = ?'); values.push(d.owner_activation_authorised ? 1 : 0); }
    if (d.follow_up_date !== undefined) { updates.push('follow_up_date = ?'); values.push(d.follow_up_date); }
    if (d.notes !== undefined) { updates.push('notes = ?'); values.push(d.notes); }

    if (updates.length > 0) {
      updates.push("updated_at = datetime('now')");
      values.push(id);
      db.prepare(`UPDATE broker_partnerships SET ${updates.join(', ')} WHERE id = ?`).run(...values);
      recordAuditLog(db, req.admin!, 'UPDATE_BROKER_PARTNERSHIP', 'broker_partnerships', id, d);
    }

    res.json({ ok: true });
  });

  // 7. PARTNERSHIP EVIDENCE PROVENANCE
  const evidenceSchema = z.object({
    broker_id: z.number().int().positive().nullable().optional(),
    partnership_id: z.number().int().positive().nullable().optional(),
    affiliate_network_id: z.number().int().positive().nullable().optional(),
    source_type: z
      .enum([
        'official_broker_website',
        'official_affiliate_page',
        'official_partner_portal',
        'official_terms',
        'official_network_page',
        'regulatory_authority',
        'owner_supplied',
        'secondary_lead',
      ])
      .default('official_affiliate_page'),
    source_url: z.string().trim().url().max(500),
    source_title: z.string().trim().max(240).optional().default(''),
    verified_fact: z.string().trim().min(5).max(1500),
    confidence: z.enum(['high', 'medium', 'low']).default('medium'),
    verification_date: z.string().trim().min(8).max(20).optional(),
    review_due_date: z.string().trim().max(20).nullable().optional(),
    status: z.enum(['verified', 'owner_supplied_unverified', 'secondary_lead', 'stale', 'conflicting']).default('verified'),
    notes: z.string().trim().max(1000).optional().default(''),
  });

  router.post('/api/admin/partnerships/evidence', requireRole('commercial', 'compliance', 'researcher'), (req, res) => {
    const parsed = evidenceSchema.safeParse(req.body);
    if (!parsed.success || !isSafeHttpUrl(parsed.data.source_url)) {
      res.status(400).json({ error: 'Invalid partnership evidence payload or unsafe URL.' });
      return;
    }

    const d = parsed.data;
    const intel = d.broker_id
      ? (db.prepare('SELECT id FROM broker_affiliate_intelligence WHERE broker_id = ?').get(d.broker_id) as { id: number } | undefined)
      : undefined;

    const info = db
      .prepare(
        `INSERT INTO partnership_evidence (
          broker_id, intelligence_id, partnership_id, affiliate_network_id,
          source_type, source_url, source_title, verified_fact, confidence,
          verification_date, review_due_date, status, notes, recorded_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        d.broker_id ?? null,
        intel?.id ?? null,
        d.partnership_id ?? null,
        d.affiliate_network_id ?? null,
        d.source_type,
        d.source_url,
        d.source_title,
        d.verified_fact,
        d.confidence,
        d.verification_date || new Date().toISOString().slice(0, 10),
        d.review_due_date ?? null,
        d.status,
        d.notes,
        req.admin!.email
      );

    const id = Number(info.lastInsertRowid);
    recordAuditLog(db, req.admin!, 'CREATE_PARTNERSHIP_EVIDENCE', 'partnership_evidence', id, {
      broker_id: d.broker_id ?? null,
      source_type: d.source_type,
    });
    res.status(201).json({ id });
  });

  // 7B. UPDATE EXISTING PARTNERSHIP EVIDENCE RECORD
  router.patch('/api/admin/partnerships/evidence/:id', requireRole('commercial', 'compliance', 'researcher'), (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid evidence ID.' });
      return;
    }
    const patchSchema = evidenceSchema.partial();
    const parsed = patchSchema.safeParse(req.body);
    if (!parsed.success || (parsed.data.source_url !== undefined && !isSafeHttpUrl(parsed.data.source_url))) {
      res.status(400).json({ error: 'Invalid evidence update payload or unsafe URL.' });
      return;
    }
    const existing = db.prepare('SELECT id FROM partnership_evidence WHERE id = ?').get(id);
    if (!existing) {
      res.status(404).json({ error: 'Evidence record not found.' });
      return;
    }
    const d = parsed.data;
    const updates: string[] = [];
    const values: unknown[] = [];
    if (d.source_type !== undefined) { updates.push('source_type = ?'); values.push(d.source_type); }
    if (d.source_url !== undefined) { updates.push('source_url = ?'); values.push(d.source_url); }
    if (d.source_title !== undefined) { updates.push('source_title = ?'); values.push(d.source_title); }
    if (d.verified_fact !== undefined) { updates.push('verified_fact = ?'); values.push(d.verified_fact); }
    if (d.confidence !== undefined) { updates.push('confidence = ?'); values.push(d.confidence); }
    if (d.verification_date !== undefined) { updates.push('verification_date = ?'); values.push(d.verification_date); }
    if (d.review_due_date !== undefined) { updates.push('review_due_date = ?'); values.push(d.review_due_date); }
    if (d.status !== undefined) { updates.push('status = ?'); values.push(d.status); }
    if (d.notes !== undefined) { updates.push('notes = ?'); values.push(d.notes); }

    if (updates.length > 0) {
      values.push(id);
      db.prepare(`UPDATE partnership_evidence SET ${updates.join(', ')} WHERE id = ?`).run(...values);
      recordAuditLog(db, req.admin!, 'UPDATE_PARTNERSHIP_EVIDENCE', 'partnership_evidence', id, d);
    }
    res.json({ ok: true });
  });

  // 8. AFFILIATE NETWORKS, REUSABLE PUBLISHER ACCOUNTS & MULTI-BROKER CONSOLIDATION
  router.get('/api/admin/partnerships/networks', requireRole('commercial', 'compliance', 'researcher'), (req, res) => {
    const networks = db.prepare('SELECT * FROM affiliate_networks ORDER BY network_type ASC, name ASC').all() as AffiliateNetworkRecord[];
    const links = db
      .prepare(
        `SELECT bai.affiliate_network_id, b.id as broker_id, b.name as broker_name, b.slug as broker_slug,
                bai.lifecycle_state, bai.corporate_eligibility_status, bai.priority_tier
         FROM broker_affiliate_intelligence bai
         JOIN brokers b ON b.id = bai.broker_id
         WHERE bai.affiliate_network_id IS NOT NULL AND b.publication_status = 'published'
         ORDER BY b.name ASC`
      )
      .all() as Array<{ affiliate_network_id: number; broker_id: number; broker_name: string; broker_slug: string; lifecycle_state: string; corporate_eligibility_status: string; priority_tier: string }>;

    const canViewAccounts = ['super_admin', 'commercial', 'compliance'].includes(req.admin!.role);
    const accounts = canViewAccounts
      ? (db
          .prepare(
            `SELECT npa.*, an.name as network_name, an.slug as network_slug
             FROM network_publisher_accounts npa
             JOIN affiliate_networks an ON an.id = npa.affiliate_network_id
             ORDER BY npa.is_default DESC, npa.id ASC`
          )
          .all() as NetworkPublisherAccountRecord[])
      : [];

    const byNetwork = new Map<number, typeof links>();
    for (const l of links) {
      const arr = byNetwork.get(l.affiliate_network_id) || [];
      arr.push(l);
      byNetwork.set(l.affiliate_network_id, arr);
    }
    const accountsByNetwork = new Map<number, NetworkPublisherAccountRecord[]>();
    for (const a of accounts) {
      const arr = accountsByNetwork.get(a.affiliate_network_id) || [];
      arr.push(a);
      accountsByNetwork.set(a.affiliate_network_id, arr);
    }

    res.json({
      networks: networks.map((n) => ({
        ...n,
        participating_broker_count: (byNetwork.get(n.id) || []).length,
        participating_brokers: byNetwork.get(n.id) || [],
        publisher_accounts: accountsByNetwork.get(n.id) || [],
      })),
    });
  });

  // 8B. REUSABLE SHARED NETWORK PUBLISHER ACCOUNTS CRUD (NO CREDENTIALS STORED)
  const networkAccountSchema = z.object({
    account_name: z.string().trim().min(2).max(160),
    applicant_type: z.enum(['corporate', 'individual', 'unverified']).default('unverified'),
    partner_profile_id: z.number().int().positive().nullable().optional(),
    account_identifier: z.string().trim().max(200).optional().default(''),
    account_status: z.enum(['not_registered', 'pending_verification', 'active', 'suspended', 'inactive']).default('pending_verification'),
    reusability_confirmed: z.boolean().optional().default(false),
    reusability_notes: z.string().trim().max(1500).optional().default(''),
    is_default: z.boolean().optional().default(false),
    portal_url: z.string().trim().max(400).optional().default(''),
    notes: z.string().trim().max(1500).optional().default(''),
  });

  router.post('/api/admin/partnerships/networks/:networkId/accounts', requireRole('commercial', 'compliance'), (req, res) => {
    const networkId = Number(req.params.networkId);
    const network = db.prepare('SELECT id, slug, name FROM affiliate_networks WHERE id = ?').get(networkId) as
      | { id: number; slug: string; name: string }
      | undefined;
    if (!network) {
      res.status(404).json({ error: 'Affiliate network not found.' });
      return;
    }
    const parsed = networkAccountSchema.safeParse(req.body);
    if (!parsed.success || !isOptionalSafeUrl(parsed.data.portal_url)) {
      res.status(400).json({ error: 'Invalid publisher account payload or unsafe URL.' });
      return;
    }
    const sensitiveFindings = detectForbiddenSensitiveData(parsed.data as Record<string, unknown>);
    if (sensitiveFindings.length > 0) {
      res.status(400).json({
        error: 'Do not store passwords, API secrets, or banking details in publisher account notes.',
        findings: sensitiveFindings,
      });
      return;
    }
    const d = parsed.data;
    const baseSlug = slugify(`${network.slug}-${d.account_name}-${d.applicant_type}`);
    const exists = db.prepare('SELECT id FROM network_publisher_accounts WHERE slug = ?').get(baseSlug);
    const finalSlug = exists ? `${baseSlug}-${Date.now().toString(36)}` : baseSlug;

    if (d.is_default) {
      db.prepare('UPDATE network_publisher_accounts SET is_default = 0 WHERE affiliate_network_id = ?').run(networkId);
    }

    const info = db
      .prepare(
        `INSERT INTO network_publisher_accounts (
          affiliate_network_id, slug, account_name, applicant_type, partner_profile_id,
          account_identifier, account_status, reusability_confirmed, reusability_notes,
          is_default, portal_url, last_verified_at, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, date('now'), ?)`
      )
      .run(
        networkId,
        finalSlug,
        d.account_name,
        d.applicant_type,
        d.partner_profile_id ?? null,
        d.account_identifier,
        d.account_status,
        d.reusability_confirmed ? 1 : 0,
        d.reusability_notes,
        d.is_default ? 1 : 0,
        d.portal_url,
        d.notes
      );
    const id = Number(info.lastInsertRowid);
    recordAuditLog(db, req.admin!, 'CREATE_NETWORK_PUBLISHER_ACCOUNT', 'network_publisher_accounts', id, {
      networkId,
      account_name: d.account_name,
      applicant_type: d.applicant_type,
    });
    res.status(201).json({ id, slug: finalSlug });
  });

  router.patch('/api/admin/partnerships/network-accounts/:id', requireRole('commercial', 'compliance'), (req, res) => {
    const id = Number(req.params.id);
    const existing = db
      .prepare('SELECT id, affiliate_network_id FROM network_publisher_accounts WHERE id = ?')
      .get(id) as { id: number; affiliate_network_id: number } | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Publisher account not found.' });
      return;
    }
    const parsed = networkAccountSchema.partial().safeParse(req.body);
    if (!parsed.success || !isOptionalSafeUrl(parsed.data.portal_url)) {
      res.status(400).json({ error: 'Invalid publisher account update payload or unsafe URL.' });
      return;
    }
    const sensitiveFindings = detectForbiddenSensitiveData(parsed.data as Record<string, unknown>);
    if (sensitiveFindings.length > 0) {
      res.status(400).json({
        error: 'Do not store passwords, API secrets, or banking details in publisher account notes.',
        findings: sensitiveFindings,
      });
      return;
    }
    const d = parsed.data;
    if (d.is_default) {
      db.prepare('UPDATE network_publisher_accounts SET is_default = 0 WHERE affiliate_network_id = ?').run(
        existing.affiliate_network_id
      );
    }
    const updates: string[] = [];
    const values: unknown[] = [];
    if (d.account_name !== undefined) { updates.push('account_name = ?'); values.push(d.account_name); }
    if (d.applicant_type !== undefined) { updates.push('applicant_type = ?'); values.push(d.applicant_type); }
    if (d.partner_profile_id !== undefined) { updates.push('partner_profile_id = ?'); values.push(d.partner_profile_id); }
    if (d.account_identifier !== undefined) { updates.push('account_identifier = ?'); values.push(d.account_identifier); }
    if (d.account_status !== undefined) { updates.push('account_status = ?'); values.push(d.account_status); }
    if (d.reusability_confirmed !== undefined) { updates.push('reusability_confirmed = ?'); values.push(d.reusability_confirmed ? 1 : 0); }
    if (d.reusability_notes !== undefined) { updates.push('reusability_notes = ?'); values.push(d.reusability_notes); }
    if (d.is_default !== undefined) { updates.push('is_default = ?'); values.push(d.is_default ? 1 : 0); }
    if (d.portal_url !== undefined) { updates.push('portal_url = ?'); values.push(d.portal_url); }
    if (d.notes !== undefined) { updates.push('notes = ?'); values.push(d.notes); }
    if (updates.length > 0) {
      updates.push("last_verified_at = date('now')");
      updates.push("updated_at = datetime('now')");
      values.push(id);
      db.prepare(`UPDATE network_publisher_accounts SET ${updates.join(', ')} WHERE id = ?`).run(...values);
      recordAuditLog(db, req.admin!, 'UPDATE_NETWORK_PUBLISHER_ACCOUNT', 'network_publisher_accounts', id, d);
    }
    res.json({ ok: true });
  });

  const networkCreateSchema = z.object({
    name: z.string().trim().min(2).max(160),
    network_type: z.enum(['shared_network', 'tracking_platform', 'group_hub']).default('shared_network'),
    official_website: z.string().trim().url().max(400),
    publisher_registration_url: z.string().trim().max(400).optional().default(''),
    individual_eligibility: z.enum(ELIGIBILITY_STATUSES).default('direct_confirmation_required'),
    corporate_eligibility: z.enum(ELIGIBILITY_STATUSES).default('direct_confirmation_required'),
    uk_publisher_eligibility: z.enum(ELIGIBILITY_STATUSES).default('direct_confirmation_required'),
    network_fees: z.string().trim().max(300).optional().default('Direct confirmation required'),
    comparative_assessment: z.string().trim().max(1500).optional().default(''),
    notes: z.string().trim().max(1500).optional().default(''),
  });

  router.post('/api/admin/partnerships/networks', requireRole('commercial', 'compliance', 'researcher'), (req, res) => {
    const parsed = networkCreateSchema.safeParse(req.body);
    if (
      !parsed.success ||
      !isSafeHttpUrl(parsed.data.official_website) ||
      !isOptionalSafeUrl(parsed.data.publisher_registration_url)
    ) {
      res.status(400).json({ error: 'Invalid affiliate network payload or unsafe URL.' });
      return;
    }
    const slug = slugify(parsed.data.name);
    const dup = db.prepare('SELECT id FROM affiliate_networks WHERE slug = ?').get(slug);
    if (dup) {
      res.status(409).json({ error: 'An affiliate network with this name already exists.' });
      return;
    }
    const info = db
      .prepare(
        `INSERT INTO affiliate_networks (
          slug, name, network_type, official_website, publisher_registration_url,
          individual_eligibility, corporate_eligibility, uk_publisher_eligibility,
          network_fees, comparative_assessment, notes, last_researched_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, date('now'))`
      )
      .run(
        slug,
        parsed.data.name,
        parsed.data.network_type,
        parsed.data.official_website,
        parsed.data.publisher_registration_url,
        parsed.data.individual_eligibility,
        parsed.data.corporate_eligibility,
        parsed.data.uk_publisher_eligibility,
        parsed.data.network_fees,
        parsed.data.comparative_assessment,
        parsed.data.notes
      );
    const id = Number(info.lastInsertRowid);
    recordAuditLog(db, req.admin!, 'CREATE_AFFILIATE_NETWORK', 'affiliate_networks', id, { name: parsed.data.name });
    res.status(201).json({ id, slug });
  });

  // 9. REUSABLE INDIVIDUAL & CORPORATE PARTNER PROFILES (SENSITIVE-DATA MINIMISATION & STRICT RBAC ENFORCED)
  router.get('/api/admin/partnerships/profiles', requireRole('commercial', 'compliance'), (_req, res) => {
    const profiles = (db.prepare('SELECT * FROM partner_profiles ORDER BY is_preferred DESC, id ASC').all() as PartnerProfileRecord[]).map((p) => ({
      ...p,
      computedMissingFields: computeProfileMissingFields(p),
    }));
    const channels = db.prepare('SELECT * FROM marketing_channels ORDER BY id ASC').all() as MarketingChannelRecord[];
    res.json({ profiles, channels });
  });

  const profilePutSchema = z.object({
    id: z.number().int().positive(),
    profile_name: z.string().trim().min(2).max(160).optional(),
    legal_entity_name: z.string().trim().max(200).optional(),
    company_registration_number: z.string().trim().max(60).optional(),
    country_of_incorporation_or_residence: z.string().trim().max(120).optional(),
    registered_address: z.string().trim().max(400).optional(),
    correspondence_address: z.string().trim().max(400).optional(),
    courier_address: z.string().trim().max(400).optional(),
    default_address_type: z.enum(ADDRESS_TYPES).optional(),
    authorised_representative: z.string().trim().max(160).optional(),
    business_email: z.string().trim().max(200).optional(),
    business_phone: z.string().trim().max(60).optional(),
    primary_website: z.string().trim().max(300).optional(),
    business_activities: z.string().trim().max(2000).optional(),
    professional_background: z.string().trim().max(2000).optional(),
    trading_education_experience: z.string().trim().max(2000).optional(),
    affiliate_marketing_experience: z.string().trim().max(2000).optional(),
    marketing_strategy: z.string().trim().max(2000).optional(),
    audience_characteristics: z.string().trim().max(2000).optional(),
    intended_promotional_activities: z.string().trim().max(2000).optional(),
    website_ownership_statement: z.string().trim().max(1000).optional(),
    completeness_notes: z.string().trim().max(1000).optional(),
  });

  router.put('/api/admin/partnerships/profiles', requireRole('commercial', 'compliance'), (req, res) => {
    const parsed = profilePutSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid partner profile payload.', details: parsed.error.flatten() });
      return;
    }

    if (!isOptionalSafeUrl(parsed.data.primary_website)) {
      res.status(400).json({ error: 'Primary website must use http:// or https://.' });
      return;
    }

    // Hard Sensitive Data Minimisation Guard (blocks passwords, passports, IBAN/sort codes, cards)
    const sensitiveFindings = detectForbiddenSensitiveData(parsed.data as Record<string, unknown>);
    if (sensitiveFindings.length > 0) {
      res.status(400).json({
        error: 'Sensitive personal, banking, or credential data is strictly prohibited in YMG partner profiles.',
        findings: sensitiveFindings,
      });
      return;
    }

    const { id, ...fields } = parsed.data;
    const existing = db.prepare('SELECT * FROM partner_profiles WHERE id = ?').get(id) as PartnerProfileRecord | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Partner profile not found.' });
      return;
    }

    const merged = { ...existing, ...fields } as PartnerProfileRecord;
    const missing = computeProfileMissingFields(merged);

    const updates: string[] = [];
    const values: unknown[] = [];
    for (const [k, v] of Object.entries(fields)) {
      if (v !== undefined) {
        updates.push(`${k} = ?`);
        values.push(v);
      }
    }
    updates.push('missing_fields_json = ?');
    values.push(JSON.stringify(missing));
    updates.push("last_verified_at = date('now')");
    updates.push("updated_at = datetime('now')");
    values.push(id);

    db.prepare(`UPDATE partner_profiles SET ${updates.join(', ')} WHERE id = ?`).run(...values);
    recordAuditLog(db, req.admin!, 'UPDATE_PARTNER_PROFILE', 'partner_profiles', id, {
      profile_type: existing.profile_type,
      missingCount: missing.length,
    });
    res.json({ ok: true, missingFields: missing });
  });

  // 10. MARKETING CHANNELS & ASSETS
  const channelCreateSchema = z.object({
    name: z.string().trim().min(2).max(160),
    channel_type: z.enum(['website', 'education_brand', 'youtube', 'telegram', 'editorial_content', 'seo_organic', 'other']).default('other'),
    official_url: z.string().trim().max(400).optional().default(''),
    description: z.string().trim().max(1500).optional().default(''),
    audience_size_verified: z.string().trim().max(240).optional().default('Unverified — awaiting owner analytics confirmation'),
    audience_geography_verified: z.string().trim().max(240).optional().default('Unverified — awaiting owner analytics confirmation'),
    content_categories: z.array(z.string().trim().max(100)).optional().default([]),
    traffic_acquisition_methods: z.string().trim().max(600).optional().default(''),
    intended_promotional_activities: z.string().trim().max(1000).optional().default(''),
    analytics_verified: z.boolean().optional().default(false),
    analytics_notes: z.string().trim().max(1000).optional().default(''),
    is_approved_for_applications: z.boolean().optional().default(true),
    is_archived: z.boolean().optional().default(false),
  });

  router.post('/api/admin/partnerships/channels', requireRole('commercial', 'compliance'), (req, res) => {
    const parsed = channelCreateSchema.safeParse(req.body);
    if (!parsed.success || !isOptionalSafeUrl(parsed.data.official_url)) {
      res.status(400).json({ error: 'Invalid marketing channel payload or unsafe URL.' });
      return;
    }
    const slug = slugify(parsed.data.name);
    const dup = db.prepare('SELECT id FROM marketing_channels WHERE slug = ?').get(slug);
    if (dup) {
      res.status(409).json({ error: 'A marketing channel with this name already exists.' });
      return;
    }
    const d = parsed.data;
    const info = db
      .prepare(
        `INSERT INTO marketing_channels (
          slug, name, channel_type, official_url, description,
          audience_size_verified, audience_geography_verified, content_categories_json,
          traffic_acquisition_methods, intended_promotional_activities,
          analytics_verified, analytics_notes, is_approved_for_applications, is_archived, last_verified_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, date('now'))`
      )
      .run(
        slug,
        d.name,
        d.channel_type,
        d.official_url,
        d.description,
        d.audience_size_verified,
        d.audience_geography_verified,
        JSON.stringify(d.content_categories),
        d.traffic_acquisition_methods,
        d.intended_promotional_activities,
        d.analytics_verified ? 1 : 0,
        d.analytics_notes,
        d.is_approved_for_applications ? 1 : 0,
        d.is_archived ? 1 : 0
      );
    const id = Number(info.lastInsertRowid);
    recordAuditLog(db, req.admin!, 'CREATE_MARKETING_CHANNEL', 'marketing_channels', id, { name: d.name });
    res.status(201).json({ id, slug });
  });

  router.patch('/api/admin/partnerships/channels/:id', requireRole('commercial', 'compliance'), (req, res) => {
    const id = Number(req.params.id);
    const schema = channelCreateSchema.partial();
    const parsed = schema.safeParse(req.body);
    if (!parsed.success || !isOptionalSafeUrl(parsed.data.official_url)) {
      res.status(400).json({ error: 'Invalid marketing channel update.' });
      return;
    }
    const updates: string[] = [];
    const values: unknown[] = [];
    const d = parsed.data;
    if (d.name !== undefined) { updates.push('name = ?'); values.push(d.name); }
    if (d.channel_type !== undefined) { updates.push('channel_type = ?'); values.push(d.channel_type); }
    if (d.official_url !== undefined) { updates.push('official_url = ?'); values.push(d.official_url); }
    if (d.description !== undefined) { updates.push('description = ?'); values.push(d.description); }
    if (d.audience_size_verified !== undefined) { updates.push('audience_size_verified = ?'); values.push(d.audience_size_verified); }
    if (d.audience_geography_verified !== undefined) { updates.push('audience_geography_verified = ?'); values.push(d.audience_geography_verified); }
    if (d.content_categories !== undefined) { updates.push('content_categories_json = ?'); values.push(JSON.stringify(d.content_categories)); }
    if (d.traffic_acquisition_methods !== undefined) { updates.push('traffic_acquisition_methods = ?'); values.push(d.traffic_acquisition_methods); }
    if (d.intended_promotional_activities !== undefined) { updates.push('intended_promotional_activities = ?'); values.push(d.intended_promotional_activities); }
    if (d.analytics_verified !== undefined) { updates.push('analytics_verified = ?'); values.push(d.analytics_verified ? 1 : 0); }
    if (d.analytics_notes !== undefined) { updates.push('analytics_notes = ?'); values.push(d.analytics_notes); }
    if (d.is_approved_for_applications !== undefined) { updates.push('is_approved_for_applications = ?'); values.push(d.is_approved_for_applications ? 1 : 0); }
    if (d.is_archived !== undefined) { updates.push('is_archived = ?'); values.push(d.is_archived ? 1 : 0); }
    if (updates.length > 0) {
      updates.push("last_verified_at = date('now')");
      updates.push("updated_at = datetime('now')");
      values.push(id);
      db.prepare(`UPDATE marketing_channels SET ${updates.join(', ')} WHERE id = ?`).run(...values);
      recordAuditLog(db, req.admin!, 'UPDATE_MARKETING_CHANNEL', 'marketing_channels', id, d);
    }
    res.json({ ok: true });
  });

  // 11. ONGOING AFFILIATE RESEARCH QUEUE & RESUMABLE OWNER-TRIGGERED SYNC
  router.get('/api/admin/partnerships/tasks', requireRole('commercial', 'compliance', 'researcher'), (req, res) => {
    const status = String(req.query.status || '');
    const whereClause = status ? 'WHERE prt.status = ?' : '';
    const tasks = status
      ? db
          .prepare(
            `SELECT prt.*, b.name as broker_name, b.slug as broker_slug, bai.lifecycle_state, bai.priority_tier
             FROM partnership_research_tasks prt
             JOIN brokers b ON b.id = prt.broker_id
             LEFT JOIN broker_affiliate_intelligence bai ON bai.broker_id = prt.broker_id
             ${whereClause}
             ORDER BY CASE prt.priority WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END, prt.id DESC`
          )
          .all(status)
      : db
          .prepare(
            `SELECT prt.*, b.name as broker_name, b.slug as broker_slug, bai.lifecycle_state, bai.priority_tier
             FROM partnership_research_tasks prt
             JOIN brokers b ON b.id = prt.broker_id
             LEFT JOIN broker_affiliate_intelligence bai ON bai.broker_id = prt.broker_id
             ORDER BY CASE prt.status WHEN 'open' THEN 0 WHEN 'in_progress' THEN 1 WHEN 'blocked_external' THEN 2 ELSE 3 END,
                      CASE prt.priority WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END, prt.id DESC`
          )
          .all();

    res.json({ tasks });
  });

  router.patch('/api/admin/partnerships/tasks/:id', requireRole('commercial', 'compliance', 'researcher'), (req, res) => {
    const id = Number(req.params.id);
    const schema = z.object({
      status: z.enum(['open', 'in_progress', 'blocked_external', 'completed', 'dismissed']).optional(),
      priority: z.enum(['high', 'medium', 'low']).optional(),
      next_step: z.string().trim().max(600).optional(),
      due_date: z.string().trim().max(30).nullable().optional(),
      assigned_to: z.string().trim().max(160).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid research task update.' });
      return;
    }
    const updates: string[] = [];
    const values: unknown[] = [];
    for (const [k, v] of Object.entries(parsed.data)) {
      if (v !== undefined) {
        updates.push(`${k} = ?`);
        values.push(v);
      }
    }
    if (parsed.data.status === 'completed') {
      updates.push("completed_at = datetime('now')");
    }
    if (updates.length > 0) {
      updates.push("updated_at = datetime('now')");
      values.push(id);
      db.prepare(`UPDATE partnership_research_tasks SET ${updates.join(', ')} WHERE id = ?`).run(...values);
      recordAuditLog(db, req.admin!, 'UPDATE_RESEARCH_TASK', 'partnership_research_tasks', id, parsed.data);
    }
    res.json({ ok: true });
  });

  // Resumable owner-triggered queue sync: detects newly added published brokers without intelligence rows & stale evidence
  router.post('/api/admin/partnerships/tasks/sync-queue', requireRole('commercial', 'compliance', 'researcher'), (req, res) => {
    const missingBrokers = db
      .prepare(
        `SELECT b.id, b.name
         FROM brokers b
         LEFT JOIN broker_affiliate_intelligence bai ON bai.broker_id = b.id
         WHERE b.publication_status = 'published' AND bai.id IS NULL`
      )
      .all() as Array<{ id: number; name: string }>;

    let queuedNew = 0;
    for (const b of missingBrokers) {
      ensureBrokerQueuedForAffiliateResearch(db, b.id, b.name, req.admin!.email, req.admin!.role);
      queuedNew++;
    }

    const today = new Date().toISOString().slice(0, 10);
    const staleEvidenceBrokers = db
      .prepare(
        `SELECT DISTINCT pe.broker_id, b.name
         FROM partnership_evidence pe
         JOIN brokers b ON b.id = pe.broker_id
         WHERE pe.review_due_date IS NOT NULL AND pe.review_due_date < ?
           AND NOT EXISTS (
             SELECT 1 FROM partnership_research_tasks prt
             WHERE prt.broker_id = pe.broker_id AND prt.task_type = 'stale_evidence' AND prt.status IN ('open','in_progress')
           )`
      )
      .all(today) as Array<{ broker_id: number; name: string }>;

    let queuedStale = 0;
    for (const s of staleEvidenceBrokers) {
      db.prepare(
        `INSERT INTO partnership_research_tasks (broker_id, task_type, status, priority, summary, next_step)
         VALUES (?, 'stale_evidence', 'open', 'medium', ?, ?)`
      ).run(
        s.broker_id,
        `Re-verify affiliate programme terms and eligibility evidence for ${s.name}.`,
        'Check official partner page and terms for changes and update verification date.'
      );
      queuedStale++;
    }

    recordAuditLog(db, req.admin!, 'SYNC_PARTNERSHIP_RESEARCH_QUEUE', 'partnership_research_tasks', '', {
      queuedNew,
      queuedStale,
    });
    res.json({ ok: true, queuedNew, queuedStale });
  });

  // 12. BATCH APPLICATION PREPARATION PACKAGES & TAILORED ENQUIRY EMAILS
  router.post('/api/admin/partnerships/batch/prepare', requireRole('commercial', 'compliance'), (req, res) => {
    const schema = z.object({
      brokerIds: z.array(z.number().int().positive()).min(1).max(30),
      profileType: z.enum(['corporate', 'individual']).optional(),
      addressType: z.enum(ADDRESS_TYPES).optional(),
      programmeTrack: z.enum(['affiliate', 'shared_network', 'ib']).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Select between 1 and 30 valid broker IDs for batch preparation.' });
      return;
    }

    const profiles = db.prepare('SELECT * FROM partner_profiles ORDER BY is_preferred DESC, id ASC').all() as PartnerProfileRecord[];
    const channels = db.prepare('SELECT * FROM marketing_channels ORDER BY id ASC').all() as MarketingChannelRecord[];
    const networksById = new Map<number, AffiliateNetworkRecord>(
      (db.prepare('SELECT * FROM affiliate_networks').all() as AffiliateNetworkRecord[]).map((n) => [n.id, n])
    );
    const publisherAccounts = db
      .prepare(
        `SELECT npa.*, an.name as network_name, an.slug as network_slug
         FROM network_publisher_accounts npa
         JOIN affiliate_networks an ON an.id = npa.affiliate_network_id
         ORDER BY npa.is_default DESC, npa.id ASC`
      )
      .all() as NetworkPublisherAccountRecord[];

    const packages = [];
    for (const brokerId of parsed.data.brokerIds) {
      const broker = db.prepare('SELECT id, slug, name FROM brokers WHERE id = ?').get(brokerId) as
        | { id: number; slug: string; name: string }
        | undefined;
      const intel = db
        .prepare('SELECT * FROM broker_affiliate_intelligence WHERE broker_id = ?')
        .get(brokerId) as BrokerAffiliateIntelligenceRecord | undefined;
      if (!broker || !intel) continue;

      const relationships = db
        .prepare('SELECT * FROM broker_partnerships WHERE broker_id = ?')
        .all(brokerId) as BrokerPartnershipRecord[];
      const network = intel.affiliate_network_id ? networksById.get(intel.affiliate_network_id) || null : null;

      packages.push(
        buildApplicationPackage({
          intel,
          brokerName: broker.name,
          brokerSlug: broker.slug,
          profiles,
          channels,
          existingRelationships: relationships,
          network,
          publisherAccounts,
          selectedProfileType: parsed.data.profileType,
          selectedAddressType: parsed.data.addressType,
          selectedProgrammeTrack: parsed.data.programmeTrack,
        })
      );
    }

    recordAuditLog(db, req.admin!, 'BATCH_PREPARE_APPLICATIONS', 'broker_affiliate_intelligence', '', {
      count: packages.length,
      profileType: parsed.data.profileType || 'auto',
      addressType: parsed.data.addressType || 'default',
    });
    res.json({ generatedAt: new Date().toISOString(), count: packages.length, packages });
  });

  // 12B. OPTIONAL MODULAR IMPACT.COM INTEGRATION (SERVER-SIDE SECRETS ONLY; MOCK STRICTLY DEV/TEST ONLY)
  const isImpactMockAllowed = (): boolean =>
    process.env.NODE_ENV !== 'production' || process.env.YMG_ALLOW_MOCK_IMPACT === 'true';

  const getImpactConfig = (): ImpactClientConfig => ({
    accountSid: process.env.IMPACT_ACCOUNT_SID,
    authToken: process.env.IMPACT_AUTH_TOKEN,
    allowMock: isImpactMockAllowed(),
  });

  const matchBrokerIdByHint = (hint: string, name: string): number | null => {
    const cleanHint = slugify(hint);
    if (cleanHint) {
      const exact = db.prepare('SELECT id FROM brokers WHERE slug = ? LIMIT 1').get(cleanHint) as { id: number } | undefined;
      if (exact) return exact.id;
    }
    const lowerName = name.toLowerCase();
    const candidates = db.prepare("SELECT id, slug, name FROM brokers WHERE publication_status = 'published'").all() as Array<{
      id: number;
      slug: string;
      name: string;
    }>;
    for (const b of candidates) {
      if (lowerName.includes(b.name.toLowerCase()) || lowerName.includes(b.slug.replace(/-/g, ' '))) {
        return b.id;
      }
    }
    return null;
  };

  router.get('/api/admin/partnerships/integrations/impact/status', requireRole('commercial', 'compliance'), (_req, res) => {
    const allowMock = isImpactMockAllowed();
    const rows = db
      .prepare(
        `SELECT ensr.*, b.name as broker_name, b.slug as broker_slug
         FROM external_network_sync_records ensr
         LEFT JOIN brokers b ON b.id = ensr.broker_id
         WHERE ensr.provider = 'impact'${allowMock ? '' : " AND ensr.synced_mode = 'live'"}
         ORDER BY ensr.synced_at DESC, ensr.id DESC
         LIMIT 60`
      )
      .all() as ExternalNetworkSyncRecord[];

    const counts = {
      programmes: rows.filter((r) => r.record_type === 'programme').length,
      contracts: rows.filter((r) => r.record_type === 'contract').length,
      terms: rows.filter((r) => r.record_type === 'terms').length,
      draftTrackingLinks: rows.filter((r) => r.record_type === 'tracking_link').length,
    };
    const lastSyncedAt = rows[0]?.synced_at || null;

    res.json({
      status: buildImpactStatus(getImpactConfig(), counts, lastSyncedAt),
      syncRecords: rows,
    });
  });

  router.post('/api/admin/partnerships/integrations/impact/test', requireRole('commercial', 'compliance'), async (req, res) => {
    const result = await testImpactConnection(getImpactConfig());
    recordAuditLog(db, req.admin!, 'IMPACT_API_TEST_CONNECTION', 'external_network_sync_records', 'impact', {
      ok: result.ok,
      mode: result.mode,
      httpStatus: result.httpStatus,
    });
    const statusCode = result.ok ? 200 : result.mode === 'not_connected' ? 503 : 502;
    res.status(statusCode).json(result);
  });

  router.post('/api/admin/partnerships/integrations/impact/sync-programmes', requireRole('commercial', 'compliance'), async (req, res) => {
    const allowMock = isImpactMockAllowed();
    const result = await fetchImpactCampaigns(getImpactConfig());
    if (!result.ok || (!allowMock && result.mode !== 'live')) {
      res.status(result.mode === 'not_connected' || !allowMock ? 503 : 502).json({
        error: result.error || 'Impact.com API is Not Connected.',
        mode: result.mode,
      });
      return;
    }

    const impactNet = db.prepare("SELECT id FROM affiliate_networks WHERE slug = 'impact-com'").get() as
      | { id: number }
      | undefined;

    const upsert = db.prepare(
      `INSERT INTO external_network_sync_records (
        provider, record_type, external_id, external_name, broker_id, affiliate_network_id,
        status, commercial_terms_summary, tracking_link_url, is_draft_link, raw_summary_json,
        synced_mode, synced_at, updated_at
      ) VALUES ('impact', 'programme', ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, datetime('now'), datetime('now'))
      ON CONFLICT(provider, record_type, external_id) DO UPDATE SET
        external_name = excluded.external_name,
        broker_id = COALESCE(excluded.broker_id, external_network_sync_records.broker_id),
        status = excluded.status,
        commercial_terms_summary = excluded.commercial_terms_summary,
        tracking_link_url = excluded.tracking_link_url,
        raw_summary_json = excluded.raw_summary_json,
        synced_mode = excluded.synced_mode,
        synced_at = datetime('now'),
        updated_at = datetime('now')`
    );

    const tx = db.transaction(() => {
      for (const c of result.campaigns) {
        const brokerId = matchBrokerIdByHint(c.matchedBrokerSlugHint, c.name);
        upsert.run(
          c.externalId,
          c.name,
          brokerId,
          impactNet?.id ?? null,
          c.contractStatus,
          c.reusabilityNote || c.insertionOrderStatus,
          c.trackingLink || '',
          JSON.stringify(c),
          result.mode
        );
      }
    });
    tx();

    recordAuditLog(db, req.admin!, 'IMPACT_API_SYNC_PROGRAMMES', 'external_network_sync_records', 'impact', {
      mode: result.mode,
      syncedCount: result.campaigns.length,
    });
    res.json({
      ok: true,
      mode: result.mode,
      syncedCount: result.campaigns.length,
      campaigns: result.campaigns,
      note: 'Synced privately into external_network_sync_records. Owner-maintained broker statuses and public links were NOT modified.',
    });
  });

  router.post('/api/admin/partnerships/integrations/impact/sync-partnerships', requireRole('commercial', 'compliance'), async (req, res) => {
    const allowMock = isImpactMockAllowed();
    const result = await fetchImpactContracts(getImpactConfig());
    if (!result.ok || (!allowMock && result.mode !== 'live')) {
      res.status(result.mode === 'not_connected' || !allowMock ? 503 : 502).json({
        error: result.error || 'Impact.com API is Not Connected.',
        mode: result.mode,
      });
      return;
    }

    const impactNet = db.prepare("SELECT id FROM affiliate_networks WHERE slug = 'impact-com'").get() as
      | { id: number }
      | undefined;

    const upsert = db.prepare(
      `INSERT INTO external_network_sync_records (
        provider, record_type, external_id, external_name, broker_id, affiliate_network_id,
        status, commercial_terms_summary, tracking_link_url, is_draft_link, raw_summary_json,
        synced_mode, synced_at, updated_at
      ) VALUES ('impact', 'contract', ?, ?, ?, ?, ?, ?, '', 1, ?, ?, datetime('now'), datetime('now'))
      ON CONFLICT(provider, record_type, external_id) DO UPDATE SET
        external_name = excluded.external_name,
        broker_id = COALESCE(excluded.broker_id, external_network_sync_records.broker_id),
        status = excluded.status,
        commercial_terms_summary = excluded.commercial_terms_summary,
        raw_summary_json = excluded.raw_summary_json,
        synced_mode = excluded.synced_mode,
        synced_at = datetime('now'),
        updated_at = datetime('now')`
    );

    const tx = db.transaction(() => {
      for (const ct of result.contracts) {
        const brokerId = matchBrokerIdByHint(ct.matchedBrokerSlugHint, ct.campaignName);
        upsert.run(
          ct.externalId,
          ct.campaignName,
          brokerId,
          impactNet?.id ?? null,
          ct.status,
          ct.commercialTermsSummary,
          JSON.stringify(ct),
          result.mode
        );
      }
    });
    tx();

    recordAuditLog(db, req.admin!, 'IMPACT_API_SYNC_PARTNERSHIPS', 'external_network_sync_records', 'impact', {
      mode: result.mode,
      syncedCount: result.contracts.length,
    });
    res.json({
      ok: true,
      mode: result.mode,
      syncedCount: result.contracts.length,
      contracts: result.contracts,
      note: 'Contracts and commercial terms synced privately. Public website listings remain untouched.',
    });
  });

  router.post('/api/admin/partnerships/integrations/impact/tracking-links', requireRole('commercial'), async (req, res) => {
    const schema = z.object({
      programId: z.string().trim().min(1).max(64),
      programName: z.string().trim().max(200).optional(),
      brokerId: z.number().int().positive().nullable().optional(),
      deepLink: z.string().trim().max(500).optional().default(''),
      subId1: z.string().trim().max(64).optional().default('ymg'),
      sharedId: z.string().trim().max(64).optional().default('yourmarketgateway'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid tracking link request payload.' });
      return;
    }
    const d = parsed.data;
    const allowMock = isImpactMockAllowed();
    const generated = await createImpactTrackingLink(getImpactConfig(), d);
    if (!generated.ok || !generated.result || (!allowMock && generated.result.mode !== 'live')) {
      const statusCode = generated.mode === 'not_connected' || (!allowMock && generated.result?.mode === 'mock') ? 503 : 400;
      res.status(statusCode).json({ error: generated.error || 'Impact.com API is Not Connected.' });
      return;
    }

    const impactNet = db.prepare("SELECT id FROM affiliate_networks WHERE slug = 'impact-com'").get() as
      | { id: number }
      | undefined;

    // Strictly saved as DRAFT (is_draft_link = 1) — NEVER auto-enabled on referral_links!
    db.prepare(
      `INSERT INTO external_network_sync_records (
        provider, record_type, external_id, external_name, broker_id, affiliate_network_id,
        status, commercial_terms_summary, tracking_link_url, is_draft_link, raw_summary_json,
        synced_mode, synced_at, updated_at
      ) VALUES ('impact', 'tracking_link', ?, ?, ?, ?, 'DRAFT_NOT_PUBLISHED', ?, ?, 1, ?, ?, datetime('now'), datetime('now'))`
    ).run(
      generated.result.externalId,
      generated.result.programName,
      d.brokerId ?? null,
      impactNet?.id ?? null,
      generated.result.draftOnlyNote,
      generated.result.trackingUrl,
      JSON.stringify(generated.result),
      generated.result.mode
    );

    recordAuditLog(db, req.admin!, 'IMPACT_API_GENERATE_DRAFT_LINK', 'external_network_sync_records', generated.result.externalId, {
      programId: d.programId,
      brokerId: d.brokerId ?? null,
      mode: generated.result.mode,
      publishedPublicly: false,
    });

    res.status(201).json({
      ok: true,
      publishedPublicly: false,
      draftLink: generated.result,
    });
  });

  // 13. AUDITED STRUCTURED EXPORT (CSV WITH FORMULA-INJECTION PROTECTION OR JSON)
  router.get('/api/admin/partnerships/export', requireRole('commercial', 'compliance'), (req, res) => {
    const format = req.query.format === 'json' ? 'json' : 'csv';
    const scope = String(req.query.scope || 'intelligence');

    let rows: Record<string, unknown>[] = [];
    if (scope === 'partnerships') {
      rows = db
        .prepare(
          `SELECT bp.id, b.name as broker_name, b.slug as broker_slug, bp.relationship_name,
                  bp.applicant_type, bp.applicant_identity, bp.provenance, bp.is_existing_relationship,
                  bp.external_affiliate_id, bp.lifecycle_state, bp.commercial_model,
                  bp.compliance_review_status, bp.referral_link_verified, bp.owner_activation_authorised,
                  bp.follow_up_date, bp.notes
           FROM broker_partnerships bp
           JOIN brokers b ON b.id = bp.broker_id
           ORDER BY b.name ASC, bp.id ASC`
        )
        .all() as Record<string, unknown>[];
    } else if (scope === 'networks') {
      rows = db
        .prepare(
          `SELECT id, slug, name, network_type, official_website, publisher_registration_url,
                  individual_eligibility, corporate_eligibility, uk_publisher_eligibility,
                  network_fees, comparative_assessment, verification_status
           FROM affiliate_networks ORDER BY name ASC`
        )
        .all() as Record<string, unknown>[];
    } else {
      rows = db
        .prepare(
          `SELECT b.id as broker_id, b.slug as broker_slug, b.name as broker_name,
                  bai.has_affiliate_programme, bai.programme_name, an.name as affiliate_network,
                  bai.tracking_platform_name, bai.affiliate_registration_url, bai.partner_portal_url,
                  bai.corporate_eligibility_status, bai.topquest_eligibility_assessment,
                  bai.individual_eligibility_status, bai.preferred_applicant_type,
                  bai.lifecycle_state, bai.priority_score, COALESCE(bai.priority_override, bai.priority_tier) as effective_priority_tier,
                  bai.advertised_commission_summary, bai.financial_promotion_compliance_flag,
                  bai.verification_status, bai.recommended_next_action, bai.follow_up_date
           FROM broker_affiliate_intelligence bai
           JOIN brokers b ON b.id = bai.broker_id
           LEFT JOIN affiliate_networks an ON an.id = bai.affiliate_network_id
           WHERE b.publication_status = 'published'
           ORDER BY bai.priority_score DESC, b.name ASC`
        )
        .all() as Record<string, unknown>[];
    }

    recordAuditLog(db, req.admin!, 'EXPORT_PARTNERSHIP_DATA', scope, format, { rowCount: rows.length });

    if (format === 'json') {
      res.setHeader('Content-Disposition', `attachment; filename="ymg-partnerships-${scope}.json"`);
      res.json({ exportedAt: new Date().toISOString(), scope, count: rows.length, rows });
      return;
    }

    const headers = rows.length > 0 ? Object.keys(rows[0]) : ['empty'];
    const csvLines = [
      headers.join(','),
      ...rows.map((r) => headers.map((h) => escapeSafeCsvCell(r[h])).join(',')),
    ];
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="ymg-partnerships-${scope}.csv"`);
    res.send(csvLines.join('\n'));
  });

  return router;
}
