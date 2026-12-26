// Phase 4B.7 — Granular Research Proposals, Selective Batch Approval, Separate Commercial
// Authorisation, Optimistic Concurrency, Idempotent Apply & Independent Read-Back Verification.
// Operates over YmgAsyncDb for 100% Express/SQLite & Cloudflare Worker/D1 parity.

import type { YmgAsyncDb } from '../../worker/db.ts';
import { sha256Hex } from '../integrations/crypto.ts';
import {
  evaluateEffectiveJurisdictionReferral,
  hasBjeGovernanceColumns,
} from './eligibilityEngine.ts';
import { normalizeIsoDate } from './freshness.ts';
import type {
  AffiliatePromotionStatus,
  ClientEligibilityStatus,
  IndirectCommercialImpactDisclosure,
  ProposalChangeApprovalState,
  ResearchProposalChangeRecord,
  ResearchProposalRecord,
  RiskClassification,
} from './types.ts';

export interface GovernanceActor {
  email: string;
  role: string;
}

export class GovernanceError extends Error {
  status: number;
  code: string;
  details?: Record<string, unknown>;

  constructor(status: number, code: string, message: string, details?: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

// Explicit static allowlist of target_table -> target_field (zero dynamic SQL injection surface!)
export const ALLOWED_CHANGE_TARGETS: Record<string, ReadonlySet<string>> = {
  brokers: new Set([
    'headquarters',
    'official_website',
    'overview',
    'info_limitations',
    'admission_status',
    'publication_status',
    'verification_date',
  ]),
  legal_entities: new Set([
    'legal_name',
    'registration_number',
    'registered_address',
    'verification_status',
    'negative_balance_protection',
    'client_fund_segregation',
    'compensation_scheme',
    'max_retail_leverage',
    'notes',
    'last_verified_at',
  ]),
  regulatory_licences: new Set([
    'licence_number',
    'licence_type',
    'status',
    'register_entry_url',
    'verified_at',
    'expires_at',
  ]),
  broker_jurisdiction_eligibility: new Set([
    'legal_entity_id',
    'eligibility_status',
    'products_available_json',
    'leverage_cap',
    'consumer_protection_summary',
    'explanation',
    'commercial_promotion_permitted',
    'affiliate_promotion_status',
    'cpa_tier_summary',
    'commercial_restrictions_note',
    'last_verified_at',
    '__jurisdiction_upsert__',
    '__revalidation__',
  ]),
  evidence_records: new Set([
    'verified_fact',
    'source_url',
    'source_organisation',
    'evidence_status',
    'conflicting_notes',
    '__revalidation__',
  ]),
  broker_affiliate_intelligence: new Set([
    'advertised_commission_summary',
    'promotional_restrictions',
    'partner_countries_accepted',
    'referred_client_countries_accepted',
    'country_commission_differences',
    'last_researched_at',
  ]),
  broker_partnerships: new Set([
    'commercial_model',
    'negotiated_terms_summary',
    'notes',
    'external_affiliate_id',
    'owner_activation_authorised',
  ]),
  referral_links: new Set([
    'link_enabled',
    'destination_url',
    '__commercial_activation__',
    '__commercial_deactivation__',
  ]),
  affiliate_programmes: new Set([
    'agreement_status',
    'campaign_enabled',
    'affiliate_id',
    'promotional_restrictions',
  ]),
};

export function isCommercialTarget(
  targetTable: string,
  targetField: string,
  changeCategory?: string
): boolean {
  if (
    targetTable === 'referral_links' ||
    (targetTable === 'affiliate_programmes' &&
      ['agreement_status', 'campaign_enabled', 'affiliate_id'].includes(targetField)) ||
    (targetTable === 'broker_partnerships' &&
      ['external_affiliate_id', 'owner_activation_authorised'].includes(targetField))
  ) {
    return true;
  }
  if (
    changeCategory === 'commercial_activation' ||
    changeCategory === 'commercial_deactivation' ||
    targetField === '__commercial_activation__' ||
    targetField === '__commercial_deactivation__'
  ) {
    return true;
  }
  return false;
}

function stableJson(value: unknown): string {
  if (value === undefined) return 'null';
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((v) => stableJson(v)).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
    a.localeCompare(b)
  );
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableJson(v)}`).join(',')}}`;
}

function valuesEqual(a: unknown, b: unknown): boolean {
  return stableJson(a) === stableJson(b);
}

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export async function computeChangePayloadHash(params: {
  targetTable: string;
  targetRecordId: number | null;
  targetField: string;
  targetLookup: Record<string, unknown>;
  proposedValue: unknown;
  observationDate: string;
  dependencyGroupKey: string;
  dependsOnChangeUids: string[];
}): Promise<string> {
  return sha256Hex(
    stableJson({
      t: params.targetTable,
      id: params.targetRecordId ?? null,
      f: params.targetField,
      l: params.targetLookup || {},
      p: params.proposedValue ?? null,
      o: params.observationDate,
      dg: params.dependencyGroupKey || '',
      deps: [...(params.dependsOnChangeUids || [])].sort(),
    })
  );
}

