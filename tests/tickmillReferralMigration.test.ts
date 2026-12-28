import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { createApp } from '../server.ts';
import worker from '../worker/index.ts';
import type { D1Database, D1PreparedStatement, WorkerEnv } from '../worker/db.ts';
import { hashPassword } from '../worker/crypto.ts';
import {
  TICKMILL_AFFILIATE_ID,
  TICKMILL_REFERRAL_CODE,
  TICKMILL_TRACKING_URL,
  TICKMILL_UNTRACKED_WEBSITE,
} from '../server/db/seedTickmillMigration.ts';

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
    YMG_SESSION_SECRET: 'tickmill-test-session-secret-64chars-00000000000000000000000000',
    YMG_ADMIN_BOOTSTRAP_SECRET: 'tickmill-test-bootstrap-secret',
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
});

test.after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  db.close();
});

test('TKM-1. Separates Tickmill untracked website from managed affiliate URL, preserves ID 37570 & partnership, and keeps IC Markets & Blueberry unchanged', async () => {
  const tickmillBroker = db
    .prepare("SELECT id, slug, official_website FROM brokers WHERE slug = 'tickmill'")
    .get() as { id: number; slug: string; official_website: string };
  assert.equal(tickmillBroker.official_website, TICKMILL_UNTRACKED_WEBSITE);

  const tickmillGroup = db
    .prepare("SELECT website FROM corporate_groups WHERE slug = 'tickmill-group'")
    .get() as { website: string };
  assert.equal(tickmillGroup.website, TICKMILL_UNTRACKED_WEBSITE);

  // Managed affiliate programme & referral link present with owner control retained (link_enabled = 0)
  const prog = db
    .prepare('SELECT * FROM affiliate_programmes WHERE broker_id = ?')
    .all(tickmillBroker.id) as any[];
  assert.equal(prog.length, 1);
  assert.equal(prog[0].affiliate_id, TICKMILL_AFFILIATE_ID);
  assert.equal(prog[0].agreement_status, 'active');
  assert.equal(prog[0].compliance_status, 'pending');
  assert.equal(prog[0].campaign_enabled, 0);

  const links = db
    .prepare('SELECT * FROM referral_links WHERE broker_id = ?')
    .all(tickmillBroker.id) as any[];
  assert.equal(links.length, 1);
  assert.equal(links[0].referral_code, TICKMILL_REFERRAL_CODE);
  assert.equal(links[0].destination_url, TICKMILL_TRACKING_URL);
  assert.equal(links[0].link_enabled, 0);
  assert.equal(links[0].compliance_approved, 0);
  assert.ok(links[0].required_disclosure.includes('Affiliate disclosure'));
  assert.ok(links[0].required_risk_warning.includes('CFDs are complex instruments'));

  // Existing partnership preserved with Affiliate ID 37570 and ZERO duplicates
  const partnerships = db
    .prepare('SELECT * FROM broker_partnerships WHERE broker_id = ?')
    .all(tickmillBroker.id) as any[];
  assert.equal(partnerships.length, 1);
  assert.equal(partnerships[0].duplicate_guard_key, 'existing-owner-tickmill-37570');
  assert.equal(partnerships[0].external_affiliate_id, TICKMILL_AFFILIATE_ID);
  assert.equal(partnerships[0].existing_affiliate_programme_id, prog[0].id);

  // Excluded countries table holds all 11 documented excluded markets + BR CVM Stop Order
  const exclRows = db
    .prepare('SELECT country_iso2 FROM affiliate_programme_country_exclusions WHERE broker_id = ? ORDER BY country_iso2')
    .all(tickmillBroker.id) as Array<{ country_iso2: string }>;
  assert.deepEqual(
    exclRows.map((r) => r.country_iso2),
    ['AU', 'BD', 'BR', 'CA', 'ES', 'FR', 'IN', 'JP', 'PK', 'PT', 'SG', 'US']
  );

  // IC Markets and Blueberry Markets remain 100% unchanged
  const ic = db.prepare("SELECT official_website FROM brokers WHERE slug = 'ic-markets'").get() as { official_website: string };
  const bb = db.prepare("SELECT official_website FROM brokers WHERE slug = 'blueberry-markets'").get() as { official_website: string };
  assert.equal(ic.official_website, 'https://ic.com/?camp=26058');
  assert.equal(bb.official_website, 'https://portal.blueberrymarkets.com/rc/6gklvo990h');

  const icLink = db
    .prepare("SELECT destination_url FROM referral_links WHERE broker_id = (SELECT id FROM brokers WHERE slug = 'ic-markets')")
    .get() as { destination_url: string };
  const bbLink = db
    .prepare("SELECT destination_url FROM referral_links WHERE broker_id = (SELECT id FROM brokers WHERE slug = 'blueberry-markets')")
    .get() as { destination_url: string };
  assert.equal(icLink.destination_url, 'https://ic.com/?camp=26058');
  assert.equal(bbLink.destination_url, 'https://portal.blueberrymarkets.com/rc/6gklvo990h');
});

