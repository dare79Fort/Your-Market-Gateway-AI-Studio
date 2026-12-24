import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { createApp } from '../server.ts';
import worker from '../worker/index.ts';
import type { D1Database, D1PreparedStatement, WorkerEnv } from '../worker/db.ts';
import { hmacSha256Hex } from '../shared/integrations/crypto.ts';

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

const TEST_HASH_SECRET = 'ymg-test-persistent-id-hash-secret-9f2a1d';
const BB_TOKEN_V1 = 'bb-secret-token-v1-a8f3e9c210';
const BB_TOKEN_V2 = 'bb-secret-token-v2-77b54d11ee';
const TICKMILL_TOKEN = 'tm-secret-token-v1-55cc90aa11';

const RAW_LEAD_ID = 'RAW-LEAD-SENSITIVE-9001';
const RAW_USER_ID = 'RAW-USER-SENSITIVE-7744';
const RAW_AFP = 'RAW-AFP-SUBID-SECRET-42';

async function reqJson(
  method: string,
  urlPath: string,
  opts?: { body?: unknown; headers?: Record<string, string>; rawBody?: string }
): Promise<{ status: number; data: any; headers: Headers }> {
  const headers: Record<string, string> = { ...(opts?.headers || {}) };
  let bodyStr: string | undefined;
  if (opts?.rawBody !== undefined) {
    bodyStr = opts.rawBody;
    if (!headers['Content-Type']) headers['Content-Type'] = 'application/x-www-form-urlencoded';
  } else if (opts?.body !== undefined) {
    bodyStr = JSON.stringify(opts.body);
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(`${baseUrl}${urlPath}`, { method, headers, body: bodyStr });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data, headers: res.headers };
}

function clearCellxpertEnv() {
  delete process.env.YMG_POSTBACK_ID_HASH_SECRET;
  delete process.env.YMG_CELLXPERT_POSTBACK_TOKEN_BLACKBULL;
  delete process.env.YMG_CELLXPERT_POSTBACK_TOKEN_BLACKBULL_PREVIOUS;
  delete process.env.YMG_CELLXPERT_POSTBACK_TOKEN_TICKMILL;
  delete process.env.YMG_CELLXPERT_POSTBACK_TOKEN_TICKMILL_PREVIOUS;
  delete process.env.YMG_CELLXPERT_POSTBACK_TOKEN_VANTAGE_FX;
  delete process.env.YMG_WEBHOOK_SECRET_XM;
}

