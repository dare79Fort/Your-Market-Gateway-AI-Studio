// Phase 4B.3 — Universal Affiliate Provider Adapters & Ingestion Parsers
// Zero Node-only dependencies: runs identically on Express and Cloudflare Workers.
//
// Security & honesty guarantees:
// - NEVER invents endpoints, credentials, or capabilities.
// - Missing credentials fail closed with status 'not_configured' / 'awaiting_confirmation' and mode 'not_connected'.
// - Mock mode is strictly gated to explicit dev/testing opt-in (`allowMock === true`) and marks every record `isSimulated: true`.
// - Every configured external base_url is validated against `isSafeExternalHttpsUrl` (HTTPS only, anti-SSRF).

import {
  fetchImpactActions,
  testImpactConnection,
  type ImpactClientConfig,
} from '../partnerships/impactClient.ts';
import { isSafeExternalHttpsUrl } from './crypto.ts';
import type {
  AdapterCredentialsEnv,
  AdapterSyncResult,
  AdapterTestResult,
  AffiliateProviderAdapter,
  NormalizedPayoutRecord,
  NormalizedPerformanceMetric,
  ProviderAdapterType,
  ProviderConnectionRecord,
} from './types.ts';

function isMockAllowed(env: AdapterCredentialsEnv, explicitAllow?: boolean): boolean {
  if (explicitAllow === true) return true;
  if (env.NODE_ENV === 'production') return false;
  return env.YMG_ALLOW_MOCK_INTEGRATIONS === 'true' || env.YMG_ALLOW_MOCK_IMPACT === 'true';
}

function parseJsonObject(raw: string | null | undefined): Record<string, unknown> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function toNullableNumber(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

function toNullableInt(val: unknown): number | null {
  const n = toNullableNumber(val);
  return n === null ? null : Math.round(n);
}

function normalizeIsoDate(raw: unknown, fallback?: string): string {
  const s = String(raw ?? '').trim();
  const match = s.match(/^(\d{4}-\d{2}-\d{2})/);
  if (match) return match[1];
  const parsed = Date.parse(s);
  if (Number.isFinite(parsed)) {
    return new Date(parsed).toISOString().slice(0, 10);
  }
  return fallback || new Date().toISOString().slice(0, 10);
}

function normalizeCurrency(raw: unknown, fallback = 'USD'): string {
  const s = String(raw ?? '').trim().toUpperCase();
  return /^[A-Z]{3}$/.test(s) ? s : fallback;
}

function inferBrokerSlug(rawNameOrSlug: string, fallbackSlug = 'pepperstone'): string {
  const norm = rawNameOrSlug.toLowerCase().trim();
  const known: Array<[string, string]> = [
    ['pepperstone', 'pepperstone'],
    ['ic markets', 'ic-markets'],
    ['ic-markets', 'ic-markets'],
    ['icmarkets', 'ic-markets'],
    ['blueberry', 'blueberry-markets'],
    ['tickmill', 'tickmill'],
    ['eightcap', 'eightcap'],
    ['blackbull', 'blackbull-markets'],
    ['fusion', 'fusion-markets'],
    ['vantage', 'vantage-fx'],
    ['cmc', 'cmc-markets'],
    ['oanda', 'oanda'],
    ['hfm', 'hfm'],
    ['hotforex', 'hfm'],
    ['xtb', 'xtb'],
    ['xm', 'xm'],
    ['ig ', 'ig'],
    ['ig group', 'ig'],
  ];
  if (norm === 'ig') return 'ig';
  for (const [needle, slug] of known) {
    if (norm.includes(needle)) return slug;
  }
  const clean = norm.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return clean || fallbackSlug;
}

async function fetchJsonWithRetry(
  url: string,
  headers: Record<string, string>,
  maxAttempts = 2
): Promise<{
  ok: boolean;
  status: number;
  data?: unknown;
  error?: string;
  rateLimited?: boolean;
  retryAfterSeconds?: number;
  rateLimitRemaining?: string | null;
}> {
  if (!isSafeExternalHttpsUrl(url)) {
    return {
      ok: false,
      status: 400,
      error: 'Blocked unsafe or non-HTTPS integration endpoint URL.',
    };
  }

  let lastStatus = 502;
  let lastError = 'Unable to reach external affiliate reporting endpoint.';

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const response = await fetch(url, {
        method: 'GET',
        headers: { Accept: 'application/json', ...headers },
        signal: controller.signal,
      });
      const rateLimitRemaining =
        response.headers.get('X-RateLimit-Remaining-hour') ||
        response.headers.get('X-RateLimit-Remaining');

      if (response.status === 429) {
        const retryHeader = response.headers.get('Retry-After');
        const retrySeconds = retryHeader && Number.isFinite(Number(retryHeader))
          ? Math.min(Math.max(Number(retryHeader), 5), 3600)
          : 60;
        return {
          ok: false,
          status: 429,
          rateLimited: true,
          retryAfterSeconds: retrySeconds,
          rateLimitRemaining,
          error: `Provider rate limit reached (HTTP 429). Retry after ${retrySeconds}s.`,
        };
      }

      if (!response.ok) {
        lastStatus = response.status;
        lastError =
          response.status === 401 || response.status === 403
            ? `Provider authentication failed (HTTP ${response.status}). Verify server-side API credentials.`
            : `Provider API responded with HTTP ${response.status}.`;
        if (response.status >= 500 && attempt < maxAttempts) {
          await new Promise((r) => setTimeout(r, 250 * attempt));
          continue;
        }
        return { ok: false, status: response.status, error: lastError, rateLimitRemaining };
      }

      const data = await response.json();
      return { ok: true, status: response.status, data, rateLimitRemaining };
    } catch (err) {
      lastStatus = 502;
      lastError =
        err instanceof Error && err.name === 'AbortError'
          ? 'External affiliate API request timed out after 12 seconds.'
          : 'Network error while contacting external affiliate API.';
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 250 * attempt));
        continue;
      }
    } finally {
      clearTimeout(timer);
    }
  }

  return { ok: false, status: lastStatus, error: lastError };
}