test('TKM-2. Admin Portal dossier exposes visible/editable Tickmill managed referral URL, preserves owner activation control, and blocks public tracking until enabled (Express & Worker)', async () => {
  const tickmillId = (db.prepare("SELECT id FROM brokers WHERE slug = 'tickmill'").get() as { id: number }).id;

  const [expDossier, wrkDossier] = await Promise.all([
    reqExpress(`/api/admin/partnerships/brokers/${tickmillId}`, { token: expressAdminToken }),
    reqWorker(`/api/admin/partnerships/brokers/${tickmillId}`, { token: workerAdminToken }),
  ]);

  assert.equal(expDossier.status, 200);
  assert.equal(wrkDossier.status, 200);

  for (const d of [expDossier.json, wrkDossier.json]) {
    assert.equal(d.broker.official_website, TICKMILL_UNTRACKED_WEBSITE);
    assert.ok(d.affiliateLink, 'Admin dossier must expose affiliateLink');
    assert.equal(d.affiliateLink.referralUrl, TICKMILL_TRACKING_URL);
    assert.equal(d.affiliateLink.referralCode, TICKMILL_REFERRAL_CODE);
    assert.equal(d.affiliateLink.publicRedirectPath, `/api/referrals/go/${TICKMILL_REFERRAL_CODE}`);
    assert.equal(d.affiliateLink.externalAffiliateId, TICKMILL_AFFILIATE_ID);
    assert.equal(d.affiliateLink.approvalStatus, 'approved');
    assert.equal(d.affiliateLink.enabled, false);
    assert.equal(d.affiliateLink.preservedExistingWebsiteUrl, null);
    assert.ok(d.affiliateLink.disclosure.includes('Affiliate disclosure'));
    assert.ok(d.affiliateLink.riskWarning.includes('CFDs are complex instruments'));
  }

  // Before owner activation (link_enabled = 0), public profile & redirect must NOT expose affiliate tracking
  const [expPubDisabled, wrkPubDisabled, expGoDisabled, wrkGoDisabled] = await Promise.all([
    reqExpress('/api/public/brokers/tickmill?country=GB', { headers: { 'cf-ipcountry': 'GB' } }),
    reqWorker('/api/public/brokers/tickmill?country=GB', { headers: { 'cf-ipcountry': 'GB' } }),
    reqExpress(`/api/referrals/go/${TICKMILL_REFERRAL_CODE}?country=GB`, { headers: { 'cf-ipcountry': 'GB' } }),
    reqWorker(`/api/referrals/go/${TICKMILL_REFERRAL_CODE}?country=GB`, { headers: { 'cf-ipcountry': 'GB' } }),
  ]);

  for (const pub of [expPubDisabled, wrkPubDisabled]) {
    assert.equal(pub.status, 200);
    assert.equal(pub.json.broker.official_website, TICKMILL_UNTRACKED_WEBSITE);
    assert.equal(pub.json.referral.commercialEligible, false);
    assert.equal(pub.json.referral.referralCode, null);
  }
  for (const go of [expGoDisabled, wrkGoDisabled]) {
    assert.equal(go.status, 403);
    assert.ok(!go.text.includes('go.tickmill.com'));
    assert.ok(!go.text.includes('37570'));
  }
});