function randomShortUid(prefix: string): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${prefix}-${hex}`;
}

/**
 * Reads the live authoritative value from the database for optimistic concurrency
 * and independent post-apply read-back verification.
 */
export async function readLiveAuthoritativeValue(
  db: YmgAsyncDb,
  params: {
    targetTable: string;
    targetRecordId: number | null;
    targetField: string;
    targetLookup?: Record<string, unknown>;
  }
): Promise<{ exists: boolean; recordId: number | null; value: unknown }> {
  const { targetTable, targetRecordId, targetField, targetLookup = {} } = params;

  switch (targetTable) {
    case 'brokers': {
      if (!targetRecordId) return { exists: false, recordId: null, value: null };
      const row = await db.get<Record<string, unknown>>(
        'SELECT * FROM brokers WHERE id = ?',
        targetRecordId
      );
      if (!row) return { exists: false, recordId: null, value: null };
      return { exists: true, recordId: targetRecordId, value: row[targetField] ?? null };
    }
    case 'legal_entities': {
      if (!targetRecordId) return { exists: false, recordId: null, value: null };
      const row = await db.get<Record<string, unknown>>(
        'SELECT * FROM legal_entities WHERE id = ?',
        targetRecordId
      );
      if (!row) return { exists: false, recordId: null, value: null };
      return { exists: true, recordId: targetRecordId, value: row[targetField] ?? null };
    }
    case 'regulatory_licences': {
      if (!targetRecordId) return { exists: false, recordId: null, value: null };
      const row = await db.get<Record<string, unknown>>(
        'SELECT * FROM regulatory_licences WHERE id = ?',
        targetRecordId
      );
      if (!row) return { exists: false, recordId: null, value: null };
      return { exists: true, recordId: targetRecordId, value: row[targetField] ?? null };
    }
    case 'broker_jurisdiction_eligibility': {
      let row: Record<string, unknown> | undefined;
      if (targetRecordId) {
        row = await db.get<Record<string, unknown>>(
          'SELECT * FROM broker_jurisdiction_eligibility WHERE id = ?',
          targetRecordId
        );
      } else if (targetLookup.broker_id && targetLookup.jurisdiction_id) {
        row = await db.get<Record<string, unknown>>(
          `SELECT * FROM broker_jurisdiction_eligibility
           WHERE broker_id = ? AND jurisdiction_id = ? AND customer_category = ?`,
          Number(targetLookup.broker_id),
          Number(targetLookup.jurisdiction_id),
          String(targetLookup.customer_category || 'retail')
        );
      }
      if (!row) return { exists: false, recordId: null, value: null };
      const recId = Number(row.id);
      if (targetField === '__revalidation__') {
        return {
          exists: true,
          recordId: recId,
          value: {
            eligibility_status: row.eligibility_status,
            affiliate_promotion_status: row.affiliate_promotion_status ?? 'unknown',
            last_verified_at: row.last_verified_at ?? null,
          },
        };
      }
      if (targetField === '__jurisdiction_upsert__') {
        return {
          exists: true,
          recordId: recId,
          value: {
            legal_entity_id: row.legal_entity_id ?? null,
            eligibility_status: row.eligibility_status,
            affiliate_promotion_status: row.affiliate_promotion_status ?? 'unknown',
            commercial_promotion_permitted: Number(row.commercial_promotion_permitted ?? 0),
            products_available_json: row.products_available_json ?? '[]',
            leverage_cap: row.leverage_cap ?? 'Not verified',
            cpa_tier_summary: row.cpa_tier_summary ?? '',
            commercial_restrictions_note: row.commercial_restrictions_note ?? '',
            explanation: row.explanation ?? '',
            last_verified_at: row.last_verified_at ?? null,
          },
        };
      }
      return { exists: true, recordId: recId, value: row[targetField] ?? null };
    }
    case 'evidence_records': {
      if (!targetRecordId) return { exists: false, recordId: null, value: null };
      const row = await db.get<Record<string, unknown>>(
        'SELECT * FROM evidence_records WHERE id = ?',
        targetRecordId
      );
      if (!row) return { exists: false, recordId: null, value: null };
      if (targetField === '__revalidation__') {
        return {
          exists: true,
          recordId: targetRecordId,
          value: {
            verified_fact: row.verified_fact,
            evidence_status: row.evidence_status,
            verification_date: row.verification_date,
          },
        };
      }
      return { exists: true, recordId: targetRecordId, value: row[targetField] ?? null };
    }
    case 'broker_affiliate_intelligence': {
      let row: Record<string, unknown> | undefined;
      if (targetRecordId) {
        row = await db.get<Record<string, unknown>>(
          'SELECT * FROM broker_affiliate_intelligence WHERE id = ?',
          targetRecordId
        );
      } else if (targetLookup.broker_id) {
        row = await db.get<Record<string, unknown>>(
          'SELECT * FROM broker_affiliate_intelligence WHERE broker_id = ?',
          Number(targetLookup.broker_id)
        );
      }
      if (!row) return { exists: false, recordId: null, value: null };
      return { exists: true, recordId: Number(row.id), value: row[targetField] ?? null };
    }
    case 'broker_partnerships': {
      if (!targetRecordId) return { exists: false, recordId: null, value: null };
      const row = await db.get<Record<string, unknown>>(
        'SELECT * FROM broker_partnerships WHERE id = ?',
        targetRecordId
      );
      if (!row) return { exists: false, recordId: null, value: null };
      return { exists: true, recordId: targetRecordId, value: row[targetField] ?? null };
    }
    case 'referral_links': {
      if (!targetRecordId) return { exists: false, recordId: null, value: null };
      const row = await db.get<Record<string, unknown>>(
        'SELECT * FROM referral_links WHERE id = ?',
        targetRecordId
      );
      if (!row) return { exists: false, recordId: null, value: null };
      if (
        targetField === '__commercial_activation__' ||
        targetField === '__commercial_deactivation__'
      ) {
        return {
          exists: true,
          recordId: targetRecordId,
          value: {
            link_enabled: Number(row.link_enabled ?? 0),
            destination_url: row.destination_url,
          },
        };
      }
      return { exists: true, recordId: targetRecordId, value: row[targetField] ?? null };
    }
    case 'affiliate_programmes': {
      if (!targetRecordId) return { exists: false, recordId: null, value: null };
      const row = await db.get<Record<string, unknown>>(
        'SELECT * FROM affiliate_programmes WHERE id = ?',
        targetRecordId
      );
      if (!row) return { exists: false, recordId: null, value: null };
      return { exists: true, recordId: targetRecordId, value: row[targetField] ?? null };
    }
    default:
      throw new GovernanceError(400, 'UNSUPPORTED_TARGET', `Unsupported target table '${targetTable}'.`);
  }
}

/**
 * Evaluates whether a non-commercial research change (e.g. restricting client eligibility,
 * marking affiliate_promotion_status = 'restricted', or unpublishing a broker) will indirectly
 * alter effective public referral link availability through existing safeguards.
 */
export async function analyzeIndirectCommercialImpact(
  db: YmgAsyncDb,
  params: {
    brokerId: number | null;
    jurisdictionId: number | null;
    targetTable: string;
    targetField: string;
    proposedValue: unknown;
    isCommercialChange: boolean;
  }
): Promise<IndirectCommercialImpactDisclosure> {
  const empty: IndirectCommercialImpactDisclosure = {
    hasIndirectImpact: false,
    brokerId: params.brokerId,
    brokerName: '',
    affectedJurisdictions: [],
    affectedLinkIds: [],
    disclosure: '',
  };

  if (params.isCommercialChange || !params.brokerId) {
    return empty;
  }

  const broker = await db.get<{
    id: number;
    name: string;
    publication_status: string;
    official_website: string;
  }>('SELECT id, name, publication_status, official_website FROM brokers WHERE id = ?', params.brokerId);
  if (!broker) return empty;

  const links = await db.all<{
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
  }>(
    `SELECT rl.id, rl.referral_code, rl.destination_url, rl.link_enabled,
            rl.effective_date as link_effective_date, rl.expiry_date as link_expiry_date,
            rl.jurisdiction_id, rl.customer_category,
            ap.agreement_status, ap.effective_date as prog_effective_date,
            ap.expiry_date as prog_expiry_date, fp.slug as product_slug
     FROM referral_links rl
     JOIN affiliate_programmes ap ON ap.id = rl.programme_id
     JOIN financial_products fp ON fp.id = rl.product_id
     WHERE rl.broker_id = ? AND rl.customer_category = 'retail'`,
    params.brokerId
  );

  // Only enabled links can change effective public availability indirectly
  const enabledLinkIds = links.filter((l) => l.link_enabled === 1).map((l) => l.id);
  if (enabledLinkIds.length === 0) return { ...empty, brokerName: broker.name };

  const affectsEligibility =
    params.targetTable === 'broker_jurisdiction_eligibility' &&
    ['eligibility_status', 'affiliate_promotion_status', 'commercial_promotion_permitted', '__jurisdiction_upsert__'].includes(
      params.targetField
    );
  const affectsBrokerPub =
    params.targetTable === 'brokers' && params.targetField === 'publication_status';

  if (!affectsEligibility && !affectsBrokerPub) {
    return { ...empty, brokerName: broker.name };
  }

  const hasNewCols = await hasBjeGovernanceColumns(db);
  const targetJurisdictions = params.jurisdictionId
    ? await db.all<{ id: number; iso2: string; name: string; research_status: string }>(
        'SELECT id, iso2, name, research_status FROM jurisdictions WHERE id = ?',
        params.jurisdictionId
      )
    : await db.all<{ id: number; iso2: string; name: string; research_status: string }>(
        'SELECT id, iso2, name, research_status FROM jurisdictions ORDER BY name ASC'
      );

  const affectedJurisdictions: IndirectCommercialImpactDisclosure['affectedJurisdictions'] = [];

  for (const j of targetJurisdictions) {
    const bje = await db.get<{
      eligibility_status: string;
      products_available_json: string;
      commercial_promotion_permitted: number;
      affiliate_promotion_status?: string;
    }>(
      `SELECT eligibility_status, products_available_json, commercial_promotion_permitted
              ${hasNewCols ? ', affiliate_promotion_status' : ''}
       FROM broker_jurisdiction_eligibility
       WHERE broker_id = ? AND jurisdiction_id = ? AND customer_category = 'retail'
       LIMIT 1`,
      params.brokerId,
      j.id
    );

    const beforeClientStatus = (bje?.eligibility_status as ClientEligibilityStatus) || 'unverified';
    const beforeAffStatus: AffiliatePromotionStatus =
      bje?.affiliate_promotion_status === 'restricted'
        ? 'restricted'
        : bje?.affiliate_promotion_status === 'permitted' || bje?.commercial_promotion_permitted === 1
          ? 'permitted'
          : 'unknown';

    let afterClientStatus = beforeClientStatus;
    let afterAffStatus = beforeAffStatus;
    let afterBrokerPub = broker.publication_status;

    if (affectsBrokerPub) {
      afterBrokerPub = String(params.proposedValue || broker.publication_status);
    } else if (affectsEligibility && j.id === params.jurisdictionId) {
      if (params.targetField === 'eligibility_status') {
        afterClientStatus = String(params.proposedValue) as ClientEligibilityStatus;
      } else if (params.targetField === 'affiliate_promotion_status') {
        afterAffStatus = String(params.proposedValue) as AffiliatePromotionStatus;
      } else if (params.targetField === 'commercial_promotion_permitted') {
        afterAffStatus = Number(params.proposedValue) === 1 ? 'permitted' : 'unknown';
      } else if (params.targetField === '__jurisdiction_upsert__' && params.proposedValue && typeof params.proposedValue === 'object') {
        const pv = params.proposedValue as Record<string, unknown>;
        if (pv.eligibility_status) afterClientStatus = String(pv.eligibility_status) as ClientEligibilityStatus;
        if (pv.affiliate_promotion_status) afterAffStatus = String(pv.affiliate_promotion_status) as AffiliatePromotionStatus;
      }
    }

    const products = safeJsonParse<string[]>(bje?.products_available_json, []);

    const beforeEval = evaluateEffectiveJurisdictionReferral({
      brokerPublicationStatus: broker.publication_status,
      brokerOfficialWebsite: broker.official_website,
      jurisdictionName: j.name,
      jurisdictionResearchStatus: j.research_status,
      clientEligibilityStatus: beforeClientStatus,
      affiliatePromotionStatus: beforeAffStatus,
      productsAvailable: products,
      candidateLinks: links,
    });

    const afterEval = evaluateEffectiveJurisdictionReferral({
      brokerPublicationStatus: afterBrokerPub,
      brokerOfficialWebsite: broker.official_website,
      jurisdictionName: j.name,
      jurisdictionResearchStatus: j.research_status,
      clientEligibilityStatus: afterClientStatus,
      affiliatePromotionStatus: afterAffStatus,
      productsAvailable: products,
      candidateLinks: links,
    });

    if (beforeEval.availability !== afterEval.availability) {
      affectedJurisdictions.push({
        jurisdictionId: j.id,
        iso2: j.iso2,
        countryName: j.name,
        beforeAvailability: beforeEval.availability,
        afterAvailability: afterEval.availability,
        beforeReason: beforeEval.reasons[0] || beforeEval.label,
        afterReason: afterEval.reasons[0] || afterEval.label,
      });
    }
  }

  if (affectedJurisdictions.length === 0) {
    return { ...empty, brokerName: broker.name };
  }

  const countryList = affectedJurisdictions
    .slice(0, 5)
    .map((a) => `${a.countryName} (${a.iso2}): ${a.beforeAvailability} -> ${a.afterAvailability}`)
    .join('; ');
  const more =
    affectedJurisdictions.length > 5
      ? ` (+${affectedJurisdictions.length - 5} more jurisdiction(s))`
      : '';

  return {
    hasIndirectImpact: true,
    brokerId: broker.id,
    brokerName: broker.name,
    affectedJurisdictions,
    affectedLinkIds: enabledLinkIds,
    disclosure: `Applying this update will indirectly change effective public referral link availability for ${broker.name} across ${affectedJurisdictions.length} jurisdiction(s) (${countryList}${more}) affecting ${enabledLinkIds.length} active referral link(s). Explicit owner acknowledgement of this commercial impact is required before approval and application.`,
  };
}

async function writeChangeAudit(
  db: YmgAsyncDb,
  entry: {
    changeId: number | null;
    changeUid: string;
    proposalId: number | null;
    brokerId: number | null;
    jurisdictionId: number | null;
    action: string;
    originalValueJson: string;
    proposedValueJson: string;
    resultingValueJson?: string;
    supportingEvidence: string;
    officialSourceUrl: string;
    researchTimestamp: string;
    actor: GovernanceActor;
    decisionTimestamp?: string | null;
    applicationTimestamp?: string | null;
    applicationOutcome?: string;
    commercialImpactAuthorised?: boolean;
    commercialImpactSummary?: string;
    dependencyInfo?: Record<string, unknown>;
    conflictInfo?: Record<string, unknown>;
    notes?: string;
  }
) {
  await db.run(
    `INSERT INTO research_change_audit_log (
       change_id, change_uid, proposal_id, broker_id, jurisdiction_id,
       action, original_value_json, proposed_value_json, resulting_value_json,
       supporting_evidence, official_source_url, research_timestamp,
       actor_email, actor_role, decision_timestamp, application_timestamp,
       application_outcome, commercial_impact_authorised, commercial_impact_summary,
       dependency_info_json, conflict_info_json, notes
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    entry.changeId,
    entry.changeUid,
    entry.proposalId,
    entry.brokerId,
    entry.jurisdictionId,
    entry.action,
    entry.originalValueJson,
    entry.proposedValueJson,
    entry.resultingValueJson ?? 'null',
    entry.supportingEvidence,
    entry.officialSourceUrl,
    entry.researchTimestamp,
    entry.actor.email,
    entry.actor.role,
    entry.decisionTimestamp ?? null,
    entry.applicationTimestamp ?? null,
    entry.applicationOutcome ?? '',
    entry.commercialImpactAuthorised ? 1 : 0,
    entry.commercialImpactSummary ?? '',
    JSON.stringify(entry.dependencyInfo ?? {}),
    JSON.stringify(entry.conflictInfo ?? {}),
    entry.notes ?? ''
  );
}

export interface CreateProposalChangeInput {
  changeUid?: string;
  brokerId?: number | null;
  jurisdictionId?: number | null;
  targetTable: string;
  targetRecordId?: number | null;
  targetField: string;
  targetLookup?: Record<string, unknown>;
  expectedCurrentValue?: unknown;
  proposedValue: unknown;
  supportingEvidence: string;
  officialSourceUrl?: string;
  observationDate: string;
  reason: string;
  changeCategory?: string;
  riskClassification?: RiskClassification;
  publicImpactSummary?: string;
  commercialImpactSummary?: string;
  dependencyGroupKey?: string;
  dependencyExplanation?: string;
  dependsOnChangeUids?: string[];
}

