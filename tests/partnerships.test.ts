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
import { isValidApplicationDate, resolveApplicationDateRelationship } from '../shared/partnerships/applicationDate.ts';
import { mapLifecycleToSimpleStatus } from '../shared/partnerships/types.ts';

test('Application date scope resolves only the selected or sole relationship', () => {
  const individual = { id: 20, submission_date: '2026-01-02' };
  const corporate = { id: 21, submission_date: '2026-02-03' };
  assert.equal(resolveApplicationDateRelationship([individual], null)?.submission_date, '2026-01-02');
  assert.equal(resolveApplicationDateRelationship([individual, corporate], individual.id)?.submission_date, '2026-01-02');
  assert.equal(resolveApplicationDateRelationship([individual, corporate], corporate.id)?.submission_date, '2026-02-03');
  assert.equal(resolveApplicationDateRelationship([individual, corporate], null), undefined);
  assert.equal(resolveApplicationDateRelationship([individual], corporate.id), undefined);
  assert.equal(resolveApplicationDateRelationship([], null), undefined);
  assert.equal(isValidApplicationDate('2028-02-29'), true);
  assert.equal(isValidApplicationDate('2026-02-29'), false);
  assert.equal(isValidApplicationDate('27/12/2026'), false);
});

function insertDateTestRelationship(db: Database.Database, brokerId: number, type: 'individual' | 'corporate'): number {
  return Number(db.prepare(`INSERT INTO broker_partnerships
    (broker_id, relationship_name, applicant_type, lifecycle_state, external_affiliate_id)
    VALUES (?, ?, ?, 'application_preparation_pending', ?)`).run(brokerId, `Date test ${type}`, type, `test-${type}`).lastInsertRowid);
}

let server: http.Server;
let baseUrl: string;
let db: Database.Database;
let superAdminToken: string;
let researcherToken: string;
let editorToken: string;