// --- 1. IMPACT.COM ADAPTER (extends existing Phase 4B Impact.com v16 client) ---
export const impactProviderAdapter: AffiliateProviderAdapter = {
  adapterType: 'impact',

  async testConnection(connection, env): Promise<AdapterTestResult> {
    const cfg: ImpactClientConfig = {
      accountSid: env.IMPACT_ACCOUNT_SID,
      authToken: env.IMPACT_AUTH_TOKEN,
      allowMock: isMockAllowed(env),
    };
    const res = await testImpactConnection(cfg);
    return {
      ok: res.ok,
      providerKey: connection.provider_key,
      status: res.ok ? 'connected' : res.mode === 'not_connected' ? 'not_configured' : 'error',
      mode: res.mode,
      httpStatus: res.httpStatus,
      message: res.message,
      rateLimitRemaining: res.rateLimitRemaining,
      checkedAt: res.checkedAt,
    };
  },

  async syncIncremental(connection, env, options): Promise<AdapterSyncResult> {
    const allowMock = isMockAllowed(env, options?.allowMock);
    const cfg: ImpactClientConfig = {
      accountSid: env.IMPACT_ACCOUNT_SID,
      authToken: env.IMPACT_AUTH_TOKEN,
      allowMock,
    };
    const startDate =
      options?.startDate ||
      connection.sync_cursor ||
      new Date(Date.now() - 30 * 86400_000).toISOString().slice(0, 10);
    const endDate = options?.endDate || new Date().toISOString().slice(0, 10);

    const actionsRes = await fetchImpactActions(cfg, { startDate, endDate, pageSize: 100 });
    if (!actionsRes.ok) {
      return {
        ok: false,
        providerKey: connection.provider_key,
        mode: actionsRes.mode,
        httpStatus: actionsRes.httpStatus || (actionsRes.mode === 'not_connected' ? 503 : 502),
        metrics: [],
        payouts: [],
        nextCursor: connection.sync_cursor,
        rateLimited: actionsRes.httpStatus === 429,
        retryAfterSeconds: actionsRes.retryAfterSeconds,
        error: actionsRes.error || 'Impact.com actions synchronisation failed.',
      };
    }

    const metrics: NormalizedPerformanceMetric[] = actionsRes.actions.map((a) => {
      const state = a.state.toUpperCase();
      const isApproved = state === 'APPROVED';
      const isPending = state === 'PENDING';
      const isPaid = state === 'PAID';
      return {
        providerKey: connection.provider_key,
        brokerSlug: inferBrokerSlug(a.campaignName || a.matchedBrokerSlugHint, 'pepperstone'),
        metricDate: normalizeIsoDate(a.eventDate, endDate),
        externalRecordId: `impact-action-${a.actionId}`,
        sourceType: 'api',
        isSimulated: actionsRes.mode === 'mock',
        reportingCurrency: normalizeCurrency(a.currency, 'USD'),
        clicks: null,
        registrations: null,
        qualifiedConversions: 1,
        ftdCount: a.actionTrackerName.toLowerCase().includes('ftd') || a.actionTrackerName.toLowerCase().includes('deposit') ? 1 : null,
        tradingVolume: null,
        cpaCommission: a.payout,
        revshareCommission: null,
        pendingCommission: isPending ? a.payout : 0,
        approvedCommission: isApproved ? a.payout : 0,
        paidCommission: isPaid ? a.payout : 0,
        notes: `Impact.com action (${a.state}) · ${a.campaignName}`,
        rawReference: a.actionId,
      };
    });

    return {
      ok: true,
      providerKey: connection.provider_key,
      mode: actionsRes.mode,
      httpStatus: 200,
      metrics,
      payouts: [],
      nextCursor: endDate,
      summaryNote: `Retrieved ${metrics.length} Impact.com action record(s) from ${startDate} to ${endDate} (${actionsRes.mode}).`,
    };
  },
};

