// Phase 4B.5 — Universal Cellxpert S2S Postback Ingestion, Privacy Hashing & Configuration Service
// Zero Node-only dependencies: runs identically on Cloudflare Workers and Express.
//
// Core Security & Accounting Guarantees:
// 1. Separate server-side secrets:
//    - Broker-specific auth tokens (`YMG_CELLXPERT_POSTBACK_TOKEN_<BROKER>` + optional `_PREVIOUS`)
//      with ZERO cross-broker fallback and constant-time comparison.
//    - Separate persistent pseudonymous ID hashing secret (`YMG_POSTBACK_ID_HASH_SECRET`) so
//      rotating authentication tokens NEVER invalidates historical deduplication digests.
// 2. Fail-closed behaviour: returns 503 if required secrets are missing, 401/403 on bad/mismatched
//    tokens/affiliate IDs/disabled brokers, and 400 on unsubstituted `[macro]` literals or invalid inputs.
// 3. Zero secret or raw client-ID persistence: authentication tokens, raw `[leadid]`, raw `[userid]`,
//    and raw `[afp]` are NEVER stored in D1/SQLite tables, audit logs, error responses, or console logs.
// 4. Atomic concurrency-safe deduplication via `INSERT OR IGNORE` on UNIQUE constraints.
// 5. Strict accounting discipline:
//    - `lead` never inflates `registrations`.
//    - `ftd` never inflates `qualified_conversions`.
//    - `qualified_cpa` only contributes indicative pending CPA earnings when settlement currency is confirmed.
//    - `commission` defaults to non-additive `audit_only` for BlackBull (never assumes USD, never infers
//      sub-affiliate commissions as RevShare, and suppresses overlap with Qualified CPA).

import { z } from 'zod';
import type { YmgAsyncDb } from '../../worker/db.ts';
import { constantTimeEqual, hmacSha256Hex, sha256Hex } from './crypto.ts';
import type {
  AdapterCredentialsEnv,
  CellxpertBrokerOverviewItem,
  CellxpertBrokerPostbackConfig,
  CellxpertCommissionEventMode,
  CellxpertCommissionModel,
  CellxpertPostbackEventType,
  CellxpertPostbackUrlTemplate,
  ProviderConnectionRecord,
  ProviderConnectionStatus,
} from './types.ts';

export const CELLXPERT_ID_HASH_SECRET_ENV_VAR = 'YMG_POSTBACK_ID_HASH_SECRET';

const VALID_EVENTS: CellxpertPostbackEventType[] = [
  'lead',
  'registration',
  'ftd',
  'qualified_cpa',
  'commission',
];

const SECRET_PARAM_KEYS = new Set([
  'token',
  'secret',
  'auth',
  'auth_token',
  'apikey',
  'api_key',
  'key',
  'password',
  'signature',
]);

export function cellxpertPostbackProviderKey(brokerSlug: string): string {
  const clean = normalizeBrokerSlug(brokerSlug);
  return `cellxpert:${clean}`;
}

export function normalizeBrokerSlug(raw: string): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '')
    .slice(0, 64);
}

/**
 * Canonical Cloudflare Worker Secret name for a broker's Cellxpert postback auth token.
 * Multi-word slugs with a well-known brand prefix (e.g. `blackbull-markets`) use the concise
 * brand alias (`YMG_CELLXPERT_POSTBACK_TOKEN_BLACKBULL`), while the resolver accepts both
 * the concise alias and the full-slug variable (`YMG_CELLXPERT_POSTBACK_TOKEN_BLACKBULL_MARKETS`).
 */
export function getCellxpertAuthEnvVarNames(brokerSlug: string): {
  canonical: string;
  canonicalPrevious: string;
  candidates: string[];
  previousCandidates: string[];
} {
  const clean = normalizeBrokerSlug(brokerSlug);
  const fullSuffix = clean.toUpperCase().replace(/[^A-Z0-9]+/g, '_');
  const shortAliasMap: Record<string, string> = {
    'blackbull-markets': 'BLACKBULL',
    'vantage-fx': 'VANTAGE_FX',
    'ic-markets': 'IC_MARKETS',
    'blueberry-markets': 'BLUEBERRY',
    'fusion-markets': 'FUSION',
    'cmc-markets': 'CMC_MARKETS',
  };
  const preferredSuffix = shortAliasMap[clean] || fullSuffix;
  const canonical = `YMG_CELLXPERT_POSTBACK_TOKEN_${preferredSuffix}`;
  const canonicalPrevious = `${canonical}_PREVIOUS`;

  const suffixSet = new Set<string>([preferredSuffix, fullSuffix]);
  const candidates: string[] = [];
  const previousCandidates: string[] = [];
  for (const sfx of suffixSet) {
    candidates.push(`YMG_CELLXPERT_POSTBACK_TOKEN_${sfx}`);
    previousCandidates.push(`YMG_CELLXPERT_POSTBACK_TOKEN_${sfx}_PREVIOUS`);
  }

  return { canonical, canonicalPrevious, candidates, previousCandidates };
}

export function resolveCellxpertBrokerSecrets(
  brokerSlug: string,
  env: AdapterCredentialsEnv
): {
  authTokenEnvVar: string;
  authTokenPreviousEnvVar: string;
  primaryToken: string;
  previousToken: string;
  idHashSecret: string;
  authTokenConfigured: boolean;
  authTokenPreviousConfigured: boolean;
  idHashSecretConfigured: boolean;
  liveReady: boolean;
} {
  const names = getCellxpertAuthEnvVarNames(brokerSlug);

  let primaryToken = '';
  for (const key of names.candidates) {
    const val = (env[key] || '').trim();
    if (val) {
      primaryToken = val;
      break;
    }
  }

  let previousToken = '';
  for (const key of names.previousCandidates) {
    const val = (env[key] || '').trim();
    if (val) {
      previousToken = val;
      break;
    }
  }

  const idHashSecret = (env[CELLXPERT_ID_HASH_SECRET_ENV_VAR] || '').trim();

  return {
    authTokenEnvVar: names.canonical,
    authTokenPreviousEnvVar: names.canonicalPrevious,
    primaryToken,
    previousToken,
    idHashSecret,
    authTokenConfigured: Boolean(primaryToken),
    authTokenPreviousConfigured: Boolean(previousToken),
    idHashSecretConfigured: Boolean(idHashSecret),
    liveReady: Boolean(primaryToken && idHashSecret),
  };
}