async function reqJson(
  urlPath: string,
  options: { method?: string; body?: unknown; token?: string; redirect?: RequestRedirect; headers?: Record<string, string> } = {}
): Promise<{ status: number; data: any; headers: Headers; rawText: string }> {
  const headers: Record<string, string> = { Accept: 'application/json', ...(options.headers || {}) };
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
  assert.match(researcherAllowedRead.headers.get('cache-control') || '', /no-store/);
  assert.match(researcherAllowedRead.headers.get('x-robots-tag') || '', /noindex/);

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

test('6. Simplified 10-status direct partnership workflow, optional tracking metadata, audit trail & strict separation from public link activation', async () => {
  // Pure unit checks on simplified status mapping and direct selection
  assert.equal(mapLifecycleToSimpleStatus('programme_research_pending', false), 'not_applied');
  assert.equal(mapLifecycleToSimpleStatus('application_prepared', false), 'application_in_progress');
  assert.equal(mapLifecycleToSimpleStatus('application_submitted', false), 'submitted');
  assert.equal(mapLifecycleToSimpleStatus('awaiting_broker_approval', false), 'under_review');
  assert.equal(mapLifecycleToSimpleStatus('partnership_approved', false), 'approved');
  assert.equal(mapLifecycleToSimpleStatus('partnership_active', true), 'active');
  assert.equal(mapLifecycleToSimpleStatus('partnership_active', false), 'approved');
  assert.equal(mapLifecycleToSimpleStatus('existing_partnership_identified', true), 'active');
  assert.equal(mapLifecycleToSimpleStatus('application_rejected', false), 'rejected');
  assert.equal(mapLifecycleToSimpleStatus('partnership_suspended', false), 'suspended');
  assert.equal(mapLifecycleToSimpleStatus('partnership_terminated', false), 'terminated');
  assert.equal(mapLifecycleToSimpleStatus('programme_unavailable', false), 'not_pursuing');

  // Direct jump without sequential intermediate steps is allowed
  const directToSubmitted = validateLifecycleTransition({
    fromState: 'programme_research_pending',
    toState: 'application_submitted',
    hasLivePublicLink: false,
  });
  assert.equal(directToSubmitted.allowed, true);

  const directToApproved = validateLifecycleTransition({
    fromState: 'application_eligibility_established',
    toState: 'partnership_approved',
    hasLivePublicLink: false,
  });
  assert.equal(directToApproved.allowed, true);

  // Active status is strictly rejected unless an actual live public affiliate link exists
  const activeWithoutLink = validateLifecycleTransition({
    fromState: 'partnership_approved',
    toState: 'partnership_active',
    hasLivePublicLink: false,
  });
  assert.equal(activeWithoutLink.allowed, false);

  const activeWithLink = validateLifecycleTransition({
    fromState: 'partnership_approved',
    toState: 'partnership_active',
    hasLivePublicLink: true,
  });
  assert.equal(activeWithLink.allowed, true);

  // Live API direct status updates on Pepperstone (no sequential blockers)
  const dash = await reqJson('/api/admin/partnerships/dashboard?q=pepperstone', { token: superAdminToken });
  const pep = dash.data.brokers.find((b: any) => b.broker_slug === 'pepperstone');
  assert.ok(pep);

  // Setting Active without an enabled public affiliate link is rejected (400)
  const apiActiveBlocked = await reqJson(`/api/admin/partnerships/brokers/${pep.broker_id}/transition`, {
    method: 'POST',
    token: superAdminToken,
    body: { simpleStatus: 'active' },
  });
  assert.equal(apiActiveBlocked.status, 400);
  assert.match(apiActiveBlocked.data.error, /Active status/i);

  // A date cannot be attached to a nonexistent relationship; status-only updates remain supported.
  const missingRelationship = await reqJson(`/api/admin/partnerships/brokers/${pep.broker_id}/transition`, {
    method: 'POST', token: superAdminToken, body: { simpleStatus: 'under_review', applicationDate: '2026-06-01' },
  });
  assert.equal(missingRelationship.status, 400);
  const individualId = insertDateTestRelationship(db, pep.broker_id, 'individual');

  // Direct jump from Not Applied -> Under Review with optional tracking fields succeeds immediately
  const apiUnderReview = await reqJson(`/api/admin/partnerships/brokers/${pep.broker_id}/transition`, {
    method: 'POST',
    token: superAdminToken,
    body: {
      simpleStatus: 'under_review',
      applicationDate: '2026-06-01',
      expectedResponseDate: '2026-06-15',
      confirmationReference: 'IMPACT-PEP-1234',
      nextAction: 'Await impact.com campaign approval email',
      notes: 'Submitted via Topquest Limited impact.com account.',
    },
  });
  assert.equal(apiUnderReview.status, 200);
  assert.equal(apiUnderReview.data.simpleStatus, 'under_review');
  assert.equal(apiUnderReview.data.simpleStatusLabel, 'Under Review');
  const savedDate = () => (db.prepare('SELECT submission_date FROM broker_partnership_automation_ext WHERE partnership_id = ?').get(individualId) as { submission_date: string }).submission_date;
  assert.equal(savedDate(), '2026-06-01', 'Sole relationship date is written to the authoritative table');
  const dateDossier = await reqJson(`/api/admin/partnerships/brokers/${pep.broker_id}`, { token: superAdminToken });
  assert.equal(dateDossier.data.relationships.find((r: any) => r.id === individualId).submission_date, '2026-06-01');
  assert.equal(dateDossier.data.adminRecord.submission_date, '2026-06-01');

  // Multiple relationships must be explicitly targeted; preserve unrelated data and dates.
  const corporateId = insertDateTestRelationship(db, pep.broker_id, 'corporate');
  db.prepare(`UPDATE broker_partnership_automation_ext SET application_reference = 'keep-reference', verification_status = 'fully_verified' WHERE partnership_id = ?`).run(individualId);
  const changeDate = (body: Record<string, unknown>) => reqJson(`/api/admin/partnerships/brokers/${pep.broker_id}/transition`, {
    method: 'POST', token: superAdminToken, body: { simpleStatus: 'under_review', ...body },
  });
  assert.equal((await changeDate({ applicationDate: '2026-06-03' })).status, 400);
  assert.equal((await changeDate({ partnershipId: corporateId, applicationDate: '2026-02-30' })).status, 400);
  assert.equal((await changeDate({ partnershipId: corporateId, applicationDate: '2026-06-05' })).status, 200);
  assert.equal(savedDate(), '2026-06-01');
  assert.equal((await changeDate({ partnershipId: individualId, applicationDate: '2026-06-02' })).status, 200);
  assert.equal((await changeDate({ partnershipId: individualId, applicationDate: '' })).status, 200);
  assert.equal((await changeDate({ partnershipId: individualId })).status, 200);
  assert.equal(savedDate(), '2026-06-02');
  const metadata = db.prepare('SELECT application_reference, verification_status FROM broker_partnership_automation_ext WHERE partnership_id = ?').get(individualId);
  assert.deepEqual(metadata, { application_reference: 'keep-reference', verification_status: 'fully_verified' });
  const multiple = await reqJson(`/api/admin/partnerships/brokers/${pep.broker_id}`, { token: superAdminToken });
  assert.equal(multiple.data.relationships.find((r: any) => r.id === corporateId).submission_date, '2026-06-05');
  assert.equal(multiple.data.relationships.find((r: any) => r.id === individualId).submission_date, '2026-06-02');


  // Direct update to Approved succeeds and NEVER auto-publishes a public referral link
  const apiApproved = await reqJson(`/api/admin/partnerships/brokers/${pep.broker_id}/transition`, {
    method: 'POST',
    token: superAdminToken,
    body: {
      simpleStatus: 'approved',
      confirmationReference: 'IMPACT-PEP-APPROVED',
      notes: 'Approved on impact.com; awaiting manual link entry.',
    },
  });
  assert.equal(apiApproved.status, 200);
  assert.equal(apiApproved.data.simpleStatus, 'approved');

  // Verify public broker profile still has commercialEligible === false (strict separation!)
  const pubPep = await reqJson('/api/public/brokers/pepperstone?country=GB');
  assert.equal(pubPep.status, 200);
  assert.equal(pubPep.data.referral.commercialEligible, false);

  // Verify audit trail & optional metadata persisted and dashboard simpleStatus filter works
  const dossier = await reqJson(`/api/admin/partnerships/brokers/${pep.broker_id}`, { token: superAdminToken });
  assert.equal(dossier.status, 200);
  assert.equal(dossier.data.simpleStatus, 'approved');
  assert.equal(dossier.data.intelligence.follow_up_date, '2026-06-15');
  assert.equal(dossier.data.intelligence.recommended_next_action, 'Await impact.com campaign approval email');
  assert.ok(dossier.data.lifecycleEvents.some((e: any) => e.evidence_reference === 'IMPACT-PEP-1234'));

  const filteredApproved = await reqJson('/api/admin/partnerships/dashboard?simpleStatus=approved', { token: superAdminToken });
  assert.equal(filteredApproved.status, 200);
  assert.equal(filteredApproved.data.brokers.some((b: any) => b.broker_slug === 'pepperstone'), true);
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
  const phase4bSql = fs.readFileSync(path.resolve(process.cwd(), 'cloudflare/d1/0004_phase4b_assisted_applications.sql'), 'utf8');
  // Execute 0003 twice to confirm idempotency, then apply additive 0004
  sqlite.exec(phase4aSql);
  sqlite.exec(phase4aSql);
  sqlite.exec(phase4bSql);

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
  // 1. Existing IC Markets and Blueberry Markets preserved links remain untouched; Tickmill migrated to untracked official_website + managed link
  const pubIc = await reqJson('/api/public/brokers/ic-markets?country=GB');
  const pubBb = await reqJson('/api/public/brokers/blueberry-markets?country=GB');
  const pubTm = await reqJson('/api/public/brokers/tickmill?country=GB');
  assert.equal(pubIc.data.broker.official_website, 'https://ic.com/?camp=26058');
  assert.equal(pubBb.data.broker.official_website, 'https://portal.blueberrymarkets.com/rc/6gklvo990h');
  assert.equal(pubTm.data.broker.official_website, 'https://www.tickmill.com');

  // 2. Pick a published broker with no existing affiliate link (IG)
  const dash = await reqJson('/api/admin/partnerships/dashboard?q=ig', { token: superAdminToken });
  const ig = dash.data.brokers.find((b: any) => b.broker_slug === 'ig');
  assert.ok(ig);
  assert.equal(dash.data.metrics.preservedExistingLinksCount, 2);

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

test('11. Phase 4A.1 Administration Security Hardening: noindex/no-store headers, search exclusion, Worker direct status parity & login rate limiting', async () => {
  // 1. Public robots.txt excludes /admin and /api/admin; sitemap.xml excludes /admin
  const robots = await reqJson('/robots.txt');
  assert.equal(robots.status, 200);
  assert.match(robots.rawText, /Disallow:\s*\/admin/i);
  assert.match(robots.rawText, /Disallow:\s*\/api\/admin/i);

  const sitemap = await reqJson('/sitemap.xml');
  assert.equal(sitemap.status, 200);
  assert.equal(sitemap.rawText.includes('/admin'), false);

  // 2. Express admin endpoints return strict no-store + X-Robots-Tag: noindex
  const overview = await reqJson('/api/admin/overview', { token: superAdminToken });
  assert.equal(overview.status, 200);
  assert.match(overview.headers.get('cache-control') || '', /no-store/);
  assert.match(overview.headers.get('x-robots-tag') || '', /noindex/);

  // 3. Express login rate limiting: 8 failed attempts -> 9th returns 429 + Retry-After
  const rateLimitEmail = 'bruteforce-test@yourmarketgateway.com';
  const rateLimitHeaders = { 'X-Forwarded-For': '203.0.113.55' };
  for (let i = 0; i < 8; i++) {
    const attempt = await reqJson('/api/admin/auth/login', {
      method: 'POST',
      headers: rateLimitHeaders,
      body: { email: rateLimitEmail, password: 'WrongPassword!123' },
    });
    assert.equal(attempt.status, 401);
  }
  const blockedExpress = await reqJson('/api/admin/auth/login', {
    method: 'POST',
    headers: rateLimitHeaders,
    body: { email: rateLimitEmail, password: 'WrongPassword!123' },
  });
  assert.equal(blockedExpress.status, 429);
  assert.ok(Number(blockedExpress.headers.get('retry-after')) >= 60);

  // 4. Cloudflare Worker parity: /admin headers, direct 10-status workflow, and D1 login rate limiting
  const sqlite = new Database(':memory:');
  sqlite.pragma('foreign_keys = ON');
  sqlite.exec(fs.readFileSync(path.resolve(process.cwd(), 'cloudflare/d1/0001_schema.sql'), 'utf8'));
  sqlite.exec(fs.readFileSync(path.resolve(process.cwd(), 'cloudflare/d1/0002_seed.sql'), 'utf8'));
  sqlite.exec(fs.readFileSync(path.resolve(process.cwd(), 'cloudflare/d1/0003_phase4a_partnerships.sql'), 'utf8'));
  sqlite.exec(fs.readFileSync(path.resolve(process.cwd(), 'cloudflare/d1/0004_phase4b_assisted_applications.sql'), 'utf8'));

  sqlite.exec(fs.readFileSync(path.resolve(process.cwd(), 'cloudflare/d1/0005_phase4b3_automation_integrations.sql'), 'utf8'));

  const mockAssets: NonNullable<WorkerEnv['ASSETS']> = {
    async fetch() {
      return new Response('<!doctype html><html><body><div id="root"></div></body></html>', {
        status: 200,
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      });
    },
  };

  const workerEnv: WorkerEnv = {
    DB: createMockD1(sqlite),
    ASSETS: mockAssets,
    APP_URL: 'https://yourmarketgateway.com',
    YMG_SESSION_SECRET: 'test-session-secret-4a1-0123456789abcdef',
    YMG_ADMIN_BOOTSTRAP_SECRET: 'test-bootstrap-secret-4a1-0123456789',
  };

  // Worker /admin SPA route serves non-cacheable noindex headers
  const adminPageRes = await worker.fetch(new Request('https://yourmarketgateway.com/admin'), workerEnv);
  assert.equal(adminPageRes.status, 200);
  assert.match(adminPageRes.headers.get('cache-control') || '', /no-store/);
  assert.match(adminPageRes.headers.get('x-robots-tag') || '', /noindex/);

  // Bootstrap Worker admin
  const bootRes = await worker.fetch(
    new Request('https://yourmarketgateway.com/api/admin/auth/bootstrap', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'worker-4a1@yourmarketgateway.com',
        displayName: 'Worker 4A1 Admin',
        password: 'WorkerStrongPassword!2026',
        bootstrapSecret: workerEnv.YMG_ADMIN_BOOTSTRAP_SECRET,
      }),
    }),
    workerEnv
  );
  assert.equal(bootRes.status, 201);
  const { token } = (await bootRes.json()) as { token: string };

  // Worker direct 10-status update on Pepperstone
  const wDash = await (
    await worker.fetch(
      new Request('https://yourmarketgateway.com/api/admin/partnerships/dashboard?q=pepperstone', {
        headers: { Authorization: `Bearer ${token}` },
      }),
      workerEnv
    )
  ).json() as any;
  const wPep = wDash.brokers.find((b: any) => b.broker_slug === 'pepperstone');
  assert.ok(wPep);

  const wActiveBlocked = await worker.fetch(
    new Request(`https://yourmarketgateway.com/api/admin/partnerships/brokers/${wPep.broker_id}/transition`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ simpleStatus: 'active' }),
    }),
    workerEnv
  );
  assert.equal(wActiveBlocked.status, 400);

  const workerDateRelationshipId = insertDateTestRelationship(sqlite, wPep.broker_id, 'individual');
  const wDirectApproved = await worker.fetch(
    new Request(`https://yourmarketgateway.com/api/admin/partnerships/brokers/${wPep.broker_id}/transition`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        simpleStatus: 'approved',
        applicationDate: '2026-06-02',
        expectedResponseDate: '2026-06-20',
        confirmationReference: 'W-PEP-001',
        nextAction: 'Prepare link after partner confirmation',
      }),
    }),
    workerEnv
  );
  assert.equal(wDirectApproved.status, 200);
  assert.match(wDirectApproved.headers.get('x-robots-tag') || '', /noindex/);
  const wApprovedBody = (await wDirectApproved.json()) as any;
  assert.equal(wApprovedBody.simpleStatus, 'approved');
  const workerDossier = async () => (await worker.fetch(
    new Request(`https://yourmarketgateway.com/api/admin/partnerships/brokers/${wPep.broker_id}`, { headers: { Authorization: `Bearer ${token}` } }), workerEnv
  )).json() as Promise<any>;
  const workerTransition = (body: Record<string, unknown>) => worker.fetch(
    new Request(`https://yourmarketgateway.com/api/admin/partnerships/brokers/${wPep.broker_id}/transition`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ simpleStatus: 'approved', ...body }),
    }), workerEnv
  );
  assert.equal((await workerDossier()).adminRecord.submission_date, '2026-06-02');
  const workerCorporateId = insertDateTestRelationship(sqlite, wPep.broker_id, 'corporate');
  assert.equal((await workerTransition({ applicationDate: '2026-06-08' })).status, 400);
  assert.equal((await workerTransition({ partnershipId: workerCorporateId, applicationDate: '2026-02-30' })).status, 400);
  assert.equal((await workerTransition({ partnershipId: workerCorporateId, applicationDate: '2026-06-08' })).status, 200);
  assert.equal((await workerTransition({ partnershipId: workerDateRelationshipId, applicationDate: '2026-06-04' })).status, 200);
  assert.equal((await workerTransition({ partnershipId: workerDateRelationshipId, applicationDate: '' })).status, 200);
  assert.equal((await workerTransition({ partnershipId: workerDateRelationshipId })).status, 200);
  const workerUpdated = await workerDossier();
  assert.equal(workerUpdated.relationships.find((r: any) => r.id === workerDateRelationshipId).submission_date, '2026-06-04');
  assert.equal(workerUpdated.relationships.find((r: any) => r.id === workerCorporateId).submission_date, '2026-06-08');
  assert.equal(workerUpdated.hasLivePublicLink, false);


  // Worker D1-backed login rate limiting: 8 failed attempts -> 9th returns 429
  for (let i = 0; i < 8; i++) {
    const failRes = await worker.fetch(
      new Request('https://yourmarketgateway.com/api/admin/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '198.51.100.42' },
        body: JSON.stringify({ email: 'worker-4a1@yourmarketgateway.com', password: 'InvalidPassword!999' }),
      }),
      workerEnv
    );
    assert.equal(failRes.status, 401);
  }
  const blockedWorker = await worker.fetch(
    new Request('https://yourmarketgateway.com/api/admin/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '198.51.100.42' },
      body: JSON.stringify({ email: 'worker-4a1@yourmarketgateway.com', password: 'InvalidPassword!999' }),
    }),
    workerEnv
  );
  assert.equal(blockedWorker.status, 429);
  assert.ok(Number(blockedWorker.headers.get('retry-after')) >= 60);

  sqlite.close();
});

