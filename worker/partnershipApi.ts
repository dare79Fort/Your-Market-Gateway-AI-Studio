// Phase 4A — Cloudflare Worker / D1 Parity API for Global Affiliate Intelligence & Partnership Management
// Mirrors /server/routes/partnershipRoutes.ts with identical auth, RBAC, validation, and safeguards.

import { z } from 'zod';
import type { WorkerEnv, YmgAsyncDb } from './db.ts';
import {
  hasAllowedRole,
  isSafeHttpUrl,
  recordAuditLog,
  type AdminRole,
  type AuthenticatedAdmin,
} from './crypto.ts';
import { jsonResponse, readJsonBody, slugify, textResponse } from './http.ts';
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
} from '../shared/partnerships/types.ts';
import {
  buildApplicationPackage,
  computePartnershipPriority,
  computeProfileMissingFields,
  detectForbiddenSensitiveData,
  escapeSafeCsvCell,
  getAllowedNextStates,
  safeJsonParse,
  validateLifecycleTransition,
} from '../shared/partnerships/engine.ts';
import {
  buildImpactStatus,
  createImpactTrackingLink,
  fetchImpactCampaigns,
  fetchImpactContracts,
  testImpactConnection,
  type ImpactClientConfig,
} from '../shared/partnerships/impactClient.ts';
import {
  parseDirectorySortBy,
  sortPartnershipDirectoryRows,
} from '../shared/partnerships/sorting.ts';

import { isValidApplicationDate, resolveApplicationDateRelationship, UPSERT_APPLICATION_DATE_SQL } from '../shared/partnerships/applicationDate.ts';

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

async function hasAutomationExtTable(db: YmgAsyncDb): Promise<boolean> {
  const row = await db.get<{ name: string }>(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'broker_partnership_automation_ext'"
  );
  return Boolean(row);
}

const NO_STORE = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, private',
  Pragma: 'no-cache',
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
};

function adminJson(body: unknown, status = 200): Response {
  return jsonResponse(body, status, NO_STORE);
}

function isOptionalSafeUrl(url: string | undefined): boolean {
  if (!url || !url.trim()) return true;
  return isSafeHttpUrl(url.trim());
}

async function isGlobalCommercialActive(db: YmgAsyncDb): Promise<boolean> {
  const row = await db.get<{ is_enabled: number }>(
    "SELECT is_enabled FROM activation_controls WHERE scope_type = 'global' AND scope_key = 'platform'"
  );
  return Number(row?.is_enabled ?? 0) === 1;
}

export async function ensureBrokerQueuedForAffiliateResearchAsync(
  db: YmgAsyncDb,
  brokerId: number,
  brokerName: string,
  actorEmail: string,
  actorRole: string
): Promise<void> {
  const existing = await db.get<{ id: number }>(
    'SELECT id FROM broker_affiliate_intelligence WHERE broker_id = ?',
    brokerId
  );
  if (existing) return;

  const info = await db.run(
    `INSERT INTO broker_affiliate_intelligence (
      broker_id, has_affiliate_programme, programme_name, lifecycle_state,
      priority_score, priority_tier, priority_explanation, recommended_next_action,
      verification_status, research_confidence, research_limitations
    ) VALUES (?, 'research_pending', ?, 'programme_research_pending', 30, 'medium', ?, ?, 'unverified', 'pending', ?)`,
    brokerId,
    `${brokerName} Partner Programme (Pending Research)`,
    'Newly added broker queued automatically for affiliate programme discovery.',
    `Research official affiliate / IB programme, corporate Topquest Limited eligibility, and network availability for ${brokerName}.`,
    'Initial affiliate research not yet performed.'
  );

  await db.batch([
    {
      sql: `INSERT INTO partnership_research_tasks (broker_id, task_type, status, priority, summary, next_step)
            VALUES (?, 'new_broker_discovery', 'open', 'high', ?, ?)`,
      params: [
        brokerId,
        `New broker added (${brokerName}): complete affiliate programme discovery and UK corporate eligibility check.`,
        'Verify official partner portal, affiliate terms, corporate/individual eligibility, and shared network availability.',
      ],
    },
    {
      sql: `INSERT INTO partnership_lifecycle_events (broker_id, intelligence_id, from_state, to_state, action_type, actor_email, actor_role, owner_confirmed, notes)
            VALUES (?, ?, '', 'programme_research_pending', 'auto_queued_new_broker', ?, ?, 0, ?)`,
      params: [
        brokerId,
        info.lastInsertRowid,
        actorEmail,
        actorRole,
        `Automatically queued ${brokerName} for Phase 4A affiliate intelligence discovery upon broker creation.`,
      ],
    },
  ]);
}

