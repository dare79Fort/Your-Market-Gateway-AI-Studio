// Phase 4B.7 — Single Authoritative Source of Truth for Broker Jurisdiction Eligibility
// & Effective Public Referral Link Availability.
// Shared across Public Website commercial evaluation, Admin Portal Jurisdiction Eligibility tab,
// and Research Proposal indirect commercial impact analysis.

import type { YmgAsyncDb } from '../../worker/db.ts';
import {
  calculateEvidenceFreshness,
  classifyEvidenceCategory,
  loadReviewPoliciesMap,
} from './freshness.ts';
import type {
  AffiliatePromotionStatus,
  BrokerJurisdictionEligibilityRow,
  BrokerJurisdictionEvidenceLink,
  ClientEligibilityStatus,
  EffectiveReferralAvailability,
  FactCertaintyLevel,
  ReviewPolicyCategoryKey,
} from './types.ts';

function parseJsonStringArray(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function isSafeHttpUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function isDateWithinWindow(
  effectiveDate: string | null | undefined,
  expiryDate: string | null | undefined,
  todayIso: string
): boolean {
  if (effectiveDate && todayIso < effectiveDate) return false;
  if (expiryDate && todayIso > expiryDate) return false;
  return true;
}

export function isPreservedAffiliateWebsiteUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url.trim());
    const qs = parsed.search.toLowerCase();
    const p = parsed.pathname.toLowerCase();
    return (
      qs.includes('camp=') ||
      qs.includes('bta=') ||
      qs.includes('aff') ||
      qs.includes('ref=') ||
      p.includes('/rc/') ||
      p.includes('/visit/')
    );
  } catch {
    return false;
  }
}

export interface JurisdictionReferralDecisionInput {
  brokerPublicationStatus: string;
  brokerOfficialWebsite?: string | null;
  jurisdictionName: string;
  jurisdictionIso2?: string | null;
  jurisdictionResearchStatus: string;
  clientEligibilityStatus: ClientEligibilityStatus;
  affiliatePromotionStatus: AffiliatePromotionStatus;
  excludedCountryIso2s?: string[];
  productsAvailable: string[];
  requestedProductSlug?: string | null;
  candidateLinks: Array<{
    id: number;
    referral_code: string;
    destination_url: string;
    link_enabled: number;
    agreement_status: string;
    prog_effective_date: string | null;
    prog_expiry_date: string | null;
    link_effective_date: string | null;
    link_expiry_date: string | null;
    jurisdiction_id: number;
    product_slug: string;
    customer_category: string;
  }>;
  todayIso?: string;
}

export interface JurisdictionReferralDecisionOutput {
  allowed: boolean;
  availability: EffectiveReferralAvailability;
  label: string;
  reasons: string[];
  referralCode: string | null;
  selectedLinkId: number | null;
  hasSavedUnpublishedLink: boolean;
}

/**
 * Pure, single-source-of-truth decision function matching public referral availability 1:1.
 * Used by BOTH public website endpoints and the Admin Portal Jurisdiction Eligibility tab.
 */
