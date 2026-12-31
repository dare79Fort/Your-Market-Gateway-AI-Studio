import { z } from 'zod';

/**
 * Side-effect-free, authenticated admin QA. The adapter calls the actual public engine
 * functions; this module has no redirect, HTTP client, tracking or database write API.
 * Never expose the simulated visitor context through a public request route.
 */
export const referralSimulationSchema = z.object({
  brokerId: z.number().int().positive(),
  requestedCountry: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/),
  visitorCountry: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/),
}).strict();

export type ReferralSimulationInput = z.infer<typeof referralSimulationSchema>;
export interface SimulatorBroker { id: number; name: string; slug: string }
export interface SimulatorJurisdiction { id: number; name: string; iso2: string; research_status: string }
export interface SimulatorOptions { brokers: SimulatorBroker[]; jurisdictions: SimulatorJurisdiction[] }
type Awaitable<T> = T | Promise<T>;
export interface SimulatorReadDb {
  get<T>(sql: string, ...params: unknown[]): Awaitable<T | undefined>;
  all<T>(sql: string, ...params: unknown[]): Awaitable<T[]>;
}
type VisitorContext = { requestedCountryIso2: string; visitorCountryIso2: string };
type EngineCheck = { check: string; passed: boolean; category: string; detail: string };
type EngineDecision = { allowed: boolean; reasons: string[]; checks: EngineCheck[]; destinationUrl: string | null };
export interface SimulatorEngine {
  publicReferral(brokerId: number, jurisdictionId: number, context: VisitorContext): Awaitable<{ commercialEligible: boolean; referralCode: string | null }>;
  restrictions(brokerId: number, jurisdictionId: number, context: VisitorContext): Awaitable<{ blocked: boolean; reason: string | null }>;
  redirect(code: string, context: VisitorContext): Awaitable<EngineDecision>;
}
interface LinkRecord {
  referral_code: string;
  link_enabled: number;
  agreement_status: string;
  programme_compliance_status: string;
  campaign_enabled: number;
}

export interface SimulationResult {
  simulated: true;
  evaluatedAt: string;
  broker: SimulatorBroker;
  requestedCountry: SimulatorJurisdiction;
  visitorCountry: SimulatorJurisdiction;
  eligibility: { requested: CountryEligibility; visitor: CountryEligibility };
  cta: 'partner' | 'informational' | 'legacy_official_website';
  selectedReferralCode: string | null;
  redirect: 'allowed' | 'suppressed' | 'no_managed_link';
  discrepancy: boolean;
  reasons: string[];
  globalCommercialEnabled: boolean;
  links: Array<{
    code: string; enabled: boolean; agreementStatus: string; complianceStatus: string;
    campaignEnabled: boolean; redirectAllowed: boolean; reasons: string[];
    checks: EngineCheck[]; destinationUrl: string | null;
  }>;
}
interface CountryEligibility { clientStatus: string; affiliatePromotionStatus: string }

export class SimulationInputError extends Error {}

export async function simulatorOptions(db: SimulatorReadDb): Promise<SimulatorOptions> {
  const brokers = await db.all<SimulatorBroker>(
    "SELECT id, name, slug FROM brokers WHERE publication_status = 'published' ORDER BY name"
  );
  const jurisdictions = await db.all<SimulatorJurisdiction>(
    'SELECT id, name, iso2, research_status FROM jurisdictions ORDER BY name'
  );
  return { brokers, jurisdictions };
}