export interface CreateProposalInput {
  brokerId?: number | null;
  jurisdictionId?: number | null;
  reviewTaskId?: number | null;
  title: string;
  summary?: string;
  sourceOrigin?: 'manual' | 'assisted_research' | 'monitoring' | 'event_driven';
  changes: CreateProposalChangeInput[];
}

export async function createResearchProposal(
  db: YmgAsyncDb,
  input: CreateProposalInput,
  actor: GovernanceActor
): Promise<ResearchProposalRecord> {
  if (!input.title || input.title.trim().length < 3) {
    throw new GovernanceError(400, 'INVALID_TITLE', 'Proposal title must be at least 3 characters.');
  }
  if (!Array.isArray(input.changes) || input.changes.length === 0) {
    throw new GovernanceError(400, 'EMPTY_CHANGES', 'Proposal must contain at least one granular proposed change.');
  }

  const proposalCode = randomShortUid('PROP').toUpperCase();
  const insProp = await db.run(
    `INSERT INTO research_proposals (
       proposal_code, broker_id, jurisdiction_id, review_task_id,
       title, summary, source_origin, status, created_by_email, created_by_role
     ) VALUES (?, ?, ?, ?, ?, ?, ?, 'open', ?, ?)`,
    proposalCode,
    input.brokerId ?? null,
    input.jurisdictionId ?? null,
    input.reviewTaskId ?? null,
    input.title.trim(),
    (input.summary || '').trim(),
    input.sourceOrigin || 'manual',
    actor.email,
    actor.role
  );
  const proposalId = insProp.lastInsertRowid;

  for (const ch of input.changes) {
    const allowedFields = ALLOWED_CHANGE_TARGETS[ch.targetTable];
    if (!allowedFields || !allowedFields.has(ch.targetField)) {
      throw new GovernanceError(
        400,
        'DISALLOWED_TARGET',
        `Target '${ch.targetTable}.${ch.targetField}' is not in the allowlisted authoritative change schema.`
      );
    }

    const obsDate = normalizeIsoDate(ch.observationDate);
    if (!obsDate) {
      throw new GovernanceError(400, 'INVALID_OBSERVATION_DATE', 'Valid YYYY-MM-DD observation date is required.');
    }
    if (!ch.supportingEvidence || ch.supportingEvidence.trim().length < 5) {
      throw new GovernanceError(400, 'MISSING_EVIDENCE', 'Supporting evidence description is required.');
    }
    if (!ch.reason || ch.reason.trim().length < 3) {
      throw new GovernanceError(400, 'MISSING_REASON', 'Reason for proposed change is required.');
    }

    const brokerId = ch.brokerId ?? input.brokerId ?? null;
    const jurisdictionId = ch.jurisdictionId ?? input.jurisdictionId ?? null;
    const targetLookup: Record<string, unknown> = { ...(ch.targetLookup || {}) };
    if (ch.targetTable === 'broker_jurisdiction_eligibility') {
      if (brokerId && !targetLookup.broker_id) targetLookup.broker_id = brokerId;
      if (jurisdictionId && !targetLookup.jurisdiction_id) targetLookup.jurisdiction_id = jurisdictionId;
      if (!targetLookup.customer_category) targetLookup.customer_category = 'retail';
    }

    const live = await readLiveAuthoritativeValue(db, {
      targetTable: ch.targetTable,
      targetRecordId: ch.targetRecordId ?? null,
      targetField: ch.targetField,
      targetLookup,
    });

    const resolvedRecordId = ch.targetRecordId ?? live.recordId;
    const currentSnapshot =
      ch.expectedCurrentValue !== undefined ? ch.expectedCurrentValue : live.value;

    // For evidence revalidation, preserve factual value and only propose updated observationDate
    let normalizedProposed = ch.proposedValue;
    if (ch.targetField === '__revalidation__') {
      if (ch.targetTable === 'evidence_records') {
        const curObj = (live.value && typeof live.value === 'object'
          ? (live.value as Record<string, unknown>)
          : {}) as Record<string, unknown>;
        normalizedProposed = {
          verified_fact: curObj.verified_fact ?? null,
          evidence_status: 'verified',
          verification_date: obsDate,
        };
      } else if (ch.targetTable === 'broker_jurisdiction_eligibility') {
        const curObj = (live.value && typeof live.value === 'object'
          ? (live.value as Record<string, unknown>)
          : {}) as Record<string, unknown>;
        normalizedProposed = {
          eligibility_status: curObj.eligibility_status ?? null,
          affiliate_promotion_status: curObj.affiliate_promotion_status ?? 'unknown',
          last_verified_at: obsDate,
        };
      }
    }

    const commercialFlag = isCommercialTarget(ch.targetTable, ch.targetField, ch.changeCategory);
    const indirectImpact = await analyzeIndirectCommercialImpact(db, {
      brokerId,
      jurisdictionId,
      targetTable: ch.targetTable,
      targetField: ch.targetField,
      proposedValue: normalizedProposed,
      isCommercialChange: commercialFlag,
    });

    const dependsOn = Array.isArray(ch.dependsOnChangeUids)
      ? ch.dependsOnChangeUids.map((s) => String(s).trim()).filter(Boolean)
      : [];
    const dependencyGroupKey = (ch.dependencyGroupKey || '').trim();
    const changeUid = (ch.changeUid || randomShortUid('CHG')).trim();

    const payloadHash = await computeChangePayloadHash({
      targetTable: ch.targetTable,
      targetRecordId: resolvedRecordId,
      targetField: ch.targetField,
      targetLookup,
      proposedValue: normalizedProposed,
      observationDate: obsDate,
      dependencyGroupKey,
      dependsOnChangeUids: dependsOn,
    });

    const commercialImpactSummary =
      (ch.commercialImpactSummary || '').trim() ||
      (commercialFlag
        ? 'Direct commercial activation, deactivation, or affiliate link change — requires separate explicit owner commercial authorisation.'
        : indirectImpact.hasIndirectImpact
          ? indirectImpact.disclosure
          : 'No direct commercial setting change.');

    const publicImpactSummary =
      (ch.publicImpactSummary || '').trim() ||
      (commercialFlag
        ? 'Directly alters public website partner link availability once explicitly authorised and applied.'
        : ch.targetField === '__revalidation__'
          ? 'Updates public last-verified date only; preserves existing factual research content.'
          : `Updates authoritative ${ch.targetTable}.${ch.targetField} reflected on both Admin Portal and public website.`);

    const insChange = await db.run(
      `INSERT INTO research_proposal_changes (
         change_uid, proposal_id, broker_id, jurisdiction_id,
         target_table, target_record_id, target_field, target_lookup_json,
         current_value_json, proposed_value_json,
         supporting_evidence, official_source_url, observation_date, reason,
         change_category, risk_classification, is_commercial_change,
         public_impact_summary, commercial_impact_summary, indirect_commercial_impact_json,
         dependency_group_key, dependency_explanation, depends_on_change_uids_json,
         payload_hash, approval_state
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'awaiting_owner_approval')`,
      changeUid,
      proposalId,
      brokerId,
      jurisdictionId,
      ch.targetTable,
      resolvedRecordId,
      ch.targetField,
      JSON.stringify(targetLookup),
      stableJson(currentSnapshot),
      stableJson(normalizedProposed),
      ch.supportingEvidence.trim(),
      (ch.officialSourceUrl || '').trim(),
      obsDate,
      ch.reason.trim(),
      ch.changeCategory || (commercialFlag ? 'commercial_activation' : 'other_broker_jurisdiction_eligibility'),
      ch.riskClassification || (commercialFlag || indirectImpact.hasIndirectImpact ? 'high' : 'medium'),
      commercialFlag ? 1 : 0,
      publicImpactSummary,
      commercialImpactSummary,
      JSON.stringify(indirectImpact),
      dependencyGroupKey,
      (ch.dependencyExplanation || '').trim(),
      JSON.stringify(dependsOn),
      payloadHash
    );

    await writeChangeAudit(db, {
      changeId: insChange.lastInsertRowid,
      changeUid,
      proposalId,
      brokerId,
      jurisdictionId,
      action: 'proposal_change_created',
      originalValueJson: stableJson(currentSnapshot),
      proposedValueJson: stableJson(normalizedProposed),
      supportingEvidence: ch.supportingEvidence.trim(),
      officialSourceUrl: (ch.officialSourceUrl || '').trim(),
      researchTimestamp: obsDate,
      actor,
      commercialImpactSummary,
      dependencyInfo: { dependencyGroupKey, dependsOn },
      notes: ch.reason.trim(),
    });
  }

  if (input.reviewTaskId) {
    await db.run(
      `UPDATE evidence_review_tasks
       SET workflow_status = 'awaiting_owner_approval', updated_at = datetime('now')
       WHERE id = ?`,
      input.reviewTaskId
    );
  }

  const created = await getResearchProposalById(db, proposalId);
  if (!created) {
    throw new GovernanceError(500, 'PROPOSAL_LOAD_FAILED', 'Proposal created but could not be loaded.');
  }
  return created;
}

export async function getResearchProposalById(
  db: YmgAsyncDb,
  proposalId: number
): Promise<ResearchProposalRecord | null> {
  const proposal = await db.get<ResearchProposalRecord>(
    `SELECT rp.*, b.name as broker_name, b.slug as broker_slug, j.name as jurisdiction_name
     FROM research_proposals rp
     LEFT JOIN brokers b ON b.id = rp.broker_id
     LEFT JOIN jurisdictions j ON j.id = rp.jurisdiction_id
     WHERE rp.id = ?`,
    proposalId
  );
  if (!proposal) return null;

  const changes = await db.all<ResearchProposalChangeRecord>(
    `SELECT rpc.*, b.name as broker_name, b.slug as broker_slug,
            j.name as jurisdiction_name, j.iso2 as jurisdiction_iso2
     FROM research_proposal_changes rpc
     LEFT JOIN brokers b ON b.id = rpc.broker_id
     LEFT JOIN jurisdictions j ON j.id = rpc.jurisdiction_id
     WHERE rpc.proposal_id = ?
     ORDER BY rpc.is_commercial_change ASC, rpc.id ASC`,
    proposalId
  );

  return { ...proposal, changes };
}