export function buildDefaultCellxpertConfig(brokerSlug: string): CellxpertBrokerPostbackConfig {
  const clean = normalizeBrokerSlug(brokerSlug);
  if (clean === 'blackbull-markets') {
    return {
      kind: 'cellxpert_postback',
      brokerSlug: 'blackbull-markets',
      affiliateId: '43599',
      settlementCurrency: null,
      currencyConfirmed: false,
      commissionModel: 'cpa_plus_sub_affiliate',
      subAffiliateRatePercent: 10,
      commissionEventMode: 'audit_only',
      qualifiedCpaRecognizeEarnings: false,
      requireTransactionIdForCommission: true,
      enabledEvents: {
        lead: true,
        registration: true,
        ftd: true,
        qualified_cpa: true,
        commission: true,
      },
      allowedHttpMethods: ['GET', 'POST'],
      allowedSourceIps: [],
      reconciliationMode: 'postback_indicative_reconcile_statements',
      notes:
        'BlackBull Markets Cellxpert affiliate portal (Affiliate ID 43599). Country-based CPA + 10% sub-affiliate commission. Settlement currency and Commission vs Qualified CPA overlap behaviour remain subject to BlackBull confirmation; Commission defaults to audit-only and Qualified CPA indicative earnings remain paused until currency is confirmed.',
    };
  }

  return {
    kind: 'cellxpert_postback',
    brokerSlug: clean,
    affiliateId: '',
    settlementCurrency: null,
    currencyConfirmed: false,
    commissionModel: 'cpa_only',
    subAffiliateRatePercent: null,
    commissionEventMode: 'audit_only',
    qualifiedCpaRecognizeEarnings: false,
    requireTransactionIdForCommission: true,
    enabledEvents: {
      lead: true,
      registration: true,
      ftd: true,
      qualified_cpa: true,
      commission: true,
    },
    allowedHttpMethods: ['GET', 'POST'],
    allowedSourceIps: [],
    reconciliationMode: 'postback_indicative_reconcile_statements',
    notes: '',
  };
}

export function parseCellxpertBrokerConfig(
  brokerSlug: string,
  rawJson: string | null | undefined
): CellxpertBrokerPostbackConfig {
  const base = buildDefaultCellxpertConfig(brokerSlug);
  if (!rawJson) return base;
  try {
    const parsed = JSON.parse(rawJson);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return base;
    const obj = parsed as Record<string, unknown>;

    const rawCurr =
      typeof obj.settlementCurrency === 'string' ? obj.settlementCurrency.trim().toUpperCase() : '';
    const settlementCurrency = /^[A-Z]{3}$/.test(rawCurr) ? rawCurr : null;
    const currencyConfirmed = Boolean(obj.currencyConfirmed) && Boolean(settlementCurrency);

    const validModels: CellxpertCommissionModel[] = [
      'cpa_only',
      'cpa_plus_sub_affiliate',
      'revshare_only',
      'hybrid',
    ];
    const commissionModel = validModels.includes(obj.commissionModel as CellxpertCommissionModel)
      ? (obj.commissionModel as CellxpertCommissionModel)
      : base.commissionModel;

    const validModes: CellxpertCommissionEventMode[] = [
      'audit_only',
      'revshare',
      'cpa_fallback_if_no_qualified_cpa',
    ];
    const commissionEventMode = validModes.includes(
      obj.commissionEventMode as CellxpertCommissionEventMode
    )
      ? (obj.commissionEventMode as CellxpertCommissionEventMode)
      : base.commissionEventMode;

    const subRate =
      obj.subAffiliateRatePercent === null || obj.subAffiliateRatePercent === undefined
        ? base.subAffiliateRatePercent
        : Number.isFinite(Number(obj.subAffiliateRatePercent))
          ? Math.max(0, Math.min(100, Number(obj.subAffiliateRatePercent)))
          : null;

    const rawEnabled =
      obj.enabledEvents && typeof obj.enabledEvents === 'object'
        ? (obj.enabledEvents as Record<string, unknown>)
        : {};
    const enabledEvents: Record<CellxpertPostbackEventType, boolean> = {
      lead: rawEnabled.lead !== undefined ? Boolean(rawEnabled.lead) : base.enabledEvents.lead,
      registration:
        rawEnabled.registration !== undefined
          ? Boolean(rawEnabled.registration)
          : base.enabledEvents.registration,
      ftd: rawEnabled.ftd !== undefined ? Boolean(rawEnabled.ftd) : base.enabledEvents.ftd,
      qualified_cpa:
        rawEnabled.qualified_cpa !== undefined
          ? Boolean(rawEnabled.qualified_cpa)
          : base.enabledEvents.qualified_cpa,
      commission:
        rawEnabled.commission !== undefined
          ? Boolean(rawEnabled.commission)
          : base.enabledEvents.commission,
    };

    const rawMethods = Array.isArray(obj.allowedHttpMethods)
      ? obj.allowedHttpMethods
          .map((m) => String(m).toUpperCase())
          .filter((m): m is 'GET' | 'POST' => m === 'GET' || m === 'POST')
      : base.allowedHttpMethods;
    const allowedHttpMethods: Array<'GET' | 'POST'> =
      rawMethods.length > 0 ? Array.from(new Set(rawMethods)) : ['GET', 'POST'];

    const allowedSourceIps = Array.isArray(obj.allowedSourceIps)
      ? obj.allowedSourceIps
          .map((ip) => String(ip).trim())
          .filter((ip) => /^[0-9a-fA-F:.]{3,45}$/.test(ip))
      : [];

    const reconciliationMode =
      obj.reconciliationMode === 'postback_primary'
        ? 'postback_primary'
        : 'postback_indicative_reconcile_statements';

    return {
      kind: 'cellxpert_postback',
      brokerSlug: base.brokerSlug,
      affiliateId:
        typeof obj.affiliateId === 'string'
          ? obj.affiliateId.trim().slice(0, 64)
          : base.affiliateId,
      settlementCurrency,
      currencyConfirmed,
      commissionModel,
      subAffiliateRatePercent: subRate,
      commissionEventMode,
      // Safety invariant: Qualified CPA earnings may ONLY be recognised if currency is confirmed
      qualifiedCpaRecognizeEarnings:
        currencyConfirmed &&
        (obj.qualifiedCpaRecognizeEarnings !== undefined
          ? Boolean(obj.qualifiedCpaRecognizeEarnings)
          : true),
      requireTransactionIdForCommission:
        obj.requireTransactionIdForCommission !== undefined
          ? Boolean(obj.requireTransactionIdForCommission)
          : base.requireTransactionIdForCommission,
      enabledEvents,
      allowedHttpMethods,
      allowedSourceIps,
      reconciliationMode,
      notes: typeof obj.notes === 'string' ? obj.notes.trim().slice(0, 2000) : base.notes,
    };
  } catch {
    return base;
  }
}