test.before(async () => {
  clearCellxpertEnv();
  const created = createApp(':memory:');
  db = created.db;
  server = http.createServer(created.app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address() as { port: number };
  baseUrl = `http://127.0.0.1:${addr.port}`;

  const boot = await reqJson('POST', '/api/admin/auth/bootstrap', {
    body: {
      email: 'owner@yourmarketgateway.com',
      displayName: 'YMG Owner',
      password: 'Phase4B5-StrongPassword!',
    },
  });
  assert.equal(boot.status, 201);
  adminToken = boot.data.token;
});

test.after(() => {
  clearCellxpertEnv();
  server?.close();
  db?.close();
});

test('4B5-1. Fail-closed auth, missing secrets, invalid affiliate ID, IP allowlist, HTTP methods & response headers', async () => {
  clearCellxpertEnv();

  // 1) Missing broker auth token -> 503 fail closed
  const noAuthSecret = await reqJson(
    'GET',
    `/api/integrations/postbacks/cellxpert/blackbull-markets?token=${BB_TOKEN_V1}&aid=43599&event=lead&leadid=L1`
  );
  assert.equal(noAuthSecret.status, 503);
  assert.ok(noAuthSecret.headers.get('cache-control')?.includes('no-store'));
  assert.equal(noAuthSecret.headers.get('referrer-policy'), 'no-referrer');
  assert.ok(noAuthSecret.headers.get('x-robots-tag')?.includes('noindex'));

  // 2) Auth token present, but separate persistent ID hash secret missing -> 503 fail closed
  process.env.YMG_CELLXPERT_POSTBACK_TOKEN_BLACKBULL = BB_TOKEN_V1;
  const noHashSecret = await reqJson(
    'GET',
    `/api/integrations/postbacks/cellxpert/blackbull-markets?token=${BB_TOKEN_V1}&aid=43599&event=lead&leadid=L1`
  );
  assert.equal(noHashSecret.status, 503);
  assert.match(String(noHashSecret.data.error), /YMG_POSTBACK_ID_HASH_SECRET/);

  // 3) Both secrets configured -> missing token -> 401
  process.env.YMG_POSTBACK_ID_HASH_SECRET = TEST_HASH_SECRET;
  const missingToken = await reqJson(
    'GET',
    '/api/integrations/postbacks/cellxpert/blackbull-markets?aid=43599&event=lead&leadid=L1'
  );
  assert.equal(missingToken.status, 401);

  // 4) Wrong token -> 401
  const badToken = await reqJson(
    'GET',
    '/api/integrations/postbacks/cellxpert/blackbull-markets?token=wrong-token-value&aid=43599&event=lead&leadid=L1'
  );
  assert.equal(badToken.status, 401);

  // 5) Wrong affiliate ID -> 403
  const badAid = await reqJson(
    'GET',
    `/api/integrations/postbacks/cellxpert/blackbull-markets?token=${BB_TOKEN_V1}&aid=99999&event=lead&leadid=L1`
  );
  assert.equal(badAid.status, 403);

  // 6) Unsupported HTTP method (DELETE) -> 405
  const badMethod = await reqJson(
    'DELETE',
    `/api/integrations/postbacks/cellxpert/blackbull-markets?token=${BB_TOKEN_V1}&aid=43599&event=lead&leadid=L1`
  );
  assert.equal(badMethod.status, 405);

  // 7) Unknown broker slug -> 404
  const unknownBroker = await reqJson(
    'GET',
    `/api/integrations/postbacks/cellxpert/nonexistent-broker?token=${BB_TOKEN_V1}&event=lead&leadid=L1`
  );
  assert.equal(unknownBroker.status, 404);
});

test('4B5-2. Multi-broker secret isolation (zero cross-broker fallback)', async () => {
  process.env.YMG_POSTBACK_ID_HASH_SECRET = TEST_HASH_SECRET;
  process.env.YMG_CELLXPERT_POSTBACK_TOKEN_BLACKBULL = BB_TOKEN_V1;
  process.env.YMG_CELLXPERT_POSTBACK_TOKEN_TICKMILL = TICKMILL_TOKEN;

  // BlackBull token MUST be rejected on Tickmill endpoint
  const bbOnTickmill = await reqJson(
    'GET',
    `/api/integrations/postbacks/cellxpert/tickmill?token=${BB_TOKEN_V1}&event=registration&userid=TM-U1`
  );
  assert.equal(bbOnTickmill.status, 401);

  // Tickmill token MUST be rejected on BlackBull endpoint
  const tmOnBlackbull = await reqJson(
    'GET',
    `/api/integrations/postbacks/cellxpert/blackbull-markets?token=${TICKMILL_TOKEN}&aid=43599&event=registration&userid=BB-U1`
  );
  assert.equal(tmOnBlackbull.status, 401);

  // Unconfigured broker (vantage-fx) fails closed with 503 even when other brokers have secrets
  const vantageNoSecret = await reqJson(
    'GET',
    `/api/integrations/postbacks/cellxpert/vantage-fx?token=${BB_TOKEN_V1}&event=registration&userid=V-U1`
  );
  assert.equal(vantageNoSecret.status, 503);
});

test('4B5-3. Macro & input validation rejects unsubstituted placeholders and invalid amounts', async () => {
  process.env.YMG_POSTBACK_ID_HASH_SECRET = TEST_HASH_SECRET;
  process.env.YMG_CELLXPERT_POSTBACK_TOKEN_BLACKBULL = BB_TOKEN_V1;

  // Unsubstituted [leadid]
  const rawLeadMacro = await reqJson(
    'GET',
    `/api/integrations/postbacks/cellxpert/blackbull-markets?token=${BB_TOKEN_V1}&aid=43599&event=lead&leadid=%5Bleadid%5D`
  );
  assert.equal(rawLeadMacro.status, 400);

  // Unsubstituted [userid]
  const rawUserMacro = await reqJson(
    'GET',
    `/api/integrations/postbacks/cellxpert/blackbull-markets?token=${BB_TOKEN_V1}&aid=43599&event=registration&userid=%5Buserid%5D`
  );
  assert.equal(rawUserMacro.status, 400);

  // Unsubstituted [commissionamount]
  const rawCommMacro = await reqJson(
    'GET',
    `/api/integrations/postbacks/cellxpert/blackbull-markets?token=${BB_TOKEN_V1}&aid=43599&event=qualified_cpa&userid=U-MACRO-1&commissionamount=%5Bcommissionamount%5D`
  );
  assert.equal(rawCommMacro.status, 400);

  // Negative commission amount
  const negComm = await reqJson(
    'GET',
    `/api/integrations/postbacks/cellxpert/blackbull-markets?token=${BB_TOKEN_V1}&aid=43599&event=qualified_cpa&userid=U-NEG-1&commissionamount=-50`
  );
  assert.equal(negComm.status, 400);

  // Invalid event name
  const badEvent = await reqJson(
    'GET',
    `/api/integrations/postbacks/cellxpert/blackbull-markets?token=${BB_TOKEN_V1}&aid=43599&event=deposit_bonus&userid=U-1`
  );
  assert.equal(badEvent.status, 400);
});

test('4B5-4. All 5 BlackBull events (GET + POST form + Worker fetch) enforce strict accounting & currency safeguards', async () => {
  process.env.YMG_POSTBACK_ID_HASH_SECRET = TEST_HASH_SECRET;
  process.env.YMG_CELLXPERT_POSTBACK_TOKEN_BLACKBULL = BB_TOKEN_V1;

  const metricDate = '2026-05-10';

  // 1) Lead via Express GET (also with unsubstituted optional [afp] which should be safely ignored)
  const leadRes = await reqJson(
    'GET',
    `/api/integrations/postbacks/cellxpert/blackbull-markets?token=${BB_TOKEN_V1}&aid=43599&event=lead&leadid=${RAW_LEAD_ID}&afp=${RAW_AFP}&trackingcode=tc-bb-1&isocountry=GB&date=${metricDate}`
  );
  assert.equal(leadRes.status, 200);
  assert.equal(leadRes.data.ok, true);
  assert.equal(leadRes.data.event, 'lead');
  assert.equal(leadRes.data.disposition, 'lead_audit_only');
  assert.equal(leadRes.data.recordsUpserted, 0);

  // Verify lead NEVER inflates registrations
  const bbMetricAfterLead = db
    .prepare(
      `SELECT COUNT(*) AS cnt FROM affiliate_performance_metrics WHERE provider_key = 'cellxpert:blackbull-markets'`
    )
    .get() as { cnt: number };
  assert.equal(bbMetricAfterLead.cnt, 0);

  // 2) Registration via Express POST application/x-www-form-urlencoded (token in header)
  const regRes = await reqJson('POST', '/api/integrations/postbacks/cellxpert/blackbull-markets', {
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'X-YMG-Postback-Token': BB_TOKEN_V1,
    },
    rawBody: `aid=43599&event=registration&userid=${RAW_USER_ID}&afp=${RAW_AFP}&trackingcode=tc-bb-1&isocountry=GB&date=${metricDate}`,
  });
  assert.equal(regRes.status, 200);
  assert.equal(regRes.data.ok, true);
  assert.equal(regRes.data.event, 'registration');
  assert.equal(regRes.data.disposition, 'registration_recorded');
  assert.equal(regRes.data.recordsUpserted, 1);

  // 3) FTD via Cloudflare Worker fetch GET
  const d1 = createMockD1(db);
  const workerEnv: WorkerEnv = {
    DB: d1,
    APP_URL: 'https://yourmarketgateway.com',
    YMG_POSTBACK_ID_HASH_SECRET: TEST_HASH_SECRET,
    YMG_CELLXPERT_POSTBACK_TOKEN_BLACKBULL: BB_TOKEN_V1,
  };
  const ftdWorkerReq = new Request(
    `https://yourmarketgateway.com/api/integrations/postbacks/cellxpert/blackbull-markets?token=${BB_TOKEN_V1}&aid=43599&event=ftd&userid=${RAW_USER_ID}&afp=%5Bafp%5D&trackingcode=tc-bb-1&isocountry=GB&date=${metricDate}`,
    { method: 'GET' }
  );
  const ftdWorkerRes = await worker.fetch(ftdWorkerReq, workerEnv);
  assert.equal(ftdWorkerRes.status, 200);
  const ftdBody = (await ftdWorkerRes.json()) as any;
  assert.equal(ftdBody.ok, true);
  assert.equal(ftdBody.event, 'ftd');
  assert.equal(ftdBody.disposition, 'ftd_recorded');
  assert.equal(ftdWorkerRes.headers.get('Referrer-Policy'), 'no-referrer');

  // Verify FTD did NOT inflate qualified_conversions
  const ftdRow = db
    .prepare(
      `SELECT ftd_count, qualified_conversions, cpa_commission FROM affiliate_performance_metrics
       WHERE provider_key = 'cellxpert:blackbull-markets' AND external_record_id LIKE 'cx:blackbull-markets:ftd:%'`
    )
    .get() as any;
  assert.equal(ftdRow.ftd_count, 1);
  assert.equal(ftdRow.qualified_conversions, null);
  assert.equal(ftdRow.cpa_commission, null);

  // 4) Qualified CPA BEFORE settlement currency is confirmed -> records qualified_conversions=1, holds monetary amount!
  const qcpaWorkerReq = new Request(
    `https://yourmarketgateway.com/api/integrations/postbacks/cellxpert/blackbull-markets`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Authorization: `Bearer ${BB_TOKEN_V1}`,
      },
      body: `aid=43599&event=qualified_cpa&userid=${RAW_USER_ID}&afp=${RAW_AFP}&trackingcode=tc-bb-1&isocountry=GB&commissionamount=650&date=${metricDate}`,
    }
  );
  const qcpaWorkerRes = await worker.fetch(qcpaWorkerReq, workerEnv);
  assert.equal(qcpaWorkerRes.status, 200);
  const qcpaBody = (await qcpaWorkerRes.json()) as any;
  assert.equal(qcpaBody.ok, true);
  assert.equal(qcpaBody.disposition, 'qualified_cpa_count_only_currency_unconfirmed');

  const qcpaRow = db
    .prepare(
      `SELECT qualified_conversions, cpa_commission, pending_commission, approved_commission, paid_commission, reporting_currency
       FROM affiliate_performance_metrics
       WHERE provider_key = 'cellxpert:blackbull-markets' AND external_record_id LIKE 'cx:blackbull-markets:qualified_cpa:%'`
    )
    .get() as any;
  assert.equal(qcpaRow.qualified_conversions, 1);
  assert.equal(qcpaRow.cpa_commission, null);
  assert.equal(qcpaRow.pending_commission, null);
  assert.equal(qcpaRow.approved_commission, null);
  assert.equal(qcpaRow.paid_commission, null);
  assert.equal(qcpaRow.reporting_currency, 'UNCONFIRMED');

  // 5) Commission event under BlackBull default `audit_only` -> logged for audit, ZERO additive monetary metrics
  const commRes = await reqJson(
    'GET',
    `/api/integrations/postbacks/cellxpert/blackbull-markets?token=${BB_TOKEN_V1}&aid=43599&event=commission&userid=${RAW_USER_ID}&afp=${RAW_AFP}&trackingcode=tc-bb-1&isocountry=GB&commissionamount=650&date=${metricDate}`
  );
  assert.equal(commRes.status, 200);
  assert.equal(commRes.data.ok, true);
  assert.equal(commRes.data.disposition, 'commission_audit_only');
  assert.equal(commRes.data.recordsUpserted, 0);

  // Verify Unified Commercial Report shows Reg=1, FTD=1, Qualified=1, and ZERO fabricated USD currency rows!
  const reportRes = await reqJson(
    'GET',
    `/api/admin/reports/unified?preset=custom&startDate=${metricDate}&endDate=${metricDate}&brokerSlug=blackbull-markets`,
    { headers: { Authorization: `Bearer ${adminToken}` } }
  );
  assert.equal(reportRes.status, 200);
  assert.equal(reportRes.data.summary.registrations, 1);
  assert.equal(reportRes.data.summary.ftdCount, 1);
  assert.equal(reportRes.data.summary.qualifiedConversions, 1);
  assert.equal(reportRes.data.summary.byCurrency.length, 0);
});

