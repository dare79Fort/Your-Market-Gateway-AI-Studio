import type Database from 'better-sqlite3';
import { isSafeHttpUrl } from './security.ts';
import { CORPORATE_INFO } from '../../shared/corporate.ts';
import { isJurisdictionReferralBlocked } from '../../shared/governance/eligibilityEngine.ts';
import { REGIONAL_FALLBACK_MAP } from '../../shared/geoMaps.ts';

const IGNORED_ISO2_CODES = new Set(['ZZ', 'XX', 'T1', 'A1', 'A2', 'O1']);

export interface ReferralVisitorContext {
  requestedCountryIso2?: string | null;
  visitorCountryIso2?: string | null;
}

function normalizeCountryIso2(value: string | null | undefined): string | null {
  if (!value || typeof value !== 'string') return null;
  const code = value.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(code) || IGNORED_ISO2_CODES.has(code)) return null;
  return code;
}

export const DEFAULT_AFFILIATE_DISCLOSURE =
  `Affiliate disclosure: ${CORPORATE_INFO.platformName} (operated by ${CORPORATE_INFO.operatorShortCitation}) may earn a referral fee if you open an account via an enabled partner link. Commercial relationships do not influence our independent research, regulatory assessments, or broker rankings.`;

export const DEFAULT_RISK_WARNING =
  'Trading leveraged financial instruments (including forex and CFDs) carries a high risk of losing money rapidly. Ensure you understand how these products work and whether you can afford to take the high risk of losing your money.';

export interface ReferralDiagnosticCheck {
  check: string;
  passed: boolean;
  category: 'status' | 'restriction' | 'safety';
  detail: string;
}

export interface ReferralEvaluationResult {
  allowed: boolean;
  statusSummary: 'active' | 'inactive' | 'restricted';
  reasons: string[];
  checks: ReferralDiagnosticCheck[];
  referralCode: string | null;
  destinationUrl: string | null;
  disclosure: string | null;
  riskWarning: string | null;
  linkId: number | null;
  brokerId: number | null;
  jurisdictionId: number | null;
  productId: number | null;
}

interface ReferralJoinRow {
  link_id: number;
  referral_code: string;
  destination_url: string;
  link_enabled: number;
  link_compliance_approved: number;
  link_effective_date: string | null;
  link_expiry_date: string | null;
  link_disclosure: string;
  link_risk_warning: string;
  customer_category: string;

  programme_id: number;
  agreement_status: string;
  programme_compliance_status: string;
  campaign_enabled: number;
  prog_effective_date: string | null;
  prog_expiry_date: string | null;
  prog_disclosure: string;
  prog_risk_warning: string;

  broker_id: number;
  broker_admission_status: string;
  broker_publication_status: string;
  broker_commercial_enabled: number;

  legal_entity_id: number;
  entity_verification_status: string;
  entity_commercial_enabled: number;

  jurisdiction_id: number;
  jurisdiction_research_status: string;
  jurisdiction_publication_status: string;
  jurisdiction_commercial_enabled: number;

  product_id: number;
  product_slug: string;
  product_commercial_enabled: number;
}

function isDateWithinWindow(effectiveDate: string | null, expiryDate: string | null, nowIso: string): boolean {
  if (effectiveDate && nowIso < effectiveDate) return false;
  if (expiryDate && nowIso > expiryDate) return false;
  return true;
}