// --- 2. CELLXPERT ADAPTER (REST reporting when broker enables endpoint + S2S postbacks) ---
export const cellxpertProviderAdapter: AffiliateProviderAdapter = {
  adapterType: 'cellxpert',

  async testConnection(connection, env): Promise<AdapterTestResult> {
    const checkedAt = new Date().toISOString();
    const apiKey = (env.CELLXPERT_API_KEY || '').trim();
    const baseUrl = (env.CELLXPERT_API_BASE_URL || connection.base_url || '').trim();

    if (!apiKey || !baseUrl) {
      return {
        ok: false,
        providerKey: connection.provider_key,
        status: 'awaiting_confirmation',
        mode: 'not_connected',
        httpStatus: 503,
        message:
          'Cellxpert REST reporting is not connected. Confirm partner API enablement with the broker (e.g., Vantage or Eightcap) and configure CELLXPERT_API_BASE_URL and CELLXPERT_API_KEY as server secrets. Signed S2S postbacks remain available separately.',
        checkedAt,
      };
    }

    if (!isSafeExternalHttpsUrl(baseUrl)) {
      return {
        ok: false,
        providerKey: connection.provider_key,
        status: 'error',
        mode: 'live',
        httpStatus: 400,
        message: 'Configured Cellxpert base URL must be a valid public https:// endpoint.',
        checkedAt,
      };
    }

    const res = await fetchJsonWithRetry(baseUrl, { Authorization: `Bearer ${apiKey}`, 'X-API-Key': apiKey }, 1);
    return {
      ok: res.ok,
      providerKey: connection.provider_key,
      status: res.ok ? 'connected' : 'error',
      mode: 'live',
      httpStatus: res.status,
      message: res.ok
        ? 'Connected to configured Cellxpert reporting API endpoint.'
        : res.error || 'Cellxpert connection test failed.',
      rateLimitRemaining: res.rateLimitRemaining,
      checkedAt,
    };
  },

  async syncIncremental(connection, env, options): Promise<AdapterSyncResult> {
    const apiKey = (env.CELLXPERT_API_KEY || '').trim();
    const baseUrl = (env.CELLXPERT_API_BASE_URL || connection.base_url || '').trim();
    const startDate =
      options?.startDate ||
      connection.sync_cursor ||
      new Date(Date.now() - 30 * 86400_000).toISOString().slice(0, 10);
    const endDate = options?.endDate || new Date().toISOString().slice(0, 10);

    if (!apiKey || !baseUrl) {
      if (isMockAllowed(env, options?.allowMock)) {
        return {
          ok: true,
          providerKey: connection.provider_key,
          mode: 'mock',
          httpStatus: 200,
          metrics: [
            {
              providerKey: connection.provider_key,
              brokerSlug: 'vantage-fx',
              metricDate: endDate,
              externalRecordId: `mock-cellxpert-${endDate}`,
              sourceType: 'api',
              isSimulated: true,
              reportingCurrency: 'USD',
              clicks: 12,
              registrations: 2,
              qualifiedConversions: 1,
              ftdCount: 1,
              tradingVolume: 4.5,
              cpaCommission: 250,
              revshareCommission: null,
              pendingCommission: 250,
              approvedCommission: 0,
              paidCommission: 0,
              notes: 'Simulated Cellxpert test record (non-production mock)',
              rawReference: 'mock-cellxpert',
            },
          ],
          payouts: [],
          nextCursor: endDate,
          summaryNote: 'Simulated Cellxpert sync (dev/test mock mode only).',
        };
      }
      return {
        ok: false,
        providerKey: connection.provider_key,
        mode: 'not_connected',
        httpStatus: 503,
        metrics: [],
        payouts: [],
        nextCursor: connection.sync_cursor,
        error:
          'Cellxpert REST API is not connected (CELLXPERT_API_BASE_URL and CELLXPERT_API_KEY are not configured).',
      };
    }

    const separator = baseUrl.includes('?') ? '&' : '?';
    const url = `${baseUrl}${separator}from=${encodeURIComponent(startDate)}&to=${encodeURIComponent(endDate)}`;
    const res = await fetchJsonWithRetry(url, { Authorization: `Bearer ${apiKey}`, 'X-API-Key': apiKey });
    if (!res.ok) {
      return {
        ok: false,
        providerKey: connection.provider_key,
        mode: 'live',
        httpStatus: res.status,
        metrics: [],
        payouts: [],
        nextCursor: connection.sync_cursor,
        rateLimited: res.rateLimited,
        retryAfterSeconds: res.retryAfterSeconds,
        error: res.error,
      };
    }

    const rows = extractRowArray(res.data);
    const metrics = rows.map((row, idx) =>
      normalizeGenericApiRow(row, connection.provider_key, connection.broker_slug || 'vantage-fx', endDate, idx)
    );

    return {
      ok: true,
      providerKey: connection.provider_key,
      mode: 'live',
      httpStatus: res.status,
      metrics,
      payouts: [],
      nextCursor: endDate,
      summaryNote: `Synced ${metrics.length} Cellxpert reporting record(s) from ${startDate} to ${endDate}.`,
    };
  },
};

