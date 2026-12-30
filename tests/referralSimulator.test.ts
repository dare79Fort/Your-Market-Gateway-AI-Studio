import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import Database from 'better-sqlite3';
import { createApp } from '../server.ts';
import worker from '../worker/index.ts';
import type { D1Database, D1PreparedStatement, WorkerEnv } from '../worker/db.ts';
import { hashPassword } from '../worker/crypto.ts';
import { hashSessionToken as hashWorkerSession } from '../worker/crypto.ts';
import { hashSessionToken as hashExpressSession } from '../server/services/security.ts';
import { canUseReferralSimulator, runReferralSimulationBatch } from '../src/lib/referralSimulatorBatch.ts';
import type { ReferralSimulationInput, SimulationResult } from '../shared/commercial/referralSimulator.ts';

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
let workerEnv: WorkerEnv;
let expressAdminToken: string;
let workerAdminToken: string;

async function reqExpress(
  urlPath: string,
  opts: {
    method?: string;
    token?: string;
    headers?: Record<string, string>;
    body?: unknown;
    redirect?: RequestRedirect;
  } = {}
) {
  const headers: Record<string, string> = { ...(opts.headers || {}) };
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method: opts.method || 'GET',
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    redirect: opts.redirect || 'manual',
  });
  const text = await res.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: res.status, headers: res.headers, text, json };
}

async function reqWorker(
  urlPath: string,
  opts: {
    method?: string;
    token?: string;
    headers?: Record<string, string>;
    body?: unknown;
    envOverride?: WorkerEnv;
  } = {}
) {
  const headers: Record<string, string> = { ...(opts.headers || {}) };
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  const req = new Request(`https://yourmarketgateway.com${urlPath}`, {
    method: opts.method || 'GET',
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const res = await worker.fetch(req, opts.envOverride || workerEnv);
  const text = await res.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: res.status, headers: res.headers, text, json };
}

test.before(async () => {
  const appCtx = await createApp(':memory:');
  db = appCtx.db;
  server = http.createServer(appCtx.app);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = server.address() as { port: number };
  baseUrl = `http://127.0.0.1:${addr.port}`;

  workerEnv = {
    DB: createMockD1(db),
    APP_URL: 'https://yourmarketgateway.com',
    YMG_SESSION_SECRET: 'simulator-test-session-secret-64chars-00000000000000000000000000',
    YMG_ADMIN_BOOTSTRAP_SECRET: 'simulator-test-bootstrap-secret',
  };

  // Bootstrap super_admin on Express (shared DB with Worker)
  const boot = await reqExpress('/api/admin/auth/bootstrap', {
    method: 'POST',
    body: {
      email: 'owner@yourmarketgateway.com',
      displayName: 'YMG Owner',
      password: 'StrongPassword#2026!',
    },
  });
  assert.equal(boot.status, 201);
  expressAdminToken = boot.json.token;

  // Provision a PBKDF2 super_admin row for Worker WebCrypto auth on the same DB
  const workerPwd = await hashPassword('StrongPassword#2026!');
  db.prepare(
    `INSERT INTO admin_users (email, display_name, role, password_hash, password_salt, is_active)
     VALUES (?, ?, 'super_admin', ?, ?, 1)`
  ).run('worker-owner@yourmarketgateway.com', 'YMG Worker Owner', workerPwd.hash, workerPwd.salt);

  const workerLogin = await reqWorker('/api/admin/auth/login', {
    method: 'POST',
    body: {
      email: 'worker-owner@yourmarketgateway.com',
      password: 'StrongPassword#2026!',
    },
  });
  assert.equal(workerLogin.status, 200);
  workerAdminToken = workerLogin.json.token;
  seedFixture();
});

test.after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  db.close();
});

const BASE = '/api/admin/referral-simulator';
const CODE = 'xm-simulator-fixture';
const DESTINATION = 'https://example.invalid/xm?ref=fixture';
const suppressedMarkets = new Set(['GB', 'US', 'CA', 'BR', 'IN', 'KM', 'LC', 'VC']);
let brokerId: number;
let programmeId: number;
let jurisdictions: { id: number; iso2: string }[];

