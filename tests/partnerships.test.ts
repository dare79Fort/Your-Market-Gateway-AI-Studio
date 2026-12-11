import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import express from 'express';
import Database from 'better-sqlite3';
import { initDatabase } from '../server/db/schema.ts';
import { seedDatabaseIfEmpty } from '../server/db/seed.ts';
import { createPublicRouter } from '../server/routes/publicRoutes.ts';
import { createAdminRouter } from '../server/routes/adminRoutes.ts';
import worker from '../worker/index.ts';
import type { D1Database, D1PreparedStatement, WorkerEnv } from '../worker/db.ts';
import {
  detectForbiddenSensitiveData,
  escapeSafeCsvCell,
  validateLifecycleTransition,
} from '../shared/partnerships/engine.ts';

let server: http.Server;
let baseUrl: string;
let db: Database.Database;
let superAdminToken: string;
let researcherToken: string;
let editorToken: string;

async function reqJson(
  urlPath: string,
  options: { method?: string; body?: unknown; token?: string; redirect?: RequestRedirect } = {}
): Promise<{ status: number; data: any; headers: Headers; rawText: string }> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    redirect: options.redirect,
  });
  const rawText = await res.text();
  let data: any = null;
  try {
    data = JSON.parse(rawText);
  } catch {
    data = rawText;
  }
  return { status: res.status, data, headers: res.headers, rawText };
}

function createMockD1(sqlite: Database.Database): D1Database {
  function makeStmt(query: string, boundParams: unknown[] = []): D1PreparedStatement {
    return {
      bind(...values: unknown[]) {
        for (const v of values) {
          if (v === undefined) throw new TypeError('D1_TYPE_ERROR: Type undefined not supported');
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
        return { success: true, meta: { changes: info.changes, last_row_id: Number(info.lastInsertRowid) } };
      },
    };
  }
  return {
    prepare(query: string) {
      return makeStmt(query);
    },
    async batch<T = unknown>(statements: D1PreparedStatement[]): Promise<T[]> {
      const out: T[] = [];
      for (const s of statements) out.push((await s.run()) as T);
      return out;
    },
  };
}

test.before(async () => {
  db = initDatabase(':memory:');
  seedDatabaseIfEmpty(db);

  const app = express();
  app.use(express.json({ limit: '2mb' }));
  app.use(createPublicRouter(db));
  app.use(createAdminRouter(db));

  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (addr && typeof addr === 'object') {
        baseUrl = `http://127.0.0.1:${addr.port}`;
      }
      resolve();
    });
  });

  // Bootstrap initial super admin (dev-only isolated in-memory fixture)
  const boot = await reqJson('/api/admin/auth/bootstrap', {
    method: 'POST',
    body: {
      email: 'owner-test@yourmarketgateway.com',
      displayName: 'Test Owner',
      password: 'TestStrongPassword!2026',
    },
  });
  assert.equal(boot.status, 201);
  superAdminToken = boot.data.token;

  // Create researcher and editor test accounts for RBAC verification
  await reqJson('/api/admin/users', {
    method: 'POST',
    token: superAdminToken,
    body: {
      email: 'researcher-test@yourmarketgateway.com',
      displayName: 'Test Researcher',
      role: 'researcher',
      password: 'ResearcherPassword!2026',
    },
  });
  await reqJson('/api/admin/users', {
    method: 'POST',
    token: superAdminToken,
    body: {
      email: 'editor-test@yourmarketgateway.com',
      displayName: 'Test Editor',
      role: 'editor',
      password: 'EditorPassword!2026',
    },
  });

  const resLogin = await reqJson('/api/admin/auth/login', {
    method: 'POST',
    body: { email: 'researcher-test@yourmarketgateway.com', password: 'ResearcherPassword!2026' },
  });
  researcherToken = resLogin.data.token;

  const edLogin = await reqJson('/api/admin/auth/login', {
    method: 'POST',
    body: { email: 'editor-test@yourmarketgateway.com', password: 'EditorPassword!2026' },
  });
  editorToken = edLogin.data.token;
});