// --- 3. DIRECT BROKER API & NETWORK API & SCHEDULED FEED ADAPTERS ---
function resolveSecretForConnection(connection: ProviderConnectionRecord, env: AdapterCredentialsEnv): {
  apiKey: string;
  baseUrl: string;
  missingNames: string[];
} {
  if (connection.provider_key === 'hfm-direct') {
    const apiKey = (env.HFM_AFFILIATE_API_KEY || '').trim();
    const baseUrl = (env.HFM_AFFILIATE_API_BASE_URL || connection.base_url || '').trim();
    const missing: string[] = [];
    if (!apiKey) missing.push('HFM_AFFILIATE_API_KEY');
    if (!baseUrl) missing.push('HFM_AFFILIATE_API_BASE_URL (or configured base URL)');
    return { apiKey, baseUrl, missingNames: missing };
  }
  if (connection.adapter_type === 'network_api') {
    const apiKey = (env.NETWORK_API_KEY || '').trim();
    const baseUrl = (connection.base_url || '').trim();
    const missing: string[] = [];
    if (!apiKey) missing.push('NETWORK_API_KEY');
    if (!baseUrl) missing.push('Endpoint base_url');
    return { apiKey, baseUrl, missingNames: missing };
  }
  if (connection.adapter_type === 'scheduled_feed') {
    const apiKey = (env.SCHEDULED_FEED_API_KEY || '').trim();
    const baseUrl = (connection.base_url || '').trim();
    const missing: string[] = [];
    if (!baseUrl) missing.push('Scheduled Feed HTTPS URL');
    return { apiKey, baseUrl, missingNames: missing };
  }
  const apiKey = (env.DIRECT_BROKER_API_KEY || '').trim();
  const baseUrl = (connection.base_url || '').trim();
  const missing: string[] = [];
  if (!apiKey) missing.push('DIRECT_BROKER_API_KEY');
  if (!baseUrl) missing.push('Endpoint base_url');
  return { apiKey, baseUrl, missingNames: missing };
}

