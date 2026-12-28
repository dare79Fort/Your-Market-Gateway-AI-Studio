import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { createApp } from '../server.ts';
import worker from '../worker/index.ts';
import type { D1Database, D1PreparedStatement, WorkerEnv } from '../worker/db.ts';
import {
  STAGE2_LEGAL_ENTITIES,
  COVERAGE_EVIDENCE_RECORDS,
} from '../server/db/seedJurisdictionCoverage.ts';
import { initDatabase } from '../server/db/schema.ts';
import { seedDatabaseIfEmpty } from '../server/db/seed.ts';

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

async function expressGet(urlPath: string): Promise<{ status: number; text: string; json: any }> {
  const res = await fetch(`${baseUrl}${urlPath}`);
  const text = await res.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: res.status, text, json };
}

async function workerGet(urlPath: string): Promise<{ status: number; text: string; json: any }> {
  const req = new Request(`https://yourmarketgateway.com${urlPath}`, { method: 'GET' });
  const res = await worker.fetch(req, workerEnv);
  const text = await res.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: res.status, text, json };
}

test.before(async () => {
  const appCtx = await createApp(':memory:');
  db = appCtx.db;
  server = http.createServer(appCtx.app);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = server.address();
  if (!addr || typeof addr === 'string') throw new Error('Failed to bind test server');
  baseUrl = `http://127.0.0.1:${addr.port}`;

  workerEnv = {
    DB: createMockD1(db),
    ASSETS: {
      fetch: async () => new Response('<html><body>SPA</body></html>', { status: 200 }),
    },
    APP_URL: 'https://yourmarketgateway.com',
  };
});