test.after(async () => {
  if (server) {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
  if (db) db.close();
});

test('1. Auth & RBAC: unauthenticated requests blocked (401) and editor role denied (403)', async () => {
  const unauth = await reqJson('/api/admin/partnerships/dashboard');
  assert.equal(unauth.status, 401);

  const editorDenied = await reqJson('/api/admin/partnerships/dashboard', { token: editorToken });
  assert.equal(editorDenied.status, 403);

  const researcherAllowedRead = await reqJson('/api/admin/partnerships/dashboard', { token: researcherToken });
  assert.equal(researcherAllowedRead.status, 200);
  assert.equal(researcherAllowedRead.headers.get('cache-control'), 'no-store, private');

  // Researcher cannot export partnership data (commercial/compliance/super_admin only)
  const researcherDeniedExport = await reqJson('/api/admin/partnerships/export?format=json', { token: researcherToken });
  assert.equal(researcherDeniedExport.status, 403);

  // Researcher cannot access private owner/corporate partner profiles
  const researcherDeniedProfiles = await reqJson('/api/admin/partnerships/profiles', { token: researcherToken });
  assert.equal(researcherDeniedProfiles.status, 403);

  // Researcher viewing a broker dossier receives no application package and redacted private affiliate IDs/terms
  const icRow = researcherAllowedRead.data.brokers.find((b: any) => b.broker_slug === 'ic-markets');
  const researcherDossier = await reqJson(`/api/admin/partnerships/brokers/${icRow.broker_id}`, { token: researcherToken });
  assert.equal(researcherDossier.status, 200);
  assert.equal(researcherDossier.data.applicationPackage, null);
  assert.equal(researcherDossier.data.relationships[0].external_affiliate_id, '');
  assert.equal(researcherDossier.data.relationships[0].negotiated_terms_summary, '[Restricted to Commercial / Compliance / Super Admin]');
  assert.equal(JSON.stringify(researcherDossier.data.relationships).includes('camp=26058'), false);
});

test('2. Public endpoints expose zero private partnership data and keep commercial disabled', async () => {
  const stats = await reqJson('/api/public/stats');
  assert.equal(stats.status, 200);
  assert.equal(stats.data.brokersPublished, 95);
  assert.equal(stats.data.globalCommercialActive, false);
  assert.equal(JSON.stringify(stats.data).includes('broker_affiliate_intelligence'), false);

  const brokerDetail = await reqJson('/api/public/brokers/ic-markets');
  assert.equal(brokerDetail.status, 200);
  assert.equal(JSON.stringify(brokerDetail.data).includes('owner_supplied'), false);
  assert.equal(JSON.stringify(brokerDetail.data).includes('priority_score'), false);
  assert.equal(JSON.stringify(brokerDetail.data).includes('enquiryEmailDraft'), false);
});

test('3. Dynamic broker universe coverage: all 95 published brokers have affiliate intelligence & metrics are live', async () => {
  const res = await reqJson('/api/admin/partnerships/dashboard', { token: superAdminToken });
  assert.equal(res.status, 200);
  assert.equal(res.data.globalCommercialActive, false);
  assert.equal(res.data.metrics.totalBrokersInUniverse, 95);
  assert.equal(res.data.metrics.brokersResearched, 95);
  assert.equal(res.data.metrics.brokersResearchPending, 0);
  assert.equal(res.data.metrics.existingPartnershipsCount, 3);
  assert.equal(res.data.metrics.commercialActivationAuthorised, 0);
  assert.equal(res.data.metrics.initialResearchCompleted, 95);
  assert.equal(res.data.metrics.confirmedProgrammes, 88);
  assert.equal(res.data.metrics.programmeAvailabilityVerified, 92);
  assert.equal(res.data.metrics.verifiedOfficialRecords, 64);
  assert.equal(res.data.metrics.partialOfficialRecords, 25);
  assert.equal(res.data.metrics.applicationReady, 19);
  assert.equal(res.data.metrics.directConfirmationRequired, 69);
  assert.equal(res.data.metrics.noSuitableProgramme, 4);
  assert.ok(res.data.metrics.sharedNetworkConsolidatedBrokers >= 4);
  assert.equal(res.data.brokers.length, 95);
});

test('4. Existing owner-supplied partnerships preserved with owner_supplied provenance & duplicate registration blocked', async () => {
  const dash = await reqJson('/api/admin/partnerships/dashboard?existingOnly=true', { token: superAdminToken });
  assert.equal(dash.status, 200);
  const slugs = dash.data.brokers.map((b: any) => b.broker_slug).sort();
  assert.deepEqual(slugs, ['blueberry-markets', 'ic-markets', 'tickmill']);

  const tickmillRow = dash.data.brokers.find((b: any) => b.broker_slug === 'tickmill');
  const dossier = await reqJson(`/api/admin/partnerships/brokers/${tickmillRow.broker_id}`, { token: superAdminToken });
  assert.equal(dossier.status, 200);
  assert.equal(dossier.data.relationships.length, 1);
  assert.equal(dossier.data.relationships[0].provenance, 'owner_supplied');
  assert.equal(dossier.data.relationships[0].external_affiliate_id, '37570');
  assert.equal(dossier.data.relationships[0].owner_activation_authorised, 0);
  assert.equal(dossier.data.applicationPackage.duplicateRegistrationBlocked, true);
  assert.equal(dossier.data.applicationPackage.enquiryEmailDraft.purpose, 'existing_account_extension');

  // Attempt duplicate registration without explicit separate arrangement flag -> 409 Conflict
  const dup = await reqJson('/api/admin/partnerships/relationships', {
    method: 'POST',
    token: superAdminToken,
    body: {
      broker_id: tickmillRow.broker_id,
      relationship_name: 'Duplicate Tickmill Account',
      applicant_type: 'corporate',
      applicant_identity: 'Topquest Limited',
      provenance: 'ymg_application',
      is_existing_relationship: false,
    },
  });
  assert.equal(dup.status, 409);
  assert.match(dup.data.error, /Duplicate registration blocked/i);

  // Explicit separate arrangement succeeds cleanly alongside existing relationship
  const sep = await reqJson('/api/admin/partnerships/relationships', {
    method: 'POST',
    token: superAdminToken,
    body: {
      broker_id: tickmillRow.broker_id,
      relationship_name: 'Tickmill Corporate Coexistence Enquiry',
      applicant_type: 'corporate',
      applicant_identity: 'Topquest Limited',
      provenance: 'ymg_application',
      is_existing_relationship: false,
      allowSeparateArrangement: true,
    },
  });
  assert.equal(sep.status, 201);
});

test('5. Reusable partner profiles enforce sensitive-data minimisation guard & track missing fields', async () => {
  const list = await reqJson('/api/admin/partnerships/profiles', { token: superAdminToken });
  assert.equal(list.status, 200);
  const corp = list.data.profiles.find((p: any) => p.profile_type === 'corporate');
  assert.ok(corp);
  assert.equal(corp.is_preferred, 1);
  assert.equal(corp.company_registration_number, ''); // Never fabricated
  assert.ok(corp.computedMissingFields.length >= 4);

  // Sensitive data rejection (IBAN / card / password / sort code)
  const forbiddenFindings = detectForbiddenSensitiveData({
    registered_address: 'GB29NWBK60161331926819',
    completeness_notes: 'password: SuperSecret123',
  });
  assert.ok(forbiddenFindings.length >= 2);

  const rejected = await reqJson('/api/admin/partnerships/profiles', {
    method: 'PUT',
    token: superAdminToken,
    body: {
      id: corp.id,
      registered_address: 'Sort code 12-34-56 London',
    },
  });
  assert.equal(rejected.status, 400);
  assert.match(rejected.data.error, /prohibited/i);

  // Clean business metadata update succeeds
  const clean = await reqJson('/api/admin/partnerships/profiles', {
    method: 'PUT',
    token: superAdminToken,
    body: {
      id: corp.id,
      business_email: 'partnerships@yourmarketgateway.com',
    },
  });
  assert.equal(clean.status, 200);
  assert.equal(clean.data.ok, true);
});

test('6. 27-state lifecycle engine enforces owner confirmation while removing redundant global lock', async () => {
  // Pure unit checks on state machine
  const badJump = validateLifecycleTransition({
    fromState: 'programme_research_pending',
    toState: 'partnership_active',
    ownerConfirmed: true,
    globalCommercialActive: true,
  });
  assert.equal(badJump.allowed, false);

  const missingOwnerConfirm = validateLifecycleTransition({
    fromState: 'owner_review_required',
    toState: 'application_submitted',
    ownerConfirmed: false,
    globalCommercialActive: false,
  });
  assert.equal(missingOwnerConfirm.allowed, false);
  assert.equal(missingOwnerConfirm.requiresOwnerConfirmation, true);

  // Under Owner Directive: explicit owner confirmation activates approved partnership directly without global platform lock
  const directActivate = validateLifecycleTransition({
    fromState: 'partnership_approved',
    toState: 'partnership_active',
    ownerConfirmed: true,
    globalCommercialActive: false,
  });
  assert.equal(directActivate.allowed, true);

  // Activation without explicit owner confirmation is still blocked (no auto-activation)
  const unconfirmedActivate = validateLifecycleTransition({
    fromState: 'partnership_approved',
    toState: 'partnership_active',
    ownerConfirmed: false,
    globalCommercialActive: false,
  });
  assert.equal(unconfirmedActivate.allowed, false);
  assert.equal(unconfirmedActivate.requiresOwnerConfirmation, true);

  // Live API transition test on Pepperstone
  const dash = await reqJson('/api/admin/partnerships/dashboard?q=pepperstone', { token: superAdminToken });
  const pep = dash.data.brokers.find((b: any) => b.broker_slug === 'pepperstone');
  assert.ok(pep);

  // Invalid direct jump to partnership_active rejected
  const apiInvalid = await reqJson(`/api/admin/partnerships/brokers/${pep.broker_id}/transition`, {
    method: 'POST',
    token: superAdminToken,
    body: { toState: 'partnership_active', ownerConfirmed: true },
  });
  assert.equal(apiInvalid.status, 400);

  // Valid step forward succeeds & creates audit event
  const dossier = await reqJson(`/api/admin/partnerships/brokers/${pep.broker_id}`, { token: superAdminToken });
  const nextValid = dossier.data.allowedNextStates.find((s: string) => s === 'application_prepared' || s === 'application_preparation_pending');
  assert.ok(nextValid);

  const apiValid = await reqJson(`/api/admin/partnerships/brokers/${pep.broker_id}/transition`, {
    method: 'POST',
    token: superAdminToken,
    body: { toState: nextValid, notes: 'Prepared corporate application package for review.' },
  });
  assert.equal(apiValid.status, 200);
  assert.equal(apiValid.data.toState, nextValid);
});

test('7. Shared affiliate networks consolidation, batch preparation, unsafe URL rejection & CSV formula neutralization', async () => {
  // Networks
  const netRes = await reqJson('/api/admin/partnerships/networks', { token: superAdminToken });
  assert.equal(netRes.status, 200);
  const impact = netRes.data.networks.find((n: any) => n.slug === 'impact-com');
  assert.ok(impact);
  assert.ok(impact.participating_broker_count >= 4);

  // Unsafe URL rejected on evidence endpoint
  const badEv = await reqJson('/api/admin/partnerships/evidence', {
    method: 'POST',
    token: superAdminToken,
    body: {
      source_url: 'javascript:alert(1)',
      verified_fact: 'Should be rejected immediately',
    },
  });
  assert.equal(badEv.status, 400);

  // Batch preparation for 3 brokers
  const dash = await reqJson('/api/admin/partnerships/dashboard', { token: superAdminToken });
  const ids = dash.data.brokers.slice(0, 3).map((b: any) => b.broker_id);
  const batch = await reqJson('/api/admin/partnerships/batch/prepare', {
    method: 'POST',
    token: superAdminToken,
    body: { brokerIds: ids },
  });
  assert.equal(batch.status, 200);
  assert.equal(batch.data.count, 3);
  assert.ok(batch.data.packages[0].enquiryEmailDraft.subject.length > 10);

  // Formula neutralization check + CSV export
  assert.equal(escapeSafeCsvCell('=CMD("calc")'), `"'=CMD(""calc"")"` );
  const csvRes = await reqJson('/api/admin/partnerships/export?format=csv&scope=intelligence', { token: superAdminToken });
  assert.equal(csvRes.status, 200);
  assert.match(csvRes.rawText, /broker_slug,broker_name/);
});

test('8. Newly created broker is automatically queued for affiliate intelligence discovery', async () => {
  const created = await reqJson('/api/admin/brokers', {
    method: 'POST',
    token: superAdminToken,
    body: {
      name: 'Phase4A AutoQueue Test Broker',
      brand_monogram: 'AQ',
      headquarters: 'London, United Kingdom',
      official_website: 'https://example-broker-test.com',
      overview: 'Synthetic test fixture broker created inside isolated memory database.',
      admission_status: 'research_candidate',
      publication_status: 'published',
    },
  });
  assert.equal(created.status, 201);

  const dossier = await reqJson(`/api/admin/partnerships/brokers/${created.data.id}`, { token: superAdminToken });
  assert.equal(dossier.status, 200);
  assert.equal(dossier.data.intelligence.lifecycle_state, 'programme_research_pending');
  assert.equal(dossier.data.tasks.some((t: any) => t.task_type === 'new_broker_discovery'), true);
});

test('9. Cloudflare Worker + Additive D1 Migration (0001 + 0002 + 0003) parity verification', async () => {
  const sqlite = new Database(':memory:');
  sqlite.pragma('foreign_keys = ON');
  sqlite.exec(fs.readFileSync(path.resolve(process.cwd(), 'cloudflare/d1/0001_schema.sql'), 'utf8'));
  sqlite.exec(fs.readFileSync(path.resolve(process.cwd(), 'cloudflare/d1/0002_seed.sql'), 'utf8'));
  const phase4aSql = fs.readFileSync(path.resolve(process.cwd(), 'cloudflare/d1/0003_phase4a_partnerships.sql'), 'utf8');
  // Execute twice to confirm idempotency
  sqlite.exec(phase4aSql);
  sqlite.exec(phase4aSql);

  const workerEnv: WorkerEnv = {
    DB: createMockD1(sqlite),
    APP_URL: 'https://yourmarketgateway.com',
    YMG_SESSION_SECRET: 'test-session-secret-phase4a-0123456789abcdef',
    YMG_ADMIN_BOOTSTRAP_SECRET: 'test-bootstrap-secret-phase4a-0123456789',
  };

  // Unauthenticated Worker request -> 401
  const unauthRes = await worker.fetch(new Request('https://yourmarketgateway.com/api/admin/partnerships/dashboard'), workerEnv);
  assert.equal(unauthRes.status, 401);

  // Bootstrap admin on Worker
  const bootRes = await worker.fetch(
    new Request('https://yourmarketgateway.com/api/admin/auth/bootstrap', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'worker-admin@yourmarketgateway.com',
        displayName: 'Worker Admin',
        password: 'WorkerStrongPassword!2026',
        bootstrapSecret: workerEnv.YMG_ADMIN_BOOTSTRAP_SECRET,
      }),
    }),
    workerEnv
  );
  assert.equal(bootRes.status, 201);
  const { token } = (await bootRes.json()) as { token: string };

  // Worker dashboard parity
  const dashRes = await worker.fetch(
    new Request('https://yourmarketgateway.com/api/admin/partnerships/dashboard', {
      headers: { Authorization: `Bearer ${token}` },
    }),
    workerEnv
  );
  assert.equal(dashRes.status, 200);
  const dash = (await dashRes.json()) as any;
  assert.equal(dash.globalCommercialActive, false);
  assert.equal(dash.metrics.totalBrokersInUniverse, 95);
  assert.equal(dash.metrics.brokersResearched, 95);
  assert.equal(dash.metrics.existingPartnershipsCount, 3);

  // Worker broker dossier parity
  const icRow = dash.brokers.find((b: any) => b.broker_slug === 'ic-markets');
  const dossierRes = await worker.fetch(
    new Request(`https://yourmarketgateway.com/api/admin/partnerships/brokers/${icRow.broker_id}`, {
      headers: { Authorization: `Bearer ${token}` },
    }),
    workerEnv
  );
  assert.equal(dossierRes.status, 200);
  const dossier = (await dossierRes.json()) as any;
  assert.equal(dossier.applicationPackage.duplicateRegistrationBlocked, true);
  // Verify double-migration preserves owner-entered profile fields and lifecycle progress
  sqlite.prepare("UPDATE partner_profiles SET company_registration_number = 'TEST-99887766' WHERE slug = 'topquest-limited-corporate'").run();
  sqlite.prepare("UPDATE broker_affiliate_intelligence SET lifecycle_state = 'application_prepared' WHERE broker_id = (SELECT id FROM brokers WHERE slug = 'ig')").run();
  sqlite.exec(phase4aSql);
  const preservedProfile = sqlite.prepare("SELECT company_registration_number FROM partner_profiles WHERE slug = 'topquest-limited-corporate'").get() as any;
  const preservedIg = sqlite.prepare("SELECT lifecycle_state FROM broker_affiliate_intelligence WHERE broker_id = (SELECT id FROM brokers WHERE slug = 'ig')").get() as any;
  assert.equal(preservedProfile.company_registration_number, 'TEST-99887766');
  assert.equal(preservedIg.lifecycle_state, 'application_prepared');
  assert.equal((sqlite.prepare('SELECT COUNT(*) c FROM broker_affiliate_intelligence').get() as any).c, 95);

  // Worker researcher RBAC parity: denied /profiles & redacted broker dossier
  await worker.fetch(
    new Request('https://yourmarketgateway.com/api/admin/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        email: 'worker-researcher@yourmarketgateway.com',
        displayName: 'Worker Researcher',
        role: 'researcher',
        password: 'WorkerResearcherPassword!2026',
      }),
    }),
    workerEnv
  );
  const wResLogin = await worker.fetch(
    new Request('https://yourmarketgateway.com/api/admin/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'worker-researcher@yourmarketgateway.com',
        password: 'WorkerResearcherPassword!2026',
      }),
    }),
    workerEnv
  );
  const { token: wResearcherToken } = (await wResLogin.json()) as { token: string };
  const wProfilesDenied = await worker.fetch(
    new Request('https://yourmarketgateway.com/api/admin/partnerships/profiles', {
      headers: { Authorization: `Bearer ${wResearcherToken}` },
    }),
    workerEnv
  );
  assert.equal(wProfilesDenied.status, 403);
  const wRedactedDossierRes = await worker.fetch(
    new Request(`https://yourmarketgateway.com/api/admin/partnerships/brokers/${icRow.broker_id}`, {
      headers: { Authorization: `Bearer ${wResearcherToken}` },
    }),
    workerEnv
  );
  assert.equal(wRedactedDossierRes.status, 200);
  const wRedactedDossier = (await wRedactedDossierRes.json()) as any;
  assert.equal(wRedactedDossier.applicationPackage, null);
  assert.equal(wRedactedDossier.relationships[0].external_affiliate_id, '');
  assert.equal(wRedactedDossier.relationships[0].negotiated_terms_summary, '[Restricted to Commercial / Compliance / Super Admin]');
  assert.equal(JSON.stringify(wRedactedDossier.relationships).includes('camp=26058'), false);

  // Worker simplified owner-controlled affiliate link workflow parity (on IG broker)
  const igRow = dash.brokers.find((b: any) => b.broker_slug === 'ig');
  assert.ok(igRow);

  // Worker researcher denied PUT affiliate-link (403)
  const wResPutDenied = await worker.fetch(
    new Request(`https://yourmarketgateway.com/api/admin/partnerships/brokers/${igRow.broker_id}/affiliate-link`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${wResearcherToken}` },
      body: JSON.stringify({
        referralUrl: 'https://example-partner.test/ig?ref=worker-test',
        approvalStatus: 'approved',
        applicantType: 'corporate',
        enabled: true,
      }),
    }),
    workerEnv
  );
  assert.equal(wResPutDenied.status, 403);

  // Worker super_admin saves + enables IG affiliate link -> immediate public API & 302 redirect reflection
  const wPutOk = await worker.fetch(
    new Request(`https://yourmarketgateway.com/api/admin/partnerships/brokers/${igRow.broker_id}/affiliate-link`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        referralUrl: 'https://example-partner.test/ig?ref=worker-live-1',
        approvalStatus: 'approved',
        applicantType: 'corporate',
        enabled: true,
        externalAffiliateId: 'TQ-IG-001',
      }),
    }),
    workerEnv
  );
  assert.equal(wPutOk.status, 200);
  const wPutData = (await wPutOk.json()) as any;
  assert.equal(wPutData.affiliateLink.enabled, true);
  assert.ok(wPutData.affiliateLink.referralCode);

  const wPubIg = await worker.fetch(new Request('https://yourmarketgateway.com/api/public/brokers/ig?country=GB'), workerEnv);
  assert.equal(wPubIg.status, 200);
  const wPubIgData = (await wPubIg.json()) as any;
  assert.equal(wPubIgData.referral.commercialEligible, true);
  assert.equal(wPubIgData.referral.referralCode, wPutData.affiliateLink.referralCode);

  const wRedir = await worker.fetch(
    new Request(`https://yourmarketgateway.com/api/referrals/go/${wPutData.affiliateLink.referralCode}`),
    workerEnv
  );
  assert.equal(wRedir.status, 302);
  assert.equal(wRedir.headers.get('location'), 'https://example-partner.test/ig?ref=worker-live-1');

  // Worker 1-click suspend immediately removes live redirect (403)
  const wSuspend = await worker.fetch(
    new Request(`https://yourmarketgateway.com/api/admin/partnerships/brokers/${igRow.broker_id}/affiliate-link/toggle`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ enabled: false }),
    }),
    workerEnv
  );
  assert.equal(wSuspend.status, 200);
  const wRedirAfterSuspend = await worker.fetch(
    new Request(`https://yourmarketgateway.com/api/referrals/go/${wPutData.affiliateLink.referralCode}`),
    workerEnv
  );
  assert.equal(wRedirAfterSuspend.status, 403);

  // Worker clean delete removes synthetic managed link
  const wDel = await worker.fetch(
    new Request(`https://yourmarketgateway.com/api/admin/partnerships/brokers/${igRow.broker_id}/affiliate-link`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    }),
    workerEnv
  );
  assert.equal(wDel.status, 200);

  sqlite.close();
});

