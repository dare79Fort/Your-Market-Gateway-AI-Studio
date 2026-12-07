import type { YmgAsyncDb } from './db.ts';
import { isSafeHttpUrl } from './crypto.ts';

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

  return evaluateRow(db, row);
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

async function evaluateRow(
  db: YmgAsyncDb,
  row: ReferralJoinRow
): Promise<ReferralEvaluationResult> {
  const reasons: string[] = [];
  const today = new Date().toISOString().slice(0, 10);

  const [globalSwitch, categorySwitch, activeLicence, eligibility, validEvidence] =
    await Promise.all([
      db.get<{ is_enabled: number }>(
        "SELECT is_enabled FROM activation_controls WHERE scope_type = 'global' AND scope_key = 'platform'"
      ),
      db.get<{ is_enabled: number }>(
        "SELECT is_enabled FROM activation_controls WHERE scope_type = 'customer_category' AND scope_key = ?",
        row.customer_category
      ),
      db.get<{ count: number }>(
        `SELECT COUNT(*) as count FROM regulatory_licences
         WHERE legal_entity_id = ? AND status = 'active' AND (expires_at IS NULL OR expires_at >= ?)`,
        row.legal_entity_id,
        today
      ),
      db.get<{
        eligibility_status: string;
        products_available_json: string;
        commercial_promotion_permitted: number;
      }>(
        `SELECT eligibility_status, products_available_json, commercial_promotion_permitted
         FROM broker_jurisdiction_eligibility
         WHERE broker_id = ? AND legal_entity_id = ? AND jurisdiction_id = ? AND customer_category = ?`,
        row.broker_id,
        row.legal_entity_id,
        row.jurisdiction_id,
        row.customer_category
      ),
      db.get<{ count: number }>(
        `SELECT COUNT(*) as count FROM evidence_records
         WHERE broker_id = ? AND evidence_status = 'verified'
           AND (expiry_date IS NULL OR expiry_date >= ?)`,
        row.broker_id,
        today
      ),
    ]);

  // Gate 1: Global platform commercial activation
  if (!globalSwitch || globalSwitch.is_enabled !== 1) {
    reasons.push('Global platform commercial activation is disabled.');
  }

  // Gate 2: Customer category activation
  if (!categorySwitch || categorySwitch.is_enabled !== 1) {
    reasons.push(`Customer category (${row.customer_category}) commercial activation is disabled.`);
  }

  // Gate 3: Broker identity, publication & commercial toggle
  if (row.broker_publication_status !== 'published') {
    reasons.push('Broker profile is not published.');
  }
  if (row.broker_admission_status !== 'commercially_eligible') {
    reasons.push(
      `Broker admission status is '${row.broker_admission_status}' (requires 'commercially_eligible').`
    );
  }
  if (row.broker_commercial_enabled !== 1) {
    reasons.push('Broker-level commercial activation is disabled.');
  }

  // Gate 4: Legal entity verification, commercial toggle & active regulatory licence
  if (row.entity_verification_status !== 'verified') {
    reasons.push('Applicable legal entity is not verified.');
  }
  if (row.entity_commercial_enabled !== 1) {
    reasons.push('Legal entity commercial activation is disabled.');
  }
  if (!activeLicence || activeLicence.count === 0) {
    reasons.push(
      'Legal entity has no active verified regulatory licence (Representative Offices are excluded).'
    );
  }

  // Gate 5: Jurisdiction verification, restriction & commercial toggle
  if (row.jurisdiction_publication_status !== 'published') {
    reasons.push('Jurisdiction is not published.');
  }
  if (
    row.jurisdiction_research_status === 'restricted' ||
    row.jurisdiction_research_status === 'research_only' ||
    row.jurisdiction_research_status === 'discovered'
  ) {
    reasons.push(
      `Jurisdiction status '${row.jurisdiction_research_status}' does not permit commercial referrals.`
    );
  }
  if (row.jurisdiction_commercial_enabled !== 1) {
    reasons.push('Jurisdiction-level commercial activation is disabled.');
  }

  // Gate 6: Jurisdiction-specific eligibility + product authorisation
  if (!eligibility || eligibility.eligibility_status !== 'verified_available') {
    reasons.push(
      'Broker legal entity does not have verified customer eligibility in this jurisdiction.'
    );
  } else {
    if (eligibility.commercial_promotion_permitted !== 1) {
      reasons.push(
        'Commercial promotion is not permitted for this broker-jurisdiction eligibility record.'
      );
    }
    try {
      const products: string[] = JSON.parse(eligibility.products_available_json);
      if (!products.includes(row.product_slug)) {
        reasons.push(
          `Financial product '${row.product_slug}' is not verified as available for this entity in this jurisdiction.`
        );
      }
    } catch {
      reasons.push('Unable to verify product availability list.');
    }
  }

  if (row.product_commercial_enabled !== 1) {
    reasons.push('Financial product commercial activation is disabled.');
  }

  // Gate 7: Affiliate programme agreement, compliance & date window
  if (row.agreement_status !== 'active') {
    reasons.push(`Commercial agreement status is '${row.agreement_status}' (requires 'active').`);
  }
  if (row.programme_compliance_status !== 'approved') {
    reasons.push(
      `Affiliate programme compliance status is '${row.programme_compliance_status}' (requires 'approved').`
    );
  }
  if (row.campaign_enabled !== 1) {
    reasons.push('Affiliate campaign activation is disabled.');
  }
  if (!isDateWithinWindow(row.prog_effective_date, row.prog_expiry_date, today)) {
    reasons.push('Affiliate programme is outside its effective date window.');
  }

  // Gate 8: Individual referral link activation, compliance, disclosures, URL safety
  if (row.link_enabled !== 1) {
    reasons.push('Individual referral link is disabled.');
  }
  if (row.link_compliance_approved !== 1) {
    reasons.push('Individual referral link lacks compliance approval.');
  }
  if (!isDateWithinWindow(row.link_effective_date, row.link_expiry_date, today)) {
    reasons.push('Referral link is outside its effective date window.');
  }
  if (!isSafeHttpUrl(row.destination_url)) {
    reasons.push('Destination URL is invalid or unsafe.');
  }

  const disclosure = (row.link_disclosure || row.prog_disclosure || '').trim();
  const riskWarning = (row.link_risk_warning || row.prog_risk_warning || '').trim();
  if (!disclosure || !riskWarning) {
    reasons.push('Required affiliate disclosure or financial risk warning is missing.');
  }

  // Gate 9: Current non-expired supporting evidence
  if (!validEvidence || validEvidence.count === 0) {
    reasons.push('No current, non-expired verified supporting evidence exists for this broker.');
  }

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
  // Fast short-circuit when global commercial activation is disabled (keeps public reads fast on D1)
  const globalSwitch = await db.get<{ is_enabled: number }>(
    "SELECT is_enabled FROM activation_controls WHERE scope_type = 'global' AND scope_key = 'platform'"
  );
  if (!globalSwitch || globalSwitch.is_enabled !== 1) {
    return {
      commercialEligible: false,
      referralCode: null,
      disclosure: null,
      riskWarning: null,
    };
  }

  let query = `
    SELECT rl.id
    FROM referral_links rl
    JOIN financial_products fp ON fp.id = rl.product_id
    WHERE rl.broker_id = ? AND rl.customer_category = ? AND rl.link_enabled = 1
  `;
  const params: (number | string)[] = [brokerId, customerCategory];

  if (jurisdictionId) {
    query += ' AND rl.jurisdiction_id = ?';
    params.push(jurisdictionId);
  }
  if (productSlug) {
    query += ' AND fp.slug = ?';
    params.push(productSlug);
  }

  const candidates = await db.all<{ id: number }>(query, ...params);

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