test('4B5-5. Privacy & secret redaction: raw client IDs, afp, and auth tokens NEVER appear in any DB table', async () => {
  const tables = [
    'affiliate_webhook_events',
    'affiliate_performance_metrics',
    'audit_logs',
    'affiliate_provider_connections',
  ];
  const forbiddenStrings = [RAW_LEAD_ID, RAW_USER_ID, RAW_AFP, BB_TOKEN_V1, BB_TOKEN_V2, TICKMILL_TOKEN, TEST_HASH_SECRET];

  for (const table of tables) {
    const rows = db.prepare(`SELECT * FROM ${table}`).all();
    const serialized = JSON.stringify(rows);
    for (const secret of forbiddenStrings) {
      assert.equal(
        serialized.includes(secret),
        false,
        `Sensitive value "${secret}" leaked into table "${table}"!`
      );
    }
  }
});

test('4B5-6. Idempotency & concurrent duplicate delivery prevent double counting under parallel load', async () => {
  process.env.YMG_POSTBACK_ID_HASH_SECRET = TEST_HASH_SECRET;
  process.env.YMG_CELLXPERT_POSTBACK_TOKEN_BLACKBULL = BB_TOKEN_V1;

  const concurrentUser = 'CONCURRENT-USER-888';
  const metricDate = '2026-05-11';
  const url = `/api/integrations/postbacks/cellxpert/blackbull-markets?token=${BB_TOKEN_V1}&aid=43599&event=ftd&userid=${concurrentUser}&trackingcode=tc-conc&isocountry=AU&date=${metricDate}`;

  // Fire 5 simultaneous identical FTD postbacks
  const results = await Promise.all(
    Array.from({ length: 5 }, () => reqJson('GET', url))
  );

  for (const r of results) {
    assert.equal(r.status, 200);
    assert.equal(r.data.ok, true);
  }

  const inserted = results.filter((r) => r.data.duplicate === false);
  const duplicates = results.filter((r) => r.data.duplicate === true);
  assert.equal(inserted.length, 1);
  assert.equal(duplicates.length, 4);

  // Confirm strictly 1 FTD metric row for this date
  const reportRes = await reqJson(
    'GET',
    `/api/admin/reports/unified?preset=custom&startDate=${metricDate}&endDate=${metricDate}&brokerSlug=blackbull-markets`,
    { headers: { Authorization: `Bearer ${adminToken}` } }
  );
  assert.equal(reportRes.status, 200);
  assert.equal(reportRes.data.summary.ftdCount, 1);
});

