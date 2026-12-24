// Phase 4B.3 — Cloudflare Worker Handlers for External Assistant API, Signed Webhooks,
// Universal Affiliate Integrations, Unified Commercial Reporting & Scheduled Cron Sync.

import type { WorkerEnv, YmgAsyncDb } from './db.ts';
import type { AuthenticatedAdmin } from './crypto.ts';
import { hasAllowedRole } from './crypto.ts';
import { jsonResponse, readJsonBody } from './http.ts';
import { buildExternalAssistantOpenApiSpec } from '../shared/integrations/openapi.ts';
import {
  authenticateExternalBearerToken,
  getExternalPartnershipBySlug,
  listExternalPartnerships,
  updateExternalPartnershipSingle,
  updateExternalPartnershipsBatch,
} from '../shared/integrations/externalAssistantService.ts';
import {
  createExternalApiToken,
  getIntegrationsOverview,
  getUnifiedCommercialReport,
  importCsvAffiliateReport,
  importEmailDerivedAffiliateReport,
  ingestSignedWebhook,
  revokeExternalApiToken,
  runProviderSync,
  runScheduledIntegrationsSync,
  testProviderConnection,
  updateBrokerApiDiscovery,
  updateProviderConnection,
} from '../shared/integrations/integrationService.ts';
import {
  ingestCellxpertPostback,
  listCellxpertBrokerConfigs,
  upsertCellxpertBrokerConfig,
} from '../shared/integrations/cellxpertPostback.ts';
import type { AdapterCredentialsEnv } from '../shared/integrations/types.ts';
import { BASELINE_USD_RATES } from '../shared/tools/instruments.ts';

const NO_STORE = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, private',
  Pragma: 'no-cache',
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
};

const POSTBACK_NO_STORE = {
  ...NO_STORE,
  'Referrer-Policy': 'no-referrer',
};

function workerToAdapterEnv(env: WorkerEnv): AdapterCredentialsEnv {
  const out: AdapterCredentialsEnv = {
    IMPACT_ACCOUNT_SID: env.IMPACT_ACCOUNT_SID,
    IMPACT_AUTH_TOKEN: env.IMPACT_AUTH_TOKEN,
    CELLXPERT_API_KEY: env.CELLXPERT_API_KEY,
    CELLXPERT_API_BASE_URL: env.CELLXPERT_API_BASE_URL,
    HFM_AFFILIATE_API_KEY: env.HFM_AFFILIATE_API_KEY,
    HFM_AFFILIATE_API_BASE_URL: env.HFM_AFFILIATE_API_BASE_URL,
    DIRECT_BROKER_API_KEY: env.DIRECT_BROKER_API_KEY,
    NETWORK_API_KEY: env.NETWORK_API_KEY,
    SCHEDULED_FEED_API_KEY: env.SCHEDULED_FEED_API_KEY,
    YMG_WEBHOOK_SECRET: env.YMG_WEBHOOK_SECRET,
    YMG_WEBHOOK_SECRET_CELLXPERT: env.YMG_WEBHOOK_SECRET_CELLXPERT,
    YMG_WEBHOOK_SECRET_IMPACT: env.YMG_WEBHOOK_SECRET_IMPACT,
    YMG_WEBHOOK_SECRET_XM: env.YMG_WEBHOOK_SECRET_XM,
    YMG_WEBHOOK_SECRET_BLACKBULL: env.YMG_WEBHOOK_SECRET_BLACKBULL,
    YMG_POSTBACK_ID_HASH_SECRET: env.YMG_POSTBACK_ID_HASH_SECRET,
    YMG_ALLOW_MOCK_IMPACT: env.YMG_ALLOW_MOCK_IMPACT,
    YMG_ALLOW_MOCK_INTEGRATIONS: env.YMG_ALLOW_MOCK_INTEGRATIONS,
    NODE_ENV: 'production',
  };
  for (const [k, v] of Object.entries(env as Record<string, unknown>)) {
    if (k.startsWith('YMG_CELLXPERT_POSTBACK_TOKEN_') && typeof v === 'string') {
      out[k] = v;
    }
  }
  return out;
}