export function buildCellxpertPostbackTemplates(
  baseUrl: string,
  config: CellxpertBrokerPostbackConfig
): CellxpertPostbackUrlTemplate[] {
  const cleanOrigin = (baseUrl || 'https://yourmarketgateway.com').replace(/\/+$/, '');
  const { canonical } = getCellxpertAuthEnvVarNames(config.brokerSlug);
  const endpoint = `${cleanOrigin}/api/integrations/postbacks/cellxpert/${config.brokerSlug}`;
  const aidPart = config.affiliateId ? `&aid=${encodeURIComponent(config.affiliateId)}` : '';
  const tokenPlaceholder = `<${canonical}>`;

  const cpaAccountingNote =
    config.currencyConfirmed && config.settlementCurrency && config.qualifiedCpaRecognizeEarnings
      ? `Increments Qualified Conversions (+1) and indicative pending CPA (${config.settlementCurrency})`
      : 'Increments Qualified Conversions (+1); indicative CPA earnings held until settlement currency is confirmed';

  const commissionAccountingNote =
    config.commissionEventMode === 'audit_only'
      ? 'Non-additive audit-only log (zero revenue added; prevents Qualified CPA / sub-affiliate double counting)'
      : config.commissionEventMode === 'revshare'
        ? config.currencyConfirmed && config.settlementCurrency
          ? `Indicative pending RevShare (${config.settlementCurrency}) with Qualified CPA overlap suppression${config.requireTransactionIdForCommission ? ' (requires unique transaction ID)' : ''}`
          : 'Held in audit-only mode until settlement currency is confirmed'
        : config.currencyConfirmed && config.settlementCurrency
          ? `Indicative CPA fallback (${config.settlementCurrency}) only if no Qualified CPA recorded for user`
          : 'Held in audit-only mode until settlement currency is confirmed';

  return [
    {
      event: 'lead',
      label: 'Lead',
      enabled: config.enabledEvents.lead,
      accountingEffect: 'Funnel audit log only — does NOT inflate Registrations',
      urlTemplate: `${endpoint}?event=lead${aidPart}&token=${tokenPlaceholder}&afp=[afp]&leadid=[leadid]&trackingcode=[trackingcode]&isocountry=[isocountry]`,
    },
    {
      event: 'registration',
      label: 'Registration',
      enabled: config.enabledEvents.registration,
      accountingEffect: 'Increments Registrations (+1), deduplicated by hashed userid',
      urlTemplate: `${endpoint}?event=registration${aidPart}&token=${tokenPlaceholder}&afp=[afp]&userid=[userid]&trackingcode=[trackingcode]&isocountry=[isocountry]`,
    },
    {
      event: 'ftd',
      label: 'First-Time Deposit (FTD)',
      enabled: config.enabledEvents.ftd,
      accountingEffect: 'Increments FTDs (+1) only — does NOT inflate Qualified Conversions',
      urlTemplate: `${endpoint}?event=ftd${aidPart}&token=${tokenPlaceholder}&afp=[afp]&userid=[userid]&trackingcode=[trackingcode]&isocountry=[isocountry]`,
    },
    {
      event: 'qualified_cpa',
      label: 'Qualified CPA',
      enabled: config.enabledEvents.qualified_cpa,
      accountingEffect: cpaAccountingNote,
      urlTemplate: `${endpoint}?event=qualified_cpa${aidPart}&token=${tokenPlaceholder}&afp=[afp]&userid=[userid]&trackingcode=[trackingcode]&isocountry=[isocountry]&commissionamount=[commissionamount]`,
    },
    {
      event: 'commission',
      label: 'Commission',
      enabled: config.enabledEvents.commission,
      accountingEffect: commissionAccountingNote,
      urlTemplate: `${endpoint}?event=commission${aidPart}&token=${tokenPlaceholder}&afp=[afp]&userid=[userid]&trackingcode=[trackingcode]&isocountry=[isocountry]&commissionamount=[commissionamount]`,
    },
  ];
}

function isUnsubstitutedMacro(val: string): boolean {
  const t = val.trim();
  if (!t) return false;
  return (
    /^\[[a-zA-Z0-9_.-]{1,64}\]$/.test(t) ||
    /^\{[a-zA-Z0-9_.-]{1,64}\}$/.test(t) ||
    /^%[a-zA-Z0-9_.-]{1,64}%$/.test(t)
  );
}

function normalizeEventType(raw: string): CellxpertPostbackEventType | null {
  const norm = raw
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
  if (norm === 'lead') return 'lead';
  if (norm === 'registration' || norm === 'reg' || norm === 'signup') return 'registration';
  if (norm === 'ftd' || norm === 'first_time_deposit') return 'ftd';
  if (norm === 'qualified_cpa' || norm === 'qualifiedcpa' || norm === 'cpa') return 'qualified_cpa';
  if (norm === 'commission') return 'commission';
  return null;
}

function sanitizeOptionalCampaignCode(raw: string): string {
  const t = raw.trim();
  if (!t || isUnsubstitutedMacro(t)) return '';
  // Strip any email-like or token-like strings to prevent accidental PII persistence
  if (t.includes('@') || /^bearer\s+/i.test(t) || t.length > 64) return '';
  const cleaned = t.replace(/[^a-zA-Z0-9._:/-]+/g, '').slice(0, 64);
  return cleaned;
}

function sanitizeIsoCountry(raw: string): string {
  const t = raw.trim().toUpperCase();
  if (!t || isUnsubstitutedMacro(t)) return '';
  return /^[A-Z]{2}$/.test(t) ? t : '';
}

function parseCommissionAmount(
  raw: string,
  required: boolean
): { ok: true; value: number | null } | { ok: false; error: string } {
  const t = raw.trim();
  if (!t) {
    return required
      ? { ok: false, error: 'Missing required commissionamount parameter.' }
      : { ok: true, value: null };
  }
  if (isUnsubstitutedMacro(t)) {
    return { ok: false, error: 'Unsubstituted commissionamount macro placeholder rejected.' };
  }
  const n = Number(t);
  if (!Number.isFinite(n) || n < 0 || n > 1_000_000) {
    return { ok: false, error: 'Invalid commissionamount value.' };
  }
  return { ok: true, value: Math.round(n * 100) / 100 };
}

function normalizeMetricDate(raw: string): string {
  const t = raw.trim();
  if (t && !isUnsubstitutedMacro(t)) {
    const m = t.match(/^(\d{4}-\d{2}-\d{2})/);
    if (m) return m[1];
    const parsed = Date.parse(t);
    if (Number.isFinite(parsed)) {
      return new Date(parsed).toISOString().slice(0, 10);
    }
  }
  return new Date().toISOString().slice(0, 10);
}

function extractBearerOrHeaderToken(headers: {
  postbackToken?: string | null;
  authorization?: string | null;
}): string {
  const direct = (headers.postbackToken || '').trim();
  if (direct) return direct;
  const auth = (headers.authorization || '').trim();
  if (/^bearer\s+/i.test(auth)) {
    return auth.replace(/^bearer\s+/i, '').trim();
  }
  return '';
}

async function derivePseudonymousIdHash(
  idHashSecret: string,
  brokerSlug: string,
  idKind: 'leadid' | 'userid' | 'txid' | 'afp',
  rawValue: string
): Promise<string> {
  const digest = await hmacSha256Hex(
    idHashSecret,
    `ymg-cellxpert-id-v1:${brokerSlug}:${idKind}:${rawValue.trim()}`
  );
  return digest.slice(0, 32);
}

export interface CellxpertPostbackRequestInput {
  method: string;
  brokerSlug: string;
  params: Record<string, string>;
  headers: {
    postbackToken?: string | null;
    authorization?: string | null;
    sourceIp?: string | null;
  };
}

/**
 * Ingests an authenticated Cellxpert S2S postback (`GET` query or `POST` form/query/JSON).
 * Never persists authentication tokens or raw client identifiers (`leadid`, `userid`, `afp`).
 */