function createConfigurableRestAdapter(adapterType: 'direct_api' | 'network_api' | 'scheduled_feed'): AffiliateProviderAdapter {
  return {
    adapterType,

    async testConnection(connection, env): Promise<AdapterTestResult> {
      const checkedAt = new Date().toISOString();
      const { apiKey, baseUrl, missingNames } = resolveSecretForConnection(connection, env);
      if (missingNames.length > 0) {
        return {
          ok: false,
          providerKey: connection.provider_key,
          status: 'not_configured',
          mode: 'not_connected',
          httpStatus: 503,
          message: `${connection.display_name} is Not Connected. Missing required configuration: ${missingNames.join(', ')}.`,
          checkedAt,
        };
      }
      if (!isSafeExternalHttpsUrl(baseUrl)) {
        return {
          ok: false,
          providerKey: connection.provider_key,
          status: 'error',
          mode: 'live',
          httpStatus: 400,
          message: 'Endpoint URL must be a valid public https:// URL.',
          checkedAt,
        };
      }

      const cfg = parseJsonObject(connection.config_json);
      const authHeader = typeof cfg.authHeader === 'string' && cfg.authHeader ? cfg.authHeader : 'Authorization';
      const authScheme = typeof cfg.authScheme === 'string' ? cfg.authScheme : 'Bearer';
      const headers: Record<string, string> = {};
      if (apiKey) {
        headers[authHeader] = authScheme ? `${authScheme} ${apiKey}` : apiKey;
      }

      const res = await fetchJsonWithRetry(baseUrl, headers, 1);
      return {
        ok: res.ok,
        providerKey: connection.provider_key,
        status: res.ok ? 'connected' : 'error',
        mode: 'live',
        httpStatus: res.status,
        message: res.ok
          ? `Connected to ${connection.display_name} successfully.`
          : res.error || `Connection test failed for ${connection.display_name}.`,
        rateLimitRemaining: res.rateLimitRemaining,
        checkedAt,
      };
    },

    async syncIncremental(connection, env, options): Promise<AdapterSyncResult> {
      const { apiKey, baseUrl, missingNames } = resolveSecretForConnection(connection, env);
      const startDate =
        options?.startDate ||
        connection.sync_cursor ||
        new Date(Date.now() - 30 * 86400_000).toISOString().slice(0, 10);
      const endDate = options?.endDate || new Date().toISOString().slice(0, 10);

      if (missingNames.length > 0) {
        return {
          ok: false,
          providerKey: connection.provider_key,
          mode: 'not_connected',
          httpStatus: 503,
          metrics: [],
          payouts: [],
          nextCursor: connection.sync_cursor,
          error: `${connection.display_name} is Not Connected (${missingNames.join(', ')} missing).`,
        };
      }

      const cfg = parseJsonObject(connection.config_json);
      const authHeader = typeof cfg.authHeader === 'string' && cfg.authHeader ? cfg.authHeader : 'Authorization';
      const authScheme = typeof cfg.authScheme === 'string' ? cfg.authScheme : 'Bearer';
      const headers: Record<string, string> = {};
      if (apiKey) {
        headers[authHeader] = authScheme ? `${authScheme} ${apiKey}` : apiKey;
      }

      const sep = baseUrl.includes('?') ? '&' : '?';
      const url = `${baseUrl}${sep}startDate=${encodeURIComponent(startDate)}&endDate=${encodeURIComponent(endDate)}`;
      const res = await fetchJsonWithRetry(url, headers);
      if (!res.ok) {
        return {
          ok: false,
          providerKey: connection.provider_key,
          mode: 'live',
          httpStatus: res.status,
          metrics: [],
          payouts: [],
          nextCursor: connection.sync_cursor,
          rateLimited: res.rateLimited,
          retryAfterSeconds: res.retryAfterSeconds,
          error: res.error,
        };
      }

      const rows = extractRowArray(res.data);
      const defaultBrokerSlug = connection.broker_slug || (connection.provider_key === 'hfm-direct' ? 'hfm' : 'pepperstone');
      const metrics = rows.map((row, idx) =>
        normalizeGenericApiRow(row, connection.provider_key, defaultBrokerSlug, endDate, idx)
      );

      return {
        ok: true,
        providerKey: connection.provider_key,
        mode: 'live',
        httpStatus: res.status,
        metrics,
        payouts: [],
        nextCursor: endDate,
        summaryNote: `Synced ${metrics.length} record(s) from ${connection.display_name}.`,
      };
    },
  };
}

// --- 4. PASSIVE ADAPTERS (Webhook, CSV Import, Email-Derived) ---
function createPassiveAdapter(
  adapterType: 'webhook' | 'csv_import' | 'email_derived',
  readyCheck: (env: AdapterCredentialsEnv) => { ready: boolean; message: string }
): AffiliateProviderAdapter {
  return {
    adapterType,
    async testConnection(connection, env): Promise<AdapterTestResult> {
      const check = readyCheck(env);
      return {
        ok: check.ready,
        providerKey: connection.provider_key,
        status: check.ready ? 'connected' : 'not_configured',
        mode: check.ready ? 'live' : 'not_connected',
        httpStatus: check.ready ? 200 : 503,
        message: check.message,
        checkedAt: new Date().toISOString(),
      };
    },
    async syncIncremental(connection): Promise<AdapterSyncResult> {
      return {
        ok: true,
        providerKey: connection.provider_key,
        mode: 'live',
        httpStatus: 200,
        metrics: [],
        payouts: [],
        nextCursor: connection.sync_cursor,
        summaryNote: `${connection.display_name} is push/import-driven; use its dedicated webhook or import endpoint.`,
      };
    },
  };
}

const ADAPTER_REGISTRY: Record<ProviderAdapterType, AffiliateProviderAdapter> = {
  impact: impactProviderAdapter,
  cellxpert: cellxpertProviderAdapter,
  direct_api: createConfigurableRestAdapter('direct_api'),
  network_api: createConfigurableRestAdapter('network_api'),
  scheduled_feed: createConfigurableRestAdapter('scheduled_feed'),
  webhook: createPassiveAdapter('webhook', (env) => {
    const hasSecret = Boolean(
      env.YMG_WEBHOOK_SECRET ||
        env.YMG_WEBHOOK_SECRET_CELLXPERT ||
        env.YMG_WEBHOOK_SECRET_IMPACT ||
        env.YMG_WEBHOOK_SECRET_XM ||
        env.YMG_WEBHOOK_SECRET_BLACKBULL
    );
    return hasSecret
      ? {
          ready: true,
          message:
            'Webhook/postback ingestion endpoint is ready with HMAC-SHA256 verification and replay protection.',
        }
      : {
          ready: false,
          message:
            'Webhook endpoint is active but fail-closed until YMG_WEBHOOK_SECRET (or a provider-specific secret) is set.',
        };
  }),
  csv_import: createPassiveAdapter('csv_import', () => ({
    ready: true,
    message: 'CSV Partner Statement Importer is ready for immediate use.',
  })),
  email_derived: createPassiveAdapter('email_derived', () => ({
    ready: true,
    message: 'Structured Email-Derived Report Importer is ready for immediate use.',
  })),
};