function seedFixture() {
  brokerId = Number((db.prepare("SELECT id FROM brokers WHERE slug = 'xm'").get() as any).id);
  jurisdictions = db.prepare('SELECT id, iso2 FROM jurisdictions ORDER BY iso2').all() as typeof jurisdictions;
  // Synthetic policy fixture mirroring the reported 31/8 split; never a production write.
  db.prepare('DELETE FROM referral_links WHERE broker_id = ?').run(brokerId);
  db.prepare('DELETE FROM affiliate_programmes WHERE broker_id = ?').run(brokerId);
  const legal = db.prepare('SELECT id FROM legal_entities WHERE broker_id = ? LIMIT 1').get(brokerId) as any;
  const product = db.prepare('SELECT id FROM financial_products LIMIT 1').get() as any;
  const ng = jurisdictions.find(j => j.iso2 === 'NG')!;
  programmeId = Number(db.prepare(`INSERT INTO affiliate_programmes
    (broker_id, legal_entity_id, programme_name, agreement_status, compliance_status, campaign_enabled)
    VALUES (?, ?, 'Synthetic simulator QA', 'active', 'approved', 1)`).run(brokerId, legal.id).lastInsertRowid);
  db.prepare(`INSERT INTO referral_links
    (programme_id, broker_id, legal_entity_id, jurisdiction_id, product_id, referral_code, destination_url, link_enabled, compliance_approved)
    VALUES (?, ?, ?, ?, ?, ?, ?, 1, 1)`).run(programmeId, brokerId, legal.id, ng.id, product.id, CODE, DESTINATION);
  for (const j of jurisdictions) {
    db.prepare(`INSERT INTO broker_jurisdiction_eligibility
      (broker_id, jurisdiction_id, customer_category, eligibility_status, affiliate_promotion_status, commercial_promotion_permitted)
      VALUES (?, ?, 'retail', ?, ?, 0)
      ON CONFLICT(broker_id, jurisdiction_id, customer_category) DO UPDATE SET
      eligibility_status=excluded.eligibility_status, affiliate_promotion_status=excluded.affiliate_promotion_status, commercial_promotion_permitted=0
    `).run(brokerId, j.id, suppressedMarkets.has(j.iso2) && j.iso2 !== 'BR' ? 'restricted' : j.iso2 === 'BR' ? 'informational_only' : 'verified_available',
      suppressedMarkets.has(j.iso2) ? 'restricted' : 'unknown');
  }
}

const requesters = () => [
  { name: 'Express', request: reqExpress, token: expressAdminToken },
  { name: 'Worker', request: reqWorker, token: workerAdminToken },
];

const input = (requestedCountry: string, visitorCountry = requestedCountry) => ({ brokerId, requestedCountry, visitorCountry });
const changes = () => (db.prepare('SELECT total_changes() as n').get() as { n: number }).n;
const withoutTime = (result: SimulationResult) => { const { evaluatedAt, ...rest } = result; return rest; };

test('SIM-1: private options and evaluation enforce authorization, role and cache restrictions', async () => {
  for (const { name, request, token } of requesters()) {
    const denied = await request(BASE + '/options');
    assert.equal(denied.status, 401, name);
    assert.equal((await request(BASE + '/evaluate', { method: 'POST', body: input('NG') })).status, 401);
    const options = await request(BASE + '/options', { token });
    assert.equal(options.status, 200, name);
    assert.match(options.headers.get('cache-control') || '', /no-store/);
    assert.match(options.headers.get('x-robots-tag') || '', /noindex/);
    assert.equal(options.json.jurisdictions.length, jurisdictions.length);
    assert.ok(options.json.brokers.some((b: any) => b.id === brokerId));
    const raw = 'simulator-role-test-fixture-credential-' + name;
    const hash = name === 'Express' ? hashExpressSession(raw) : await hashWorkerSession(raw, workerEnv);
    const insert = db.prepare("INSERT INTO admin_sessions (token_hash, role, display_name, email, expires_at) VALUES (?, ?, 'QA Role', 'qa@example.invalid', ?)");
    for (const role of ['researcher', 'editor', 'commercial', 'compliance']) {
      insert.run(hash, role, new Date(Date.now() + 3600000).toISOString());
      const expected = canUseReferralSimulator(role) ? 200 : 403;
      assert.equal((await request(BASE + '/options', { token: raw })).status, expected, name + '/' + role);
      assert.equal((await request(BASE + '/evaluate', { token: raw, method: 'POST', body: input('NG') })).status, expected);
      db.prepare('DELETE FROM admin_sessions WHERE token_hash = ?').run(hash);
    }
  }
});