export function evaluateEffectiveJurisdictionReferral(
  input: JurisdictionReferralDecisionInput
): JurisdictionReferralDecisionOutput {
  const today = input.todayIso || new Date().toISOString().slice(0, 10);
  const hasSavedUnpublishedLink = input.candidateLinks.some(
    (l) => l.link_enabled === 0 && isSafeHttpUrl(l.destination_url)
  );
  const preservedWebsite = isPreservedAffiliateWebsiteUrl(input.brokerOfficialWebsite);

  // 1. Hard regulatory & jurisdictional safeguards (fail closed)
  if (input.jurisdictionResearchStatus === 'restricted') {
    return {
      allowed: false,
      availability: 'suppressed',
      label: 'Suppressed (Restricted Jurisdiction)',
      reasons: [
        `${input.jurisdictionName} has regulatory status 'restricted'; commercial referral links are suppressed.`,
      ],
      referralCode: null,
      selectedLinkId: null,
      hasSavedUnpublishedLink,
    };
  }

  if (
    input.clientEligibilityStatus === 'restricted' ||
    input.clientEligibilityStatus === 'prohibited'
  ) {
    return {
      allowed: false,
      availability: 'suppressed',
      label: `Suppressed (Broker ${input.clientEligibilityStatus === 'prohibited' ? 'Prohibited' : 'Restricted'})`,
      reasons: [
        `Client onboarding is ${input.clientEligibilityStatus} in ${input.jurisdictionName}; referral links are suppressed.`,
      ],
      referralCode: null,
      selectedLinkId: null,
      hasSavedUnpublishedLink,
    };
  }

  if (input.affiliatePromotionStatus === 'restricted') {
    return {
      allowed: false,
      availability: 'suppressed',
      label: 'Suppressed (Affiliate Promotion Restricted)',
      reasons: [
        `Affiliate commercial promotion is explicitly restricted for ${input.jurisdictionName}.`,
      ],
      referralCode: null,
      selectedLinkId: null,
      hasSavedUnpublishedLink,
    };
  }

  const normalizedIso2 = (input.jurisdictionIso2 || '').trim().toUpperCase();
  if (
    normalizedIso2 &&
    Array.isArray(input.excludedCountryIso2s) &&
    input.excludedCountryIso2s.some((c) => c.trim().toUpperCase() === normalizedIso2)
  ) {
    return {
      allowed: false,
      availability: 'suppressed',
      label: 'Suppressed (Affiliate Promotion Restricted)',
      reasons: [
        `${input.jurisdictionName} (${normalizedIso2}) is an excluded market under affiliate programme promotional restrictions.`,
      ],
      referralCode: null,
      selectedLinkId: null,
      hasSavedUnpublishedLink,
    };
  }

  if (
    input.requestedProductSlug &&
    input.productsAvailable.length > 0 &&
    !input.productsAvailable.includes(input.requestedProductSlug)
  ) {
    return {
      allowed: false,
      availability: 'suppressed',
      label: 'Suppressed (Product Not Eligible)',
      reasons: [
        `Requested product '${input.requestedProductSlug}' is not available in ${input.jurisdictionName}.`,
      ],
      referralCode: null,
      selectedLinkId: null,
      hasSavedUnpublishedLink,
    };
  }

  if (input.brokerPublicationStatus !== 'published') {
    return {
      allowed: false,
      availability: 'suppressed',
      label: 'Suppressed (Broker Not Published)',
      reasons: [
        `Broker profile publication status is '${input.brokerPublicationStatus}'; public referrals require a published profile.`,
      ],
      referralCode: null,
      selectedLinkId: null,
      hasSavedUnpublishedLink,
    };
  }

  // 2. Evaluate owner-enabled referral links
  const enabledLinks = input.candidateLinks.filter((l) => l.link_enabled === 1);
  const linkFailureReasons: string[] = [];

  for (const link of enabledLinks) {
    const reasons: string[] = [];
    if (link.agreement_status === 'suspended' || link.agreement_status === 'expired') {
      reasons.push(`Partnership agreement status is '${link.agreement_status}'.`);
    }
    if (!isDateWithinWindow(link.prog_effective_date, link.prog_expiry_date, today)) {
      reasons.push('Affiliate programme is outside its effective date window.');
    }
    if (!isDateWithinWindow(link.link_effective_date, link.link_expiry_date, today)) {
      reasons.push('Affiliate link is outside its effective date window.');
    }
    if (!isSafeHttpUrl(link.destination_url)) {
      reasons.push('Affiliate destination URL is invalid or uses an unsafe protocol.');
    }

    if (reasons.length === 0) {
      const promoCaution =
        input.affiliatePromotionStatus === 'unknown'
          ? ' Note: country-specific affiliate promotional permission is still marked Unknown / Not Confirmed — review jurisdiction restrictions before promoting.'
          : ' Country affiliate promotional permission is confirmed.';
      return {
        allowed: true,
        availability: 'available',
        label: 'Available (Live Public Referral)',
        reasons: [
          `Owner-enabled referral link (${link.referral_code}) is active and passes all regulatory, date, and URL safeguards for ${input.jurisdictionName}.${promoCaution}`,
        ],
        referralCode: link.referral_code,
        selectedLinkId: link.id,
        hasSavedUnpublishedLink,
      };
    }
    linkFailureReasons.push(...reasons);
  }

  // 3. Saved but unpublished link (e.g. Vantage Markets)
  if (hasSavedUnpublishedLink) {
    const promoNote =
      input.affiliatePromotionStatus === 'unknown'
        ? ' Country-specific affiliate promotional permission also remains Unknown / Not Confirmed.'
        : '';
    return {
      allowed: false,
      availability: 'suppressed',
      label: 'Suppressed (Saved Link Unpublished)',
      reasons: [
        `Affiliate link is saved in the Admin Portal but remains unpublished (owner activation disabled).${promoNote}`,
      ],
      referralCode: null,
      selectedLinkId: null,
      hasSavedUnpublishedLink: true,
    };
  }

  // 4. Preserved existing website affiliate link (IC Markets, Blueberry Markets, Tickmill)
  if (preservedWebsite && enabledLinks.length === 0) {
    return {
      allowed: false,
      availability: 'preserved_website_link',
      label: 'Preserved Existing Website Link',
      reasons: [
        `No tracked /go/ referral redirect is enabled; existing broker website URL (${input.brokerOfficialWebsite}) is preserved on the public profile.`,
      ],
      referralCode: null,
      selectedLinkId: null,
      hasSavedUnpublishedLink: false,
    };
  }

  if (linkFailureReasons.length > 0) {
    return {
      allowed: false,
      availability: 'suppressed',
      label: 'Suppressed (Link Safeguard Blocked)',
      reasons: Array.from(new Set(linkFailureReasons)),
      referralCode: null,
      selectedLinkId: null,
      hasSavedUnpublishedLink,
    };
  }

  return {
    allowed: false,
    availability: 'suppressed',
    label: 'Suppressed (No Active Affiliate Link)',
    reasons: [
      `No owner-enabled affiliate link is configured for this broker; public website shows neutral informational links only.`,
    ],
    referralCode: null,
    selectedLinkId: null,
    hasSavedUnpublishedLink: false,
  };
}