test('12. Phase 4B Express: Multi-address profiles, Corporate/Individual selection, channel edit/archive, evidence edit, reusable accounts & Impact.com mocked API', async () => {
  // 1. Update corporate profile with separate Registered, Correspondence, and Courier addresses
  const profRes = await reqJson('/api/admin/partnerships/profiles', { token: superAdminToken });
  assert.equal(profRes.status, 200);
  const corp = profRes.data.profiles.find((p: any) => p.profile_type === 'corporate');
  assert.ok(corp);

  const saveProf = await reqJson('/api/admin/partnerships/profiles', {
    method: 'PUT',
    token: superAdminToken,
    body: {
      id: corp.id,
      company_registration_number: '12345678',
      authorised_representative: 'Jane Director',
      business_email: 'partnerships@yourmarketgateway.com',
      registered_address: '10 Bishopsgate, London EC2N 4BQ, United Kingdom',
      correspondence_address: 'PO Box 42, London EC2N 1AA, United Kingdom',
      courier_address: '25 Canary Wharf, London E14 5AB, United Kingdom',
      default_address_type: 'correspondence',
    },
  });
  assert.equal(saveProf.status, 200);

  // 2. Verify saved addresses appear in broker application package, with explicit Corporate/Individual & address selectors
  const dash = await reqJson('/api/admin/partnerships/dashboard?q=pepperstone', { token: superAdminToken });
  const pep = dash.data.brokers.find((b: any) => b.broker_slug === 'pepperstone');
  assert.ok(pep);

  const pepDefault = await reqJson(`/api/admin/partnerships/brokers/${pep.broker_id}`, { token: superAdminToken });
  assert.equal(pepDefault.status, 200);
  const pkgDefault = pepDefault.data.applicationPackage;
  assert.equal(pkgDefault.selectedApplicantType, 'corporate');
  assert.equal(pkgDefault.selectedAddressType, 'correspondence');
  assert.equal(pkgDefault.selectedAddressValue, 'PO Box 42, London EC2N 1AA, United Kingdom');
  assert.equal(pkgDefault.savedAddresses.registered, '10 Bishopsgate, London EC2N 4BQ, United Kingdom');
  assert.equal(pkgDefault.savedAddresses.courier, '25 Canary Wharf, London E14 5AB, United Kingdom');
  assert.ok(pkgDefault.suggestedFormFields.some((f: any) => f.suggestedValue.includes('PO Box 42')));
  assert.equal(pkgDefault.portableAssistantPackage.schemaVersion, 'ymg-assisted-application-v1');
  assert.ok(pkgDefault.portableAssistantPackage.assistantPromptText.includes('NEVER submit'));
  assert.ok(pkgDefault.reusableNetworkAccount);
  assert.equal(pkgDefault.reusableNetworkAccount.accountName, 'Your Market Gateway');
  assert.equal(pkgDefault.reusableNetworkAccount.applicantType, 'unverified');
  assert.equal(pkgDefault.reusableNetworkAccount.reusabilityConfirmed, false);

  // Switch explicitly to Individual profile + Courier address
  const pepIndCourier = await reqJson(
    `/api/admin/partnerships/brokers/${pep.broker_id}?profileType=individual&addressType=courier`,
    { token: superAdminToken }
  );
  assert.equal(pepIndCourier.status, 200);
  assert.equal(pepIndCourier.data.applicationPackage.selectedApplicantType, 'individual');
  assert.equal(pepIndCourier.data.applicationPackage.selectedAddressType, 'courier');

  // 3. Verify IG explicitly distinguishes affiliate programme from restricted/institutional IB & marks Impact reusability unconfirmed
  const igDash = await reqJson('/api/admin/partnerships/dashboard?q=ig', { token: superAdminToken });
  const ig = igDash.data.brokers.find((b: any) => b.broker_slug === 'ig');
  assert.ok(ig);
  const igDossier = await reqJson(`/api/admin/partnerships/brokers/${ig.broker_id}?programmeTrack=ib`, {
    token: superAdminToken,
  });
  assert.equal(igDossier.status, 200);
  const ibTrack = igDossier.data.applicationPackage.availableProgrammeTracks.find((t: any) => t.track === 'ib');
  assert.ok(ibTrack?.caution && ibTrack.caution.toLowerCase().includes('regulated or institutional introducers'));

  // 4. Edit existing marketing channel, update verified analytics, then archive and confirm excluded from application package
  const createChan = await reqJson('/api/admin/partnerships/channels', {
    method: 'POST',
    token: superAdminToken,
    body: {
      name: 'YMG Trader Digest',
      channel_type: 'editorial_content',
      official_url: 'https://yourmarketgateway.com/digest',
      description: 'Weekly research digest',
      audience_size_verified: '1,200 verified subscribers',
      analytics_verified: true,
      analytics_notes: 'Verified via Cloudflare Analytics',
    },
  });
  assert.equal(createChan.status, 201);
  const chanId = createChan.data.id;

  const editChan = await reqJson(`/api/admin/partnerships/channels/${chanId}`, {
    method: 'PATCH',
    token: superAdminToken,
    body: {
      name: 'YMG Institutional Digest',
      audience_size_verified: '1,500 verified subscribers',
      analytics_verified: true,
      analytics_notes: 'Audited Q4 2026',
    },
  });
  assert.equal(editChan.status, 200);

  const archiveChan = await reqJson(`/api/admin/partnerships/channels/${chanId}`, {
    method: 'PATCH',
    token: superAdminToken,
    body: { is_archived: true },
  });
  assert.equal(archiveChan.status, 200);

  const afterArchive = await reqJson(`/api/admin/partnerships/brokers/${pep.broker_id}`, { token: superAdminToken });
  assert.equal(
    afterArchive.data.applicationPackage.approvedChannelsIncluded.some((c: any) => c.name === 'YMG Institutional Digest'),
    false
  );

  // 5. Edit broker programme_type, network association, and inline evidence record
  const patchIntel = await reqJson(`/api/admin/partnerships/brokers/${pep.broker_id}`, {
    method: 'PATCH',
    token: superAdminToken,
    body: {
      programme_name: 'Pepperstone Partners (via impact.com)',
      programme_type: 'shared_network',
      ib_accepts_publishers: 'accepted_with_conditions',
    },
  });
  assert.equal(patchIntel.status, 200);

  assert.ok(pepDefault.data.evidence.length > 0);
  const evId = pepDefault.data.evidence[0].id;
  const patchEv = await reqJson(`/api/admin/partnerships/evidence/${evId}`, {
    method: 'PATCH',
    token: superAdminToken,
    body: {
      verified_fact: 'Owner verified Pepperstone affiliate programme submission through impact.com.',
      status: 'verified',
    },
  });
  assert.equal(patchEv.status, 200);

  // 6. Reusable network publisher accounts + sensitive data guard
  const netsRes = await reqJson('/api/admin/partnerships/networks', { token: superAdminToken });
  assert.equal(netsRes.status, 200);
  const impactNet = netsRes.data.networks.find((n: any) => n.slug === 'impact-com');
  assert.ok(impactNet);
  assert.ok(impactNet.publisher_accounts.some((a: any) => a.account_name === 'Your Market Gateway'));

  const blockedSecretAcc = await reqJson(`/api/admin/partnerships/networks/${impactNet.id}/accounts`, {
    method: 'POST',
    token: superAdminToken,
    body: {
      account_name: 'Bad Account',
      notes: 'password: MySecretPassword123',
    },
  });
  assert.equal(blockedSecretAcc.status, 400);

  // 7. Batch preparation with explicit profile & address selection
  const batchRes = await reqJson('/api/admin/partnerships/batch/prepare', {
    method: 'POST',
    token: superAdminToken,
    body: { brokerIds: [pep.broker_id, ig.broker_id], profileType: 'corporate', addressType: 'courier' },
  });
  assert.equal(batchRes.status, 200);
  assert.equal(batchRes.data.packages.length, 2);
  assert.equal(batchRes.data.packages[0].selectedAddressType, 'courier');
  assert.equal(batchRes.data.packages[0].selectedAddressValue, '25 Canary Wharf, London E14 5AB, United Kingdom');

  // 8. Modular Impact.com Mocked Integration (dev/test mode): status, requiredPermissions, test, sync programmes, sync contracts, and draft-only tracking link
  const impactStatus = await reqJson('/api/admin/partnerships/integrations/impact/status', { token: superAdminToken });
  assert.equal(impactStatus.status, 200);
  assert.equal(impactStatus.data.status.mode, 'mock');
  assert.ok(Array.isArray(impactStatus.data.status.requiredPermissions));
  assert.equal(impactStatus.data.status.requiredPermissions.length, 4);
  assert.ok(
    impactStatus.data.status.requiredPermissions.some((p: any) =>
      String(p.endpoint).includes('/Programs/{ProgramId}/TrackingLinks')
    )
  );

  const impactTest = await reqJson('/api/admin/partnerships/integrations/impact/test', {
    method: 'POST',
    token: superAdminToken,
    body: {},
  });
  assert.equal(impactTest.status, 200);
  assert.equal(impactTest.data.ok, true);

  const syncProgs = await reqJson('/api/admin/partnerships/integrations/impact/sync-programmes', {
    method: 'POST',
    token: superAdminToken,
    body: {},
  });
  assert.equal(syncProgs.status, 200);
  assert.ok(syncProgs.data.syncedCount >= 1);

  const syncContracts = await reqJson('/api/admin/partnerships/integrations/impact/sync-partnerships', {
    method: 'POST',
    token: superAdminToken,
    body: {},
  });
  assert.equal(syncContracts.status, 200);
  assert.ok(syncContracts.data.syncedCount >= 1);

  const draftLink = await reqJson('/api/admin/partnerships/integrations/impact/tracking-links', {
    method: 'POST',
    token: superAdminToken,
    body: {
      programId: 'impact-pepperstone-mock',
      brokerId: pep.broker_id,
      deepLink: 'https://pepperstone.com/',
      subId1: 'ymg-test',
    },
  });
  assert.equal(draftLink.status, 201);
  assert.equal(draftLink.data.publishedPublicly, false);
  assert.ok(draftLink.data.draftLink?.trackingUrl?.startsWith('https://'));

  // CRITICAL: Draft Impact.com tracking link must NEVER be published on the public broker profile!
  const pubPep = await reqJson('/api/public/brokers/pepperstone?country=GB');
  assert.equal(pubPep.status, 200);
  assert.equal(pubPep.data.referral.commercialEligible, false);

  // Verify exact impact-site-verification meta tag remains intact in index.html
  const indexHtml = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8');
  assert.ok(
    indexHtml.includes("<meta name='impact-site-verification' value='af666a5d-1975-4023-adc6-7798d0d761ee'>")
  );
});

