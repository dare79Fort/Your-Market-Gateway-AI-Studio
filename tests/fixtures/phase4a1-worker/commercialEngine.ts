import type { YmgAsyncDb } from './db.ts';
import { isSafeHttpUrl } from './crypto.ts';

export const DEFAULT_AFFILIATE_DISCLOSURE =
  'Affiliate disclosure: Your Market Gateway may earn a referral fee if you open an account via an enabled partner link. Commercial relationships do not influence our independent research, regulatory assessments, or broker rankings.';

export const DEFAULT_RISK_WARNING =
  'Trading leveraged financial instruments (including forex and CFDs) carries a high risk of losing money rapidly. Ensure you understand how these products work and whether you can afford to take the high risk of losing your money.';

export interface ReferralEvaluationResult {
  allowed: boolean;
  reasons: string[];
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

function isDateWithinWindow(
  effectiveDate: string | null,
  expiryDate: string | null,
  nowIso: string
): boolean {
  if (effectiveDate && nowIso < effectiveDate) return false;
  if (expiryDate && nowIso > expiryDate) return false;
  return true;
}

export async function evaluateReferralLinkById(
  db: YmgAsyncDb,
  referralLinkId: number
): Promise<ReferralEvaluationResult> {
  const row = await db.get<ReferralJoinRow>(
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
     WHERE rl.id = ?`,
    referralLinkId
  );

  if (!row) {
    return {
      allowed: false,
      reasons: ['Referral link record not found.'],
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

export async function evaluateReferralLinkByCode(
  db: YmgAsyncDb,
  referralCode: string
): Promise<ReferralEvaluationResult> {
  const found = await db.get<{ id: number }>(
    'SELECT id FROM referral_links WHERE referral_code = ?',
    referralCode
  );

  if (!found) {
    return {
      allowed: false,
      reasons: ['Referral link not found.'],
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

  return evaluateReferralLinkById(db, found.id);
}

/**
 * Simplified Owner-Controlled Commercial Evaluation (Cloudflare Worker parity)
 * - Explicitly enabled, owner-authorised broker affiliate links publish directly.
 * - Global commercial flag never overrides an explicitly enabled broker link.
 * - Retains URL validation, published-broker guard, suspension/date checks, and required disclosures.
 */
function evaluateRow(row: ReferralJoinRow): ReferralEvaluationResult {
  const reasons: string[] = [];
  const today = new Date().toISOString().slice(0, 10);

  if (row.broker_publication_status !== 'published') {
    reasons.push('Broker profile is not published.');
  }

  if (row.link_enabled !== 1) {
    reasons.push('Affiliate link is currently disabled.');
  }

  if (row.agreement_status === 'suspended' || row.agreement_status === 'expired') {
    reasons.push(`Partnership agreement status is '${row.agreement_status}'.`);
  }

  if (!isDateWithinWindow(row.prog_effective_date, row.prog_expiry_date, today)) {
    reasons.push('Affiliate programme is outside its effective date window.');
  }

  if (!isDateWithinWindow(row.link_effective_date, row.link_expiry_date, today)) {
    reasons.push('Affiliate link is outside its effective date window.');
  }

  if (!isSafeHttpUrl(row.destination_url)) {
    reasons.push('Affiliate referral URL is invalid or uses an unsafe protocol.');
  }

  const disclosure = (row.link_disclosure || row.prog_disclosure || DEFAULT_AFFILIATE_DISCLOSURE).trim();
  const riskWarning = (row.link_risk_warning || row.prog_risk_warning || DEFAULT_RISK_WARNING).trim();

  const allowed = reasons.length === 0;
  return {
    allowed,
    reasons,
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

export async function findSafePublicReferralForBroker(
  db: YmgAsyncDb,
  brokerId: number,
  jurisdictionId?: number | null,
  productSlug?: string | null,
  customerCategory = 'retail'
): Promise<{
  commercialEligible: boolean;
  referralCode: string | null;
  disclosure: string | null;
  riskWarning: string | null;
}> {
  if (jurisdictionId) {
    const [jur, bje] = await Promise.all([
      db.get<{ research_status: string }>(
        'SELECT research_status FROM jurisdictions WHERE id = ?',
        jurisdictionId
      ),
      db.get<{ eligibility_status: string }>(
        `SELECT eligibility_status FROM broker_jurisdiction_eligibility
         WHERE broker_id = ? AND jurisdiction_id = ? AND customer_category = ?
         LIMIT 1`,
        brokerId,
        jurisdictionId,
        customerCategory
      ),
    ]);
    if (
      jur?.research_status === 'restricted' ||
      bje?.eligibility_status === 'restricted' ||
      bje?.eligibility_status === 'prohibited'
    ) {
      return {
        commercialEligible: false,
        referralCode: null,
        disclosure: null,
        riskWarning: null,
      };
    }
  }

  const candidates = await db.all<{ id: number }>(
    `SELECT rl.id,
            CASE WHEN ? IS NOT NULL AND rl.jurisdiction_id = ? THEN 0 ELSE 1 END as jur_rank,
            CASE WHEN ? IS NOT NULL AND fp.slug = ? THEN 0 ELSE 1 END as prod_rank
     FROM referral_links rl
     JOIN financial_products fp ON fp.id = rl.product_id
     WHERE rl.broker_id = ? AND rl.customer_category = ? AND rl.link_enabled = 1
     ORDER BY jur_rank ASC, prod_rank ASC, rl.updated_at DESC, rl.id DESC`,
    jurisdictionId ?? null,
    jurisdictionId ?? null,
    productSlug ?? null,
    productSlug ?? null,
    brokerId,
    customerCategory
  );

  for (const c of candidates) {
    const evalResult = await evaluateReferralLinkById(db, c.id);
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