/**
 * Shared jurisdiction restriction check called by public referral engines (Express + Worker)
 * so both interfaces enforce identical restriction semantics.
 */
export function isJurisdictionReferralBlocked(params: {
  jurisdictionIso2?: string | null;
  jurisdictionResearchStatus?: string | null;
  eligibilityStatus?: string | null;
  affiliatePromotionStatus?: string | null;
  excludedCountryIso2s?: string[];
  productsAvailableJson?: string | null;
  productSlug?: string | null;
}): { blocked: boolean; reason: string | null } {
  const normalizedIso2 = (params.jurisdictionIso2 || '').trim().toUpperCase();
  if (
    normalizedIso2 &&
    Array.isArray(params.excludedCountryIso2s) &&
    params.excludedCountryIso2s.some((c) => c.trim().toUpperCase() === normalizedIso2)
  ) {
    return {
      blocked: true,
      reason: `Country ${normalizedIso2} is an excluded market under affiliate programme promotional restrictions.`,
    };
  }
  if (params.jurisdictionResearchStatus === 'restricted') {
    return { blocked: true, reason: 'Jurisdiction research status is restricted.' };
  }
  if (
    params.eligibilityStatus === 'restricted' ||
    params.eligibilityStatus === 'prohibited'
  ) {
    return {
      blocked: true,
      reason: `Broker client eligibility is ${params.eligibilityStatus} in this jurisdiction.`,
    };
  }
  if (params.affiliatePromotionStatus === 'restricted') {
    return {
      blocked: true,
      reason: 'Affiliate commercial promotion is explicitly restricted for this jurisdiction.',
    };
  }
  if (params.productSlug && params.productsAvailableJson) {
    const allowedProducts = parseJsonStringArray(params.productsAvailableJson);
    if (allowedProducts.length > 0 && !allowedProducts.includes(params.productSlug)) {
      return {
        blocked: true,
        reason: `Product '${params.productSlug}' is not available in this jurisdiction.`,
      };
    }
  }
  return { blocked: false, reason: null };
}

export async function hasBjeGovernanceColumns(db: YmgAsyncDb): Promise<boolean> {
  try {
    const cols = await db.all<{ name: string }>('PRAGMA table_info(broker_jurisdiction_eligibility)');
    return cols.some((c) => c.name === 'affiliate_promotion_status');
  } catch {
    return false;
  }
}

function clientEligibilityLabel(status: ClientEligibilityStatus): string {
  switch (status) {
    case 'verified_available':
      return 'Eligible (Verified)';
    case 'informational_only':
      return 'Informational Only';
    case 'restricted':
      return 'Restricted';
    case 'prohibited':
      return 'Prohibited';
    default:
      return 'Unknown / Not Confirmed';
  }
}

function resolveAffiliatePromotionStatus(input: {
  explicitStatus?: string | null;
  commercialPromotionPermitted?: number | null;
  clientEligibilityStatus: ClientEligibilityStatus;
  jurisdictionResearchStatus: string;
}): { status: AffiliatePromotionStatus; label: string } {
  // Never infer affiliate permission merely because client registration is available.
  if (
    input.jurisdictionResearchStatus === 'restricted' ||
    input.clientEligibilityStatus === 'restricted' ||
    input.clientEligibilityStatus === 'prohibited'
  ) {
    return { status: 'restricted', label: 'Restricted (Jurisdiction/Client Restriction)' };
  }
  if (input.explicitStatus === 'restricted') {
    return { status: 'restricted', label: 'Restricted (Confirmed)' };
  }
  if (input.explicitStatus === 'permitted' || input.commercialPromotionPermitted === 1) {
    return { status: 'permitted', label: 'Permitted (Confirmed)' };
  }
  return { status: 'unknown', label: 'Unknown / Not Confirmed' };
}

export interface BrokerJurisdictionMatrixOptions {
  customerCategory?: string;
  search?: string;
  filter?:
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
  sortBy?: string;
  sortDir?: 'asc' | 'desc';
  nowDate?: string;
}

/**
 * Dynamically builds the complete Broker Jurisdiction Eligibility matrix from authoritative DB records.
 * Zero hardcoded broker or jurisdiction counts: any newly added broker or jurisdiction appears automatically.
 */
