// Phase 4B.3 — Universal Affiliate Integrations, Sync Engine, Webhook Ingestion & Unified Commercial Reporting Service
// Shared across Express and Cloudflare Workers via YmgAsyncDb (zero Node-only imports).

import { z } from 'zod';
import type { YmgAsyncDb } from '../../worker/db.ts';
import {
  getProviderAdapter,
  normalizeEmailDerivedImport,
  normalizeWebhookPostback,
  parseAffiliateCsvReport,
} from './adapters.ts';
import {
  generateExternalApiToken,
  isSafeExternalHttpsUrl,
  sha256Hex,
  verifyWebhookHmacSignature,
} from './crypto.ts';
import {
  buildUnifiedCommercialReport,
  resolveReportDateRange,
  type RawMetricRow,
  type RawPayoutRow,
} from './reporting.ts';
import {
  listCellxpertBrokerConfigs,
  resolveCellxpertBrokerSecrets,
} from './cellxpertPostback.ts';
import type {
  AdapterCredentialsEnv,
  AffiliateSyncRunRecord,
  AffiliateWebhookEventRecord,
  BrokerApiDiscoveryRecord,
  CellxpertBrokerOverviewItem,
  ExternalApiScope,
  ExternalApiTokenSummary,
  NormalizedPayoutRecord,
  NormalizedPerformanceMetric,
  ProviderConnectionRecord,
  UnifiedCommercialReport,
} from './types.ts';

const VALID_SCOPES: ExternalApiScope[] = [
  'partnerships:read',
  'partnerships:write',
  'partnerships:draft_links',
];

export const createExternalTokenSchema = z.object({
  name: z.string().trim().min(2).max(120),
  scopes: z
    .array(z.enum(['partnerships:read', 'partnerships:write', 'partnerships:draft_links']))
    .min(1)
    .max(3),
  expires_in_days: z.number().int().min(1).max(365).nullable().optional(),
});

export const updateProviderConnectionSchema = z.object({
  enabled: z.boolean().optional(),
  schedule_enabled: z.boolean().optional(),
  schedule_interval_minutes: z.number().int().min(0).max(10080).optional(),
  base_url: z.string().trim().max(400).optional(),
  outstanding_requirements: z.string().trim().max(2000).optional(),
  connection_status: z
    .enum(['not_configured', 'awaiting_confirmation', 'connected', 'error', 'disabled'])
    .optional(),
  reset_failures: z.boolean().optional(),
});

export const updateBrokerApiDiscoverySchema = z.object({
  affiliate_tech_provider: z.string().trim().max(300).optional(),
  api_availability: z
    .enum([
      'confirmed',
      'potentially_available',
      'awaiting_broker_confirmation',
      'not_publicly_documented',
      'confirmed_unavailable',
    ])
    .optional(),
  api_docs_url: z.string().trim().max(400).optional(),
  auth_method: z.string().trim().max(300).optional(),
  available_api_operations: z.string().trim().max(1500).optional(),
  webhook_postback_availability: z.string().trim().max(1000).optional(),
  reporting_export_capabilities: z.string().trim().max(1000).optional(),
  credential_requirements: z.string().trim().max(1000).optional(),
  known_integration_costs: z.string().trim().max(500).optional(),
  connection_status: z
    .enum(['not_configured', 'awaiting_confirmation', 'connected', 'error', 'disabled'])
    .optional(),
  supporting_evidence: z.string().trim().max(2000).optional(),
  outstanding_enquiries: z.string().trim().max(2000).optional(),
  trading_api_distinction_note: z.string().trim().max(1000).optional(),
});

export const csvImportSchema = z.object({
  csvText: z.string().min(5).max(500_000),
  defaultBrokerSlug: z.string().trim().max(80).optional(),
  providerKey: z.string().trim().max(80).optional(),
});

export const emailImportSchema = z.object({
  sourceSubject: z.string().trim().max(250).optional(),
  sourceDate: z.string().trim().max(30).optional(),
  records: z.array(z.record(z.string(), z.unknown())).max(500).default([]),
  payouts: z.array(z.record(z.string(), z.unknown())).max(200).default([]),
});

function parseStringArray(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map((x) => String(x)) : [];
  } catch {
    return [];
  }
}

function getEnvValue(env: AdapterCredentialsEnv, key: string): string {
  const val = (env as Record<string, string | undefined>)[key];
  return typeof val === 'string' ? val.trim() : '';
}