test('TKM-3. Enforces all 11 excluded markets + established restrictions across official website fallback, public referral buttons, and direct /api/referrals/go/:code redirects (Express & Worker)', async () => {
  const tickmillId = (db.prepare("SELECT id FROM brokers WHERE slug = 'tickmill'").get() as { id: number }).id;

  // Owner enables Tickmill managed affiliate link via standard Admin Portal toggle
  const enableRes = await reqExpress(`/api/admin/partnerships/brokers/${tickmillId}/affiliate-link/toggle`, {
    method: 'POST',
    token: expressAdminToken,
    body: { enabled: true, reason: 'Owner test activation within documented promotional permissions' },
  });
  assert.equal(enableRes.status, 200);
  assert.equal(enableRes.json.enabled, true);

  // Confirm no duplicate partnership was created when toggling
  const partnerCount = (
    db.prepare('SELECT COUNT(*) as c FROM broker_partnerships WHERE broker_id = ?').get(tickmillId) as { c: number }
  ).c;
  assert.equal(partnerCount, 1);

  const ALL_BLOCKED_MARKETS = [
    // 11 documented excluded Tickmill markets
    'ES', 'FR', 'PT', 'JP', 'AU', 'US', 'CA', 'PK', 'IN', 'BD', 'SG',
    // Additional established restrictions (BR CVM Stop Order + restricted YMG jurisdictions)
    'BR', 'KM', 'LC', 'VC',
  ];

  for (const iso2 of ALL_BLOCKED_MARKETS) {
    // 1) Public broker profile API with ?country=iso2 (no affiliate button, clean untracked fallback)
    const [expProf, wrkProf] = await Promise.all([
      reqExpress(`/api/public/brokers/tickmill?country=${iso2}`),
      reqWorker(`/api/public/brokers/tickmill?country=${iso2}`),
    ]);
    assert.equal(expProf.status, 200, `Express profile for ${iso2}`);
    assert.equal(wrkProf.status, 200, `Worker profile for ${iso2}`);
    assert.equal(expProf.json.broker.official_website, TICKMILL_UNTRACKED_WEBSITE);
    assert.equal(wrkProf.json.broker.official_website, TICKMILL_UNTRACKED_WEBSITE);
    assert.equal(expProf.json.referral.commercialEligible, false, `Express public referral MUST be blocked for ${iso2}`);
    assert.equal(wrkProf.json.referral.commercialEligible, false, `Worker public referral MUST be blocked for ${iso2}`);
    assert.equal(expProf.json.referral.referralCode, null);
    assert.equal(wrkProf.json.referral.referralCode, null);

    // 2) Regional-fallback bypass attempt: visitor edge header is excluded iso2 while requesting country=CY or GB
    const [expBypass, wrkBypass] = await Promise.all([
      reqExpress('/api/public/brokers/tickmill?country=CY', { headers: { 'cf-ipcountry': iso2 } }),
      reqWorker('/api/public/brokers/tickmill?country=CY', { headers: { 'cf-ipcountry': iso2 } }),
    ]);
    assert.equal(expBypass.json.referral.commercialEligible, false, `Express CF-IPCountry=${iso2} bypass MUST be blocked`);
    assert.equal(wrkBypass.json.referral.commercialEligible, false, `Worker CF-IPCountry=${iso2} bypass MUST be blocked`);

    // 3) Direct referral redirect endpoint blocked by edge geolocation header (CF-IPCountry)
    const [expGoHeader, wrkGoHeader] = await Promise.all([
      reqExpress(`/api/referrals/go/${TICKMILL_REFERRAL_CODE}`, { headers: { 'cf-ipcountry': iso2 } }),
      reqWorker(`/api/referrals/go/${TICKMILL_REFERRAL_CODE}`, { headers: { 'cf-ipcountry': iso2 } }),
    ]);
    assert.equal(expGoHeader.status, 403, `Express /go/ header block for ${iso2}`);
    assert.equal(wrkGoHeader.status, 403, `Worker /go/ header block for ${iso2}`);
    assert.equal(expGoHeader.headers.get('location'), null);
    assert.equal(wrkGoHeader.headers.get('location'), null);
    assert.ok(!expGoHeader.text.includes('go.tickmill.com'));
    assert.ok(!wrkGoHeader.text.includes('go.tickmill.com'));

    // 4) Direct referral redirect endpoint blocked by ?country=iso2 query param
    const [expGoQuery, wrkGoQuery] = await Promise.all([
      reqExpress(`/api/referrals/go/${TICKMILL_REFERRAL_CODE}?country=${iso2}`),
      reqWorker(`/api/referrals/go/${TICKMILL_REFERRAL_CODE}?country=${iso2}`),
    ]);
    assert.equal(expGoQuery.status, 403, `Express /go/ query block for ${iso2}`);
    assert.equal(wrkGoQuery.status, 403, `Worker /go/ query block for ${iso2}`);
  }

  // Also verify Compare & Jurisdiction Detail endpoints block Tickmill referral in Brazil (BR CVM Stop Order)
  const [expCmpBr, wrkCmpBr, expJurBr, wrkJurBr] = await Promise.all([
    reqExpress('/api/public/compare?brokers=tickmill&country=BR'),
    reqWorker('/api/public/compare?brokers=tickmill&country=BR'),
    reqExpress('/api/public/jurisdictions/brazil'),
    reqWorker('/api/public/jurisdictions/brazil'),
  ]);
  assert.equal(expCmpBr.json.brokers[0].referral.commercialEligible, false);
  assert.equal(wrkCmpBr.json.brokers[0].referral.commercialEligible, false);
  const expTmBr = expJurBr.json.brokers.find((b: any) => b.broker_slug === 'tickmill');
  const wrkTmBr = wrkJurBr.json.brokers.find((b: any) => b.broker_slug === 'tickmill');
  assert.ok(expTmBr, 'Express Brazil jurisdiction payload must include Tickmill');
  assert.ok(wrkTmBr, 'Worker Brazil jurisdiction payload must include Tickmill');
  assert.equal(expTmBr.eligibility_status, 'informational_only');
  assert.equal(expTmBr.referral.commercialEligible, false);
  assert.equal(wrkTmBr.referral.commercialEligible, false);

  // Permitted / non-excluded markets (e.g. GB, ZA, NG, MX, MY) receive active referral + disclosures + 302 redirect when enabled
  for (const allowedIso2 of ['GB', 'ZA', 'NG', 'MX', 'MY']) {
    const [expPubOk, wrkPubOk, expGoOk, wrkGoOk] = await Promise.all([
      reqExpress(`/api/public/brokers/tickmill?country=${allowedIso2}`, { headers: { 'cf-ipcountry': allowedIso2 } }),
      reqWorker(`/api/public/brokers/tickmill?country=${allowedIso2}`, { headers: { 'cf-ipcountry': allowedIso2 } }),
      reqExpress(`/api/referrals/go/${TICKMILL_REFERRAL_CODE}?country=${allowedIso2}`, { headers: { 'cf-ipcountry': allowedIso2 } }),
      reqWorker(`/api/referrals/go/${TICKMILL_REFERRAL_CODE}?country=${allowedIso2}`, { headers: { 'cf-ipcountry': allowedIso2 } }),
    ]);

    assert.equal(expPubOk.json.referral.commercialEligible, true, `Express referral allowed for ${allowedIso2}`);
    assert.equal(wrkPubOk.json.referral.commercialEligible, true, `Worker referral allowed for ${allowedIso2}`);
    assert.equal(expPubOk.json.referral.referralCode, TICKMILL_REFERRAL_CODE);
    assert.equal(wrkPubOk.json.referral.referralCode, TICKMILL_REFERRAL_CODE);
    assert.ok(expPubOk.json.referral.disclosure.includes('Affiliate disclosure'));
    assert.ok(expPubOk.json.referral.riskWarning.includes('CFDs are complex instruments'));

    assert.equal(expGoOk.status, 302, `Express /go/ 302 for ${allowedIso2}`);
    assert.equal(wrkGoOk.status, 302, `Worker /go/ 302 for ${allowedIso2}`);
    assert.equal(expGoOk.headers.get('location'), TICKMILL_TRACKING_URL);
    assert.equal(wrkGoOk.headers.get('location'), TICKMILL_TRACKING_URL);
  }

  // Verify Governance Jurisdiction Eligibility Tab does NOT infer affiliatePromotionStatus='permitted' solely from client registration eligibility
  const [expGovRes, wrkGovRes] = await Promise.all([
    reqExpress(`/api/admin/partnerships/brokers/${tickmillId}/jurisdictions`, { token: expressAdminToken }),
    reqWorker(`/api/admin/partnerships/brokers/${tickmillId}/jurisdictions`, { token: workerAdminToken }),
  ]);
  assert.equal(expGovRes.status, 200);
  assert.equal(wrkGovRes.status, 200);

  for (const govRes of [expGovRes, wrkGovRes]) {
    const byIso2 = new Map<string, any>(govRes.json.rows.map((r: any) => [r.iso2, r]));

    for (const regOnlyIso2 of ['GB', 'CY', 'ZA', 'NG', 'MX', 'MY']) {
      const row = byIso2.get(regOnlyIso2);
      assert.equal(row.clientEligibilityStatus, 'verified_available');
      assert.equal(
        row.affiliatePromotionStatus,
        'unknown',
        `${regOnlyIso2} must NOT infer affiliatePromotionStatus='permitted' solely from verified_available`
      );
    }

    for (const restrictedDbIso2 of ['AU', 'US', 'CA', 'JP', 'IN', 'SG', 'BR', 'KM', 'LC', 'VC']) {
      const row = byIso2.get(restrictedDbIso2);
      assert.equal(row.affiliatePromotionStatus, 'restricted', `${restrictedDbIso2} affiliatePromotionStatus must be restricted`);
      assert.equal(row.effectiveReferralAvailability, 'suppressed', `${restrictedDbIso2} effective referral must be suppressed`);
    }
  }

  // Owner suspends Tickmill link again -> immediately returns to 403
  const suspendRes = await reqWorker(`/api/admin/partnerships/brokers/${tickmillId}/affiliate-link/toggle`, {
    method: 'POST',
    token: workerAdminToken,
    body: { enabled: false, reason: 'Owner suspension check' },
  });
  assert.equal(suspendRes.status, 200);
  const afterSuspend = await reqWorker(`/api/referrals/go/${TICKMILL_REFERRAL_CODE}?country=GB`, {
    headers: { 'cf-ipcountry': 'GB' },
  });
  assert.equal(afterSuspend.status, 403);
});