export async function handlePartnershipAdminRequest(
  request: Request,
  url: URL,
  db: YmgAsyncDb,
  admin: AuthenticatedAdmin,
  env?: WorkerEnv
): Promise<Response | null> {
  const pathname = url.pathname;
  if (!pathname.startsWith('/api/admin/partnerships')) return null;

  const method = request.method.toUpperCase();
  const denyRole = (...allowed: AdminRole[]) => {
    if (hasAllowedRole(admin, allowed)) return null;
    return adminJson({ error: `Insufficient permissions. Requires role: ${allowed.join(' or ')}.` }, 403);
  };

  // 1. DASHBOARD
  if (method === 'GET' && pathname === '/api/admin/partnerships/dashboard') {
    const denied = denyRole('commercial', 'compliance', 'researcher');
    if (denied) return denied;

    const isPreservedTrackingUrl = (u: string | null | undefined) =>
      /[?&](camp|ref|aff|bta|partner|clickid)=|\/rc\/|\/go\/|\/visit\//i.test(u || '');
    const canViewPrivateLinkUrls = ['super_admin', 'commercial', 'compliance'].includes(admin.role);

    const [globalCommercialActive, rawRows, pubCountRow, existingCountRow, openTaskRow, networks] = await Promise.all([
      isGlobalCommercialActive(db),
      db.all<any>(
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
      ),
      db.get<{ c: number }>("SELECT COUNT(*) as c FROM brokers WHERE publication_status = 'published'"),
      db.get<{ c: number }>('SELECT COUNT(*) as c FROM broker_partnerships WHERE is_existing_relationship = 1'),
      db.get<{ c: number }>("SELECT COUNT(*) as c FROM partnership_research_tasks WHERE status IN ('open','in_progress','blocked_external')"),
      db.all('SELECT id, slug, name, network_type FROM affiliate_networks ORDER BY name ASC'),
    ]);

    const allRows = rawRows.map((row: any) => {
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

    const publishedBrokersCount = Number(pubCountRow?.c ?? 0);
    const existingPartnershipsCount = Number(existingCountRow?.c ?? 0);
    const openResearchTasksCount = Number(openTaskRow?.c ?? 0);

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
        (r) => r.lifecycle_state === 'compliance_review_required' || (Number(r.financial_promotion_compliance_flag) === 1 && approvedStates.has(r.lifecycle_state))
      ).length,
      commercialActivationEligible: allRows.filter((r) =>
        ['commercial_activation_eligible', 'commercial_activation_authorised', 'partnership_active'].includes(r.lifecycle_state)
      ).length,
      commercialActivationAuthorised: allRows.filter(
        (r) =>
          Number(r.active_referral_link_count || 0) > 0 ||
          ['commercial_activation_authorised', 'partnership_active'].includes(r.lifecycle_state)
      ).length,
      activeAffiliateLinksCount: allRows.filter((r) => Number(r.active_referral_link_count || 0) > 0).length,
      preservedExistingLinksCount: allRows.filter((r) => Boolean(r.preserved_existing_link)).length,
      sharedNetworkConsolidatedBrokers: allRows.filter((r) => r.affiliate_network_id !== null && r.network_type === 'shared_network').length,
      openResearchTasks: openResearchTasksCount,
      quickWinCount: allRows.filter((r) => (r.priority_override || r.priority_tier) === 'quick_win').length,
      highPriorityCount: allRows.filter((r) => (r.priority_override || r.priority_tier) === 'high').length,
    };

    const q = (url.searchParams.get('q') || '').trim().toLowerCase();
    const availability = url.searchParams.get('availability') || '';
    const corporateEligibility = url.searchParams.get('corporateEligibility') || '';
    const individualEligibility = url.searchParams.get('individualEligibility') || '';
    const lifecycleState = url.searchParams.get('lifecycleState') || '';
    const simpleStatus = url.searchParams.get('simpleStatus') || '';
    const priorityTier = url.searchParams.get('priorityTier') || '';
    const networkId = url.searchParams.get('networkId') || '';
    const existingOnly = url.searchParams.get('existingOnly') === 'true';
    const complianceFlagOnly = url.searchParams.get('complianceFlagOnly') === 'true';
    const commercialModel = url.searchParams.get('commercialModel') || '';
    const sortBy = url.searchParams.get('sortBy') || 'priority_desc';
    const sortColumn = url.searchParams.get('sortColumn');
    const sortDir = url.searchParams.get('sortDir');

    const filteredUnsorted = allRows.filter((row) => {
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
      if (existingOnly && !(Number(row.existing_relationship_count) > 0)) return false;
      if (url.searchParams.get('liveLinksOnly') === 'true' && !(Number(row.active_referral_link_count || 0) > 0 || row.preserved_existing_link)) return false;
      if (complianceFlagOnly && Number(row.financial_promotion_compliance_flag) !== 1) return false;
      if (commercialModel) {
        const models = safeJsonParse<string[]>(row.commercial_models_json, []);
        if (!models.includes(commercialModel)) return false;
      }
      return true;
    });

    const filtered = sortPartnershipDirectoryRows(
      filteredUnsorted,
      parseDirectorySortBy(sortBy, sortColumn, sortDir)
    );

    return adminJson({
      globalCommercialActive,
      metrics,
      totalFiltered: filtered.length,
      brokers: filtered,
      networks,
    });
  }

  // 2. SINGLE BROKER DOSSIER
  const brokerDetailMatch = pathname.match(/^\/api\/admin\/partnerships\/brokers\/(\d+)$/);
  if (method === 'GET' && brokerDetailMatch) {
    const denied = denyRole('commercial', 'compliance', 'researcher');
    if (denied) return denied;
    const brokerId = Number(brokerDetailMatch[1]);

    const broker = await db.get<Record<string, any>>(
      'SELECT id, slug, name, headquarters, official_website, admission_status, publication_status, commercial_enabled FROM brokers WHERE id = ?',
      brokerId
    );
    if (!broker) return adminJson({ error: 'Broker not found.' }, 404);

    let intel = await db.get<BrokerAffiliateIntelligenceRecord>(
      'SELECT * FROM broker_affiliate_intelligence WHERE broker_id = ?',
      brokerId
    );
    if (!intel) {
      await ensureBrokerQueuedForAffiliateResearchAsync(db, brokerId, broker.name, admin.email, admin.role);
      intel = (await db.get<BrokerAffiliateIntelligenceRecord>(
        'SELECT * FROM broker_affiliate_intelligence WHERE broker_id = ?',
        brokerId
      ))!;
    }

    const canAccessPrivateOwnerData = ['super_admin', 'commercial', 'compliance'].includes(admin.role);

    const hasExtTable = await hasAutomationExtTable(db);
    const [
      globalCommercialActive,
      entities,
      relationships,
      network,
      availableNetworks,
      evidence,
      lifecycleEvents,
      tasks,
      profiles,
      channels,
      publisherAccounts,
      impactSyncRecords,
    ] = await Promise.all([
      isGlobalCommercialActive(db),
      db.all(
        `SELECT le.id, le.legal_name, le.verification_status, j.name as jurisdiction_name, j.iso2,
                rl.licence_number, r.abbreviation as regulator_abbr
         FROM legal_entities le
         JOIN jurisdictions j ON j.id = le.jurisdiction_id
         LEFT JOIN regulatory_licences rl ON rl.legal_entity_id = le.id
         LEFT JOIN regulators r ON r.id = rl.regulator_id
         WHERE le.broker_id = ?
         ORDER BY le.id ASC`,
        brokerId
      ),
      hasExtTable
        ? db.all<BrokerPartnershipRecord>(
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
             ORDER BY bp.is_existing_relationship DESC, bp.id DESC`,
            brokerId
          )
        : db.all<BrokerPartnershipRecord>(
            `SELECT bp.*, le.legal_name as legal_entity_name
             FROM broker_partnerships bp
             LEFT JOIN legal_entities le ON le.id = bp.legal_entity_id
             WHERE bp.broker_id = ?
             ORDER BY bp.is_existing_relationship DESC, bp.id DESC`,
            brokerId
          ),
      intel.affiliate_network_id
        ? db.get<AffiliateNetworkRecord>('SELECT * FROM affiliate_networks WHERE id = ?', intel.affiliate_network_id)
        : Promise.resolve(null),
      db.all('SELECT id, slug, name, network_type FROM affiliate_networks ORDER BY network_type ASC, name ASC'),
      db.all('SELECT * FROM partnership_evidence WHERE broker_id = ? ORDER BY verification_date DESC, id DESC', brokerId),
      db.all('SELECT * FROM partnership_lifecycle_events WHERE broker_id = ? ORDER BY id DESC LIMIT 50', brokerId),
      db.all('SELECT * FROM partnership_research_tasks WHERE broker_id = ? ORDER BY id DESC', brokerId),
      canAccessPrivateOwnerData
        ? db.all<PartnerProfileRecord>('SELECT * FROM partner_profiles ORDER BY is_preferred DESC, id ASC')
        : Promise.resolve([] as PartnerProfileRecord[]),
      canAccessPrivateOwnerData
        ? db.all<MarketingChannelRecord>('SELECT * FROM marketing_channels ORDER BY id ASC')
        : Promise.resolve([] as MarketingChannelRecord[]),
      canAccessPrivateOwnerData
        ? db.all<NetworkPublisherAccountRecord>(
            `SELECT npa.*, an.name as network_name, an.slug as network_slug
             FROM network_publisher_accounts npa
             JOIN affiliate_networks an ON an.id = npa.affiliate_network_id
             ORDER BY npa.is_default DESC, npa.id ASC`
          )
        : Promise.resolve([] as NetworkPublisherAccountRecord[]),
      canAccessPrivateOwnerData
        ? db.all<ExternalNetworkSyncRecord>(
            `SELECT * FROM external_network_sync_records
             WHERE broker_id = ?${env?.YMG_ALLOW_MOCK_IMPACT === 'true' ? '' : " AND synced_mode = 'live'"}
             ORDER BY synced_at DESC, id DESC LIMIT 20`,
            brokerId
          )
        : Promise.resolve([] as ExternalNetworkSyncRecord[]),
    ]);

    const visibleRelationships = canAccessPrivateOwnerData
      ? relationships
      : relationships.map((r) => ({
          ...r,
          applicant_identity: '[Restricted to Commercial / Compliance / Super Admin]',
          external_affiliate_id: '',
          negotiated_terms_summary: '[Restricted to Commercial / Compliance / Super Admin]',
          notes: 'Existing partnership recorded (private commercial details restricted for researcher role).',
        }));

    const reqProfileType = url.searchParams.get('profileType') || '';
    const selectedProfileType =
      reqProfileType === 'corporate' || reqProfileType === 'individual' ? reqProfileType : undefined;
    const reqAddressType = url.searchParams.get('addressType') || '';
    const selectedAddressType = (ADDRESS_TYPES as readonly string[]).includes(reqAddressType)
      ? (reqAddressType as AddressType)
      : undefined;
    const reqTrack = url.searchParams.get('programmeTrack') || '';
    const selectedProgrammeTrack =
      reqTrack === 'affiliate' || reqTrack === 'shared_network' || reqTrack === 'ib' ? reqTrack : undefined;

    const applicationPackage = canAccessPrivateOwnerData
      ? buildApplicationPackage({
          intel,
          brokerName: broker.name,
          brokerSlug: broker.slug,
          profiles,
          channels,
          existingRelationships: relationships,
          network: network || null,
          publisherAccounts,
          selectedProfileType,
          selectedAddressType,
          selectedProgrammeTrack,
        })
      : null;

    let affiliateLink: Record<string, unknown> | null = null;
    if (canAccessPrivateOwnerData) {
      const linkRow = await db.get<any>(
        `SELECT rl.*, ap.agreement_status, ap.promotional_restrictions
         FROM referral_links rl
         LEFT JOIN affiliate_programmes ap ON ap.id = rl.programme_id
         WHERE rl.broker_id = ?
         ORDER BY rl.link_enabled DESC, rl.updated_at DESC, rl.id DESC
         LIMIT 1`,
        brokerId
      );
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
          Number(linkRow?.link_enabled) === 1 ||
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
        enabled: Number(linkRow?.link_enabled) === 1,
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

    const activeLinkRow = await db.get<{ c: number }>(
      'SELECT COUNT(*) as c FROM referral_links WHERE broker_id = ? AND link_enabled = 1',
      brokerId
    );
    const hasPreservedWebsiteLink = /[?&](camp|ref|aff|bta|partner|clickid)=|\/rc\/|\/go\/|\/visit\//i.test(
      broker.official_website || ''
    );
    const hasLivePublicLink = Number(activeLinkRow?.c ?? 0) > 0 || hasPreservedWebsiteLink;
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

    return adminJson({
      globalCommercialActive,
      broker,
      intelligence: { ...intel, simple_status: simpleStatus },
      simpleStatus,
      simpleStatusLabel: SIMPLE_STATUS_LABELS[simpleStatus],
      hasLivePublicLink,
      allowedNextStates: getAllowedNextStates(intel.lifecycle_state),
      entities,
      relationships: visibleRelationships,
      adminRecord,
      network: network || null,
      availableNetworks,
      publisherAccounts,
      impactSyncRecords,
      evidence,
      lifecycleEvents,
      tasks,
      applicationPackage,
      affiliateLink,
    });
  }

  // 2B. SIMPLE OWNER-CONTROLLED AFFILIATE LINK SAVE / PUBLISH / UPDATE
  const affiliateLinkMatch = pathname.match(/^\/api\/admin\/partnerships\/brokers\/(\d+)\/affiliate-link$/);
  if (method === 'PUT' && affiliateLinkMatch) {
    const denied = denyRole('commercial');
    if (denied) return denied;
    const brokerId = Number(affiliateLinkMatch[1]);

    const schema = z.object({
      applicantType: z.enum(['corporate', 'individual']).default('corporate'),
      approvalStatus: z.enum(['approved', 'pending', 'suspended', 'terminated']).default('approved'),
      referralUrl: z.string().trim().max(600),
      enabled: z.boolean().default(false),
      externalAffiliateId: z.string().trim().max(120).optional().default(''),
      restrictionsNote: z.string().trim().max(1500).optional().default(''),
      disclosure: z.string().trim().max(1000).optional().default(''),
      riskWarning: z.string().trim().max(1000).optional().default(''),
    });
    const parsed = schema.safeParse(await readJsonBody(request));
    if (!parsed.success) return adminJson({ error: 'Invalid affiliate link payload.' }, 400);

    const d = parsed.data;
    if (d.enabled && d.approvalStatus !== 'approved') {
      return adminJson(
        { error: 'Partnership approval status must be set to Approved before enabling the public affiliate link.' },
        400
      );
    }
    if ((d.enabled || d.referralUrl.length > 0) && !isSafeHttpUrl(d.referralUrl)) {
      return adminJson({ error: 'Affiliate referral URL must be a valid http:// or https:// address.' }, 400);
    }
    if (d.enabled && !d.referralUrl) {
      return adminJson({ error: 'An approved affiliate referral URL is required before enabling the link.' }, 400);
    }

    const broker = await db.get<{ id: number; slug: string; name: string; official_website: string }>(
      'SELECT id, slug, name, official_website FROM brokers WHERE id = ?',
      brokerId
    );
    if (!broker) return adminJson({ error: 'Broker not found.' }, 404);

    const intel = await db.get<{ id: number; programme_name: string; lifecycle_state: string }>(
      'SELECT id, programme_name, lifecycle_state FROM broker_affiliate_intelligence WHERE broker_id = ?',
      brokerId
    );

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

    const existingProg = await db.get<{ id: number }>(
      'SELECT id FROM affiliate_programmes WHERE broker_id = ? ORDER BY id DESC LIMIT 1',
      brokerId
    );
    const entityRow =
      (await db.get<{ id: number; jurisdiction_id: number }>(
        'SELECT id, jurisdiction_id FROM legal_entities WHERE broker_id = ? ORDER BY id ASC LIMIT 1',
        brokerId
      )) ||
      (await db.get<{ id: number; jurisdiction_id: number }>(
        'SELECT id, jurisdiction_id FROM legal_entities ORDER BY id ASC LIMIT 1'
      ))!;
    const productRow =
      (await db.get<{ id: number }>("SELECT id FROM financial_products WHERE slug IN ('forex','cfds') ORDER BY id ASC LIMIT 1")) ||
      (await db.get<{ id: number }>('SELECT id FROM financial_products ORDER BY id ASC LIMIT 1'))!;

    let programmeId = existingProg?.id ?? 0;
    if (existingProg) {
      await db.run(
        `UPDATE affiliate_programmes
         SET agreement_status = ?, compliance_status = ?, campaign_enabled = ?,
             affiliate_id = ?, promotional_restrictions = ?,
             required_disclosure = ?, required_risk_warning = ?, updated_at = datetime('now')
         WHERE id = ?`,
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
      const progInfo = await db.run(
        `INSERT INTO affiliate_programmes (
          broker_id, legal_entity_id, programme_name, affiliate_id,
          agreement_status, compliance_status, promotional_restrictions,
          required_disclosure, required_risk_warning, campaign_enabled, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
      programmeId = progInfo.lastInsertRowid;
    }

    let linkId = 0;
    let referralCode = `${broker.slug}-partner`;
    const existingLink = await db.get<{ id: number; referral_code: string }>(
      'SELECT id, referral_code FROM referral_links WHERE broker_id = ? ORDER BY link_enabled DESC, id DESC LIMIT 1',
      brokerId
    );
    if (existingLink) {
      linkId = existingLink.id;
      referralCode = existingLink.referral_code;
      await db.run(
        `UPDATE referral_links
         SET programme_id = ?, destination_url = ?, link_enabled = ?, compliance_approved = ?,
             required_disclosure = ?, required_risk_warning = ?, updated_at = datetime('now')
         WHERE id = ?`,
        programmeId,
        d.referralUrl,
        d.enabled ? 1 : 0,
        d.approvalStatus === 'approved' ? 1 : 0,
        defaultDisclosure,
        defaultRiskWarning,
        linkId
      );
    } else if (d.referralUrl) {
      const codeTaken = await db.get('SELECT id FROM referral_links WHERE referral_code = ?', referralCode);
      if (codeTaken) referralCode = `${broker.slug}-partner-${Date.now().toString(36)}`;
      const linkInfo = await db.run(
        `INSERT INTO referral_links (
          programme_id, broker_id, legal_entity_id, jurisdiction_id, product_id,
          customer_category, referral_code, campaign_name, destination_url,
          link_enabled, compliance_approved, required_disclosure, required_risk_warning
        ) VALUES (?, ?, ?, ?, ?, 'retail', ?, ?, ?, ?, ?, ?, ?)`,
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
      linkId = linkInfo.lastInsertRowid;
    }

    const existingRel = await db.get<{ id: number }>(
      'SELECT id FROM broker_partnerships WHERE broker_id = ? ORDER BY is_existing_relationship DESC, id ASC LIMIT 1',
      brokerId
    );
    const applicantIdentity = d.applicantType === 'corporate' ? 'Topquest Limited' : 'Owner Individual Account';
    let resolvedPartnershipId: number;
    if (existingRel) {
      resolvedPartnershipId = existingRel.id;
      await db.run(
        `UPDATE broker_partnerships
         SET applicant_type = ?, existing_affiliate_programme_id = ?,
             external_affiliate_id = CASE WHEN ? != '' THEN ? ELSE external_affiliate_id END,
             lifecycle_state = ?, referral_link_verified = ?,
             compliance_review_status = CASE WHEN ? = 'approved' THEN 'approved' ELSE compliance_review_status END,
             owner_activation_authorised = ?, commercial_activation_eligible = ?,
             updated_at = datetime('now')
         WHERE id = ?`,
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
      const relInsert = await db.run(
        `INSERT INTO broker_partnerships (
          broker_id, intelligence_id, legal_entity_id, existing_affiliate_programme_id,
          relationship_name, programme_operator, applicant_type, applicant_identity,
          provenance, is_existing_relationship, external_affiliate_id,
          lifecycle_state, commercial_model, referral_link_verified,
          compliance_review_status, owner_activation_authorised, commercial_activation_eligible,
          duplicate_guard_key, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ymg_application', 0, ?, ?, 'unconfirmed', ?, ?, ?, ?, ?, ?)`,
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
      resolvedPartnershipId = relInsert.lastInsertRowid;
    }

    // Phase 4B.6: Keep broker_partnership_automation_ext.partnership_approval_status consistent
    if (await hasAutomationExtTable(db)) {
      const syncedExtApprovalStatus = mapOwnerApprovalToExtStatus(d.approvalStatus);
      const existingExtRow = await db.get<{ id: number }>(
        'SELECT id FROM broker_partnership_automation_ext WHERE partnership_id = ?',
        resolvedPartnershipId
      );
      if (existingExtRow) {
        await db.run(
          `UPDATE broker_partnership_automation_ext
           SET partnership_approval_status = ?,
               application_reference = CASE WHEN ? != '' THEN ? ELSE application_reference END,
               updated_at = datetime('now')
           WHERE partnership_id = ?`,
          syncedExtApprovalStatus,
          d.externalAffiliateId,
          d.externalAffiliateId,
          resolvedPartnershipId
        );
      } else {
        await db.run(
          `INSERT INTO broker_partnership_automation_ext (
            partnership_id, application_reference, partnership_approval_status, updated_at
          ) VALUES (?, ?, ?, datetime('now'))`,
          resolvedPartnershipId,
          d.externalAffiliateId,
          syncedExtApprovalStatus
        );
      }
      if (syncedExtApprovalStatus === 'approved' || syncedExtApprovalStatus === 'suspended') {
        await db.run(
          `UPDATE broker_partnership_automation_ext
           SET partnership_approval_status = ?,
               updated_at = datetime('now')
           WHERE partnership_id IN (SELECT id FROM broker_partnerships WHERE broker_id = ?)`,
          syncedExtApprovalStatus,
          brokerId
        );
      }
    }

    if (intel) {
      await db.batch([
        {
          sql: `UPDATE broker_affiliate_intelligence
                SET lifecycle_state = ?,
                    promotional_restrictions = CASE WHEN ? != '' THEN ? ELSE promotional_restrictions END,
                    updated_at = datetime('now')
                WHERE id = ?`,
          params: [nextLifecycleState, d.restrictionsNote, d.restrictionsNote, intel.id],
        },
        {
          sql: `INSERT INTO partnership_lifecycle_events (
                  broker_id, intelligence_id, from_state, to_state, action_type,
                  actor_email, actor_role, owner_confirmed, notes
                ) VALUES (?, ?, ?, ?, 'owner_affiliate_link_update', ?, ?, 1, ?)`,
          params: [
            brokerId,
            intel.id,
            intel.lifecycle_state,
            nextLifecycleState,
            admin.email,
            admin.role,
            `Owner saved ${d.applicantType} affiliate link (${d.approvalStatus}, enabled=${d.enabled}).`,
          ],
        },
      ]);
    }

    await recordAuditLog(db, admin, 'UPSERT_BROKER_AFFILIATE_LINK', 'referral_links', linkId || brokerId, {
      brokerId,
      brokerSlug: broker.slug,
      applicantType: d.applicantType,
      approvalStatus: d.approvalStatus,
      enabled: d.enabled,
      referralCode,
    });

    return adminJson({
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
  }

  // 2C. FAST PER-BROKER SUSPEND / REACTIVATE AFFILIATE LINK TOGGLE
  const affiliateLinkToggleMatch = pathname.match(/^\/api\/admin\/partnerships\/brokers\/(\d+)\/affiliate-link\/toggle$/);
  if (method === 'POST' && affiliateLinkToggleMatch) {
    const denied = denyRole('commercial');
    if (denied) return denied;
    const brokerId = Number(affiliateLinkToggleMatch[1]);

    const parsed = z
      .object({ enabled: z.boolean(), reason: z.string().trim().max(400).optional().default('') })
      .safeParse(await readJsonBody(request));
    if (!parsed.success) return adminJson({ error: 'Invalid toggle payload.' }, 400);

    const link = await db.get<{ id: number; programme_id: number; referral_code: string; destination_url: string }>(
      'SELECT id, programme_id, referral_code, destination_url FROM referral_links WHERE broker_id = ? ORDER BY id DESC LIMIT 1',
      brokerId
    );
    if (!link) {
      return adminJson({ error: 'No affiliate link is configured for this broker yet. Enter an approved affiliate URL first.' }, 404);
    }
    if (parsed.data.enabled && !isSafeHttpUrl(link.destination_url)) {
      return adminJson({ error: 'Cannot enable affiliate link because the saved destination URL is invalid.' }, 400);
    }

    const nextState: PartnershipLifecycleState = parsed.data.enabled ? 'partnership_active' : 'partnership_suspended';
    const intel = await db.get<{ id: number; lifecycle_state: string }>(
      'SELECT id, lifecycle_state FROM broker_affiliate_intelligence WHERE broker_id = ?',
      brokerId
    );
    const stmts: Array<{ sql: string; params?: unknown[] }> = [
      { sql: "UPDATE referral_links SET link_enabled = ?, updated_at = datetime('now') WHERE id = ?", params: [parsed.data.enabled ? 1 : 0, link.id] },
      {
        sql: "UPDATE affiliate_programmes SET campaign_enabled = ?, agreement_status = ?, updated_at = datetime('now') WHERE id = ?",
        params: [parsed.data.enabled ? 1 : 0, parsed.data.enabled ? 'active' : 'suspended', link.programme_id],
      },
      {
        sql: "UPDATE broker_partnerships SET owner_activation_authorised = ?, lifecycle_state = ?, updated_at = datetime('now') WHERE broker_id = ?",
        params: [parsed.data.enabled ? 1 : 0, nextState, brokerId],
      },
    ];
    if (await hasAutomationExtTable(db)) {
      stmts.push({
        sql: `UPDATE broker_partnership_automation_ext
              SET partnership_approval_status = ?, updated_at = datetime('now')
              WHERE partnership_id IN (SELECT id FROM broker_partnerships WHERE broker_id = ?)`,
        params: [parsed.data.enabled ? 'approved' : 'suspended', brokerId],
      });
    }
    if (intel) {
      stmts.push(
        { sql: "UPDATE broker_affiliate_intelligence SET lifecycle_state = ?, updated_at = datetime('now') WHERE id = ?", params: [nextState, intel.id] },
        {
          sql: `INSERT INTO partnership_lifecycle_events (
                  broker_id, intelligence_id, from_state, to_state, action_type,
                  actor_email, actor_role, owner_confirmed, notes
                ) VALUES (?, ?, ?, ?, 'owner_affiliate_link_toggle', ?, ?, 1, ?)`,
          params: [
            brokerId,
            intel.id,
            intel.lifecycle_state,
            nextState,
            admin.email,
            admin.role,
            parsed.data.reason || (parsed.data.enabled ? 'Owner reactivated broker affiliate link.' : 'Owner suspended broker affiliate link.'),
          ],
        }
      );
    }
    await db.batch(stmts);
    await recordAuditLog(db, admin, 'TOGGLE_BROKER_AFFILIATE_LINK', 'referral_links', link.id, {
      brokerId,
      enabled: parsed.data.enabled,
      reason: parsed.data.reason,
    });

    return adminJson({
      ok: true,
      enabled: parsed.data.enabled,
      referralCode: link.referral_code,
      lifecycleState: nextState,
    });
  }

  // 2C-B. PHASE 4B.6 — SAFE ADMINISTRATIVE RECORD UPDATE (CORRESPONDENCE, CONTACTS, NOTES, FOLLOW-UP, VERIFIED APPROVAL)
  const adminRecordMatch = pathname.match(/^\/api\/admin\/partnerships\/brokers\/(\d+)\/admin-record$/);
  if (method === 'PATCH' && adminRecordMatch) {
    const denied = denyRole('commercial', 'compliance');
    if (denied) return denied;
    const brokerId = Number(adminRecordMatch[1]);

    const parsed = z
      .object({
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
      })
      .safeParse(await readJsonBody(request));

    if (!parsed.success) {
      return adminJson({ error: 'Invalid administrative record update payload.', issues: parsed.error.issues }, 400);
    }

    const d = parsed.data;
    const forbidden = detectForbiddenSensitiveData(d as Record<string, unknown>);
    if (forbidden.length > 0) {
      return adminJson({ error: `Prohibited sensitive data detected: ${forbidden.join('; ')}` }, 400);
    }

    const broker = await db.get<{ id: number; slug: string; name: string; official_website: string }>(
      'SELECT id, slug, name, official_website FROM brokers WHERE id = ?',
      brokerId
    );
    if (!broker) return adminJson({ error: 'Broker not found.' }, 404);

    const intel = await db.get<{ id: number; lifecycle_state: string; programme_name: string; preferred_applicant_type: string }>(
      'SELECT id, lifecycle_state, programme_name, preferred_applicant_type FROM broker_affiliate_intelligence WHERE broker_id = ?',
      brokerId
    );

    const partnership = d.partnershipId
      ? await db.get<BrokerPartnershipRecord>(
          'SELECT * FROM broker_partnerships WHERE id = ? AND broker_id = ?',
          d.partnershipId,
          brokerId
        )
      : await db.get<BrokerPartnershipRecord>(
          'SELECT * FROM broker_partnerships WHERE broker_id = ? ORDER BY is_existing_relationship DESC, id DESC LIMIT 1',
          brokerId
        );

    if (d.partnershipId && !partnership) {
      return adminJson({ error: 'Specified partnership relationship not found for this broker.' }, 404);
    }

    const activeRow = await db.get<{ c: number }>(
      'SELECT COUNT(*) as c FROM referral_links WHERE broker_id = ? AND link_enabled = 1',
      brokerId
    );
    const hasPreservedLink = /[?&](camp|ref|aff|bta|partner|clickid)=|\/rc\/|\/go\/|\/visit\//i.test(
      broker.official_website || ''
    );
    const isActivePartnership =
      partnership?.lifecycle_state === 'partnership_active' ||
      intel?.lifecycle_state === 'partnership_active' ||
      Number(activeRow?.c || 0) > 0 ||
      hasPreservedLink;

    if (
      isActivePartnership &&
      d.partnership_approval_status !== undefined &&
      d.partnership_approval_status !== 'approved'
    ) {
      return adminJson(
        {
          error:
            'Active partnerships must retain verified "approved" approval status. Use the Affiliate Link Suspension control to suspend or disable an active partnership.',
        },
        400
      );
    }

    const normalizedSubmissionDate = d.submission_date === '' ? null : d.submission_date;
    const normalizedFollowUpDate = d.follow_up_date === '' ? null : d.follow_up_date;
    const preservedLifecycle = (partnership?.lifecycle_state || intel?.lifecycle_state || 'application_preparation_pending') as PartnershipLifecycleState;

    let resolvedPartnershipId: number;
    if (!partnership) {
      const applicantType = intel?.preferred_applicant_type === 'individual' ? 'individual' : 'corporate';
      const ins = await db.run(
        `INSERT INTO broker_partnerships (
          broker_id, intelligence_id, relationship_name, programme_operator,
          applicant_type, applicant_identity, provenance, is_existing_relationship,
          external_affiliate_id, lifecycle_state, follow_up_date, notes, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, 'ymg_application', 0, ?, ?, ?, ?, datetime('now'))`,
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
      resolvedPartnershipId = ins.lastInsertRowid;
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
      if (bpVals.length > 0) {
        bpVals.push(resolvedPartnershipId);
        await db.run(`UPDATE broker_partnerships SET ${bpSets.join(', ')} WHERE id = ?`, ...bpVals);
      }
    }

    const existingExt = await db.get<{ id: number }>(
      'SELECT id FROM broker_partnership_automation_ext WHERE partnership_id = ?',
      resolvedPartnershipId
    );
    if (!existingExt) {
      await db.run(
        `INSERT INTO broker_partnership_automation_ext (
          partnership_id, submission_date, application_reference, verification_status,
          partnership_approval_status, broker_response_summary, outstanding_actions,
          contractual_requirements, manager_name, manager_email, manager_contact_notes,
          api_integration_notes, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))`,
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
        await db.run(
          `UPDATE broker_partnership_automation_ext SET ${extSets.join(', ')} WHERE partnership_id = ?`,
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
        await db.run(`UPDATE broker_affiliate_intelligence SET ${intelSets.join(', ')} WHERE id = ?`, ...intelVals);
      }

      await db.run(
        `INSERT INTO partnership_lifecycle_events (
          broker_id, intelligence_id, partnership_id, from_state, to_state,
          action_type, actor_email, actor_role, owner_confirmed, notes
        ) VALUES (?, ?, ?, ?, ?, 'admin_record_update', ?, ?, 1, ?)`,
        brokerId,
        intel.id,
        resolvedPartnershipId,
        preservedLifecycle,
        preservedLifecycle,
        admin.email,
        admin.role,
        d.broker_response_summary || d.notes || 'Updated partnership administrative record without altering commercial status.'
      );
    }

    await recordAuditLog(db, admin, 'UPDATE_PARTNERSHIP_ADMIN_RECORD', 'broker_partnership', resolvedPartnershipId, {
      brokerId,
      brokerSlug: broker.slug,
      preservedLifecycle,
      isActivePartnership,
      updatedFields: Object.keys(d).filter((k) => k !== 'partnershipId' && (d as Record<string, unknown>)[k] !== undefined),
    });

    const updatedRow = await db.get(
      `SELECT bp.id as partnership_id, bp.lifecycle_state, bp.follow_up_date, bp.notes,
              bp.external_affiliate_id, bp.updated_at,
              bpa.submission_date, bpa.application_reference, bpa.verification_status,
              bpa.partnership_approval_status, bpa.broker_response_summary,
              bpa.outstanding_actions, bpa.contractual_requirements,
              bpa.manager_name, bpa.manager_email, bpa.manager_contact_notes,
              bpa.api_integration_notes, bpa.last_external_update_at, bpa.last_external_actor
       FROM broker_partnerships bp
       LEFT JOIN broker_partnership_automation_ext bpa ON bpa.partnership_id = bp.id
       WHERE bp.id = ?`,
      resolvedPartnershipId
    );

    return adminJson({
      ok: true,
      partnershipId: resolvedPartnershipId,
      lifecycleState: preservedLifecycle,
      activeStatusPreserved: isActivePartnership,
      adminRecord: updatedRow,
    });
  }

  // 2D. DELETE CUSTOM MANAGED AFFILIATE LINK (SUPER_ADMIN ONLY)
  if (method === 'DELETE' && affiliateLinkMatch) {
    const denied = denyRole();
    if (denied) return denied;
    const brokerId = Number(affiliateLinkMatch[1]);
    const existing = await db.all<{ id: number; referral_code: string }>(
      'SELECT id, referral_code FROM referral_links WHERE broker_id = ?',
      brokerId
    );
    if (existing.length === 0) return adminJson({ error: 'No managed affiliate link found for this broker.' }, 404);
    await db.run('DELETE FROM referral_links WHERE broker_id = ?', brokerId);
    await recordAuditLog(db, admin, 'DELETE_BROKER_AFFILIATE_LINK', 'referral_links', brokerId, {
      removedCodes: existing.map((e) => e.referral_code),
    });
    return adminJson({ ok: true, removedCount: existing.length });
  }

  // 3. PATCH BROKER AFFILIATE INTELLIGENCE
  if (method === 'PATCH' && brokerDetailMatch) {
    const denied = denyRole('commercial', 'compliance', 'researcher');
    if (denied) return denied;
    const brokerId = Number(brokerDetailMatch[1]);

    const schema = z.object({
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

    const parsed = schema.safeParse(await readJsonBody(request));
    if (!parsed.success) return adminJson({ error: 'Invalid affiliate intelligence update payload.' }, 400);

    const d = parsed.data;
    if (
      [
        d.affiliate_registration_url,
        d.partner_portal_url,
        d.ib_programme_url,
        d.corporate_application_url,
        d.individual_application_url,
        d.terms_url,
      ].some((u) => !isOptionalSafeUrl(u))
    ) {
      return adminJson({ error: 'All provided URLs must use http:// or https://.' }, 400);
    }

    const existing = await db.get<BrokerAffiliateIntelligenceRecord>(
      'SELECT * FROM broker_affiliate_intelligence WHERE broker_id = ?',
      brokerId
    );
    if (!existing) return adminJson({ error: 'Broker affiliate intelligence record not found.' }, 404);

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
      await db.run(`UPDATE broker_affiliate_intelligence SET ${updates.join(', ')} WHERE broker_id = ?`, ...values);
    }

    const updated = (await db.get<BrokerAffiliateIntelligenceRecord>(
      'SELECT * FROM broker_affiliate_intelligence WHERE broker_id = ?',
      brokerId
    ))!;
    const [exRow, entRow, net] = await Promise.all([
      db.get<{ c: number }>('SELECT COUNT(*) as c FROM broker_partnerships WHERE broker_id = ? AND is_existing_relationship = 1', brokerId),
      db.get<{ c: number }>("SELECT COUNT(*) as c FROM legal_entities WHERE broker_id = ? AND verification_status = 'verified'", brokerId),
      updated.affiliate_network_id
        ? db.get<AffiliateNetworkRecord>('SELECT * FROM affiliate_networks WHERE id = ?', updated.affiliate_network_id)
        : Promise.resolve(null),
    ]);

    const prio = computePartnershipPriority({
      intel: updated,
      hasExistingRelationship: Number(exRow?.c ?? 0) > 0,
      network: net || null,
      verifiedEntityCount: Number(entRow?.c ?? 1),
    });

    await db.run(
      `UPDATE broker_affiliate_intelligence SET priority_score = ?, priority_tier = ?, priority_explanation = ?, updated_at = datetime('now') WHERE broker_id = ?`,
      prio.score,
      prio.tier,
      prio.explanation,
      brokerId
    );

    await recordAuditLog(db, admin, 'UPDATE_PARTNERSHIP_INTELLIGENCE', 'broker_affiliate_intelligence', brokerId, d);
    return adminJson({ ok: true, priority: prio });
  }

  // 4. SIMPLIFIED DIRECT PARTNERSHIP STATUS UPDATE (Phase 4A.1)
  const transitionMatch = pathname.match(/^\/api\/admin\/partnerships\/brokers\/(\d+)\/transition$/);
  if (method === 'POST' && transitionMatch) {
    const denied = denyRole('commercial', 'compliance');
    if (denied) return denied;
    const brokerId = Number(transitionMatch[1]);

    const schema = z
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

    const parsed = schema.safeParse(await readJsonBody(request));
    if (!parsed.success) return adminJson({ error: 'Invalid partnership status update payload.' }, 400);

    const d = parsed.data;
    const targetState: PartnershipLifecycleState = d.simpleStatus
      ? SIMPLE_TO_CANONICAL_LIFECYCLE[d.simpleStatus]
      : d.toState!;

    const broker = await db.get<{ id: number; slug: string; name: string; official_website: string }>(
      'SELECT id, slug, name, official_website FROM brokers WHERE id = ?',
      brokerId
    );
    if (!broker) return adminJson({ error: 'Broker not found.' }, 404);

    const intel = await db.get<BrokerAffiliateIntelligenceRecord>(
      'SELECT * FROM broker_affiliate_intelligence WHERE broker_id = ?',
      brokerId
    );
    if (!intel) return adminJson({ error: 'Broker affiliate intelligence record not found.' }, 404);

    const partnership = d.partnershipId
      ? await db.get<BrokerPartnershipRecord>(
          'SELECT * FROM broker_partnerships WHERE id = ? AND broker_id = ?',
          d.partnershipId,
          brokerId
        )
      : undefined;
    if (d.partnershipId && !partnership) {
      return adminJson({ error: 'Referenced partnership record not found for this broker.' }, 404);
    }

    if (
      (targetState === 'commercial_activation_authorised' || targetState === 'partnership_active') &&
      !['super_admin', 'commercial'].includes(admin.role)
    ) {
      return adminJson({ error: 'Only Super Admin or Commercial role may set Active publication status.' }, 403);
    }

    const fromState = (partnership ? partnership.lifecycle_state : intel.lifecycle_state) as PartnershipLifecycleState;
    const [globalActive, activeLinkRow] = await Promise.all([
      isGlobalCommercialActive(db),
      db.get<{ c: number }>('SELECT COUNT(*) as c FROM referral_links WHERE broker_id = ? AND link_enabled = 1', brokerId),
    ]);
    const hasPreservedLink = /[?&](camp|ref|aff|bta|partner|clickid)=|\/rc\/|\/go\/|\/visit\//i.test(
      broker.official_website || ''
    );
    const hasLivePublicLink = Number(activeLinkRow?.c ?? 0) > 0 || hasPreservedLink;

    const check = validateLifecycleTransition({
      fromState,
      toState: targetState,
      ownerConfirmed: d.ownerConfirmed,
      globalCommercialActive: globalActive,
      hasLivePublicLink,
    });
    if (!check.allowed) {
      return adminJson({ error: check.reason, requiresOwnerConfirmation: check.requiresOwnerConfirmation }, 400);
    }

    const hasExtTable = await hasAutomationExtTable(db);
    let datePartnershipId: number | null = null;
    if (d.applicationDate) {
      if (!hasExtTable) return adminJson({ error: 'Application date storage is unavailable. Complete the partnership metadata migration first.' }, 409);
      const candidates = partnership ? [partnership] : await db.all<{ id: number }>(
        'SELECT id FROM broker_partnerships WHERE broker_id = ? LIMIT 2', brokerId
      );
      const dateRelationship = resolveApplicationDateRelationship(candidates, d.partnershipId ?? null);
      if (!dateRelationship) return adminJson({ error: 'Select or create a partnership relationship before recording an application date.' }, 400);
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

    const statements: Array<{ sql: string; params?: unknown[] }> = [];
    if (partnership) {
      statements.push({
        sql: `UPDATE broker_partnerships
              SET lifecycle_state = ?,
                  follow_up_date = CASE WHEN ? != '' THEN ? ELSE follow_up_date END,
                  updated_at = datetime('now')
              WHERE id = ?`,
        params: [targetState, d.expectedResponseDate, d.expectedResponseDate, partnership.id],
      });
    }
    statements.push({
      sql: `UPDATE broker_affiliate_intelligence
            SET lifecycle_state = ?,
                follow_up_date = CASE WHEN ? != '' THEN ? ELSE follow_up_date END,
                recommended_next_action = CASE WHEN ? != '' THEN ? ELSE recommended_next_action END,
                updated_at = datetime('now')
            WHERE broker_id = ?`,
      params: [
        targetState,
        d.expectedResponseDate,
        d.expectedResponseDate,
        d.nextAction,
        d.nextAction,
        brokerId,
      ],
    });
    if (isPausingOrEnding) {
      statements.push(
        {
          sql: "UPDATE referral_links SET link_enabled = 0, updated_at = datetime('now') WHERE broker_id = ?",
          params: [brokerId],
        },
        {
          sql: "UPDATE affiliate_programmes SET campaign_enabled = 0, agreement_status = ?, updated_at = datetime('now') WHERE broker_id = ?",
          params: [targetState === 'partnership_terminated' ? 'expired' : 'suspended', brokerId],
        }
      );
    }
    const syncedExtFromTransition = mapLifecycleToExtApprovalStatus(targetState);
    if (datePartnershipId !== null) {
      statements.push({ sql: UPSERT_APPLICATION_DATE_SQL, params: [datePartnershipId, d.applicationDate, syncedExtFromTransition || 'pending'] });
    }
    if (syncedExtFromTransition && hasExtTable) {
      statements.push(
        partnership
          ? {
              sql: `UPDATE broker_partnership_automation_ext
                    SET partnership_approval_status = ?, updated_at = datetime('now')
                    WHERE partnership_id = ?`,
              params: [syncedExtFromTransition, partnership.id],
            }
          : {
              sql: `UPDATE broker_partnership_automation_ext
                    SET partnership_approval_status = ?, updated_at = datetime('now')
                    WHERE partnership_id IN (SELECT id FROM broker_partnerships WHERE broker_id = ?)`,
              params: [syncedExtFromTransition, brokerId],
            }
      );
    }
    statements.push({
      sql: `INSERT INTO partnership_lifecycle_events (
        broker_id, intelligence_id, partnership_id, from_state, to_state,
        action_type, actor_email, actor_role, owner_confirmed, evidence_reference, notes
      ) VALUES (?, ?, ?, ?, ?, 'status_update', ?, ?, ?, ?, ?)`,
      params: [
        brokerId,
        intel.id,
        partnership?.id ?? null,
        fromState,
        targetState,
        admin.email,
        admin.role,
        d.ownerConfirmed ? 1 : 0,
        referenceText,
        combinedNotes,
      ],
    });
    await db.batch(statements);

    const effectiveLiveLink = isPausingOrEnding ? hasPreservedLink : hasLivePublicLink;
    const resolvedSimpleStatus = mapLifecycleToSimpleStatus(targetState, effectiveLiveLink);

    await recordAuditLog(db, admin, 'PARTNERSHIP_LIFECYCLE_TRANSITION', 'broker_affiliate_intelligence', brokerId, {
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
    return adminJson({
      ok: true,
      fromState,
      toState: targetState,
      simpleStatus: resolvedSimpleStatus,
      simpleStatusLabel: SIMPLE_STATUS_LABELS[resolvedSimpleStatus],
      hasLivePublicLink: effectiveLiveLink,
      allowedNextStates: getAllowedNextStates(targetState),
    });
  }

  // 5. CREATE RELATIONSHIP (DUPLICATE PROTECTION)
  if (method === 'POST' && pathname === '/api/admin/partnerships/relationships') {
    const denied = denyRole('commercial', 'compliance');
    if (denied) return denied;

    const schema = z.object({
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
    const parsed = schema.safeParse(await readJsonBody(request));
    if (!parsed.success) return adminJson({ error: 'Invalid partnership relationship payload.' }, 400);

    const d = parsed.data;
    const broker = await db.get<{ id: number; slug: string; name: string }>(
      'SELECT id, slug, name FROM brokers WHERE id = ?',
      d.broker_id
    );
    if (!broker) return adminJson({ error: 'Broker not found.' }, 404);

    const existingList = await db.all<BrokerPartnershipRecord>('SELECT * FROM broker_partnerships WHERE broker_id = ?', d.broker_id);
    if (existingList.length > 0 && !d.allowSeparateArrangement) {
      return adminJson(
        {
          error: `Duplicate registration blocked: ${broker.name} already has ${existingList.length} recorded partnership relationship(s).`,
          existingRelationships: existingList.map((r) => ({
            id: r.id,
            relationship_name: r.relationship_name,
            applicant_type: r.applicant_type,
            external_affiliate_id: r.external_affiliate_id,
            provenance: r.provenance,
          })),
        },
        409
      );
    }

    const intel = await db.get<{ id: number }>('SELECT id FROM broker_affiliate_intelligence WHERE broker_id = ?', d.broker_id);
    const lifecycleState: PartnershipLifecycleState = d.is_existing_relationship
      ? 'existing_partnership_identified'
      : 'application_preparation_pending';
    const guardKey = `${broker.slug}:${d.applicant_type}:${d.external_affiliate_id || Date.now().toString(36)}`;

    const info = await db.run(
      `INSERT INTO broker_partnerships (
        broker_id, intelligence_id, legal_entity_id, affiliate_network_id, partner_profile_id,
        relationship_name, programme_operator, contracting_counterparty, applicant_type, applicant_identity,
        provenance, is_existing_relationship, external_affiliate_id,
        approved_channels_json, permitted_jurisdictions_json, permitted_products_json,
        lifecycle_state, commercial_model, negotiated_terms_summary,
        referral_link_verified, compliance_review_status, owner_activation_authorised, commercial_activation_eligible,
        duplicate_guard_key, follow_up_date, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'not_started', 0, 0, ?, ?, ?)`,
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

    if (d.is_existing_relationship && intel) {
      await db.run(
        `UPDATE broker_affiliate_intelligence
         SET lifecycle_state = 'existing_partnership_identified', preferred_applicant_type = 'review_existing', updated_at = datetime('now')
         WHERE id = ?`,
        intel.id
      );
    }

    await db.run(
      `INSERT INTO partnership_lifecycle_events (
        broker_id, intelligence_id, partnership_id, from_state, to_state,
        action_type, actor_email, actor_role, owner_confirmed, notes
      ) VALUES (?, ?, ?, '', ?, 'create_relationship', ?, ?, 1, ?)`,
      d.broker_id,
      intel?.id ?? null,
      info.lastInsertRowid,
      lifecycleState,
      admin.email,
      admin.role,
      `Recorded ${d.provenance} ${d.applicant_type} relationship '${d.relationship_name}'.`
    );

    await recordAuditLog(db, admin, 'CREATE_BROKER_PARTNERSHIP', 'broker_partnerships', info.lastInsertRowid, {
      broker_id: d.broker_id,
      applicant_type: d.applicant_type,
      provenance: d.provenance,
    });
    return adminJson({ id: info.lastInsertRowid, lifecycle_state: lifecycleState }, 201);
  }

  // 6. PATCH RELATIONSHIP
  const relPatchMatch = pathname.match(/^\/api\/admin\/partnerships\/relationships\/(\d+)$/);
  if (method === 'PATCH' && relPatchMatch) {
    const denied = denyRole('commercial', 'compliance');
    if (denied) return denied;
    const id = Number(relPatchMatch[1]);

    const schema = z.object({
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
    const parsed = schema.safeParse(await readJsonBody(request));
    if (!parsed.success) return adminJson({ error: 'Invalid partnership update payload.' }, 400);

    const existing = await db.get<BrokerPartnershipRecord>('SELECT * FROM broker_partnerships WHERE id = ?', id);
    if (!existing) return adminJson({ error: 'Partnership record not found.' }, 404);

    if (parsed.data.compliance_review_status && !['compliance', 'super_admin'].includes(admin.role)) {
      return adminJson({ error: 'Only Compliance or Super Admin may modify compliance review status.' }, 403);
    }
    if (parsed.data.owner_activation_authorised === true) {
      if (admin.role !== 'super_admin') return adminJson({ error: 'Only Super Admin may authorise commercial activation.' }, 403);
      if (!(await isGlobalCommercialActive(db))) {
        return adminJson(
          { error: 'Cannot authorise partnership activation while Global Platform commercial switch is disabled (fail-closed safeguard).' },
          400
        );
      }
    }

    const d = parsed.data;
    const updates: string[] = [];
    const values: unknown[] = [];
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
      await db.run(`UPDATE broker_partnerships SET ${updates.join(', ')} WHERE id = ?`, ...values);
      await recordAuditLog(db, admin, 'UPDATE_BROKER_PARTNERSHIP', 'broker_partnerships', id, d);
    }
    return adminJson({ ok: true });
  }

  // 7. EVIDENCE
  if (method === 'POST' && pathname === '/api/admin/partnerships/evidence') {
    const denied = denyRole('commercial', 'compliance', 'researcher');
    if (denied) return denied;
    const schema = z.object({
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
    const parsed = schema.safeParse(await readJsonBody(request));
    if (!parsed.success || !isSafeHttpUrl(parsed.data.source_url)) {
      return adminJson({ error: 'Invalid partnership evidence payload or unsafe URL.' }, 400);
    }
    const d = parsed.data;
    const intel = d.broker_id
      ? await db.get<{ id: number }>('SELECT id FROM broker_affiliate_intelligence WHERE broker_id = ?', d.broker_id)
      : null;

    const info = await db.run(
      `INSERT INTO partnership_evidence (
        broker_id, intelligence_id, partnership_id, affiliate_network_id,
        source_type, source_url, source_title, verified_fact, confidence,
        verification_date, review_due_date, status, notes, recorded_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
      admin.email
    );
    await recordAuditLog(db, admin, 'CREATE_PARTNERSHIP_EVIDENCE', 'partnership_evidence', info.lastInsertRowid, {
      broker_id: d.broker_id ?? null,
    });
    return adminJson({ id: info.lastInsertRowid }, 201);
  }

  // 7B. PATCH EXISTING PARTNERSHIP EVIDENCE RECORD
  const evidencePatchMatch = pathname.match(/^\/api\/admin\/partnerships\/evidence\/(\d+)$/);
  if (method === 'PATCH' && evidencePatchMatch) {
    const denied = denyRole('commercial', 'compliance', 'researcher');
    if (denied) return denied;
    const id = Number(evidencePatchMatch[1]);
    const schema = z.object({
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
        .optional(),
      source_url: z.string().trim().url().max(500).optional(),
      source_title: z.string().trim().max(240).optional(),
      verified_fact: z.string().trim().min(5).max(1500).optional(),
      confidence: z.enum(['high', 'medium', 'low']).optional(),
      verification_date: z.string().trim().min(8).max(20).optional(),
      review_due_date: z.string().trim().max(20).nullable().optional(),
      status: z.enum(['verified', 'owner_supplied_unverified', 'secondary_lead', 'stale', 'conflicting']).optional(),
      notes: z.string().trim().max(1000).optional(),
    });
    const parsed = schema.safeParse(await readJsonBody(request));
    if (!parsed.success || (parsed.data.source_url !== undefined && !isSafeHttpUrl(parsed.data.source_url))) {
      return adminJson({ error: 'Invalid evidence update payload or unsafe URL.' }, 400);
    }
    const existing = await db.get('SELECT id FROM partnership_evidence WHERE id = ?', id);
    if (!existing) return adminJson({ error: 'Evidence record not found.' }, 404);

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
      await db.run(`UPDATE partnership_evidence SET ${updates.join(', ')} WHERE id = ?`, ...values);
      await recordAuditLog(db, admin, 'UPDATE_PARTNERSHIP_EVIDENCE', 'partnership_evidence', id, d);
    }
    return adminJson({ ok: true });
  }

  // 8. NETWORKS & REUSABLE PUBLISHER ACCOUNTS
  if (method === 'GET' && pathname === '/api/admin/partnerships/networks') {
    const denied = denyRole('commercial', 'compliance', 'researcher');
    if (denied) return denied;
    const canViewAccounts = ['super_admin', 'commercial', 'compliance'].includes(admin.role);
    const [networks, links, accounts] = await Promise.all([
      db.all<AffiliateNetworkRecord>('SELECT * FROM affiliate_networks ORDER BY network_type ASC, name ASC'),
      db.all<{ affiliate_network_id: number; broker_id: number; broker_name: string; broker_slug: string; lifecycle_state: string; corporate_eligibility_status: string; priority_tier: string }>(
        `SELECT bai.affiliate_network_id, b.id as broker_id, b.name as broker_name, b.slug as broker_slug,
                bai.lifecycle_state, bai.corporate_eligibility_status, bai.priority_tier
         FROM broker_affiliate_intelligence bai
         JOIN brokers b ON b.id = bai.broker_id
         WHERE bai.affiliate_network_id IS NOT NULL AND b.publication_status = 'published'
         ORDER BY b.name ASC`
      ),
      canViewAccounts
        ? db.all<NetworkPublisherAccountRecord>(
            `SELECT npa.*, an.name as network_name, an.slug as network_slug
             FROM network_publisher_accounts npa
             JOIN affiliate_networks an ON an.id = npa.affiliate_network_id
             ORDER BY npa.is_default DESC, npa.id ASC`
          )
        : Promise.resolve([] as NetworkPublisherAccountRecord[]),
    ]);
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
    return adminJson({
      networks: networks.map((n) => ({
        ...n,
        participating_broker_count: (byNetwork.get(n.id) || []).length,
        participating_brokers: byNetwork.get(n.id) || [],
        publisher_accounts: accountsByNetwork.get(n.id) || [],
      })),
    });
  }

  // 8B. REUSABLE SHARED NETWORK PUBLISHER ACCOUNTS CRUD
  const netAccountCreateMatch = pathname.match(/^\/api\/admin\/partnerships\/networks\/(\d+)\/accounts$/);
  if (method === 'POST' && netAccountCreateMatch) {
    const denied = denyRole('commercial', 'compliance');
    if (denied) return denied;
    const networkId = Number(netAccountCreateMatch[1]);
    const network = await db.get<{ id: number; slug: string; name: string }>(
      'SELECT id, slug, name FROM affiliate_networks WHERE id = ?',
      networkId
    );
    if (!network) return adminJson({ error: 'Affiliate network not found.' }, 404);

    const schema = z.object({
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
    const parsed = schema.safeParse(await readJsonBody(request));
    if (!parsed.success || !isOptionalSafeUrl(parsed.data.portal_url)) {
      return adminJson({ error: 'Invalid publisher account payload or unsafe URL.' }, 400);
    }
    const sensitiveFindings = detectForbiddenSensitiveData(parsed.data as Record<string, unknown>);
    if (sensitiveFindings.length > 0) {
      return adminJson(
        { error: 'Do not store passwords, API secrets, or banking details in publisher account notes.', findings: sensitiveFindings },
        400
      );
    }
    const d = parsed.data;
    const baseSlug = slugify(`${network.slug}-${d.account_name}-${d.applicant_type}`);
    const exists = await db.get('SELECT id FROM network_publisher_accounts WHERE slug = ?', baseSlug);
    const finalSlug = exists ? `${baseSlug}-${Date.now().toString(36)}` : baseSlug;
    if (d.is_default) {
      await db.run('UPDATE network_publisher_accounts SET is_default = 0 WHERE affiliate_network_id = ?', networkId);
    }
    const info = await db.run(
      `INSERT INTO network_publisher_accounts (
        affiliate_network_id, slug, account_name, applicant_type, partner_profile_id,
        account_identifier, account_status, reusability_confirmed, reusability_notes,
        is_default, portal_url, last_verified_at, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, date('now'), ?)`,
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
    await recordAuditLog(db, admin, 'CREATE_NETWORK_PUBLISHER_ACCOUNT', 'network_publisher_accounts', info.lastInsertRowid, {
      networkId,
      account_name: d.account_name,
    });
    return adminJson({ id: info.lastInsertRowid, slug: finalSlug }, 201);
  }

  const netAccountPatchMatch = pathname.match(/^\/api\/admin\/partnerships\/network-accounts\/(\d+)$/);
  if (method === 'PATCH' && netAccountPatchMatch) {
    const denied = denyRole('commercial', 'compliance');
    if (denied) return denied;
    const id = Number(netAccountPatchMatch[1]);
    const existing = await db.get<{ id: number; affiliate_network_id: number }>(
      'SELECT id, affiliate_network_id FROM network_publisher_accounts WHERE id = ?',
      id
    );
    if (!existing) return adminJson({ error: 'Publisher account not found.' }, 404);

    const schema = z.object({
      account_name: z.string().trim().min(2).max(160).optional(),
      applicant_type: z.enum(['corporate', 'individual', 'unverified']).optional(),
      partner_profile_id: z.number().int().positive().nullable().optional(),
      account_identifier: z.string().trim().max(200).optional(),
      account_status: z.enum(['not_registered', 'pending_verification', 'active', 'suspended', 'inactive']).optional(),
      reusability_confirmed: z.boolean().optional(),
      reusability_notes: z.string().trim().max(1500).optional(),
      is_default: z.boolean().optional(),
      portal_url: z.string().trim().max(400).optional(),
      notes: z.string().trim().max(1500).optional(),
    });
    const parsed = schema.safeParse(await readJsonBody(request));
    if (!parsed.success || !isOptionalSafeUrl(parsed.data.portal_url)) {
      return adminJson({ error: 'Invalid publisher account update payload or unsafe URL.' }, 400);
    }
    const sensitiveFindings = detectForbiddenSensitiveData(parsed.data as Record<string, unknown>);
    if (sensitiveFindings.length > 0) {
      return adminJson(
        { error: 'Do not store passwords, API secrets, or banking details in publisher account notes.', findings: sensitiveFindings },
        400
      );
    }
    const d = parsed.data;
    if (d.is_default) {
      await db.run('UPDATE network_publisher_accounts SET is_default = 0 WHERE affiliate_network_id = ?', existing.affiliate_network_id);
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
      await db.run(`UPDATE network_publisher_accounts SET ${updates.join(', ')} WHERE id = ?`, ...values);
      await recordAuditLog(db, admin, 'UPDATE_NETWORK_PUBLISHER_ACCOUNT', 'network_publisher_accounts', id, d);
    }
    return adminJson({ ok: true });
  }

  if (method === 'POST' && pathname === '/api/admin/partnerships/networks') {
    const denied = denyRole('commercial', 'compliance', 'researcher');
    if (denied) return denied;
    const schema = z.object({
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
    const parsed = schema.safeParse(await readJsonBody(request));
    if (!parsed.success || !isSafeHttpUrl(parsed.data.official_website) || !isOptionalSafeUrl(parsed.data.publisher_registration_url)) {
      return adminJson({ error: 'Invalid affiliate network payload or unsafe URL.' }, 400);
    }
    const slug = slugify(parsed.data.name);
    const dup = await db.get('SELECT id FROM affiliate_networks WHERE slug = ?', slug);
    if (dup) return adminJson({ error: 'An affiliate network with this name already exists.' }, 409);

    const info = await db.run(
      `INSERT INTO affiliate_networks (
        slug, name, network_type, official_website, publisher_registration_url,
        individual_eligibility, corporate_eligibility, uk_publisher_eligibility,
        network_fees, comparative_assessment, notes, last_researched_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, date('now'))`,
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
    await recordAuditLog(db, admin, 'CREATE_AFFILIATE_NETWORK', 'affiliate_networks', info.lastInsertRowid, { name: parsed.data.name });
    return adminJson({ id: info.lastInsertRowid, slug }, 201);
  }

  // 9. PROFILES & CHANNELS (RESTRICTED TO COMMERCIAL / COMPLIANCE / SUPER ADMIN)
  if (method === 'GET' && pathname === '/api/admin/partnerships/profiles') {
    const denied = denyRole('commercial', 'compliance');
    if (denied) return denied;
    const [profilesRaw, channels] = await Promise.all([
      db.all<PartnerProfileRecord>('SELECT * FROM partner_profiles ORDER BY is_preferred DESC, id ASC'),
      db.all<MarketingChannelRecord>('SELECT * FROM marketing_channels ORDER BY id ASC'),
    ]);
    return adminJson({
      profiles: profilesRaw.map((p) => ({ ...p, computedMissingFields: computeProfileMissingFields(p) })),
      channels,
    });
  }

  if (method === 'PUT' && pathname === '/api/admin/partnerships/profiles') {
    const denied = denyRole('commercial', 'compliance');
    if (denied) return denied;
    const schema = z.object({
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
    const parsed = schema.safeParse(await readJsonBody(request));
    if (!parsed.success || !isOptionalSafeUrl(parsed.data.primary_website)) {
      return adminJson({ error: 'Invalid partner profile payload or unsafe URL.' }, 400);
    }

    const sensitiveFindings = detectForbiddenSensitiveData(parsed.data as Record<string, unknown>);
    if (sensitiveFindings.length > 0) {
      return adminJson(
        {
          error: 'Sensitive personal, banking, or credential data is strictly prohibited in YMG partner profiles.',
          findings: sensitiveFindings,
        },
        400
      );
    }

    const { id, ...fields } = parsed.data;
    const existing = await db.get<PartnerProfileRecord>('SELECT * FROM partner_profiles WHERE id = ?', id);
    if (!existing) return adminJson({ error: 'Partner profile not found.' }, 404);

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

    await db.run(`UPDATE partner_profiles SET ${updates.join(', ')} WHERE id = ?`, ...values);
    await recordAuditLog(db, admin, 'UPDATE_PARTNER_PROFILE', 'partner_profiles', id, { missingCount: missing.length });
    return adminJson({ ok: true, missingFields: missing });
  }

  // 10. CHANNELS
  if (method === 'POST' && pathname === '/api/admin/partnerships/channels') {
    const denied = denyRole('commercial', 'compliance');
    if (denied) return denied;
    const schema = z.object({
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
    const parsed = schema.safeParse(await readJsonBody(request));
    if (!parsed.success || !isOptionalSafeUrl(parsed.data.official_url)) {
      return adminJson({ error: 'Invalid marketing channel payload or unsafe URL.' }, 400);
    }
    const slug = slugify(parsed.data.name);
    const dup = await db.get('SELECT id FROM marketing_channels WHERE slug = ?', slug);
    if (dup) return adminJson({ error: 'A marketing channel with this name already exists.' }, 409);

    const d = parsed.data;
    const info = await db.run(
      `INSERT INTO marketing_channels (
        slug, name, channel_type, official_url, description,
        audience_size_verified, audience_geography_verified, content_categories_json,
        traffic_acquisition_methods, intended_promotional_activities,
        analytics_verified, analytics_notes, is_approved_for_applications, is_archived, last_verified_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, date('now'))`,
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
    await recordAuditLog(db, admin, 'CREATE_MARKETING_CHANNEL', 'marketing_channels', info.lastInsertRowid, { name: d.name });
    return adminJson({ id: info.lastInsertRowid, slug }, 201);
  }

  const chanPatchMatch = pathname.match(/^\/api\/admin\/partnerships\/channels\/(\d+)$/);
  if (method === 'PATCH' && chanPatchMatch) {
    const denied = denyRole('commercial', 'compliance');
    if (denied) return denied;
    const id = Number(chanPatchMatch[1]);
    const schema = z.object({
      name: z.string().trim().min(2).max(160).optional(),
      channel_type: z.enum(['website', 'education_brand', 'youtube', 'telegram', 'editorial_content', 'seo_organic', 'other']).optional(),
      official_url: z.string().trim().max(400).optional(),
      description: z.string().trim().max(1500).optional(),
      audience_size_verified: z.string().trim().max(240).optional(),
      audience_geography_verified: z.string().trim().max(240).optional(),
      traffic_acquisition_methods: z.string().trim().max(600).optional(),
      intended_promotional_activities: z.string().trim().max(1000).optional(),
      analytics_verified: z.boolean().optional(),
      analytics_notes: z.string().trim().max(1000).optional(),
      is_approved_for_applications: z.boolean().optional(),
      is_archived: z.boolean().optional(),
    });
    const parsed = schema.safeParse(await readJsonBody(request));
    if (!parsed.success || !isOptionalSafeUrl(parsed.data.official_url)) {
      return adminJson({ error: 'Invalid marketing channel update.' }, 400);
    }
    const d = parsed.data;
    const updates: string[] = [];
    const values: unknown[] = [];
    if (d.name !== undefined) { updates.push('name = ?'); values.push(d.name); }
    if (d.channel_type !== undefined) { updates.push('channel_type = ?'); values.push(d.channel_type); }
    if (d.official_url !== undefined) { updates.push('official_url = ?'); values.push(d.official_url); }
    if (d.description !== undefined) { updates.push('description = ?'); values.push(d.description); }
    if (d.audience_size_verified !== undefined) { updates.push('audience_size_verified = ?'); values.push(d.audience_size_verified); }
    if (d.audience_geography_verified !== undefined) { updates.push('audience_geography_verified = ?'); values.push(d.audience_geography_verified); }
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
      await db.run(`UPDATE marketing_channels SET ${updates.join(', ')} WHERE id = ?`, ...values);
      await recordAuditLog(db, admin, 'UPDATE_MARKETING_CHANNEL', 'marketing_channels', id, d);
    }
    return adminJson({ ok: true });
  }

  // 11. TASKS & RESUMABLE QUEUE SYNC
  if (method === 'GET' && pathname === '/api/admin/partnerships/tasks') {
    const denied = denyRole('commercial', 'compliance', 'researcher');
    if (denied) return denied;
    const status = url.searchParams.get('status') || '';
    const tasks = status
      ? await db.all(
          `SELECT prt.*, b.name as broker_name, b.slug as broker_slug, bai.lifecycle_state, bai.priority_tier
           FROM partnership_research_tasks prt
           JOIN brokers b ON b.id = prt.broker_id
           LEFT JOIN broker_affiliate_intelligence bai ON bai.broker_id = prt.broker_id
           WHERE prt.status = ?
           ORDER BY CASE prt.priority WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END, prt.id DESC`,
          status
        )
      : await db.all(
          `SELECT prt.*, b.name as broker_name, b.slug as broker_slug, bai.lifecycle_state, bai.priority_tier
           FROM partnership_research_tasks prt
           JOIN brokers b ON b.id = prt.broker_id
           LEFT JOIN broker_affiliate_intelligence bai ON bai.broker_id = prt.broker_id
           ORDER BY CASE prt.status WHEN 'open' THEN 0 WHEN 'in_progress' THEN 1 WHEN 'blocked_external' THEN 2 ELSE 3 END,
                    CASE prt.priority WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END, prt.id DESC`
        );
    return adminJson({ tasks });
  }

  const taskPatchMatch = pathname.match(/^\/api\/admin\/partnerships\/tasks\/(\d+)$/);
  if (method === 'PATCH' && taskPatchMatch) {
    const denied = denyRole('commercial', 'compliance', 'researcher');
    if (denied) return denied;
    const id = Number(taskPatchMatch[1]);
    const schema = z.object({
      status: z.enum(['open', 'in_progress', 'blocked_external', 'completed', 'dismissed']).optional(),
      priority: z.enum(['high', 'medium', 'low']).optional(),
      next_step: z.string().trim().max(600).optional(),
      due_date: z.string().trim().max(30).nullable().optional(),
      assigned_to: z.string().trim().max(160).optional(),
    });
    const parsed = schema.safeParse(await readJsonBody(request));
    if (!parsed.success) return adminJson({ error: 'Invalid research task update.' }, 400);
    const updates: string[] = [];
    const values: unknown[] = [];
    for (const [k, v] of Object.entries(parsed.data)) {
      if (v !== undefined) {
        updates.push(`${k} = ?`);
        values.push(v);
      }
    }
    if (parsed.data.status === 'completed') updates.push("completed_at = datetime('now')");
    if (updates.length > 0) {
      updates.push("updated_at = datetime('now')");
      values.push(id);
      await db.run(`UPDATE partnership_research_tasks SET ${updates.join(', ')} WHERE id = ?`, ...values);
      await recordAuditLog(db, admin, 'UPDATE_RESEARCH_TASK', 'partnership_research_tasks', id, parsed.data);
    }
    return adminJson({ ok: true });
  }

  if (method === 'POST' && pathname === '/api/admin/partnerships/tasks/sync-queue') {
    const denied = denyRole('commercial', 'compliance', 'researcher');
    if (denied) return denied;
    const missingBrokers = await db.all<{ id: number; name: string }>(
      `SELECT b.id, b.name
       FROM brokers b
       LEFT JOIN broker_affiliate_intelligence bai ON bai.broker_id = b.id
       WHERE b.publication_status = 'published' AND bai.id IS NULL`
    );
    let queuedNew = 0;
    for (const b of missingBrokers) {
      await ensureBrokerQueuedForAffiliateResearchAsync(db, b.id, b.name, admin.email, admin.role);
      queuedNew++;
    }
    const today = new Date().toISOString().slice(0, 10);
    const stale = await db.all<{ broker_id: number; name: string }>(
      `SELECT DISTINCT pe.broker_id, b.name
       FROM partnership_evidence pe
       JOIN brokers b ON b.id = pe.broker_id
       WHERE pe.review_due_date IS NOT NULL AND pe.review_due_date < ?
         AND NOT EXISTS (
           SELECT 1 FROM partnership_research_tasks prt
           WHERE prt.broker_id = pe.broker_id AND prt.task_type = 'stale_evidence' AND prt.status IN ('open','in_progress')
         )`,
      today
    );
    let queuedStale = 0;
    for (const s of stale) {
      await db.run(
        `INSERT INTO partnership_research_tasks (broker_id, task_type, status, priority, summary, next_step)
         VALUES (?, 'stale_evidence', 'open', 'medium', ?, ?)`,
        s.broker_id,
        `Re-verify affiliate programme terms and eligibility evidence for ${s.name}.`,
        'Check official partner page and terms for changes and update verification date.'
      );
      queuedStale++;
    }
    await recordAuditLog(db, admin, 'SYNC_PARTNERSHIP_RESEARCH_QUEUE', 'partnership_research_tasks', '', { queuedNew, queuedStale });
    return adminJson({ ok: true, queuedNew, queuedStale });
  }

  // 12. BATCH PREPARATION
  if (method === 'POST' && pathname === '/api/admin/partnerships/batch/prepare') {
    const denied = denyRole('commercial', 'compliance');
    if (denied) return denied;
    const schema = z.object({
      brokerIds: z.array(z.number().int().positive()).min(1).max(30),
      profileType: z.enum(['corporate', 'individual']).optional(),
      addressType: z.enum(ADDRESS_TYPES).optional(),
      programmeTrack: z.enum(['affiliate', 'shared_network', 'ib']).optional(),
    });
    const parsed = schema.safeParse(await readJsonBody(request));
    if (!parsed.success) return adminJson({ error: 'Select between 1 and 30 valid broker IDs for batch preparation.' }, 400);

    const [profiles, channels, networks, publisherAccounts] = await Promise.all([
      db.all<PartnerProfileRecord>('SELECT * FROM partner_profiles ORDER BY is_preferred DESC, id ASC'),
      db.all<MarketingChannelRecord>('SELECT * FROM marketing_channels ORDER BY id ASC'),
      db.all<AffiliateNetworkRecord>('SELECT * FROM affiliate_networks'),
      db.all<NetworkPublisherAccountRecord>(
        `SELECT npa.*, an.name as network_name, an.slug as network_slug
         FROM network_publisher_accounts npa
         JOIN affiliate_networks an ON an.id = npa.affiliate_network_id
         ORDER BY npa.is_default DESC, npa.id ASC`
      ),
    ]);
    const networksById = new Map(networks.map((n) => [n.id, n]));
    const packages = [];
    for (const brokerId of parsed.data.brokerIds) {
      const [broker, intel, relationships] = await Promise.all([
        db.get<{ id: number; slug: string; name: string }>('SELECT id, slug, name FROM brokers WHERE id = ?', brokerId),
        db.get<BrokerAffiliateIntelligenceRecord>('SELECT * FROM broker_affiliate_intelligence WHERE broker_id = ?', brokerId),
        db.all<BrokerPartnershipRecord>('SELECT * FROM broker_partnerships WHERE broker_id = ?', brokerId),
      ]);
      if (!broker || !intel) continue;
      packages.push(
        buildApplicationPackage({
          intel,
          brokerName: broker.name,
          brokerSlug: broker.slug,
          profiles,
          channels,
          existingRelationships: relationships,
          network: intel.affiliate_network_id ? networksById.get(intel.affiliate_network_id) || null : null,
          publisherAccounts,
          selectedProfileType: parsed.data.profileType,
          selectedAddressType: parsed.data.addressType,
          selectedProgrammeTrack: parsed.data.programmeTrack,
        })
      );
    }
    await recordAuditLog(db, admin, 'BATCH_PREPARE_APPLICATIONS', 'broker_affiliate_intelligence', '', {
      count: packages.length,
      profileType: parsed.data.profileType || 'auto',
      addressType: parsed.data.addressType || 'default',
    });
    return adminJson({ generatedAt: new Date().toISOString(), count: packages.length, packages });
  }

  // 12B. OPTIONAL MODULAR IMPACT.COM INTEGRATION (CLOUDFLARE WORKER SECRETS ONLY; MOCK STRICTLY OPT-IN FOR DEV/TEST)
  const allowMockImpact = env?.YMG_ALLOW_MOCK_IMPACT === 'true';
  const impactConfig: ImpactClientConfig = {
    accountSid: env?.IMPACT_ACCOUNT_SID,
    authToken: env?.IMPACT_AUTH_TOKEN,
    allowMock: allowMockImpact,
  };

  const matchBrokerIdAsync = async (hint: string, name: string): Promise<number | null> => {
    const cleanHint = slugify(hint);
    if (cleanHint) {
      const exact = await db.get<{ id: number }>('SELECT id FROM brokers WHERE slug = ? LIMIT 1', cleanHint);
      if (exact) return exact.id;
    }
    const lowerName = name.toLowerCase();
    const candidates = await db.all<{ id: number; slug: string; name: string }>(
      "SELECT id, slug, name FROM brokers WHERE publication_status = 'published'"
    );
    for (const b of candidates) {
      if (lowerName.includes(b.name.toLowerCase()) || lowerName.includes(b.slug.replace(/-/g, ' '))) {
        return b.id;
      }
    }
    return null;
  };

  if (method === 'GET' && pathname === '/api/admin/partnerships/integrations/impact/status') {
    const denied = denyRole('commercial', 'compliance');
    if (denied) return denied;
    const rows = await db.all<ExternalNetworkSyncRecord>(
      `SELECT ensr.*, b.name as broker_name, b.slug as broker_slug
       FROM external_network_sync_records ensr
       LEFT JOIN brokers b ON b.id = ensr.broker_id
       WHERE ensr.provider = 'impact'${allowMockImpact ? '' : " AND ensr.synced_mode = 'live'"}
       ORDER BY ensr.synced_at DESC, ensr.id DESC
       LIMIT 60`
    );
    const counts = {
      programmes: rows.filter((r) => r.record_type === 'programme').length,
      contracts: rows.filter((r) => r.record_type === 'contract').length,
      terms: rows.filter((r) => r.record_type === 'terms').length,
      draftTrackingLinks: rows.filter((r) => r.record_type === 'tracking_link').length,
    };
    return adminJson({
      status: buildImpactStatus(impactConfig, counts, rows[0]?.synced_at || null),
      syncRecords: rows,
    });
  }

  if (method === 'POST' && pathname === '/api/admin/partnerships/integrations/impact/test') {
    const denied = denyRole('commercial', 'compliance');
    if (denied) return denied;
    const result = await testImpactConnection(impactConfig);
    await recordAuditLog(db, admin, 'IMPACT_API_TEST_CONNECTION', 'external_network_sync_records', 'impact', {
      ok: result.ok,
      mode: result.mode,
      httpStatus: result.httpStatus,
    });
    const statusCode = result.ok ? 200 : result.mode === 'not_connected' ? 503 : 502;
    return adminJson(result, statusCode);
  }

  if (method === 'POST' && pathname === '/api/admin/partnerships/integrations/impact/sync-programmes') {
    const denied = denyRole('commercial', 'compliance');
    if (denied) return denied;
    const result = await fetchImpactCampaigns(impactConfig);
    if (!result.ok || (!allowMockImpact && result.mode !== 'live')) {
      return adminJson(
        { error: result.error || 'Impact.com API is Not Connected.', mode: result.mode },
        result.mode === 'not_connected' || !allowMockImpact ? 503 : 502
      );
    }
    const impactNet = await db.get<{ id: number }>("SELECT id FROM affiliate_networks WHERE slug = 'impact-com'");
    for (const c of result.campaigns) {
      const brokerId = await matchBrokerIdAsync(c.matchedBrokerSlugHint, c.name);
      await db.run(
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
          updated_at = datetime('now')`,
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
    await recordAuditLog(db, admin, 'IMPACT_API_SYNC_PROGRAMMES', 'external_network_sync_records', 'impact', {
      mode: result.mode,
      syncedCount: result.campaigns.length,
    });
    return adminJson({
      ok: true,
      mode: result.mode,
      syncedCount: result.campaigns.length,
      campaigns: result.campaigns,
      note: 'Synced privately into external_network_sync_records. Owner-maintained broker statuses and public links were NOT modified.',
    });
  }

  if (method === 'POST' && pathname === '/api/admin/partnerships/integrations/impact/sync-partnerships') {
    const denied = denyRole('commercial', 'compliance');
    if (denied) return denied;
    const result = await fetchImpactContracts(impactConfig);
    if (!result.ok || (!allowMockImpact && result.mode !== 'live')) {
      return adminJson(
        { error: result.error || 'Impact.com API is Not Connected.', mode: result.mode },
        result.mode === 'not_connected' || !allowMockImpact ? 503 : 502
      );
    }
    const impactNet = await db.get<{ id: number }>("SELECT id FROM affiliate_networks WHERE slug = 'impact-com'");
    for (const ct of result.contracts) {
      const brokerId = await matchBrokerIdAsync(ct.matchedBrokerSlugHint, ct.campaignName);
      await db.run(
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
          updated_at = datetime('now')`,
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
    await recordAuditLog(db, admin, 'IMPACT_API_SYNC_PARTNERSHIPS', 'external_network_sync_records', 'impact', {
      mode: result.mode,
      syncedCount: result.contracts.length,
    });
    return adminJson({
      ok: true,
      mode: result.mode,
      syncedCount: result.contracts.length,
      contracts: result.contracts,
      note: 'Contracts and commercial terms synced privately. Public website listings remain untouched.',
    });
  }

  if (method === 'POST' && pathname === '/api/admin/partnerships/integrations/impact/tracking-links') {
    const denied = denyRole('commercial');
    if (denied) return denied;
    const schema = z.object({
      programId: z.string().trim().min(1).max(64),
      programName: z.string().trim().max(200).optional(),
      brokerId: z.number().int().positive().nullable().optional(),
      deepLink: z.string().trim().max(500).optional().default(''),
      subId1: z.string().trim().max(64).optional().default('ymg'),
      sharedId: z.string().trim().max(64).optional().default('yourmarketgateway'),
    });
    const parsed = schema.safeParse(await readJsonBody(request));
    if (!parsed.success) return adminJson({ error: 'Invalid tracking link request payload.' }, 400);

    const d = parsed.data;
    const generated = await createImpactTrackingLink(impactConfig, d);
    if (!generated.ok || !generated.result || (!allowMockImpact && generated.result.mode !== 'live')) {
      const statusCode =
        generated.mode === 'not_connected' || (!allowMockImpact && generated.result?.mode === 'mock') ? 503 : 400;
      return adminJson({ error: generated.error || 'Impact.com API is Not Connected.' }, statusCode);
    }

    const impactNet = await db.get<{ id: number }>("SELECT id FROM affiliate_networks WHERE slug = 'impact-com'");
    await db.run(
      `INSERT INTO external_network_sync_records (
        provider, record_type, external_id, external_name, broker_id, affiliate_network_id,
        status, commercial_terms_summary, tracking_link_url, is_draft_link, raw_summary_json,
        synced_mode, synced_at, updated_at
      ) VALUES ('impact', 'tracking_link', ?, ?, ?, ?, 'DRAFT_NOT_PUBLISHED', ?, ?, 1, ?, ?, datetime('now'), datetime('now'))`,
      generated.result.externalId,
      generated.result.programName,
      d.brokerId ?? null,
      impactNet?.id ?? null,
      generated.result.draftOnlyNote,
      generated.result.trackingUrl,
      JSON.stringify(generated.result),
      generated.result.mode
    );

    await recordAuditLog(db, admin, 'IMPACT_API_GENERATE_DRAFT_LINK', 'external_network_sync_records', generated.result.externalId, {
      programId: d.programId,
      brokerId: d.brokerId ?? null,
      mode: generated.result.mode,
      publishedPublicly: false,
    });
    return adminJson({ ok: true, publishedPublicly: false, draftLink: generated.result }, 201);
  }

  // 13. EXPORT
  if (method === 'GET' && pathname === '/api/admin/partnerships/export') {
    const denied = denyRole('commercial', 'compliance');
    if (denied) return denied;
    const format = url.searchParams.get('format') === 'json' ? 'json' : 'csv';
    const scope = url.searchParams.get('scope') || 'intelligence';

    let rows: Record<string, unknown>[] = [];
    if (scope === 'partnerships') {
      rows = await db.all<Record<string, unknown>>(
        `SELECT bp.id, b.name as broker_name, b.slug as broker_slug, bp.relationship_name,
                bp.applicant_type, bp.applicant_identity, bp.provenance, bp.is_existing_relationship,
                bp.external_affiliate_id, bp.lifecycle_state, bp.commercial_model,
                bp.compliance_review_status, bp.referral_link_verified, bp.owner_activation_authorised,
                bp.follow_up_date, bp.notes
         FROM broker_partnerships bp
         JOIN brokers b ON b.id = bp.broker_id
         ORDER BY b.name ASC, bp.id ASC`
      );
    } else if (scope === 'networks') {
      rows = await db.all<Record<string, unknown>>(
        `SELECT id, slug, name, network_type, official_website, publisher_registration_url,
                individual_eligibility, corporate_eligibility, uk_publisher_eligibility,
                network_fees, comparative_assessment, verification_status
         FROM affiliate_networks ORDER BY name ASC`
      );
    } else {
      rows = await db.all<Record<string, unknown>>(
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
      );
    }

    await recordAuditLog(db, admin, 'EXPORT_PARTNERSHIP_DATA', scope, format, { rowCount: rows.length });

    if (format === 'json') {
      return jsonResponse(
        { exportedAt: new Date().toISOString(), scope, count: rows.length, rows },
        200,
        { ...NO_STORE, 'Content-Disposition': `attachment; filename="ymg-partnerships-${scope}.json"` }
      );
    }

    const headers = rows.length > 0 ? Object.keys(rows[0]) : ['empty'];
    const csvLines = [headers.join(','), ...rows.map((r) => headers.map((h) => escapeSafeCsvCell(r[h])).join(','))];
    return textResponse(csvLines.join('\n'), 'text/csv; charset=utf-8', 200, {
      ...NO_STORE,
      'Content-Disposition': `attachment; filename="ymg-partnerships-${scope}.csv"`,
    });
  }

  return adminJson({ error: 'Partnership admin endpoint not found.' }, 404);
}