// =========================================================================
// 1. EXTERNAL ASSISTANT API (/api/external/v1/*)
// =========================================================================
export async function handleExternalApiRequest(
  request: Request,
  url: URL,
  db: YmgAsyncDb,
  env: WorkerEnv
): Promise<Response | null> {
  const { pathname } = url;
  if (!pathname.startsWith('/api/external/v1')) return null;
  const method = request.method.toUpperCase();

  if (method === 'GET' && pathname === '/api/external/v1/openapi.json') {
    const baseUrl = env.APP_URL || `${url.protocol}//${url.host}`;
    return jsonResponse(buildExternalAssistantOpenApiSpec(baseUrl), 200, {
      'Cache-Control': 'public, max-age=300',
    });
  }

  const auth = await authenticateExternalBearerToken(db, request.headers.get('Authorization'));
  if (!auth.ok) {
    return jsonResponse({ error: auth.error }, auth.status, NO_STORE);
  }

  if (method === 'GET' && pathname === '/api/external/v1/partnerships') {
    const res = await listExternalPartnerships(db, auth.token, {
      brokerSlug: url.searchParams.get('brokerSlug'),
      status: url.searchParams.get('status'),
      limit: url.searchParams.get('limit') ? Number(url.searchParams.get('limit')) : 100,
    });
    return jsonResponse(res.body, res.status, NO_STORE);
  }

  if (method === 'POST' && pathname === '/api/external/v1/partnerships/batch') {
    const body = await readJsonBody(request);
    if (!body) {
      return jsonResponse({ error: 'Invalid JSON request body.' }, 400, NO_STORE);
    }
    const idempKey =
      request.headers.get('Idempotency-Key') || request.headers.get('X-Idempotency-Key');
    const res = await updateExternalPartnershipsBatch(db, auth.token, body, idempKey);
    return jsonResponse(res.body, res.status, NO_STORE);
  }

  const singleMatch = pathname.match(/^\/api\/external\/v1\/partnerships\/([a-z0-9-]+)$/i);
  if (singleMatch) {
    const brokerSlug = singleMatch[1];
    if (method === 'GET') {
      const res = await getExternalPartnershipBySlug(db, auth.token, brokerSlug);
      return jsonResponse(res.body, res.status, NO_STORE);
    }
    if (method === 'PATCH') {
      const body = await readJsonBody(request);
      if (!body) {
        return jsonResponse({ error: 'Invalid JSON request body.' }, 400, NO_STORE);
      }
      const idempKey =
        request.headers.get('Idempotency-Key') || request.headers.get('X-Idempotency-Key');
      const res = await updateExternalPartnershipSingle(db, auth.token, brokerSlug, body, idempKey);
      return jsonResponse(res.body, res.status, NO_STORE);
    }
  }

  return jsonResponse({ error: 'External API endpoint not found.' }, 404, NO_STORE);
}

// =========================================================================
// 2. SIGNED WEBHOOKS & S2S POSTBACKS (/api/integrations/webhooks/:providerKey)
// =========================================================================
export async function handleWebhookRequest(
  request: Request,
  url: URL,
  db: YmgAsyncDb,
  env: WorkerEnv
): Promise<Response | null> {
  const match = url.pathname.match(/^\/api\/integrations\/webhooks\/([a-z0-9_-]+)$/i);
  if (!match) return null;
  if (request.method.toUpperCase() !== 'POST') {
    return jsonResponse({ error: 'Method not allowed. Use POST.' }, 405, NO_STORE);
  }

  const rawBody = await request.text();
  const res = await ingestSignedWebhook(
    db,
    match[1],
    rawBody,
    {
      signature:
        request.headers.get('X-YMG-Signature') || request.headers.get('X-Hub-Signature-256'),
      timestamp: request.headers.get('X-YMG-Timestamp'),
    },
    workerToAdapterEnv(env)
  );
  return jsonResponse(res.body, res.status, NO_STORE);
}

// =========================================================================
// 2B. UNIVERSAL CELLXPERT S2S POSTBACKS (/api/integrations/postbacks/cellxpert/:brokerSlug)
// =========================================================================
export async function handleCellxpertPostbackRequest(
  request: Request,
  url: URL,
  db: YmgAsyncDb,
  env: WorkerEnv
): Promise<Response | null> {
  const match = url.pathname.match(/^\/api\/integrations\/postbacks\/cellxpert\/([a-z0-9-]+)$/i);
  if (!match) return null;

  const method = request.method.toUpperCase();
  if (method !== 'GET' && method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed. Use GET or POST.' }, 405, POSTBACK_NO_STORE);
  }

  // Merge query string parameters and (for POST) form-urlencoded or JSON body without ever logging raw values
  const params: Record<string, string> = {};
  url.searchParams.forEach((value, key) => {
    params[key] = value;
  });

  if (method === 'POST') {
    const rawBody = await request.text();
    if (rawBody.length > 65536) {
      return jsonResponse({ error: 'Postback payload exceeds maximum allowed size.' }, 413, POSTBACK_NO_STORE);
    }
    const trimmed = rawBody.trim();
    if (trimmed) {
      const contentType = (request.headers.get('Content-Type') || '').toLowerCase();
      if (contentType.includes('application/json') || trimmed.startsWith('{')) {
        try {
          const parsed = JSON.parse(trimmed);
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
              if (v !== null && v !== undefined && typeof v !== 'object') {
                params[k] = String(v);
              }
            }
          } else {
            return jsonResponse({ error: 'Invalid JSON postback payload.' }, 400, POSTBACK_NO_STORE);
          }
        } catch {
          return jsonResponse({ error: 'Malformed JSON postback payload.' }, 400, POSTBACK_NO_STORE);
        }
      } else {
        const form = new URLSearchParams(trimmed);
        form.forEach((value, key) => {
          params[key] = value;
        });
      }
    }
  }

  const forwarded = request.headers.get('X-Forwarded-For');
  const sourceIp =
    request.headers.get('CF-Connecting-IP') ||
    (forwarded ? forwarded.split(',')[0].trim() : null) ||
    null;

  const res = await ingestCellxpertPostback(
    db,
    {
      method,
      brokerSlug: match[1],
      params,
      headers: {
        postbackToken: request.headers.get('X-YMG-Postback-Token'),
        authorization: request.headers.get('Authorization'),
        sourceIp,
      },
    },
    workerToAdapterEnv(env)
  );
  return jsonResponse(res.body, res.status, POSTBACK_NO_STORE);
}