test('SIM-2: Nigeria simulation ignores actual GB header but mixed visitor/requested contexts remain restricted', async () => {
  const before = changes();
  for (const { name, request, token } of requesters()) {
    const evaluate = (body: unknown) => request(BASE + '/evaluate', { method: 'POST', token, headers: { 'cf-ipcountry': 'GB' }, body });
    const ng = await evaluate(input('NG'));
    assert.equal(ng.status, 200, name + ': ' + ng.text);
    assert.equal(ng.json.cta, 'partner');
    assert.equal(ng.json.redirect, 'allowed');
    assert.equal(ng.json.eligibility.requested.affiliatePromotionStatus, 'unknown');
    assert.equal(ng.json.links[0].destinationUrl, DESTINATION);
    assert.equal(ng.json.simulated, true);
    assert.match(ng.headers.get('cache-control') || '', /no-store/);
    assert.equal(ng.headers.get('location'), null);
    for (const mixed of [input('NG', 'GB'), input('GB', 'NG'), input('GB')]) {
      const result = await evaluate(mixed);
      assert.equal(result.status, 200, name);
      assert.equal(result.json.cta, 'informational');
      assert.equal(result.json.redirect, 'suppressed');
      assert.equal(result.json.links[0].destinationUrl, null);
      assert.ok(result.json.reasons.length);
    }
    // A public visitor cannot enable simulation using query parameters or spoofed test-mode flags.
    const pub = await request('/api/public/brokers/xm?country=NG&visitorCountry=NG&simulate=1', { headers: { 'cf-ipcountry': 'GB' } });
    assert.equal(pub.status, 200);
    assert.equal(pub.json.referral.commercialEligible, false);
    const go = await request('/api/referrals/go/' + CODE + '?country=NG&visitorCountry=NG&simulate=1', { headers: { 'cf-ipcountry': 'GB' } });
    assert.equal(go.status, 403);
    assert.equal(go.headers.get('location'), null);
    assert.ok(!go.text.includes(DESTINATION));
  }
  assert.equal(changes(), before, 'No clicks, audit records, session or configuration writes');
});

test('SIM-3: all registry countries evaluated separately with Express/Worker parity and zero writes', async () => {
  const before = changes();
  let allowed = 0;
  const blocked: string[] = [];
  assert.equal(jurisdictions.length, 39);
  for (const { iso2 } of jurisdictions) {
    const opts = { method: 'POST', body: input(iso2), headers: { 'cf-ipcountry': 'GB' } };
    const ex = await reqExpress(BASE + '/evaluate', { ...opts, token: expressAdminToken });
    const wo = await reqWorker(BASE + '/evaluate', { ...opts, token: workerAdminToken });
    assert.equal(ex.status, 200, iso2 + ': ' + ex.text);
    assert.equal(wo.status, 200, iso2 + ': ' + wo.text);
    assert.deepEqual(withoutTime(ex.json), withoutTime(wo.json), iso2);
    assert.equal(ex.json.discrepancy, false, iso2);
    if (ex.json.cta === 'partner' && ex.json.redirect === 'allowed') allowed++;
    else blocked.push(iso2);
  }
  assert.equal(allowed, 31);
  assert.deepEqual(blocked.sort(), [...suppressedMarkets].sort());
  assert.equal(changes(), before);
});

