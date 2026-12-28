import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import Database from 'better-sqlite3';
import { createApp } from '../server.ts';
import worker from '../worker/index.ts';
import { createD1Adapter, type D1Database, type D1PreparedStatement, type WorkerEnv } from '../worker/db.ts';
import { findSafePublicReferralForBroker as findSafeExpressReferral } from '../server/services/commercialEngine.ts';
import { findSafePublicReferralForBroker as findSafeWorkerReferral } from '../worker/commercialEngine.ts';
import {
  CommercialSettingsDiagnosticsPanel,
  normalizeCommercialDiagnosticsData,
} from '../src/components/admin/CommercialSettingsDiagnosticsPanel.tsx';
import { getMarketSessionsStatus } from '../shared/tools/calculators.ts';
import { MarketSessionsTool } from '../src/pages/tools/MarketSessionsTool.tsx';

function createMockD1(sqlite: Database.Database): D1Database {
  function makeStmt(query: string, boundParams: unknown[] = []): D1PreparedStatement {
    return {
      bind(...values: unknown[]) {
        for (const v of values) {
          if (v === undefined) {
            throw new TypeError('D1_TYPE_ERROR: Type undefined not supported');
          }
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
          meta: {
            changes: info.changes,
            last_row_id: Number(info.lastInsertRowid),
          },
        };
      },
    };
  }

  return {
    prepare(query: string) {
      return makeStmt(query);
    },
    async batch<T = unknown>(statements: D1PreparedStatement[]): Promise<T[]> {
      const out: T[] = [];
      for (const s of statements) {
        out.push((await s.run()) as T);
      }
      return out;
    },
  };
}

let server: http.Server;
let baseUrl: string;
let expressDb: ReturnType<typeof createApp>['db'];
let expressAdminToken = '';

let workerSqlite: Database.Database;
let workerEnv: WorkerEnv;
let workerAdminToken = '';

async function reqExpress(
  urlPath: string,
  options: {
    method?: string;
    body?: unknown;
    token?: string;
    redirect?: RequestRedirect;
  } = {}
) {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    redirect: options.redirect || 'follow',
  });
  const text = await res.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    // Non-JSON response
  }
  return { status: res.status, headers: res.headers, text, json };
}

async function reqWorker(
  urlPath: string,
  options: {
    method?: string;
    body?: unknown;
    token?: string;
  } = {}
) {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  const req = new Request(`https://yourmarketgateway.com${urlPath}`, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const res = await worker.fetch(req, workerEnv);
  const text = await res.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    // Non-JSON response
  }
  return { status: res.status, headers: res.headers, text, json };
}

test.before(async () => {
  delete process.env.YMG_ADMIN_PASSCODE;

  // 1. Express in-memory server
  const created = createApp(':memory:');
  expressDb = created.db;
  server = created.app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  const addr = server.address() as { port: number };
  baseUrl = `http://127.0.0.1:${addr.port}`;

  const bootExpress = await reqExpress('/api/admin/auth/bootstrap', {
    method: 'POST',
    body: {
      email: 'owner4b1@yourmarketgateway.com',
      displayName: 'YMG Phase 4B.1 Owner',
      password: 'Phase4B1StrongPassword!99',
    },
  });
  assert.equal(bootExpress.status, 201);
  expressAdminToken = bootExpress.json.token;

  // 2. Worker D1 in-memory SQLite initialized via canonical 0001-0004 migrations
  workerSqlite = new Database(':memory:');
  workerSqlite.pragma('foreign_keys = ON');
  for (const file of [
    'cloudflare/d1/0001_schema.sql',
    'cloudflare/d1/0002_seed.sql',
    'cloudflare/d1/0003_phase4a_partnerships.sql',
    'cloudflare/d1/0004_phase4b_assisted_applications.sql',
  ]) {
    const sql = fs.readFileSync(path.resolve(process.cwd(), file), 'utf8');
    workerSqlite.exec(sql);
  }

  workerEnv = {
    DB: createMockD1(workerSqlite),
    APP_URL: 'https://yourmarketgateway.com',
    YMG_SESSION_SECRET: 'phase4b1-worker-test-secret-64chars-0000000000000000000000000000',
    YMG_ADMIN_BOOTSTRAP_SECRET: 'phase4b1-bootstrap-secret-test',
  };

  const bootWorker = await reqWorker('/api/admin/auth/bootstrap', {
    method: 'POST',
    body: {
      email: 'owner4b1@yourmarketgateway.com',
      displayName: 'YMG Phase 4B.1 Owner',
      password: 'Phase4B1StrongPassword!99',
      bootstrapSecret: 'phase4b1-bootstrap-secret-test',
    },
  });
  assert.equal(bootWorker.status, 201);
  workerAdminToken = bootWorker.json.token;
});

