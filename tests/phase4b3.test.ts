import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { createApp } from '../server.ts';
import worker from '../worker/index.ts';
import type { D1Database, D1PreparedStatement, WorkerEnv } from '../worker/db.ts';
import { hmacSha256Hex, isSafeExternalHttpsUrl } from '../shared/integrations/crypto.ts';
import { buildApplicationPackage } from '../shared/partnerships/engine.ts';

function createMockD1(sqlite: Database.Database): D1Database {
  function makeStmt(query: string, boundParams: unknown[] = []): D1PreparedStatement {
    return {
      bind(...values: unknown[]) {
        for (const v of values) {
          if (v === undefined) throw new TypeError('D1_TYPE_ERROR: undefined');
        }
        return makeStmt(query, values);
      },
      async first<T = Record<string, unknown>>(colName?: string): Promise<T | null> {
        const row = sqlite.prepare(query).get(...boundParams) as Record<string, unknown> | undefined;
        if (!row) return null;
        if (colName) return (row[colName] as T) ?? null;
        return row as T;
      },
      async all<T = Record<string, unknown>>() {
        const results = sqlite.prepare(query).all(...boundParams) as T[];
        return { results, success: true };
      },
      async run() {
        const info = sqlite.prepare(query).run(...boundParams);
        return {
          success: true,
          meta: { changes: info.changes, last_row_id: Number(info.lastInsertRowid) },
        };
      },
    };
  }
  return {
    prepare: (q: string) => makeStmt(q),
    async batch<T = unknown>(stmts: D1PreparedStatement[]): Promise<T[]> {
      const out: T[] = [];
      for (const s of stmts) out.push((await s.run()) as T);
      return out;
    },
  };
}

let server: http.Server;
let baseUrl: string;
let db: Database.Database;
let adminToken: string;