test('SIM-4: rejects unexpected fields, missing countries, unknown broker or unknown jurisdiction', async () => {
  for (const { request, token } of requesters()) {
    for (const body of [null, {}, { ...input('NG'), override: true }, input('ZZ'), input('NGA'), { ...input('NG'), brokerId: 999999999 }]) {
      assert.equal((await request(BASE + '/evaluate', { method: 'POST', token, body })).status, 400);
    }
  }
});

test('SIM-5: owner enablement, suspended programme, expiry and unsafe destination follow existing engine', async () => {
  const variants = [
    { change: "UPDATE referral_links SET link_enabled=0 WHERE referral_code=?", args: [CODE], restore: "UPDATE referral_links SET link_enabled=1 WHERE referral_code=?", reason: /disabled/ },
    { change: "UPDATE affiliate_programmes SET agreement_status='suspended' WHERE id=?", args: [programmeId], restore: "UPDATE affiliate_programmes SET agreement_status='active' WHERE id=?", reason: /suspended/ },
    { change: "UPDATE referral_links SET expiry_date='2000-01-01' WHERE referral_code=?", args: [CODE], restore: "UPDATE referral_links SET expiry_date=NULL WHERE referral_code=?", reason: /date window/ },
    { change: "UPDATE referral_links SET destination_url='javascript:alert(1)' WHERE referral_code=?", args: [CODE], restore: "UPDATE referral_links SET destination_url='https://example.invalid/xm?ref=fixture' WHERE referral_code=?", reason: /unsafe protocol/ },
  ];
  for (const v of variants) {
    db.prepare(v.change).run(...v.args);
    try {
      const before = changes();
      for (const { request, token } of requesters()) {
        const r = await request(BASE + '/evaluate', { method: 'POST', token, body: input('NG') });
        assert.equal(r.status, 200);
        assert.equal(r.json.cta, 'informational');
        assert.equal(r.json.redirect, 'suppressed');
        assert.equal(r.json.links[0].destinationUrl, null);
        assert.match(r.json.reasons.join(' '), v.reason);
      }
      assert.equal(changes(), before);
    } finally { db.prepare(v.restore).run(...v.args); }
  }
});

test('SIM-6: no managed link is distinguished from a blocked link', async () => {
  const broker = db.prepare("SELECT id FROM brokers WHERE publication_status='published' AND id NOT IN (SELECT broker_id FROM referral_links) LIMIT 1").get() as { id: number };
  for (const { request, token } of requesters()) {
    const r = await request(BASE + '/evaluate', { method: 'POST', token, body: { ...input('NG'), brokerId: broker.id } });
    assert.equal(r.status, 200);
    assert.equal(r.json.redirect, 'no_managed_link');
    assert.deepEqual(r.json.links, []);
  }
});

test('SIM-7: UI batch helper completes all markets, reports individual errors, respects stop and role gate', async () => {
  const rows: { input: ReferralSimulationInput; result?: SimulationResult; error?: string }[] = [];
  const inputs = jurisdictions.map(j => input(j.iso2));
  let inFlight = 0;
  let peak = 0;
  await runReferralSimulationBatch(inputs, async i => {
    inFlight++;
    peak = Math.max(peak, inFlight);
    await Promise.resolve();
    inFlight--;
    if (i.requestedCountry === 'NG') throw new Error('Fixture failure');
    return { simulated: true } as SimulationResult;
  }, row => rows.push(row));
  assert.equal(rows.length, inputs.length);
  assert.equal(peak, 3);
  assert.equal(rows.filter(r => r.error).length, 1);
  assert.equal(rows.find(r => r.error)?.input.requestedCountry, 'NG');
  let current = true;
  let stopped = 0;
  await runReferralSimulationBatch(inputs, async () => ({ simulated: true } as SimulationResult), () => { stopped++; current = false; }, () => current);
  assert.equal(stopped, 1);
  assert.equal(canUseReferralSimulator('super_admin'), true);
  assert.equal(canUseReferralSimulator('researcher'), false);
  assert.equal(canUseReferralSimulator(''), false);
});