function decorateProviderConnection(
  row: ProviderConnectionRecord,
  env: AdapterCredentialsEnv
): ProviderConnectionRecord {
  // Broker-specific Cellxpert S2S postback connections (`cellxpert:<brokerSlug>`)
  if (row.provider_key.startsWith('cellxpert:')) {
    const slug = row.provider_key.slice('cellxpert:'.length);
    const sec = resolveCellxpertBrokerSecrets(slug, env);
    const configuredSecrets = [
      { name: sec.authTokenEnvVar, configured: sec.authTokenConfigured },
      { name: 'YMG_POSTBACK_ID_HASH_SECRET', configured: sec.idHashSecretConfigured },
    ];
    const effectiveStatus =
      row.enabled === 0
        ? 'disabled'
        : sec.liveReady
          ? row.connection_status === 'error'
            ? 'error'
            : row.connection_status === 'awaiting_confirmation'
              ? 'awaiting_confirmation'
              : 'connected'
          : row.connection_status === 'awaiting_confirmation'
            ? 'awaiting_confirmation'
            : 'not_configured';
    return {
      ...row,
      connection_status: effectiveStatus,
      configured_secrets: configuredSecrets,
      live_ready: sec.liveReady,
    };
  }

  const secretNames = parseStringArray(row.secret_env_vars_json);
  const configuredSecrets = secretNames.map((name) => ({
    name,
    configured: Boolean(getEnvValue(env, name)),
  }));
  const allSecretsConfigured =
    configuredSecrets.length === 0 ||
    (row.adapter_type === 'webhook'
      ? Boolean(
          getEnvValue(env, 'YMG_WEBHOOK_SECRET') ||
            getEnvValue(env, 'YMG_WEBHOOK_SECRET_CELLXPERT') ||
            getEnvValue(env, 'YMG_WEBHOOK_SECRET_IMPACT') ||
            getEnvValue(env, 'YMG_WEBHOOK_SECRET_XM') ||
            getEnvValue(env, 'YMG_WEBHOOK_SECRET_BLACKBULL')
        )
      : configuredSecrets.every((s) => s.configured));

  const effectiveStatus =
    row.enabled === 0 && row.connection_status === 'disabled'
      ? 'disabled'
      : row.adapter_type === 'csv_import' || row.adapter_type === 'email_derived'
        ? 'connected'
        : allSecretsConfigured && (row.base_url || row.adapter_type === 'impact' || row.adapter_type === 'webhook')
          ? row.connection_status === 'error'
            ? 'error'
            : 'connected'
          : row.connection_status === 'awaiting_confirmation'
            ? 'awaiting_confirmation'
            : 'not_configured';

  return {
    ...row,
    connection_status: effectiveStatus,
    configured_secrets: configuredSecrets,
    live_ready: allSecretsConfigured,
  };
}

async function recordAdminAudit(
  db: YmgAsyncDb,
  actorEmail: string,
  actorRole: string,
  action: string,
  targetType: string,
  targetId: string,
  details: Record<string, unknown>
): Promise<void> {
  await db.run(
    `INSERT INTO audit_logs (actor_email, actor_role, action, target_type, target_id, details_json)
     VALUES (?, ?, ?, ?, ?, ?)`,
    actorEmail,
    actorRole,
    action,
    targetType,
    targetId,
    JSON.stringify(details)
  );
}

export async function getIntegrationsOverview(
  db: YmgAsyncDb,
  env: AdapterCredentialsEnv,
  baseUrl = 'https://yourmarketgateway.com'
): Promise<{
  providers: ProviderConnectionRecord[];
  brokerApiDiscovery: BrokerApiDiscoveryRecord[];
  syncRuns: AffiliateSyncRunRecord[];
  webhookEvents: AffiliateWebhookEventRecord[];
  externalTokens: ExternalApiTokenSummary[];
  cellxpertBrokers: CellxpertBrokerOverviewItem[];
  availableBrokers: Array<{ slug: string; name: string }>;
}> {
  const rawProviders = await db.all<ProviderConnectionRecord>(
    `SELECT apc.*, b.slug AS broker_slug, b.name AS broker_name
     FROM affiliate_provider_connections apc
     LEFT JOIN brokers b ON b.id = apc.broker_id
     ORDER BY apc.id ASC`
  );
  const providers = rawProviders.map((p) => decorateProviderConnection(p, env));

  const brokerApiDiscovery = await db.all<BrokerApiDiscoveryRecord>(
    `SELECT bad.*, b.slug AS broker_slug, b.name AS broker_name
     FROM broker_api_discovery bad
     JOIN brokers b ON b.id = bad.broker_id
     ORDER BY
       CASE bad.api_availability
         WHEN 'confirmed' THEN 1
         WHEN 'potentially_available' THEN 2
         WHEN 'awaiting_broker_confirmation' THEN 3
         WHEN 'not_publicly_documented' THEN 4
         ELSE 5
       END,
       b.name ASC`
  );

  const syncRuns = await db.all<AffiliateSyncRunRecord>(
    `SELECT * FROM affiliate_sync_runs ORDER BY id DESC LIMIT 40`
  );

  const webhookEvents = await db.all<AffiliateWebhookEventRecord>(
    `SELECT * FROM affiliate_webhook_events ORDER BY id DESC LIMIT 30`
  );

  const rawTokens = await db.all<{
    id: number;
    name: string;
    token_prefix: string;
    scopes_json: string;
    is_active: number;
    expires_at: string | null;
    last_used_at: string | null;
    created_by_email: string;
    revoked_at: string | null;
    created_at: string;
  }>(
    `SELECT id, name, token_prefix, scopes_json, is_active, expires_at,
            last_used_at, created_by_email, revoked_at, created_at
     FROM external_api_tokens
     ORDER BY is_active DESC, id DESC`
  );

  const externalTokens: ExternalApiTokenSummary[] = rawTokens.map((t) => ({
    id: t.id,
    name: t.name,
    token_prefix: t.token_prefix,
    scopes: parseStringArray(t.scopes_json).filter((s): s is ExternalApiScope =>
      (VALID_SCOPES as string[]).includes(s)
    ),
    is_active: t.is_active,
    expires_at: t.expires_at,
    last_used_at: t.last_used_at,
    created_by_email: t.created_by_email,
    revoked_at: t.revoked_at,
    created_at: t.created_at,
  }));

  const cellxpertBrokers = await listCellxpertBrokerConfigs(db, env, baseUrl);
  const availableBrokers = await db.all<{ slug: string; name: string }>(
    'SELECT slug, name FROM brokers ORDER BY name ASC'
  );

  return {
    providers,
    brokerApiDiscovery,
    syncRuns,
    webhookEvents,
    externalTokens,
    cellxpertBrokers,
    availableBrokers,
  };
}