export async function listResearchProposals(
  db: YmgAsyncDb,
  filters: { brokerId?: number | null; status?: string | null; approvalState?: string | null } = {}
): Promise<ResearchProposalRecord[]> {
  let sql = `
    SELECT rp.*, b.name as broker_name, b.slug as broker_slug, j.name as jurisdiction_name
    FROM research_proposals rp
    LEFT JOIN brokers b ON b.id = rp.broker_id
    LEFT JOIN jurisdictions j ON j.id = rp.jurisdiction_id
    WHERE 1=1
  `;
  const params: unknown[] = [];
  if (filters.brokerId) {
    sql += ' AND rp.broker_id = ?';
    params.push(filters.brokerId);
  }
  if (filters.status) {
    sql += ' AND rp.status = ?';
    params.push(filters.status);
  }
  sql += ' ORDER BY rp.updated_at DESC, rp.id DESC LIMIT 100';

  const proposals = await db.all<ResearchProposalRecord>(sql, ...params);
  if (proposals.length === 0) return [];

  const ids = proposals.map((p) => p.id);
  const placeholders = ids.map(() => '?').join(',');
  const allChanges = await db.all<ResearchProposalChangeRecord>(
    `SELECT rpc.*, b.name as broker_name, b.slug as broker_slug,
            j.name as jurisdiction_name, j.iso2 as jurisdiction_iso2
     FROM research_proposal_changes rpc
     LEFT JOIN brokers b ON b.id = rpc.broker_id
     LEFT JOIN jurisdictions j ON j.id = rpc.jurisdiction_id
     WHERE rpc.proposal_id IN (${placeholders})
     ORDER BY rpc.is_commercial_change ASC, rpc.id ASC`,
    ...ids
  );

  const byProp = new Map<number, ResearchProposalChangeRecord[]>();
  for (const ch of allChanges) {
    if (filters.approvalState && ch.approval_state !== filters.approvalState) continue;
    const list = byProp.get(ch.proposal_id) || [];
    list.push(ch);
    byProp.set(ch.proposal_id, list);
  }

  return proposals
    .map((p) => ({ ...p, changes: byProp.get(p.id) || [] }))
    .filter((p) => !filters.approvalState || (p.changes && p.changes.length > 0));
}

async function refreshProposalContainerStatus(db: YmgAsyncDb, proposalId: number) {
  const changes = await db.all<{ approval_state: ProposalChangeApprovalState }>(
    'SELECT approval_state FROM research_proposal_changes WHERE proposal_id = ?',
    proposalId
  );
  if (changes.length === 0) return;

  const terminal = new Set<ProposalChangeApprovalState>(['applied', 'rejected']);
  const allTerminal = changes.every((c) => terminal.has(c.approval_state));
  const anyDecided = changes.some((c) => c.approval_state !== 'awaiting_owner_approval');

  const nextStatus = allTerminal
    ? 'completed'
    : anyDecided
      ? 'partially_resolved'
      : 'open';

  await db.run(
    `UPDATE research_proposals SET status = ?, updated_at = datetime('now') WHERE id = ?`,
    nextStatus,
    proposalId
  );
}

/**
 * Edits a proposed change before application.
 * If the change was previously approved, modifying its proposed value, observation date,
 * or dependencies AUTOMATICALLY invalidates approval and requires renewed owner approval!
 */
export async function updateResearchProposalChange(
  db: YmgAsyncDb,
  proposalId: number,
  changeUid: string,
  patch: {
    proposedValue?: unknown;
    supportingEvidence?: string;
    officialSourceUrl?: string;
    observationDate?: string;
    reason?: string;
    dependencyGroupKey?: string;
    dependsOnChangeUids?: string[];
  },
  actor: GovernanceActor
): Promise<ResearchProposalChangeRecord> {
  const existing = await db.get<ResearchProposalChangeRecord>(
    'SELECT * FROM research_proposal_changes WHERE proposal_id = ? AND change_uid = ?',
    proposalId,
    changeUid
  );
  if (!existing) {
    throw new GovernanceError(404, 'CHANGE_NOT_FOUND', `Proposed change '${changeUid}' not found.`);
  }
  if (existing.approval_state === 'applied') {
    throw new GovernanceError(409, 'ALREADY_APPLIED', 'Applied changes are immutable and cannot be edited.');
  }

  const nextProposed =
    patch.proposedValue !== undefined
      ? patch.proposedValue
      : safeJsonParse(existing.proposed_value_json, null);
  const nextObsDate = patch.observationDate
    ? normalizeIsoDate(patch.observationDate)
    : existing.observation_date;
  if (!nextObsDate) {
    throw new GovernanceError(400, 'INVALID_OBSERVATION_DATE', 'Valid YYYY-MM-DD observation date is required.');
  }

  const nextDepGroup =
    patch.dependencyGroupKey !== undefined
      ? patch.dependencyGroupKey.trim()
      : existing.dependency_group_key;
  const nextDependsOn =
    patch.dependsOnChangeUids !== undefined
      ? patch.dependsOnChangeUids.map((s) => String(s).trim()).filter(Boolean)
      : safeJsonParse<string[]>(existing.depends_on_change_uids_json, []);
  const targetLookup = safeJsonParse<Record<string, unknown>>(existing.target_lookup_json, {});

  const nextHash = await computeChangePayloadHash({
    targetTable: existing.target_table,
    targetRecordId: existing.target_record_id,
    targetField: existing.target_field,
    targetLookup,
    proposedValue: nextProposed,
    observationDate: nextObsDate,
    dependencyGroupKey: nextDepGroup,
    dependsOnChangeUids: nextDependsOn,
  });

  const payloadChanged = nextHash !== existing.payload_hash;
  const wasApproved = existing.approval_state === 'approved';
  const nextState: ProposalChangeApprovalState =
    payloadChanged || wasApproved ? 'awaiting_owner_approval' : existing.approval_state;

  const indirectImpact = await analyzeIndirectCommercialImpact(db, {
    brokerId: existing.broker_id,
    jurisdictionId: existing.jurisdiction_id,
    targetTable: existing.target_table,
    targetField: existing.target_field,
    proposedValue: nextProposed,
    isCommercialChange: existing.is_commercial_change === 1,
  });

  await db.run(
    `UPDATE research_proposal_changes
     SET proposed_value_json = ?,
         supporting_evidence = ?,
         official_source_url = ?,
         observation_date = ?,
         reason = ?,
         dependency_group_key = ?,
         depends_on_change_uids_json = ?,
         indirect_commercial_impact_json = ?,
         payload_hash = ?,
         approval_state = ?,
         approved_payload_hash = ?,
         commercial_auth_explicit = ?,
         commercial_impact_acknowledged = ?,
         updated_at = datetime('now')
     WHERE id = ?`,
    stableJson(nextProposed),
    patch.supportingEvidence !== undefined ? patch.supportingEvidence.trim() : existing.supporting_evidence,
    patch.officialSourceUrl !== undefined ? patch.officialSourceUrl.trim() : existing.official_source_url,
    nextObsDate,
    patch.reason !== undefined ? patch.reason.trim() : existing.reason,
    nextDepGroup,
    JSON.stringify(nextDependsOn),
    JSON.stringify(indirectImpact),
    nextHash,
    nextState,
    payloadChanged || wasApproved ? '' : existing.approved_payload_hash,
    payloadChanged || wasApproved ? 0 : existing.commercial_auth_explicit,
    payloadChanged || wasApproved ? 0 : existing.commercial_impact_acknowledged,
    existing.id
  );

  await writeChangeAudit(db, {
    changeId: existing.id,
    changeUid: existing.change_uid,
    proposalId,
    brokerId: existing.broker_id,
    jurisdictionId: existing.jurisdiction_id,
    action: wasApproved ? 'modified_reapproval_required' : 'proposal_change_edited',
    originalValueJson: existing.current_value_json,
    proposedValueJson: stableJson(nextProposed),
    supportingEvidence: patch.supportingEvidence ?? existing.supporting_evidence,
    officialSourceUrl: patch.officialSourceUrl ?? existing.official_source_url,
    researchTimestamp: nextObsDate,
    actor,
    notes: wasApproved
      ? 'Approved proposal change was modified; prior approval invalidated and renewed owner approval required.'
      : 'Proposed change updated before approval.',
  });

  await refreshProposalContainerStatus(db, proposalId);

  const updated = await db.get<ResearchProposalChangeRecord>(
    'SELECT * FROM research_proposal_changes WHERE id = ?',
    existing.id
  );
  return updated!;
}

export interface ProposalDecisionInput {
  action: 'approve' | 'reject' | 'defer' | 'request_research';
  changeUids: string[];
  mode?: 'individual' | 'research_batch' | 'commercial_explicit';
  commercialAuthorisationConfirmed?: boolean;
  commercialImpactAcknowledged?: boolean;
  notes?: string;
}

/**
 * Records granular owner approval, rejection, deferral, or further-research requests.
 * Enforces:
 * 1. Owner (`super_admin`) role for approve/reject/defer.
 * 2. Commercial activation/deactivation/link changes CANNOT be approved in a general research batch.
 * 3. Indirect commercial impact requires explicit owner acknowledgement before approval.
 * 4. Approval binds cryptographically to exact `payload_hash`.
 * 5. Unselected changes remain completely untouched.
 */