async function reqJson(
  method: string,
  urlPath: string,
  opts?: { body?: unknown; headers?: Record<string, string>; rawBody?: string }
): Promise<{ status: number; data: any }> {
  const headers: Record<string, string> = { ...(opts?.headers || {}) };
  let bodyStr: string | undefined;
  if (opts?.rawBody !== undefined) {
    bodyStr = opts.rawBody;
    if (!headers['Content-Type']) headers['Content-Type'] = 'application/json';
  } else if (opts?.body !== undefined) {
    bodyStr = JSON.stringify(opts.body);
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(`${baseUrl}${urlPath}`, { method, headers, body: bodyStr });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

test.before(async () => {
  const created = createApp(':memory:');
  db = created.db;
  server = http.createServer(created.app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address() as { port: number };
  baseUrl = `http://127.0.0.1:${addr.port}`;

  // Bootstrap super admin
  const boot = await reqJson('POST', '/api/admin/auth/bootstrap', {
    body: {
      email: 'owner@yourmarketgateway.com',
      displayName: 'YMG Owner',
      password: 'Phase4B3-StrongPassword!',
    },
  });
  assert.equal(boot.status, 201);
  adminToken = boot.data.token;
});

test.after(() => {
  server?.close();
  db?.close();
});

test('4B3-1. OpenAPI 3.1.0 schema is machine-readable, lists ChatGPT Actions operations & contains no secrets', async () => {
  const { status, data } = await reqJson('GET', '/api/external/v1/openapi.json');
  assert.equal(status, 200);
  assert.equal(data.openapi, '3.1.0');
  assert.ok(data.paths['/api/external/v1/partnerships']);
  assert.ok(data.paths['/api/external/v1/partnerships/{brokerSlug}'].patch);
  assert.ok(data.paths['/api/external/v1/partnerships/batch'].post);
  assert.equal(data.components.securitySchemes.BearerApiKey.scheme, 'bearer');
  assert.ok(!JSON.stringify(data).includes('ymg_ext_'));
});

test('4B3-2. External Assistant API authentication, scoping, single/batch updates, idempotency & draft-only guardrail', async () => {
  // Unauthenticated rejected
  const unauth = await reqJson('GET', '/api/external/v1/partnerships');
  assert.equal(unauth.status, 401);

  // Create read+write token (WITHOUT draft_links scope first)
  const rwTokenRes = await reqJson('POST', '/api/admin/integrations/assistant-tokens', {
    headers: { Authorization: `Bearer ${adminToken}` },
    body: { name: 'ReadWrite Assistant', scopes: ['partnerships:read', 'partnerships:write'], expires_in_days: 30 },
  });
  assert.equal(rwTokenRes.status, 201);
  assert.ok(rwTokenRes.data.token.startsWith('ymg_ext_'));
  const rwToken = rwTokenRes.data.token as string;
  const rwTokenId = rwTokenRes.data.id as number;

  // Verify DB stores ONLY SHA-256 hash, never plaintext
  const storedTokenRow = db
    .prepare('SELECT token_hash, token_prefix FROM external_api_tokens WHERE id = ?')
    .get(rwTokenId) as { token_hash: string; token_prefix: string };
  assert.equal(storedTokenRow.token_hash.length, 64);
  assert.notEqual(storedTokenRow.token_hash, rwToken);
  assert.ok(!storedTokenRow.token_hash.includes('ymg_ext_'));

  // Retrieve partnerships list
  const listRes = await reqJson('GET', '/api/external/v1/partnerships?brokerSlug=pepperstone', {
    headers: { Authorization: `Bearer ${rwToken}` },
  });
  assert.equal(listRes.status, 200);
  assert.equal(listRes.data.count, 1);
  assert.equal(listRes.data.brokers[0].broker_slug, 'pepperstone');

  // Single broker update with Idempotency-Key (all fields)
  const idempKey = 'idemp-pepperstone-2026-04-12-001';
  const patchPayload = {
    applicant_type: 'individual',
    application_status: 'awaiting_broker_approval',
    submission_date: '2026-04-12',
    application_reference: 'PEP-IMP-2026-8841',
    verification_status: 'fully_verified',
    broker_response_summary: 'Domain ownership verified via impact-site-verification; under 5-day review.',
    follow_up_date: '2026-04-19',
    outstanding_actions: 'Request Impact.com API credentials once approved.',
    contractual_requirements: 'UK FSMA Section 21 wording required for UK audiences.',
    manager_name: 'Jordan Taylor',
    manager_email: 'partners@pepperstone.com',
    manager_contact_notes: 'Direct Impact.com partner manager',
    api_availability: 'confirmed',
    api_integration_notes: 'Impact.com Media Partner API v16 confirmed.',
  };

  const upd1 = await reqJson('PATCH', '/api/external/v1/partnerships/pepperstone', {
    headers: { Authorization: `Bearer ${rwToken}`, 'Idempotency-Key': idempKey },
    body: patchPayload,
  });
  assert.equal(upd1.status, 200);
  assert.equal(upd1.data.ok, true);
  assert.equal(upd1.data.application_status, 'awaiting_broker_approval');

  // Replay with same Idempotency-Key returns cached result without creating duplicates
  const updReplay = await reqJson('PATCH', '/api/external/v1/partnerships/pepperstone', {
    headers: { Authorization: `Bearer ${rwToken}`, 'Idempotency-Key': idempKey },
    body: patchPayload,
  });
  assert.equal(updReplay.status, 200);
  assert.equal(updReplay.data.idempotentReplay, true);

  // Conflicting payload with same Idempotency-Key rejected (409)
  const updConflict = await reqJson('PATCH', '/api/external/v1/partnerships/pepperstone', {
    headers: { Authorization: `Bearer ${rwToken}`, 'Idempotency-Key': idempKey },
    body: { ...patchPayload, application_reference: 'DIFFERENT-REF' },
  });
  assert.equal(updConflict.status, 409);

  // Token without partnerships:draft_links scope cannot submit draft_tracking_link (403)
  const deniedDraft = await reqJson('PATCH', '/api/external/v1/partnerships/pepperstone', {
    headers: { Authorization: `Bearer ${rwToken}` },
    body: {
      draft_tracking_link: { destination_url: 'https://pepperstone.sjv.io/c/draft-example' },
    },
  });
  assert.equal(deniedDraft.status, 403);

  // Create full-scope token (read + write + draft_links)
  const fullTokenRes = await reqJson('POST', '/api/admin/integrations/assistant-tokens', {
    headers: { Authorization: `Bearer ${adminToken}` },
    body: {
      name: 'ChatGPT Full Assistant',
      scopes: ['partnerships:read', 'partnerships:write', 'partnerships:draft_links'],
    },
  });
  assert.equal(fullTokenRes.status, 201);
  const fullToken = fullTokenRes.data.token as string;

  // Attempt to auto-publish link MUST be blocked with 403
  const autoPubBlocked = await reqJson('PATCH', '/api/external/v1/partnerships/pepperstone', {
    headers: { Authorization: `Bearer ${fullToken}` },
    body: {
      draft_tracking_link: {
        destination_url: 'https://pepperstone.sjv.io/c/draft-example',
        link_enabled: true,
      },
    },
  });
  assert.equal(autoPubBlocked.status, 403);

  // Batch update across multiple brokers (one with valid draft link, one with unknown broker)
  const batchRes = await reqJson('POST', '/api/external/v1/partnerships/batch', {
    headers: { Authorization: `Bearer ${fullToken}`, 'Idempotency-Key': 'batch-2026-04-12-001' },
    body: {
      updates: [
        {
          broker_slug: 'pepperstone',
          application_status: 'partnership_approved',
          partnership_approval_status: 'approved',
          draft_tracking_link: {
            destination_url: 'https://pepperstone.sjv.io/c/draft-approved-123',
            label: 'Pepperstone Draft Link',
          },
        },
        {
          broker_slug: 'xm',
          applicant_type: 'individual',
          application_status: 'application_submitted',
          submission_date: '2026-04-12',
          follow_up_date: '2026-04-18',
          outstanding_actions: 'Confirm S2S postbacks in XM Partner Personal Area.',
        },
        {
          broker_slug: 'nonexistent-broker-xyz',
          application_status: 'application_submitted',
        },
      ],
    },
  });
  assert.equal(batchRes.status, 200);
  assert.equal(batchRes.data.processed, 3);
  assert.equal(batchRes.data.succeeded, 2);
  assert.equal(batchRes.data.failed, 1);

  // Verify draft tracking link is strictly disabled (link_enabled = 0, compliance_approved = 0)
  const draftRow = db
    .prepare("SELECT destination_url, link_enabled, compliance_approved FROM referral_links WHERE destination_url = 'https://pepperstone.sjv.io/c/draft-approved-123'")
    .get() as { destination_url: string; link_enabled: number; compliance_approved: number };
  assert.ok(draftRow);
  assert.equal(draftRow.link_enabled, 0);
  assert.equal(draftRow.compliance_approved, 0);

  // Verify existing established affiliate links (IC Markets, Blueberry Markets, Tickmill) remain completely intact!
  const preservedBrokerUrls = db
    .prepare(
      `SELECT slug, official_website
       FROM brokers
       WHERE slug IN ('ic-markets', 'blueberry-markets', 'tickmill')`
    )
    .all() as Array<{ slug: string; official_website: string }>;
  const bySlug = new Map(preservedBrokerUrls.map((r) => [r.slug, r.official_website]));
  assert.equal(bySlug.get('ic-markets'), 'https://ic.com/?camp=26058');
  assert.equal(bySlug.get('blueberry-markets'), 'https://portal.blueberrymarkets.com/rc/6gklvo990h');
  assert.equal(bySlug.get('tickmill'), 'https://www.tickmill.com');

  const preservedReferralLinks = db
    .prepare(
      `SELECT b.slug, rl.destination_url
       FROM referral_links rl
       JOIN brokers b ON b.id = rl.broker_id
       WHERE b.slug IN ('ic-markets', 'blueberry-markets', 'tickmill')`
    )
    .all() as Array<{ slug: string; destination_url: string }>;
  const refBySlug = new Map(preservedReferralLinks.map((r) => [r.slug, r.destination_url]));
  assert.equal(refBySlug.get('ic-markets'), 'https://ic.com/?camp=26058');
  assert.equal(refBySlug.get('blueberry-markets'), 'https://portal.blueberrymarkets.com/rc/6gklvo990h');
  assert.equal(refBySlug.get('tickmill'), 'https://go.tickmill.com/visit/?bta=37570&brand=tickmill');

  // Revoke rwToken and confirm immediate rejection
  const revokeRes = await reqJson('DELETE', `/api/admin/integrations/assistant-tokens/${rwTokenId}`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(revokeRes.status, 200);
  const afterRevoke = await reqJson('GET', '/api/external/v1/partnerships', {
    headers: { Authorization: `Bearer ${rwToken}` },
  });
  assert.equal(afterRevoke.status, 401);
});

test('4B3-3. Priority Broker API Discovery seeds all 14 priority brokers & distinguishes Trading APIs from Affiliate APIs', async () => {
  const { status, data } = await reqJson('GET', '/api/admin/integrations/overview', {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(status, 200);

  const slugs = new Set((data.brokerApiDiscovery as any[]).map((d) => d.broker_slug));
  const priority14 = [
    'ic-markets',
    'blueberry-markets',
    'tickmill',
    'pepperstone',
    'ig',
    'xm',
    'eightcap',
    'blackbull-markets',
    'fusion-markets',
    'hfm',
    'cmc-markets',
    'vantage-fx',
    'oanda',
    'xtb',
  ];
  for (const slug of priority14) {
    assert.ok(slugs.has(slug), `Expected priority broker ${slug} in broker_api_discovery`);
  }

  // OANDA must NOT be marked confirmed solely because of OANDA v20 trading API
  const oanda = data.brokerApiDiscovery.find((d: any) => d.broker_slug === 'oanda');
  assert.equal(oanda.api_availability, 'not_publicly_documented');
  assert.ok(oanda.trading_api_distinction_note.toLowerCase().includes('v20'));

  // Vantage & Eightcap must NOT be marked confirmed solely because of Cellxpert
  const vantage = data.brokerApiDiscovery.find((d: any) => d.broker_slug === 'vantage-fx');
  assert.equal(vantage.api_availability, 'potentially_available');

  // HFM & Pepperstone are confirmed affiliate APIs
  const hfm = data.brokerApiDiscovery.find((d: any) => d.broker_slug === 'hfm');
  assert.equal(hfm.api_availability, 'confirmed');
  const pepperstone = data.brokerApiDiscovery.find((d: any) => d.broker_slug === 'pepperstone');
  assert.equal(pepperstone.api_availability, 'confirmed');

  // SSRF URL validation check
  assert.equal(isSafeExternalHttpsUrl('https://api.impact.com/test'), true);
  assert.equal(isSafeExternalHttpsUrl('http://api.impact.com/test'), false);
  assert.equal(isSafeExternalHttpsUrl('https://127.0.0.1/internal'), false);
  assert.equal(isSafeExternalHttpsUrl('https://169.254.169.254/latest/meta-data'), false);
});

test('4B3-4. Signed Webhooks enforce fail-closed secret, constant-time HMAC-SHA256, replay window & deduplication', async () => {
  const payloadObj = {
    external_event_id: 'xm-evt-2026-04-12-001',
    broker_slug: 'xm',
    event_type: 'ftd_conversion',
    metric_date: '2026-04-12',
    reporting_currency: 'EUR',
    payout: 350,
    status: 'approved',
  };
  const rawBody = JSON.stringify(payloadObj);

  // Without secret configured -> fail-closed 503
  delete process.env.YMG_WEBHOOK_SECRET;
  delete process.env.YMG_WEBHOOK_SECRET_XM;
  const noSecretRes = await reqJson('POST', '/api/integrations/webhooks/xm', { rawBody });
  assert.equal(noSecretRes.status, 503);

  // Configure server-side secret for test
  process.env.YMG_WEBHOOK_SECRET_XM = 'test-xm-webhook-secret-999';
  try {
    const nowTs = String(Math.floor(Date.now() / 1000));
    const validSig = await hmacSha256Hex('test-xm-webhook-secret-999', `${nowTs}.${rawBody}`);

    // Bad signature rejected (401)
    const badSig = await reqJson('POST', '/api/integrations/webhooks/xm', {
      rawBody,
      headers: { 'X-YMG-Signature': 'sha256=' + '0'.repeat(64), 'X-YMG-Timestamp': nowTs },
    });
    assert.equal(badSig.status, 401);

    // Expired timestamp outside ±300s rejected (401)
    const oldTs = String(Math.floor(Date.now() / 1000) - 900);
    const oldSig = await hmacSha256Hex('test-xm-webhook-secret-999', `${oldTs}.${rawBody}`);
    const expiredRes = await reqJson('POST', '/api/integrations/webhooks/xm', {
      rawBody,
      headers: { 'X-YMG-Signature': `sha256=${oldSig}`, 'X-YMG-Timestamp': oldTs },
    });
    assert.equal(expiredRes.status, 401);

    // Valid signature accepted (200)
    const okRes = await reqJson('POST', '/api/integrations/webhooks/xm', {
      rawBody,
      headers: { 'X-YMG-Signature': `sha256=${validSig}`, 'X-YMG-Timestamp': nowTs },
    });
    assert.equal(okRes.status, 200);
    assert.equal(okRes.data.ok, true);
    assert.equal(okRes.data.duplicate, false);
    assert.equal(okRes.data.recordsUpserted, 1);

    // Duplicate replay with same external_event_id does NOT double-count
    const dupRes = await reqJson('POST', '/api/integrations/webhooks/xm', {
      rawBody,
      headers: { 'X-YMG-Signature': `sha256=${validSig}`, 'X-YMG-Timestamp': nowTs },
    });
    assert.equal(dupRes.status, 200);
    assert.equal(dupRes.data.duplicate, true);
  } finally {
    delete process.env.YMG_WEBHOOK_SECRET_XM;
  }
});

test('4B3-5. CSV & Email report ingestion, deduplication, multi-currency unified commercial reporting & null-vs-zero semantics', async () => {
  const csvText = [
    'broker_slug,metric_date,reporting_currency,clicks,registrations,qualified_conversions,ftd_count,cpa_commission,pending_commission,approved_commission,paid_commission,external_record_id',
    'ic-markets,2026-04-10,USD,120,10,3,3,900,0,900,0,icm-2026-04-10-a',
    'tickmill,2026-04-11,GBP,0,0,0,0,0,0,0,0,tick-2026-04-11-zero',
  ].join('\n');

  const csv1 = await reqJson('POST', '/api/admin/integrations/import/csv', {
    headers: { Authorization: `Bearer ${adminToken}` },
    body: { csvText },
  });
  assert.equal(csv1.status, 200);
  assert.equal(csv1.data.recordsUpserted, 2);
  assert.equal(csv1.data.duplicatesSkipped, 0);

  // Repeat CSV upload skips duplicates
  const csv2 = await reqJson('POST', '/api/admin/integrations/import/csv', {
    headers: { Authorization: `Bearer ${adminToken}` },
    body: { csvText },
  });
  assert.equal(csv2.status, 200);
  assert.equal(csv2.data.recordsUpserted, 0);
  assert.equal(csv2.data.duplicatesSkipped, 2);

  // Structured email-derived import with payout history
  const emailRes = await reqJson('POST', '/api/admin/integrations/import/email', {
    headers: { Authorization: `Bearer ${adminToken}` },
    body: {
      sourceSubject: 'Blueberry Partners April Statement',
      sourceDate: '2026-04-11',
      records: [
        {
          broker_slug: 'blueberry-markets',
          metric_date: '2026-04-11',
          reporting_currency: 'AUD',
          clicks: 30,
          registrations: 4,
          ftd_count: 1,
          cpa_commission: 400,
          paid_commission: 400,
          external_record_id: 'bb-email-2026-04-11',
        },
      ],
      payouts: [
        {
          broker_slug: 'blueberry-markets',
          payout_date: '2026-04-11',
          reporting_currency: 'AUD',
          amount: 400,
          status: 'paid',
          payment_method: 'Bank transfer',
          reference_code: 'BB-PAY-001',
        },
      ],
    },
  });
  assert.equal(emailRes.status, 200);
  assert.equal(emailRes.data.recordsUpserted, 2);

  // Insert a simulated record and verify unified report excludes it by default!
  db.prepare(
    `INSERT INTO affiliate_performance_metrics (
      provider_key, broker_id, metric_date, external_record_id, source_type, is_simulated,
      reporting_currency, clicks, cpa_commission
    ) VALUES ('impact', (SELECT id FROM brokers WHERE slug = 'pepperstone'), '2026-04-11', 'sim-only-1', 'api', 1, 'USD', 9999, 99999)`
  ).run();

  const reportRes = await reqJson(
    'GET',
    '/api/admin/reports/unified?preset=custom&startDate=2026-04-01&endDate=2026-04-30&displayCurrency=GBP',
    { headers: { Authorization: `Bearer ${adminToken}` } }
  );
  assert.equal(reportRes.status, 200);
  const rep = reportRes.data;
  assert.equal(rep.includesSimulated, false);
  // Simulated 9999 clicks MUST NOT appear
  assert.equal(rep.summary.clicks, 150); // 120 (IC) + 0 (Tickmill) + 30 (Blueberry)
  // tradingVolume was never provided -> must stay null (Unavailable), NOT 0!
  assert.equal(rep.summary.tradingVolume, null);
  // Original currencies preserved verbatim: AUD, EUR (from XM webhook), GBP (Tickmill genuine 0), USD (IC Markets)
  const currencyCodes = rep.summary.byCurrency.map((c: any) => c.currency);
  assert.deepEqual(currencyCodes, ['AUD', 'EUR', 'GBP', 'USD']);
  const gbpRow = rep.summary.byCurrency.find((c: any) => c.currency === 'GBP');
  assert.equal(gbpRow.cpaCommission, 0); // genuine zero preserved!
  const usdRow = rep.summary.byCurrency.find((c: any) => c.currency === 'USD');
  assert.equal(usdRow.cpaCommission, 900);
  // Calculated indicative conversion explicitly marked as estimate
  assert.equal(rep.summary.calculatedDisplayCurrencyTotals.currency, 'GBP');
  assert.equal(rep.summary.calculatedDisplayCurrencyTotals.isCalculatedEstimate, true);
  assert.ok(rep.summary.calculatedDisplayCurrencyTotals.cpaCommission > 0);
  // Payout history included
  assert.equal(rep.payoutHistory.length, 1);
  assert.equal(rep.payoutHistory[0].amount, 400);
});

test('4B3-6. Provider adapter fail-closed behaviour, sync failure isolation & Cloudflare Worker D1 + Cron parity', async () => {
  // Missing Impact.com credentials -> fail closed (not_connected / 503), no fake metrics written
  delete process.env.IMPACT_ACCOUNT_SID;
  delete process.env.IMPACT_AUTH_TOKEN;
  delete process.env.YMG_ALLOW_MOCK_IMPACT;
  delete process.env.YMG_ALLOW_MOCK_INTEGRATIONS;

  const impactTest = await reqJson('POST', '/api/admin/integrations/providers/impact/test', {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(impactTest.status, 200);
  assert.equal(impactTest.data.ok, false);
  assert.equal(impactTest.data.mode, 'not_connected');

  const impactSync = await reqJson('POST', '/api/admin/integrations/providers/impact/sync', {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(impactSync.status, 503);
  assert.equal(impactSync.data.mode, 'not_connected');

  // Verify Worker D1 migration 0005 applies cleanly on top of 0001-0004 without BEGIN/COMMIT
  const migrationFiles = [
    '0001_schema.sql',
    '0002_seed.sql',
    '0003_phase4a_partnerships.sql',
    '0004_phase4b_assisted_applications.sql',
    '0005_phase4b3_automation_integrations.sql',
  ];
  const d1Sqlite = new Database(':memory:');
  for (const file of migrationFiles) {
    const sql = fs.readFileSync(path.resolve(process.cwd(), 'cloudflare', 'd1', file), 'utf8');
    assert.ok(!/^\s*(BEGIN|COMMIT)\b/im.test(sql), `${file} must not contain BEGIN/COMMIT`);
    d1Sqlite.exec(sql);
  }

  const workerEnv: WorkerEnv = {
    DB: createMockD1(d1Sqlite),
    APP_URL: 'https://yourmarketgateway.com',
    YMG_ADMIN_BOOTSTRAP_SECRET: 'worker-4b3-bootstrap-secret',
    YMG_WEBHOOK_SECRET: 'worker-webhook-secret-xyz',
  };

  // Worker OpenAPI endpoint
  const oaRes = await worker.fetch(new Request('https://yourmarketgateway.com/api/external/v1/openapi.json'), workerEnv);
  assert.equal(oaRes.status, 200);
  const oaJson = (await oaRes.json()) as any;
  assert.equal(oaJson.openapi, '3.1.0');

  // Worker bootstrap admin -> create external assistant token -> update broker via Worker External API
  const wBoot = await worker.fetch(
    new Request('https://yourmarketgateway.com/api/admin/auth/bootstrap', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'admin@yourmarketgateway.com',
        displayName: 'Worker Admin',
        password: 'WorkerPassword4B3!',
        bootstrapSecret: 'worker-4b3-bootstrap-secret',
      }),
    }),
    workerEnv
  );
  assert.equal(wBoot.status, 201);
  const wAdminToken = ((await wBoot.json()) as any).token;

  const wTokRes = await worker.fetch(
    new Request('https://yourmarketgateway.com/api/admin/integrations/assistant-tokens', {
      method: 'POST',
      headers: { Authorization: `Bearer ${wAdminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Worker ChatGPT',
        scopes: ['partnerships:read', 'partnerships:write', 'partnerships:draft_links'],
      }),
    }),
    workerEnv
  );
  assert.equal(wTokRes.status, 201);
  const wExtToken = ((await wTokRes.json()) as any).token;

  const wPatch = await worker.fetch(
    new Request('https://yourmarketgateway.com/api/external/v1/partnerships/hfm', {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${wExtToken}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': 'worker-hfm-001',
      },
      body: JSON.stringify({
        applicant_type: 'individual',
        application_status: 'application_submitted',
        submission_date: '2026-04-12',
        api_availability: 'confirmed',
      }),
    }),
    workerEnv
  );
  assert.equal(wPatch.status, 200);

  // Worker Cron Trigger scheduled() executes cleanly with failure isolation even when an enabled provider lacks credentials
  d1Sqlite.prepare("UPDATE affiliate_provider_connections SET enabled = 1, schedule_enabled = 1 WHERE provider_key IN ('impact', 'cellxpert')").run();
  await worker.scheduled({ cron: '0 */6 * * *', scheduledTime: Date.now() }, workerEnv);
  const cronRuns = d1Sqlite
    .prepare("SELECT provider_key, trigger_type, status FROM affiliate_sync_runs WHERE trigger_type = 'scheduled'")
    .all() as Array<{ provider_key: string; trigger_type: string; status: string }>;
  assert.equal(cronRuns.length, 2); // Both ran independently (failure isolated!)

  // Verify wrangler.jsonc defines free-tier cron trigger
  const wranglerCfg = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'wrangler.jsonc'), 'utf8'));
  assert.ok(Array.isArray(wranglerCfg.triggers?.crons) && wranglerCfg.triggers.crons.length >= 1);

  d1Sqlite.close();
});

test('4B3-7. Individual-first application strategy recommends individual when permitted and falls back to corporate when unavailable', () => {
  const baseIntel: any = {
    has_affiliate_programme: 'confirmed',
    programme_name: 'Sample Partner Programme',
    programme_type: 'direct_portal',
    individual_eligibility_status: 'confirmed_accepted',
    corporate_eligibility_status: 'confirmed_accepted',
    preferred_applicant_reasoning: '',
    supported_products_json: '["Forex"]',
    required_verification_documents_json: '[]',
    commercial_models_json: '["cpa"]',
    payment_methods_json: '["Bank Transfer"]',
    accepted_marketing_channels_json: '["Website"]',
    individual_requirements_json: '{}',
    corporate_requirements_json: '{}',
    partnership_flexibility_json: '{}',
  };
  const profiles: any[] = [
    {
      profile_type: 'individual',
      is_preferred: 0,
      profile_name: 'Owner Individual',
      legal_entity_name: 'Individual Applicant',
      country_of_incorporation_or_residence: 'United Kingdom',
      registered_address: '10 Example St, London',
      correspondence_address: '',
      courier_address: '',
      default_address_type: 'registered',
      authorised_representative: 'Owner',
      business_email: 'owner@yourmarketgateway.com',
      business_phone: '+44 20 0000 0000',
      primary_website: 'https://yourmarketgateway.com',
      business_activities: 'Financial comparison',
      professional_background: 'Independent financial research publisher',
      trading_education_experience: 'Retail trading risk education',
      affiliate_marketing_experience: 'Financial comparison publishing',
      marketing_strategy: 'Organic SEO',
      audience_characteristics: 'Retail traders',
      intended_promotional_activities: 'Comparison tables',
      website_ownership_statement: 'Owner of yourmarketgateway.com',
    },
    {
      profile_type: 'corporate',
      is_preferred: 1,
      profile_name: 'Topquest Limited',
      legal_entity_name: 'Topquest Limited',
      company_registration_number: '08989806',
      country_of_incorporation_or_residence: 'United Kingdom',
      registered_address: '',
      correspondence_address: '',
      courier_address: '',
      default_address_type: 'correspondence',
      authorised_representative: 'Director',
      business_email: 'partners@yourmarketgateway.com',
      business_phone: '+44 20 0000 0001',
      primary_website: 'https://yourmarketgateway.com',
      business_activities: 'Financial research',
      professional_background: 'UK financial comparison publisher',
      trading_education_experience: 'Trading calculators and guides',
      affiliate_marketing_experience: 'Broker comparison referrals',
      marketing_strategy: 'Organic SEO',
      audience_characteristics: 'Global traders',
      intended_promotional_activities: 'Editorial reviews',
      website_ownership_statement: 'Operated by Topquest Limited',
    },
  ];

  // 1. Individual permitted -> Individual recommended first
  const pkgIndividual = buildApplicationPackage({
    intel: baseIntel,
    brokerName: 'Sample Broker',
    brokerSlug: 'sample-broker',
    profiles,
    channels: [],
    existingRelationships: [],
  });
  assert.equal(pkgIndividual.recommendedApplicantType, 'individual');
  assert.equal(pkgIndividual.alternativeApplicantType, 'corporate');

  // 2. Individual unavailable, corporate permitted -> Corporate fallback
  const pkgCorporate = buildApplicationPackage({
    intel: { ...baseIntel, individual_eligibility_status: 'confirmed_unavailable' },
    brokerName: 'Corporate Only Broker',
    brokerSlug: 'corporate-only',
    profiles,
    channels: [],
    existingRelationships: [],
  });
  assert.equal(pkgCorporate.recommendedApplicantType, 'corporate');
});