export async function ingestCellxpertPostback(
  db: YmgAsyncDb,
  input: CellxpertPostbackRequestInput,
  env: AdapterCredentialsEnv
): Promise<{ status: number; body: Record<string, unknown> }> {
  const brokerSlug = normalizeBrokerSlug(input.brokerSlug);
  if (!brokerSlug) {
    return { status: 400, body: { error: 'Invalid broker slug.' } };
  }

  const broker = await db.get<{ id: number; slug: string; name: string }>(
    'SELECT id, slug, name FROM brokers WHERE slug = ?',
    brokerSlug
  );
  if (!broker) {
    return { status: 404, body: { error: 'Unknown broker endpoint.' } };
  }

  const providerKey = cellxpertPostbackProviderKey(broker.slug);
  const conn = await db.get<ProviderConnectionRecord>(
    'SELECT * FROM affiliate_provider_connections WHERE provider_key = ?',
    providerKey
  );
  const config = parseCellxpertBrokerConfig(broker.slug, conn?.config_json);

  // Enforce allowed HTTP method
  const upperMethod = (input.method || 'GET').toUpperCase();
  if (upperMethod !== 'GET' && upperMethod !== 'POST') {
    return { status: 405, body: { error: 'Method not allowed. Use GET or POST.' } };
  }
  if (!config.allowedHttpMethods.includes(upperMethod)) {
    return {
      status: 405,
      body: { error: `HTTP ${upperMethod} is disabled for this broker postback configuration.` },
    };
  }

  // If connection row exists and is explicitly disabled by admin -> fail closed
  if (conn && conn.enabled === 0) {
    return {
      status: 403,
      body: { error: 'Cellxpert postback ingestion is currently disabled for this broker.' },
    };
  }

  // Normalize parameter keys to lowercase and immediately extract + strip secret tokens
  const cleanParams: Record<string, string> = {};
  let paramToken = '';
  for (const [k, v] of Object.entries(input.params || {})) {
    const lk = k.trim().toLowerCase();
    const sv = typeof v === 'string' ? v.trim() : String(v ?? '').trim();
    if (lk === 'token' && !paramToken) {
      paramToken = sv;
    }
    if (SECRET_PARAM_KEYS.has(lk)) {
      // Never retain secret parameters in cleanParams
      continue;
    }
    cleanParams[lk] = sv;
  }

  // Separate secrets check (fail-closed if either broker auth token or persistent ID hash secret is missing)
  const secrets = resolveCellxpertBrokerSecrets(broker.slug, env);
  if (!secrets.authTokenConfigured) {
    return {
      status: 503,
      body: {
        error: `Cellxpert postback authentication secret is not configured for ${broker.slug}. Set ${secrets.authTokenEnvVar} as a server secret.`,
      },
    };
  }
  if (!secrets.idHashSecretConfigured) {
    return {
      status: 503,
      body: {
        error: `Persistent pseudonymous identifier hashing secret (${CELLXPERT_ID_HASH_SECRET_ENV_VAR}) is not configured.`,
      },
    };
  }

  // Verify broker-specific authentication token (supports header OR query/form param + optional _PREVIOUS rotation token)
  const suppliedToken = extractBearerOrHeaderToken(input.headers) || paramToken;
  const matchesPrimary = Boolean(
    suppliedToken && constantTimeEqual(suppliedToken, secrets.primaryToken)
  );
  const matchesPrevious = Boolean(
    suppliedToken &&
      secrets.previousToken &&
      constantTimeEqual(suppliedToken, secrets.previousToken)
  );
  const authValid = matchesPrimary || matchesPrevious;

  if (!authValid) {
    // Log rejected attempt WITHOUT echoing any token or raw client IDs
    const rejectHash = await sha256Hex(
      `rejected:${providerKey}:${cleanParams.event || 'unknown'}:${Date.now()}`
    );
    await db.run(
      `INSERT OR IGNORE INTO affiliate_webhook_events (
        provider_key, external_event_id, event_type, signature_valid, payload_hash, status, error_message
      ) VALUES (?, ?, 'unverified', 0, ?, 'rejected', ?)`,
      providerKey,
      `rejected-${Date.now()}-${rejectHash.slice(0, 12)}`,
      rejectHash,
      suppliedToken ? 'Invalid broker postback authentication token.' : 'Missing postback authentication token.'
    );
    return {
      status: 401,
      body: {
        error: suppliedToken
          ? 'Invalid postback authentication token.'
          : 'Missing postback authentication token.',
      },
    };
  }

  // Optional source IP allowlist check (only active once broker confirms static egress IPs)
  if (config.allowedSourceIps.length > 0) {
    const srcIp = (input.headers.sourceIp || '').trim();
    if (!srcIp || !config.allowedSourceIps.includes(srcIp)) {
      return { status: 403, body: { error: 'Source IP address is not in the broker allowlist.' } };
    }
  }

  // Validate Affiliate ID if configured and supplied
  const suppliedAid = (cleanParams.aid || cleanParams.affiliate_id || cleanParams.affiliateid || '').trim();
  if (config.affiliateId && suppliedAid) {
    if (isUnsubstitutedMacro(suppliedAid) || suppliedAid !== config.affiliateId) {
      return { status: 403, body: { error: 'Affiliate ID mismatch for broker postback endpoint.' } };
    }
  }

  // Validate event type
  const rawEvent = cleanParams.event || cleanParams.event_type || cleanParams.type || '';
  const eventType = normalizeEventType(rawEvent);
  if (!eventType || !VALID_EVENTS.includes(eventType)) {
    return {
      status: 400,
      body: {
        error:
          'Invalid or missing event parameter. Allowed values: lead, registration, ftd, qualified_cpa, commission.',
      },
    };
  }

  // Respect per-event toggle cleanly (return 200 so Cellxpert does not retry disabled events)
  if (!config.enabledEvents[eventType]) {
    return {
      status: 200,
      body: {
        ok: true,
        ignored: true,
        reason: 'event_disabled',
        brokerSlug: broker.slug,
        event: eventType,
      },
    };
  }

  // Validate required pseudonymous identifier (leadid for lead; userid for all others)
  const rawLeadId = (cleanParams.leadid || cleanParams.lead_id || '').trim();
  const rawUserId = (cleanParams.userid || cleanParams.user_id || '').trim();
  const rawTxId = (
    cleanParams.transactionid ||
    cleanParams.transaction_id ||
    cleanParams.commissionid ||
    cleanParams.commission_id ||
    cleanParams.depositid ||
    cleanParams.deposit_id ||
    cleanParams.txid ||
    ''
  ).trim();
  const rawAfp = (cleanParams.afp || '').trim();

  let primaryIdKind: 'leadid' | 'userid';
  let primaryRawId: string;
  if (eventType === 'lead') {
    primaryIdKind = 'leadid';
    primaryRawId = rawLeadId;
  } else {
    primaryIdKind = 'userid';
    primaryRawId = rawUserId;
  }

  if (!primaryRawId || isUnsubstitutedMacro(primaryRawId) || primaryRawId.length > 128) {
    return {
      status: 400,
      body: {
        error: `Missing or invalid ${primaryIdKind} parameter for '${eventType}' postback.`,
      },
    };
  }

  // Validate commission amount for financial events
  const rawCommissionAmount =
    cleanParams.commissionamount || cleanParams.commission_amount || cleanParams.amount || '';
  const amountCheck = parseCommissionAmount(
    rawCommissionAmount,
    eventType === 'commission'
  );
  if (!amountCheck.ok) {
    return { status: 400, body: { error: amountCheck.error } };
  }
  const commissionAmount = amountCheck.value;

  const isoCountry = sanitizeIsoCountry(cleanParams.isocountry || cleanParams.iso_country || '');
  const trackingCode = sanitizeOptionalCampaignCode(
    cleanParams.trackingcode || cleanParams.tracking_code || ''
  );
  const metricDate = normalizeMetricDate(cleanParams.date || cleanParams.event_date || '');

  // Derive irreversible keyed HMAC-SHA256 hashes (raw IDs are discarded after this point)
  const hashedPrimaryId = await derivePseudonymousIdHash(
    secrets.idHashSecret,
    broker.slug,
    primaryIdKind,
    primaryRawId
  );
  const hasValidTxId = Boolean(rawTxId && !isUnsubstitutedMacro(rawTxId) && rawTxId.length <= 128);
  const hashedTxId = hasValidTxId
    ? await derivePseudonymousIdHash(secrets.idHashSecret, broker.slug, 'txid', rawTxId)
    : '';
  const hashedAfp =
    rawAfp && !isUnsubstitutedMacro(rawAfp)
      ? (await derivePseudonymousIdHash(secrets.idHashSecret, broker.slug, 'afp', rawAfp)).slice(
          0,
          16
        )
      : '';

  // Build deterministic deduplication event ID (NEVER contains raw client identifiers!)
  let externalEventId: string;
  if (eventType === 'commission') {
    if (hashedTxId) {
      externalEventId = `cx:${broker.slug}:commission:tx:${hashedTxId}`;
    } else {
      const amtKey = commissionAmount !== null ? commissionAmount.toFixed(2) : 'na';
      externalEventId = `cx:${broker.slug}:commission:${hashedPrimaryId}:${metricDate}:${amtKey}`;
    }
  } else {
    externalEventId = `cx:${broker.slug}:${eventType}:${hashedPrimaryId}`;
  }

  // Compute payload hash strictly over REDACTED & HASHED canonical values (zero tokens, zero raw IDs)
  const redactedCanonical = JSON.stringify({
    broker: broker.slug,
    event: eventType,
    idHash: hashedPrimaryId,
    txHash: hashedTxId || undefined,
    afpHash: hashedAfp || undefined,
    country: isoCountry || undefined,
    trackingCode: trackingCode || undefined,
    amount: commissionAmount,
    date: metricDate,
  });
  const payloadHash = await sha256Hex(redactedCanonical);

  // Determine exact accounting treatment for Commission & Qualified CPA BEFORE atomic event write
  let storedEventType: string = eventType;
  let shouldInsertMetric = false;
  let metricRegistrations: number | null = null;
  let metricFtdCount: number | null = null;
  let metricQualifiedConversions: number | null = null;
  let metricCpaCommission: number | null = null;
  let metricRevshareCommission: number | null = null;
  let metricPendingCommission: number | null = null;
  let metricCurrency = config.currencyConfirmed && config.settlementCurrency
    ? config.settlementCurrency
    : 'UNCONFIRMED';
  let accountingDisposition = 'recorded';
  let metricNote = '';

  const contextSuffixParts: string[] = [];
  if (isoCountry) contextSuffixParts.push(`country=${isoCountry}`);
  if (trackingCode) contextSuffixParts.push(`campaign=${trackingCode}`);
  if (config.affiliateId) contextSuffixParts.push(`aid=${config.affiliateId}`);
  const contextSuffix = contextSuffixParts.length > 0 ? ` [${contextSuffixParts.join(', ')}]` : '';

  if (eventType === 'lead') {
    // Requirement 6: Lead MUST NOT inflate Registrations
    storedEventType = 'lead';
    shouldInsertMetric = false;
    accountingDisposition = 'lead_audit_only';
  } else if (eventType === 'registration') {
    shouldInsertMetric = true;
    metricRegistrations = 1;
    accountingDisposition = 'registration_recorded';
    metricNote = `Cellxpert registration postback${contextSuffix}`;
  } else if (eventType === 'ftd') {
    // Requirement 6: FTD MUST NOT inflate Qualified Conversions
    shouldInsertMetric = true;
    metricFtdCount = 1;
    accountingDisposition = 'ftd_recorded';
    metricNote = `Cellxpert FTD postback${contextSuffix}`;
  } else if (eventType === 'qualified_cpa') {
    shouldInsertMetric = true;
    metricQualifiedConversions = 1;
    // Requirement 7: Qualified CPA contributes indicative pending CPA earnings ONLY once currency is confirmed
    if (
      config.currencyConfirmed &&
      config.settlementCurrency &&
      config.qualifiedCpaRecognizeEarnings &&
      commissionAmount !== null
    ) {
      metricCpaCommission = commissionAmount;
      metricPendingCommission = commissionAmount;
      metricCurrency = config.settlementCurrency;
      accountingDisposition = 'qualified_cpa_indicative_recorded';
      metricNote = `Cellxpert Qualified CPA (indicative pending ${config.settlementCurrency})${contextSuffix}`;
    } else {
      accountingDisposition = 'qualified_cpa_count_only_currency_unconfirmed';
      metricNote = `Cellxpert Qualified CPA count recorded (indicative earnings withheld pending currency confirmation)${contextSuffix}`;
    }
  } else if (eventType === 'commission') {
    // Requirements 7 & 8:
    // - Initially audit-only for BlackBull (never assumes USD, never infers sub-affiliate 10% as RevShare).
    // - Even in revshare/fallback modes, suppress overlap with Qualified CPA and refuse ambiguous earnings.
    if (config.commissionEventMode === 'audit_only') {
      storedEventType = 'commission_audit_only';
      shouldInsertMetric = false;
      accountingDisposition = 'commission_audit_only';
    } else if (!config.currencyConfirmed || !config.settlementCurrency) {
      storedEventType = 'commission_audit_currency_unconfirmed';
      shouldInsertMetric = false;
      accountingDisposition = 'commission_held_currency_unconfirmed';
    } else if (config.commissionEventMode === 'revshare') {
      if (config.commissionModel !== 'revshare_only' && config.commissionModel !== 'hybrid') {
        // Guard against misinterpreting CPA / sub-affiliate plans as RevShare
        storedEventType = 'commission_audit_model_guard';
        shouldInsertMetric = false;
        accountingDisposition = 'commission_held_non_revshare_model';
      } else {
        // Overlap check against Qualified CPA for the same hashed userid
        const cpaEventId = `cx:${broker.slug}:qualified_cpa:${hashedPrimaryId}`;
        const existingCpa = await db.get<{ cpa_commission: number | null; metric_date: string }>(
          `SELECT cpa_commission, metric_date FROM affiliate_performance_metrics
           WHERE provider_key = ? AND external_record_id = ?`,
          providerKey,
          cpaEventId
        );
        const isOverlapAmount =
          existingCpa &&
          existingCpa.cpa_commission !== null &&
          commissionAmount !== null &&
          Math.abs(existingCpa.cpa_commission - commissionAmount) < 0.01;

        if (isOverlapAmount) {
          storedEventType = 'commission_overlap_suppressed';
          shouldInsertMetric = false;
          accountingDisposition = 'commission_overlap_with_qualified_cpa_suppressed';
        } else if (config.requireTransactionIdForCommission && !hasValidTxId) {
          storedEventType = 'commission_audit_missing_txid';
          shouldInsertMetric = false;
          accountingDisposition = 'commission_held_missing_transaction_id';
        } else if (commissionAmount !== null) {
          shouldInsertMetric = true;
          metricRevshareCommission = commissionAmount;
          metricPendingCommission = commissionAmount;
          metricCurrency = config.settlementCurrency;
          accountingDisposition = 'commission_revshare_indicative_recorded';
          metricNote = `Cellxpert RevShare commission (indicative pending ${config.settlementCurrency})${contextSuffix}`;
        }
      }
    } else if (config.commissionEventMode === 'cpa_fallback_if_no_qualified_cpa') {
      const cpaEventId = `cx:${broker.slug}:qualified_cpa:${hashedPrimaryId}`;
      const existingCpaEvent = await db.get<{ id: number }>(
        `SELECT id FROM affiliate_webhook_events
         WHERE provider_key = ? AND external_event_id = ?`,
        providerKey,
        cpaEventId
      );
      if (existingCpaEvent) {
        storedEventType = 'commission_overlap_suppressed';
        shouldInsertMetric = false;
        accountingDisposition = 'commission_overlap_with_qualified_cpa_suppressed';
      } else if (commissionAmount !== null) {
        shouldInsertMetric = true;
        metricCpaCommission = commissionAmount;
        metricPendingCommission = commissionAmount;
        metricCurrency = config.settlementCurrency;
        accountingDisposition = 'commission_cpa_fallback_indicative_recorded';
        metricNote = `Cellxpert Commission CPA fallback (indicative pending ${config.settlementCurrency})${contextSuffix}`;
      }
    }
  }

  // ATOMIC DEDUPLICATION (concurrency-safe under simultaneous duplicate delivery):
  // `UNIQUE(provider_key, external_event_id)` ensures ONLY ONE request succeeds with changes === 1.
  const eventInsert = await db.run(
    `INSERT OR IGNORE INTO affiliate_webhook_events (
      provider_key, external_event_id, event_type, signature_valid, payload_hash, status, error_message
    ) VALUES (?, ?, ?, 1, ?, 'processed', '')`,
    providerKey,
    externalEventId,
    storedEventType,
    payloadHash
  );

  if (eventInsert.changes === 0) {
    // Already received (either earlier or concurrently in parallel) -> idempotent 200 with zero metric write
    return {
      status: 200,
      body: {
        ok: true,
        duplicate: true,
        brokerSlug: broker.slug,
        event: eventType,
        externalEventId,
      },
    };
  }

  let metricInserted = 0;
  if (shouldInsertMetric) {
    const metricInsert = await db.run(
      `INSERT OR IGNORE INTO affiliate_performance_metrics (
        provider_key, broker_id, metric_date, external_record_id, source_type, is_simulated,
        reporting_currency, clicks, registrations, qualified_conversions, ftd_count,
        trading_volume, cpa_commission, revshare_commission, pending_commission,
        approved_commission, paid_commission, notes, raw_reference, updated_at
      ) VALUES (?, ?, ?, ?, 'webhook', 0, ?, NULL, ?, ?, ?, NULL, ?, ?, ?, NULL, NULL, ?, ?, datetime('now'))`,
      providerKey,
      broker.id,
      metricDate,
      externalEventId,
      metricCurrency,
      metricRegistrations,
      metricQualifiedConversions,
      metricFtdCount,
      metricCpaCommission,
      metricRevshareCommission,
      metricPendingCommission,
      metricNote.slice(0, 500),
      externalEventId.slice(0, 160)
    );
    metricInserted = metricInsert.changes > 0 ? 1 : 0;
  }

  // Update provider connection health timestamp if row exists (non-fatal)
  if (conn) {
    await db.run(
      `UPDATE affiliate_provider_connections
       SET last_synced_at = datetime('now'),
           last_success_at = datetime('now'),
           last_error = '',
           consecutive_failures = 0,
           updated_at = datetime('now')
       WHERE provider_key = ?`,
      providerKey
    );
  }

  // Record privacy-clean audit log (zero tokens, zero raw client IDs!)
  await db.run(
    `INSERT INTO audit_logs (actor_email, actor_role, action, target_type, target_id, details_json)
     VALUES (?, 'postback', 'CELLXPERT_POSTBACK_PROCESSED', 'affiliate_webhook_event', ?, ?)`,
    `postback:${providerKey}`,
    externalEventId,
    JSON.stringify({
      brokerSlug: broker.slug,
      event: eventType,
      storedEventType,
      accountingDisposition,
      metricInserted,
      currencyUsed: shouldInsertMetric && metricPendingCommission !== null ? metricCurrency : null,
      country: isoCountry || null,
      usedPreviousToken: matchesPrevious && !matchesPrimary,
    })
  );

  return {
    status: 200,
    body: {
      ok: true,
      duplicate: false,
      brokerSlug: broker.slug,
      event: eventType,
      disposition: accountingDisposition,
      externalEventId,
      recordsUpserted: metricInserted,
    },
  };
}