test.after(async () => {
  if (server) {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
  if (expressDb) expressDb.close();
  if (workerSqlite) workerSqlite.close();
});

test('4B1-1. Commercial Settings & Diagnostics renders cleanly for valid, empty, partial, legacy, and unavailable responses', () => {
  const noop = () => {};
  const asyncNoop = async () => {};

  // (a) Valid full payload with active, inactive, and restricted links
  const validActivation = {
    restrictedJurisdictions: [
      { id: 10, name: 'India', iso2: 'IN', research_status: 'restricted', forex_regulation: 'RBI FEMA restricted' },
    ],
    eligibilityRestrictions: [
      {
        id: 101,
        broker_name: 'IG',
        broker_slug: 'ig',
        jurisdiction_name: 'United States',
        iso2: 'US',
        customer_category: 'retail',
        eligibility_status: 'prohibited',
        leverage_cap: '',
        explanation: 'Retail CFDs prohibited in the United States.',
      },
    ],
    products: [
      { id: 1, name: 'Forex', slug: 'forex' },
      { id: 2, name: 'Crypto Derivatives', slug: 'crypto-derivatives' },
    ],
    preservedExistingLinks: [
      { broker_id: 1, broker_name: 'IC Markets', broker_slug: 'ic-markets', official_website: 'https://ic.com/?camp=26058' },
      { broker_id: 2, broker_name: 'Blueberry Markets', broker_slug: 'blueberry-markets', official_website: 'https://portal.blueberrymarkets.com/rc/6gklvo990h' },
      { broker_id: 3, broker_name: 'Tickmill', broker_slug: 'tickmill', official_website: 'https://go.tickmill.com/visit/?bta=37570&brand=tickmill' },
    ],
    recentCommercialAudit: [
      {
        id: 1,
        actor_email: 'owner@yourmarketgateway.com',
        actor_role: 'super_admin',
        action: 'UPDATE_REFERRAL_LINK',
        target_type: 'referral_link',
        target_id: '1',
        details_json: '{}',
        created_at: '2026-12-12 12:00:00',
      },
    ],
  };

  const validAffiliates = {
    links: [
      {
        id: 1,
        referral_code: 'pep-uk-fx',
        broker_name: 'Pepperstone',
        legal_name: 'Pepperstone Limited',
        jurisdiction_name: 'United Kingdom',
        iso2: 'GB',
        product_name: 'Forex',
        customer_category: 'retail',
        destination_url: 'https://pepperstone.com/?ref=ymg',
        link_enabled: 1,
        click_count: 14,
        gateEvaluation: {
          allowed: true,
          statusSummary: 'active',
          reasons: [],
          checks: [
            { check: 'Owner Link Publication', passed: true, category: 'status', detail: 'Enabled.' },
          ],
        },
      },
      {
        id: 2,
        referral_code: 'ig-uk-cfd',
        broker_name: 'IG',
        jurisdiction_name: 'United Kingdom',
        iso2: 'GB',
        product_name: 'CFDs',
        link_enabled: 0,
        gateEvaluation: {
          allowed: false,
          statusSummary: 'inactive',
          reasons: ['Affiliate link is currently disabled.'],
          checks: [
            { check: 'Owner Link Publication', passed: false, category: 'status', detail: 'Disabled.' },
          ],
        },
      },
      {
        id: 3,
        referral_code: 'expired-link',
        broker_name: 'Saxo',
        link_enabled: 1,
        gateEvaluation: {
          allowed: false,
          statusSummary: 'restricted',
          reasons: ['Partnership agreement status is \'suspended\'.'],
          checks: [
            { check: 'Partnership Agreement', passed: false, category: 'restriction', detail: 'Suspended.' },
          ],
        },
      },
    ],
  };

  const validHtml = renderToStaticMarkup(
    React.createElement(CommercialSettingsDiagnosticsPanel, {
      activation: validActivation,
      affiliates: validAffiliates,
      loadError: null,
      loading: false,
      onRetry: noop,
      onKillSwitch: asyncNoop,
      onToggleLinkEnabled: asyncNoop,
      onNavigateTab: noop,
    })
  );
  assert.ok(validHtml.includes('Commercial Settings &amp; Diagnostics'));
  assert.ok(validHtml.includes('ACTIVE (302 LIVE)'));
  assert.ok(validHtml.includes('INACTIVE (DISABLED)'));
  assert.ok(validHtml.includes('RESTRICTED (403)'));
  assert.ok(validHtml.includes('https://ic.com/?camp=26058'));
  assert.ok(validHtml.includes('https://portal.blueberrymarkets.com/rc/6gklvo990h'));
  assert.ok(validHtml.includes('https://go.tickmill.com/visit/?bta=37570&amp;brand=tickmill'));
  assert.ok(validHtml.includes('India (IN)'));
  assert.ok(validHtml.includes('UPDATE_REFERRAL_LINK'));

  // (b) Empty API payload
  const emptyHtml = renderToStaticMarkup(
    React.createElement(CommercialSettingsDiagnosticsPanel, {
      activation: { links: [], jurisdictions: [], products: [], brokers: [] },
      affiliates: { links: [] },
      loadError: null,
      loading: false,
      onRetry: noop,
      onKillSwitch: asyncNoop,
      onToggleLinkEnabled: asyncNoop,
      onNavigateTab: noop,
    })
  );
  assert.ok(emptyHtml.includes('No managed referral links recorded yet.'));

  // (c) Incomplete / legacy payload (reproducing the exact pre-4B.1 crash shape: no `gates`, no `checks`, partial fields)
  const partialLegacyNormalized = normalizeCommercialDiagnosticsData(
    { brokers: [{ id: 1, name: 'IC Markets', slug: 'ic-markets', official_website: 'https://ic.com/?camp=26058' }] },
    {
      links: [
        {
          id: 99,
          referral_code: 'legacy-no-gates',
          broker_name: 'Pepperstone',
          link_enabled: 0,
          gateEvaluation: {
            allowed: false,
            reasons: ['Affiliate link is currently disabled.'],
          },
        },
        {
          id: 100,
          referral_code: 'null-eval',
          broker_name: null,
          gateEvaluation: null,
        },
      ],
    }
  );
  assert.equal(partialLegacyNormalized.links.length, 2);
  assert.equal(partialLegacyNormalized.links[0].evaluation.statusSummary, 'inactive');
  assert.ok(partialLegacyNormalized.links[0].evaluation.checks.length >= 1);
  assert.equal(partialLegacyNormalized.preservedExistingLinks.length, 1);

  const partialHtml = renderToStaticMarkup(
    React.createElement(CommercialSettingsDiagnosticsPanel, {
      activation: {},
      affiliates: {
        links: [
          {
            id: 99,
            referral_code: 'legacy-no-gates',
            broker_name: 'Pepperstone',
            link_enabled: 0,
            gateEvaluation: { allowed: false, reasons: ['Affiliate link is currently disabled.'] },
          },
        ],
      },
      loadError: null,
      loading: false,
      onRetry: noop,
      onKillSwitch: asyncNoop,
      onToggleLinkEnabled: asyncNoop,
      onNavigateTab: noop,
    })
  );
  assert.ok(partialHtml.includes('/api/referrals/go/legacy-no-gates'));

  // (d) Unavailable API payload
  const unavailableHtml = renderToStaticMarkup(
    React.createElement(CommercialSettingsDiagnosticsPanel, {
      activation: null,
      affiliates: null,
      loadError: 'HTTP 503 Service Unavailable',
      loading: false,
      onRetry: noop,
      onKillSwitch: asyncNoop,
      onToggleLinkEnabled: asyncNoop,
      onNavigateTab: noop,
    })
  );
  assert.ok(unavailableHtml.includes('Commercial diagnostics data is temporarily unavailable'));
  assert.ok(unavailableHtml.includes('HTTP 503 Service Unavailable'));
});

test('4B1-2. Express & Cloudflare Worker API parity on diagnostics, owner activation, kill switch, and preserved affiliate links', async () => {
  const [expAct, wrkAct, expAff, wrkAff] = await Promise.all([
    reqExpress('/api/admin/activation', { token: expressAdminToken }),
    reqWorker('/api/admin/activation', { token: workerAdminToken }),
    reqExpress('/api/admin/affiliates', { token: expressAdminToken }),
    reqWorker('/api/admin/affiliates', { token: workerAdminToken }),
  ]);

  assert.equal(expAct.status, 200);
  assert.equal(wrkAct.status, 200);
  assert.equal(expAff.status, 200);
  assert.equal(wrkAff.status, 200);

  // Both Express and Worker expose additive Phase 4B.1 diagnostics fields + legacy compatibility keys
  for (const payload of [expAct.json, wrkAct.json]) {
    assert.ok(Array.isArray(payload.controls));
    assert.ok(Array.isArray(payload.restrictedJurisdictions));
    assert.ok(payload.restrictedJurisdictions.length >= 4);
    assert.ok(Array.isArray(payload.eligibilityRestrictions));
    assert.ok(payload.eligibilityRestrictions.length > 50);
    assert.ok(Array.isArray(payload.preservedExistingLinks));
    assert.ok(Array.isArray(payload.recentCommercialAudit));
    assert.ok(payload.summary && typeof payload.summary.restrictedJurisdictionsCount === 'number');

    const preservedUrls = payload.preservedExistingLinks.map((p: any) => p.official_website);
    assert.ok(preservedUrls.includes('https://ic.com/?camp=26058'));
    assert.ok(preservedUrls.includes('https://portal.blueberrymarkets.com/rc/6gklvo990h'));
  }
  assert.ok(
    !expAct.json.preservedExistingLinks
      .map((p: any) => p.official_website)
      .includes('https://go.tickmill.com/visit/?bta=37570&brand=tickmill')
  );

  for (const affPayload of [expAff.json, wrkAff.json]) {
    assert.ok(Array.isArray(affPayload.links) && affPayload.links.length > 0);
    for (const link of affPayload.links) {
      assert.ok(link.gateEvaluation, 'Every link must return gateEvaluation');
      assert.ok(Array.isArray(link.gateEvaluation.checks), 'Every gateEvaluation must include checks[]');
      assert.ok(
        ['active', 'inactive', 'restricted'].includes(link.gateEvaluation.statusSummary),
        'Every gateEvaluation must include statusSummary'
      );
    }
  }

  // Owner-controlled activation without legacy 8-level global switch: enable first seeded link -> 302 live
  const expFirstLink = expAff.json.links[0];
  const wrkFirstLink = wrkAff.json.links[0];

  const [expEnable, wrkEnable] = await Promise.all([
    reqExpress(`/api/admin/referral-links/${expFirstLink.id}`, {
      method: 'PATCH',
      token: expressAdminToken,
      body: { link_enabled: true },
    }),
    reqWorker(`/api/admin/referral-links/${wrkFirstLink.id}`, {
      method: 'PATCH',
      token: workerAdminToken,
      body: { link_enabled: true },
    }),
  ]);
  assert.equal(expEnable.status, 200);
  assert.equal(wrkEnable.status, 200);
  assert.equal(expEnable.json.gateEvaluation.allowed, true);
  assert.equal(expEnable.json.gateEvaluation.statusSummary, 'active');
  assert.equal(wrkEnable.json.gateEvaluation.allowed, true);
  assert.equal(wrkEnable.json.gateEvaluation.statusSummary, 'active');

  const [expGoLive, wrkGoLive] = await Promise.all([
    reqExpress(`/api/referrals/go/${expFirstLink.referral_code}`, { redirect: 'manual' }),
    reqWorker(`/api/referrals/go/${wrkFirstLink.referral_code}`),
  ]);
  assert.equal(expGoLive.status, 302);
  assert.equal(wrkGoLive.status, 302);

  // Emergency kill switch disables managed links, logs audit event, and preserves existing direct links
  const [expKill, wrkKill] = await Promise.all([
    reqExpress('/api/admin/activation/kill-switch', { method: 'POST', token: expressAdminToken }),
    reqWorker('/api/admin/activation/kill-switch', { method: 'POST', token: workerAdminToken }),
  ]);
  assert.equal(expKill.status, 200);
  assert.equal(wrkKill.status, 200);

  const [expGoBlocked, wrkGoBlocked] = await Promise.all([
    reqExpress(`/api/referrals/go/${expFirstLink.referral_code}`, { redirect: 'manual' }),
    reqWorker(`/api/referrals/go/${wrkFirstLink.referral_code}`),
  ]);
  assert.equal(expGoBlocked.status, 403);
  assert.equal(wrkGoBlocked.status, 403);

  // Confirm audit trail captured GLOBAL_COMMERCIAL_KILL_SWITCH and preserved links remain untouched
  const [expAfterKill, wrkAfterKill] = await Promise.all([
    reqExpress('/api/admin/activation', { token: expressAdminToken }),
    reqWorker('/api/admin/activation', { token: workerAdminToken }),
  ]);
  for (const afterPayload of [expAfterKill.json, wrkAfterKill.json]) {
    assert.ok(
      afterPayload.recentCommercialAudit.some((a: any) => a.action === 'GLOBAL_COMMERCIAL_KILL_SWITCH'),
      'Emergency kill switch must appear in recentCommercialAudit'
    );
    const urls = afterPayload.preservedExistingLinks.map((p: any) => p.official_website);
    assert.ok(urls.includes('https://ic.com/?camp=26058'));
    assert.ok(urls.includes('https://portal.blueberrymarkets.com/rc/6gklvo990h'));
  }
  assert.ok(
    !expAfterKill.json.preservedExistingLinks
      .map((p: any) => p.official_website)
      .includes('https://go.tickmill.com/visit/?bta=37570&brand=tickmill')
  );
});

test('4B1-3. Applicable geographical and product restrictions suppress commercial referrals in Express and Worker', async () => {
  const expPep = expressDb
    .prepare(
      `SELECT rl.id, b.id as broker_id FROM referral_links rl
       JOIN brokers b ON b.id = rl.broker_id
       WHERE b.slug = 'pepperstone' LIMIT 1`
    )
    .get() as { id: number; broker_id: number };
  const expIcm = expressDb
    .prepare(
      `SELECT rl.id, b.id as broker_id FROM referral_links rl
       JOIN brokers b ON b.id = rl.broker_id
       WHERE b.slug = 'ic-markets' LIMIT 1`
    )
    .get() as { id: number; broker_id: number };
  assert.ok(expPep && expIcm, 'Seeded Pepperstone and IC Markets referral links must exist');

  const wrkPep = workerSqlite
    .prepare(
      `SELECT rl.id, b.id as broker_id FROM referral_links rl
       JOIN brokers b ON b.id = rl.broker_id
       WHERE b.slug = 'pepperstone' LIMIT 1`
    )
    .get() as { id: number; broker_id: number };
  const wrkIcm = workerSqlite
    .prepare(
      `SELECT rl.id, b.id as broker_id FROM referral_links rl
       JOIN brokers b ON b.id = rl.broker_id
       WHERE b.slug = 'ic-markets' LIMIT 1`
    )
    .get() as { id: number; broker_id: number };
  assert.ok(wrkPep && wrkIcm, 'Worker seeded Pepperstone and IC Markets referral links must exist');

  expressDb.prepare('UPDATE referral_links SET link_enabled = 1 WHERE id IN (?, ?)').run(expPep.id, expIcm.id);
  workerSqlite.prepare('UPDATE referral_links SET link_enabled = 1 WHERE id IN (?, ?)').run(wrkPep.id, wrkIcm.id);

  const expGb = expressDb.prepare("SELECT id FROM jurisdictions WHERE iso2 = 'GB'").get() as { id: number };
  const expAu = expressDb.prepare("SELECT id FROM jurisdictions WHERE iso2 = 'AU'").get() as { id: number };
  const expIn = expressDb.prepare("SELECT id FROM jurisdictions WHERE iso2 = 'IN'").get() as { id: number };
  const expUs = expressDb.prepare("SELECT id FROM jurisdictions WHERE iso2 = 'US'").get() as { id: number };

  const wrkGb = workerSqlite.prepare("SELECT id FROM jurisdictions WHERE iso2 = 'GB'").get() as { id: number };
  const wrkAu = workerSqlite.prepare("SELECT id FROM jurisdictions WHERE iso2 = 'AU'").get() as { id: number };
  const wrkIn = workerSqlite.prepare("SELECT id FROM jurisdictions WHERE iso2 = 'IN'").get() as { id: number };
  const wrkUs = workerSqlite.prepare("SELECT id FROM jurisdictions WHERE iso2 = 'US'").get() as { id: number };

  const wrkDb = createD1Adapter(workerEnv.DB!);

  // 1. Permitted country + permitted product (Pepperstone GB + forex, IC Markets AU + forex) -> allowed
  const expAllowed = findSafeExpressReferral(expressDb, expPep.broker_id, expGb.id, 'forex', 'retail');
  const wrkAllowed = await findSafeWorkerReferral(wrkDb, wrkPep.broker_id, wrkGb.id, 'forex', 'retail');
  assert.equal(expAllowed.commercialEligible, true);
  assert.equal(wrkAllowed.commercialEligible, true);

  const expIcmAu = findSafeExpressReferral(expressDb, expIcm.broker_id, expAu.id, 'forex', 'retail');
  const wrkIcmAu = await findSafeWorkerReferral(wrkDb, wrkIcm.broker_id, wrkAu.id, 'forex', 'retail');
  assert.equal(expIcmAu.commercialEligible, true);
  assert.equal(wrkIcmAu.commercialEligible, true);

  // 2. Globally restricted jurisdiction (India IN) -> suppressed
  const expIndia = findSafeExpressReferral(expressDb, expPep.broker_id, expIn.id, 'forex', 'retail');
  const wrkIndia = await findSafeWorkerReferral(wrkDb, wrkPep.broker_id, wrkIn.id, 'forex', 'retail');
  assert.equal(expIndia.commercialEligible, false);
  assert.equal(wrkIndia.commercialEligible, false);

  // 3. Restricted broker-jurisdiction pairings (IC Markets in US and GB) -> suppressed
  const expIcmUs = findSafeExpressReferral(expressDb, expIcm.broker_id, expUs.id, 'forex', 'retail');
  const wrkIcmUs = await findSafeWorkerReferral(wrkDb, wrkIcm.broker_id, wrkUs.id, 'forex', 'retail');
  assert.equal(expIcmUs.commercialEligible, false);
  assert.equal(wrkIcmUs.commercialEligible, false);

  const expIcmGb = findSafeExpressReferral(expressDb, expIcm.broker_id, expGb.id, 'forex', 'retail');
  const wrkIcmGb = await findSafeWorkerReferral(wrkDb, wrkIcm.broker_id, wrkGb.id, 'forex', 'retail');
  assert.equal(expIcmGb.commercialEligible, false);
  assert.equal(wrkIcmGb.commercialEligible, false);

  // 4. Product-level regulatory restriction (UK FCA retail ban on crypto-derivatives) -> suppressed
  const expCryptoBlocked = findSafeExpressReferral(expressDb, expPep.broker_id, expGb.id, 'crypto-derivatives', 'retail');
  const wrkCryptoBlocked = await findSafeWorkerReferral(wrkDb, wrkPep.broker_id, wrkGb.id, 'crypto-derivatives', 'retail');
  assert.equal(expCryptoBlocked.commercialEligible, false);
  assert.equal(wrkCryptoBlocked.commercialEligible, false);

  // Restore clean disabled state
  expressDb.prepare('UPDATE referral_links SET link_enabled = 0 WHERE id IN (?, ?)').run(expPep.id, expIcm.id);
  workerSqlite.prepare('UPDATE referral_links SET link_enabled = 0 WHERE id IN (?, ?)').run(wrkPep.id, wrkIcm.id);
});

test('4B1-4. Market Sessions dynamically anchors global weekend recess to Fri 17:00 – Sun 17:00 America/New_York across DST & date lines', () => {
  // Exact observed Friday evening case from owner report:
  // London Fri 11 Dec 2026 22:34 GMT (= 2026-12-11T22:34:00Z)
  // NY = Fri 11 Dec 17:34 EST (market closed 34 minutes ago at 17:00 EST)
  // Reopens Sun 13 Dec 17:00 EST = Sun 13 Dec 22:00 UTC -> exact delta = 1d 23h 26m (2846 minutes)
  const decFriNight = new Date('2026-12-11T22:34:00Z');
  const decSnap = getMarketSessionsStatus(decFriNight, 'Europe/London');
  assert.equal(decSnap.isWeekend, true);
  assert.equal(decSnap.nextGlobalTransitionUtcIso, '2026-12-13T22:00:00.000Z');
  assert.equal(decSnap.minutesUntilGlobalTransition, 2846);
  assert.equal(decSnap.weeklyMarketCountdown, 'FX market reopens in 1d 23h 26m');
  assert.equal(decSnap.displayDateFormatted, 'Fri, 11 Dec 2026');
  assert.equal(decSnap.utcDateFormatted, 'Fri, 11 Dec 2026');
  assert.ok(decSnap.globalBoundaryNote.includes('Sunday 17:00 to Friday 17:00 New York time'));
  assert.ok(decSnap.globalBoundaryNote.includes('Actual broker and instrument trading hours may vary'));

  // International date line verification across all 4 centres
  const byId = Object.fromEntries(decSnap.sessions.map((s) => [s.id, s]));
  assert.equal(byId.sydney.localDateFormatted, 'Sat, 12 Dec 2026');
  assert.equal(byId.sydney.localTimeFormatted, '09:34');
  assert.equal(byId.sydney.isOpen, false);
  // Sydney Mon 08:00 AEDT = Sun 21:00 UTC (before global reopen Sun 22:00 UTC), so Sydney must not claim to open before Sun 22:00 UTC!
  assert.equal(byId.sydney.minutesUntilTransition, 2846);
  assert.equal(byId.sydney.countdownLabel, 'Opens in 1d 23h 26m');

  assert.equal(byId.tokyo.localDateFormatted, 'Sat, 12 Dec 2026');
  assert.equal(byId.tokyo.localTimeFormatted, '07:34');
  assert.equal(byId.tokyo.isOpen, false);

  assert.equal(byId.london.localDateFormatted, 'Fri, 11 Dec 2026');
  assert.equal(byId.london.localTimeFormatted, '22:34');
  assert.equal(byId.london.isOpen, false);

  assert.equal(byId.new_york.localDateFormatted, 'Fri, 11 Dec 2026');
  assert.equal(byId.new_york.localTimeFormatted, '17:34');
  assert.equal(byId.new_york.isOpen, false);

  // All liquidity overlaps must be strictly inactive during the weekend recess
  assert.equal(decSnap.overlapWindows.length, 3);
  for (const w of decSnap.overlapWindows) {
    assert.equal(w.isActive, false, `Overlap ${w.id} must be inactive during weekend recess`);
  }

  // Summer EDT (UTC-4): Friday 17:00 EDT = Friday 21:00 UTC; Sunday 17:00 EDT = Sunday 21:00 UTC
  const julBeforeClose = getMarketSessionsStatus(new Date('2026-07-10T20:45:00Z'), 'UTC');
  assert.equal(julBeforeClose.isWeekend, false);
  assert.equal(julBeforeClose.nextGlobalTransitionUtcIso, '2026-07-10T21:00:00.000Z');
  assert.equal(julBeforeClose.weeklyMarketCountdown, 'Weekend close in 15m');

  const julAfterClose = getMarketSessionsStatus(new Date('2026-07-10T21:15:00Z'), 'UTC');
  assert.equal(julAfterClose.isWeekend, true);
  assert.equal(julAfterClose.nextGlobalTransitionUtcIso, '2026-07-12T21:00:00.000Z');
  assert.equal(julAfterClose.weeklyMarketCountdown, 'FX market reopens in 1d 23h 45m');

  // US Spring-Forward DST transition weekend (Sun 8 Mar 2026 clocks jump forward -> 47-hour weekend)
  const springForwardClose = getMarketSessionsStatus(new Date('2026-03-06T22:00:00Z'), 'America/New_York');
  assert.equal(springForwardClose.isWeekend, true);
  assert.equal(springForwardClose.nextGlobalTransitionUtcIso, '2026-03-08T21:00:00.000Z');
  assert.equal(springForwardClose.minutesUntilGlobalTransition, 47 * 60);
  assert.equal(springForwardClose.weeklyMarketCountdown, 'FX market reopens in 1d 23h 0m');

  // US Fall-Back DST transition weekend (Sun 1 Nov 2026 clocks fall back -> 49-hour weekend)
  const fallBackClose = getMarketSessionsStatus(new Date('2026-10-30T21:00:00Z'), 'America/New_York');
  assert.equal(fallBackClose.isWeekend, true);
  assert.equal(fallBackClose.nextGlobalTransitionUtcIso, '2026-11-01T22:00:00.000Z');
  assert.equal(fallBackClose.minutesUntilGlobalTransition, 49 * 60);
  assert.equal(fallBackClose.weeklyMarketCountdown, 'FX market reopens in 2d 1h 0m');
});

test('4B1-5. MarketSessionsTool renders local dates, 3-state legend, weekend muted timeline, and Inactive (Weekend) overlaps', () => {
  const OriginalDate = Date;
  const fixedWeekendMs = OriginalDate.UTC(2026, 11, 12, 12, 0, 0); // Sat 12 Dec 2026 12:00 UTC

  class FixedWeekendDate extends OriginalDate {
    constructor(...args: any[]) {
      if (args.length === 0) {
        super(fixedWeekendMs);
      } else {
        super(...(args as [any]));
      }
    }
    static now() {
      return fixedWeekendMs;
    }
  }

  (globalThis as any).Date = FixedWeekendDate;
  try {
    const weekendHtml = renderToStaticMarkup(React.createElement(MarketSessionsTool, {}));
    assert.ok(weekendHtml.includes('Weekend Recess — Closed'));
    assert.ok(weekendHtml.includes('Local Day &amp; Date'));
    assert.ok(weekendHtml.includes('Sat, 12 Dec 2026'));
    assert.ok(weekendHtml.includes('Active Trading Session'));
    assert.ok(weekendHtml.includes('Scheduled Weekday Hours (Closed Now)'));
    assert.ok(weekendHtml.includes('Indicative Schedule — Inactive (Global Weekend Recess)'));
    assert.ok(weekendHtml.includes('data-session-bar-state="weekend-inactive"'));
    assert.ok(weekendHtml.includes('data-time-marker-state="weekend-closed"'));
    assert.ok(weekendHtml.includes('data-overlap-state="weekend-inactive"'));
    assert.ok(weekendHtml.includes('Inactive (Weekend)'));
    assert.ok(weekendHtml.includes('All Overlaps Inactive (Weekend)'));
    assert.ok(!weekendHtml.includes('Active Now'));
  } finally {
    (globalThis as any).Date = OriginalDate;
  }

  // Weekday active London–New York overlap (Wed 9 Dec 2026 14:00 UTC)
  const fixedWeekdayMs = OriginalDate.UTC(2026, 11, 9, 14, 0, 0);
  class FixedWeekdayDate extends OriginalDate {
    constructor(...args: any[]) {
      if (args.length === 0) {
        super(fixedWeekdayMs);
      } else {
        super(...(args as [any]));
      }
    }
    static now() {
      return fixedWeekdayMs;
    }
  }

  (globalThis as any).Date = FixedWeekdayDate;
  try {
    const weekdayHtml = renderToStaticMarkup(React.createElement(MarketSessionsTool, {}));
    assert.ok(weekdayHtml.includes('Market Active'));
    assert.ok(weekdayHtml.includes('Wed, 09 Dec 2026'));
    assert.ok(weekdayHtml.includes('data-session-bar-state="active"'));
    assert.ok(weekdayHtml.includes('data-session-bar-state="weekday-closed"'));
    assert.ok(weekdayHtml.includes('data-time-marker-state="active-week"'));
    assert.ok(weekdayHtml.includes('data-overlap-state="active"'));
    assert.ok(weekdayHtml.includes('Active Now'));
  } finally {
    (globalThis as any).Date = OriginalDate;
  }
});