export function getProviderAdapter(adapterType: ProviderAdapterType): AffiliateProviderAdapter {
  return ADAPTER_REGISTRY[adapterType] || ADAPTER_REGISTRY.direct_api;
}

function extractRowArray(data: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(data)) {
    return data.filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'));
  }
  if (data && typeof data === 'object') {
    const obj = data as Record<string, unknown>;
    for (const key of ['data', 'records', 'rows', 'items', 'performance', 'results', 'Actions', 'Conversions']) {
      if (Array.isArray(obj[key])) {
        return (obj[key] as unknown[]).filter(
          (r): r is Record<string, unknown> => Boolean(r && typeof r === 'object')
        );
      }
    }
  }
  return [];
}

function normalizeGenericApiRow(
  row: Record<string, unknown>,
  providerKey: string,
  defaultBrokerSlug: string,
  fallbackDate: string,
  index: number
): NormalizedPerformanceMetric {
  const metricDate = normalizeIsoDate(row.metric_date ?? row.date ?? row.event_date ?? row.period, fallbackDate);
  const brokerSlug = inferBrokerSlug(
    String(row.broker_slug ?? row.broker ?? row.brand ?? defaultBrokerSlug),
    defaultBrokerSlug
  );
  const externalRecordId = String(
    row.external_record_id ?? row.transaction_id ?? row.id ?? `${providerKey}-${brokerSlug}-${metricDate}-${index}`
  ).slice(0, 160);

  return {
    providerKey,
    brokerSlug,
    metricDate,
    externalRecordId,
    sourceType: 'api',
    isSimulated: false,
    reportingCurrency: normalizeCurrency(row.reporting_currency ?? row.currency, 'USD'),
    clicks: toNullableInt(row.clicks),
    registrations: toNullableInt(row.registrations ?? row.signups ?? row.leads),
    qualifiedConversions: toNullableInt(row.qualified_conversions ?? row.conversions ?? row.qualified_accounts),
    ftdCount: toNullableInt(row.ftd_count ?? row.ftds ?? row.first_time_deposits),
    tradingVolume: toNullableNumber(row.trading_volume ?? row.lots ?? row.volume),
    cpaCommission: toNullableNumber(row.cpa_commission ?? row.cpa ?? row.commission),
    revshareCommission: toNullableNumber(row.revshare_commission ?? row.revenue_share ?? row.revshare),
    pendingCommission: toNullableNumber(row.pending_commission ?? row.pending),
    approvedCommission: toNullableNumber(row.approved_commission ?? row.approved),
    paidCommission: toNullableNumber(row.paid_commission ?? row.paid),
    notes: typeof row.notes === 'string' ? row.notes.slice(0, 500) : '',
    rawReference: String(row.reference ?? externalRecordId).slice(0, 160),
  };
}