test('4B5-7. Secret rotation: rotating auth token preserves historical deduplication via separate persistent ID hash secret', async () => {
  process.env.YMG_POSTBACK_ID_HASH_SECRET = TEST_HASH_SECRET;
  // Transition window: V2 primary, V1 previous
  process.env.YMG_CELLXPERT_POSTBACK_TOKEN_BLACKBULL = BB_TOKEN_V2;
  process.env.YMG_CELLXPERT_POSTBACK_TOKEN_BLACKBULL_PREVIOUS = BB_TOKEN_V1;

  // Replay RAW_USER_ID registration using V2 token -> MUST still be detected as duplicate!
  const replayWithV2 = await reqJson(
    'GET',
    `/api/integrations/postbacks/cellxpert/blackbull-markets?token=${BB_TOKEN_V2}&aid=43599&event=registration&userid=${RAW_USER_ID}&date=2026-05-10`
  );
  assert.equal(replayWithV2.status, 200);
  assert.equal(replayWithV2.data.duplicate, true);

  // Previous token V1 still authenticates during rotation grace period
  const newLeadWithV1 = await reqJson(
    'GET',
    `/api/integrations/postbacks/cellxpert/blackbull-markets?token=${BB_TOKEN_V1}&aid=43599&event=lead&leadid=ROTATION-LEAD-1&date=2026-05-11`
  );
  assert.equal(newLeadWithV1.status, 200);
  assert.equal(newLeadWithV1.data.duplicate, false);

  // Complete cutover: remove _PREVIOUS -> V1 now fails with 401, V2 still detects duplicates of V1 events!
  delete process.env.YMG_CELLXPERT_POSTBACK_TOKEN_BLACKBULL_PREVIOUS;
  const v1AfterCutover = await reqJson(
    'GET',
    `/api/integrations/postbacks/cellxpert/blackbull-markets?token=${BB_TOKEN_V1}&aid=43599&event=lead&leadid=ROTATION-LEAD-2`
  );
  assert.equal(v1AfterCutover.status, 401);

  const replayLeadWithV2 = await reqJson(
    'GET',
    `/api/integrations/postbacks/cellxpert/blackbull-markets?token=${BB_TOKEN_V2}&aid=43599&event=lead&leadid=ROTATION-LEAD-1&date=2026-05-11`
  );
  assert.equal(replayLeadWithV2.status, 200);
  assert.equal(replayLeadWithV2.data.duplicate, true);
});