export async function createExternalApiToken(
  db: YmgAsyncDb,
  actor: { email: string; role: string },
  rawBody: unknown
): Promise<{ status: number; body: Record<string, unknown> }> {
  const parsed = createExternalTokenSchema.safeParse(rawBody);
  if (!parsed.success) {
    return {
      status: 400,
      body: {
        error: 'Invalid API token request.',
        issues: parsed.error.issues.map((i) => i.message),
      },
    };
  }

  const { plaintext, prefix } = generateExternalApiToken();
  const tokenHash = await sha256Hex(plaintext);
  const expiresAt = parsed.data.expires_in_days
    ? new Date(Date.now() + parsed.data.expires_in_days * 86400_000).toISOString()
    : null;

  const insert = await db.run(
    `INSERT INTO external_api_tokens (
      name, token_prefix, token_hash, scopes_json, is_active, expires_at, created_by_email
    ) VALUES (?, ?, ?, ?, 1, ?, ?)`,
    parsed.data.name,
    prefix,
    tokenHash,
    JSON.stringify(parsed.data.scopes),
    expiresAt,
    actor.email
  );

  await recordAdminAudit(
    db,
    actor.email,
    actor.role,
    'EXTERNAL_API_TOKEN_CREATED',
    'external_api_token',
    String(insert.lastInsertRowid),
    { name: parsed.data.name, prefix, scopes: parsed.data.scopes, expiresAt }
  );

  return {
    status: 201,
    body: {
      id: insert.lastInsertRowid,
      name: parsed.data.name,
      token_prefix: prefix,
      scopes: parsed.data.scopes,
      expires_at: expiresAt,
      // Returned ONCE only; never stored in plaintext or retrievable again
      token: plaintext,
      securityNotice:
        'Copy this API key now. For security, YMG stores only a one-way SHA-256 hash and cannot display the plaintext token again.',
    },
  };
}

export async function revokeExternalApiToken(
  db: YmgAsyncDb,
  actor: { email: string; role: string },
  tokenId: number
): Promise<{ status: number; body: Record<string, unknown> }> {
  const existing = await db.get<{ id: number; name: string; token_prefix: string }>(
    'SELECT id, name, token_prefix FROM external_api_tokens WHERE id = ?',
    tokenId
  );
  if (!existing) {
    return { status: 404, body: { error: 'External API token not found.' } };
  }

  await db.run(
    `UPDATE external_api_tokens
     SET is_active = 0, revoked_at = datetime('now'), updated_at = datetime('now')
     WHERE id = ?`,
    tokenId
  );

  await recordAdminAudit(
    db,
    actor.email,
    actor.role,
    'EXTERNAL_API_TOKEN_REVOKED',
    'external_api_token',
    String(tokenId),
    { name: existing.name, prefix: existing.token_prefix }
  );

  return { status: 200, body: { ok: true, id: tokenId, revoked: true } };
}

export async function updateProviderConnection(
  db: YmgAsyncDb,
  actor: { email: string; role: string },
  providerKey: string,
  rawBody: unknown,
  env: AdapterCredentialsEnv
): Promise<{ status: number; body: Record<string, unknown> }> {
  const existing = await db.get<ProviderConnectionRecord>(
    'SELECT * FROM affiliate_provider_connections WHERE provider_key = ?',
    providerKey
  );
  if (!existing) {
    return { status: 404, body: { error: `Provider '${providerKey}' not found.` } };
  }

  const parsed = updateProviderConnectionSchema.safeParse(rawBody);
  if (!parsed.success) {
    return { status: 400, body: { error: 'Invalid provider configuration update.' } };
  }

  const data = parsed.data;
  if (
    data.base_url !== undefined &&
    data.base_url !== '' &&
    !data.base_url.startsWith('/api/') &&
    !isSafeExternalHttpsUrl(data.base_url)
  ) {
    return {
      status: 400,
      body: { error: 'External provider base_url must be a valid public https:// URL.' },
    };
  }

  const sets: string[] = ["updated_at = datetime('now')"];
  const vals: unknown[] = [];

  if (data.enabled !== undefined) {
    sets.push('enabled = ?');
    vals.push(data.enabled ? 1 : 0);
    if (!data.enabled && !data.connection_status) {
      sets.push("connection_status = 'disabled'");
    }
  }
  if (data.schedule_enabled !== undefined) {
    sets.push('schedule_enabled = ?');
    vals.push(data.schedule_enabled ? 1 : 0);
  }
  if (data.schedule_interval_minutes !== undefined) {
    sets.push('schedule_interval_minutes = ?');
    vals.push(data.schedule_interval_minutes);
  }
  if (data.base_url !== undefined) {
    sets.push('base_url = ?');
    vals.push(data.base_url);
  }
  if (data.outstanding_requirements !== undefined) {
    sets.push('outstanding_requirements = ?');
    vals.push(data.outstanding_requirements);
  }
  if (data.connection_status !== undefined) {
    sets.push('connection_status = ?');
    vals.push(data.connection_status);
  }
  if (data.reset_failures) {
    sets.push('consecutive_failures = 0', "last_error = ''", 'next_retry_at = NULL');
  }

  vals.push(providerKey);
  await db.run(
    `UPDATE affiliate_provider_connections SET ${sets.join(', ')} WHERE provider_key = ?`,
    ...vals
  );

  await recordAdminAudit(
    db,
    actor.email,
    actor.role,
    'INTEGRATION_PROVIDER_UPDATED',
    'affiliate_provider_connection',
    providerKey,
    data as Record<string, unknown>
  );

  const updated = await db.get<ProviderConnectionRecord>(
    'SELECT * FROM affiliate_provider_connections WHERE provider_key = ?',
    providerKey
  );
  return {
    status: 200,
    body: { ok: true, provider: updated ? decorateProviderConnection(updated, env) : null },
  };
}