export async function simulateReferral(
  db: SimulatorReadDb, engine: SimulatorEngine, input: ReferralSimulationInput
): Promise<SimulationResult> {
  const broker = await db.get<SimulatorBroker & { official_website: string }>(
    "SELECT id, name, slug, official_website FROM brokers WHERE id = ? AND publication_status = 'published'", input.brokerId
  );
  if (!broker) throw new SimulationInputError('Published broker not found.');
  const countries = await db.all<SimulatorJurisdiction>(
    'SELECT id, name, iso2, research_status FROM jurisdictions WHERE UPPER(iso2) IN (?, ?)',
    input.requestedCountry, input.visitorCountry
  );
  const requested = countries.find(c => c.iso2.toUpperCase() === input.requestedCountry);
  const visitor = countries.find(c => c.iso2.toUpperCase() === input.visitorCountry);
  if (!requested || !visitor) throw new SimulationInputError('Both countries must exist in the jurisdiction registry.');

  const context = { requestedCountryIso2: requested.iso2, visitorCountryIso2: visitor.iso2 };
  const columns = await db.all<{ name: string }>('PRAGMA table_info(broker_jurisdiction_eligibility)');
  const hasPromotion = columns.some(c => c.name === 'affiliate_promotion_status');
  const eligibilityRows = await db.all<{ jurisdiction_id: number; eligibility_status: string; affiliate_promotion_status?: string }>(
    `SELECT jurisdiction_id, eligibility_status${hasPromotion ? ', affiliate_promotion_status' : ''}
     FROM broker_jurisdiction_eligibility WHERE broker_id = ? AND jurisdiction_id IN (?, ?) AND customer_category = 'retail'`,
    broker.id, requested.id, visitor.id
  );
  const eligibilityFor = (id: number): CountryEligibility => {
    const row = eligibilityRows.find(r => r.jurisdiction_id === id);
    return { clientStatus: row?.eligibility_status || 'unknown', affiliatePromotionStatus: row?.affiliate_promotion_status || 'unknown' };
  };

  const global = await db.get<{ is_enabled: number }>(
    "SELECT is_enabled FROM activation_controls WHERE scope_type = 'global' AND scope_key = 'platform'"
  );
  const records = await db.all<LinkRecord>(
    `SELECT rl.referral_code, rl.link_enabled, ap.agreement_status,
            ap.compliance_status AS programme_compliance_status, ap.campaign_enabled
     FROM referral_links rl JOIN affiliate_programmes ap ON ap.id = rl.programme_id
     WHERE rl.broker_id = ? AND rl.customer_category = 'retail' ORDER BY rl.id`, broker.id
  );

  // Same arguments as the public broker profile, never the actual admin request headers.
  const publicResult = await engine.publicReferral(broker.id, requested.id, context);
  const selectedCode = publicResult.commercialEligible ? publicResult.referralCode : null;
  const geographic = await engine.restrictions(broker.id, requested.id, context);
  const links: SimulationResult['links'] = [];
  // Evaluate each retail direct-code path even if the public profile does not present it.
  // This can reveal discrepancies, but evaluating a code is not navigating to the redirect.
  for (const record of records) {
    const decision = await engine.redirect(record.referral_code, context);
    links.push({
      code: record.referral_code,
      enabled: Number(record.link_enabled) === 1,
      agreementStatus: record.agreement_status,
      complianceStatus: record.programme_compliance_status,
      campaignEnabled: Number(record.campaign_enabled) === 1,
      redirectAllowed: decision.allowed,
      reasons: decision.reasons,
      checks: decision.checks,
      destinationUrl: decision.allowed ? decision.destinationUrl : null,
    });
  }

  const selectedLink = links.find(l => l.code === selectedCode);
  const anyAllowed = links.some(l => l.redirectAllowed);
  const redirect = selectedCode
    ? (selectedLink?.redirectAllowed ? 'allowed' : 'suppressed')
    : anyAllowed ? 'allowed' : links.length ? 'suppressed' : 'no_managed_link';
  const discrepancy = selectedCode ? !selectedLink?.redirectAllowed : anyAllowed;
  const legacy = /[?&](camp|ref|aff|bta|partner|clickid)=|\/rc\/|\/go\/|\/visit\//i.test(broker.official_website || '');
  const reasons = [...new Set([
    ...(geographic.blocked ? [geographic.reason || 'Geographic or promotional restriction.'] : []),
    ...(!records.length ? ['No managed retail referral link is configured.'] : []),
    ...(!selectedCode ? links.flatMap(l => l.reasons) : selectedLink?.reasons || []),
    ...(discrepancy ? ['Public CTA and managed redirect decisions differ. Review the individual gates.'] : []),
  ])];

  return {
    simulated: true, evaluatedAt: new Date().toISOString(),
    broker: { id: broker.id, slug: broker.slug, name: broker.name },
    requestedCountry: requested, visitorCountry: visitor,
    eligibility: { requested: eligibilityFor(requested.id), visitor: eligibilityFor(visitor.id) },
    cta: selectedCode ? 'partner' : legacy ? 'legacy_official_website' : 'informational',
    selectedReferralCode: selectedCode, redirect, discrepancy, reasons,
    globalCommercialEnabled: Number(global?.is_enabled) === 1,
    links,
  };
}