test('13. Phase 4B Cloudflare Worker + Additive D1 0004 Migration: non-destructive upgrade, multi-address, network accounts & Impact.com parity', async () => {
  const sqlite = new Database(':memory:');
  sqlite.pragma('foreign_keys = ON');
  sqlite.exec(fs.readFileSync(path.resolve(process.cwd(), 'cloudflare/d1/0001_schema.sql'), 'utf8'));
  sqlite.exec(fs.readFileSync(path.resolve(process.cwd(), 'cloudflare/d1/0002_seed.sql'), 'utf8'));
  sqlite.exec(fs.readFileSync(path.resolve(process.cwd(), 'cloudflare/d1/0003_phase4a_partnerships.sql'), 'utf8'));

  // Simulate owner-maintained production rows BEFORE running 0004
  sqlite
    .prepare(
      "UPDATE partner_profiles SET registered_address = '1 Owner Street, London EC1A 1BB', company_registration_number = 'OWNER-888' WHERE slug = 'topquest-limited-corporate'"
    )
    .run();
  sqlite
    .prepare(
      "UPDATE broker_affiliate_intelligence SET lifecycle_state = 'application_submitted', recommended_next_action = 'Owner custom action' WHERE broker_id = (SELECT id FROM brokers WHERE slug = 'pepperstone')"
    )
    .run();

  // Apply additive 0004 migration
  sqlite.exec(fs.readFileSync(path.resolve(process.cwd(), 'cloudflare/d1/0004_phase4b_assisted_applications.sql'), 'utf8'));

  // Verify owner rows were NOT overwritten
  const ownerProf = sqlite
    .prepare("SELECT registered_address, company_registration_number FROM partner_profiles WHERE slug = 'topquest-limited-corporate'")
    .get() as any;
  assert.equal(ownerProf.registered_address, '1 Owner Street, London EC1A 1BB');
  assert.equal(ownerProf.company_registration_number, 'OWNER-888');

  const ownerPep = sqlite
    .prepare(
      "SELECT lifecycle_state, recommended_next_action FROM broker_affiliate_intelligence WHERE broker_id = (SELECT id FROM brokers WHERE slug = 'pepperstone')"
    )
    .get() as any;
  assert.equal(ownerPep.lifecycle_state, 'application_submitted');
  assert.equal(ownerPep.recommended_next_action, 'Owner custom action');

  // Verify seeded Impact.com "Your Market Gateway" publisher account does NOT over-assert corporate ownership or marketplace eligibility
  const impactAcc = sqlite
    .prepare(
      "SELECT account_name, applicant_type, partner_profile_id, account_status, reusability_confirmed FROM network_publisher_accounts WHERE slug = 'impact-your-market-gateway'"
    )
    .get() as any;
  assert.ok(impactAcc);
  assert.equal(impactAcc.account_name, 'Your Market Gateway');
  assert.equal(impactAcc.applicant_type, 'unverified');
  assert.equal(impactAcc.partner_profile_id, null);
  assert.equal(impactAcc.account_status, 'pending_verification');
  assert.equal(impactAcc.reusability_confirmed, 0);

  // A. PRODUCTION WORKER MODE (no IMPACT_* secrets, no YMG_ALLOW_MOCK_IMPACT):
  // MUST display "Not Connected" and NEVER write simulated records to D1.
  const prodWorkerEnv: WorkerEnv = {
    DB: createMockD1(sqlite),
    APP_URL: 'https://yourmarketgateway.com',
    YMG_SESSION_SECRET: 'test-session-secret-4b-0123456789abcdef',
    YMG_ADMIN_BOOTSTRAP_SECRET: 'test-bootstrap-secret-4b-0123456789',
  };

  const bootRes = await worker.fetch(
    new Request('https://yourmarketgateway.com/api/admin/auth/bootstrap', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'worker-4b@yourmarketgateway.com',
        displayName: 'Worker 4B Admin',
        password: 'WorkerStrongPassword!2026',
        bootstrapSecret: prodWorkerEnv.YMG_ADMIN_BOOTSTRAP_SECRET,
      }),
    }),
    prodWorkerEnv
  );
  assert.equal(bootRes.status, 201);
  const { token } = (await bootRes.json()) as { token: string };

  const wProdImpactStatus = await worker.fetch(
    new Request('https://yourmarketgateway.com/api/admin/partnerships/integrations/impact/status', {
      headers: { Authorization: `Bearer ${token}` },
    }),
    prodWorkerEnv
  );
  assert.equal(wProdImpactStatus.status, 200);
  const wProdImpactStatusJson = (await wProdImpactStatus.json()) as any;
  assert.equal(wProdImpactStatusJson.status.mode, 'not_connected');
  assert.equal(wProdImpactStatusJson.status.accountSidPreview, 'Not Connected');
  assert.equal(wProdImpactStatusJson.syncRecords.length, 0);

  const wProdTest = await worker.fetch(
    new Request('https://yourmarketgateway.com/api/admin/partnerships/integrations/impact/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: '{}',
    }),
    prodWorkerEnv
  );
  assert.equal(wProdTest.status, 503);

  const wProdSyncProgs = await worker.fetch(
    new Request('https://yourmarketgateway.com/api/admin/partnerships/integrations/impact/sync-programmes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: '{}',
    }),
    prodWorkerEnv
  );
  assert.equal(wProdSyncProgs.status, 503);

  const wProdSyncContracts = await worker.fetch(
    new Request('https://yourmarketgateway.com/api/admin/partnerships/integrations/impact/sync-partnerships', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: '{}',
    }),
    prodWorkerEnv
  );
  assert.equal(wProdSyncContracts.status, 503);

  const wProdDraftLink = await worker.fetch(
    new Request('https://yourmarketgateway.com/api/admin/partnerships/integrations/impact/tracking-links', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ programId: '21840', deepLink: 'https://pepperstone.com/' }),
    }),
    prodWorkerEnv
  );
  assert.equal(wProdDraftLink.status, 503);

  // Confirm ZERO simulated rows were written into external_network_sync_records in production mode
  const prodSyncCount = (sqlite.prepare('SELECT COUNT(*) as c FROM external_network_sync_records').get() as any).c;
  assert.equal(prodSyncCount, 0);

  // B. EXPLICIT DEV/TEST OPT-IN MOCK MODE (YMG_ALLOW_MOCK_IMPACT = 'true'):
  const devMockWorkerEnv: WorkerEnv = {
    ...prodWorkerEnv,
    YMG_ALLOW_MOCK_IMPACT: 'true',
  };

  const wMockImpactStatus = await worker.fetch(
    new Request('https://yourmarketgateway.com/api/admin/partnerships/integrations/impact/status', {
      headers: { Authorization: `Bearer ${token}` },
    }),
    devMockWorkerEnv
  );
  assert.equal(wMockImpactStatus.status, 200);
  const wMockImpactStatusJson = (await wMockImpactStatus.json()) as any;
  assert.equal(wMockImpactStatusJson.status.mode, 'mock');

  const wSyncProgs = await worker.fetch(
    new Request('https://yourmarketgateway.com/api/admin/partnerships/integrations/impact/sync-programmes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: '{}',
    }),
    devMockWorkerEnv
  );
  assert.equal(wSyncProgs.status, 200);

  const wDraftLink = await worker.fetch(
    new Request('https://yourmarketgateway.com/api/admin/partnerships/integrations/impact/tracking-links', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ programId: 'impact-pepperstone-mock', deepLink: 'https://pepperstone.com/' }),
    }),
    devMockWorkerEnv
  );
  assert.equal(wDraftLink.status, 201);
  const wDraftBody = (await wDraftLink.json()) as any;
  assert.equal(wDraftBody.publishedPublicly, false);

  // Verify production Worker filters out mock sync records completely even if present in DB
  const wProdFilteredStatus = await (
    await worker.fetch(
      new Request('https://yourmarketgateway.com/api/admin/partnerships/integrations/impact/status', {
        headers: { Authorization: `Bearer ${token}` },
      }),
      prodWorkerEnv
    )
  ).json() as any;
  assert.equal(wProdFilteredStatus.status.mode, 'not_connected');
  assert.equal(wProdFilteredStatus.syncRecords.length, 0);

  // Worker multi-address profile update & broker dossier verification
  const wProfiles = await (
    await worker.fetch(
      new Request('https://yourmarketgateway.com/api/admin/partnerships/profiles', {
        headers: { Authorization: `Bearer ${token}` },
      }),
      prodWorkerEnv
    )
  ).json() as any;
  const wCorp = wProfiles.profiles.find((p: any) => p.profile_type === 'corporate');

  const wUpdateProf = await worker.fetch(
    new Request('https://yourmarketgateway.com/api/admin/partnerships/profiles', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        id: wCorp.id,
        correspondence_address: 'Worker Suite 99, London EC2N 4BQ',
        courier_address: 'Worker Courier Desk, London E14 5AB',
        default_address_type: 'correspondence',
      }),
    }),
    prodWorkerEnv
  );
  assert.equal(wUpdateProf.status, 200);

  const wDash = await (
    await worker.fetch(
      new Request('https://yourmarketgateway.com/api/admin/partnerships/dashboard?q=pepperstone', {
        headers: { Authorization: `Bearer ${token}` },
      }),
      prodWorkerEnv
    )
  ).json() as any;
  const wPep = wDash.brokers.find((b: any) => b.broker_slug === 'pepperstone');
  const wDossier = await (
    await worker.fetch(
      new Request(
        `https://yourmarketgateway.com/api/admin/partnerships/brokers/${wPep.broker_id}?profileType=corporate&addressType=courier`,
        { headers: { Authorization: `Bearer ${token}` } }
      ),
      prodWorkerEnv
    )
  ).json() as any;
  assert.equal(wDossier.applicationPackage.selectedAddressType, 'courier');
  assert.equal(wDossier.applicationPackage.selectedAddressValue, 'Worker Courier Desk, London E14 5AB');
  assert.equal(wDossier.applicationPackage.portableAssistantPackage.schemaVersion, 'ymg-assisted-application-v1');
  // Production Worker exposes zero mock records on the dossier
  assert.equal(wDossier.impactSyncRecords.length, 0);

  // Preserved affiliate links intact on Worker
  const wIc = await (await worker.fetch(new Request('https://yourmarketgateway.com/api/public/brokers/ic-markets?country=GB'), prodWorkerEnv)).json() as any;
  assert.equal(wIc.broker.official_website, 'https://ic.com/?camp=26058');

  sqlite.close();
});