export async function updateBrokerApiDiscovery(
  db: YmgAsyncDb,
  actor: { email: string; role: string },
  brokerSlug: string,
  rawBody: unknown
): Promise<{ status: number; body: Record<string, unknown> }> {
  const broker = await db.get<{ id: number; slug: string; name: string }>(
    'SELECT id, slug, name FROM brokers WHERE slug = ?',
    brokerSlug.trim().toLowerCase()
  );
  if (!broker) {
    return { status: 404, body: { error: `Broker '${brokerSlug}' not found.` } };
  }

  const parsed = updateBrokerApiDiscoverySchema.safeParse(rawBody);
  if (!parsed.success) {
    return { status: 400, body: { error: 'Invalid broker API discovery update.' } };
  }

  const d = parsed.data;
  if (d.api_docs_url && d.api_docs_url !== '' && !isSafeExternalHttpsUrl(d.api_docs_url)) {
    return { status: 400, body: { error: 'api_docs_url must be a valid public https:// URL.' } };
  }

  const existing = await db.get<{ id: number }>(
    'SELECT id FROM broker_api_discovery WHERE broker_id = ?',
    broker.id
  );

  if (!existing) {
    await db.run(
      `INSERT INTO broker_api_discovery (
        broker_id, affiliate_tech_provider, api_availability, api_docs_url, auth_method,
        available_api_operations, webhook_postback_availability, reporting_export_capabilities,
        credential_requirements, known_integration_costs, connection_status, last_verified_at,
        supporting_evidence, outstanding_enquiries, trading_api_distinction_note, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, date('now'), ?, ?, ?, datetime('now'))`,
      broker.id,
      d.affiliate_tech_provider ?? '',
      d.api_availability ?? 'not_publicly_documented',
      d.api_docs_url ?? '',
      d.auth_method ?? '',
      d.available_api_operations ?? '',
      d.webhook_postback_availability ?? '',
      d.reporting_export_capabilities ?? '',
      d.credential_requirements ?? '',
      d.known_integration_costs ?? '',
      d.connection_status ?? 'not_configured',
      d.supporting_evidence ?? '',
      d.outstanding_enquiries ?? '',
      d.trading_api_distinction_note ?? ''
    );
  } else {
    const sets: string[] = ["last_verified_at = date('now')", "updated_at = datetime('now')"];
    const vals: unknown[] = [];
    for (const [k, v] of Object.entries(d)) {
      if (v !== undefined) {
        sets.push(`${k} = ?`);
        vals.push(v);
      }
    }
    vals.push(existing.id);
    await db.run(`UPDATE broker_api_discovery SET ${sets.join(', ')} WHERE id = ?`, ...vals);
  }

  await recordAdminAudit(
    db,
    actor.email,
    actor.role,
    'BROKER_API_DISCOVERY_UPDATED',
    'broker_api_discovery',
    broker.slug,
    d as Record<string, unknown>
  );

  return { status: 200, body: { ok: true, broker_slug: broker.slug } };
}

export async function testProviderConnection(
  db: YmgAsyncDb,
  actor: { email: string; role: string },
  providerKey: string,
  env: AdapterCredentialsEnv
): Promise<{ status: number; body: Record<string, unknown> }> {
  const conn = await db.get<ProviderConnectionRecord>(
    `SELECT apc.*, b.slug AS broker_slug, b.name AS broker_name
     FROM affiliate_provider_connections apc
     LEFT JOIN brokers b ON b.id = apc.broker_id
     WHERE apc.provider_key = ?`,
    providerKey
  );
  if (!conn) {
    return { status: 404, body: { error: `Provider '${providerKey}' not found.` } };
  }

  const adapter = getProviderAdapter(conn.adapter_type);
  const result = await adapter.testConnection(conn, env);

  await db.run(
    `UPDATE affiliate_provider_connections
     SET connection_status = ?, last_error = ?, updated_at = datetime('now')
     WHERE provider_key = ?`,
    result.status,
    result.ok ? '' : result.message,
    providerKey
  );

  await recordAdminAudit(
    db,
    actor.email,
    actor.role,
    'INTEGRATION_TEST_CONNECTION',
    'affiliate_provider_connection',
    providerKey,
    { ok: result.ok, mode: result.mode, status: result.status, httpStatus: result.httpStatus }
  );

  return { status: 200, body: { ...result } };
}

/**
 * Upserts normalised performance metrics & payouts with strict duplicate protection.
 * Existing `(provider_key, external_record_id)` rows are detected cleanly so transactions
 * are never double-counted.
 */
