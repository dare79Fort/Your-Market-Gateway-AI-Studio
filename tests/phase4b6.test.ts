import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import Database from 'better-sqlite3';
import { createApp } from '../server.ts';
import worker from '../worker/index.ts';
import type { D1Database, D1PreparedStatement, WorkerEnv } from '../worker/db.ts';
import {
  DEFAULT_DIRECTORY_SORT,
  formatDirectorySortBy,
  getNextDirectoryColumnSort,
  isDefaultDirectorySort,
  parseDirectorySortBy,
  sortPartnershipDirectoryRows,
  type DirectorySortColumn,
} from '../shared/partnerships/sorting.ts';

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
let workerAdminToken: string;
let externalFullToken: string;
let workerEnv: WorkerEnv;

async function reqJson(
  method: string,
  urlPath: string,
  opts?: { body?: unknown; headers?: Record<string, string> }
): Promise<{ status: number; data: any }> {
  const headers: Record<string, string> = { ...(opts?.headers || {}) };
  let bodyStr: string | undefined;
  if (opts?.body !== undefined) {
    bodyStr = JSON.stringify(opts.body);
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(`${baseUrl}${urlPath}`, { method, headers, body: bodyStr });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

async function workerJson(
  method: string,
  urlPath: string,
  opts?: { body?: unknown; headers?: Record<string, string> }
): Promise<{ status: number; data: any }> {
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
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

test.before(async () => {
  process.env.YMG_SESSION_SECRET = 'phase4b6-shared-session-secret';
  process.env.YMG_POSTBACK_ID_HASH_SECRET = 'phase4b6-test-hash-secret';
  process.env.YMG_CELLXPERT_POSTBACK_TOKEN_BLACKBULL = 'phase4b6-test-cellxpert-token';
  const created = createApp(':memory:');
  db = created.db;
  workerEnv = {
    DB: createMockD1(db),
    YMG_SESSION_SECRET: 'phase4b6-shared-session-secret',
    YMG_ADMIN_BOOTSTRAP_SECRET: 'phase4b6-bootstrap-secret',
    YMG_POSTBACK_ID_HASH_SECRET: 'phase4b6-test-hash-secret',
    YMG_CELLXPERT_POSTBACK_TOKEN_BLACKBULL: 'phase4b6-test-cellxpert-token',
  };
  server = http.createServer(created.app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address() as { port: number };
  baseUrl = `http://127.0.0.1:${addr.port}`;

  // Bootstrap super admin via Worker with shared YMG_SESSION_SECRET so the session token works across both Express & Worker
  const workerBoot = await workerJson('POST', '/api/admin/auth/bootstrap', {
    body: {
      email: 'owner@yourmarketgateway.com',
      displayName: 'YMG Owner',
      password: 'Phase4B6-StrongPassword!',
      bootstrapSecret: 'phase4b6-bootstrap-secret',
    },
  });
  assert.equal(workerBoot.status, 201);
  workerAdminToken = workerBoot.data.token;
  adminToken = workerBoot.data.token;

  const tokRes = await reqJson('POST', '/api/admin/integrations/assistant-tokens', {
    headers: { Authorization: `Bearer ${adminToken}` },
    body: {
      name: 'Phase 4B.6 External Assistant',
      scopes: ['partnerships:read', 'partnerships:write', 'partnerships:draft_links'],
    },
  });
  assert.equal(tokRes.status, 201);
  externalFullToken = tokRes.data.token;
});

test.after(() => {
  delete process.env.YMG_SESSION_SECRET;
  delete process.env.YMG_POSTBACK_ID_HASH_SECRET;
  delete process.env.YMG_CELLXPERT_POSTBACK_TOKEN_BLACKBULL;
  server?.close();
  db?.close();
});

test('4B6-1. Directory sorting helper: all 7 columns asc/desc, numeric priority, meaningful statuses & reset', () => {
  const sample = [
    {
      broker_name: 'Zeta FX',
      programme_name: 'Zeta Partners',
      priority_score: 9,
      corporate_eligibility_status: 'restricted' as const,
      individual_eligibility_status: 'confirmed_accepted' as const,
      network_name: 'impact.com',
      tracking_platform_name: '',
      active_referral_link_count: 0,
      preserved_existing_link: false,
      lifecycle_state: 'application_submitted' as const,
      simple_status: 'submitted' as const,
    },
    {
      broker_name: 'Alpha Markets',
      programme_name: 'Alpha Partners',
      priority_score: 100,
      corporate_eligibility_status: 'confirmed_accepted' as const,
      individual_eligibility_status: 'confirmed_unavailable' as const,
      network_name: null,
      tracking_platform_name: 'Cellxpert',
      active_referral_link_count: 1,
      preserved_existing_link: false,
      lifecycle_state: 'partnership_active' as const,
      simple_status: 'active' as const,
    },
    {
      broker_name: 'Beta Capital',
      programme_name: 'Beta IB',
      priority_score: 10,
      corporate_eligibility_status: 'accepted_with_conditions' as const,
      individual_eligibility_status: 'direct_confirmation_required' as const,
      network_name: null,
      tracking_platform_name: '',
      active_referral_link_count: 0,
      preserved_existing_link: true,
      lifecycle_state: 'existing_partnership_identified' as const,
      simple_status: 'active' as const,
    },
    {
      broker_name: 'Gamma Trade',
      programme_name: 'Gamma Affiliates',
      priority_score: 2,
      corporate_eligibility_status: 'confirmed_unavailable' as const,
      individual_eligibility_status: 'accepted_with_conditions' as const,
      network_name: 'Awin',
      tracking_platform_name: '',
      active_referral_link_count: 0,
      preserved_existing_link: false,
      lifecycle_state: 'partnership_suspended' as const,
      simple_status: 'suspended' as const,
    },
  ];

  // Strict numeric priority sort (2 < 9 < 10 < 100, NOT alphabetical "10" < "100" < "2" < "9")
  const prioAsc = sortPartnershipDirectoryRows(sample, { column: 'priority', direction: 'asc' });
  assert.deepEqual(prioAsc.map((r) => r.priority_score), [2, 9, 10, 100]);
  const prioDesc = sortPartnershipDirectoryRows(sample, { column: 'priority', direction: 'desc' });
  assert.deepEqual(prioDesc.map((r) => r.priority_score), [100, 10, 9, 2]);

  // Broker & Programme
  const brokerAsc = sortPartnershipDirectoryRows(sample, 'name_asc');
  assert.deepEqual(brokerAsc.map((r) => r.broker_name), ['Alpha Markets', 'Beta Capital', 'Gamma Trade', 'Zeta FX']);
  const brokerDesc = sortPartnershipDirectoryRows(sample, 'name_desc');
  assert.deepEqual(brokerDesc.map((r) => r.broker_name), ['Zeta FX', 'Gamma Trade', 'Beta Capital', 'Alpha Markets']);

  // Corporate Eligibility (meaningful order: confirmed_accepted -> accepted_with_conditions -> restricted -> confirmed_unavailable)
  const corpAsc = sortPartnershipDirectoryRows(sample, 'corporate_eligibility_asc');
  assert.deepEqual(
    corpAsc.map((r) => r.corporate_eligibility_status),
    ['confirmed_accepted', 'accepted_with_conditions', 'restricted', 'confirmed_unavailable']
  );
  const corpDesc = sortPartnershipDirectoryRows(sample, 'corporate_eligibility_desc');
  assert.deepEqual(
    corpDesc.map((r) => r.corporate_eligibility_status),
    ['confirmed_unavailable', 'restricted', 'accepted_with_conditions', 'confirmed_accepted']
  );

  // Individual Eligibility
  const indAsc = sortPartnershipDirectoryRows(sample, 'individual_eligibility_asc');
  assert.deepEqual(
    indAsc.map((r) => r.individual_eligibility_status),
    ['confirmed_accepted', 'accepted_with_conditions', 'direct_confirmation_required', 'confirmed_unavailable']
  );

  // Network / Registration Route (Awin < Direct < Direct (Cellxpert) < impact.com)
  const netAsc = sortPartnershipDirectoryRows(sample, 'network_asc');
  assert.deepEqual(netAsc.map((r) => r.broker_name), ['Gamma Trade', 'Beta Capital', 'Alpha Markets', 'Zeta FX']);
  const netDesc = sortPartnershipDirectoryRows(sample, 'network_desc');
  assert.deepEqual(netDesc.map((r) => r.broker_name), ['Zeta FX', 'Alpha Markets', 'Beta Capital', 'Gamma Trade']);

  // Affiliate Link Status (live -> preserved -> suspended -> none)
  const linkAsc = sortPartnershipDirectoryRows(sample, 'link_status_asc');
  assert.deepEqual(linkAsc.map((r) => r.broker_name), ['Alpha Markets', 'Beta Capital', 'Gamma Trade', 'Zeta FX']);
  const linkDesc = sortPartnershipDirectoryRows(sample, 'link_status_desc');
  assert.deepEqual(linkDesc.map((r) => r.broker_name), ['Zeta FX', 'Gamma Trade', 'Beta Capital', 'Alpha Markets']);

  // Partnership Status (active -> submitted -> suspended)
  const statusAsc = sortPartnershipDirectoryRows(sample, 'state_asc');
  assert.deepEqual(statusAsc.map((r) => r.simple_status), ['active', 'active', 'submitted', 'suspended']);
  const statusDesc = sortPartnershipDirectoryRows(sample, 'state_desc');
  assert.deepEqual(statusDesc.map((r) => r.simple_status), ['suspended', 'submitted', 'active', 'active']);

  // Click heading toggle: first click on another column => asc, second click => desc, third => asc
  let spec = { ...DEFAULT_DIRECTORY_SORT };
  assert.equal(isDefaultDirectorySort(spec), true);
  spec = getNextDirectoryColumnSort(spec, 'broker');
  assert.deepEqual(spec, { column: 'broker', direction: 'asc' });
  assert.equal(isDefaultDirectorySort(spec), false);
  spec = getNextDirectoryColumnSort(spec, 'broker');
  assert.deepEqual(spec, { column: 'broker', direction: 'desc' });
  assert.equal(formatDirectorySortBy(spec), 'name_desc');

  // Reset sorting returns default priority_desc
  const resetSpec = parseDirectorySortBy('priority_desc');
  assert.equal(isDefaultDirectorySort(resetSpec), true);
  assert.deepEqual(resetSpec, DEFAULT_DIRECTORY_SORT);
});

test('4B6-2. Express & Cloudflare Worker dashboard endpoints sort full filtered datasets identically across all 7 columns', async () => {
  const sortCases: Array<{ query: string; col: DirectorySortColumn }> = [
    { query: 'sortBy=name_asc', col: 'broker' },
    { query: 'sortBy=name_desc', col: 'broker' },
    { query: 'sortBy=priority_asc', col: 'priority' },
    { query: 'sortBy=priority_desc', col: 'priority' },
    { query: 'sortBy=corporate_eligibility_asc', col: 'corporate_eligibility' },
    { query: 'sortBy=individual_eligibility_desc', col: 'individual_eligibility' },
    { query: 'sortBy=network_asc', col: 'network' },
    { query: 'sortBy=link_status_asc', col: 'link_status' },
    { query: 'sortBy=state_asc', col: 'status' },
    { query: 'sortBy=state_desc', col: 'status' },
  ];

  for (const tc of sortCases) {
    const expRes = await reqJson('GET', `/api/admin/partnerships/dashboard?${tc.query}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const wrkRes = await workerJson('GET', `/api/admin/partnerships/dashboard?${tc.query}`, {
      headers: { Authorization: `Bearer ${workerAdminToken}` },
    });
    assert.equal(expRes.status, 200, `Express failed for ${tc.query}`);
    assert.equal(wrkRes.status, 200, `Worker failed for ${tc.query}`);
    assert.ok(expRes.data.brokers.length > 5);
    assert.deepEqual(
      expRes.data.brokers.map((b: any) => b.broker_slug),
      wrkRes.data.brokers.map((b: any) => b.broker_slug),
      `Express/Worker sort order mismatch for ${tc.query}`
    );
  }

  // Verify numeric priority ordering on real dataset
  const prioAscRes = await reqJson('GET', '/api/admin/partnerships/dashboard?sortBy=priority_asc', {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  const scores = prioAscRes.data.brokers.map((b: any) => Number(b.priority_score));
  for (let i = 1; i < scores.length; i++) {
    assert.ok(scores[i] >= scores[i - 1], `Expected non-decreasing priority_score at index ${i}: ${scores[i - 1]} <= ${scores[i]}`);
  }

  // Verify sorting combined with filter (e.g. corporateEligibility=confirmed_accepted + name_asc vs name_desc)
  const filtAsc = await reqJson(
    'GET',
    '/api/admin/partnerships/dashboard?corporateEligibility=confirmed_accepted&sortBy=name_asc',
    { headers: { Authorization: `Bearer ${adminToken}` } }
  );
  const filtDesc = await reqJson(
    'GET',
    '/api/admin/partnerships/dashboard?corporateEligibility=confirmed_accepted&sortBy=name_desc',
    { headers: { Authorization: `Bearer ${adminToken}` } }
  );
  assert.equal(filtAsc.status, 200);
  assert.equal(filtDesc.status, 200);
  assert.ok(filtAsc.data.brokers.length >= 2);
  assert.equal(filtAsc.data.brokers.length, filtDesc.data.brokers.length);
  assert.deepEqual(
    filtAsc.data.brokers.map((b: any) => b.broker_slug),
    [...filtDesc.data.brokers].reverse().map((b: any) => b.broker_slug)
  );
});

test('4B6-3. Owner affiliate link activation & toggle keeps partnership_approval_status consistent (BlackBull root-cause fix)', async () => {
  const blackbull = db
    .prepare("SELECT id FROM brokers WHERE slug = 'blackbull-markets'")
    .get() as { id: number };
  assert.ok(blackbull);

  // Step 1: Reproduce pre-activation state where external assistant recorded 'under_review'
  const preRes = await reqJson('PATCH', '/api/external/v1/partnerships/blackbull-markets', {
    headers: { Authorization: `Bearer ${externalFullToken}` },
    body: {
      applicant_type: 'individual',
      application_status: 'awaiting_broker_approval',
      partnership_approval_status: 'under_review',
      submission_date: '2026-04-12',
      broker_response_summary: 'Initial application submitted; awaiting approval.',
      outstanding_actions: 'Wait for affiliate approval email from BlackBull.',
    },
  });
  assert.equal(preRes.status, 200);

  const beforeExt = db
    .prepare(
      `SELECT bpa.partnership_approval_status
       FROM broker_partnership_automation_ext bpa
       JOIN broker_partnerships bp ON bp.id = bpa.partnership_id
       WHERE bp.broker_id = ?`
    )
    .get(blackbull.id) as { partnership_approval_status: string };
  assert.equal(beforeExt.partnership_approval_status, 'under_review');

  // Step 2: Owner explicitly saves & publishes approved affiliate link
  const activateRes = await reqJson('PUT', `/api/admin/partnerships/brokers/${blackbull.id}/affiliate-link`, {
    headers: { Authorization: `Bearer ${adminToken}` },
    body: {
      applicantType: 'individual',
      approvalStatus: 'approved',
      referralUrl: 'https://blackbull.com/en/live-account/?cmp=4b6test&refid=43599',
      enabled: true,
      externalAffiliateId: '43599',
      restrictionsNote: 'No US/NZ restricted promotions.',
    },
  });
  assert.equal(activateRes.status, 200);
  assert.equal(activateRes.data.lifecycleState, 'partnership_active');

  // Assert broker_partnership_automation_ext is now CONSISTENT ('approved', NOT stale 'under_review')
  const afterExt = db
    .prepare(
      `SELECT bpa.partnership_approval_status, bpa.application_reference, bp.lifecycle_state
       FROM broker_partnership_automation_ext bpa
       JOIN broker_partnerships bp ON bp.id = bpa.partnership_id
       WHERE bp.broker_id = ?`
    )
    .get(blackbull.id) as {
    partnership_approval_status: string;
    application_reference: string;
    lifecycle_state: string;
  };
  assert.equal(afterExt.lifecycle_state, 'partnership_active');
  assert.equal(afterExt.partnership_approval_status, 'approved');
  assert.equal(afterExt.application_reference, '43599');

  // Verify dossier returns consistent adminRecord on both Express and Worker
  const expDossier = await reqJson('GET', `/api/admin/partnerships/brokers/${blackbull.id}`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  const wrkDossier = await workerJson('GET', `/api/admin/partnerships/brokers/${blackbull.id}`, {
    headers: { Authorization: `Bearer ${workerAdminToken}` },
  });
  assert.equal(expDossier.status, 200);
  assert.equal(wrkDossier.status, 200);
  assert.equal(expDossier.data.adminRecord.partnership_approval_status, 'approved');
  assert.equal(wrkDossier.data.adminRecord.partnership_approval_status, 'approved');

  // Step 3: Toggle suspend via Worker -> approval status syncs to 'suspended'; toggle back -> 'approved'
  const suspRes = await workerJson('POST', `/api/admin/partnerships/brokers/${blackbull.id}/affiliate-link/toggle`, {
    headers: { Authorization: `Bearer ${workerAdminToken}` },
    body: { enabled: false, reason: 'Temporary verification check' },
  });
  assert.equal(suspRes.status, 200);
  const suspendedExt = db
    .prepare(
      `SELECT bpa.partnership_approval_status
       FROM broker_partnership_automation_ext bpa
       JOIN broker_partnerships bp ON bp.id = bpa.partnership_id
       WHERE bp.broker_id = ?`
    )
    .get(blackbull.id) as { partnership_approval_status: string };
  assert.equal(suspendedExt.partnership_approval_status, 'suspended');

  const reactivateRes = await workerJson('POST', `/api/admin/partnerships/brokers/${blackbull.id}/affiliate-link/toggle`, {
    headers: { Authorization: `Bearer ${workerAdminToken}` },
    body: { enabled: true, reason: 'Reactivated after verification' },
  });
  assert.equal(reactivateRes.status, 200);
  const reactivatedExt = db
    .prepare(
      `SELECT bpa.partnership_approval_status
       FROM broker_partnership_automation_ext bpa
       JOIN broker_partnerships bp ON bp.id = bpa.partnership_id
       WHERE bp.broker_id = ?`
    )
    .get(blackbull.id) as { partnership_approval_status: string };
  assert.equal(reactivatedExt.partnership_approval_status, 'approved');
});

test('4B6-4. Safe administrative updates on active partnership (Admin Portal & External Assistant) preserve active lifecycle & live links', async () => {
  const blackbull = db
    .prepare("SELECT id FROM brokers WHERE slug = 'blackbull-markets'")
    .get() as { id: number };

  const linkBefore = db
    .prepare('SELECT id, destination_url, link_enabled, compliance_approved FROM referral_links WHERE broker_id = ?')
    .all(blackbull.id) as Array<{ id: number; destination_url: string; link_enabled: number; compliance_approved: number }>;
  assert.equal(linkBefore.length, 1);
  assert.equal(linkBefore[0].link_enabled, 1);

  // 1. Authorised Admin Portal update via PATCH /admin-record (Express)
  const adminPatchRes = await reqJson('PATCH', `/api/admin/partnerships/brokers/${blackbull.id}/admin-record`, {
    headers: { Authorization: `Bearer ${adminToken}` },
    body: {
      partnership_approval_status: 'approved',
      verification_status: 'fully_verified',
      application_reference: '43599',
      manager_name: 'Sam Patel',
      manager_email: 'affiliates@blackbull.com',
      manager_contact_notes: 'Cellxpert affiliate manager, NZST hours',
      broker_response_summary: 'Partnership approved; Affiliate ID 43599 live on Cellxpert portal with CPA + 10% sub-affiliate plan.',
      outstanding_actions: 'Confirm settlement currency and Cellxpert IP allowlist.',
      contractual_requirements: 'Disclose affiliate relationship and regional leverage restrictions.',
      follow_up_date: '2026-05-01',
      notes: 'Active Cellxpert partner record cleaned up cleanly.',
    },
  });
  assert.equal(adminPatchRes.status, 200);
  assert.equal(adminPatchRes.data.lifecycleState, 'partnership_active');
  assert.equal(adminPatchRes.data.activeStatusPreserved, true);
  assert.equal(adminPatchRes.data.adminRecord.manager_name, 'Sam Patel');
  assert.equal(adminPatchRes.data.adminRecord.partnership_approval_status, 'approved');

  // Verify attempting to set non-approved status on active partnership via /admin-record is rejected (400)
  const invalidAdminPatch = await workerJson('PATCH', `/api/admin/partnerships/brokers/${blackbull.id}/admin-record`, {
    headers: { Authorization: `Bearer ${workerAdminToken}` },
    body: { partnership_approval_status: 'suspended' },
  });
  assert.equal(invalidAdminPatch.status, 400);

  // 2. Authorised External Assistant API administrative update on active partnership (Worker)
  const extUpdateRes = await workerJson('PATCH', '/api/external/v1/partnerships/blackbull-markets', {
    headers: { Authorization: `Bearer ${externalFullToken}` },
    body: {
      partnership_approval_status: 'approved',
      verification_status: 'fully_verified',
      broker_response_summary: 'Follow-up email sent regarding settlement currency and Cellxpert postback IPs.',
      outstanding_actions: '',
      follow_up_date: '2026-05-10',
      manager_contact_notes: 'Confirmed primary email affiliates@blackbull.com',
      notes: 'Administrative correspondence synced via External Assistant.',
    },
  });
  assert.equal(extUpdateRes.status, 200);
  assert.equal(extUpdateRes.data.application_status, 'partnership_active');

  // Verify active lifecycle was NOT downgraded to partnership_approved, stale outstanding_actions cleared, and live link untouched
  const bpAfter = db
    .prepare('SELECT lifecycle_state, follow_up_date, notes FROM broker_partnerships WHERE broker_id = ?')
    .get(blackbull.id) as { lifecycle_state: string; follow_up_date: string; notes: string };
  const intelAfter = db
    .prepare('SELECT lifecycle_state, recommended_next_action, follow_up_date FROM broker_affiliate_intelligence WHERE broker_id = ?')
    .get(blackbull.id) as { lifecycle_state: string; recommended_next_action: string; follow_up_date: string };
  const extAfter = db
    .prepare(
      `SELECT bpa.partnership_approval_status, bpa.broker_response_summary, bpa.outstanding_actions
       FROM broker_partnership_automation_ext bpa
       JOIN broker_partnerships bp ON bp.id = bpa.partnership_id
       WHERE bp.broker_id = ?`
    )
    .get(blackbull.id) as {
    partnership_approval_status: string;
    broker_response_summary: string;
    outstanding_actions: string;
  };
  const linkAfter = db
    .prepare('SELECT id, destination_url, link_enabled, compliance_approved FROM referral_links WHERE broker_id = ?')
    .all(blackbull.id) as Array<{ id: number; destination_url: string; link_enabled: number; compliance_approved: number }>;

  assert.equal(bpAfter.lifecycle_state, 'partnership_active');
  assert.equal(intelAfter.lifecycle_state, 'partnership_active');
  assert.equal(intelAfter.recommended_next_action, '');
  assert.equal(intelAfter.follow_up_date, '2026-05-10');
  assert.equal(extAfter.partnership_approval_status, 'approved');
  assert.equal(extAfter.outstanding_actions, '');
  assert.ok(extAfter.broker_response_summary.includes('settlement currency'));
  assert.deepEqual(linkAfter, linkBefore);
});

test('4B6-5. External Assistant API blocks link modification, lifecycle changes, and commercial control changes on active partnerships', async () => {
  const prohibitedPayloads = [
    {
      label: 'replace/add tracking link on active partner',
      body: { draft_tracking_link: { destination_url: 'https://evil-replacement.example.com/ref' } },
    },
    {
      label: 'suspend active partner via application_status',
      body: { application_status: 'partnership_suspended' },
    },
    {
      label: 'terminate active partner via application_status',
      body: { application_status: 'partnership_terminated' },
    },
    {
      label: 'downgrade active partner to partnership_approved',
      body: { application_status: 'partnership_approved' },
    },
    {
      label: 'set partnership_approval_status to under_review on active partner',
      body: { partnership_approval_status: 'under_review' },
    },
    {
      label: 'set partnership_approval_status to suspended on active partner',
      body: { partnership_approval_status: 'suspended' },
    },
    {
      label: 'toggle owner_activation_authorised to false',
      body: { owner_activation_authorised: false },
    },
    {
      label: 'toggle owner_activation_authorised to true',
      body: { owner_activation_authorised: true },
    },
  ];

  for (const tc of prohibitedPayloads) {
    const expRes = await reqJson('PATCH', '/api/external/v1/partnerships/blackbull-markets', {
      headers: { Authorization: `Bearer ${externalFullToken}` },
      body: tc.body,
    });
    const wrkRes = await workerJson('PATCH', '/api/external/v1/partnerships/blackbull-markets', {
      headers: { Authorization: `Bearer ${externalFullToken}` },
      body: tc.body,
    });
    assert.equal(expRes.status, 403, `Express should reject (${tc.label})`);
    assert.equal(wrkRes.status, 403, `Worker should reject (${tc.label})`);
  }

  // Also verify preserved active partner (IC Markets) blocks draft link replacement via External Assistant API
  const icAttempt = await reqJson('PATCH', '/api/external/v1/partnerships/ic-markets', {
    headers: { Authorization: `Bearer ${externalFullToken}` },
    body: { draft_tracking_link: { destination_url: 'https://ic.com/?camp=99999' } },
  });
  assert.equal(icAttempt.status, 403);
});

test('4B6-6. Preserves existing affiliate links (IC Markets, Blueberry Markets, Tickmill, BlackBull) & Phase 4B.5 Cellxpert postbacks', async () => {
  const brokers = db
    .prepare(
      `SELECT slug, official_website FROM brokers
       WHERE slug IN ('ic-markets', 'blueberry-markets', 'tickmill')`
    )
    .all() as Array<{ slug: string; official_website: string }>;
  const map = new Map(brokers.map((b) => [b.slug, b.official_website]));
  assert.equal(map.get('ic-markets'), 'https://ic.com/?camp=26058');
  assert.equal(map.get('blueberry-markets'), 'https://portal.blueberrymarkets.com/rc/6gklvo990h');
  assert.equal(map.get('tickmill'), 'https://www.tickmill.com');
  const tmManaged = db
    .prepare(
      `SELECT rl.destination_url FROM referral_links rl
       JOIN brokers b ON b.id = rl.broker_id WHERE b.slug = 'tickmill' LIMIT 1`
    )
    .get() as { destination_url: string } | undefined;
  assert.equal(tmManaged?.destination_url, 'https://go.tickmill.com/visit/?bta=37570&brand=tickmill');

  // Verify BlackBull Cellxpert postback still functions seamlessly on both Express & Worker
  const pbUrl =
    '/api/integrations/postbacks/cellxpert/blackbull-markets?token=phase4b6-test-cellxpert-token&aid=43599&event=lead&afp=ymg_4b6&leadid=L4B6-1&trackingcode=tc4b6&isocountry=GB';
  const pbRes = await reqJson('GET', pbUrl);
  assert.equal(pbRes.status, 200);
  assert.equal(pbRes.data.ok, true);
  assert.equal(pbRes.data.event, 'lead');
  assert.equal(pbRes.data.disposition, 'lead_audit_only');

  const pbWorkerRes = await workerJson(
    'GET',
    '/api/integrations/postbacks/cellxpert/blackbull-markets?token=phase4b6-test-cellxpert-token&aid=43599&event=lead&afp=ymg_4b6&leadid=L4B6-2&trackingcode=tc4b6&isocountry=GB'
  );
  assert.equal(pbWorkerRes.status, 200);
  assert.equal(pbWorkerRes.data.ok, true);
  assert.equal(pbWorkerRes.data.event, 'lead');
});