test('4B5-8. Admin API config, currency confirmation, RevShare safeguard, IP allowlist & multi-broker Tickmill hybrid flow', async () => {
  process.env.YMG_POSTBACK_ID_HASH_SECRET = TEST_HASH_SECRET;
  process.env.YMG_CELLXPERT_POSTBACK_TOKEN_BLACKBULL = BB_TOKEN_V2;
  process.env.YMG_CELLXPERT_POSTBACK_TOKEN_TICKMILL = TICKMILL_TOKEN;

  // Unauthenticated admin config blocked
  const unauthCfg = await reqJson('GET', '/api/admin/integrations/cellxpert');
  assert.equal(unauthCfg.status, 401);

  // Authenticated GET returns BlackBull with Affiliate ID 43599 & 5 templates containing placeholder (NEVER real token)
  const listRes = await reqJson('GET', '/api/admin/integrations/cellxpert', {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(listRes.status, 200);
  const bbItem = listRes.data.brokers.find((b: any) => b.brokerSlug === 'blackbull-markets');
  assert.ok(bbItem);
  assert.equal(bbItem.config.affiliateId, '43599');
  assert.equal(bbItem.templates.length, 5);
  assert.equal(JSON.stringify(bbItem).includes(BB_TOKEN_V2), false);
  assert.equal(JSON.stringify(bbItem).includes(TEST_HASH_SECRET), false);
  assert.ok(
    bbItem.templates[0].urlTemplate.includes('<YMG_CELLXPERT_POSTBACK_TOKEN_BLACKBULL>')
  );

  // Safeguard: cannot set commissionEventMode='revshare' on BlackBull's cpa_plus_sub_affiliate plan
  const badRevshare = await reqJson('PUT', '/api/admin/integrations/cellxpert/blackbull-markets', {
    headers: { Authorization: `Bearer ${adminToken}` },
    body: {
      commissionModel: 'cpa_plus_sub_affiliate',
      commissionEventMode: 'revshare',
    },
  });
  assert.equal(badRevshare.status, 400);

  // Confirm BlackBull currency (USD) + enable indicative Qualified CPA recognition + optional IP allowlist
  const confirmBb = await reqJson('PUT', '/api/admin/integrations/cellxpert/blackbull-markets', {
    headers: { Authorization: `Bearer ${adminToken}` },
    body: {
      settlementCurrency: 'USD',
      currencyConfirmed: true,
      qualifiedCpaRecognizeEarnings: true,
      allowedSourceIps: ['203.0.113.44'],
    },
  });
  assert.equal(confirmBb.status, 200);
  assert.equal(confirmBb.data.broker.config.settlementCurrency, 'USD');
  assert.equal(confirmBb.data.broker.config.currencyConfirmed, true);

  // Request from non-allowlisted IP -> 403
  const blockedIp = await reqJson(
    'GET',
    `/api/integrations/postbacks/cellxpert/blackbull-markets?token=${BB_TOKEN_V2}&aid=43599&event=qualified_cpa&userid=BB-CONF-1&commissionamount=500&date=2026-05-12`,
    { headers: { 'CF-Connecting-IP': '198.51.100.9' } }
  );
  assert.equal(blockedIp.status, 403);

  // Request from allowlisted IP -> 200, indicative pending CPA recorded in USD (never approved/paid)
  const okIp = await reqJson(
    'GET',
    `/api/integrations/postbacks/cellxpert/blackbull-markets?token=${BB_TOKEN_V2}&aid=43599&event=qualified_cpa&userid=BB-CONF-1&commissionamount=500&date=2026-05-12`,
    { headers: { 'CF-Connecting-IP': '203.0.113.44' } }
  );
  assert.equal(okIp.status, 200);
  assert.equal(okIp.data.disposition, 'qualified_cpa_indicative_recorded');
  assert.equal(okIp.data.recordsUpserted, 1);

  const bbConfirmedReport = await reqJson(
    'GET',
    '/api/admin/reports/unified?preset=custom&startDate=2026-05-12&endDate=2026-05-12&brokerSlug=blackbull-markets',
    { headers: { Authorization: `Bearer ${adminToken}` } }
  );
  assert.equal(bbConfirmedReport.status, 200);
  assert.equal(bbConfirmedReport.data.summary.byCurrency.length, 1);
  assert.equal(bbConfirmedReport.data.summary.byCurrency[0].currency, 'USD');
  assert.equal(bbConfirmedReport.data.summary.byCurrency[0].cpaCommission, 500);
  assert.equal(bbConfirmedReport.data.summary.byCurrency[0].pendingCommission, 500);
  assert.equal(bbConfirmedReport.data.summary.byCurrency[0].approvedCommission, null);
  assert.equal(bbConfirmedReport.data.summary.byCurrency[0].paidCommission, null);

  // Clear BlackBull IP allowlist for subsequent tests
  await reqJson('PUT', '/api/admin/integrations/cellxpert/blackbull-markets', {
    headers: { Authorization: `Bearer ${adminToken}` },
    body: { allowedSourceIps: [] },
  });

  // Configure Tickmill (reusable multi-broker support, zero code changes) as Hybrid + EUR + RevShare
  const tmCfg = await reqJson('PUT', '/api/admin/integrations/cellxpert/tickmill', {
    headers: { Authorization: `Bearer ${adminToken}` },
    body: {
      enabled: true,
      affiliateId: '37570',
      settlementCurrency: 'EUR',
      currencyConfirmed: true,
      commissionModel: 'hybrid',
      commissionEventMode: 'revshare',
      qualifiedCpaRecognizeEarnings: true,
      requireTransactionIdForCommission: true,
    },
  });
  assert.equal(tmCfg.status, 200);

  // 1) Tickmill Qualified CPA EUR 300
  const tmCpa = await reqJson(
    'GET',
    `/api/integrations/postbacks/cellxpert/tickmill?token=${TICKMILL_TOKEN}&aid=37570&event=qualified_cpa&userid=TM-HYB-1&commissionamount=300&date=2026-05-12`
  );
  assert.equal(tmCpa.status, 200);
  assert.equal(tmCpa.data.disposition, 'qualified_cpa_indicative_recorded');

  // 2) Overlapping Commission of EUR 300 for same user -> suppressed to prevent double counting!
  const tmOverlap = await reqJson(
    'GET',
    `/api/integrations/postbacks/cellxpert/tickmill?token=${TICKMILL_TOKEN}&aid=37570&event=commission&userid=TM-HYB-1&commissionamount=300&txid=TX-OVERLAP-1&date=2026-05-12`
  );
  assert.equal(tmOverlap.status, 200);
  assert.equal(tmOverlap.data.disposition, 'commission_overlap_with_qualified_cpa_suppressed');
  assert.equal(tmOverlap.data.recordsUpserted, 0);

  // 3) Distinct Commission WITHOUT txid when requireTransactionIdForCommission=true -> held!
  const tmNoTx = await reqJson(
    'GET',
    `/api/integrations/postbacks/cellxpert/tickmill?token=${TICKMILL_TOKEN}&aid=37570&event=commission&userid=TM-HYB-1&commissionamount=45.5&date=2026-05-12`
  );
  assert.equal(tmNoTx.status, 200);
  assert.equal(tmNoTx.data.disposition, 'commission_held_missing_transaction_id');
  assert.equal(tmNoTx.data.recordsUpserted, 0);

  // 4) Distinct Commission WITH txid -> recorded as indicative RevShare in EUR!
  const tmValidRev = await reqJson(
    'GET',
    `/api/integrations/postbacks/cellxpert/tickmill?token=${TICKMILL_TOKEN}&aid=37570&event=commission&userid=TM-HYB-1&commissionamount=45.5&txid=TX-REV-9001&date=2026-05-12`
  );
  assert.equal(tmValidRev.status, 200);
  assert.equal(tmValidRev.data.disposition, 'commission_revshare_indicative_recorded');
  assert.equal(tmValidRev.data.recordsUpserted, 1);

  const tmReport = await reqJson(
    'GET',
    '/api/admin/reports/unified?preset=custom&startDate=2026-05-12&endDate=2026-05-12&brokerSlug=tickmill',
    { headers: { Authorization: `Bearer ${adminToken}` } }
  );
  assert.equal(tmReport.status, 200);
  assert.equal(tmReport.data.summary.byCurrency[0].currency, 'EUR');
  assert.equal(tmReport.data.summary.byCurrency[0].cpaCommission, 300);
  assert.equal(tmReport.data.summary.byCurrency[0].revshareCommission, 45.5);
  assert.equal(tmReport.data.summary.byCurrency[0].pendingCommission, 345.5);
});

test('4B5-9. Authoritative CSV statement supersedes overlapping postback rows in Unified Commercial Reports', async () => {
  // Before CSV import, 2026-05-12 BlackBull has indicative postback CPA = USD 500
  const beforeCsv = await reqJson(
    'GET',
    '/api/admin/reports/unified?preset=custom&startDate=2026-05-12&endDate=2026-05-12&brokerSlug=blackbull-markets',
    { headers: { Authorization: `Bearer ${adminToken}` } }
  );
  assert.equal(beforeCsv.status, 200);
  assert.equal(beforeCsv.data.summary.byCurrency[0].cpaCommission, 500);
  assert.equal(beforeCsv.data.reconciliation.suppressedOverlappingWebhookRows, 0);

  // Import authoritative CSV statement for BlackBull on 2026-05-12 (approved USD 500)
  const csvImport = await reqJson('POST', '/api/admin/integrations/import/csv', {
    headers: { Authorization: `Bearer ${adminToken}` },
    body: {
      csvText: `broker_slug,metric_date,reporting_currency,registrations,qualified_conversions,ftd_count,cpa_commission,approved_commission,external_record_id\nblackbull-markets,2026-05-12,USD,1,1,1,500,500,bb-csv-2026-05-12`,
    },
  });
  assert.equal(csvImport.status, 200);
  assert.equal(csvImport.data.recordsUpserted, 1);

  // Consolidated report for 2026-05-12 MUST NOT double-count ($500, NOT $1000!)
  const afterCsv = await reqJson(
    'GET',
    '/api/admin/reports/unified?preset=custom&startDate=2026-05-12&endDate=2026-05-12&brokerSlug=blackbull-markets',
    { headers: { Authorization: `Bearer ${adminToken}` } }
  );
  assert.equal(afterCsv.status, 200);
  assert.equal(afterCsv.data.reconciliation.suppressedOverlappingWebhookRows, 1);
  assert.equal(afterCsv.data.summary.byCurrency[0].cpaCommission, 500);
  assert.equal(afterCsv.data.summary.byCurrency[0].approvedCommission, 500);
  assert.equal(afterCsv.data.summary.byCurrency[0].pendingCommission, null);
});

test('4B5-10. Regression: existing signed HMAC webhooks & idempotent D1 seed 0006 work cleanly', async () => {
  // Existing signed webhook endpoint still works untouched
  process.env.YMG_WEBHOOK_SECRET_XM = 'xm-phase4b5-regression-secret';
  const payload = JSON.stringify({
    event_id: 'xm-4b5-reg-1',
    broker_slug: 'xm',
    metric_date: '2026-05-13',
    reporting_currency: 'USD',
    registrations: 2,
    ftd_count: 1,
    cpa_commission: 400,
    approved_commission: 400,
  });
  const ts = String(Math.floor(Date.now() / 1000));
  const sig = await hmacSha256Hex(process.env.YMG_WEBHOOK_SECRET_XM, `${ts}.${payload}`);
  const whRes = await reqJson('POST', '/api/integrations/webhooks/xm', {
    headers: {
      'Content-Type': 'application/json',
      'X-YMG-Timestamp': ts,
      'X-YMG-Signature': `sha256=${sig}`,
    },
    rawBody: payload,
  });
  assert.equal(whRes.status, 200);
  assert.equal(whRes.data.ok, true);

  // Verify optional D1 migration 0006 is strictly additive & idempotent
  const sql0006 = fs.readFileSync(
    path.resolve(process.cwd(), 'cloudflare/d1/0006_phase4b5_cellxpert_postbacks.sql'),
    'utf8'
  );
  assert.ok(sql0006.includes('INSERT OR IGNORE'));
  assert.equal(/\bALTER\s+TABLE\b/i.test(sql0006), false);
  assert.equal(/\bDROP\s+TABLE\b/i.test(sql0006), false);
  db.exec(sql0006);
  // Running a second time stays idempotent without error or overwriting config
  db.exec(sql0006);
  const bbConn = db
    .prepare("SELECT config_json FROM affiliate_provider_connections WHERE provider_key = 'cellxpert:blackbull-markets'")
    .get() as { config_json: string };
  assert.ok(bbConn.config_json.includes('"currencyConfirmed":true'));
});