export async function persistNormalizedRecords(
  db: YmgAsyncDb,
  metrics: NormalizedPerformanceMetric[],
  payouts: NormalizedPayoutRecord[]
): Promise<{ upserted: number; duplicatesSkipped: number; unmatchedBrokers: string[] }> {
  const brokerRows = await db.all<{ id: number; slug: string }>('SELECT id, slug FROM brokers');
  const slugToId = new Map<string, number>();
  for (const b of brokerRows) {
    slugToId.set(b.slug.toLowerCase(), b.id);
  }

  let upserted = 0;
  let duplicatesSkipped = 0;
  const unmatchedBrokers = new Set<string>();

  for (const m of metrics) {
    const brokerId = slugToId.get(m.brokerSlug.toLowerCase());
    if (!brokerId) {
      unmatchedBrokers.add(m.brokerSlug);
      continue;
    }

    const existing = await db.get<{ id: number }>(
      `SELECT id FROM affiliate_performance_metrics
       WHERE provider_key = ? AND external_record_id = ?`,
      m.providerKey,
      m.externalRecordId
    );

    if (existing) {
      duplicatesSkipped++;
      continue;
    }

    await db.run(
      `INSERT INTO affiliate_performance_metrics (
        provider_key, broker_id, metric_date, external_record_id, source_type, is_simulated,
        reporting_currency, clicks, registrations, qualified_conversions, ftd_count,
        trading_volume, cpa_commission, revshare_commission, pending_commission,
        approved_commission, paid_commission, notes, raw_reference, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))`,
      m.providerKey,
      brokerId,
      m.metricDate,
      m.externalRecordId,
      m.sourceType,
      m.isSimulated ? 1 : 0,
      m.reportingCurrency,
      m.clicks,
      m.registrations,
      m.qualifiedConversions,
      m.ftdCount,
      m.tradingVolume,
      m.cpaCommission,
      m.revshareCommission,
      m.pendingCommission,
      m.approvedCommission,
      m.paidCommission,
      m.notes || '',
      m.rawReference || ''
    );
    upserted++;
  }

  for (const p of payouts) {
    const brokerId = slugToId.get(p.brokerSlug.toLowerCase());
    if (!brokerId) {
      unmatchedBrokers.add(p.brokerSlug);
      continue;
    }
    const existing = await db.get<{ id: number }>(
      `SELECT id FROM affiliate_payout_history
       WHERE provider_key = ? AND external_payout_id = ?`,
      p.providerKey,
      p.externalPayoutId
    );
    if (existing) {
      duplicatesSkipped++;
      continue;
    }
    await db.run(
      `INSERT INTO affiliate_payout_history (
        provider_key, broker_id, external_payout_id, payout_date, reporting_currency,
        amount, status, payment_method, reference_code, is_simulated
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      p.providerKey,
      brokerId,
      p.externalPayoutId,
      p.payoutDate,
      p.reportingCurrency,
      p.amount,
      p.status,
      p.paymentMethod,
      p.referenceCode,
      p.isSimulated ? 1 : 0
    );
    upserted++;
  }

  return {
    upserted,
    duplicatesSkipped,
    unmatchedBrokers: Array.from(unmatchedBrokers),
  };
}

export async function runProviderSync(
  db: YmgAsyncDb,
  providerKey: string,
  env: AdapterCredentialsEnv,
  options: {
    triggerType: 'manual' | 'scheduled';
    actorEmail: string;
    actorRole: string;
    startDate?: string;
    endDate?: string;
    allowMock?: boolean;
  }
): Promise<{ status: number; body: Record<string, unknown> }> {
  const conn = await db.get<ProviderConnectionRecord>(
    `SELECT apc.*, b.slug AS broker_slug, b.name AS broker_name
     FROM affiliate_provider_connections apc
     LEFT JOIN brokers b ON b.id = apc.broker_id
     WHERE apc.provider_key = ?`,
    providerKey
  );
  if (!conn) {
    return { status: 404, body: { error: `Provider '${providerKey}' not found.` } };
  }

  const runInsert = await db.run(
    `INSERT INTO affiliate_sync_runs (
      provider_key, trigger_type, status, mode, cursor_before
    ) VALUES (?, ?, 'running', 'live', ?)`,
    providerKey,
    options.triggerType,
    conn.sync_cursor || ''
  );
  const runId = runInsert.lastInsertRowid;

  try {
    const adapter = getProviderAdapter(conn.adapter_type);
    const syncRes = await adapter.syncIncremental(conn, env, {
      startDate: options.startDate,
      endDate: options.endDate,
      allowMock: options.allowMock,
    });

    if (!syncRes.ok) {
      const failures = Number(conn.consecutive_failures || 0) + 1;
      const backoffSeconds = syncRes.retryAfterSeconds
        ? syncRes.retryAfterSeconds
        : Math.min(300 * Math.pow(2, Math.min(failures - 1, 5)), 86400);
      const nextRetryAt = new Date(Date.now() + backoffSeconds * 1000).toISOString();
      const newStatus = syncRes.mode === 'not_connected' ? 'not_configured' : 'error';

      await db.run(
        `UPDATE affiliate_sync_runs
         SET status = 'failed', mode = ?, http_status = ?, error_message = ?, completed_at = datetime('now')
         WHERE id = ?`,
        syncRes.mode,
        syncRes.httpStatus,
        syncRes.error || 'Sync failed.',
        runId
      );

      await db.run(
        `UPDATE affiliate_provider_connections
         SET connection_status = ?, last_synced_at = datetime('now'), last_error = ?,
             consecutive_failures = ?, next_retry_at = ?, updated_at = datetime('now')
         WHERE provider_key = ?`,
        newStatus,
        syncRes.error || 'Sync failed.',
        failures,
        nextRetryAt,
        providerKey
      );

      await recordAdminAudit(
        db,
        options.actorEmail,
        options.actorRole,
        'INTEGRATION_SYNC_FAILED',
        'affiliate_provider_connection',
        providerKey,
        { runId, mode: syncRes.mode, httpStatus: syncRes.httpStatus, error: syncRes.error }
      );

      return {
        status: syncRes.mode === 'not_connected' ? 503 : 502,
        body: {
          ok: false,
          runId,
          providerKey,
          mode: syncRes.mode,
          httpStatus: syncRes.httpStatus,
          error: syncRes.error,
          nextRetryAt,
        },
      };
    }

    const persisted = await persistNormalizedRecords(db, syncRes.metrics, syncRes.payouts);
    const fetchedCount = syncRes.metrics.length + syncRes.payouts.length;

    await db.run(
      `UPDATE affiliate_sync_runs
       SET status = 'success', mode = ?, records_fetched = ?, records_upserted = ?,
           duplicates_skipped = ?, cursor_after = ?, http_status = ?, completed_at = datetime('now')
       WHERE id = ?`,
      syncRes.mode,
      fetchedCount,
      persisted.upserted,
      persisted.duplicatesSkipped,
      syncRes.nextCursor || conn.sync_cursor || '',
      syncRes.httpStatus,
      runId
    );

    await db.run(
      `UPDATE affiliate_provider_connections
       SET connection_status = 'connected', sync_cursor = ?, last_synced_at = datetime('now'),
           last_success_at = datetime('now'), last_error = '', consecutive_failures = 0,
           next_retry_at = NULL, updated_at = datetime('now')
       WHERE provider_key = ?`,
      syncRes.nextCursor || conn.sync_cursor || '',
      providerKey
    );

    await recordAdminAudit(
      db,
      options.actorEmail,
      options.actorRole,
      'INTEGRATION_SYNC_SUCCEEDED',
      'affiliate_provider_connection',
      providerKey,
      {
        runId,
        mode: syncRes.mode,
        recordsFetched: fetchedCount,
        recordsUpserted: persisted.upserted,
        duplicatesSkipped: persisted.duplicatesSkipped,
      }
    );

    return {
      status: 200,
      body: {
        ok: true,
        runId,
        providerKey,
        mode: syncRes.mode,
        recordsFetched: fetchedCount,
        recordsUpserted: persisted.upserted,
        duplicatesSkipped: persisted.duplicatesSkipped,
        unmatchedBrokers: persisted.unmatchedBrokers,
        nextCursor: syncRes.nextCursor,
        summaryNote: syncRes.summaryNote,
      },
    };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'Unexpected provider sync error.';
    await db.run(
      `UPDATE affiliate_sync_runs
       SET status = 'failed', error_message = ?, completed_at = datetime('now')
       WHERE id = ?`,
      errMsg,
      runId
    );
    await db.run(
      `UPDATE affiliate_provider_connections
       SET connection_status = 'error', last_synced_at = datetime('now'),
           last_error = ?, consecutive_failures = consecutive_failures + 1, updated_at = datetime('now')
       WHERE provider_key = ?`,
      errMsg,
      providerKey
    );
    return { status: 500, body: { ok: false, runId, providerKey, error: errMsg } };
  }
}

/**
 * Executes scheduled sync for all enabled & due providers with strict per-provider failure isolation.
 * Called by Cloudflare Worker `scheduled()` Cron Trigger and `/api/admin/integrations/sync-all`.
 */
export async function runScheduledIntegrationsSync(
  db: YmgAsyncDb,
  env: AdapterCredentialsEnv,
  options?: { forceAllEnabled?: boolean; actorEmail?: string; actorRole?: string }
): Promise<{
  checked: number;
  executed: number;
  succeeded: number;
  failed: number;
  skipped: number;
  results: Array<Record<string, unknown>>;
}> {
  const providers = await db.all<ProviderConnectionRecord>(
    `SELECT * FROM affiliate_provider_connections
     WHERE enabled = 1
       AND adapter_type NOT IN ('webhook', 'csv_import', 'email_derived')
       AND provider_key NOT LIKE 'cellxpert:%'
     ORDER BY id ASC`
  );

  const nowMs = Date.now();
  const results: Array<Record<string, unknown>> = [];
  let executed = 0;
  let succeeded = 0;
  let failed = 0;
  let skipped = 0;

  for (const p of providers) {
    if (!options?.forceAllEnabled) {
      if (p.schedule_enabled !== 1 || p.schedule_interval_minutes <= 0) {
        skipped++;
        results.push({ providerKey: p.provider_key, status: 'skipped', reason: 'schedule_disabled' });
        continue;
      }
      if (p.next_retry_at && Date.parse(p.next_retry_at) > nowMs) {
        skipped++;
        results.push({ providerKey: p.provider_key, status: 'skipped', reason: 'retry_backoff_active' });
        continue;
      }
      if (p.last_synced_at) {
        const lastMs = Date.parse(p.last_synced_at.includes('T') ? p.last_synced_at : `${p.last_synced_at}Z`);
        if (Number.isFinite(lastMs) && nowMs - lastMs < p.schedule_interval_minutes * 60_000) {
          skipped++;
          results.push({ providerKey: p.provider_key, status: 'skipped', reason: 'not_due_yet' });
          continue;
        }
      }
    }

    executed++;
    try {
      const outcome = await runProviderSync(db, p.provider_key, env, {
        triggerType: options?.forceAllEnabled ? 'manual' : 'scheduled',
        actorEmail: options?.actorEmail || 'system:cloudflare-cron',
        actorRole: options?.actorRole || 'scheduler',
      });
      if (outcome.body.ok) {
        succeeded++;
      } else {
        failed++;
      }
      results.push({ providerKey: p.provider_key, ...outcome.body });
    } catch (err) {
      failed++;
      results.push({
        providerKey: p.provider_key,
        ok: false,
        error: err instanceof Error ? err.message : 'Isolated provider sync exception',
      });
    }
  }

  return {
    checked: providers.length,
    executed,
    succeeded,
    failed,
    skipped,
    results,
  };
}

function resolveWebhookSecret(providerKey: string, env: AdapterCredentialsEnv): string {
  const safeKey = providerKey.toUpperCase().replace(/[^A-Z0-9]+/g, '_');
  const providerSpecific = getEnvValue(env, `YMG_WEBHOOK_SECRET_${safeKey}`);
  if (providerSpecific) return providerSpecific;
  return getEnvValue(env, 'YMG_WEBHOOK_SECRET');
}

export async function ingestSignedWebhook(
  db: YmgAsyncDb,
  providerKey: string,
  rawBody: string,
  headers: { signature?: string | null; timestamp?: string | null },
  env: AdapterCredentialsEnv
): Promise<{ status: number; body: Record<string, unknown> }> {
  const cleanProvider = providerKey.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 64);
  if (!cleanProvider) {
    return { status: 400, body: { error: 'Invalid webhook provider key.' } };
  }

  const secret = resolveWebhookSecret(cleanProvider, env);
  if (!secret) {
    return {
      status: 503,
      body: {
        error:
          'Webhook endpoint is not configured (missing server-side HMAC secret). Set YMG_WEBHOOK_SECRET or provider-specific secret.',
      },
    };
  }

  const payloadHash = await sha256Hex(rawBody || '');
  const sigCheck = await verifyWebhookHmacSignature({
    secret,
    rawBody: rawBody || '',
    signatureHeader: headers.signature || '',
    timestampHeader: headers.timestamp,
    maxClockSkewSeconds: 300,
  });

  if (!sigCheck.ok) {
    await db.run(
      `INSERT OR IGNORE INTO affiliate_webhook_events (
        provider_key, external_event_id, event_type, signature_valid, payload_hash, status, error_message
      ) VALUES (?, ?, 'unverified', 0, ?, 'rejected', ?)`,
      cleanProvider,
      `rejected-${Date.now()}-${payloadHash.slice(0, 12)}`,
      payloadHash,
      sigCheck.reason || 'Invalid webhook signature'
    );
    return { status: 401, body: { error: sigCheck.reason || 'Invalid webhook signature.' } };
  }

  let parsedPayload: Record<string, unknown>;
  try {
    const json = JSON.parse(rawBody);
    if (!json || typeof json !== 'object' || Array.isArray(json)) {
      throw new Error('Webhook JSON body must be an object.');
    }
    parsedPayload = json as Record<string, unknown>;
  } catch (err) {
    return {
      status: 400,
      body: { error: err instanceof Error ? err.message : 'Invalid JSON webhook body.' },
    };
  }

  let normalized: ReturnType<typeof normalizeWebhookPostback>;
  try {
    normalized = normalizeWebhookPostback(cleanProvider, parsedPayload);
  } catch (err) {
    return {
      status: 400,
      body: { error: err instanceof Error ? err.message : 'Unable to parse webhook payload.' },
    };
  }

  // Deduplicate replay events by (provider_key, external_event_id)
  const existingEvent = await db.get<{ id: number }>(
    `SELECT id FROM affiliate_webhook_events WHERE provider_key = ? AND external_event_id = ?`,
    cleanProvider,
    normalized.externalEventId
  );

  if (existingEvent) {
    return {
      status: 200,
      body: {
        ok: true,
        duplicate: true,
        providerKey: cleanProvider,
        externalEventId: normalized.externalEventId,
      },
    };
  }

  const persisted = await persistNormalizedRecords(db, [normalized.metric], []);
  await db.run(
    `INSERT INTO affiliate_webhook_events (
      provider_key, external_event_id, event_type, signature_valid, payload_hash, status, error_message
    ) VALUES (?, ?, ?, 1, ?, ?, ?)`,
    cleanProvider,
    normalized.externalEventId,
    normalized.eventType,
    payloadHash,
    persisted.unmatchedBrokers.length > 0 ? 'rejected' : 'processed',
    persisted.unmatchedBrokers.length > 0
      ? `Unmatched broker slug(s): ${persisted.unmatchedBrokers.join(', ')}`
      : ''
  );

  await recordAdminAudit(
    db,
    `webhook:${cleanProvider}`,
    'webhook',
    'AFFILIATE_WEBHOOK_PROCESSED',
    'affiliate_webhook_event',
    normalized.externalEventId,
    {
      providerKey: cleanProvider,
      eventType: normalized.eventType,
      upserted: persisted.upserted,
      duplicatesSkipped: persisted.duplicatesSkipped,
    }
  );

  return {
    status: 200,
    body: {
      ok: true,
      duplicate: false,
      providerKey: cleanProvider,
      externalEventId: normalized.externalEventId,
      recordsUpserted: persisted.upserted,
      unmatchedBrokers: persisted.unmatchedBrokers,
    },
  };
}

export async function importCsvAffiliateReport(
  db: YmgAsyncDb,
  actor: { email: string; role: string },
  rawBody: unknown
): Promise<{ status: number; body: Record<string, unknown> }> {
  const parsed = csvImportSchema.safeParse(rawBody);
  if (!parsed.success) {
    return { status: 400, body: { error: 'Invalid CSV import payload.' } };
  }

  const { metrics, errors } = parseAffiliateCsvReport(parsed.data);
  if (metrics.length === 0 && errors.length > 0) {
    return { status: 400, body: { error: errors[0], parseErrors: errors } };
  }

  const persisted = await persistNormalizedRecords(db, metrics, []);
  await db.run(
    `INSERT INTO affiliate_sync_runs (
      provider_key, trigger_type, status, mode, records_fetched, records_upserted,
      duplicates_skipped, error_message, completed_at
    ) VALUES ('csv-report-import', 'csv_import', 'success', 'import', ?, ?, ?, ?, datetime('now'))`,
    metrics.length,
    persisted.upserted,
    persisted.duplicatesSkipped,
    errors.join('; ').slice(0, 500)
  );

  await recordAdminAudit(
    db,
    actor.email,
    actor.role,
    'AFFILIATE_CSV_IMPORT',
    'affiliate_performance_metrics',
    'csv-report-import',
    {
      rowsParsed: metrics.length,
      recordsUpserted: persisted.upserted,
      duplicatesSkipped: persisted.duplicatesSkipped,
      parseErrorsCount: errors.length,
    }
  );

  return {
    status: 200,
    body: {
      ok: true,
      recordsFetched: metrics.length,
      recordsUpserted: persisted.upserted,
      duplicatesSkipped: persisted.duplicatesSkipped,
      unmatchedBrokers: persisted.unmatchedBrokers,
      parseErrors: errors,
    },
  };
}

export async function importEmailDerivedAffiliateReport(
  db: YmgAsyncDb,
  actor: { email: string; role: string },
  rawBody: unknown
): Promise<{ status: number; body: Record<string, unknown> }> {
  const parsed = emailImportSchema.safeParse(rawBody);
  if (!parsed.success) {
    return { status: 400, body: { error: 'Invalid structured email report payload.' } };
  }

  if (parsed.data.records.length === 0 && parsed.data.payouts.length === 0) {
    return { status: 400, body: { error: 'Provide at least one metric record or payout entry.' } };
  }

  let normalized: ReturnType<typeof normalizeEmailDerivedImport>;
  try {
    normalized = normalizeEmailDerivedImport(parsed.data);
  } catch (err) {
    return {
      status: 400,
      body: { error: err instanceof Error ? err.message : 'Unable to normalise email report payload.' },
    };
  }

  const persisted = await persistNormalizedRecords(db, normalized.metrics, normalized.payouts);
  const fetched = normalized.metrics.length + normalized.payouts.length;

  await db.run(
    `INSERT INTO affiliate_sync_runs (
      provider_key, trigger_type, status, mode, records_fetched, records_upserted,
      duplicates_skipped, completed_at
    ) VALUES ('email-derived-import', 'email_import', 'success', 'import', ?, ?, ?, datetime('now'))`,
    fetched,
    persisted.upserted,
    persisted.duplicatesSkipped
  );

  await recordAdminAudit(
    db,
    actor.email,
    actor.role,
    'AFFILIATE_EMAIL_REPORT_IMPORT',
    'affiliate_performance_metrics',
    'email-derived-import',
    {
      sourceSubject: parsed.data.sourceSubject || '',
      recordsFetched: fetched,
      recordsUpserted: persisted.upserted,
      duplicatesSkipped: persisted.duplicatesSkipped,
    }
  );

  return {
    status: 200,
    body: {
      ok: true,
      recordsFetched: fetched,
      recordsUpserted: persisted.upserted,
      duplicatesSkipped: persisted.duplicatesSkipped,
      unmatchedBrokers: persisted.unmatchedBrokers,
    },
  };
}

export async function getUnifiedCommercialReport(
  db: YmgAsyncDb,
  env: AdapterCredentialsEnv,
  query: {
    preset?: string | null;
    startDate?: string | null;
    endDate?: string | null;
    brokerSlug?: string | null;
    displayCurrency?: string | null;
    includeSimulated?: boolean;
    fxRatesUsd?: Record<string, number> | null;
  }
): Promise<UnifiedCommercialReport> {
  const range = resolveReportDateRange({
    preset: query.preset || undefined,
    startDate: query.startDate || undefined,
    endDate: query.endDate || undefined,
  });

  // Never include simulated records in production
  const allowSimulated =
    Boolean(query.includeSimulated) &&
    env.NODE_ENV !== 'production' &&
    (env.YMG_ALLOW_MOCK_INTEGRATIONS === 'true' || env.YMG_ALLOW_MOCK_IMPACT === 'true');

  const whereParts = ['apm.metric_date >= ?', 'apm.metric_date <= ?'];
  const params: unknown[] = [range.startDate, range.endDate];

  if (!allowSimulated) {
    whereParts.push('apm.is_simulated = 0');
  }
  if (query.brokerSlug && query.brokerSlug.trim()) {
    whereParts.push('b.slug = ?');
    params.push(query.brokerSlug.trim().toLowerCase());
  }

  const metrics = await db.all<RawMetricRow>(
    `SELECT
        apm.provider_key,
        apm.broker_id,
        b.slug AS broker_slug,
        b.name AS broker_name,
        apm.metric_date,
        apm.source_type,
        apm.reporting_currency,
        apm.clicks,
        apm.registrations,
        apm.qualified_conversions,
        apm.ftd_count,
        apm.trading_volume,
        apm.cpa_commission,
        apm.revshare_commission,
        apm.pending_commission,
        apm.approved_commission,
        apm.paid_commission
     FROM affiliate_performance_metrics apm
     JOIN brokers b ON b.id = apm.broker_id
     WHERE ${whereParts.join(' AND ')}
     ORDER BY apm.metric_date DESC, b.name ASC`,
    ...params
  );

  const payoutWhere = ['aph.payout_date >= ?', 'aph.payout_date <= ?'];
  const payoutParams: unknown[] = [range.startDate, range.endDate];
  if (!allowSimulated) {
    payoutWhere.push('aph.is_simulated = 0');
  }
  if (query.brokerSlug && query.brokerSlug.trim()) {
    payoutWhere.push('b.slug = ?');
    payoutParams.push(query.brokerSlug.trim().toLowerCase());
  }

  const payouts = await db.all<RawPayoutRow>(
    `SELECT
        aph.id,
        aph.provider_key,
        b.slug AS broker_slug,
        b.name AS broker_name,
        aph.external_payout_id,
        aph.payout_date,
        aph.reporting_currency,
        aph.amount,
        aph.status,
        aph.payment_method,
        aph.reference_code
     FROM affiliate_payout_history aph
     JOIN brokers b ON b.id = aph.broker_id
     WHERE ${payoutWhere.join(' AND ')}
     ORDER BY aph.payout_date DESC, aph.id DESC`,
    ...payoutParams
  );

  const rawProviders = await db.all<ProviderConnectionRecord>(
    'SELECT * FROM affiliate_provider_connections'
  );
  const connectedProvidersCount = rawProviders
    .map((p) => decorateProviderConnection(p, env))
    .filter((p) => p.enabled === 1 && p.connection_status === 'connected').length;

  return buildUnifiedCommercialReport({
    range,
    metrics,
    payouts,
    connectedProvidersCount,
    displayCurrency: query.displayCurrency,
    fxRatesUsd: query.fxRatesUsd || null,
    includesSimulated: allowSimulated,
  });
}