function parseJsonStringArray(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function evaluateReferralLinkById(
  db: Database.Database,
  referralLinkId: number
): ReferralEvaluationResult {
  const row = db
    .prepare(
      `SELECT
         rl.id as link_id,
         rl.referral_code,
         rl.destination_url,
         rl.link_enabled,
         rl.compliance_approved as link_compliance_approved,
         rl.effective_date as link_effective_date,
         rl.expiry_date as link_expiry_date,
         rl.required_disclosure as link_disclosure,
         rl.required_risk_warning as link_risk_warning,
         rl.customer_category,

         ap.id as programme_id,
         ap.agreement_status,
         ap.compliance_status as programme_compliance_status,
         ap.campaign_enabled,
         ap.effective_date as prog_effective_date,
         ap.expiry_date as prog_expiry_date,
         ap.required_disclosure as prog_disclosure,
         ap.required_risk_warning as prog_risk_warning,

         b.id as broker_id,
         b.admission_status as broker_admission_status,
         b.publication_status as broker_publication_status,
         b.commercial_enabled as broker_commercial_enabled,

         le.id as legal_entity_id,
         le.verification_status as entity_verification_status,
         le.commercial_enabled as entity_commercial_enabled,

         j.id as jurisdiction_id,
         j.research_status as jurisdiction_research_status,
         j.publication_status as jurisdiction_publication_status,
         j.commercial_enabled as jurisdiction_commercial_enabled,

         fp.id as product_id,
         fp.slug as product_slug,
         fp.commercial_enabled as product_commercial_enabled
       FROM referral_links rl
       JOIN affiliate_programmes ap ON ap.id = rl.programme_id
       JOIN brokers b ON b.id = rl.broker_id
       JOIN legal_entities le ON le.id = rl.legal_entity_id
       JOIN jurisdictions j ON j.id = rl.jurisdiction_id
       JOIN financial_products fp ON fp.id = rl.product_id
       WHERE rl.id = ?`
    )
    .get(referralLinkId) as ReferralJoinRow | undefined;

  if (!row) {
    return {
      allowed: false,
      statusSummary: 'inactive',
      reasons: ['Referral link record not found.'],
      checks: [
        {
          check: 'Referral Record',
          passed: false,
          category: 'status',
          detail: 'Referral link record not found.',
        },
      ],
      referralCode: null,
      destinationUrl: null,
      disclosure: null,
      riskWarning: null,
      linkId: null,
      brokerId: null,
      jurisdictionId: null,
      productId: null,
    };
  }

  return evaluateRow(row);
}

function hasCountryExclusionsTable(db: Database.Database): boolean {
  try {
    return Boolean(
      db
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'affiliate_programme_country_exclusions'")
        .get()
    );
  } catch {
    return false;
  }
}

export function checkJurisdictionReferralRestrictions(
  db: Database.Database,
  params: {
    brokerId: number;
    programmeId?: number | null;
    jurisdictionId?: number | null;
    productSlug?: string | null;
    customerCategory?: string;
    requestedCountryIso2?: string | null;
    visitorCountryIso2?: string | null;
  }
): { blocked: boolean; reason: string | null } {
  const customerCategory = params.customerCategory || 'retail';
  const candidateIso2s = new Set<string>();
  const reqIso2 = normalizeCountryIso2(params.requestedCountryIso2);
  const visIso2 = normalizeCountryIso2(params.visitorCountryIso2);
  if (reqIso2) candidateIso2s.add(reqIso2);
  if (visIso2) candidateIso2s.add(visIso2);

  let selectedJur: { id: number; iso2: string; research_status: string } | undefined;
  if (params.jurisdictionId) {
    selectedJur = db
      .prepare('SELECT id, iso2, research_status FROM jurisdictions WHERE id = ?')
      .get(params.jurisdictionId) as { id: number; iso2: string; research_status: string } | undefined;
    if (selectedJur?.iso2) {
      candidateIso2s.add(selectedJur.iso2.toUpperCase());
    }
  }

  // 1. Check programme/broker explicit excluded ISO2 countries (covers both DB & non-DB markets like ES, FR, PT, PK, BD)
  if (candidateIso2s.size > 0 && hasCountryExclusionsTable(db)) {
    const isoList = Array.from(candidateIso2s);
    const placeholders = isoList.map(() => '?').join(',');
    const exclRow = params.programmeId
      ? (db
          .prepare(
            `SELECT country_iso2, restriction_reason
             FROM affiliate_programme_country_exclusions
             WHERE (programme_id = ? OR broker_id = ?) AND UPPER(country_iso2) IN (${placeholders})
             LIMIT 1`
          )
          .get(params.programmeId, params.brokerId, ...isoList) as
          | { country_iso2: string; restriction_reason: string }
          | undefined)
      : (db
          .prepare(
            `SELECT country_iso2, restriction_reason
             FROM affiliate_programme_country_exclusions
             WHERE broker_id = ? AND UPPER(country_iso2) IN (${placeholders})
             LIMIT 1`
          )
          .get(params.brokerId, ...isoList) as
          | { country_iso2: string; restriction_reason: string }
          | undefined);

    if (exclRow) {
      return {
        blocked: true,
        reason:
          exclRow.restriction_reason ||
          `Country ${exclRow.country_iso2} is an excluded market under affiliate programme promotional restrictions.`,
      };
    }
  }

  // 2. Check DB jurisdiction & broker_jurisdiction_eligibility rules for each candidate country
  const cols = db.prepare('PRAGMA table_info(broker_jurisdiction_eligibility)').all() as Array<{ name: string }>;
  const hasAffPromoCol = cols.some((c) => c.name === 'affiliate_promotion_status');

  const checkJurRow = (jur: { id: number; iso2: string; research_status: string }) => {
    const bje = db
      .prepare(
        `SELECT eligibility_status, products_available_json${hasAffPromoCol ? ', affiliate_promotion_status' : ''}
         FROM broker_jurisdiction_eligibility
         WHERE broker_id = ? AND jurisdiction_id = ? AND customer_category = ?
         LIMIT 1`
      )
      .get(params.brokerId, jur.id, customerCategory) as
      | { eligibility_status: string; products_available_json: string; affiliate_promotion_status?: string }
      | undefined;

    return isJurisdictionReferralBlocked({
      jurisdictionIso2: jur.iso2,
      jurisdictionResearchStatus: jur.research_status,
      eligibilityStatus: bje?.eligibility_status,
      affiliatePromotionStatus: bje?.affiliate_promotion_status,
      productsAvailableJson: bje?.products_available_json,
      productSlug: params.productSlug,
    });
  };

  const checkedJurIds = new Set<number>();
  if (selectedJur) {
    checkedJurIds.add(selectedJur.id);
    const block = checkJurRow(selectedJur);
    if (block.blocked) return block;
  }

  for (const iso2 of candidateIso2s) {
    const jur = db
      .prepare('SELECT id, iso2, research_status FROM jurisdictions WHERE UPPER(iso2) = UPPER(?)')
      .get(iso2) as { id: number; iso2: string; research_status: string } | undefined;

    if (jur) {
      if (!checkedJurIds.has(jur.id)) {
        checkedJurIds.add(jur.id);
        const block = checkJurRow(jur);
        if (block.blocked) return block;
      }
    } else {
      // For countries without their own jurisdiction profile, fail closed if their regional peer is a restricted jurisdiction
      const regionalIso2 = REGIONAL_FALLBACK_MAP[iso2];
      if (regionalIso2) {
        const regJur = db
          .prepare('SELECT id, iso2, research_status FROM jurisdictions WHERE UPPER(iso2) = UPPER(?)')
          .get(regionalIso2) as { id: number; iso2: string; research_status: string } | undefined;
        if (regJur && regJur.research_status === 'restricted') {
          return {
            blocked: true,
            reason: `Visitor country ${iso2} maps to restricted jurisdiction ${regJur.iso2}; commercial referral links are suppressed.`,
          };
        }
      }
    }
  }

  return { blocked: false, reason: null };
}

export function evaluateReferralLinkByCode(
  db: Database.Database,
  referralCode: string,
  visitorContext?: ReferralVisitorContext
): ReferralEvaluationResult {
  const found = db
    .prepare('SELECT id, programme_id, broker_id, jurisdiction_id, customer_category FROM referral_links WHERE referral_code = ?')
    .get(referralCode) as
    | { id: number; programme_id: number; broker_id: number; jurisdiction_id: number; customer_category: string }
    | undefined;

  if (!found) {
    return {
      allowed: false,
      statusSummary: 'inactive',
      reasons: ['Referral link not found.'],
      checks: [
        {
          check: 'Referral Record',
          passed: false,
          category: 'status',
          detail: 'Referral link code not found.',
        },
      ],
      referralCode: null,
      destinationUrl: null,
      disclosure: null,
      riskWarning: null,
      linkId: null,
      brokerId: null,
      jurisdictionId: null,
      productId: null,
    };
  }

  const baseEval = evaluateReferralLinkById(db, found.id);
  if (!baseEval.allowed) {
    return baseEval;
  }

  // Enforce geographic & affiliate promotional restrictions on direct redirect endpoints (/api/referrals/go/:code)
  const geoBlock = checkJurisdictionReferralRestrictions(db, {
    brokerId: found.broker_id,
    programmeId: found.programme_id,
    jurisdictionId:
      visitorContext?.requestedCountryIso2 || visitorContext?.visitorCountryIso2
        ? null
        : found.jurisdiction_id,
    customerCategory: found.customer_category,
    requestedCountryIso2: visitorContext?.requestedCountryIso2,
    visitorCountryIso2: visitorContext?.visitorCountryIso2,
  });

  if (geoBlock.blocked) {
    const reason = geoBlock.reason || 'Commercial referral is restricted in this jurisdiction.';
    return {
      ...baseEval,
      allowed: false,
      statusSummary: 'restricted',
      reasons: [...baseEval.reasons, reason],
      checks: [
        ...baseEval.checks,
        {
          check: 'Jurisdiction & Promotional Restrictions',
          passed: false,
          category: 'restriction',
          detail: reason,
        },
      ],
      referralCode: null,
      destinationUrl: null,
      disclosure: null,
      riskWarning: null,
    };
  }

  return baseEval;
}

/**
 * Simplified Owner-Controlled Commercial Evaluation
 * - An explicitly enabled, owner-authorised broker affiliate link is published directly.
 * - No artificial globalCommercialActive flag or multi-layer internal gate blocks publication.
 * - Preserves essential safeguards: published broker, explicit owner enablement, active/non-suspended agreement,
 *   date window (if set), safe HTTP(S) URL validation, and mandatory affiliate disclosure + risk warning.
 */
function evaluateRow(row: ReferralJoinRow): ReferralEvaluationResult {
  const reasons: string[] = [];
  const checks: ReferralDiagnosticCheck[] = [];
  const today = new Date().toISOString().slice(0, 10);

  const brokerPublished = row.broker_publication_status === 'published';
  if (!brokerPublished) {
    reasons.push('Broker profile is not published.');
  }
  checks.push({
    check: 'Broker Publication',
    passed: brokerPublished,
    category: 'restriction',
    detail: brokerPublished
      ? 'Broker profile is published on the public directory.'
      : `Broker publication status is '${row.broker_publication_status}'.`,
  });

  const linkEnabled = row.link_enabled === 1;
  if (!linkEnabled) {
    reasons.push('Affiliate link is currently disabled.');
  }
  checks.push({
    check: 'Owner Link Publication',
    passed: linkEnabled,
    category: 'status',
    detail: linkEnabled
      ? 'Enabled for public referral publication.'
      : 'Disabled by owner or emergency suspension.',
  });

  const agreementAllowed = row.agreement_status !== 'suspended' && row.agreement_status !== 'expired';
  if (!agreementAllowed) {
    reasons.push(`Partnership agreement status is '${row.agreement_status}'.`);
  }
  checks.push({
    check: 'Partnership Agreement',
    passed: agreementAllowed,
    category: 'restriction',
    detail: agreementAllowed
      ? `Agreement status is '${row.agreement_status}' (not suspended or expired).`
      : `Blocked because agreement status is '${row.agreement_status}'.`,
  });

  const progWindowValid = isDateWithinWindow(row.prog_effective_date, row.prog_expiry_date, today);
  const linkWindowValid = isDateWithinWindow(row.link_effective_date, row.link_expiry_date, today);
  if (!progWindowValid) {
    reasons.push('Affiliate programme is outside its effective date window.');
  }
  if (!linkWindowValid) {
    reasons.push('Affiliate link is outside its effective date window.');
  }
  checks.push({
    check: 'Effective Date Window',
    passed: progWindowValid && linkWindowValid,
    category: 'restriction',
    detail:
      progWindowValid && linkWindowValid
        ? 'Active within configured date window (or no expiry set).'
        : 'Outside configured effective or expiry date window.',
  });

  const urlSafe = isSafeHttpUrl(row.destination_url);
  if (!urlSafe) {
    reasons.push('Affiliate referral URL is invalid or uses an unsafe protocol.');
  }
  checks.push({
    check: 'Destination URL Safety',
    passed: urlSafe,
    category: 'safety',
    detail: urlSafe
      ? 'Validated HTTP(S) partner destination URL.'
      : 'Destination URL is missing, malformed, or uses an unsafe protocol.',
  });

  const disclosure = (row.link_disclosure || row.prog_disclosure || DEFAULT_AFFILIATE_DISCLOSURE).trim();
  const riskWarning = (row.link_risk_warning || row.prog_risk_warning || DEFAULT_RISK_WARNING).trim();
  checks.push({
    check: 'Disclosures & Risk Warning',
    passed: disclosure.length > 0 && riskWarning.length > 0,
    category: 'safety',
    detail: 'Affiliate disclosure and leveraged-trading risk warning attached.',
  });

  const allowed = reasons.length === 0;
  const hasRestrictionFailure = checks.some(
    (c) => !c.passed && (c.category === 'restriction' || c.category === 'safety')
  );
  const statusSummary: ReferralEvaluationResult['statusSummary'] = allowed
    ? 'active'
    : hasRestrictionFailure
    ? 'restricted'
    : 'inactive';

  return {
    allowed,
    statusSummary,
    reasons,
    checks,
    referralCode: allowed ? row.referral_code : null,
    destinationUrl: allowed ? row.destination_url : null,
    disclosure: allowed ? disclosure : null,
    riskWarning: allowed ? riskWarning : null,
    linkId: row.link_id,
    brokerId: row.broker_id,
    jurisdictionId: row.jurisdiction_id,
    productId: row.product_id,
  };
}

export function findSafePublicReferralForBroker(
  db: Database.Database,
  brokerId: number,
  jurisdictionId?: number | null,
  productSlug?: string | null,
  customerCategory = 'retail',
  visitorContext?: ReferralVisitorContext
): {
  commercialEligible: boolean;
  referralCode: string | null;
  disclosure: string | null;
  riskWarning: string | null;
} {
  // Respect explicit geographic, regulatory, affiliate-promotional, programme-exclusion, and product restrictions
  if (
    jurisdictionId ||
    visitorContext?.requestedCountryIso2 ||
    visitorContext?.visitorCountryIso2
  ) {
    const blockCheck = checkJurisdictionReferralRestrictions(db, {
      brokerId,
      jurisdictionId,
      productSlug,
      customerCategory,
      requestedCountryIso2: visitorContext?.requestedCountryIso2,
      visitorCountryIso2: visitorContext?.visitorCountryIso2,
    });
    if (blockCheck.blocked) {
      return { commercialEligible: false, referralCode: null, disclosure: null, riskWarning: null };
    }
  }

  // Prefer jurisdiction/product-specific enabled link first, then fall back to any owner-enabled link for this broker
  const candidates = db
    .prepare(
      `SELECT rl.id,
              CASE WHEN ? IS NOT NULL AND rl.jurisdiction_id = ? THEN 0 ELSE 1 END as jur_rank,
              CASE WHEN ? IS NOT NULL AND fp.slug = ? THEN 0 ELSE 1 END as prod_rank
       FROM referral_links rl
       JOIN financial_products fp ON fp.id = rl.product_id
       WHERE rl.broker_id = ? AND rl.customer_category = ? AND rl.link_enabled = 1
       ORDER BY jur_rank ASC, prod_rank ASC, rl.updated_at DESC, rl.id DESC`
    )
    .all(
      jurisdictionId ?? null,
      jurisdictionId ?? null,
      productSlug ?? null,
      productSlug ?? null,
      brokerId,
      customerCategory
    ) as { id: number }[];

  for (const c of candidates) {
    const evalResult = evaluateReferralLinkById(db, c.id);
    if (evalResult.allowed && evalResult.referralCode) {
      return {
        commercialEligible: true,
        referralCode: evalResult.referralCode,
        disclosure: evalResult.disclosure,
        riskWarning: evalResult.riskWarning,
      };
    }
  }

  return {
    commercialEligible: false,
    referralCode: null,
    disclosure: null,
    riskWarning: null,
  };
}