// =========================================================================
// ADMIN CONFIGURATION & OVERVIEW HELPERS FOR CELLXPERT BROKERS
// =========================================================================

export const upsertCellxpertBrokerConfigSchema = z.object({
  enabled: z.boolean().optional(),
  connectionStatus: z
    .enum(['not_configured', 'awaiting_confirmation', 'connected', 'error', 'disabled'])
    .optional(),
  affiliateId: z.string().trim().max(64).optional(),
  settlementCurrency: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/, 'Settlement currency must be a 3-letter ISO code (e.g. USD, GBP, EUR).')
    .nullable()
    .optional(),
  currencyConfirmed: z.boolean().optional(),
  commissionModel: z
    .enum(['cpa_only', 'cpa_plus_sub_affiliate', 'revshare_only', 'hybrid'])
    .optional(),
  subAffiliateRatePercent: z.number().min(0).max(100).nullable().optional(),
  commissionEventMode: z
    .enum(['audit_only', 'revshare', 'cpa_fallback_if_no_qualified_cpa'])
    .optional(),
  qualifiedCpaRecognizeEarnings: z.boolean().optional(),
  requireTransactionIdForCommission: z.boolean().optional(),
  enabledEvents: z
    .object({
      lead: z.boolean().optional(),
      registration: z.boolean().optional(),
      ftd: z.boolean().optional(),
      qualified_cpa: z.boolean().optional(),
      commission: z.boolean().optional(),
    })
    .optional(),
  allowedHttpMethods: z.array(z.enum(['GET', 'POST'])).min(1).max(2).optional(),
  allowedSourceIps: z
    .array(z.string().trim().regex(/^[0-9a-fA-F:.]{3,45}$/, 'Invalid IP address format.'))
    .max(50)
    .optional(),
  reconciliationMode: z
    .enum(['postback_indicative_reconcile_statements', 'postback_primary'])
    .optional(),
  notes: z.string().trim().max(2000).optional(),
});