// --- 5. WEBHOOK / POSTBACK PAYLOAD NORMALISER ---
export function normalizeWebhookPostback(
  providerKey: string,
  payload: Record<string, unknown>
): {
  externalEventId: string;
  eventType: string;
  metric: NormalizedPerformanceMetric;
} {
  const eventType = String(payload.event_type ?? payload.event ?? payload.type ?? 'conversion')
    .trim()
    .toLowerCase()
    .slice(0, 64);

  const externalEventId = String(
    payload.external_event_id ??
      payload.event_id ??
      payload.transaction_id ??
      payload.action_id ??
      payload.click_id ??
      ''
  ).trim();

  if (!externalEventId) {
    throw new Error('Webhook payload must include a stable event identifier (external_event_id, transaction_id, or event_id).');
  }

  const brokerSlug = inferBrokerSlug(
    String(payload.broker_slug ?? payload.broker ?? payload.brand ?? payload.campaign ?? providerKey),
    providerKey
  );
  const metricDate = normalizeIsoDate(payload.metric_date ?? payload.event_date ?? payload.date);
  const currency = normalizeCurrency(payload.reporting_currency ?? payload.currency, 'USD');

  const isClick = eventType.includes('click');
  const isReg = eventType.includes('reg') || eventType.includes('signup') || eventType.includes('lead');
  const isFtd = eventType.includes('ftd') || eventType.includes('deposit');
  const isConv = eventType.includes('conv') || eventType.includes('qualif') || isFtd || eventType.includes('cpa');

  const payout = toNullableNumber(payload.payout ?? payload.cpa_commission ?? payload.commission ?? payload.amount);
  const status = String(payload.status ?? 'pending').trim().toLowerCase();

  const metric: NormalizedPerformanceMetric = {
    providerKey,
    brokerSlug,
    metricDate,
    externalRecordId: `wh-${providerKey}-${externalEventId}`.slice(0, 160),
    sourceType: 'webhook',
    isSimulated: false,
    reportingCurrency: currency,
    clicks: toNullableInt(payload.clicks) ?? (isClick ? 1 : null),
    registrations: toNullableInt(payload.registrations) ?? (isReg ? 1 : null),
    qualifiedConversions: toNullableInt(payload.qualified_conversions) ?? (isConv ? 1 : null),
    ftdCount: toNullableInt(payload.ftd_count) ?? (isFtd ? 1 : null),
    tradingVolume: toNullableNumber(payload.trading_volume ?? payload.volume),
    cpaCommission:
      toNullableNumber(payload.cpa_commission) ??
      (eventType.includes('revshare') ? null : payout),
    revshareCommission:
      toNullableNumber(payload.revshare_commission) ??
      (eventType.includes('revshare') ? payout : null),
    pendingCommission:
      toNullableNumber(payload.pending_commission) ??
      (payout !== null && status === 'pending' ? payout : null),
    approvedCommission:
      toNullableNumber(payload.approved_commission) ??
      (payout !== null && status === 'approved' ? payout : null),
    paidCommission:
      toNullableNumber(payload.paid_commission) ??
      (payout !== null && status === 'paid' ? payout : null),
    notes: `Signed webhook event (${eventType})`,
    rawReference: externalEventId.slice(0, 160),
  };

  return { externalEventId, eventType, metric };
}

// --- 6. RFC-4180 CSV PERFORMANCE REPORT PARSER ---
function parseCsvLines(csvText: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  const clean = csvText.replace(/^\uFEFF/, '');
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    const next = clean[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell.trim());
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
      cell = '';
      i++;
    } else if (ch === '\n') {
      row.push(cell.trim());
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell.trim());
    if (row.some((c) => c !== '')) rows.push(row);
  }
  return rows;
}

export function parseAffiliateCsvReport(params: {
  csvText: string;
  defaultBrokerSlug?: string;
  providerKey?: string;
}): { metrics: NormalizedPerformanceMetric[]; errors: string[] } {
  const lines = parseCsvLines(params.csvText || '');
  if (lines.length < 2) {
    return { metrics: [], errors: ['CSV must include a header row and at least one data row.'] };
  }

  const headers = lines[0].map((h) => h.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, ''));
  const providerKey = params.providerKey || 'csv-report-import';
  const metrics: NormalizedPerformanceMetric[] = [];
  const errors: string[] = [];

  for (let idx = 1; idx < lines.length; idx++) {
    const cells = lines[idx];
    const obj: Record<string, string> = {};
    headers.forEach((h, col) => {
      obj[h] = cells[col] ?? '';
    });

    const rawBroker = obj.broker_slug || obj.broker || obj.brand || params.defaultBrokerSlug || '';
    if (!rawBroker) {
      errors.push(`Row ${idx + 1}: missing broker_slug/broker column and no default broker selected.`);
      continue;
    }
    const rawDate = obj.metric_date || obj.date || obj.period_date || obj.period;
    if (!rawDate) {
      errors.push(`Row ${idx + 1}: missing date/metric_date column.`);
      continue;
    }
    const brokerSlug = inferBrokerSlug(rawBroker, rawBroker);
    const metricDate = normalizeIsoDate(rawDate);
    const currency = normalizeCurrency(obj.reporting_currency || obj.currency, 'USD');
    const externalRecordId =
      obj.external_record_id ||
      obj.transaction_id ||
      obj.reference ||
      `csv-${brokerSlug}-${metricDate}-${currency}-${obj.clicks || 'x'}-${obj.cpa_commission || obj.commission || 'x'}`;

    metrics.push({
      providerKey,
      brokerSlug,
      metricDate,
      externalRecordId: externalRecordId.slice(0, 160),
      sourceType: 'csv',
      isSimulated: false,
      reportingCurrency: currency,
      clicks: toNullableInt(obj.clicks),
      registrations: toNullableInt(obj.registrations || obj.signups),
      qualifiedConversions: toNullableInt(obj.qualified_conversions || obj.conversions || obj.qualified_accounts),
      ftdCount: toNullableInt(obj.ftd_count || obj.ftds),
      tradingVolume: toNullableNumber(obj.trading_volume || obj.volume || obj.lots),
      cpaCommission: toNullableNumber(obj.cpa_commission || obj.cpa || obj.commission),
      revshareCommission: toNullableNumber(obj.revshare_commission || obj.revshare || obj.revenue_share),
      pendingCommission: toNullableNumber(obj.pending_commission || obj.pending),
      approvedCommission: toNullableNumber(obj.approved_commission || obj.approved),
      paidCommission: toNullableNumber(obj.paid_commission || obj.paid),
      notes: (obj.notes || 'Imported from partner CSV statement').slice(0, 500),
      rawReference: (obj.reference || externalRecordId).slice(0, 160),
    });
  }

  return { metrics, errors };
}