// =========================================================================
// 3. AUTHENTICATED ADMIN INTEGRATIONS & UNIFIED REPORTS
// =========================================================================
export async function handleIntegrationAdminRequest(
  request: Request,
  url: URL,
  db: YmgAsyncDb,
  env: WorkerEnv,
  adminUser: AuthenticatedAdmin
): Promise<Response | null> {
  const { pathname } = url;
  const method = request.method.toUpperCase();
  const adapterEnv = workerToAdapterEnv(env);
  const baseUrl = env.APP_URL || `${url.protocol}//${url.host}`;

  if (method === 'GET' && pathname === '/api/admin/integrations/overview') {
    const overview = await getIntegrationsOverview(db, adapterEnv, baseUrl);
    return jsonResponse(overview, 200, NO_STORE);
  }

  if (method === 'GET' && pathname === '/api/admin/integrations/cellxpert') {
    const brokers = await listCellxpertBrokerConfigs(db, adapterEnv, baseUrl);
    return jsonResponse({ brokers }, 200, NO_STORE);
  }

  const cellxpertBrokerMatch = pathname.match(/^\/api\/admin\/integrations\/cellxpert\/([a-z0-9-]+)$/i);
  if (method === 'PUT' && cellxpertBrokerMatch) {
    if (!hasAllowedRole(adminUser, ['super_admin', 'commercial'])) {
      return jsonResponse({ error: 'Insufficient permissions to configure Cellxpert postbacks.' }, 403, NO_STORE);
    }
    const body = await readJsonBody(request);
    if (!body) {
      return jsonResponse({ error: 'Invalid JSON request body.' }, 400, NO_STORE);
    }
    const res = await upsertCellxpertBrokerConfig(
      db,
      { email: adminUser.email, role: adminUser.role },
      cellxpertBrokerMatch[1],
      body,
      adapterEnv,
      baseUrl
    );
    return jsonResponse(res.body, res.status, NO_STORE);
  }

  if (method === 'POST' && pathname === '/api/admin/integrations/assistant-tokens') {
    if (!hasAllowedRole(adminUser, ['super_admin', 'commercial'])) {
      return jsonResponse({ error: 'Insufficient permissions for API key management.' }, 403, NO_STORE);
    }
    const body = await readJsonBody(request);
    const res = await createExternalApiToken(db, { email: adminUser.email, role: adminUser.role }, body);
    return jsonResponse(res.body, res.status, NO_STORE);
  }

  const revokeMatch = pathname.match(/^\/api\/admin\/integrations\/assistant-tokens\/(\d+)$/);
  if (method === 'DELETE' && revokeMatch) {
    if (!hasAllowedRole(adminUser, ['super_admin', 'commercial'])) {
      return jsonResponse({ error: 'Insufficient permissions for API key revocation.' }, 403, NO_STORE);
    }
    const res = await revokeExternalApiToken(
      db,
      { email: adminUser.email, role: adminUser.role },
      Number(revokeMatch[1])
    );
    return jsonResponse(res.body, res.status, NO_STORE);
  }

  const providerMatch = pathname.match(/^\/api\/admin\/integrations\/providers\/([a-z0-9_-]+)$/i);
  if (method === 'PATCH' && providerMatch) {
    if (!hasAllowedRole(adminUser, ['super_admin', 'commercial'])) {
      return jsonResponse({ error: 'Insufficient permissions to modify integration settings.' }, 403, NO_STORE);
    }
    const body = await readJsonBody(request);
    const res = await updateProviderConnection(
      db,
      { email: adminUser.email, role: adminUser.role },
      providerMatch[1],
      body,
      adapterEnv
    );
    return jsonResponse(res.body, res.status, NO_STORE);
  }

  const providerActionMatch = pathname.match(
    /^\/api\/admin\/integrations\/providers\/([a-z0-9_-]+)\/(test|sync)$/i
  );
  if (method === 'POST' && providerActionMatch) {
    if (!hasAllowedRole(adminUser, ['super_admin', 'commercial'])) {
      return jsonResponse({ error: 'Insufficient permissions to run integration sync or test.' }, 403, NO_STORE);
    }
    const [, providerKey, action] = providerActionMatch;
    if (action === 'test') {
      const res = await testProviderConnection(
        db,
        { email: adminUser.email, role: adminUser.role },
        providerKey,
        adapterEnv
      );
      return jsonResponse(res.body, res.status, NO_STORE);
    }
    const body = ((await readJsonBody(request)) || {}) as Record<string, unknown>;
    const res = await runProviderSync(db, providerKey, adapterEnv, {
      triggerType: 'manual',
      actorEmail: adminUser.email,
      actorRole: adminUser.role,
      startDate: typeof body.startDate === 'string' ? body.startDate : undefined,
      endDate: typeof body.endDate === 'string' ? body.endDate : undefined,
    });
    return jsonResponse(res.body, res.status, NO_STORE);
  }

  if (method === 'POST' && pathname === '/api/admin/integrations/sync-all') {
    if (!hasAllowedRole(adminUser, ['super_admin', 'commercial'])) {
      return jsonResponse({ error: 'Insufficient permissions to trigger full sync.' }, 403, NO_STORE);
    }
    const body = ((await readJsonBody(request)) || {}) as Record<string, unknown>;
    const summary = await runScheduledIntegrationsSync(db, adapterEnv, {
      forceAllEnabled: Boolean(body.forceAllEnabled),
      actorEmail: adminUser.email,
      actorRole: adminUser.role,
    });
    return jsonResponse(summary, 200, NO_STORE);
  }

  if (method === 'POST' && pathname === '/api/admin/integrations/import/csv') {
    if (!hasAllowedRole(adminUser, ['super_admin', 'commercial'])) {
      return jsonResponse({ error: 'Insufficient permissions to import CSV reports.' }, 403, NO_STORE);
    }
    const body = await readJsonBody(request);
    const res = await importCsvAffiliateReport(db, { email: adminUser.email, role: adminUser.role }, body);
    return jsonResponse(res.body, res.status, NO_STORE);
  }

  if (method === 'POST' && pathname === '/api/admin/integrations/import/email') {
    if (!hasAllowedRole(adminUser, ['super_admin', 'commercial'])) {
      return jsonResponse({ error: 'Insufficient permissions to import email reports.' }, 403, NO_STORE);
    }
    const body = await readJsonBody(request);
    const res = await importEmailDerivedAffiliateReport(
      db,
      { email: adminUser.email, role: adminUser.role },
      body
    );
    return jsonResponse(res.body, res.status, NO_STORE);
  }

  const discoveryMatch = pathname.match(/^\/api\/admin\/integrations\/discovery\/([a-z0-9-]+)$/i);
  if (method === 'PATCH' && discoveryMatch) {
    if (!hasAllowedRole(adminUser, ['super_admin', 'commercial', 'researcher'])) {
      return jsonResponse({ error: 'Insufficient permissions to update broker API discovery.' }, 403, NO_STORE);
    }
    const body = await readJsonBody(request);
    const res = await updateBrokerApiDiscovery(
      db,
      { email: adminUser.email, role: adminUser.role },
      discoveryMatch[1],
      body
    );
    return jsonResponse(res.body, res.status, NO_STORE);
  }

  if (method === 'GET' && pathname === '/api/admin/reports/unified') {
    const rawDisp = url.searchParams.get('displayCurrency')?.trim();
    const displayCurrency = rawDisp ? rawDisp.toUpperCase() : null;
    const includeSimulated =
      url.searchParams.get('includeSimulated') === '1' ||
      url.searchParams.get('includeSimulated') === 'true';

    const report = await getUnifiedCommercialReport(db, adapterEnv, {
      preset: url.searchParams.get('preset') || 'monthly',
      startDate: url.searchParams.get('startDate'),
      endDate: url.searchParams.get('endDate'),
      brokerSlug: url.searchParams.get('brokerSlug'),
      displayCurrency,
      includeSimulated,
      fxRatesUsd: displayCurrency ? BASELINE_USD_RATES : null,
    });
    return jsonResponse(report, 200, NO_STORE);
  }

  return null;
}

export async function handleWorkerScheduledSync(db: YmgAsyncDb, env: WorkerEnv) {
  return runScheduledIntegrationsSync(db, workerToAdapterEnv(env), {
    forceAllEnabled: false,
    actorEmail: 'system:cloudflare-cron',
    actorRole: 'scheduler',
  });
}