async function buildCellxpertBrokerOverviewItem(
  db: YmgAsyncDb,
  broker: { id: number; slug: string; name: string },
  conn: ProviderConnectionRecord | undefined,
  env: AdapterCredentialsEnv,
  baseUrl: string
): Promise<CellxpertBrokerOverviewItem> {
  const providerKey = cellxpertPostbackProviderKey(broker.slug);
  const config = parseCellxpertBrokerConfig(broker.slug, conn?.config_json);
  const secrets = resolveCellxpertBrokerSecrets(broker.slug, env);

  const eventRows = await db.all<{
    event_type: string;
    status: string;
    cnt: number;
    last_received: string | null;
  }>(
    `SELECT event_type, status, COUNT(*) AS cnt, MAX(received_at) AS last_received
     FROM affiliate_webhook_events
     WHERE provider_key = ?
     GROUP BY event_type, status`,
    providerKey
  );

  let totalProcessed = 0;
  let leadCount = 0;
  let registrationCount = 0;
  let ftdCount = 0;
  let qualifiedCpaCount = 0;
  let commissionAuditCount = 0;
  let rejectedCount = 0;
  let lastReceivedAt: string | null = null;

  for (const r of eventRows) {
    const count = Number(r.cnt || 0);
    if (r.last_received && (!lastReceivedAt || r.last_received > lastReceivedAt)) {
      lastReceivedAt = r.last_received;
    }
    if (r.status === 'rejected') {
      rejectedCount += count;
      continue;
    }
    if (r.status === 'processed') {
      totalProcessed += count;
      if (r.event_type === 'lead') leadCount += count;
      else if (r.event_type === 'registration') registrationCount += count;
      else if (r.event_type === 'ftd') ftdCount += count;
      else if (r.event_type === 'qualified_cpa') qualifiedCpaCount += count;
      else if (r.event_type.startsWith('commission')) commissionAuditCount += count;
    }
  }

  const enabled = conn ? conn.enabled === 1 : false;
  let effectiveStatus: ProviderConnectionStatus = conn?.connection_status || 'not_configured';
  if (conn && conn.enabled === 0) {
    effectiveStatus = 'disabled';
  } else if (secrets.liveReady && effectiveStatus !== 'error') {
    effectiveStatus = config.currencyConfirmed ? 'connected' : 'awaiting_confirmation';
  } else if (!secrets.liveReady && effectiveStatus === 'connected') {
    effectiveStatus = 'not_configured';
  }

  return {
    providerKey,
    brokerSlug: broker.slug,
    brokerName: broker.name,
    enabled,
    connectionStatus: effectiveStatus,
    config,
    secrets: {
      authTokenEnvVar: secrets.authTokenEnvVar,
      authTokenPreviousEnvVar: secrets.authTokenPreviousEnvVar,
      authTokenConfigured: secrets.authTokenConfigured,
      authTokenPreviousConfigured: secrets.authTokenPreviousConfigured,
      idHashSecretEnvVar: CELLXPERT_ID_HASH_SECRET_ENV_VAR,
      idHashSecretConfigured: secrets.idHashSecretConfigured,
      liveReady: secrets.liveReady,
    },
    endpointPath: `/api/integrations/postbacks/cellxpert/${broker.slug}`,
    templates: buildCellxpertPostbackTemplates(baseUrl, config),
    eventStats: {
      totalProcessed,
      leadCount,
      registrationCount,
      ftdCount,
      qualifiedCpaCount,
      commissionAuditCount,
      rejectedCount,
      lastReceivedAt,
    },
  };
}