// --- 7. STRUCTURED EMAIL-DERIVED REPORT PARSER ---
export function normalizeEmailDerivedImport(params: {
  sourceSubject?: string;
  sourceDate?: string;
  records: Array<Record<string, unknown>>;
  payouts?: Array<Record<string, unknown>>;
}): { metrics: NormalizedPerformanceMetric[]; payouts: NormalizedPayoutRecord[] } {
  const providerKey = 'email-derived-import';
  const subjectNote = params.sourceSubject ? `Email statement: ${params.sourceSubject.slice(0, 180)}` : 'Structured email-derived statement';

  const metrics: NormalizedPerformanceMetric[] = (params.records || []).map((rec, idx) => {
    const brokerSlug = inferBrokerSlug(String(rec.broker_slug ?? rec.broker ?? ''), '');
    if (!brokerSlug) {
      throw new Error(`Email record #${idx + 1} is missing broker_slug.`);
    }
    const metricDate = normalizeIsoDate(rec.metric_date ?? rec.date ?? params.sourceDate);
    const currency = normalizeCurrency(rec.reporting_currency ?? rec.currency, 'USD');
    const externalRecordId = String(
      rec.external_record_id ?? rec.reference ?? `email-${brokerSlug}-${metricDate}-${currency}-${idx}`
    ).slice(0, 160);

    return {
      providerKey,
      brokerSlug,
      metricDate,
      externalRecordId,
      sourceType: 'email',
      isSimulated: false,
      reportingCurrency: currency,
      clicks: toNullableInt(rec.clicks),
      registrations: toNullableInt(rec.registrations),
      qualifiedConversions: toNullableInt(rec.qualified_conversions),
      ftdCount: toNullableInt(rec.ftd_count),
      tradingVolume: toNullableNumber(rec.trading_volume),
      cpaCommission: toNullableNumber(rec.cpa_commission),
      revshareCommission: toNullableNumber(rec.revshare_commission),
      pendingCommission: toNullableNumber(rec.pending_commission),
      approvedCommission: toNullableNumber(rec.approved_commission),
      paidCommission: toNullableNumber(rec.paid_commission),
      notes: typeof rec.notes === 'string' && rec.notes.trim() ? rec.notes.trim().slice(0, 500) : subjectNote,
      rawReference: externalRecordId,
    };
  });

  const payouts: NormalizedPayoutRecord[] = (params.payouts || []).map((p, idx) => {
    const brokerSlug = inferBrokerSlug(String(p.broker_slug ?? p.broker ?? ''), '');
    if (!brokerSlug) {
      throw new Error(`Email payout #${idx + 1} is missing broker_slug.`);
    }
    const payoutDate = normalizeIsoDate(p.payout_date ?? p.date ?? params.sourceDate);
    const amount = Number(p.amount);
    if (!Number.isFinite(amount) || amount < 0) {
      throw new Error(`Email payout #${idx + 1} has an invalid amount.`);
    }
    const rawStatus = String(p.status ?? 'paid').toLowerCase();
    const status: NormalizedPayoutRecord['status'] =
      rawStatus === 'pending' || rawStatus === 'approved' || rawStatus === 'paid' || rawStatus === 'reversed'
        ? rawStatus
        : 'paid';

    return {
      providerKey,
      brokerSlug,
      externalPayoutId: String(p.external_payout_id ?? p.reference_code ?? `email-payout-${brokerSlug}-${payoutDate}-${idx}`).slice(0, 160),
      payoutDate,
      reportingCurrency: normalizeCurrency(p.reporting_currency ?? p.currency, 'USD'),
      amount,
      status,
      paymentMethod: String(p.payment_method ?? 'Bank transfer').slice(0, 80),
      referenceCode: String(p.reference_code ?? '').slice(0, 120),
      isSimulated: false,
    };
  });

  return { metrics, payouts };
}