test.after(async () => {
  if (server) {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
  if (db) {
    db.close();
  }
});

test('P4B8-1. Target jurisdictions upgraded cleanly and zero non-restricted jurisdictions have zero available brokers', async () => {
  const rows = db
    .prepare(
      `SELECT j.iso2, j.name, j.research_status, j.commercial_enabled,
              SUM(CASE WHEN e.eligibility_status = 'verified_available' AND b.publication_status = 'published' THEN 1 ELSE 0 END) as avail
       FROM jurisdictions j
       LEFT JOIN broker_jurisdiction_eligibility e ON e.jurisdiction_id = j.id
       LEFT JOIN brokers b ON b.id = e.broker_id
       WHERE j.publication_status = 'published'
       GROUP BY j.id`
    )
    .all() as Array<{ iso2: string; name: string; research_status: string; commercial_enabled: number; avail: number }>;

  const byIso = new Map(rows.map((r) => [r.iso2, r]));

  // Upgraded markets
  assert.equal(byIso.get('NG')?.research_status, 'verified_comparison');
  assert.equal(byIso.get('MX')?.research_status, 'verified_comparison');
  assert.equal(byIso.get('BR')?.research_status, 'verified_comparison');
  assert.equal(byIso.get('MY')?.research_status, 'verified_comparison');
  assert.equal(byIso.get('BM')?.research_status, 'verified_brokers');

  // Commercial switches strictly remain disabled (0)
  for (const iso of ['NG', 'MX', 'BR', 'MY', 'BM']) {
    assert.equal(byIso.get(iso)?.commercial_enabled, 0, `${iso} commercial_enabled must remain 0`);
  }

  // Zero-available jurisdictions must ONLY be the 3 genuinely restricted offshore registries
  const zeroAvail = rows.filter((r) => r.avail === 0);
  assert.deepEqual(
    zeroAvail.map((r) => r.iso2).sort(),
    ['KM', 'LC', 'VC'],
    'Only restricted offshore registries (KM, LC, VC) should have 0 verified_available brokers'
  );
  for (const r of zeroAvail) {
    assert.equal(r.research_status, 'restricted');
  }
});

test('P4B8-2. All 11 Stage 2 missing regulated overseas legal entities, active licences, and Bermuda BMA regulator exist', () => {
  const bma = db.prepare("SELECT * FROM regulators WHERE slug = 'bma-bm'").get() as any;
  assert.ok(bma, 'Bermuda Monetary Authority (bma-bm) regulator must exist');
  assert.equal(bma.abbreviation, 'BMA');

  for (const ent of STAGE2_LEGAL_ENTITIES) {
    const row = db
      .prepare(
        `SELECT le.slug, le.legal_name, le.verification_status, le.commercial_enabled,
                rl.licence_number, rl.status as licence_status, r.slug as regulator_slug,
                b.slug as broker_slug, j.iso2
         FROM legal_entities le
         JOIN brokers b ON b.id = le.broker_id
         JOIN jurisdictions j ON j.id = le.jurisdiction_id
         JOIN regulatory_licences rl ON rl.legal_entity_id = le.id
         JOIN regulators r ON r.id = rl.regulator_id
         WHERE le.slug = ?`
      )
      .get(ent.slug) as any;

    assert.ok(row, `Stage 2 legal entity ${ent.slug} must exist with active licence`);
    assert.equal(row.broker_slug, ent.broker_slug);
    assert.equal(row.legal_name, ent.legal_name);
    assert.equal(row.iso2, ent.jurisdiction_iso2);
    assert.equal(row.regulator_slug, ent.regulator_slug);
    assert.equal(row.licence_number, ent.licence_number);
    assert.equal(row.licence_status, 'active');
    assert.equal(row.verification_status, 'verified');
    assert.equal(row.commercial_enabled, 0);
  }
});

test('P4B8-3. Nigeria (NG), Mexico (MX), Brazil (BR), and Malaysia (MY) mappings preserve restrictions, CVM stop orders, and ModMount prohibition', () => {
  const getMap = (iso2: string) => {
    const rows = db
      .prepare(
        `SELECT b.slug as broker_slug, b.publication_status, e.eligibility_status,
                e.commercial_promotion_permitted, e.products_available_json,
                e.consumer_protection_summary, le.slug as entity_slug, ej.iso2 as entity_iso2
         FROM broker_jurisdiction_eligibility e
         JOIN jurisdictions j ON j.id = e.jurisdiction_id
         JOIN brokers b ON b.id = e.broker_id
         LEFT JOIN legal_entities le ON le.id = e.legal_entity_id
         LEFT JOIN jurisdictions ej ON ej.id = le.jurisdiction_id
         WHERE j.iso2 = ?`
      )
      .all(iso2) as any[];
    return new Map(rows.map((r) => [r.broker_slug, r]));
  };

  // Nigeria
  const ng = getMap('NG');
  const ngAvail = [...ng.values()].filter((r) => r.eligibility_status === 'verified_available' && r.publication_status === 'published');
  assert.equal(ngAvail.length, 60, 'Nigeria should have 60 verified_available overseas-regulated brokers');
  assert.equal(ng.get('modmount')?.eligibility_status, 'prohibited', 'ModMount must remain prohibited in NG');
  assert.equal(ng.get('hfm')?.eligibility_status, 'informational_only', 'HFM must be informational_only in NG');
  assert.equal(ng.get('xtb')?.eligibility_status, 'unverified', 'XTB must be deferred/unverified in NG');
  for (const rSlug of ['etoro', 'oanda', 'forex-com', 'city-index', 'cmc-markets', 'swissquote', 'saxo']) {
    assert.equal(ng.get(rSlug)?.eligibility_status, 'restricted', `${rSlug} must be restricted in NG`);
  }
  assert.equal(ng.get('pepperstone')?.entity_slug, 'pepperstone-bs');
  assert.equal(ng.get('ig')?.entity_slug, 'ig-bm');
  assert.equal(ng.get('vantage-fx')?.entity_slug, 'vantage-vu');
  for (const row of ng.values()) {
    assert.equal(row.commercial_promotion_permitted, 0, 'No NG mapping may auto-enable commercial promotion');
  }

  // Mexico
  const mx = getMap('MX');
  const mxAvail = [...mx.values()].filter((r) => r.eligibility_status === 'verified_available' && r.publication_status === 'published');
  assert.equal(mxAvail.length, 63, 'Mexico should have 63 verified_available overseas-regulated brokers');
  assert.equal(mx.get('saxo')?.eligibility_status, 'restricted');
  assert.equal(mx.get('hfm')?.eligibility_status, 'informational_only');
  assert.equal(mx.get('xtb')?.entity_slug, 'xtb-bz');
  assert.equal(mx.get('oanda')?.entity_slug, 'oanda-vg');

  // Brazil
  const br = getMap('BR');
  const brAvail = [...br.values()].filter((r) => r.eligibility_status === 'verified_available' && r.publication_status === 'published');
  assert.equal(brAvail.length, 37, 'Brazil should have 37 clean verified_available reverse-solicitation brokers (including IBKR LLC)');
  assert.equal(br.get('xp-investimentos')?.eligibility_status, 'informational_only');

  // Interactive Brokers in Brazil: verified_available for securities/ETFs/options/futures/bonds/spot FX via US LLC, NO retail OTC CFDs, commercial_promotion_permitted = 0
  const ibkrBr = br.get('interactive-brokers');
  assert.equal(ibkrBr?.eligibility_status, 'verified_available', 'Interactive Brokers must be verified_available in BR');
  assert.equal(ibkrBr?.entity_slug, 'ibkr-llc-us');
  assert.equal(ibkrBr?.commercial_promotion_permitted, 0);
  const ibkrBrProducts = JSON.parse(ibkrBr?.products_available_json || '[]');
  assert.ok(!ibkrBrProducts.includes('cfds'), 'Interactive Brokers LLC Brazil must exclude retail OTC CFDs');
  assert.ok(ibkrBrProducts.includes('equities') && ibkrBrProducts.includes('etfs'), 'Interactive Brokers LLC Brazil must include equities & ETFs');
  assert.match(ibkrBr?.consumer_protection_summary || '', /SIPC/i);
  assert.match(ibkrBr?.consumer_protection_summary || '', /NOT authorised by CVM/i);

  const etoroBrProducts = JSON.parse(br.get('etoro')?.products_available_json || '[]');
  assert.ok(!etoroBrProducts.includes('cfds'), 'eToro Brazil must exclude CFDs');
  assert.ok(etoroBrProducts.includes('equities'), 'eToro Brazil includes equities');

  for (const stopBroker of ['vantage-fx', 'oanda', 'fxpro', 'deriv', 'xm', 'exness', 'ic-markets', 'pepperstone', 'tickmill', 'atfx']) {
    const row = br.get(stopBroker);
    assert.equal(row?.eligibility_status, 'informational_only', `CVM Stop-Order broker ${stopBroker} must be informational_only in BR`);
    assert.match(row?.consumer_protection_summary || '', /CVM STOP ORDER/i);
  }
  for (const restrictedBr of ['capital-com', 'xtb', 'ig', 'saxo']) {
    assert.equal(br.get(restrictedBr)?.eligibility_status, 'restricted', `${restrictedBr} must be restricted in BR`);
  }

  // Malaysia
  const my = getMap('MY');
  const myAvail = [...my.values()].filter((r) => r.eligibility_status === 'verified_available' && r.publication_status === 'published');
  assert.equal(myAvail.length, 38, 'Malaysia should have 38 verified_available overseas-regulated brokers');
  // Preserve Labuan FSA existing rows + Juno Markets prohibition
  for (const labuanBroker of ['deriv', 'amana-capital', 'tradeview-forex']) {
    assert.equal(my.get(labuanBroker)?.eligibility_status, 'informational_only', `Labuan row ${labuanBroker} must be preserved in MY`);
  }
  assert.equal(my.get('juno-markets')?.eligibility_status, 'prohibited', 'Juno Markets prohibition must be preserved in MY');
});

test('P4B8-4. Express and Cloudflare Worker public APIs return 1:1 parity across country pages, broker filters, compare, and sitemap', async () => {
  for (const slug of ['nigeria', 'mexico', 'brazil', 'malaysia', 'bermuda']) {
    const [ex, wk] = await Promise.all([
      expressGet(`/api/public/jurisdictions/${slug}`),
      workerGet(`/api/public/jurisdictions/${slug}`),
    ]);
    assert.equal(ex.status, 200, `Express jurisdiction ${slug} must return 200`);
    assert.equal(wk.status, 200, `Worker jurisdiction ${slug} must return 200`);
    assert.equal(ex.json.jurisdiction.research_status, wk.json.jurisdiction.research_status);
    assert.equal(ex.json.brokers.length, wk.json.brokers.length, `Parity mismatch in brokers count for ${slug}`);

    if (slug === 'nigeria') {
      const exPep = ex.json.brokers.find((b: any) => b.broker_slug === 'pepperstone');
      const wkPep = wk.json.brokers.find((b: any) => b.broker_slug === 'pepperstone');
      assert.equal(exPep.isLocallyRegulated, false);
      assert.equal(wkPep.isLocallyRegulated, false);
      assert.equal(exPep.entity_home_country_iso2, 'BS');
      assert.equal(wkPep.entity_home_country_iso2, 'BS');
    }
    if (slug === 'bermuda') {
      const exIg = ex.json.brokers.find((b: any) => b.broker_slug === 'ig');
      assert.equal(exIg.isLocallyRegulated, true);
      assert.equal(exIg.entity_home_country_iso2, 'BM');
    }
  }

  // Broker directory filters using canonical lowercase product slugs
  const [exNgFx, wkNgFx] = await Promise.all([
    expressGet('/api/public/brokers?country=NG&product=forex'),
    workerGet('/api/public/brokers?country=NG&product=forex'),
  ]);
  assert.equal(exNgFx.status, 200);
  assert.equal(wkNgFx.status, 200);
  assert.equal(exNgFx.json.total, wkNgFx.json.total);
  assert.ok(exNgFx.json.total >= 60, `Expected >= 60 NG forex brokers, got ${exNgFx.json.total}`);
  const pepCtx = exNgFx.json.brokers.find((b: any) => b.slug === 'pepperstone')?.jurisdictionContext;
  assert.equal(pepCtx?.isLocallyRegulated, false);
  assert.equal(pepCtx?.entityHomeCountryIso2, 'BS');

  // Comparison endpoint parity for NG
  const [exCmp, wkCmp] = await Promise.all([
    expressGet('/api/public/compare?brokers=pepperstone,tickmill,fp-markets&country=NG'),
    workerGet('/api/public/compare?brokers=pepperstone,tickmill,fp-markets&country=NG'),
  ]);
  assert.equal(exCmp.status, 200);
  assert.equal(wkCmp.status, 200);
  assert.equal(exCmp.json.brokers.length, 3);
  assert.equal(wkCmp.json.brokers.length, 3);
  assert.equal(exCmp.json.brokers[0].entityContext.eligibilityStatus, 'verified_available');
  assert.equal(wkCmp.json.brokers[0].entityContext.eligibilityStatus, 'verified_available');

  // Sitemap now includes Nigeria, Mexico, Brazil, Malaysia, and Bermuda
  const [exMap, wkMap] = await Promise.all([expressGet('/sitemap.xml'), workerGet('/sitemap.xml')]);
  assert.equal(exMap.status, 200);
  assert.equal(wkMap.status, 200);
  for (const slug of ['nigeria', 'mexico', 'brazil', 'malaysia', 'bermuda']) {
    assert.ok(exMap.text.includes(`/${slug}</loc>`), `Express sitemap must include ${slug}`);
    assert.ok(wkMap.text.includes(`/${slug}</loc>`), `Worker sitemap must include ${slug}`);
  }
});

test('P4B8-5. Migration 0008 is strictly additive, idempotent, and preserves existing partnerships, referral links, commercial flags, and evidence dates', () => {
  const migrationPath = path.resolve(
    process.cwd(),
    'cloudflare',
    'd1',
    '0008_jurisdiction_coverage_improvement.sql'
  );
  assert.ok(fs.existsSync(migrationPath), '0008_jurisdiction_coverage_improvement.sql must exist');
  const sql = fs.readFileSync(migrationPath, 'utf8');

  // Safety checks: zero destructive SQL or transaction wrappers forbidden by D1 --file
  assert.ok(!/\bDROP\s+TABLE\b/i.test(sql), 'Migration 0008 must never DROP tables');
  assert.ok(!/\bDELETE\s+FROM\b/i.test(sql), 'Migration 0008 must never DELETE rows');
  assert.ok(!/\bBEGIN\s+TRANSACTION\b/i.test(sql), 'Migration 0008 must not contain BEGIN TRANSACTION for D1 --file');

  // Simulate a pre-0008 production SQLite DB (rollback NG/MX/BR/MY/BM + Stage 2 entities + new evidence)
  const preDb = initDatabase(':memory:');
  seedDatabaseIfEmpty(preDb);

  // Strip Stage 1/2 additions to simulate an authentic pre-0008 production snapshot
  preDb.exec(`
    DELETE FROM evidence_records WHERE created_by = 'ymg-coverage-improvement';
    DELETE FROM broker_jurisdiction_eligibility
     WHERE jurisdiction_id IN (SELECT id FROM jurisdictions WHERE iso2 IN ('NG','MX','BR','MY','BM'))
       AND NOT (
         (jurisdiction_id = (SELECT id FROM jurisdictions WHERE iso2 = 'NG') AND broker_id = (SELECT id FROM brokers WHERE slug = 'modmount'))
         OR (jurisdiction_id = (SELECT id FROM jurisdictions WHERE iso2 = 'BR') AND broker_id = (SELECT id FROM brokers WHERE slug = 'xp-investimentos'))
         OR (jurisdiction_id = (SELECT id FROM jurisdictions WHERE iso2 = 'MY') AND broker_id IN (SELECT id FROM brokers WHERE slug IN ('deriv','amana-capital','tradeview-forex','juno-markets','ifc-markets')))
       );
    UPDATE broker_jurisdiction_eligibility
       SET eligibility_status = 'unverified'
     WHERE jurisdiction_id = (SELECT id FROM jurisdictions WHERE iso2 = 'BR')
       AND broker_id = (SELECT id FROM brokers WHERE slug = 'xp-investimentos');
    DELETE FROM regulatory_licences WHERE legal_entity_id IN (SELECT id FROM legal_entities WHERE slug IN (${STAGE2_LEGAL_ENTITIES.map((e) => `'${e.slug}'`).join(',')}));
    DELETE FROM legal_entities WHERE slug IN (${STAGE2_LEGAL_ENTITIES.map((e) => `'${e.slug}'`).join(',')});
    DELETE FROM regulators WHERE slug = 'bma-bm';
    DELETE FROM jurisdictions WHERE iso2 = 'BM';
    UPDATE jurisdictions SET research_status = 'research_only', last_verified_at = '2026-12-07' WHERE iso2 IN ('NG','MX');
    UPDATE jurisdictions SET research_status = 'verified_info', last_verified_at = '2026-12-07' WHERE iso2 = 'BR';
    UPDATE jurisdictions SET research_status = 'verified_brokers', last_verified_at = '2026-12-07' WHERE iso2 = 'MY';
  `);

  // Simulate live production state that MUST be preserved untouched:
  // 1) A saved referral link on Vantage (disabled / unpublished)
  // 2) Existing evidence records & their original verification dates
  // 3) Existing broker partnerships count
  const prePartnerships = (preDb.prepare('SELECT COUNT(*) as c FROM broker_partnerships').get() as { c: number }).c;
  const preReferralLinks = (preDb.prepare('SELECT COUNT(*) as c FROM referral_links').get() as { c: number }).c;
  const preEvidenceCount = (preDb.prepare('SELECT COUNT(*) as c FROM evidence_records').get() as { c: number }).c;
  const preSampleEvidenceDate = (
    preDb.prepare("SELECT verification_date FROM evidence_records WHERE created_by != 'ymg-coverage-improvement' ORDER BY id ASC LIMIT 1").get() as {
      verification_date: string;
    }
  ).verification_date;

  // Apply migration 0008 once
  preDb.exec(sql);

  const afterFirstEntities = (preDb.prepare('SELECT COUNT(*) as c FROM legal_entities').get() as { c: number }).c;
  const afterFirstElig = (preDb.prepare('SELECT COUNT(*) as c FROM broker_jurisdiction_eligibility').get() as { c: number }).c;
  const afterFirstEvidence = (preDb.prepare('SELECT COUNT(*) as c FROM evidence_records').get() as { c: number }).c;

  // Apply migration 0008 a SECOND time to prove strict idempotency
  preDb.exec(sql);

  assert.equal((preDb.prepare('SELECT COUNT(*) as c FROM legal_entities').get() as { c: number }).c, afterFirstEntities);
  assert.equal((preDb.prepare('SELECT COUNT(*) as c FROM broker_jurisdiction_eligibility').get() as { c: number }).c, afterFirstElig);
  assert.equal((preDb.prepare('SELECT COUNT(*) as c FROM evidence_records').get() as { c: number }).c, afterFirstEvidence);

  // Verify exact additive delta & zero collateral mutations
  assert.equal(afterFirstEvidence, preEvidenceCount + COVERAGE_EVIDENCE_RECORDS.length);
  assert.equal((preDb.prepare('SELECT COUNT(*) as c FROM broker_partnerships').get() as { c: number }).c, prePartnerships);
  assert.equal((preDb.prepare('SELECT COUNT(*) as c FROM referral_links').get() as { c: number }).c, preReferralLinks);
  const postSampleEvidenceDate = (
    preDb.prepare("SELECT verification_date FROM evidence_records WHERE created_by != 'ymg-coverage-improvement' ORDER BY id ASC LIMIT 1").get() as {
      verification_date: string;
    }
  ).verification_date;
  assert.equal(postSampleEvidenceDate, preSampleEvidenceDate, 'Existing evidence verification dates must be preserved');

  // Verify upgraded classifications after 0008
  assert.equal((preDb.prepare("SELECT research_status FROM jurisdictions WHERE iso2 = 'NG'").get() as any).research_status, 'verified_comparison');
  assert.equal((preDb.prepare("SELECT research_status FROM jurisdictions WHERE iso2 = 'MX'").get() as any).research_status, 'verified_comparison');
  assert.equal((preDb.prepare("SELECT research_status FROM jurisdictions WHERE iso2 = 'BR'").get() as any).research_status, 'verified_comparison');
  assert.equal((preDb.prepare("SELECT research_status FROM jurisdictions WHERE iso2 = 'MY'").get() as any).research_status, 'verified_comparison');
  assert.equal((preDb.prepare("SELECT research_status FROM jurisdictions WHERE iso2 = 'BM'").get() as any).research_status, 'verified_brokers');

  preDb.close();

  // Also verify the complete sequential Cloudflare D1 production migration chain 0001 -> 0008 (x2 idempotent)
  const chainDb = new Database(':memory:');
  chainDb.pragma('foreign_keys = ON');
  for (const file of [
    '0001_schema.sql',
    '0002_seed.sql',
    '0003_phase4a_partnerships.sql',
    '0004_phase4b_assisted_applications.sql',
    '0005_phase4b3_automation_integrations.sql',
    '0006_phase4b5_cellxpert_postbacks.sql',
    '0007_phase4b7_freshness_governance.sql',
    '0008_jurisdiction_coverage_improvement.sql',
    '0008_jurisdiction_coverage_improvement.sql',
  ]) {
    const fileSql = fs.readFileSync(path.resolve(process.cwd(), 'cloudflare', 'd1', file), 'utf8');
    chainDb.exec(fileSql);
  }
  const chainCounts = chainDb
    .prepare(
      `SELECT
         (SELECT COUNT(*) FROM jurisdictions WHERE publication_status = 'published') as jurisdictions,
         (SELECT COUNT(*) FROM regulators) as regulators,
         (SELECT COUNT(*) FROM broker_jurisdiction_eligibility WHERE commercial_promotion_permitted = 1) as commercial_promoted,
         (SELECT COUNT(*) FROM broker_jurisdiction_eligibility e JOIN jurisdictions j ON j.id = e.jurisdiction_id WHERE j.iso2 = 'NG' AND e.eligibility_status = 'verified_available') as ng_avail`
    )
    .get() as any;
  assert.equal(chainCounts.jurisdictions, 39);
  assert.equal(chainCounts.regulators, 40);
  assert.equal(chainCounts.commercial_promoted, 0);
  assert.equal(chainCounts.ng_avail, 60);
  const chainBrIbkr = chainDb
    .prepare(
      `SELECT e.eligibility_status, e.commercial_promotion_permitted
       FROM broker_jurisdiction_eligibility e
       JOIN brokers b ON b.id = e.broker_id
       JOIN jurisdictions j ON j.id = e.jurisdiction_id
       WHERE b.slug = 'interactive-brokers' AND j.iso2 = 'BR'`
    )
    .get() as any;
  assert.equal(chainBrIbkr?.eligibility_status, 'verified_available');
  assert.equal(chainBrIbkr?.commercial_promotion_permitted, 0);
  chainDb.close();
});

test('P4B8-6. 100% of verified_available mappings across NG, MX, BR, MY, and BM are traceable to verified contracting-entity and acceptance evidence', () => {
  const missingTraceability = db
    .prepare(
      `SELECT DISTINCT b.slug as broker_slug, le.slug as entity_slug
       FROM broker_jurisdiction_eligibility bje
       JOIN jurisdictions j ON j.id = bje.jurisdiction_id
       JOIN brokers b ON b.id = bje.broker_id
       JOIN legal_entities le ON le.id = bje.legal_entity_id
       WHERE j.iso2 IN ('NG','MX','BR','MY','BM')
         AND bje.eligibility_status = 'verified_available'
         AND b.publication_status = 'published'
         AND NOT EXISTS (
           SELECT 1 FROM evidence_records er
           WHERE er.legal_entity_id = le.id
             AND er.evidence_status = 'verified'
         )`
    )
    .all() as Array<{ broker_slug: string; entity_slug: string }>;

  assert.deepEqual(
    missingTraceability,
    [],
    `Every verified_available contracting entity must have verified evidence: missing ${JSON.stringify(missingTraceability)}`
  );

  // Explicit IBKR official country list evidence linked to Brazil & ibkr-llc-us
  const ibkrBrEvidence = db
    .prepare(
      `SELECT er.source_url, er.verified_fact
       FROM evidence_records er
       JOIN brokers b ON b.id = er.broker_id
       JOIN legal_entities le ON le.id = er.legal_entity_id
       JOIN jurisdictions j ON j.id = er.jurisdiction_id
       WHERE b.slug = 'interactive-brokers'
         AND le.slug = 'ibkr-llc-us'
         AND j.iso2 = 'BR'
         AND er.source_url LIKE '%open-account-country-list.php%'`
    )
    .get() as any;
  assert.ok(ibkrBrEvidence, 'Interactive Brokers Brazil must link to official open-account-country-list.php evidence');

  // All newly added coverage evidence URLs must be valid HTTPS URLs
  const invalidUrls = db
    .prepare(
      `SELECT source_url FROM evidence_records
       WHERE created_by = 'ymg-coverage-improvement'
         AND source_url NOT LIKE 'https://%'`
    )
    .all();
  assert.equal(invalidUrls.length, 0, 'All new evidence URLs must use HTTPS');
});
