import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { createApp } from '../server.ts';
import worker from '../worker/index.ts';
import type { D1Database, D1PreparedStatement, WorkerEnv } from '../worker/db.ts';
import { createSqliteAsyncAdapter } from '../server/db/asyncAdapter.ts';
import {
  calculateEvidenceFreshness,
  DEFAULT_REVIEW_POLICIES,
  normalizeIsoDate,
} from '../shared/governance/freshness.ts';
import {
  isSafeOfficialMonitorUrl,
  runEvidenceFreshnessMonitoring,
} from '../shared/governance/monitoring.ts';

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
let researcherToken: string;
let workerEnv: WorkerEnv;

async function reqJson(
  method: string,
  urlPath: string,
  opts?: { body?: unknown; headers?: Record<string, string> }
): Promise<{ status: number; data: any; rawText: string }> {
  const headers: Record<string, string> = { ...(opts?.headers || {}) };
  let bodyStr: string | undefined;
  if (opts?.body !== undefined) {
    bodyStr = JSON.stringify(opts.body);
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(`${baseUrl}${urlPath}`, { method, headers, body: bodyStr });
  const rawText = await res.text();
  let data: any = {};
  try {
    data = JSON.parse(rawText);
  } catch {
    data = {};
  }
  return { status: res.status, data, rawText };
}

async function workerJson(
  method: string,
  urlPath: string,
  opts?: { body?: unknown; headers?: Record<string, string> }
): Promise<{ status: number; data: any; rawText: string }> {
  const headers: Record<string, string> = { ...(opts?.headers || {}) };
  let bodyStr: string | undefined;
  if (opts?.body !== undefined) {
    bodyStr = JSON.stringify(opts.body);
    headers['Content-Type'] = 'application/json';
  }
  const req = new Request(`https://yourmarketgateway.com${urlPath}`, {
    method,
    headers,
    body: bodyStr,
  });
  const res = await worker.fetch(req, workerEnv);
  const rawText = await res.text();
  let data: any = {};
  try {
    data = JSON.parse(rawText);
  } catch {
    data = {};
  }
  return { status: res.status, data, rawText };
}

function authHeader(token = adminToken): Record<string, string> {
  return { Authorization: `Bearer ${token}` };
}

test.before(async () => {
  process.env.YMG_SESSION_SECRET = 'phase4b7-shared-session-secret';
  const created = createApp(':memory:');
  db = created.db;
  workerEnv = {
    DB: createMockD1(db),
    YMG_SESSION_SECRET: 'phase4b7-shared-session-secret',
    YMG_ADMIN_BOOTSTRAP_SECRET: 'phase4b7-bootstrap-secret',
  };
  server = http.createServer(created.app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address() as { port: number };
  baseUrl = `http://127.0.0.1:${addr.port}`;

  // Bootstrap super_admin via Worker with shared YMG_SESSION_SECRET so the token works in both Express & Worker
  const boot = await workerJson('POST', '/api/admin/auth/bootstrap', {
    body: {
      email: 'owner@yourmarketgateway.com',
      displayName: 'YMG Owner',
      password: 'Phase4B7-OwnerPassword!',
      bootstrapSecret: 'phase4b7-bootstrap-secret',
    },
  });
  assert.equal(boot.status, 201);
  adminToken = boot.data.token;

  // Provision a non-owner researcher account to verify RBAC enforcement
  const createRes = await reqJson('POST', '/api/admin/users', {
    headers: authHeader(),
    body: {
      email: 'researcher@yourmarketgateway.com',
      displayName: 'YMG Researcher',
      role: 'researcher',
      password: 'Phase4B7-ResearcherPassword!',
    },
  });
  assert.equal(createRes.status, 201);

  const resLogin = await reqJson('POST', '/api/admin/auth/login', {
    body: {
      email: 'researcher@yourmarketgateway.com',
      password: 'Phase4B7-ResearcherPassword!',
    },
  });
  assert.equal(resLogin.status, 200);
  researcherToken = resLogin.data.token;
});

test.after(() => {
  delete process.env.YMG_SESSION_SECRET;
  server?.close();
  db?.close();
});

test('4B7-1. Dynamic Broker Jurisdiction Eligibility Matrix + Newly Added Broker & Jurisdiction Appear Automatically', async () => {
  const vantage = db.prepare("SELECT id FROM brokers WHERE slug = 'vantage-fx'").get() as { id: number };
  assert.ok(vantage?.id, 'Expected Vantage Markets in seeded database');

  const initialCount = (db.prepare('SELECT COUNT(*) as c FROM jurisdictions').get() as { c: number }).c;
  assert.ok(initialCount > 0);

  const matrixRes = await reqJson(
    'GET',
    `/api/admin/partnerships/brokers/${vantage.id}/jurisdictions?sortBy=country&sortDir=asc`,
    { headers: authHeader() }
  );
  assert.equal(matrixRes.status, 200);
  assert.equal(matrixRes.data.summary.totalJurisdictions, initialCount);
  assert.equal(matrixRes.data.rows.length, initialCount);

  // Add a brand-new jurisdiction and brand-new broker dynamically — zero hardcoded counts!
  const insJur = db
    .prepare(
      `INSERT INTO jurisdictions (slug, name, official_name, iso2, iso3, region, continent, local_currency, research_status, publication_status)
       VALUES ('chile-test', 'Chile', 'Republic of Chile', 'CL', 'CHL', 'South America', 'Americas', 'CLP', 'discovered', 'draft')`
    )
    .run();
  const chileId = Number(insJur.lastInsertRowid);

  const insBroker = db
    .prepare(
      `INSERT INTO brokers (slug, name, brand_monogram, headquarters, official_website, overview, admission_status, publication_status)
       VALUES ('nordic-dynamic-test', 'Nordic Dynamic Markets', 'ND', 'Stockholm', 'https://nordicdynamic.example', 'Dynamic test broker.', 'research_candidate', 'draft')`
    )
    .run();
  const dynamicBrokerId = Number(insBroker.lastInsertRowid);

  const updatedVantageMatrix = await reqJson(
    'GET',
    `/api/admin/partnerships/brokers/${vantage.id}/jurisdictions?q=Chile`,
    { headers: authHeader() }
  );
  assert.equal(updatedVantageMatrix.status, 200);
  assert.equal(updatedVantageMatrix.data.summary.totalJurisdictions, initialCount + 1);
  assert.equal(updatedVantageMatrix.data.rows.length, 1);
  assert.equal(updatedVantageMatrix.data.rows[0].jurisdictionId, chileId);
  assert.equal(updatedVantageMatrix.data.rows[0].clientEligibilityStatus, 'unverified');
  assert.equal(updatedVantageMatrix.data.rows[0].affiliatePromotionStatus, 'unknown');

  const dynamicBrokerMatrix = await reqJson(
    'GET',
    `/api/admin/partnerships/brokers/${dynamicBrokerId}/jurisdictions`,
    { headers: authHeader() }
  );
  assert.equal(dynamicBrokerMatrix.status, 200);
  assert.equal(dynamicBrokerMatrix.data.summary.totalJurisdictions, initialCount + 1);
  assert.equal(dynamicBrokerMatrix.data.summary.unknownCount, initialCount + 1);

  // Filter & sort check: restricted filter on Vantage returns US restricted record
  const restrictedRes = await reqJson(
    'GET',
    `/api/admin/partnerships/brokers/${vantage.id}/jurisdictions?filter=restricted`,
    { headers: authHeader() }
  );
  assert.equal(restrictedRes.status, 200);
  assert.ok(restrictedRes.data.rows.length >= 1);
  assert.ok(restrictedRes.data.rows.every((r: any) => r.clientEligibilityStatus === 'restricted'));
});

test('4B7-2. Single Authoritative Source of Truth — Admin Portal & Public Website Eligibility/Referral Decisions Stay 1:1 Synchronised', async () => {
  const ic = db.prepare("SELECT id, slug FROM brokers WHERE slug = 'ic-markets'").get() as {
    id: number;
    slug: string;
  };
  const gb = db.prepare("SELECT id, iso2 FROM jurisdictions WHERE iso2 = 'GB'").get() as {
    id: number;
    iso2: string;
  };
  const au = db.prepare("SELECT id, iso2 FROM jurisdictions WHERE iso2 = 'AU'").get() as {
    id: number;
    iso2: string;
  };
  const us = db.prepare("SELECT id, iso2 FROM jurisdictions WHERE iso2 = 'US'").get() as {
    id: number;
    iso2: string;
  };
  assert.ok(ic && gb && au && us);

  // Ensure IC Markets has an active approved link for this isolated test DB via the real owner endpoint
  const saveIcLink = await reqJson(
    'PUT',
    `/api/admin/partnerships/brokers/${ic.id}/affiliate-link`,
    {
      headers: authHeader(),
      body: {
        applicantType: 'corporate',
        approvalStatus: 'approved',
        referralUrl: 'https://icmarkets.example/?camp=4b7',
        enabled: true,
        externalAffiliateId: 'IC-TEST-4B7',
        restrictionsNote: 'US and restricted jurisdictions protected.',
      },
    }
  );
  assert.equal(saveIcLink.status, 200);

  const adminMatrix = await reqJson(
    'GET',
    `/api/admin/partnerships/brokers/${ic.id}/jurisdictions`,
    { headers: authHeader() }
  );
  assert.equal(adminMatrix.status, 200);

  for (const jur of [au, us, gb]) {
    const adminRow = adminMatrix.data.rows.find((r: any) => r.jurisdictionId === jur.id);
    assert.ok(adminRow, `Admin row missing for ${jur.iso2}`);

    const pubExpress = await reqJson(
      'GET',
      `/api/public/brokers/${ic.slug}?country=${jur.iso2}`
    );
    assert.equal(pubExpress.status, 200);

    const pubWorker = await workerJson(
      'GET',
      `/api/public/brokers/${ic.slug}?country=${jur.iso2}`
    );
    assert.equal(pubWorker.status, 200);

    // Exact 1:1 parity between Admin Portal, Public Express API, and Public Worker API
    const adminShowsReferral = adminRow.effectiveReferralAvailability !== 'suppressed';
    assert.equal(
      Boolean(pubExpress.data.referral?.commercialEligible),
      adminShowsReferral,
      `Admin vs Express public referral mismatch for ${jur.iso2}`
    );
    assert.equal(
      Boolean(pubWorker.data.referral?.commercialEligible),
      adminShowsReferral,
      `Admin vs Worker public referral mismatch for ${jur.iso2}`
    );
  }

  // US must be restricted & referral suppressed in both Admin and Public APIs
  const usAdmin = adminMatrix.data.rows.find((r: any) => r.jurisdictionId === us.id);
  assert.equal(usAdmin.clientEligibilityStatus, 'restricted');
  assert.equal(usAdmin.effectiveReferralAvailability, 'suppressed');
});

test('4B7-3. Risk-Based Evidence Freshness, Configurable Intervals, Preserved Dates & Strict Admin-Only Isolation', async () => {
  // 1. Unit verification of freshness calculation across 30d / 90d / 180d / 365d
  assert.equal(Object.keys(DEFAULT_REVIEW_POLICIES).length, 9);
  const current30 = calculateEvidenceFreshness({
    lastVerifiedAt: '2026-04-01',
    reviewIntervalDays: 30,
    approachingWindowDays: 7,
    nowDate: '2026-04-15',
  });
  assert.equal(current30.freshnessStatus, 'current');
  assert.equal(current30.nextReviewDate, '2026-05-01');

  const approaching30 = calculateEvidenceFreshness({
    lastVerifiedAt: '2026-04-01',
    reviewIntervalDays: 30,
    approachingWindowDays: 7,
    nowDate: '2026-04-26',
  });
  assert.equal(approaching30.freshnessStatus, 'review_approaching');
  assert.equal(approaching30.nextReviewDate, '2026-05-01');

  const overdue90 = calculateEvidenceFreshness({
    lastVerifiedAt: '2026-01-01',
    reviewIntervalDays: 90,
    approachingWindowDays: 14,
    nowDate: '2026-04-10',
  });
  assert.equal(overdue90.freshnessStatus, 'review_overdue');
  assert.equal(overdue90.nextReviewDate, '2026-04-01');
  assert.equal(overdue90.daysOverdue, 9);

  const current365 = calculateEvidenceFreshness({
    lastVerifiedAt: '2025-10-01',
    reviewIntervalDays: 365,
    approachingWindowDays: 30,
    nowDate: '2026-04-15',
  });
  assert.equal(current365.freshnessStatus, 'current');
  assert.equal(current365.nextReviewDate, '2026-10-01');

  const unverified = calculateEvidenceFreshness({
    lastVerifiedAt: null,
    reviewIntervalDays: 30,
    approachingWindowDays: 7,
    nowDate: '2026-04-15',
  });
  assert.equal(unverified.freshnessStatus, 'review_overdue');
  assert.equal(unverified.neverVerified, true);
  assert.equal(unverified.nextReviewDate, null);

  // 2. Verify existing verification dates are preserved untouched (never reset or defaulted to 2026-12-07)
  const vantage = db.prepare("SELECT id FROM brokers WHERE slug = 'vantage-fx'").get() as { id: number };
  const historicEvId = Number(
    db
      .prepare(
        `INSERT INTO evidence_records (entity_type, broker_id, source_url, source_organisation, verified_fact, verification_date, evidence_status)
         VALUES ('corporate_info', ?, 'https://www.vantagemarkets.com/about/', 'Vantage Corporate', 'Historic verification date preservation test', '2025-02-14', 'verified')`
      )
      .run(vantage.id).lastInsertRowid
  );
  const queueCheck = await reqJson('GET', `/api/admin/governance/evidence-queue?brokerId=${vantage.id}&nowDate=2025-04-01`, {
    headers: authHeader(),
  });
  assert.equal(queueCheck.status, 200);
  const historicRow = queueCheck.data.evidence.find((e: any) => e.id === historicEvId);
  assert.ok(historicRow, 'Historic evidence record should appear in queue');
  assert.equal(
    normalizeIsoDate(historicRow.verification_date),
    '2025-02-14',
    'Actual record verification_date must be preserved and never overwritten to a fixed default date'
  );
  assert.equal(historicRow.nextReviewDate, '2025-08-13', '180-day review interval must calculate from actual 2025-02-14 date');

  // 3. Configurable interval update changes review schedules dynamically
  const policiesRes = await reqJson('GET', '/api/admin/governance/policies', {
    headers: authHeader(),
  });
  assert.equal(policiesRes.status, 200);
  assert.equal(policiesRes.data.policies.length, 9);

  const updatePolicy = await reqJson(
    'PUT',
    '/api/admin/governance/policies/general_educational_content',
    {
      headers: authHeader(),
      body: { review_interval_days: 180, approaching_window_days: 21 },
    }
  );
  assert.equal(updatePolicy.status, 200);
  assert.equal(updatePolicy.data.policy.review_interval_days, 180);

  // Restore back to 365d
  await reqJson('PUT', '/api/admin/governance/policies/general_educational_content', {
    headers: authHeader(),
    body: { review_interval_days: 365, approaching_window_days: 30 },
  });

  // 4. Public APIs & SEO outputs must NEVER expose internal freshness statuses, review deadlines, proposals, or workflow labels
  const forbiddenInternalTerms = [
    'review_approaching',
    'potential_change_detected',
    'awaiting_owner_approval',
    'evidence_review_policies',
    'research_proposals',
    'nextReviewDate',
    'freshnessStatus',
    'daysOverdue',
  ];

  const publicUrls = [
    '/api/public/brokers',
    '/api/public/brokers/vantage-fx?country=GB',
    '/api/public/jurisdictions',
    '/sitemap.xml',
    '/robots.txt',
  ];
  for (const url of publicUrls) {
    const expRes = await reqJson('GET', url);
    assert.equal(expRes.status, 200, `Expected 200 for Express ${url}`);
    for (const term of forbiddenInternalTerms) {
      assert.ok(
        !expRes.rawText.includes(term),
        `Public Express response ${url} leaked internal governance term: ${term}`
      );
    }
    const wrkRes = await workerJson('GET', url);
    assert.equal(wrkRes.status, 200, `Expected 200 for Worker ${url}`);
    for (const term of forbiddenInternalTerms) {
      assert.ok(
        !wrkRes.rawText.includes(term),
        `Public Worker response ${url} leaked internal governance term: ${term}`
      );
    }
  }
});

test('4B7-4. Lightweight Official Source Monitoring — Conditional HTTP, Fingerprinting, Deduplication, SSRF Guard, Backoff & Zero Mutations', async () => {
  // 1. SSRF / unsafe URL validation
  assert.equal(isSafeOfficialMonitorUrl('https://register.fca.org.uk/s/firm?id=590299'), true);
  assert.equal(isSafeOfficialMonitorUrl('http://register.fca.org.uk/'), false);
  assert.equal(isSafeOfficialMonitorUrl('https://127.0.0.1/admin'), false);
  assert.equal(isSafeOfficialMonitorUrl('https://169.254.169.254/latest/meta-data'), false);
  assert.equal(isSafeOfficialMonitorUrl('https://localhost/internal'), false);
  assert.equal(isSafeOfficialMonitorUrl('https://user:pass@example.com/path'), false);
  assert.equal(isSafeOfficialMonitorUrl('https://example.com:8443/path'), false);

  const vantage = db.prepare("SELECT id FROM brokers WHERE slug = 'vantage-fx'").get() as { id: number };
  const gb = db.prepare("SELECT id FROM jurisdictions WHERE iso2 = 'GB'").get() as { id: number };

  // Insert isolated test evidence records with old verification dates so they sort to the front of the batch:
  // Two records share the exact same URL (tests URL deduplication!)
  const sharedUrl = 'https://official-register.example/vantage-shared';
  const changedUrl = 'https://official-register.example/vantage-changed';
  const unavailableUrl = 'https://official-register.example/vantage-down';
  const redirectSsrfUrl = 'https://official-register.example/redirect-to-loopback';

  const ev1 = Number(
    db
      .prepare(
        `INSERT INTO evidence_records (entity_type, broker_id, jurisdiction_id, source_url, source_organisation, verified_fact, verification_date, evidence_status)
         VALUES ('broker_licence', ?, ?, ?, 'FCA Mock', 'Original fact A', '2024-01-01', 'verified')`
      )
      .run(vantage.id, gb.id, sharedUrl).lastInsertRowid
  );
  const ev2 = Number(
    db
      .prepare(
        `INSERT INTO evidence_records (entity_type, broker_id, jurisdiction_id, source_url, source_organisation, verified_fact, verification_date, evidence_status)
         VALUES ('broker_licence', ?, ?, ?, 'FCA Mock', 'Original fact B (same URL)', '2024-01-02', 'verified')`
      )
      .run(vantage.id, gb.id, sharedUrl).lastInsertRowid
  );
  const ev3 = Number(
    db
      .prepare(
        `INSERT INTO evidence_records (entity_type, broker_id, jurisdiction_id, source_url, source_organisation, verified_fact, verification_date, evidence_status)
         VALUES ('broker_licence', ?, ?, ?, 'ASIC Mock', 'Original licence active', '2024-01-03', 'verified')`
      )
      .run(vantage.id, gb.id, changedUrl).lastInsertRowid
  );
  const ev4 = Number(
    db
      .prepare(
        `INSERT INTO evidence_records (entity_type, broker_id, jurisdiction_id, source_url, source_organisation, verified_fact, verification_date, evidence_status)
         VALUES ('broker_licence', ?, ?, ?, 'VFSC Mock', 'Original VFSC register entry', '2024-01-04', 'verified')`
      )
      .run(vantage.id, gb.id, unavailableUrl).lastInsertRowid
  );
  const ev5 = Number(
    db
      .prepare(
        `INSERT INTO evidence_records (entity_type, broker_id, jurisdiction_id, source_url, source_organisation, verified_fact, verification_date, evidence_status)
         VALUES ('broker_licence', ?, ?, ?, 'Redirect Mock', 'Original redirect entry', '2024-01-05', 'verified')`
      )
      .run(vantage.id, gb.id, redirectSsrfUrl).lastInsertRowid
  );

  let changedBodyVersion = 1;
  const fetchCalls: Array<{ url: string; ifNoneMatch: string | null }> = [];
  const mockFetch: typeof fetch = async (input, init) => {
    const url = String(input);
    const hdrs = new Headers(init?.headers || {});
    const inm = hdrs.get('If-None-Match');
    fetchCalls.push({ url, ifNoneMatch: inm });

    if (url === sharedUrl) {
      if (inm === '"etag-shared-v1"') {
        return new Response(null, { status: 304, headers: { ETag: '"etag-shared-v1"' } });
      }
      return new Response('<html><body><h1>FCA Register</h1><p>Authorised firm 590299</p></body></html>', {
        status: 200,
        headers: { ETag: '"etag-shared-v1"', 'Last-Modified': 'Wed, 01 Apr 2026 00:00:00 GMT' },
      });
    }
    if (url === changedUrl) {
      const body =
        changedBodyVersion === 1
          ? '<html><body><p>ASIC AFSL 428901 Active</p></body></html>'
          : '<html><body><p>ASIC AFSL 428901 VARIED CONDITIONS NOTICE</p></body></html>';
      return new Response(body, { status: 200 });
    }
    if (url === unavailableUrl) {
      return new Response('Service Unavailable', { status: 503 });
    }
    if (url === redirectSsrfUrl) {
      return new Response(null, {
        status: 302,
        headers: { Location: 'http://127.0.0.1/secret-metadata' },
      });
    }
    return new Response('OK', { status: 200 });
  };

  const asyncDb = createSqliteAsyncAdapter(db);

  // Run 1 (baseline fingerprint & ETag capture; batchSize cap = 4 distinct URLs)
  const run1 = await runEvidenceFreshnessMonitoring(asyncDb, {
    triggerType: 'manual',
    batchSize: 4,
    fetchImpl: mockFetch,
    nowDate: '2026-04-20',
  });
  assert.equal(run1.skipped, false);
  assert.equal(run1.sourcesChecked, 4, 'Must respect batchSize cap of 4 distinct URLs');
  // sharedUrl was referenced by 2 evidence records (ev1 & ev2) but must only be fetched ONCE!
  assert.equal(
    fetchCalls.filter((c) => c.url === sharedUrl).length,
    1,
    'Duplicate URL across evidence records must be deduplicated to 1 HTTP request'
  );
  // Unavailable + unsafe redirect URLs flagged unavailable with backoff
  assert.equal(run1.sourcesUnavailable, 2);

  // Run 2: change content on changedUrl; advance last_checked_at past the 7d high-risk monitoring target
  // while keeping unavailableUrl inside its retry backoff window!
  db.prepare(
    `UPDATE source_monitor_state
     SET last_checked_at = datetime('now', '-8 days'),
         next_check_after = datetime('now', '-1 day')
     WHERE source_url IN (?, ?)`
  ).run(sharedUrl, changedUrl);
  changedBodyVersion = 2;
  fetchCalls.length = 0;
  const run2 = await runEvidenceFreshnessMonitoring(asyncDb, {
    triggerType: 'manual',
    batchSize: 4,
    fetchImpl: mockFetch,
    nowDate: '2026-04-20',
  });
  assert.equal(
    fetchCalls.find((c) => c.url === sharedUrl)?.ifNoneMatch,
    '"etag-shared-v1"',
    'Must send conditional If-None-Match header on subsequent check'
  );
  assert.equal(run2.potentialChangesDetected, 1, 'Expected normalized content fingerprint change detection');
  assert.equal(
    fetchCalls.filter((c) => c.url === unavailableUrl).length,
    0,
    'Unavailable source in retry backoff window must be skipped'
  );

  // Scheduled cadence gate: second scheduled run within 24h must skip cleanly without fetching
  const scheduledRun1 = await runEvidenceFreshnessMonitoring(asyncDb, {
    triggerType: 'scheduled',
    enforceDailyCadence: true,
    skipNetworkFetch: true,
    nowDate: '2026-04-20',
  });
  assert.equal(scheduledRun1.skipped, false);

  const scheduledRun2 = await runEvidenceFreshnessMonitoring(asyncDb, {
    triggerType: 'scheduled',
    enforceDailyCadence: true,
    skipNetworkFetch: true,
    nowDate: '2026-04-20',
  });
  assert.equal(scheduledRun2.skipped, true);

  // CRITICAL INVARIANT: Monitoring MUST NOT mutate authoritative evidence_records or verification_date!
  const checkEvs = db
    .prepare('SELECT id, verified_fact, verification_date, evidence_status FROM evidence_records WHERE id IN (?, ?, ?, ?, ?)')
    .all(ev1, ev2, ev3, ev4, ev5) as Array<{
    id: number;
    verified_fact: string;
    verification_date: string;
    evidence_status: string;
  }>;
  assert.equal(checkEvs.find((e) => e.id === ev1)?.verification_date, '2024-01-01');
  assert.equal(checkEvs.find((e) => e.id === ev3)?.verified_fact, 'Original licence active');
  assert.equal(checkEvs.find((e) => e.id === ev3)?.verification_date, '2024-01-03');
  assert.equal(checkEvs.find((e) => e.id === ev4)?.evidence_status, 'verified');

  // Verify a deduplicated review task was created for changedUrl
  const tasksForChanged = db
    .prepare(
      `SELECT * FROM evidence_review_tasks
       WHERE evidence_record_id = ? AND task_origin = 'source_change'`
    )
    .all(ev3) as any[];
  assert.equal(tasksForChanged.length, 1);
  assert.equal(tasksForChanged[0].event_type, 'official_source_material_change');
});

test('4B7-5. Event-Driven Priority Reviews & Enhanced Evidence Queue Real Database-Derived Counts', async () => {
  const vantage = db.prepare("SELECT id FROM brokers WHERE slug = 'vantage-fx'").get() as { id: number };
  const gb = db.prepare("SELECT id FROM jurisdictions WHERE iso2 = 'GB'").get() as { id: number };

  const taskRes = await reqJson('POST', '/api/admin/governance/tasks', {
    headers: authHeader(),
    body: {
      brokerId: vantage.id,
      jurisdictionId: gb.id,
      eventType: 'regulatory_warning',
      priority: 'critical',
      title: 'Verify FCA public register perimeter notice for Vantage UK',
      summary: 'Regulatory warning check triggered by compliance review.',
      officialSourceUrl: 'https://register.fca.org.uk/s/firm?id=590299',
    },
  });
  assert.equal(taskRes.status, 201);
  assert.equal(taskRes.data.task.priority, 'critical');

  const queueRes = await reqJson('GET', '/api/admin/governance/evidence-queue', {
    headers: authHeader(),
  });
  assert.equal(queueRes.status, 200);
  assert.ok(queueRes.data.summary.criticalTasksCount >= 1);
  assert.ok(queueRes.data.summary.researchTasksAwaitingCompletionCount >= 1);

  const realEvidenceTotal = (db.prepare('SELECT COUNT(*) as c FROM evidence_records').get() as { c: number }).c;
  assert.equal(queueRes.data.summary.totalEvidence, realEvidenceTotal);
  assert.equal(
    queueRes.data.summary.currentEvidenceCount +
      queueRes.data.summary.reviewsApproachingCount +
      queueRes.data.summary.overdueReviewsCount +
      queueRes.data.evidence.filter((e: any) => e.freshnessStatus === 'unverified').length,
    realEvidenceTotal,
    'Freshness bucket counts must sum exactly to total authoritative evidence records'
  );
});

test('4B7-6. Vantage Markets End-to-End Acceptance Scenario — Visibility, Unknown Permissions, Granular Proposal & Selective Apply', async () => {
  const vantage = db.prepare("SELECT id FROM brokers WHERE slug = 'vantage-fx'").get() as { id: number };
  const ng = db.prepare("SELECT id FROM jurisdictions WHERE iso2 = 'NG'").get() as { id: number };
  const za = db.prepare("SELECT id FROM jurisdictions WHERE iso2 = 'ZA'").get() as { id: number };
  assert.ok(vantage && ng && za);

  // Set up Vantage's real-world state strictly in this isolated :memory: test DB via the real owner API:
  // Individual applicant, Affiliate ID 20894002, approved partnership, CPA by Country, saved unpublished URL (enabled: false)
  const saveVantageLink = await reqJson(
    'PUT',
    `/api/admin/partnerships/brokers/${vantage.id}/affiliate-link`,
    {
      headers: authHeader(),
      body: {
        applicantType: 'individual',
        approvalStatus: 'approved',
        referralUrl: 'https://vigco.co/vantage-saved-unpublished',
        enabled: false,
        externalAffiliateId: '20894002',
        restrictionsNote: 'CPA by Country recorded; country-specific promotional permissions awaiting clarification.',
      },
    }
  );
  assert.equal(saveVantageLink.status, 200);
  const vantageLinkRow = db
    .prepare('SELECT id FROM referral_links WHERE broker_id = ? LIMIT 1')
    .get(vantage.id) as { id: number };
  assert.ok(vantageLinkRow?.id);
  const vantageLinkId = vantageLinkRow.id;

  // Ensure partnership record reflects individual applicant, Affiliate ID 20894002, approved, CPA by Country
  const existingRel = db
    .prepare('SELECT id FROM broker_partnerships WHERE broker_id = ? LIMIT 1')
    .get(vantage.id) as { id: number } | undefined;
  if (existingRel) {
    db.prepare(
      `UPDATE broker_partnerships
       SET applicant_type = 'individual', external_affiliate_id = '20894002',
           lifecycle_state = 'partnership_approved', commercial_model = 'cpa',
           notes = 'CPA by Country recorded; country-specific promotional permissions awaiting clarification.'
       WHERE id = ?`
    ).run(existingRel.id);
  } else {
    db.prepare(
      `INSERT INTO broker_partnerships (broker_id, relationship_name, applicant_type, applicant_identity, provenance, lifecycle_state, external_affiliate_id, commercial_model, notes)
       VALUES (?, 'Vantage Individual Affiliate', 'individual', 'Owner Individual', 'ymg_application', 'partnership_approved', '20894002', 'cpa', 'CPA by Country recorded; country-specific promotional permissions awaiting clarification.')`
    ).run(vantage.id);
  }

  // Ensure an existing Vantage evidence record to test observation-date revalidation
  const vantageEv = db
    .prepare('SELECT id, verification_date FROM evidence_records WHERE broker_id = ? LIMIT 1')
    .get(vantage.id) as { id: number; verification_date: string };
  assert.ok(vantageEv?.id);

  // Step 1: Inspect Vantage Markets Jurisdiction Eligibility Tab
  const vantageMatrix = await reqJson(
    'GET',
    `/api/admin/partnerships/brokers/${vantage.id}/jurisdictions`,
    { headers: authHeader() }
  );
  assert.equal(vantageMatrix.status, 200);
  assert.equal(vantageMatrix.data.broker.hasActiveAffiliateLink, false);
  assert.equal(vantageMatrix.data.broker.hasSavedUnpublishedLink, true);
  assert.equal(vantageMatrix.data.broker.partnershipSummary.externalAffiliateId, '20894002');
  assert.equal(vantageMatrix.data.broker.partnershipSummary.applicantType, 'individual');

  // Every jurisdiction must suppress referral while Vantage link is saved but unpublished, with a clear reason!
  assert.equal(vantageMatrix.data.summary.referralAvailableCount, 0);
  const ngRowBefore = vantageMatrix.data.rows.find((r: any) => r.jurisdictionId === ng.id);
  assert.ok(ngRowBefore);
  assert.equal(ngRowBefore.effectiveReferralAvailability, 'suppressed');
  assert.equal(
    ngRowBefore.affiliatePromotionStatus,
    'unknown',
    'Unconfirmed affiliate promotional permissions must explicitly remain Unknown/Not Confirmed'
  );
  assert.ok(!ngRowBefore.cpaTierSummary);

  // Step 2: Create a multi-change Vantage proposal mixing research updates, routine revalidation, AND commercial activation
  const propRes = await reqJson('POST', '/api/admin/governance/proposals', {
    headers: authHeader(),
    body: {
      brokerId: vantage.id,
      title: 'Vantage Markets Jurisdiction & Revalidation Batch (Test)',
      summary: 'Includes Nigeria eligibility update, South Africa affiliate permission update, evidence revalidation, and separate commercial activation proposal.',
      changes: [
        {
          changeUid: 'VTG-NG-ELIG',
          brokerId: vantage.id,
          jurisdictionId: ng.id,
          targetTable: 'broker_jurisdiction_eligibility',
          targetField: '__jurisdiction_upsert__',
          proposedValue: {
            eligibility_status: 'verified_available',
            affiliate_promotion_status: 'unknown',
            explanation: 'Verified Vantage International onboarding for Nigeria residents; affiliate promotion remains pending confirmation.',
            last_verified_at: '2026-06-15',
          },
          supportingEvidence: 'Verified directly from Vantage International client onboarding terms on 2026-06-15.',
          officialSourceUrl: 'https://www.vantagemarkets.com/legal-documents/',
          observationDate: '2026-06-15',
          reason: 'Clarify Nigeria client onboarding status while keeping affiliate promotional permission Unknown.',
          riskClassification: 'medium',
        },
        {
          changeUid: 'VTG-ZA-AFF',
          brokerId: vantage.id,
          jurisdictionId: za.id,
          targetTable: 'broker_jurisdiction_eligibility',
          targetField: '__jurisdiction_upsert__',
          proposedValue: {
            eligibility_status: 'verified_available',
            affiliate_promotion_status: 'permitted',
            cpa_tier_summary: 'Tier 2 CPA (unconfirmed test proposal)',
            explanation: 'Proposed ZA affiliate update to be rejected in test.',
          },
          supportingEvidence: 'Unconfirmed partner portal note requiring formal written email confirmation.',
          officialSourceUrl: 'https://www.vantagepartners.com/',
          observationDate: '2026-06-15',
          reason: 'Should be rejected until written affiliate manager confirmation arrives.',
          riskClassification: 'high',
        },
        {
          changeUid: 'VTG-EV-REVAL',
          brokerId: vantage.id,
          targetTable: 'evidence_records',
          targetRecordId: vantageEv.id,
          targetField: '__revalidation__',
          proposedValue: { revalidated: true },
          supportingEvidence: 'Re-checked official Vantage regulatory register entry; all details unchanged.',
          officialSourceUrl: 'https://register.fca.org.uk/s/firm?id=590299',
          observationDate: '2026-06-15',
          reason: 'Routine freshness revalidation preserving factual content.',
          riskClassification: 'low',
        },
        {
          changeUid: 'VTG-COMM-ACT',
          brokerId: vantage.id,
          targetTable: 'referral_links',
          targetRecordId: vantageLinkId,
          targetField: '__commercial_activation__',
          proposedValue: { link_enabled: 1 },
          supportingEvidence: 'Saved Vantage link waiting on country-specific CPA clarity.',
          officialSourceUrl: 'https://www.vantagepartners.com/',
          observationDate: '2026-06-15',
          reason: 'Commercial activation candidate — must stay separate and deferred.',
          isCommercialChange: true,
          riskClassification: 'critical',
        },
      ],
    },
  });
  assert.equal(propRes.status, 201);
  const proposalId = propRes.data.proposal.id;
  assert.equal(propRes.data.proposal.changes.length, 4);

  // Step 3: Attempting to include the commercial activation in a general research batch MUST FAIL (403)
  const mixedBatchRes = await reqJson('POST', `/api/admin/governance/proposals/${proposalId}/decisions`, {
    headers: authHeader(),
    body: {
      action: 'approve',
      mode: 'research_batch',
      changeUids: ['VTG-NG-ELIG', 'VTG-EV-REVAL', 'VTG-COMM-ACT'],
    },
  });
  assert.equal(mixedBatchRes.status, 403);
  assert.equal(mixedBatchRes.data.code, 'COMMERCIAL_SEPARATION_REQUIRED');

  // Step 4: Selectively approve ONLY Nigeria eligibility + evidence revalidation; reject ZA; defer commercial activation
  const approveResearch = await reqJson('POST', `/api/admin/governance/proposals/${proposalId}/decisions`, {
    headers: authHeader(),
    body: {
      action: 'approve',
      mode: 'research_batch',
      changeUids: ['VTG-NG-ELIG', 'VTG-EV-REVAL'],
      notes: 'Approved verified Nigeria onboarding & routine revalidation.',
    },
  });
  assert.equal(approveResearch.status, 200);

  const rejectZa = await reqJson('POST', `/api/admin/governance/proposals/${proposalId}/decisions`, {
    headers: authHeader(),
    body: {
      action: 'reject',
      mode: 'individual',
      changeUids: ['VTG-ZA-AFF'],
      notes: 'Rejected pending written affiliate confirmation.',
    },
  });
  assert.equal(rejectZa.status, 200);

  const deferComm = await reqJson('POST', `/api/admin/governance/proposals/${proposalId}/decisions`, {
    headers: authHeader(),
    body: {
      action: 'defer',
      mode: 'individual',
      changeUids: ['VTG-COMM-ACT'],
      notes: 'Deferred — Vantage link remains saved but unpublished.',
    },
  });
  assert.equal(deferComm.status, 200);

  // Step 5: Explicit Apply Approved Changes
  const applyRes = await reqJson('POST', `/api/admin/governance/proposals/${proposalId}/apply`, {
    headers: authHeader(),
    body: {},
  });
  assert.equal(applyRes.status, 200);
  assert.equal(applyRes.data.appliedCount, 2);
  assert.equal(applyRes.data.conflictCount, 0);
  assert.equal(applyRes.data.failedCount, 0);
  assert.ok(applyRes.data.results.every((r: any) => r.outcome === 'applied' && r.verified === true));

  // Verify live DB & Admin/Public reflection:
  // 1. Nigeria eligibility updated in Admin Portal AND Public API immediately
  const vantageMatrixAfter = await reqJson(
    'GET',
    `/api/admin/partnerships/brokers/${vantage.id}/jurisdictions?q=Nigeria`,
    { headers: authHeader() }
  );
  assert.equal(vantageMatrixAfter.status, 200);
  assert.equal(vantageMatrixAfter.data.rows[0].clientEligibilityStatus, 'verified_available');
  assert.equal(vantageMatrixAfter.data.rows[0].affiliatePromotionStatus, 'unknown');
  assert.equal(vantageMatrixAfter.data.rows[0].effectiveReferralAvailability, 'suppressed');

  const pubVantageNg = await reqJson('GET', '/api/public/brokers/vantage-fx?country=NG');
  assert.equal(pubVantageNg.status, 200);
  assert.equal(pubVantageNg.data.referral.commercialEligible, false);

  // 2. Evidence revalidation stored the EXACT observationDate ('2026-06-15'), not today's date
  const evAfter = db
    .prepare('SELECT verification_date FROM evidence_records WHERE id = ?')
    .get(vantageEv.id) as { verification_date: string };
  assert.equal(evAfter.verification_date, '2026-06-15');

  // 3. Vantage affiliate link STILL UNPUBLISHED (link_enabled = 0)!
  const linkAfter = db
    .prepare('SELECT link_enabled FROM referral_links WHERE id = ?')
    .get(vantageLinkId) as { link_enabled: number };
  assert.equal(linkAfter.link_enabled, 0, 'Deferred Vantage commercial activation must NEVER enable the link');

  // 4. Rejected ZA affiliate update was NOT applied
  const zaRowAfter = db
    .prepare(
      'SELECT affiliate_promotion_status, cpa_tier_summary FROM broker_jurisdiction_eligibility WHERE broker_id = ? AND jurisdiction_id = ?'
    )
    .get(vantage.id, za.id) as { affiliate_promotion_status?: string; cpa_tier_summary?: string } | undefined;
  assert.notEqual(zaRowAfter?.cpa_tier_summary, 'Tier 2 CPA (unconfirmed test proposal)');
});

test('4B7-7. Governance Safeguards — Payload-Hash Invalidation, Atomic Dependencies, Indirect Commercial Disclosure, Optimistic Concurrency, Idempotency & Immutable Audit', async () => {
  const ic = db.prepare("SELECT id FROM brokers WHERE slug = 'ic-markets'").get() as { id: number };
  const au = db.prepare("SELECT id FROM jurisdictions WHERE iso2 = 'AU'").get() as { id: number };
  const bjeAu = db
    .prepare(
      'SELECT id, explanation, eligibility_status FROM broker_jurisdiction_eligibility WHERE broker_id = ? AND jurisdiction_id = ? LIMIT 1'
    )
    .get(ic.id, au.id) as { id: number; explanation: string; eligibility_status: string };
  assert.ok(bjeAu?.id);

  // 1. Payload-hash binding: editing an approved change invalidates approval
  const p1 = await reqJson('POST', '/api/admin/governance/proposals', {
    headers: authHeader(),
    body: {
      brokerId: ic.id,
      title: 'Payload-Hash & Concurrency Test',
      changes: [
        {
          changeUid: 'SAFE-EDIT-1',
          brokerId: ic.id,
          jurisdictionId: au.id,
          targetTable: 'broker_jurisdiction_eligibility',
          targetRecordId: bjeAu.id,
          targetField: 'explanation',
          proposedValue: 'Initial verified AU explanation.',
          supportingEvidence: 'ASIC register confirmed.',
          observationDate: '2026-06-01',
          reason: 'Test edit invalidation.',
        },
      ],
    },
  });
  assert.equal(p1.status, 201);
  const p1Id = p1.data.proposal.id;

  const approve1 = await reqJson('POST', `/api/admin/governance/proposals/${p1Id}/decisions`, {
    headers: authHeader(),
    body: { action: 'approve', mode: 'individual', changeUids: ['SAFE-EDIT-1'] },
  });
  assert.equal(approve1.status, 200);
  assert.equal(approve1.data.changes[0].approval_state, 'approved');

  const edit1 = await reqJson(
    'PATCH',
    `/api/admin/governance/proposals/${p1Id}/changes/SAFE-EDIT-1`,
    {
      headers: authHeader(),
      body: { proposedValue: 'Modified AU explanation after approval.' },
    }
  );
  assert.equal(edit1.status, 200);
  assert.equal(
    edit1.data.change.approval_state,
    'awaiting_owner_approval',
    'Editing an approved change must invalidate approval and require renewed owner approval'
  );

  // Re-approve, then mutate live record out-of-band to trigger optimistic concurrency conflict (409)!
  await reqJson('POST', `/api/admin/governance/proposals/${p1Id}/decisions`, {
    headers: authHeader(),
    body: { action: 'approve', mode: 'individual', changeUids: ['SAFE-EDIT-1'] },
  });
  db.prepare("UPDATE broker_jurisdiction_eligibility SET explanation = 'Newer live admin edit' WHERE id = ?").run(
    bjeAu.id
  );

  const conflictApply = await reqJson('POST', `/api/admin/governance/proposals/${p1Id}/apply`, {
    headers: authHeader(),
    body: {},
  });
  assert.equal(conflictApply.status, 409);
  assert.equal(conflictApply.data.conflictCount, 1);
  assert.equal(conflictApply.data.appliedCount, 0);

  // Live value must remain preserved!
  const preservedLive = db
    .prepare('SELECT explanation FROM broker_jurisdiction_eligibility WHERE id = ?')
    .get(bjeAu.id) as { explanation: string };
  assert.equal(preservedLive.explanation, 'Newer live admin edit');

  // 2. Atomic dependency group & depends_on enforcement
  const pDep = await reqJson('POST', '/api/admin/governance/proposals', {
    headers: authHeader(),
    body: {
      brokerId: ic.id,
      title: 'Atomic Dependency Group Test',
      changes: [
        {
          changeUid: 'DEP-A',
          brokerId: ic.id,
          jurisdictionId: au.id,
          targetTable: 'broker_jurisdiction_eligibility',
          targetRecordId: bjeAu.id,
          targetField: 'cpa_tier_summary',
          proposedValue: 'Tier 1 AU CPA',
          supportingEvidence: 'Partner portal schedule.',
          observationDate: '2026-06-10',
          reason: 'Part A of atomic group.',
          dependencyGroupKey: 'AU_PACK',
          dependencyExplanation: 'CPA tier and restriction note must be applied together.',
        },
        {
          changeUid: 'DEP-B',
          brokerId: ic.id,
          jurisdictionId: au.id,
          targetTable: 'broker_jurisdiction_eligibility',
          targetRecordId: bjeAu.id,
          targetField: 'commercial_restrictions_note',
          proposedValue: 'Standard ASIC disclosure required.',
          supportingEvidence: 'Partner portal schedule.',
          observationDate: '2026-06-10',
          reason: 'Part B of atomic group.',
          dependencyGroupKey: 'AU_PACK',
          dependsOnChangeUids: ['DEP-A'],
        },
      ],
    },
  });
  assert.equal(pDep.status, 201);
  const pDepId = pDep.data.proposal.id;

  // Approve ONLY DEP-A and try to apply -> MUST FAIL with 409 DEPENDENCY_GROUP_INCOMPLETE
  await reqJson('POST', `/api/admin/governance/proposals/${pDepId}/decisions`, {
    headers: authHeader(),
    body: { action: 'approve', mode: 'individual', changeUids: ['DEP-A'] },
  });
  const blockedDepApply = await reqJson('POST', `/api/admin/governance/proposals/${pDepId}/apply`, {
    headers: authHeader(),
    body: {},
  });
  assert.equal(blockedDepApply.status, 409);
  assert.equal(blockedDepApply.data.code, 'ATOMIC_DEPENDENCY_GROUP_INCOMPLETE');

  // Approve DEP-B as well -> now apply succeeds atomically!
  await reqJson('POST', `/api/admin/governance/proposals/${pDepId}/decisions`, {
    headers: authHeader(),
    body: { action: 'approve', mode: 'individual', changeUids: ['DEP-B'] },
  });
  const okDepApply = await reqJson('POST', `/api/admin/governance/proposals/${pDepId}/apply`, {
    headers: authHeader(),
    body: {},
  });
  assert.equal(okDepApply.status, 200);
  assert.equal(okDepApply.data.appliedCount, 2);

  // Idempotent retry: re-applying the same changeUids safely returns already_applied without double-mutating
  const retryApply = await reqJson('POST', `/api/admin/governance/proposals/${pDepId}/apply`, {
    headers: authHeader(),
    body: { changeUids: ['DEP-A', 'DEP-B'] },
  });
  assert.equal(retryApply.status, 200);
  assert.equal(retryApply.data.appliedCount, 0);
  assert.equal(retryApply.data.alreadyAppliedCount, 2);

  // 3. Indirect commercial impact disclosure & acknowledgement:
  // Changing an active affiliate broker's AU jurisdiction from eligible -> restricted indirectly suppresses public referrals!
  const pInd = await reqJson('POST', '/api/admin/governance/proposals', {
    headers: authHeader(),
    body: {
      brokerId: ic.id,
      title: 'Indirect Commercial Impact Test',
      changes: [
        {
          changeUid: 'IND-RESTRICT-AU',
          brokerId: ic.id,
          jurisdictionId: au.id,
          targetTable: 'broker_jurisdiction_eligibility',
          targetRecordId: bjeAu.id,
          targetField: 'affiliate_promotion_status',
          proposedValue: 'restricted',
          supportingEvidence: 'Simulated regulatory promotion restriction notice.',
          observationDate: '2026-06-12',
          reason: 'Verify indirect commercial referral suppression disclosure.',
        },
      ],
    },
  });
  assert.equal(pInd.status, 201);
  const pIndId = pInd.data.proposal.id;

  // Without commercialImpactAcknowledged: true -> MUST FAIL with 422 INDIRECT_COMMERCIAL_IMPACT_ACK_REQUIRED
  const unackApprove = await reqJson('POST', `/api/admin/governance/proposals/${pIndId}/decisions`, {
    headers: authHeader(),
    body: { action: 'approve', mode: 'individual', changeUids: ['IND-RESTRICT-AU'] },
  });
  assert.equal(unackApprove.status, 422);
  assert.equal(unackApprove.data.code, 'INDIRECT_COMMERCIAL_IMPACT_ACK_REQUIRED');

  // With commercialImpactAcknowledged: true -> approval succeeds
  const ackApprove = await reqJson('POST', `/api/admin/governance/proposals/${pIndId}/decisions`, {
    headers: authHeader(),
    body: {
      action: 'approve',
      mode: 'individual',
      changeUids: ['IND-RESTRICT-AU'],
      commercialImpactAcknowledged: true,
    },
  });
  assert.equal(ackApprove.status, 200);

  // 4. Separate explicit commercial authorisation requires commercialAuthorisationConfirmed: true
  const icLink = db
    .prepare('SELECT id FROM referral_links WHERE broker_id = ? LIMIT 1')
    .get(ic.id) as { id: number };
  const pComm = await reqJson('POST', '/api/admin/governance/proposals', {
    headers: authHeader(),
    body: {
      brokerId: ic.id,
      title: 'Explicit Commercial Deactivation Test',
      changes: [
        {
          changeUid: 'COMM-ONLY-1',
          brokerId: ic.id,
          targetTable: 'referral_links',
          targetRecordId: icLink.id,
          targetField: '__commercial_deactivation__',
          proposedValue: { link_enabled: 0 },
          supportingEvidence: 'Owner-requested pause.',
          observationDate: '2026-06-12',
          reason: 'Test explicit commercial authorisation guard.',
          isCommercialChange: true,
        },
      ],
    },
  });
  assert.equal(pComm.status, 201);
  const pCommId = pComm.data.proposal.id;

  const missingExplicitConfirm = await reqJson(
    'POST',
    `/api/admin/governance/proposals/${pCommId}/decisions`,
    {
      headers: authHeader(),
      body: { action: 'approve', mode: 'commercial_explicit', changeUids: ['COMM-ONLY-1'] },
    }
  );
  assert.equal(missingExplicitConfirm.status, 403);
  assert.equal(missingExplicitConfirm.data.code, 'EXPLICIT_COMMERCIAL_AUTH_REQUIRED');

  // 5. Immutable individual change-level audit history captured every event
  const auditRes = await reqJson('GET', `/api/admin/governance/audit?brokerId=${ic.id}`, {
    headers: authHeader(),
  });
  assert.equal(auditRes.status, 200);
  const actions = new Set(auditRes.data.logs.map((l: any) => l.action));
  assert.ok(actions.has('proposal_change_created'));
  assert.ok(actions.has('approved'));
  assert.ok(actions.has('modified_reapproval_required'));
  assert.ok(actions.has('conflict_detected'));
  assert.ok(actions.has('applied'));
});

test('4B7-8. Authentication, RBAC, Cloudflare Worker/D1 Parity, Scheduled Cron & D1 Migration 0007 Verification', async () => {
  const vantage = db.prepare("SELECT id FROM brokers WHERE slug = 'vantage-fx'").get() as { id: number };

  // 1. Unauthenticated access must fail with 401 on both Express and Worker
  const exp401 = await reqJson('GET', '/api/admin/governance/evidence-queue');
  assert.equal(exp401.status, 401);
  const wrk401 = await workerJson('GET', '/api/admin/governance/evidence-queue');
  assert.equal(wrk401.status, 401);

  // 2. Non-owner (researcher) cannot update review policies or approve/apply authoritative changes (403)
  const resPolicy403 = await reqJson(
    'PUT',
    '/api/admin/governance/policies/corporate_info_headquarters',
    {
      headers: authHeader(researcherToken),
      body: { review_interval_days: 120 },
    }
  );
  assert.equal(resPolicy403.status, 403);

  const wrkPolicy403 = await workerJson(
    'PUT',
    '/api/admin/governance/policies/corporate_info_headquarters',
    {
      headers: authHeader(researcherToken),
      body: { review_interval_days: 120 },
    }
  );
  assert.equal(wrkPolicy403.status, 403);

  const propByResearcher = await reqJson('POST', '/api/admin/governance/proposals', {
    headers: authHeader(researcherToken),
    body: {
      brokerId: vantage.id,
      title: 'Researcher Proposal (Cannot Self-Approve)',
      changes: [
        {
          changeUid: 'RES-PROP-1',
          brokerId: vantage.id,
          targetTable: 'brokers',
          targetRecordId: vantage.id,
          targetField: 'headquarters',
          proposedValue: 'Sydney, Australia (Test)',
          supportingEvidence: 'Official corporate about page.',
          observationDate: '2026-06-15',
          reason: 'Verify researcher cannot self-approve.',
        },
      ],
    },
  });
  assert.equal(propByResearcher.status, 201);
  const resPropId = propByResearcher.data.proposal.id;

  const selfApprove403 = await reqJson(
    'POST',
    `/api/admin/governance/proposals/${resPropId}/decisions`,
    {
      headers: authHeader(researcherToken),
      body: { action: 'approve', mode: 'individual', changeUids: ['RES-PROP-1'] },
    }
  );
  assert.equal(selfApprove403.status, 403);

  const selfApply403 = await reqJson(
    'POST',
    `/api/admin/governance/proposals/${resPropId}/apply`,
    {
      headers: authHeader(researcherToken),
      body: {},
    }
  );
  assert.equal(selfApply403.status, 403);

  // 3. Express & Cloudflare Worker 1:1 parity on governance endpoints
  const [expMatrix, wrkMatrix] = await Promise.all([
    reqJson('GET', `/api/admin/partnerships/brokers/${vantage.id}/jurisdictions`, {
      headers: authHeader(),
    }),
    workerJson('GET', `/api/admin/partnerships/brokers/${vantage.id}/jurisdictions`, {
      headers: authHeader(),
    }),
  ]);
  assert.equal(expMatrix.status, 200);
  assert.equal(wrkMatrix.status, 200);
  assert.deepEqual(wrkMatrix.data.summary, expMatrix.data.summary);

  const [expQueue, wrkQueue] = await Promise.all([
    reqJson('GET', '/api/admin/governance/evidence-queue', { headers: authHeader() }),
    workerJson('GET', '/api/admin/governance/evidence-queue', { headers: authHeader() }),
  ]);
  assert.equal(expQueue.status, 200);
  assert.equal(wrkQueue.status, 200);
  assert.deepEqual(wrkQueue.data.summary, expQueue.data.summary);

  // 4. Worker scheduled() runs cleanly alongside affiliate reporting sync without error
  let scheduledWaitPromise: Promise<unknown> | null = null;
  await worker.scheduled(
    { cron: '0 */6 * * *', scheduledTime: Date.now() },
    workerEnv,
    {
      waitUntil(p: Promise<unknown>) {
        scheduledWaitPromise = p;
      },
    }
  );
  if (scheduledWaitPromise) {
    await scheduledWaitPromise;
  }

  // 5. Additive D1 migration 0007 file exists, is purely additive, and executes cleanly on a pre-0007 schema
  const migrationPath = path.resolve(
    process.cwd(),
    'cloudflare/d1/0007_phase4b7_freshness_governance.sql'
  );
  assert.ok(fs.existsSync(migrationPath), 'Expected cloudflare/d1/0007_phase4b7_freshness_governance.sql');
  const migrationSql = fs.readFileSync(migrationPath, 'utf8');
  assert.ok(!/\bDROP\s+TABLE\b/i.test(migrationSql), 'Migration 0007 must be strictly additive (no DROP TABLE)');
  assert.ok(!/\bDELETE\s+FROM\b/i.test(migrationSql), 'Migration 0007 must not delete existing rows');
  assert.ok(
    !/verification_date\s*=\s*'2026-12-07'/i.test(migrationSql),
    'Migration 0007 must never reset verification dates'
  );

  // Apply 0007 against a fresh minimal pre-0007 SQLite DB to verify syntax & seed integrity
  const pre0007 = new Database(':memory:');
  pre0007.exec(`
    CREATE TABLE brokers (id INTEGER PRIMARY KEY);
    CREATE TABLE jurisdictions (id INTEGER PRIMARY KEY);
    CREATE TABLE evidence_records (id INTEGER PRIMARY KEY);
    CREATE TABLE broker_jurisdiction_eligibility (
      id INTEGER PRIMARY KEY,
      broker_id INTEGER NOT NULL,
      jurisdiction_id INTEGER NOT NULL,
      commercial_promotion_permitted INTEGER NOT NULL DEFAULT 0,
      last_verified_at TEXT
    );
    INSERT INTO brokers (id) VALUES (1);
    INSERT INTO jurisdictions (id) VALUES (1);
    INSERT INTO broker_jurisdiction_eligibility (id, broker_id, jurisdiction_id, commercial_promotion_permitted, last_verified_at)
    VALUES (1, 1, 1, 1, '2026-01-15');
  `);
  pre0007.exec(migrationSql);

  const policyCount = (
    pre0007.prepare('SELECT COUNT(*) as c FROM evidence_review_policies').get() as { c: number }
  ).c;
  assert.equal(policyCount, 9, 'Migration 0007 must seed all 9 default risk-based review policies');

  const bjeCheck = pre0007
    .prepare('SELECT affiliate_promotion_status, last_verified_at FROM broker_jurisdiction_eligibility WHERE id = 1')
    .get() as { affiliate_promotion_status: string; last_verified_at: string };
  assert.equal(bjeCheck.affiliate_promotion_status, 'permitted');
  assert.equal(bjeCheck.last_verified_at, '2026-01-15', 'Migration 0007 must preserve last_verified_at');
  pre0007.close();
});