export async function listCellxpertBrokerConfigs(
  db: YmgAsyncDb,
  env: AdapterCredentialsEnv,
  baseUrl: string
): Promise<CellxpertBrokerOverviewItem[]> {
  const conns = await db.all<ProviderConnectionRecord>(
    `SELECT apc.*, b.slug AS broker_slug, b.name AS broker_name
     FROM affiliate_provider_connections apc
     JOIN brokers b ON b.id = apc.broker_id
     WHERE apc.provider_key LIKE 'cellxpert:%'
     ORDER BY CASE WHEN b.slug = 'blackbull-markets' THEN 0 ELSE 1 END, b.name ASC`
  );

  const bySlug = new Map<string, { broker: { id: number; slug: string; name: string }; conn?: ProviderConnectionRecord }>();
  for (const c of conns) {
    if (c.broker_id && c.broker_slug && c.broker_name) {
      bySlug.set(c.broker_slug, {
        broker: { id: c.broker_id, slug: c.broker_slug, name: c.broker_name },
        conn: c,
      });
    }
  }

  // Ensure BlackBull Markets is always surfaced cleanly even on databases that have not yet run seed 0006
  if (!bySlug.has('blackbull-markets')) {
    const bb = await db.get<{ id: number; slug: string; name: string }>(
      "SELECT id, slug, name FROM brokers WHERE slug = 'blackbull-markets'"
    );
    if (bb) {
      bySlug.set(bb.slug, { broker: bb, conn: undefined });
    }
  }

  const items: CellxpertBrokerOverviewItem[] = [];
  for (const entry of bySlug.values()) {
    items.push(
      await buildCellxpertBrokerOverviewItem(db, entry.broker, entry.conn, env, baseUrl)
    );
  }
  return items;
}