export async function getBrokerJurisdictionEligibilityMatrix(
  db: YmgAsyncDb,
  brokerId: number,
  options: BrokerJurisdictionMatrixOptions = {}
): Promise<{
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
} | null> {
  const broker = await db.get<{
    id: number;
    slug: string;
    name: string;
    publication_status: string;
    admission_status: string;
    official_website: string;
    commercial_enabled: number;
    verification_date: string | null;
  }>(
    `SELECT id, slug, name, publication_status, admission_status, official_website, commercial_enabled, verification_date
     FROM brokers WHERE id = ?`,
    brokerId
  );

  if (!broker) return null;

  const customerCategory = options.customerCategory || 'retail';
  const today = options.nowDate || new Date().toISOString().slice(0, 10);
  const policies = await loadReviewPoliciesMap(db);
  const hasNewBjeCols = await hasBjeGovernanceColumns(db);

  const [jurisdictions, bjeRows, evidenceRows, referralLinks, programmeRows, partnershipRow, intelRow] =
    await Promise.all([
      db.all<{
        id: number;
        slug: string;
        name: string;
        iso2: string;
        iso3: string;
        flag_emoji: string;
        region: string;
        continent: string;
        research_status: string;
        publication_status: string;
        marketing_restrictions: string;
        regulatory_warnings: string;
      }>(
        `SELECT id, slug, name, iso2, iso3, flag_emoji, region, continent,
                research_status, publication_status, marketing_restrictions, regulatory_warnings
         FROM jurisdictions
         ORDER BY name ASC`
      ),
      db.all<{
        id: number;
        broker_id: number;
        legal_entity_id: number | null;
        jurisdiction_id: number;
        customer_category: string;
        eligibility_status: string;
        products_available_json: string;
        leverage_cap: string;
        consumer_protection_summary: string;
        explanation: string;
        commercial_promotion_permitted: number;
        last_verified_at: string | null;
        affiliate_promotion_status?: string;
        cpa_tier_summary?: string;
        commercial_restrictions_note?: string;
        legal_name: string | null;
        entity_verification_status: string | null;
        entity_last_verified_at: string | null;
        licence_number: string | null;
        licence_status: string | null;
        licence_register_url: string | null;
        licence_verified_at: string | null;
        regulator_name: string | null;
        regulator_abbr: string | null;
      }>(
        `SELECT
           bje.id, bje.broker_id, bje.legal_entity_id, bje.jurisdiction_id,
           bje.customer_category, bje.eligibility_status, bje.products_available_json,
           bje.leverage_cap, bje.consumer_protection_summary, bje.explanation,
           bje.commercial_promotion_permitted, bje.last_verified_at,
           ${hasNewBjeCols ? 'bje.affiliate_promotion_status, bje.cpa_tier_summary, bje.commercial_restrictions_note,' : ''}
           le.legal_name, le.verification_status as entity_verification_status, le.last_verified_at as entity_last_verified_at,
           rl.licence_number, rl.status as licence_status, rl.register_entry_url as licence_register_url, rl.verified_at as licence_verified_at,
           reg.official_name as regulator_name, reg.abbreviation as regulator_abbr
         FROM broker_jurisdiction_eligibility bje
         LEFT JOIN legal_entities le ON le.id = bje.legal_entity_id
         LEFT JOIN regulatory_licences rl ON rl.legal_entity_id = le.id
         LEFT JOIN regulators reg ON reg.id = rl.regulator_id
         WHERE bje.broker_id = ? AND bje.customer_category = ?`,
        brokerId,
        customerCategory
      ),
      db.all<{
        id: number;
        jurisdiction_id: number | null;
        legal_entity_id: number | null;
        source_organisation: string;
        source_url: string;
        verified_fact: string;
        verification_date: string;
        evidence_status: string;
        entity_type: string;
      }>(
        `SELECT id, jurisdiction_id, legal_entity_id, source_organisation, source_url,
                verified_fact, verification_date, evidence_status, entity_type
         FROM evidence_records
         WHERE broker_id = ?
         ORDER BY verification_date DESC, id DESC`,
        brokerId
      ),
      db.all<{
        id: number;
        referral_code: string;
        destination_url: string;
        link_enabled: number;
        agreement_status: string;
        prog_effective_date: string | null;
        prog_expiry_date: string | null;
        link_effective_date: string | null;
        link_expiry_date: string | null;
        jurisdiction_id: number;
        product_slug: string;
        customer_category: string;
        promotional_restrictions: string;
      }>(
        `SELECT rl.id, rl.referral_code, rl.destination_url, rl.link_enabled,
                rl.effective_date as link_effective_date, rl.expiry_date as link_expiry_date,
                rl.jurisdiction_id, rl.customer_category,
                ap.agreement_status, ap.effective_date as prog_effective_date,
                ap.expiry_date as prog_expiry_date, ap.promotional_restrictions,
                fp.slug as product_slug
         FROM referral_links rl
         JOIN affiliate_programmes ap ON ap.id = rl.programme_id
         JOIN financial_products fp ON fp.id = rl.product_id
         WHERE rl.broker_id = ? AND rl.customer_category = ?
         ORDER BY rl.link_enabled DESC, rl.updated_at DESC, rl.id DESC`,
        brokerId,
        customerCategory
      ),
      db.all<{ promotional_restrictions: string; notes: string }>(
        'SELECT promotional_restrictions, notes FROM affiliate_programmes WHERE broker_id = ?',
        brokerId
      ),
      db.get<{
        id: number;
        lifecycle_state: string;
        applicant_type: string;
        external_affiliate_id: string;
        commercial_model: string;
        notes: string;
      }>(
        `SELECT id, lifecycle_state, applicant_type, external_affiliate_id, commercial_model, notes
         FROM broker_partnerships WHERE broker_id = ? ORDER BY updated_at DESC, id DESC LIMIT 1`,
        brokerId
      ),
      db.get<{
        lifecycle_state: string;
        promotional_restrictions: string;
        advertised_commission_summary: string;
      }>(
        `SELECT lifecycle_state, promotional_restrictions, advertised_commission_summary
         FROM broker_affiliate_intelligence WHERE broker_id = ? LIMIT 1`,
        brokerId
      ),
    ]);

  // Optional governance workflow counts per jurisdiction (gracefully skipped on pre-0007 schemas)
  let approvalExtStatus: string | null = null;
  try {
    if (partnershipRow?.id) {
      const ext = await db.get<{ partnership_approval_status: string }>(
        'SELECT partnership_approval_status FROM broker_partnership_automation_ext WHERE partnership_id = ?',
        partnershipRow.id
      );
      approvalExtStatus = ext?.partnership_approval_status ?? null;
    }
  } catch {
    // pre-0005 compatibility
  }

  const openTaskCountByJur = new Map<number, number>();
  const pendingPropCountByJur = new Map<number, number>();
  const excludedCountryReasonByIso2 = new Map<string, string>();
  try {
    const exclRows = await db.all<{ country_iso2: string; restriction_reason: string }>(
      `SELECT UPPER(country_iso2) as country_iso2, restriction_reason
       FROM affiliate_programme_country_exclusions
       WHERE broker_id = ?`,
      brokerId
    );
    for (const r of exclRows) {
      excludedCountryReasonByIso2.set(r.country_iso2.toUpperCase(), r.restriction_reason || '');
    }
  } catch {
    // pre-0009 compatibility
  }
  const excludedCountryIso2s = Array.from(excludedCountryReasonByIso2.keys());
  try {
    const taskCounts = await db.all<{ jurisdiction_id: number; c: number }>(
      `SELECT jurisdiction_id, COUNT(*) as c FROM evidence_review_tasks
       WHERE broker_id = ? AND jurisdiction_id IS NOT NULL
         AND workflow_status IN ('research_required','in_progress','awaiting_owner_approval')
       GROUP BY jurisdiction_id`,
      brokerId
    );
    for (const r of taskCounts) openTaskCountByJur.set(Number(r.jurisdiction_id), Number(r.c));

    const propCounts = await db.all<{ jurisdiction_id: number; c: number }>(
      `SELECT jurisdiction_id, COUNT(*) as c FROM research_proposal_changes
       WHERE broker_id = ? AND jurisdiction_id IS NOT NULL
         AND approval_state IN ('research_required','awaiting_owner_approval','approved')
       GROUP BY jurisdiction_id`,
      brokerId
    );
    for (const r of propCounts) pendingPropCountByJur.set(Number(r.jurisdiction_id), Number(r.c));
  } catch {
    // pre-0007 compatibility
  }

  const bjeByJurisdiction = new Map<number, (typeof bjeRows)[number]>();
  for (const row of bjeRows) {
    if (!bjeByJurisdiction.has(row.jurisdiction_id)) {
      bjeByJurisdiction.set(row.jurisdiction_id, row);
    }
  }

  const hasActiveAffiliateLink =
    referralLinks.some((l) => l.link_enabled === 1) ||
    isPreservedAffiliateWebsiteUrl(broker.official_website);
  const hasSavedUnpublishedLink = referralLinks.some(
    (l) => l.link_enabled === 0 && isSafeHttpUrl(l.destination_url)
  );
  const isAffiliateApprovedOrActive =
    hasActiveAffiliateLink ||
    hasSavedUnpublishedLink ||
    partnershipRow?.lifecycle_state === 'partnership_active' ||
    partnershipRow?.lifecycle_state === 'partnership_approved' ||
    approvalExtStatus === 'approved';

  const programmeRestrictions = Array.from(
    new Set(
      [
        ...programmeRows.map((p) => (p.promotional_restrictions || '').trim()),
        (intelRow?.promotional_restrictions || '').trim(),
      ].filter(Boolean)
    )
  );

  const allRows: BrokerJurisdictionEligibilityRow[] = jurisdictions.map((j) => {
    const bje = bjeByJurisdiction.get(j.id);
    const clientStatus: ClientEligibilityStatus = (bje?.eligibility_status as ClientEligibilityStatus) || 'unverified';
    const productsAvailable = parseJsonStringArray(bje?.products_available_json);

    const iso2Upper = j.iso2.toUpperCase();
    const isCountryExcluded = excludedCountryReasonByIso2.has(iso2Upper);
    const affPromo = resolveAffiliatePromotionStatus({
      explicitStatus: isCountryExcluded ? 'restricted' : bje?.affiliate_promotion_status,
      commercialPromotionPermitted: isCountryExcluded ? 0 : bje?.commercial_promotion_permitted,
      clientEligibilityStatus: clientStatus,
      jurisdictionResearchStatus: j.research_status,
    });

    // Rank links preferring jurisdiction-specific link first (matching commercialEngine.ts)
    const rankedLinks = [...referralLinks].sort((a, b) => {
      const aRank = a.jurisdiction_id === j.id ? 0 : 1;
      const bRank = b.jurisdiction_id === j.id ? 0 : 1;
      if (aRank !== bRank) return aRank - bRank;
      return b.link_enabled - a.link_enabled;
    });

    const refDecision = evaluateEffectiveJurisdictionReferral({
      brokerPublicationStatus: broker.publication_status,
      brokerOfficialWebsite: broker.official_website,
      jurisdictionName: j.name,
      jurisdictionIso2: j.iso2,
      jurisdictionResearchStatus: j.research_status,
      clientEligibilityStatus: clientStatus,
      affiliatePromotionStatus: affPromo.status,
      excludedCountryIso2s,
      productsAvailable,
      candidateLinks: rankedLinks,
      todayIso: today,
    });

    // Supporting evidence matching this jurisdiction OR this legal entity
    const matchingEvidence: BrokerJurisdictionEvidenceLink[] = evidenceRows
      .filter(
        (ev) =>
          ev.jurisdiction_id === j.id ||
          (bje?.legal_entity_id != null && ev.legal_entity_id === bje.legal_entity_id)
      )
      .map((ev) => ({
        id: ev.id,
        source_organisation: ev.source_organisation,
        source_url: ev.source_url,
        verified_fact: ev.verified_fact,
        verification_date: ev.verification_date,
        evidence_status: ev.evidence_status,
        entity_type: ev.entity_type,
      }));

    // Actual last verified date strictly from authoritative records (never fabricated!)
    const candidateDates = [
      bje?.last_verified_at,
      bje?.licence_verified_at,
      bje?.entity_last_verified_at,
      ...matchingEvidence.map((e) => e.verification_date),
    ].filter((d): d is string => Boolean(d && d.trim()));
    candidateDates.sort();
    const lastVerifiedAt = candidateDates.length > 0 ? candidateDates[candidateDates.length - 1] : null;

    const freshnessCategoryKey: ReviewPolicyCategoryKey = classifyEvidenceCategory({
      entityType: 'broker_jurisdiction_eligibility',
      isActiveAffiliate: isAffiliateApprovedOrActive,
      eligibilityStatus: clientStatus,
      jurisdictionResearchStatus: j.research_status,
      affiliatePromotionStatus: affPromo.status,
    });
    const policy = policies[freshnessCategoryKey];
    const freshness = calculateEvidenceFreshness({
      lastVerifiedAt,
      reviewIntervalDays: policy.review_interval_days,
      approachingWindowDays: policy.approaching_window_days,
      nowDate: today,
    });

    // Distinguish confirmed vs incomplete vs unverified facts clearly
    let factCertainty: FactCertaintyLevel = 'unverified';
    let factCertaintyNote = 'No authoritative jurisdiction eligibility record mapped yet (Unknown / Not Confirmed).';
    if (bje) {
      if (clientStatus === 'unverified') {
        factCertainty = 'unverified';
        factCertaintyNote = 'Eligibility row exists but remains Unverified / Not Confirmed.';
      } else if (
        (clientStatus === 'verified_available' || clientStatus === 'informational_only') &&
        affPromo.status === 'unknown'
      ) {
        factCertainty = 'incomplete';
        factCertaintyNote =
          'Client registration eligibility is documented, but affiliate promotional permission and/or CPA tier remains Unknown / Not Confirmed.';
      } else {
        factCertainty = 'confirmed';
        factCertaintyNote = 'Authoritative client eligibility and promotional status confirmed from verified records.';
      }
    }

    const commercialRestrictions = Array.from(
      new Set(
        [
          (excludedCountryReasonByIso2.get(iso2Upper) || '').trim(),
          (bje?.commercial_restrictions_note || '').trim(),
          (j.marketing_restrictions || '').trim(),
          ...programmeRestrictions,
        ].filter(Boolean)
      )
    );

    return {
      brokerId: broker.id,
      brokerSlug: broker.slug,
      brokerName: broker.name,
      jurisdictionId: j.id,
      jurisdictionSlug: j.slug,
      countryName: j.name,
      iso2: j.iso2,
      iso3: j.iso3,
      flagEmoji: j.flag_emoji,
      region: j.region,
      continent: j.continent,
      jurisdictionResearchStatus: j.research_status,
      jurisdictionPublicationStatus: j.publication_status,

      eligibilityRecordId: bje?.id ?? null,
      customerCategory,
      clientEligibilityStatus: clientStatus,
      clientEligibilityLabel: clientEligibilityLabel(clientStatus),
      factCertainty,
      factCertaintyNote,

      legalEntityId: bje?.legal_entity_id ?? null,
      legalEntityName: bje?.legal_name ?? null,
      entityVerificationStatus: bje?.entity_verification_status ?? null,
      regulatorName: bje?.regulator_name ?? null,
      regulatorAbbr: bje?.regulator_abbr ?? null,
      licenceNumber: bje?.licence_number ?? null,
      licenceStatus: bje?.licence_status ?? null,
      licenceRegisterUrl: bje?.licence_register_url ?? null,

      productsAvailable,
      leverageCap: bje?.leverage_cap || 'Unknown / Not Confirmed',
      consumerProtectionSummary: bje?.consumer_protection_summary || '',
      explanation:
        bje?.explanation ||
        `No verified legal entity or client eligibility record is currently mapped for ${broker.name} in ${j.name}.`,

      affiliatePromotionStatus: affPromo.status,
      affiliatePromotionLabel: affPromo.label,
      commercialRestrictions,
      cpaTierSummary: (bje?.cpa_tier_summary || '').trim() || null,

      effectiveReferralAvailability: refDecision.availability,
      effectiveReferralLabel: refDecision.label,
      effectiveReferralReasons: refDecision.reasons,
      effectiveReferralCode: refDecision.referralCode,
      hasSavedUnpublishedLink: refDecision.hasSavedUnpublishedLink,

      supportingEvidence: matchingEvidence,
      lastVerifiedAt: freshness.lastVerifiedAt,
      nextReviewDate: freshness.nextReviewDate,
      freshnessCategoryKey,
      freshnessStatus: freshness.freshnessStatus,
      daysUntilReview: freshness.daysUntilReview,
      daysOverdue: freshness.daysOverdue,
      neverVerified: freshness.neverVerified,

      openReviewTaskCount: openTaskCountByJur.get(j.id) ?? 0,
      pendingProposalChangeCount: pendingPropCountByJur.get(j.id) ?? 0,
    };
  });

  // Compute summary counts over the full dataset BEFORE filtering
  const summary = {
    totalJurisdictions: allRows.length,
    eligibleCount: allRows.filter((r) => r.clientEligibilityStatus === 'verified_available').length,
    restrictedCount: allRows.filter(
      (r) => r.clientEligibilityStatus === 'restricted' || r.clientEligibilityStatus === 'prohibited'
    ).length,
    informationalCount: allRows.filter((r) => r.clientEligibilityStatus === 'informational_only').length,
    unknownCount: allRows.filter((r) => r.clientEligibilityStatus === 'unverified').length,
    affiliatePermittedCount: allRows.filter((r) => r.affiliatePromotionStatus === 'permitted').length,
    affiliateRestrictedCount: allRows.filter((r) => r.affiliatePromotionStatus === 'restricted').length,
    affiliateUnknownCount: allRows.filter((r) => r.affiliatePromotionStatus === 'unknown').length,
    referralAvailableCount: allRows.filter((r) => r.effectiveReferralAvailability === 'available').length,
    referralSuppressedCount: allRows.filter((r) => r.effectiveReferralAvailability === 'suppressed').length,
    currentEvidenceCount: allRows.filter((r) => r.freshnessStatus === 'current').length,
    approachingEvidenceCount: allRows.filter((r) => r.freshnessStatus === 'review_approaching').length,
    overdueEvidenceCount: allRows.filter((r) => r.freshnessStatus === 'review_overdue' && !r.neverVerified).length,
  };

  // Apply search & filter
  let filtered = allRows;
  const search = (options.search || '').trim().toLowerCase();
  if (search) {
    filtered = filtered.filter(
      (r) =>
        r.countryName.toLowerCase().includes(search) ||
        r.iso2.toLowerCase().includes(search) ||
        r.iso3.toLowerCase().includes(search) ||
        r.region.toLowerCase().includes(search) ||
        (r.legalEntityName || '').toLowerCase().includes(search) ||
        (r.regulatorAbbr || '').toLowerCase().includes(search) ||
        (r.licenceNumber || '').toLowerCase().includes(search)
    );
  }

  switch (options.filter) {
    case 'eligible':
      filtered = filtered.filter((r) => r.clientEligibilityStatus === 'verified_available');
      break;
    case 'restricted':
      filtered = filtered.filter(
        (r) => r.clientEligibilityStatus === 'restricted' || r.clientEligibilityStatus === 'prohibited'
      );
      break;
    case 'informational_only':
      filtered = filtered.filter((r) => r.clientEligibilityStatus === 'informational_only');
      break;
    case 'unknown':
      filtered = filtered.filter((r) => r.clientEligibilityStatus === 'unverified');
      break;
    case 'affiliate_permitted':
      filtered = filtered.filter((r) => r.affiliatePromotionStatus === 'permitted');
      break;
    case 'affiliate_restricted':
      filtered = filtered.filter((r) => r.affiliatePromotionStatus === 'restricted');
      break;
    case 'affiliate_unknown':
      filtered = filtered.filter((r) => r.affiliatePromotionStatus === 'unknown');
      break;
    case 'referral_available':
      filtered = filtered.filter((r) => r.effectiveReferralAvailability === 'available');
      break;
    case 'overdue':
      filtered = filtered.filter((r) => r.freshnessStatus === 'review_overdue');
      break;
    default:
      break;
  }

  // Sort across full filtered dataset
  const sortBy = options.sortBy || 'eligibility';
  const dir = options.sortDir === 'desc' ? -1 : 1;

  const eligibilityRank: Record<ClientEligibilityStatus, number> = {
    verified_available: 1,
    informational_only: 2,
    restricted: 3,
    prohibited: 4,
    unverified: 5,
  };
  const affiliateRank: Record<AffiliatePromotionStatus, number> = {
    permitted: 1,
    unknown: 2,
    restricted: 3,
  };
  const referralRank: Record<EffectiveReferralAvailability, number> = {
    available: 1,
    preserved_website_link: 2,
    suppressed: 3,
  };
  const freshnessRank: Record<string, number> = {
    review_overdue: 1,
    review_approaching: 2,
    current: 3,
  };

  filtered = [...filtered].sort((a, b) => {
    let cmp = 0;
    switch (sortBy) {
      case 'country':
        cmp = a.countryName.localeCompare(b.countryName);
        break;
      case 'iso2':
        cmp = a.iso2.localeCompare(b.iso2);
        break;
      case 'entity':
        cmp = (a.legalEntityName || 'zzz').localeCompare(b.legalEntityName || 'zzz');
        break;
      case 'regulator':
        cmp = (a.regulatorAbbr || 'zzz').localeCompare(b.regulatorAbbr || 'zzz');
        break;
      case 'affiliate':
        cmp = affiliateRank[a.affiliatePromotionStatus] - affiliateRank[b.affiliatePromotionStatus];
        break;
      case 'referral':
        cmp =
          referralRank[a.effectiveReferralAvailability] -
          referralRank[b.effectiveReferralAvailability];
        break;
      case 'last_verified':
        cmp = (a.lastVerifiedAt || '0000-00-00').localeCompare(b.lastVerifiedAt || '0000-00-00');
        break;
      case 'next_review':
        cmp = (a.nextReviewDate || '9999-99-99').localeCompare(b.nextReviewDate || '9999-99-99');
        break;
      case 'freshness':
        cmp = freshnessRank[a.freshnessStatus] - freshnessRank[b.freshnessStatus];
        break;
      case 'eligibility':
      default:
        cmp = eligibilityRank[a.clientEligibilityStatus] - eligibilityRank[b.clientEligibilityStatus];
        break;
    }
    if (cmp !== 0) return cmp * dir;
    return a.countryName.localeCompare(b.countryName);
  });

  return {
    broker: {
      id: broker.id,
      slug: broker.slug,
      name: broker.name,
      publication_status: broker.publication_status,
      admission_status: broker.admission_status,
      official_website: broker.official_website,
      hasActiveAffiliateLink,
      hasSavedUnpublishedLink,
      partnershipSummary: {
        lifecycleState: partnershipRow?.lifecycle_state ?? intelRow?.lifecycle_state ?? null,
        applicantType: partnershipRow?.applicant_type ?? null,
        externalAffiliateId: partnershipRow?.external_affiliate_id || null,
        commercialModel: partnershipRow?.commercial_model ?? null,
        approvalStatus: approvalExtStatus,
        notes: partnershipRow?.notes ?? null,
      },
    },
    summary,
    rows: filtered,
  };
}