test('14. Migration 0004 full owner-data preservation & live backward compatibility with currently deployed Phase 4A.1 Worker', async () => {
  const sqlite = new Database(':memory:');
  sqlite.pragma('foreign_keys = ON');
  sqlite.exec(fs.readFileSync(path.resolve(process.cwd(), 'cloudflare/d1/0001_schema.sql'), 'utf8'));
  sqlite.exec(fs.readFileSync(path.resolve(process.cwd(), 'cloudflare/d1/0002_seed.sql'), 'utf8'));
  sqlite.exec(fs.readFileSync(path.resolve(process.cwd(), 'cloudflare/d1/0003_phase4a_partnerships.sql'), 'utf8'));

  // Populate comprehensive simulated owner-entered Phase 4A.1 production data BEFORE running 0004
  sqlite
    .prepare(
      `UPDATE partner_profiles
       SET registered_address = '77 Gracechurch Street, London EC3V 0AS, UK',
           company_registration_number = 'UK-12345678',
           business_email = 'owner@yourmarketgateway.com',
           business_phone = '+44 20 7946 0001'
       WHERE slug = 'topquest-limited-corporate'`
    )
    .run();

  sqlite
    .prepare(
      `UPDATE marketing_channels
       SET description = 'Owner-edited YMG website description',
           audience_size_verified = '4,200 monthly sessions'
       WHERE slug = 'your-market-gateway'`
    )
    .run();

  const pepId = (sqlite.prepare("SELECT id FROM brokers WHERE slug = 'pepperstone'").get() as { id: number }).id;
  const igId = (sqlite.prepare("SELECT id FROM brokers WHERE slug = 'ig'").get() as { id: number }).id;

  sqlite
    .prepare(
      `UPDATE broker_affiliate_intelligence
       SET lifecycle_state = 'application_submitted',
           recommended_next_action = 'Await Pepperstone review (5 working days)',
           research_limitations = 'Owner custom research note'
       WHERE broker_id = ?`
    )
    .run(pepId);

  sqlite
    .prepare(
      `INSERT INTO broker_partnerships (
         broker_id, relationship_name, programme_operator, contracting_counterparty,
         applicant_type, applicant_identity, provenance, is_existing_relationship,
         external_affiliate_id, lifecycle_state, commercial_model, notes
       ) VALUES (?, 'Owner Custom Pepperstone Record', 'Pepperstone', 'Pepperstone Limited',
                 'corporate', 'Topquest Limited', 'ymg_application', 0, 'PEP-OWNER-99',
                 'application_submitted', 'cpa', 'Owner entered before 0004')`
    )
    .run(pepId);

  // Bootstrap the authentic Phase 4A.1 Worker fixture BEFORE applying 0004 to create an owner-enabled affiliate link
  const pre4bWorkerMod = await import('./fixtures/phase4a1-worker/index.ts');
  const pre4bWorker = pre4bWorkerMod.default;
  const compatEnv: WorkerEnv = {
    DB: createMockD1(sqlite),
    APP_URL: 'https://yourmarketgateway.com',
    YMG_SESSION_SECRET: 'test-session-secret-compat-0123456789abcdef',
    YMG_ADMIN_BOOTSTRAP_SECRET: 'test-bootstrap-secret-compat-0123456789',
  };

  const boot4a1 = await pre4bWorker.fetch(
    new Request('https://yourmarketgateway.com/api/admin/auth/bootstrap', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'compat-admin@yourmarketgateway.com',
        displayName: 'Compat Admin',
        password: 'CompatStrongPassword!2026',
        bootstrapSecret: compatEnv.YMG_ADMIN_BOOTSTRAP_SECRET,
      }),
    }),
    compatEnv
  );
  assert.equal(boot4a1.status, 201);
  const { token: token4a1 } = (await boot4a1.json()) as { token: string };

  const pre4bSaveLink = await pre4bWorker.fetch(
    new Request(`https://yourmarketgateway.com/api/admin/partnerships/brokers/${igId}/affiliate-link`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token4a1}` },
      body: JSON.stringify({
        referralUrl: 'https://example-partner.test/ig-owner',
        approvalStatus: 'approved',
        applicantType: 'corporate',
        enabled: true,
        externalAffiliateId: 'OWNER-IG-PRE4B',
      }),
    }),
    compatEnv
  );
  assert.equal(pre4bSaveLink.status, 200);
  const pre4bLinkCode = ((await pre4bSaveLink.json()) as any).affiliateLink.referralCode as string;
  assert.ok(pre4bLinkCode);

  // Execute additive migration 0004 on top of the live Phase 4A.1 database
  sqlite.exec(fs.readFileSync(path.resolve(process.cwd(), 'cloudflare/d1/0004_phase4b_assisted_applications.sql'), 'utf8'));

  // 1. Assert 100% preservation of all owner-entered data
  const profAfter = sqlite
    .prepare(
      "SELECT registered_address, company_registration_number, business_email, business_phone, correspondence_address, courier_address, default_address_type FROM partner_profiles WHERE slug = 'topquest-limited-corporate'"
    )
    .get() as any;
  assert.equal(profAfter.registered_address, '77 Gracechurch Street, London EC3V 0AS, UK');
  assert.equal(profAfter.company_registration_number, 'UK-12345678');
  assert.equal(profAfter.business_email, 'owner@yourmarketgateway.com');
  assert.equal(profAfter.business_phone, '+44 20 7946 0001');
  assert.equal(profAfter.default_address_type, 'registered');

  const chanAfter = sqlite
    .prepare("SELECT description, audience_size_verified, is_archived FROM marketing_channels WHERE slug = 'your-market-gateway'")
    .get() as any;
  assert.equal(chanAfter.description, 'Owner-edited YMG website description');
  assert.equal(chanAfter.audience_size_verified, '4,200 monthly sessions');
  assert.equal(chanAfter.is_archived, 0);

  const pepIntelAfter = sqlite
    .prepare('SELECT lifecycle_state, recommended_next_action, research_limitations FROM broker_affiliate_intelligence WHERE broker_id = ?')
    .get(pepId) as any;
  assert.equal(pepIntelAfter.lifecycle_state, 'application_submitted');
  assert.equal(pepIntelAfter.recommended_next_action, 'Await Pepperstone review (5 working days)');
  assert.equal(pepIntelAfter.research_limitations, 'Owner custom research note');

  const partnershipAfter = sqlite
    .prepare("SELECT relationship_name, external_affiliate_id, notes FROM broker_partnerships WHERE external_affiliate_id = 'PEP-OWNER-99'")
    .get() as any;
  assert.equal(partnershipAfter.relationship_name, 'Owner Custom Pepperstone Record');
  assert.equal(partnershipAfter.notes, 'Owner entered before 0004');

  const linkAfter = sqlite
    .prepare('SELECT destination_url, link_enabled FROM referral_links WHERE referral_code = ?')
    .get(pre4bLinkCode) as any;
  assert.equal(linkAfter.destination_url, 'https://example-partner.test/ig-owner');
  assert.equal(linkAfter.link_enabled, 1);

  // Existing IC Markets, Blueberry Markets, Tickmill links completely untouched
  const icUrl = (sqlite.prepare("SELECT official_website FROM brokers WHERE slug = 'ic-markets'").get() as any).official_website;
  const bbUrl = (sqlite.prepare("SELECT official_website FROM brokers WHERE slug = 'blueberry-markets'").get() as any).official_website;
  const tmUrl = (sqlite.prepare("SELECT official_website FROM brokers WHERE slug = 'tickmill'").get() as any).official_website;
  assert.equal(icUrl, 'https://ic.com/?camp=26058');
  assert.equal(bbUrl, 'https://portal.blueberrymarkets.com/rc/6gklvo990h');
  assert.equal(tmUrl, 'https://go.tickmill.com/visit/?bta=37570&brand=tickmill');

  // 2. Verify live backward compatibility of the currently deployed Phase 4A.1 Worker against the 0004-migrated D1 DB
  // (This mirrors the exact deployment window AFTER running 0004 remotely and BEFORE wrangler deploy finishes.)
  const healthRes = await pre4bWorker.fetch(new Request('https://yourmarketgateway.com/api/health'), compatEnv);
  assert.equal(healthRes.status, 200);

  const pubIcRes = await pre4bWorker.fetch(new Request('https://yourmarketgateway.com/api/public/brokers/ic-markets?country=GB'), compatEnv);
  assert.equal(pubIcRes.status, 200);
  assert.equal(((await pubIcRes.json()) as any).broker.official_website, 'https://ic.com/?camp=26058');

  const redirAfter0004 = await pre4bWorker.fetch(
    new Request(`https://yourmarketgateway.com/api/referrals/go/${pre4bLinkCode}`),
    compatEnv
  );
  assert.equal(redirAfter0004.status, 302);
  assert.equal(redirAfter0004.headers.get('location'), 'https://example-partner.test/ig-owner');

  const dash4a1 = await pre4bWorker.fetch(
    new Request('https://yourmarketgateway.com/api/admin/partnerships/dashboard', {
      headers: { Authorization: `Bearer ${token4a1}` },
    }),
    compatEnv
  );
  assert.equal(dash4a1.status, 200);
  assert.equal(((await dash4a1.json()) as any).metrics.totalBrokersInUniverse, 95);

  const dossier4a1 = await pre4bWorker.fetch(
    new Request(`https://yourmarketgateway.com/api/admin/partnerships/brokers/${pepId}`, {
      headers: { Authorization: `Bearer ${token4a1}` },
    }),
    compatEnv
  );
  assert.equal(dossier4a1.status, 200);

  const nets4a1 = await pre4bWorker.fetch(
    new Request('https://yourmarketgateway.com/api/admin/partnerships/networks', {
      headers: { Authorization: `Bearer ${token4a1}` },
    }),
    compatEnv
  );
  assert.equal(nets4a1.status, 200);

  const profs4a1 = await pre4bWorker.fetch(
    new Request('https://yourmarketgateway.com/api/admin/partnerships/profiles', {
      headers: { Authorization: `Bearer ${token4a1}` },
    }),
    compatEnv
  );
  assert.equal(profs4a1.status, 200);

  const corpRow4a1 = ((await profs4a1.json()) as any).profiles.find((p: any) => p.profile_type === 'corporate');
  const putProf4a1 = await pre4bWorker.fetch(
    new Request('https://yourmarketgateway.com/api/admin/partnerships/profiles', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token4a1}` },
      body: JSON.stringify({
        id: corpRow4a1.id,
        authorised_representative: 'Director During Upgrade Window',
      }),
    }),
    compatEnv
  );
  assert.equal(putProf4a1.status, 200);

  sqlite.close();
});