export async function decideProposalChanges(
  db: YmgAsyncDb,
  proposalId: number,
  input: ProposalDecisionInput,
  actor: GovernanceActor
): Promise<{
  proposalId: number;
  action: string;
  updatedChangeUids: string[];
  changes: ResearchProposalChangeRecord[];
}> {
  if (!Array.isArray(input.changeUids) || input.changeUids.length === 0) {
    throw new GovernanceError(400, 'NO_CHANGES_SELECTED', 'Select at least one proposed change.');
  }

  // Server-side RBAC enforcement
  if (input.action === 'request_research') {
    if (!['super_admin', 'compliance', 'researcher', 'commercial'].includes(actor.role)) {
      throw new GovernanceError(403, 'FORBIDDEN', 'Insufficient role to request further research.');
    }
  } else {
    if (actor.role !== 'super_admin') {
      throw new GovernanceError(
        403,
        'OWNER_APPROVAL_REQUIRED',
        'Explicit owner (super_admin) authorisation is required to approve, reject, or defer proposed authoritative changes.'
      );
    }
  }

  const uniqueUids = Array.from(new Set(input.changeUids.map((u) => u.trim()).filter(Boolean)));
  const placeholders = uniqueUids.map(() => '?').join(',');
  const selected = await db.all<ResearchProposalChangeRecord>(
    `SELECT * FROM research_proposal_changes
     WHERE proposal_id = ? AND change_uid IN (${placeholders})`,
    proposalId,
    ...uniqueUids
  );

  if (selected.length !== uniqueUids.length) {
    const found = new Set(selected.map((c) => c.change_uid));
    const missing = uniqueUids.filter((u) => !found.has(u));
    throw new GovernanceError(
      404,
      'CHANGES_NOT_FOUND',
      `Some selected change identifiers were not found in proposal #${proposalId}: ${missing.join(', ')}`
    );
  }

  // Block mutating already-applied changes
  const alreadyApplied = selected.filter((c) => c.approval_state === 'applied');
  if (alreadyApplied.length > 0) {
    throw new GovernanceError(
      409,
      'CHANGE_ALREADY_APPLIED',
      `Cannot change approval decision on already-applied item(s): ${alreadyApplied.map((c) => c.change_uid).join(', ')}`
    );
  }

  // Separate Commercial Authorisation enforcement on Approve
  if (input.action === 'approve') {
    const commercialItems = selected.filter((c) => c.is_commercial_change === 1);
    const nonCommercialItems = selected.filter((c) => c.is_commercial_change === 0);

    if (commercialItems.length > 0) {
      if (input.mode === 'research_batch' || nonCommercialItems.length > 0) {
        throw new GovernanceError(
          403,
          'COMMERCIAL_SEPARATION_REQUIRED',
          'Commercial activation, deactivation, and affiliate link changes cannot be included in general research batch approval. Authorise commercial changes separately with explicit commercial confirmation.',
          { commercialChangeUids: commercialItems.map((c) => c.change_uid) }
        );
      }
      if (!input.commercialAuthorisationConfirmed) {
        throw new GovernanceError(
          403,
          'EXPLICIT_COMMERCIAL_AUTH_REQUIRED',
          'Explicit owner commercial authorisation (commercialAuthorisationConfirmed: true) is required to approve commercial activation or link changes.',
          { commercialChangeUids: commercialItems.map((c) => c.change_uid) }
        );
      }
    }

    // Disclose and require acknowledgement for any indirect commercial impact
    const indirectItems = nonCommercialItems
      .map((c) => ({
        change: c,
        impact: safeJsonParse<IndirectCommercialImpactDisclosure>(
          c.indirect_commercial_impact_json,
          { hasIndirectImpact: false, brokerId: c.broker_id, brokerName: '', affectedJurisdictions: [], affectedLinkIds: [], disclosure: '' }
        ),
      }))
      .filter((x) => x.impact.hasIndirectImpact);

    if (indirectItems.length > 0 && !input.commercialImpactAcknowledged) {
      throw new GovernanceError(
        422,
        'INDIRECT_COMMERCIAL_IMPACT_ACK_REQUIRED',
        'One or more selected research changes indirectly affect public referral link availability. Review the disclosed affected brokers/jurisdictions/links and provide explicit commercialImpactAcknowledged: true before approving.',
        {
          indirectImpacts: indirectItems.map((x) => ({
            changeUid: x.change.change_uid,
            ...x.impact,
          })),
        }
      );
    }
  }

  const nowIso = new Date().toISOString();
  const nextState: ProposalChangeApprovalState =
    input.action === 'approve'
      ? 'approved'
      : input.action === 'reject'
        ? 'rejected'
        : input.action === 'defer'
          ? 'deferred'
          : 'research_required';

  const auditAction =
    input.action === 'approve'
      ? 'approved'
      : input.action === 'reject'
        ? 'rejected'
        : input.action === 'defer'
          ? 'deferred'
          : 'research_requested';

  for (const ch of selected) {
    const indirect = safeJsonParse<IndirectCommercialImpactDisclosure>(
      ch.indirect_commercial_impact_json,
      { hasIndirectImpact: false, brokerId: ch.broker_id, brokerName: '', affectedJurisdictions: [], affectedLinkIds: [], disclosure: '' }
    );
    const commercialExplicit =
      input.action === 'approve' && ch.is_commercial_change === 1 && Boolean(input.commercialAuthorisationConfirmed);
    const indirectAck =
      input.action === 'approve' && indirect.hasIndirectImpact && Boolean(input.commercialImpactAcknowledged);

    await db.run(
      `UPDATE research_proposal_changes
       SET approval_state = ?,
           approved_payload_hash = ?,
           commercial_auth_explicit = ?,
           commercial_impact_acknowledged = ?,
           decision_by_email = ?,
           decision_by_role = ?,
           decision_at = ?,
           decision_notes = ?,
           updated_at = datetime('now')
       WHERE id = ?`,
      nextState,
      input.action === 'approve' ? ch.payload_hash : '',
      commercialExplicit ? 1 : 0,
      indirectAck ? 1 : 0,
      actor.email,
      actor.role,
      nowIso,
      (input.notes || '').trim(),
      ch.id
    );

    await writeChangeAudit(db, {
      changeId: ch.id,
      changeUid: ch.change_uid,
      proposalId,
      brokerId: ch.broker_id,
      jurisdictionId: ch.jurisdiction_id,
      action: auditAction,
      originalValueJson: ch.current_value_json,
      proposedValueJson: ch.proposed_value_json,
      supportingEvidence: ch.supporting_evidence,
      officialSourceUrl: ch.official_source_url,
      researchTimestamp: ch.observation_date,
      actor,
      decisionTimestamp: nowIso,
      commercialImpactAuthorised: commercialExplicit || indirectAck,
      commercialImpactSummary: ch.commercial_impact_summary,
      dependencyInfo: {
        dependencyGroupKey: ch.dependency_group_key,
        dependsOn: safeJsonParse<string[]>(ch.depends_on_change_uids_json, []),
      },
      notes: (input.notes || '').trim(),
    });
  }

  await refreshProposalContainerStatus(db, proposalId);

  const updated = await db.all<ResearchProposalChangeRecord>(
    `SELECT * FROM research_proposal_changes WHERE proposal_id = ? AND change_uid IN (${placeholders})`,
    proposalId,
    ...uniqueUids
  );

  return {
    proposalId,
    action: input.action,
    updatedChangeUids: uniqueUids,
    changes: updated,
  };
}

/**
 * Applies a single allowlisted change to the authoritative database table.
 * NEVER uses dynamic SQL column names — every target table + field is explicitly dispatched.
 */