test('TKM-4. D1 Migration 0009 upgrades pre-0009 production schema non-destructively, is strictly idempotent on re-run, and runs cleanly under Cloudflare Worker', async () => {
  const d1Dir = path.resolve(process.cwd(), 'cloudflare', 'd1');
  const migration0009Path = path.join(d1Dir, '0009_tickmill_managed_referral_migration.sql');
  assert.ok(fs.existsSync(migration0009Path), '0009_tickmill_managed_referral_migration.sql must exist');

  const sql0009 = fs.readFileSync(migration0009Path, 'utf8');
  const sql0009Executable = sql0009.replace(/--.*$/gm, '');
  assert.ok(!/\bBEGIN\b/i.test(sql0009Executable), 'D1 migration 0009 must not contain BEGIN');
  assert.ok(!/\bCOMMIT\b/i.test(sql0009Executable), 'D1 migration 0009 must not contain COMMIT');
  assert.ok(!/\bDROP\s+TABLE\b/i.test(sql0009Executable), 'D1 migration 0009 must be non-destructive (no DROP TABLE)');
  assert.ok(!/\bDELETE\s+FROM\b/i.test(sql0009Executable), 'D1 migration 0009 must be non-destructive (no DELETE FROM)');

  // Replay historical 0001..0008 (representing current production Cloudflare D1)
  const d1Sqlite = new Database(':memory:');
  d1Sqlite.pragma('foreign_keys = ON');
  const preMigrations = [
    '0001_schema.sql',
    '0002_seed.sql',
    '0003_phase4a_partnerships.sql',
    '0004_phase4b_assisted_applications.sql',
    '0005_phase4b3_automation_integrations.sql',
    '0006_phase4b5_cellxpert_postbacks.sql',
    '0007_phase4b7_freshness_governance.sql',
    '0008_jurisdiction_coverage_improvement.sql',
  ];
  for (const f of preMigrations) {
    d1Sqlite.exec(fs.readFileSync(path.join(d1Dir, f), 'utf8'));
  }

  // Simulate live owner administrative records on Tickmill before 0009
  const preTm = d1Sqlite
    .prepare("SELECT id, official_website FROM brokers WHERE slug = 'tickmill'")
    .get() as { id: number; official_website: string };
  assert.equal(preTm.official_website, TICKMILL_TRACKING_URL, 'Pre-0009 D1 still has legacy Tickmill official_website');
  d1Sqlite
    .prepare(
      `UPDATE broker_partnerships
       SET notes = 'Preserved owner production approval note — Tickmill CPA ID 37570'
       WHERE broker_id = ?`
    )
    .run(preTm.id);

  // Apply 0009 (1st run)
  d1Sqlite.exec(sql0009);

  const postTm = d1Sqlite
    .prepare("SELECT id, official_website FROM brokers WHERE slug = 'tickmill'")
    .get() as { id: number; official_website: string };
  assert.equal(postTm.official_website, TICKMILL_UNTRACKED_WEBSITE);

  const postProg = d1Sqlite
    .prepare('SELECT id, affiliate_id, agreement_status, compliance_status, campaign_enabled FROM affiliate_programmes WHERE broker_id = ?')
    .all(postTm.id) as any[];
  assert.equal(postProg.length, 1);
  assert.equal(postProg[0].affiliate_id, TICKMILL_AFFILIATE_ID);
  assert.equal(postProg[0].agreement_status, 'active');
  assert.equal(postProg[0].compliance_status, 'pending');
  assert.equal(postProg[0].campaign_enabled, 0);

  const postLink = d1Sqlite
    .prepare('SELECT referral_code, destination_url, link_enabled, compliance_approved FROM referral_links WHERE broker_id = ?')
    .all(postTm.id) as any[];
  assert.equal(postLink.length, 1);
  assert.equal(postLink[0].referral_code, TICKMILL_REFERRAL_CODE);
  assert.equal(postLink[0].destination_url, TICKMILL_TRACKING_URL);
  assert.equal(postLink[0].link_enabled, 0);
  assert.equal(postLink[0].compliance_approved, 0);

  // Existing partnership notes & Affiliate ID 37570 preserved, zero duplicates
  const postPartnerships = d1Sqlite
    .prepare('SELECT external_affiliate_id, existing_affiliate_programme_id, notes FROM broker_partnerships WHERE broker_id = ?')
    .all(postTm.id) as any[];
  assert.equal(postPartnerships.length, 1);
  assert.equal(postPartnerships[0].external_affiliate_id, TICKMILL_AFFILIATE_ID);
  assert.equal(postPartnerships[0].existing_affiliate_programme_id, postProg[0].id);
  assert.equal(postPartnerships[0].notes, 'Preserved owner production approval note — Tickmill CPA ID 37570');

  // IC Markets and Blueberry Markets untouched
  assert.equal(
    (d1Sqlite.prepare("SELECT official_website FROM brokers WHERE slug = 'ic-markets'").get() as any).official_website,
    'https://ic.com/?camp=26058'
  );
  assert.equal(
    (d1Sqlite.prepare("SELECT official_website FROM brokers WHERE slug = 'blueberry-markets'").get() as any).official_website,
    'https://portal.blueberrymarkets.com/rc/6gklvo990h'
  );

  // Simulate owner enabling Tickmill link in production, then re-apply 0009 (idempotency test)
  d1Sqlite.prepare('UPDATE referral_links SET link_enabled = 1 WHERE broker_id = ?').run(postTm.id);
  d1Sqlite.exec(sql0009);

  // After 2nd run: zero duplicates, owner activation state preserved (still 1!)
  const linkAfterRerun = d1Sqlite
    .prepare('SELECT link_enabled, destination_url FROM referral_links WHERE broker_id = ?')
    .all(postTm.id) as any[];
  assert.equal(linkAfterRerun.length, 1);
  assert.equal(linkAfterRerun[0].link_enabled, 1);
  assert.equal(linkAfterRerun[0].destination_url, TICKMILL_TRACKING_URL);

  const exclCount = (
    d1Sqlite
      .prepare('SELECT COUNT(*) as c FROM affiliate_programme_country_exclusions WHERE broker_id = ?')
      .get(postTm.id) as { c: number }
  ).c;
  assert.equal(exclCount, 12);

  // Verify Cloudflare Worker directly against the 0001..0009 migrated D1 DB
  const d1Env: WorkerEnv = {
    DB: createMockD1(d1Sqlite),
    APP_URL: 'https://yourmarketgateway.com',
    YMG_SESSION_SECRET: 'd1-0009-session-secret-64chars-00000000000000000000000000000000',
    YMG_ADMIN_BOOTSTRAP_SECRET: 'd1-0009-secret',
  };

  const wBlockedEs = await reqWorker(`/api/referrals/go/${TICKMILL_REFERRAL_CODE}`, {
    headers: { 'cf-ipcountry': 'ES' },
    envOverride: d1Env,
  });
  assert.equal(wBlockedEs.status, 403);

  const wBlockedBr = await reqWorker(`/api/referrals/go/${TICKMILL_REFERRAL_CODE}?country=BR`, {
    envOverride: d1Env,
  });
  assert.equal(wBlockedBr.status, 403);

  const wAllowedGb = await reqWorker(`/api/referrals/go/${TICKMILL_REFERRAL_CODE}?country=GB`, {
    headers: { 'cf-ipcountry': 'GB' },
    envOverride: d1Env,
  });
  assert.equal(wAllowedGb.status, 302);
  assert.equal(wAllowedGb.headers.get('location'), TICKMILL_TRACKING_URL);

  d1Sqlite.close();
});