export async function upsertCellxpertBrokerConfig(
  db: YmgAsyncDb,
  actor: { email: string; role: string },
  rawBrokerSlug: string,
  rawBody: unknown,
  env: AdapterCredentialsEnv,
  baseUrl: string
): Promise<{ status: number; body: Record<string, unknown> }> {
  const brokerSlug = normalizeBrokerSlug(rawBrokerSlug);
  if (!brokerSlug) {
    return { status: 400, body: { error: 'Invalid broker slug.' } };
  }

  const broker = await db.get<{ id: number; slug: string; name: string }>(
    'SELECT id, slug, name FROM brokers WHERE slug = ?',
    brokerSlug
  );
  if (!broker) {
    return { status: 404, body: { error: `Broker '${brokerSlug}' not found.` } };
  }

  const parsed = upsertCellxpertBrokerConfigSchema.safeParse(rawBody);
  if (!parsed.success) {
    return {
      status: 400,
      body: {
        error: 'Invalid Cellxpert broker configuration.',
        issues: parsed.error.issues.map((i) => i.message),
      },
    };
  }

  const providerKey = cellxpertPostbackProviderKey(broker.slug);
  const existing = await db.get<ProviderConnectionRecord>(
    'SELECT * FROM affiliate_provider_connections WHERE provider_key = ?',
    providerKey
  );
  const current = parseCellxpertBrokerConfig(broker.slug, existing?.config_json);
  const d = parsed.data;

  const nextCurrency =
    d.settlementCurrency !== undefined ? d.settlementCurrency : current.settlementCurrency;
  const nextCurrencyConfirmed =
    d.currencyConfirmed !== undefined
      ? Boolean(d.currencyConfirmed && nextCurrency)
      : Boolean(current.currencyConfirmed && nextCurrency);

  const nextCommissionModel = d.commissionModel ?? current.commissionModel;
  const nextCommissionMode = d.commissionEventMode ?? current.commissionEventMode;

  // Enforce accounting safety guard: RevShare mode cannot be activated on a CPA-only or CPA+sub-affiliate plan
  if (
    nextCommissionMode === 'revshare' &&
    nextCommissionModel !== 'revshare_only' &&
    nextCommissionModel !== 'hybrid'
  ) {
    return {
      status: 400,
      body: {
        error:
          'Commission event mode "revshare" requires commissionModel to be "revshare_only" or "hybrid". Sub-affiliate commissions must not be classified as revenue share.',
      },
    };
  }

  // Enforce accounting safety guard: cannot recognise Qualified CPA earnings before settlement currency is confirmed
  const requestedRecognizeCpa =
    d.qualifiedCpaRecognizeEarnings !== undefined
      ? d.qualifiedCpaRecognizeEarnings
      : current.qualifiedCpaRecognizeEarnings;

  const nextConfig: CellxpertBrokerPostbackConfig = {
    kind: 'cellxpert_postback',
    brokerSlug: broker.slug,
    affiliateId: d.affiliateId !== undefined ? d.affiliateId : current.affiliateId,
    settlementCurrency: nextCurrency,
    currencyConfirmed: nextCurrencyConfirmed,
    commissionModel: nextCommissionModel,
    subAffiliateRatePercent:
      d.subAffiliateRatePercent !== undefined
        ? d.subAffiliateRatePercent
        : current.subAffiliateRatePercent,
    commissionEventMode: nextCommissionMode,
    qualifiedCpaRecognizeEarnings: nextCurrencyConfirmed ? requestedRecognizeCpa : false,
    requireTransactionIdForCommission:
      d.requireTransactionIdForCommission !== undefined
        ? d.requireTransactionIdForCommission
        : current.requireTransactionIdForCommission,
    enabledEvents: {
      lead: d.enabledEvents?.lead ?? current.enabledEvents.lead,
      registration: d.enabledEvents?.registration ?? current.enabledEvents.registration,
      ftd: d.enabledEvents?.ftd ?? current.enabledEvents.ftd,
      qualified_cpa: d.enabledEvents?.qualified_cpa ?? current.enabledEvents.qualified_cpa,
      commission: d.enabledEvents?.commission ?? current.enabledEvents.commission,
    },
    allowedHttpMethods: d.allowedHttpMethods ?? current.allowedHttpMethods,
    allowedSourceIps: d.allowedSourceIps ?? current.allowedSourceIps,
    reconciliationMode: d.reconciliationMode ?? current.reconciliationMode,
    notes: d.notes !== undefined ? d.notes : current.notes,
  };

  const nextEnabled = d.enabled !== undefined ? (d.enabled ? 1 : 0) : existing ? existing.enabled : 1;
  const secrets = resolveCellxpertBrokerSecrets(broker.slug, env);
  const nextStatus: ProviderConnectionStatus =
    d.connectionStatus ??
    (nextEnabled === 0
      ? 'disabled'
      : secrets.liveReady
        ? nextConfig.currencyConfirmed
          ? 'connected'
          : 'awaiting_confirmation'
        : 'not_configured');

  const secretEnvVars = JSON.stringify([
    secrets.authTokenEnvVar,
    CELLXPERT_ID_HASH_SECRET_ENV_VAR,
  ]);
  const capabilities = JSON.stringify([
    'Authenticated Cellxpert S2S postbacks (Lead, Registration, FTD, Qualified CPA, Commission)',
    'Separate persistent pseudonymous ID hashing secret (rotation-safe deduplication)',
    'Currency-confirmed indicative CPA & non-additive Commission overlap safeguards',
  ]);
  const outstandingReq = nextConfig.currencyConfirmed
    ? `Configure ${secrets.authTokenEnvVar} and ${CELLXPERT_ID_HASH_SECRET_ENV_VAR} as Cloudflare Worker Secrets.`
    : `Confirm settlement currency & Commission vs Qualified CPA behaviour with ${broker.name}; configure ${secrets.authTokenEnvVar} and ${CELLXPERT_ID_HASH_SECRET_ENV_VAR} as Cloudflare Worker Secrets.`;

  if (!existing) {
    await db.run(
      `INSERT INTO affiliate_provider_connections (
        provider_key, display_name, adapter_type, broker_id, enabled, connection_status,
        schedule_enabled, schedule_interval_minutes, base_url, config_json,
        secret_env_vars_json, capabilities_json, outstanding_requirements, updated_at
      ) VALUES (?, ?, 'cellxpert', ?, ?, ?, 0, 0, ?, ?, ?, ?, ?, datetime('now'))`,
      providerKey,
      `${broker.name} — Cellxpert S2S Postbacks`,
      broker.id,
      nextEnabled,
      nextStatus,
      `/api/integrations/postbacks/cellxpert/${broker.slug}`,
      JSON.stringify(nextConfig),
      secretEnvVars,
      capabilities,
      outstandingReq
    );
  } else {
    await db.run(
      `UPDATE affiliate_provider_connections
       SET enabled = ?,
           connection_status = ?,
           base_url = ?,
           config_json = ?,
           secret_env_vars_json = ?,
           outstanding_requirements = ?,
           updated_at = datetime('now')
       WHERE provider_key = ?`,
      nextEnabled,
      nextStatus,
      `/api/integrations/postbacks/cellxpert/${broker.slug}`,
      JSON.stringify(nextConfig),
      secretEnvVars,
      outstandingReq,
      providerKey
    );
  }

  await db.run(
    `INSERT INTO audit_logs (actor_email, actor_role, action, target_type, target_id, details_json)
     VALUES (?, ?, 'CELLXPERT_BROKER_CONFIG_UPDATED', 'affiliate_provider_connection', ?, ?)`,
    actor.email,
    actor.role,
    providerKey,
    JSON.stringify({
      brokerSlug: broker.slug,
      enabled: nextEnabled === 1,
      connectionStatus: nextStatus,
      affiliateId: nextConfig.affiliateId,
      settlementCurrency: nextConfig.settlementCurrency,
      currencyConfirmed: nextConfig.currencyConfirmed,
      commissionModel: nextConfig.commissionModel,
      commissionEventMode: nextConfig.commissionEventMode,
      qualifiedCpaRecognizeEarnings: nextConfig.qualifiedCpaRecognizeEarnings,
      enabledEvents: nextConfig.enabledEvents,
    })
  );

  const updatedConn = await db.get<ProviderConnectionRecord>(
    'SELECT * FROM affiliate_provider_connections WHERE provider_key = ?',
    providerKey
  );
  const item = await buildCellxpertBrokerOverviewItem(db, broker, updatedConn, env, baseUrl);
  return { status: 200, body: { ok: true, broker: item } };
}