async function executeAllowlistedAuthoritativeWrite(
  db: YmgAsyncDb,
  ch: ResearchProposalChangeRecord,
  proposedValue: unknown,
  targetLookup: Record<string, unknown>
): Promise<{ appliedRecordId: number | null }> {
  const { target_table: table, target_record_id: recordId, target_field: field } = ch;

  switch (table) {
    case 'brokers': {
      if (!recordId) throw new Error('Missing broker record ID.');
      if (field === 'headquarters') {
        await db.run("UPDATE brokers SET headquarters = ?, updated_at = datetime('now') WHERE id = ?", String(proposedValue ?? ''), recordId);
      } else if (field === 'official_website') {
        await db.run("UPDATE brokers SET official_website = ?, updated_at = datetime('now') WHERE id = ?", String(proposedValue ?? ''), recordId);
      } else if (field === 'overview') {
        await db.run("UPDATE brokers SET overview = ?, updated_at = datetime('now') WHERE id = ?", String(proposedValue ?? ''), recordId);
      } else if (field === 'info_limitations') {
        await db.run("UPDATE brokers SET info_limitations = ?, updated_at = datetime('now') WHERE id = ?", String(proposedValue ?? ''), recordId);
      } else if (field === 'admission_status') {
        await db.run("UPDATE brokers SET admission_status = ?, updated_at = datetime('now') WHERE id = ?", String(proposedValue), recordId);
      } else if (field === 'publication_status') {
        await db.run("UPDATE brokers SET publication_status = ?, updated_at = datetime('now') WHERE id = ?", String(proposedValue), recordId);
      } else if (field === 'verification_date') {
        await db.run("UPDATE brokers SET verification_date = ?, updated_at = datetime('now') WHERE id = ?", String(proposedValue), recordId);
      } else {
        throw new Error(`Unsupported brokers field '${field}'.`);
      }
      return { appliedRecordId: recordId };
    }

    case 'legal_entities': {
      if (!recordId) throw new Error('Missing legal_entity record ID.');
      if (field === 'legal_name') {
        await db.run("UPDATE legal_entities SET legal_name = ?, updated_at = datetime('now') WHERE id = ?", String(proposedValue ?? ''), recordId);
      } else if (field === 'registration_number') {
        await db.run("UPDATE legal_entities SET registration_number = ?, updated_at = datetime('now') WHERE id = ?", String(proposedValue ?? ''), recordId);
      } else if (field === 'registered_address') {
        await db.run("UPDATE legal_entities SET registered_address = ?, updated_at = datetime('now') WHERE id = ?", String(proposedValue ?? ''), recordId);
      } else if (field === 'verification_status') {
        await db.run("UPDATE legal_entities SET verification_status = ?, updated_at = datetime('now') WHERE id = ?", String(proposedValue), recordId);
      } else if (field === 'negative_balance_protection') {
        await db.run("UPDATE legal_entities SET negative_balance_protection = ?, updated_at = datetime('now') WHERE id = ?", String(proposedValue ?? ''), recordId);
      } else if (field === 'client_fund_segregation') {
        await db.run("UPDATE legal_entities SET client_fund_segregation = ?, updated_at = datetime('now') WHERE id = ?", String(proposedValue ?? ''), recordId);
      } else if (field === 'compensation_scheme') {
        await db.run("UPDATE legal_entities SET compensation_scheme = ?, updated_at = datetime('now') WHERE id = ?", String(proposedValue ?? ''), recordId);
      } else if (field === 'max_retail_leverage') {
        await db.run("UPDATE legal_entities SET max_retail_leverage = ?, updated_at = datetime('now') WHERE id = ?", String(proposedValue ?? ''), recordId);
      } else if (field === 'notes') {
        await db.run("UPDATE legal_entities SET notes = ?, updated_at = datetime('now') WHERE id = ?", String(proposedValue ?? ''), recordId);
      } else if (field === 'last_verified_at') {
        await db.run("UPDATE legal_entities SET last_verified_at = ?, updated_at = datetime('now') WHERE id = ?", String(proposedValue), recordId);
      } else {
        throw new Error(`Unsupported legal_entities field '${field}'.`);
      }
      return { appliedRecordId: recordId };
    }

    case 'regulatory_licences': {
      if (!recordId) throw new Error('Missing regulatory_licence record ID.');
      if (field === 'licence_number') {
        await db.run('UPDATE regulatory_licences SET licence_number = ? WHERE id = ?', String(proposedValue ?? ''), recordId);
      } else if (field === 'licence_type') {
        await db.run('UPDATE regulatory_licences SET licence_type = ? WHERE id = ?', String(proposedValue ?? ''), recordId);
      } else if (field === 'status') {
        await db.run('UPDATE regulatory_licences SET status = ? WHERE id = ?', String(proposedValue), recordId);
      } else if (field === 'register_entry_url') {
        await db.run('UPDATE regulatory_licences SET register_entry_url = ? WHERE id = ?', String(proposedValue ?? ''), recordId);
      } else if (field === 'verified_at') {
        await db.run('UPDATE regulatory_licences SET verified_at = ? WHERE id = ?', String(proposedValue), recordId);
      } else if (field === 'expires_at') {
        await db.run('UPDATE regulatory_licences SET expires_at = ? WHERE id = ?', proposedValue ? String(proposedValue) : null, recordId);
      } else {
        throw new Error(`Unsupported regulatory_licences field '${field}'.`);
      }
      return { appliedRecordId: recordId };
    }

    case 'broker_jurisdiction_eligibility': {
      const hasNewCols = await hasBjeGovernanceColumns(db);
      if (field === '__jurisdiction_upsert__') {
        const pv = (proposedValue && typeof proposedValue === 'object'
          ? (proposedValue as Record<string, unknown>)
          : {}) as Record<string, unknown>;
        const bId = Number(targetLookup.broker_id ?? ch.broker_id);
        const jId = Number(targetLookup.jurisdiction_id ?? ch.jurisdiction_id);
        const cat = String(targetLookup.customer_category || 'retail');
        if (!bId || !jId) throw new Error('Missing broker_id or jurisdiction_id for jurisdiction eligibility upsert.');

        const existing = recordId
          ? await db.get<{ id: number }>('SELECT id FROM broker_jurisdiction_eligibility WHERE id = ?', recordId)
          : await db.get<{ id: number }>(
              'SELECT id FROM broker_jurisdiction_eligibility WHERE broker_id = ? AND jurisdiction_id = ? AND customer_category = ?',
              bId,
              jId,
              cat
            );

        const eligStatus = String(pv.eligibility_status || 'unverified');
        const affStatus = String(pv.affiliate_promotion_status || 'unknown');
        const commPermitted =
          pv.commercial_promotion_permitted !== undefined
            ? Number(pv.commercial_promotion_permitted)
            : affStatus === 'permitted'
              ? 1
              : 0;
        const productsJson =
          typeof pv.products_available_json === 'string'
            ? pv.products_available_json
            : Array.isArray(pv.products_available_json)
              ? JSON.stringify(pv.products_available_json)
              : '[]';
        const verifiedAt = pv.last_verified_at !== undefined ? (pv.last_verified_at ? String(pv.last_verified_at) : null) : ch.observation_date;

        if (existing) {
          if (hasNewCols) {
            await db.run(
              `UPDATE broker_jurisdiction_eligibility
               SET legal_entity_id = ?, eligibility_status = ?, products_available_json = ?,
                   leverage_cap = ?, explanation = ?, commercial_promotion_permitted = ?,
                   affiliate_promotion_status = ?, cpa_tier_summary = ?,
                   commercial_restrictions_note = ?, last_verified_at = ?
               WHERE id = ?`,
              pv.legal_entity_id !== undefined ? (pv.legal_entity_id ? Number(pv.legal_entity_id) : null) : null,
              eligStatus,
              productsJson,
              String(pv.leverage_cap ?? 'Not verified'),
              String(pv.explanation ?? ''),
              commPermitted,
              affStatus,
              String(pv.cpa_tier_summary ?? ''),
              String(pv.commercial_restrictions_note ?? ''),
              verifiedAt,
              existing.id
            );
          } else {
            await db.run(
              `UPDATE broker_jurisdiction_eligibility
               SET legal_entity_id = ?, eligibility_status = ?, products_available_json = ?,
                   leverage_cap = ?, explanation = ?, commercial_promotion_permitted = ?, last_verified_at = ?
               WHERE id = ?`,
              pv.legal_entity_id !== undefined ? (pv.legal_entity_id ? Number(pv.legal_entity_id) : null) : null,
              eligStatus,
              productsJson,
              String(pv.leverage_cap ?? 'Not verified'),
              String(pv.explanation ?? ''),
              commPermitted,
              verifiedAt,
              existing.id
            );
          }
          return { appliedRecordId: existing.id };
        } else {
          const ins = hasNewCols
            ? await db.run(
                `INSERT INTO broker_jurisdiction_eligibility (
                   broker_id, legal_entity_id, jurisdiction_id, customer_category,
                   eligibility_status, products_available_json, leverage_cap,
                   consumer_protection_summary, explanation, commercial_promotion_permitted,
                   affiliate_promotion_status, cpa_tier_summary, commercial_restrictions_note, last_verified_at
                 ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                bId,
                pv.legal_entity_id ? Number(pv.legal_entity_id) : null,
                jId,
                cat,
                eligStatus,
                productsJson,
                String(pv.leverage_cap ?? 'Not verified'),
                String(pv.consumer_protection_summary ?? ''),
                String(pv.explanation ?? ''),
                commPermitted,
                affStatus,
                String(pv.cpa_tier_summary ?? ''),
                String(pv.commercial_restrictions_note ?? ''),
                verifiedAt
              )
            : await db.run(
                `INSERT INTO broker_jurisdiction_eligibility (
                   broker_id, legal_entity_id, jurisdiction_id, customer_category,
                   eligibility_status, products_available_json, leverage_cap,
                   consumer_protection_summary, explanation, commercial_promotion_permitted, last_verified_at
                 ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                bId,
                pv.legal_entity_id ? Number(pv.legal_entity_id) : null,
                jId,
                cat,
                eligStatus,
                productsJson,
                String(pv.leverage_cap ?? 'Not verified'),
                String(pv.consumer_protection_summary ?? ''),
                String(pv.explanation ?? ''),
                commPermitted,
                verifiedAt
              );
          return { appliedRecordId: ins.lastInsertRowid };
        }
      }

      if (!recordId) throw new Error('Missing broker_jurisdiction_eligibility record ID.');
      if (field === '__revalidation__') {
        await db.run(
          'UPDATE broker_jurisdiction_eligibility SET last_verified_at = ? WHERE id = ?',
          ch.observation_date,
          recordId
        );
      } else if (field === 'legal_entity_id') {
        await db.run('UPDATE broker_jurisdiction_eligibility SET legal_entity_id = ? WHERE id = ?', proposedValue ? Number(proposedValue) : null, recordId);
      } else if (field === 'eligibility_status') {
        await db.run('UPDATE broker_jurisdiction_eligibility SET eligibility_status = ? WHERE id = ?', String(proposedValue), recordId);
      } else if (field === 'products_available_json') {
        const val = typeof proposedValue === 'string' ? proposedValue : JSON.stringify(proposedValue ?? []);
        await db.run('UPDATE broker_jurisdiction_eligibility SET products_available_json = ? WHERE id = ?', val, recordId);
      } else if (field === 'leverage_cap') {
        await db.run('UPDATE broker_jurisdiction_eligibility SET leverage_cap = ? WHERE id = ?', String(proposedValue ?? ''), recordId);
      } else if (field === 'consumer_protection_summary') {
        await db.run('UPDATE broker_jurisdiction_eligibility SET consumer_protection_summary = ? WHERE id = ?', String(proposedValue ?? ''), recordId);
      } else if (field === 'explanation') {
        await db.run('UPDATE broker_jurisdiction_eligibility SET explanation = ? WHERE id = ?', String(proposedValue ?? ''), recordId);
      } else if (field === 'commercial_promotion_permitted') {
        const flag = Number(proposedValue) === 1 ? 1 : 0;
        if (hasNewCols) {
          await db.run(
            'UPDATE broker_jurisdiction_eligibility SET commercial_promotion_permitted = ?, affiliate_promotion_status = ? WHERE id = ?',
            flag,
            flag === 1 ? 'permitted' : 'unknown',
            recordId
          );
        } else {
          await db.run('UPDATE broker_jurisdiction_eligibility SET commercial_promotion_permitted = ? WHERE id = ?', flag, recordId);
        }
      } else if (field === 'affiliate_promotion_status' && hasNewCols) {
        const status = String(proposedValue);
        await db.run(
          'UPDATE broker_jurisdiction_eligibility SET affiliate_promotion_status = ?, commercial_promotion_permitted = ? WHERE id = ?',
          status,
          status === 'permitted' ? 1 : 0,
          recordId
        );
      } else if (field === 'cpa_tier_summary' && hasNewCols) {
        await db.run('UPDATE broker_jurisdiction_eligibility SET cpa_tier_summary = ? WHERE id = ?', String(proposedValue ?? ''), recordId);
      } else if (field === 'commercial_restrictions_note' && hasNewCols) {
        await db.run('UPDATE broker_jurisdiction_eligibility SET commercial_restrictions_note = ? WHERE id = ?', String(proposedValue ?? ''), recordId);
      } else if (field === 'last_verified_at') {
        await db.run('UPDATE broker_jurisdiction_eligibility SET last_verified_at = ? WHERE id = ?', String(proposedValue), recordId);
      } else {
        throw new Error(`Unsupported broker_jurisdiction_eligibility field '${field}'.`);
      }
      return { appliedRecordId: recordId };
    }

    case 'evidence_records': {
      if (!recordId) throw new Error('Missing evidence_records ID.');
      if (field === '__revalidation__') {
        // Strictly preserve existing verified_fact; only advance verification_date to actual observation_date!
        await db.run(
          "UPDATE evidence_records SET verification_date = ?, evidence_status = 'verified' WHERE id = ?",
          ch.observation_date,
          recordId
        );
      } else if (field === 'verified_fact') {
        await db.run('UPDATE evidence_records SET verified_fact = ? WHERE id = ?', String(proposedValue ?? ''), recordId);
      } else if (field === 'source_url') {
        await db.run('UPDATE evidence_records SET source_url = ? WHERE id = ?', String(proposedValue ?? ''), recordId);
      } else if (field === 'source_organisation') {
        await db.run('UPDATE evidence_records SET source_organisation = ? WHERE id = ?', String(proposedValue ?? ''), recordId);
      } else if (field === 'evidence_status') {
        await db.run('UPDATE evidence_records SET evidence_status = ? WHERE id = ?', String(proposedValue), recordId);
      } else if (field === 'conflicting_notes') {
        await db.run('UPDATE evidence_records SET conflicting_notes = ? WHERE id = ?', String(proposedValue ?? ''), recordId);
      } else {
        throw new Error(`Unsupported evidence_records field '${field}'.`);
      }
      return { appliedRecordId: recordId };
    }

    case 'broker_affiliate_intelligence': {
      if (!recordId) throw new Error('Missing broker_affiliate_intelligence ID.');
      if (field === 'advertised_commission_summary') {
        await db.run("UPDATE broker_affiliate_intelligence SET advertised_commission_summary = ?, updated_at = datetime('now') WHERE id = ?", String(proposedValue ?? ''), recordId);
      } else if (field === 'promotional_restrictions') {
        await db.run("UPDATE broker_affiliate_intelligence SET promotional_restrictions = ?, updated_at = datetime('now') WHERE id = ?", String(proposedValue ?? ''), recordId);
      } else if (field === 'partner_countries_accepted') {
        await db.run("UPDATE broker_affiliate_intelligence SET partner_countries_accepted = ?, updated_at = datetime('now') WHERE id = ?", String(proposedValue ?? ''), recordId);
      } else if (field === 'referred_client_countries_accepted') {
        await db.run("UPDATE broker_affiliate_intelligence SET referred_client_countries_accepted = ?, updated_at = datetime('now') WHERE id = ?", String(proposedValue ?? ''), recordId);
      } else if (field === 'country_commission_differences') {
        await db.run("UPDATE broker_affiliate_intelligence SET country_commission_differences = ?, updated_at = datetime('now') WHERE id = ?", String(proposedValue ?? ''), recordId);
      } else if (field === 'last_researched_at') {
        await db.run("UPDATE broker_affiliate_intelligence SET last_researched_at = ?, updated_at = datetime('now') WHERE id = ?", String(proposedValue), recordId);
      } else {
        throw new Error(`Unsupported broker_affiliate_intelligence field '${field}'.`);
      }
      return { appliedRecordId: recordId };
    }

    case 'broker_partnerships': {
      if (!recordId) throw new Error('Missing broker_partnerships ID.');
      if (field === 'commercial_model') {
        await db.run("UPDATE broker_partnerships SET commercial_model = ?, updated_at = datetime('now') WHERE id = ?", String(proposedValue), recordId);
      } else if (field === 'negotiated_terms_summary') {
        await db.run("UPDATE broker_partnerships SET negotiated_terms_summary = ?, updated_at = datetime('now') WHERE id = ?", String(proposedValue ?? ''), recordId);
      } else if (field === 'notes') {
        await db.run("UPDATE broker_partnerships SET notes = ?, updated_at = datetime('now') WHERE id = ?", String(proposedValue ?? ''), recordId);
      } else if (field === 'external_affiliate_id') {
        await db.run("UPDATE broker_partnerships SET external_affiliate_id = ?, updated_at = datetime('now') WHERE id = ?", String(proposedValue ?? ''), recordId);
      } else if (field === 'owner_activation_authorised') {
        await db.run("UPDATE broker_partnerships SET owner_activation_authorised = ?, updated_at = datetime('now') WHERE id = ?", Number(proposedValue) === 1 ? 1 : 0, recordId);
      } else {
        throw new Error(`Unsupported broker_partnerships field '${field}'.`);
      }
      return { appliedRecordId: recordId };
    }

    case 'referral_links': {
      if (!recordId) throw new Error('Missing referral_links ID.');
      if (field === 'link_enabled') {
        await db.run("UPDATE referral_links SET link_enabled = ?, updated_at = datetime('now') WHERE id = ?", Number(proposedValue) === 1 ? 1 : 0, recordId);
      } else if (field === 'destination_url') {
        await db.run("UPDATE referral_links SET destination_url = ?, updated_at = datetime('now') WHERE id = ?", String(proposedValue ?? ''), recordId);
      } else if (field === '__commercial_activation__' || field === '__commercial_deactivation__') {
        const pv = (proposedValue && typeof proposedValue === 'object'
          ? (proposedValue as Record<string, unknown>)
          : {}) as Record<string, unknown>;
        const nextEnabled =
          pv.link_enabled !== undefined
            ? Number(pv.link_enabled) === 1
              ? 1
              : 0
            : field === '__commercial_activation__'
              ? 1
              : 0;
        if (pv.destination_url) {
          await db.run(
            "UPDATE referral_links SET link_enabled = ?, destination_url = ?, updated_at = datetime('now') WHERE id = ?",
            nextEnabled,
            String(pv.destination_url),
            recordId
          );
        } else {
          await db.run(
            "UPDATE referral_links SET link_enabled = ?, updated_at = datetime('now') WHERE id = ?",
            nextEnabled,
            recordId
          );
        }
      } else {
        throw new Error(`Unsupported referral_links field '${field}'.`);
      }
      return { appliedRecordId: recordId };
    }

    case 'affiliate_programmes': {
      if (!recordId) throw new Error('Missing affiliate_programmes ID.');
      if (field === 'agreement_status') {
        await db.run("UPDATE affiliate_programmes SET agreement_status = ?, updated_at = datetime('now') WHERE id = ?", String(proposedValue), recordId);
      } else if (field === 'campaign_enabled') {
        await db.run("UPDATE affiliate_programmes SET campaign_enabled = ?, updated_at = datetime('now') WHERE id = ?", Number(proposedValue) === 1 ? 1 : 0, recordId);
      } else if (field === 'affiliate_id') {
        await db.run("UPDATE affiliate_programmes SET affiliate_id = ?, updated_at = datetime('now') WHERE id = ?", String(proposedValue ?? ''), recordId);
      } else if (field === 'promotional_restrictions') {
        await db.run("UPDATE affiliate_programmes SET promotional_restrictions = ?, updated_at = datetime('now') WHERE id = ?", String(proposedValue ?? ''), recordId);
      } else {
        throw new Error(`Unsupported affiliate_programmes field '${field}'.`);
      }
      return { appliedRecordId: recordId };
    }

    default:
      throw new Error(`Unsupported target table '${table}'.`);
  }
}

export interface ApplyChangesInput {
  changeUids?: string[];
  idempotencyKey?: string;
}

export interface ApplyChangeResultItem {
  changeUid: string;
  outcome: 'applied' | 'already_applied' | 'conflict_detected' | 'dependency_blocked' | 'application_failed';
  verified: boolean;
  resultingValue: unknown;
  message: string;
}

/**
 * Explicitly applies ONLY approved changes from a proposal.
 * Enforces:
 * 1. Owner (`super_admin`) role server-side.
 * 2. Only `approval_state === 'approved'` changes can be executed (never rejected, deferred, or unapproved).
 * 3. Cryptographic payload-hash binding (`approved_payload_hash === payload_hash`).
 * 4. Explicit commercial authorisation flag on commercial changes and indirect-impact acknowledgement where required.
 * 5. Atomic dependency group & `depends_on_change_uids` enforcement (never silently applies unapproved dependents).
 * 6. Optimistic concurrency check against live authoritative value (aborts stale proposals with conflict details).
 * 7. Idempotency & safe retry (already-applied changes return `already_applied` cleanly without duplicate mutations).
 * 8. Independent read-back verification after writing before marking `applied`!
 */
export async function applyApprovedProposalChanges(
  db: YmgAsyncDb,
  proposalId: number,
  input: ApplyChangesInput,
  actor: GovernanceActor
): Promise<{
  proposalId: number;
  idempotencyKey: string;
  appliedCount: number;
  alreadyAppliedCount: number;
  conflictCount: number;
  failedCount: number;
  results: ApplyChangeResultItem[];
}> {
  if (actor.role !== 'super_admin') {
    throw new GovernanceError(
      403,
      'OWNER_APPLY_REQUIRED',
      'Only the owner (super_admin) may execute Apply Approved Changes against authoritative production records.'
    );
  }

  const allChanges = await db.all<ResearchProposalChangeRecord>(
    'SELECT * FROM research_proposal_changes WHERE proposal_id = ? ORDER BY id ASC',
    proposalId
  );
  if (allChanges.length === 0) {
    throw new GovernanceError(404, 'PROPOSAL_NOT_FOUND', `Proposal #${proposalId} not found or has no changes.`);
  }

  const idempotencyKey = (input.idempotencyKey || `apply-${proposalId}-${Date.now()}`).trim();
  const byUid = new Map(allChanges.map((c) => [c.change_uid, c]));

  let targetChanges: ResearchProposalChangeRecord[];
  if (Array.isArray(input.changeUids) && input.changeUids.length > 0) {
    const requested = Array.from(new Set(input.changeUids.map((u) => u.trim()).filter(Boolean)));
    targetChanges = [];
    for (const uid of requested) {
      const ch = byUid.get(uid);
      if (!ch) {
        throw new GovernanceError(404, 'CHANGE_NOT_FOUND', `Proposed change '${uid}' not found in proposal #${proposalId}.`);
      }
      if (ch.approval_state !== 'approved' && ch.approval_state !== 'applied') {
        throw new GovernanceError(
          403,
          'UNAPPROVED_CHANGE_REJECTED',
          `Change '${uid}' is in state '${ch.approval_state}' and cannot be applied. Only explicitly owner-approved changes may be applied.`
        );
      }
      targetChanges.push(ch);
    }
  } else {
    targetChanges = allChanges.filter(
      (c) =>
        c.approval_state === 'approved' ||
        (c.approval_state === 'applied' && c.apply_idempotency_key === idempotencyKey)
    );
    if (targetChanges.length === 0) {
      throw new GovernanceError(
        400,
        'NO_APPROVED_CHANGES',
        'There are no owner-approved changes awaiting application in this proposal.'
      );
    }
  }

  const selectedUidSet = new Set(targetChanges.map((c) => c.change_uid));

  // Verify dependency groups & explicit depends_on chains BEFORE executing writes
  for (const ch of targetChanges) {
    if (ch.approval_state === 'applied') continue;

    // 1. Payload hash binding check
    if (!ch.approved_payload_hash || ch.approved_payload_hash !== ch.payload_hash) {
      throw new GovernanceError(
        409,
        'APPROVAL_HASH_MISMATCH',
        `Change '${ch.change_uid}' was modified after approval and requires renewed owner approval.`
      );
    }

    // 2. Commercial authorisation check
    if (ch.is_commercial_change === 1 && ch.commercial_auth_explicit !== 1) {
      throw new GovernanceError(
        403,
        'COMMERCIAL_AUTH_MISSING',
        `Commercial change '${ch.change_uid}' lacks explicit owner commercial authorisation.`
      );
    }

    const indirect = safeJsonParse<IndirectCommercialImpactDisclosure>(
      ch.indirect_commercial_impact_json,
      { hasIndirectImpact: false, brokerId: ch.broker_id, brokerName: '', affectedJurisdictions: [], affectedLinkIds: [], disclosure: '' }
    );
    if (indirect.hasIndirectImpact && ch.commercial_impact_acknowledged !== 1) {
      throw new GovernanceError(
        403,
        'INDIRECT_COMMERCIAL_ACK_MISSING',
        `Change '${ch.change_uid}' has an unacknowledged indirect commercial impact on public referral availability.`
      );
    }

    // 3. Explicit depends_on_change_uids must be approved (in this apply set) or already applied
    const deps = safeJsonParse<string[]>(ch.depends_on_change_uids_json, []);
    for (const depUid of deps) {
      const dep = byUid.get(depUid);
      if (!dep) {
        throw new GovernanceError(
          409,
          'DEPENDENCY_MISSING',
          `Change '${ch.change_uid}' depends on unknown change '${depUid}'.`
        );
      }
      if (dep.approval_state !== 'applied' && !(dep.approval_state === 'approved' && selectedUidSet.has(depUid))) {
        throw new GovernanceError(
          409,
          'DEPENDENCY_UNAPPROVED',
          `Change '${ch.change_uid}' cannot be applied independently because required dependency '${depUid}' is '${dep.approval_state}'${!selectedUidSet.has(depUid) ? ' (not selected for application)' : ''}. Unapproved dependent changes are never silently applied.`,
          { changeUid: ch.change_uid, missingDependencyUid: depUid, dependencyState: dep.approval_state }
        );
      }
    }

    // 4. Atomic dependency group check: all members of the same non-empty dependency_group_key must be approved/applied and included together
    if (ch.dependency_group_key) {
      const groupMembers = allChanges.filter(
        (other) => other.dependency_group_key === ch.dependency_group_key
      );
      const unready = groupMembers.filter(
        (m) => m.approval_state !== 'applied' && !(m.approval_state === 'approved' && selectedUidSet.has(m.change_uid))
      );
      if (unready.length > 0) {
        throw new GovernanceError(
          409,
          'ATOMIC_DEPENDENCY_GROUP_INCOMPLETE',
          `Atomic dependency group '${ch.dependency_group_key}' requires all grouped changes to be approved and applied together (${ch.dependency_explanation || 'integrity constraint'}). Unready members: ${unready.map((m) => `${m.change_uid} (${m.approval_state})`).join(', ')}.`,
          {
            dependencyGroupKey: ch.dependency_group_key,
            unreadyMembers: unready.map((m) => ({ changeUid: m.change_uid, state: m.approval_state })),
          }
        );
      }
    }
  }

  // Order targetChanges so dependencies run before dependents
  const ordered: ResearchProposalChangeRecord[] = [];
  const visited = new Set<string>();
  const visit = (ch: ResearchProposalChangeRecord) => {
    if (visited.has(ch.change_uid)) return;
    visited.add(ch.change_uid);
    const deps = safeJsonParse<string[]>(ch.depends_on_change_uids_json, []);
    for (const dUid of deps) {
      const dep = byUid.get(dUid);
      if (dep && selectedUidSet.has(dUid)) visit(dep);
    }
    ordered.push(ch);
  };
  for (const ch of targetChanges) visit(ch);

  const results: ApplyChangeResultItem[] = [];
  let appliedCount = 0;
  let alreadyAppliedCount = 0;
  let conflictCount = 0;
  let failedCount = 0;
  const nowIso = new Date().toISOString();

  for (const ch of ordered) {
    // Idempotent handling for already-applied changes
    if (ch.approval_state === 'applied') {
      alreadyAppliedCount++;
      const prevRes = safeJsonParse<{ resultingValue?: unknown }>(ch.implementation_result_json, {});
      results.push({
        changeUid: ch.change_uid,
        outcome: 'already_applied',
        verified: true,
        resultingValue: prevRes.resultingValue ?? safeJsonParse(ch.proposed_value_json, null),
        message: 'Change was already applied and verified previously (idempotent retry).',
      });
      continue;
    }

    const expectedCurrent = safeJsonParse(ch.current_value_json, null);
    const proposedValue = safeJsonParse(ch.proposed_value_json, null);
    const targetLookup = safeJsonParse<Record<string, unknown>>(ch.target_lookup_json, {});

    // Optimistic concurrency check against live authoritative database value
    const liveBefore = await readLiveAuthoritativeValue(db, {
      targetTable: ch.target_table,
      targetRecordId: ch.target_record_id,
      targetField: ch.target_field,
      targetLookup,
    });

    if (!valuesEqual(liveBefore.value, expectedCurrent)) {
      conflictCount++;
      const conflictInfo = {
        expectedCurrentValue: expectedCurrent,
        actualLiveValue: liveBefore.value,
        reason: 'Stale proposal conflict: live authoritative record changed after proposal creation.',
      };
      await db.run(
        `UPDATE research_proposal_changes
         SET approval_state = 'application_failed',
             implementation_result_json = ?,
             updated_at = datetime('now')
         WHERE id = ?`,
        JSON.stringify({ outcome: 'conflict_detected', verified: false, ...conflictInfo }),
        ch.id
      );

      await writeChangeAudit(db, {
        changeId: ch.id,
        changeUid: ch.change_uid,
        proposalId,
        brokerId: ch.broker_id,
        jurisdictionId: ch.jurisdiction_id,
        action: 'conflict_detected',
        originalValueJson: ch.current_value_json,
        proposedValueJson: ch.proposed_value_json,
        resultingValueJson: stableJson(liveBefore.value),
        supportingEvidence: ch.supporting_evidence,
        officialSourceUrl: ch.official_source_url,
        researchTimestamp: ch.observation_date,
        actor,
        decisionTimestamp: ch.decision_at,
        applicationTimestamp: nowIso,
        applicationOutcome: 'conflict_detected',
        commercialImpactAuthorised: ch.commercial_auth_explicit === 1 || ch.commercial_impact_acknowledged === 1,
        commercialImpactSummary: ch.commercial_impact_summary,
        conflictInfo,
        notes: conflictInfo.reason,
      });

      results.push({
        changeUid: ch.change_uid,
        outcome: 'conflict_detected',
        verified: false,
        resultingValue: liveBefore.value,
        message: conflictInfo.reason,
      });
      continue;
    }

    try {
      const { appliedRecordId } = await executeAllowlistedAuthoritativeWrite(
        db,
        ch,
        proposedValue,
        targetLookup
      );

      // INDEPENDENT READ-BACK VERIFICATION!
      const liveAfter = await readLiveAuthoritativeValue(db, {
        targetTable: ch.target_table,
        targetRecordId: appliedRecordId ?? ch.target_record_id,
        targetField: ch.target_field,
        targetLookup,
      });

      // Compare expected resulting value against independently read-back authoritative DB row
      let readBackMatches = false;
      if (ch.target_field === '__jurisdiction_upsert__' && proposedValue && typeof proposedValue === 'object' && liveAfter.value && typeof liveAfter.value === 'object') {
        const pv = proposedValue as Record<string, unknown>;
        const av = liveAfter.value as Record<string, unknown>;
        readBackMatches =
          (pv.eligibility_status === undefined || av.eligibility_status === pv.eligibility_status) &&
          (pv.affiliate_promotion_status === undefined || av.affiliate_promotion_status === pv.affiliate_promotion_status) &&
          (pv.cpa_tier_summary === undefined || av.cpa_tier_summary === pv.cpa_tier_summary);
      } else if (
        (ch.target_field === '__commercial_activation__' || ch.target_field === '__commercial_deactivation__') &&
        liveAfter.value &&
        typeof liveAfter.value === 'object'
      ) {
        const pv = (proposedValue && typeof proposedValue === 'object' ? proposedValue : {}) as Record<string, unknown>;
        const av = liveAfter.value as Record<string, unknown>;
        const expectedEnabled =
          pv.link_enabled !== undefined
            ? Number(pv.link_enabled)
            : ch.target_field === '__commercial_activation__'
              ? 1
              : 0;
        readBackMatches = Number(av.link_enabled) === expectedEnabled;
      } else {
        readBackMatches = valuesEqual(liveAfter.value, proposedValue);
      }

      if (!liveAfter.exists || !readBackMatches) {
        failedCount++;
        const mismatchMsg =
          'Independent read-back verification failed: resulting authoritative record did not match the approved value.';
        await db.run(
          `UPDATE research_proposal_changes
           SET approval_state = 'application_failed',
               implementation_result_json = ?,
               updated_at = datetime('now')
           WHERE id = ?`,
          JSON.stringify({
            outcome: 'verification_failed',
            verified: false,
            expectedValue: proposedValue,
            observedValue: liveAfter.value,
            message: mismatchMsg,
          }),
          ch.id
        );
        await writeChangeAudit(db, {
          changeId: ch.id,
          changeUid: ch.change_uid,
          proposalId,
          brokerId: ch.broker_id,
          jurisdictionId: ch.jurisdiction_id,
          action: 'application_failed',
          originalValueJson: ch.current_value_json,
          proposedValueJson: ch.proposed_value_json,
          resultingValueJson: stableJson(liveAfter.value),
          supportingEvidence: ch.supporting_evidence,
          officialSourceUrl: ch.official_source_url,
          researchTimestamp: ch.observation_date,
          actor,
          decisionTimestamp: ch.decision_at,
          applicationTimestamp: nowIso,
          applicationOutcome: 'verification_failed',
          commercialImpactAuthorised: ch.commercial_auth_explicit === 1 || ch.commercial_impact_acknowledged === 1,
          commercialImpactSummary: ch.commercial_impact_summary,
          notes: mismatchMsg,
        });
        results.push({
          changeUid: ch.change_uid,
          outcome: 'application_failed',
          verified: false,
          resultingValue: liveAfter.value,
          message: mismatchMsg,
        });
        continue;
      }

      appliedCount++;
      await db.run(
        `UPDATE research_proposal_changes
         SET approval_state = 'applied',
             target_record_id = COALESCE(?, target_record_id),
             apply_idempotency_key = ?,
             applied_by_email = ?,
             applied_at = ?,
             implementation_result_json = ?,
             updated_at = datetime('now')
         WHERE id = ?`,
        appliedRecordId ?? ch.target_record_id,
        idempotencyKey,
        actor.email,
        nowIso,
        JSON.stringify({
          outcome: 'applied',
          verified: true,
          verifiedAt: nowIso,
          appliedRecordId: appliedRecordId ?? ch.target_record_id,
          resultingValue: liveAfter.value,
        }),
        ch.id
      );

      await writeChangeAudit(db, {
        changeId: ch.id,
        changeUid: ch.change_uid,
        proposalId,
        brokerId: ch.broker_id,
        jurisdictionId: ch.jurisdiction_id,
        action: 'applied',
        originalValueJson: ch.current_value_json,
        proposedValueJson: ch.proposed_value_json,
        resultingValueJson: stableJson(liveAfter.value),
        supportingEvidence: ch.supporting_evidence,
        officialSourceUrl: ch.official_source_url,
        researchTimestamp: ch.observation_date,
        actor,
        decisionTimestamp: ch.decision_at,
        applicationTimestamp: nowIso,
        applicationOutcome: 'applied_and_verified',
        commercialImpactAuthorised: ch.commercial_auth_explicit === 1 || ch.commercial_impact_acknowledged === 1,
        commercialImpactSummary: ch.commercial_impact_summary,
        dependencyInfo: {
          dependencyGroupKey: ch.dependency_group_key,
          dependsOn: safeJsonParse<string[]>(ch.depends_on_change_uids_json, []),
        },
        notes: 'Applied approved change and independently verified authoritative read-back value.',
      });

      await db.run(
        `INSERT INTO audit_logs (actor_email, actor_role, action, target_type, target_id, details_json)
         VALUES (?, ?, 'APPLY_APPROVED_RESEARCH_CHANGE', ?, ?, ?)`,
        actor.email,
        actor.role,
        ch.target_table,
        String(appliedRecordId ?? ch.target_record_id ?? ''),
        JSON.stringify({
          proposalId,
          changeUid: ch.change_uid,
          targetField: ch.target_field,
          verified: true,
        })
      );

      results.push({
        changeUid: ch.change_uid,
        outcome: 'applied',
        verified: true,
        resultingValue: liveAfter.value,
        message: 'Applied and independently verified against authoritative database record.',
      });
    } catch (err: any) {
      failedCount++;
      const errMsg = String(err?.message || 'Unexpected error applying approved change.');
      await db.run(
        `UPDATE research_proposal_changes
         SET approval_state = 'application_failed',
             implementation_result_json = ?,
             updated_at = datetime('now')
         WHERE id = ?`,
        JSON.stringify({ outcome: 'error', verified: false, error: errMsg }),
        ch.id
      );
      await writeChangeAudit(db, {
        changeId: ch.id,
        changeUid: ch.change_uid,
        proposalId,
        brokerId: ch.broker_id,
        jurisdictionId: ch.jurisdiction_id,
        action: 'application_failed',
        originalValueJson: ch.current_value_json,
        proposedValueJson: ch.proposed_value_json,
        supportingEvidence: ch.supporting_evidence,
        officialSourceUrl: ch.official_source_url,
        researchTimestamp: ch.observation_date,
        actor,
        decisionTimestamp: ch.decision_at,
        applicationTimestamp: nowIso,
        applicationOutcome: 'error',
        notes: errMsg,
      });
      results.push({
        changeUid: ch.change_uid,
        outcome: 'application_failed',
        verified: false,
        resultingValue: null,
        message: errMsg,
      });
    }
  }

  await refreshProposalContainerStatus(db, proposalId);

  return {
    proposalId,
    idempotencyKey,
    appliedCount,
    alreadyAppliedCount,
    conflictCount,
    failedCount,
    results,
  };
}