test('10. Simplified owner-controlled affiliate link lifecycle (Express): create, live reflection, update, suspend, reactivate, RBAC & preserved links', async () => {
  // 1. Existing IC Markets, Blueberry Markets, and Tickmill affiliate links remain completely untouched
  const pubIc = await reqJson('/api/public/brokers/ic-markets?country=GB');
  const pubBb = await reqJson('/api/public/brokers/blueberry-markets?country=GB');
  const pubTm = await reqJson('/api/public/brokers/tickmill?country=GB');
  assert.equal(pubIc.data.broker.official_website, 'https://ic.com/?camp=26058');
  assert.equal(pubBb.data.broker.official_website, 'https://portal.blueberrymarkets.com/rc/6gklvo990h');
  assert.equal(pubTm.data.broker.official_website, 'https://go.tickmill.com/visit/?bta=37570&brand=tickmill');

  // 2. Pick a published broker with no existing affiliate link (IG)
  const dash = await reqJson('/api/admin/partnerships/dashboard?q=ig', { token: superAdminToken });
  const ig = dash.data.brokers.find((b: any) => b.broker_slug === 'ig');
  assert.ok(ig);
  assert.equal(dash.data.metrics.preservedExistingLinksCount, 3);

  // 3. Unauthorized (401), researcher (403), and editor (403) cannot manage affiliate links
  const unauthPut = await reqJson(`/api/admin/partnerships/brokers/${ig.broker_id}/affiliate-link`, {
    method: 'PUT',
    body: { referralUrl: 'https://example.test/unauth', approvalStatus: 'approved', enabled: true },
  });
  assert.equal(unauthPut.status, 401);

  const researcherPut = await reqJson(`/api/admin/partnerships/brokers/${ig.broker_id}/affiliate-link`, {
    method: 'PUT',
    token: researcherToken,
    body: { referralUrl: 'https://example.test/researcher', approvalStatus: 'approved', enabled: true },
  });
  assert.equal(researcherPut.status, 403);

  const editorPut = await reqJson(`/api/admin/partnerships/brokers/${ig.broker_id}/affiliate-link`, {
    method: 'PUT',
    token: editorToken,
    body: { referralUrl: 'https://example.test/editor', approvalStatus: 'approved', enabled: true },
  });
  assert.equal(editorPut.status, 403);

  // 4. Unsafe URL and enabling unapproved partnership are rejected (400)
  const badUrl = await reqJson(`/api/admin/partnerships/brokers/${ig.broker_id}/affiliate-link`, {
    method: 'PUT',
    token: superAdminToken,
    body: { referralUrl: 'javascript:alert(1)', approvalStatus: 'approved', enabled: true },
  });
  assert.equal(badUrl.status, 400);

  const unapprovedEnable = await reqJson(`/api/admin/partnerships/brokers/${ig.broker_id}/affiliate-link`, {
    method: 'PUT',
    token: superAdminToken,
    body: { referralUrl: 'https://example-partner.test/ig?ref=pending', approvalStatus: 'pending', enabled: true },
  });
  assert.equal(unapprovedEnable.status, 400);

  // 5. Owner saves approved affiliate link and enables it -> live immediately without global switch or rebuild
  const saved = await reqJson(`/api/admin/partnerships/brokers/${ig.broker_id}/affiliate-link`, {
    method: 'PUT',
    token: superAdminToken,
    body: {
      referralUrl: 'https://example-partner.test/ig?ref=ymg-corp-01',
      approvalStatus: 'approved',
      applicantType: 'corporate',
      enabled: true,
      externalAffiliateId: 'TQ-TEST-01',
      restrictionsNote: 'CFD risk warning applies',
    },
  });
  assert.equal(saved.status, 200);
  assert.equal(saved.data.affiliateLink.enabled, true);
  const code = saved.data.affiliateLink.referralCode as string;
  assert.ok(code);

  // Public broker profile & redirect immediately reflect active partner link + disclosure + risk warning
  const pubBefore = await reqJson('/api/public/brokers/ig?country=GB');
  assert.equal(pubBefore.data.referral.commercialEligible, true);
  assert.equal(pubBefore.data.referral.referralCode, code);
  assert.ok(pubBefore.data.referral.disclosure.length > 20);
  assert.ok(pubBefore.data.referral.riskWarning.length > 20);

  const redir1 = await reqJson(`/api/referrals/go/${code}`, { redirect: 'manual' });
  assert.equal(redir1.status, 302);
  assert.equal(redir1.headers.get('location'), 'https://example-partner.test/ig?ref=ymg-corp-01');

  // 6. Owner updates URL -> live redirect immediately reflects updated URL
  const updated = await reqJson(`/api/admin/partnerships/brokers/${ig.broker_id}/affiliate-link`, {
    method: 'PUT',
    token: superAdminToken,
    body: {
      referralUrl: 'https://example-partner.test/ig?ref=ymg-corp-02',
      approvalStatus: 'approved',
      applicantType: 'corporate',
      enabled: true,
    },
  });
  assert.equal(updated.status, 200);
  const redir2 = await reqJson(`/api/referrals/go/${code}`, { redirect: 'manual' });
  assert.equal(redir2.status, 302);
  assert.equal(redir2.headers.get('location'), 'https://example-partner.test/ig?ref=ymg-corp-02');

  // 7. Owner suspends link -> immediately returns 403 & public profile reverts to informational
  const suspended = await reqJson(`/api/admin/partnerships/brokers/${ig.broker_id}/affiliate-link/toggle`, {
    method: 'POST',
    token: superAdminToken,
    body: { enabled: false },
  });
  assert.equal(suspended.status, 200);
  const redirSuspended = await reqJson(`/api/referrals/go/${code}`, { redirect: 'manual' });
  assert.equal(redirSuspended.status, 403);
  const pubSuspended = await reqJson('/api/public/brokers/ig?country=GB');
  assert.equal(pubSuspended.data.referral.commercialEligible, false);

  // 8. Owner reactivates link -> live again immediately
  const reactivated = await reqJson(`/api/admin/partnerships/brokers/${ig.broker_id}/affiliate-link/toggle`, {
    method: 'POST',
    token: superAdminToken,
    body: { enabled: true },
  });
  assert.equal(reactivated.status, 200);
  const redirReactivated = await reqJson(`/api/referrals/go/${code}`, { redirect: 'manual' });
  assert.equal(redirReactivated.status, 302);

  // 9. Clean deletion removes custom managed link without affecting broker official_website
  const del = await reqJson(`/api/admin/partnerships/brokers/${ig.broker_id}/affiliate-link`, {
    method: 'DELETE',
    token: superAdminToken,
  });
  assert.equal(del.status, 200);
  const pubAfterDelete = await reqJson('/api/public/brokers/ig?country=GB');
  assert.equal(pubAfterDelete.data.referral.commercialEligible, false);
  assert.ok(pubAfterDelete.data.broker.official_website.startsWith('https://'));
});
