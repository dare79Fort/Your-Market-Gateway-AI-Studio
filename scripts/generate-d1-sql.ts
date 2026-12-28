import fs from 'node:fs';
import path from 'node:path';
import { initDatabase } from '../server/db/schema.ts';
import { seedDatabaseIfEmpty } from '../server/db/seed.ts';
import {
  COVERAGE_VERIFICATION_DATE,
  COVERAGE_EXPIRY_DATE,
  NEW_JURISDICTIONS,
  NEW_REGULATORS,
  JURISDICTION_UPGRADES,
  STAGE2_LEGAL_ENTITIES,
  COVERAGE_ELIGIBILITY_MAPPINGS,
  COVERAGE_EVIDENCE_RECORDS,
} from '../server/db/seedJurisdictionCoverage.ts';

const OUT_DIR = path.resolve(process.cwd(), 'cloudflare', 'd1');

// Foreign-key dependency order for clean D1 import (excludes runtime-only user/session/audit tables)
const SEED_TABLES = [
  'jurisdictions',
  'regulators',
  'corporate_groups',
  'brokers',
  'legal_entities',
  'regulatory_licences',
  'financial_products',
  'trading_platforms',
  'trading_accounts',
  'broker_jurisdiction_eligibility',
  'evidence_records',
  'affiliate_programmes',
  'referral_links',
  'activation_controls',
  'education_articles',
  'glossary_terms',
  'faqs',
] as const;

const PHASE4A_TABLES = [
  'affiliate_networks',
  'partner_profiles',
  'marketing_channels',
  'broker_affiliate_intelligence',
  'broker_partnerships',
  'partnership_evidence',
  'partnership_lifecycle_events',
  'partnership_research_tasks',
] as const;

const PHASE4A_TABLE_SET = new Set<string>(PHASE4A_TABLES);
const PHASE4A_INDEX_PREFIXES = ['idx_bai_', 'idx_bp_', 'idx_pe_', 'idx_ple_', 'idx_prt_'];

function isPhase4AIndex(name: string): boolean {
  return PHASE4A_INDEX_PREFIXES.some((p) => name.startsWith(p));
}

function sqlLiteral(val: unknown): string {
  if (val === null || val === undefined) return 'NULL';
  if (typeof val === 'number') {
    return Number.isFinite(val) ? String(val) : 'NULL';
  }
  if (typeof val === 'boolean') return val ? '1' : '0';
  const normalized = String(val).replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  if (!normalized.includes('\n')) {
    return `'${normalized.replace(/'/g, "''")}'`;
  }
  return normalized
    .split('\n')
    .map((line) => `'${line.replace(/'/g, "''")}'`)
    .join(' || char(10) || ');
}

function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  // 1. Export pure D1-compatible Phase 4A baseline schema DDL (versions 1-2 only, so additive 0004-0008 chain cleanly)
  const schemaDb = initDatabase(':memory:', { maxVersion: 2 });
  const baselineColumnsByTable = new Map<string, string[]>();
  for (const t of [...SEED_TABLES, ...PHASE4A_TABLES]) {
    const cols = (schemaDb.prepare(`PRAGMA table_info("${t}")`).all() as Array<{ name: string }>).map((c) => c.name);
    baselineColumnsByTable.set(t, cols);
  }

  const schemaObjects = schemaDb
    .prepare(
      `SELECT type, name, sql
       FROM sqlite_master
       WHERE sql IS NOT NULL
         AND name NOT LIKE 'sqlite_%'
         AND type IN ('table', 'index')
       ORDER BY CASE type WHEN 'table' THEN 0 ELSE 1 END, rowid ASC`
    )
    .all() as Array<{ type: string; name: string; sql: string }>;
  schemaDb.close();

  const db = initDatabase(':memory:');
  seedDatabaseIfEmpty(db);

  const schemaLines: string[] = [
    '-- Your Market Gateway — Cloudflare D1 Schema (Full Baseline + Phase 4A)',
    '-- Generated automatically from server/db/schema.ts (do not include BEGIN/COMMIT for D1 --file)',
    '',
  ];

  const phase4aDdlLines: string[] = [
    '-- Your Market Gateway — Phase 4A Additive Cloudflare D1 Migration',
    '-- Safe to run against an existing Phase 3C.1 production D1 database.',
    '-- Strictly additive: creates only new Phase 4A tables/indexes and inserts initial records via INSERT OR IGNORE.',
    '-- Preserves all existing brokers, jurisdictions, regulators, legal entities, evidence, admin users, sessions, audit logs, and disabled commercial switches.',
    '',
  ];

  for (const obj of schemaObjects) {
    let ddl = obj.sql.trim();
    if (obj.type === 'table' && !/^CREATE TABLE IF NOT EXISTS/i.test(ddl)) {
      ddl = ddl.replace(/^CREATE TABLE/i, 'CREATE TABLE IF NOT EXISTS');
    }
    if (obj.type === 'index' && !/^CREATE INDEX IF NOT EXISTS/i.test(ddl)) {
      ddl = ddl.replace(/^CREATE INDEX/i, 'CREATE INDEX IF NOT EXISTS');
    }
    schemaLines.push(`${ddl};`, '');

    if (
      (obj.type === 'table' && PHASE4A_TABLE_SET.has(obj.name)) ||
      (obj.type === 'index' && isPhase4AIndex(obj.name))
    ) {
      phase4aDdlLines.push(`${ddl};`, '');
    }
  }

  const schemaPath = path.join(OUT_DIR, '0001_schema.sql');
  fs.writeFileSync(schemaPath, schemaLines.join('\n'), 'utf8');

  // 2. Export deterministic core research seed records in foreign-key dependency order
  const seedLines: string[] = [
    '-- Your Market Gateway — Cloudflare D1 Core Seed Data',
    '-- Preserves all verified broker research, jurisdictions, regulators, accounts, evidence, education, glossary, and FAQs.',
    '-- Commercial referral switches remain disabled (0) by default.',
    '',
  ];

  const counts: Record<string, number> = {};

  for (const table of SEED_TABLES) {
    const rows = db.prepare(`SELECT * FROM ${table} ORDER BY id ASC`).all() as Record<string, unknown>[];
    counts[table] = rows.length;
    if (rows.length === 0) continue;

    seedLines.push(`-- ${table} (${rows.length} rows)`);
    const columns = baselineColumnsByTable.get(table) ?? Object.keys(rows[0]);
    const colList = columns.map((c) => `"${c}"`).join(', ');

    for (const row of rows) {
      const vals = columns.map((c) => sqlLiteral(row[c])).join(', ');
      seedLines.push(`INSERT OR REPLACE INTO "${table}" (${colList}) VALUES (${vals});`);
    }
    seedLines.push('');
  }

  seedLines.push(
    `INSERT OR IGNORE INTO "schema_migrations" ("version", "name") VALUES (1, 'initial_ymg_relational_schema');`,
    ''
  );

  const seedPath = path.join(OUT_DIR, '0002_seed.sql');
  fs.writeFileSync(seedPath, seedLines.join('\n'), 'utf8');

  // 3. Export standalone additive Phase 4A migration + seed using slug-resolved FKs for safe production upgrade
  const brokerSlugById = new Map<number, string>(
    (db.prepare('SELECT id, slug FROM brokers').all() as Array<{ id: number; slug: string }>).map((r) => [r.id, r.slug])
  );
  const networkSlugById = new Map<number, string>(
    (db.prepare('SELECT id, slug FROM affiliate_networks').all() as Array<{ id: number; slug: string }>).map((r) => [r.id, r.slug])
  );
  const profileSlugById = new Map<number, string>(
    (db.prepare('SELECT id, slug FROM partner_profiles').all() as Array<{ id: number; slug: string }>).map((r) => [r.id, r.slug])
  );
  const intelBrokerSlugById = new Map<number, string>(
    (
      db
        .prepare(
          `SELECT bai.id, b.slug FROM broker_affiliate_intelligence bai JOIN brokers b ON b.id = bai.broker_id`
        )
        .all() as Array<{ id: number; slug: string }>
    ).map((r) => [r.id, r.slug])
  );
  const partnershipGuardById = new Map<number, string>(
    (db.prepare('SELECT id, duplicate_guard_key FROM broker_partnerships').all() as Array<{ id: number; duplicate_guard_key: string }>).map((r) => [r.id, r.duplicate_guard_key])
  );
  const legalEntityById = new Map<number, { brokerSlug: string; legalName: string }>(
    (
      db
        .prepare('SELECT le.id, b.slug as broker_slug, le.legal_name FROM legal_entities le JOIN brokers b ON b.id = le.broker_id')
        .all() as Array<{ id: number; broker_slug: string; legal_name: string }>
    ).map((r) => [r.id, { brokerSlug: r.broker_slug, legalName: r.legal_name }])
  );

  const phase4aCounts: Record<string, number> = {};

  for (const table of PHASE4A_TABLES) {
    const rows = db.prepare(`SELECT * FROM ${table} ORDER BY id ASC`).all() as Record<string, unknown>[];
    phase4aCounts[table] = rows.length;
    if (rows.length === 0) continue;

    phase4aDdlLines.push(`-- ${table} (${rows.length} rows)`);
    const columns = (baselineColumnsByTable.get(table) ?? Object.keys(rows[0])).filter((c) => c !== 'id');
    const colList = columns.map((c) => `"${c}"`).join(', ');

    for (const row of rows) {
      const vals = columns.map((c) => {
        const v = row[c];
        if (v === null || v === undefined) return 'NULL';
        if (c === 'broker_id' && typeof v === 'number' && brokerSlugById.has(v)) {
          return `(SELECT id FROM brokers WHERE slug = ${sqlLiteral(brokerSlugById.get(v))})`;
        }
        if ((c === 'contracting_legal_entity_id' || c === 'legal_entity_id') && typeof v === 'number' && legalEntityById.has(v)) {
          const le = legalEntityById.get(v)!;
          return `(SELECT id FROM legal_entities WHERE broker_id = (SELECT id FROM brokers WHERE slug = ${sqlLiteral(le.brokerSlug)}) AND legal_name = ${sqlLiteral(le.legalName)} LIMIT 1)`;
        }
        if (c === 'affiliate_network_id' && typeof v === 'number' && networkSlugById.has(v)) {
          return `(SELECT id FROM affiliate_networks WHERE slug = ${sqlLiteral(networkSlugById.get(v))})`;
        }
        if (c === 'partner_profile_id' && typeof v === 'number' && profileSlugById.has(v)) {
          return `(SELECT id FROM partner_profiles WHERE slug = ${sqlLiteral(profileSlugById.get(v))})`;
        }
        if (c === 'intelligence_id' && typeof v === 'number' && intelBrokerSlugById.has(v)) {
          return `(SELECT id FROM broker_affiliate_intelligence WHERE broker_id = (SELECT id FROM brokers WHERE slug = ${sqlLiteral(intelBrokerSlugById.get(v))}))`;
        }
        if (c === 'partnership_id' && typeof v === 'number' && partnershipGuardById.has(v)) {
          return `(SELECT id FROM broker_partnerships WHERE duplicate_guard_key = ${sqlLiteral(partnershipGuardById.get(v))} LIMIT 1)`;
        }
        if (c === 'existing_affiliate_programme_id') {
          return 'NULL';
        }
        return sqlLiteral(v);
      });

      // Use deterministic idempotency guards for tables without natural UNIQUE constraints
      if (table === 'broker_partnerships' && row.duplicate_guard_key) {
        phase4aDdlLines.push(
          `INSERT INTO "${table}" (${colList}) SELECT ${vals.join(', ')} WHERE NOT EXISTS (SELECT 1 FROM "${table}" WHERE duplicate_guard_key = ${sqlLiteral(row.duplicate_guard_key)});`
        );
      } else if (table === 'partnership_evidence') {
        phase4aDdlLines.push(
          `INSERT INTO "${table}" (${colList}) SELECT ${vals.join(', ')} WHERE NOT EXISTS (SELECT 1 FROM "${table}" WHERE source_url = ${sqlLiteral(row.source_url)} AND verified_fact = ${sqlLiteral(row.verified_fact)});`
        );
      } else if (table === 'partnership_lifecycle_events') {
        phase4aDdlLines.push(
          `INSERT INTO "${table}" (${colList}) SELECT ${vals.join(', ')} WHERE NOT EXISTS (SELECT 1 FROM "${table}" WHERE broker_id = (SELECT id FROM brokers WHERE slug = ${sqlLiteral(brokerSlugById.get(Number(row.broker_id)))}) AND action_type = ${sqlLiteral(row.action_type)} AND to_state = ${sqlLiteral(row.to_state)});`
        );
      } else if (table === 'partnership_research_tasks') {
        phase4aDdlLines.push(
          `INSERT INTO "${table}" (${colList}) SELECT ${vals.join(', ')} WHERE NOT EXISTS (SELECT 1 FROM "${table}" WHERE broker_id = (SELECT id FROM brokers WHERE slug = ${sqlLiteral(brokerSlugById.get(Number(row.broker_id)))}) AND task_type = ${sqlLiteral(row.task_type)} AND summary = ${sqlLiteral(row.summary)});`
        );
      } else {
        phase4aDdlLines.push(`INSERT OR IGNORE INTO "${table}" (${colList}) VALUES (${vals.join(', ')});`);
      }
    }
    phase4aDdlLines.push('');
  }

  phase4aDdlLines.push(
    `INSERT OR IGNORE INTO "schema_migrations" ("version", "name") VALUES (2, 'phase4a_global_affiliate_intelligence');`,
    ''
  );

  const phase4aPath = path.join(OUT_DIR, '0003_phase4a_partnerships.sql');
  fs.writeFileSync(phase4aPath, phase4aDdlLines.join('\n'), 'utf8');

  // 4. Export standalone additive 0008_jurisdiction_coverage_improvement.sql using slug/iso2-resolved FKs
  const m0008Lines: string[] = [
    '-- Your Market Gateway — Migration 0008: Jurisdiction Coverage Improvement (Stages 1 & 2)',
    '-- Safe, strictly additive & idempotent Cloudflare D1 production upgrade.',
    '-- Upgrades Nigeria (NG), Mexico (MX), Brazil (BR), and Malaysia (MY) regulatory profiles and coverage;',
    '-- adds Bermuda (BM) & BMA regulator plus 11 regulated overseas legal entities & active licences;',
    '-- adds verified cross-border broker-to-jurisdiction eligibility mappings, CVM stop-order disclosures, and evidence records.',
    '-- GUARANTEES: Zero destructive statements; commercial_enabled / referral_links / broker_partnerships / existing evidence untouched.',
    '-- NOTE: Do NOT wrap in BEGIN/COMMIT for Cloudflare D1 --file execution.',
    '',
  ];

  // 4.1 New jurisdictions (Bermuda BM)
  m0008Lines.push('-- 1. Additive jurisdictions (commercial_enabled = 0)');
  for (const j of NEW_JURISDICTIONS) {
    m0008Lines.push(
      `INSERT OR IGNORE INTO "jurisdictions" ("slug", "name", "official_name", "iso2", "iso3", "flag_emoji", "region", "continent", "local_currency", "official_languages", "forex_regulation", "cfd_regulation", "other_products_regulation", "local_licensing_requirements", "international_broker_access", "account_opening_restrictions", "leverage_restrictions", "consumer_protection", "investor_compensation", "marketing_restrictions", "regulatory_warnings", "local_payment_considerations", "research_status", "publication_status", "commercial_enabled", "last_verified_at") VALUES (${[
        sqlLiteral(j.slug),
        sqlLiteral(j.name),
        sqlLiteral(j.official_name),
        sqlLiteral(j.iso2),
        sqlLiteral(j.iso3),
        sqlLiteral(j.flag_emoji),
        sqlLiteral(j.region),
        sqlLiteral(j.continent),
        sqlLiteral(j.local_currency),
        sqlLiteral(JSON.stringify(j.official_languages)),
        sqlLiteral(j.forex_regulation),
        sqlLiteral(j.cfd_regulation),
        sqlLiteral(j.other_products_regulation),
        sqlLiteral(j.local_licensing_requirements),
        sqlLiteral(j.international_broker_access),
        sqlLiteral(j.account_opening_restrictions),
        sqlLiteral(j.leverage_restrictions),
        sqlLiteral(j.consumer_protection),
        sqlLiteral(j.investor_compensation),
        sqlLiteral(j.marketing_restrictions),
        sqlLiteral(j.regulatory_warnings),
        sqlLiteral(j.local_payment_considerations),
        sqlLiteral(j.research_status),
        sqlLiteral(j.publication_status),
        '0',
        sqlLiteral(COVERAGE_VERIFICATION_DATE),
      ].join(', ')});`
    );
  }
  m0008Lines.push('');

  // 4.2 New regulators (BMA Bermuda)
  m0008Lines.push('-- 2. Additive regulators');
  for (const r of NEW_REGULATORS) {
    m0008Lines.push(
      `INSERT OR IGNORE INTO "regulators" ("slug", "official_name", "abbreviation", "jurisdiction_id", "official_website", "register_url", "responsibilities", "financial_products_json", "licensing_framework", "consumer_protection", "investor_compensation", "enforcement_warnings", "verification_status", "last_verified_at") VALUES (${[
        sqlLiteral(r.slug),
        sqlLiteral(r.official_name),
        sqlLiteral(r.abbreviation),
        `(SELECT id FROM jurisdictions WHERE UPPER(iso2) = UPPER(${sqlLiteral(r.jurisdiction_iso2)}))`,
        sqlLiteral(r.official_website),
        sqlLiteral(r.register_url),
        sqlLiteral(r.responsibilities),
        sqlLiteral(JSON.stringify(r.financial_products)),
        sqlLiteral(r.licensing_framework),
        sqlLiteral(r.consumer_protection),
        sqlLiteral(r.investor_compensation),
        sqlLiteral(r.enforcement_warnings),
        sqlLiteral(r.verification_status),
        sqlLiteral(COVERAGE_VERIFICATION_DATE),
      ].join(', ')});`
    );
  }
  m0008Lines.push('');

  // 4.3 Jurisdiction classification & regulatory disclosure upgrades (preserves commercial_enabled!)
  m0008Lines.push('-- 3. Jurisdiction classification & disclosure upgrades (preserves commercial_enabled)');
  for (const u of JURISDICTION_UPGRADES) {
    m0008Lines.push(
      `UPDATE "jurisdictions" SET "research_status" = ${sqlLiteral(u.research_status)}, "forex_regulation" = ${sqlLiteral(u.forex_regulation)}, "cfd_regulation" = ${sqlLiteral(u.cfd_regulation)}, "other_products_regulation" = ${sqlLiteral(u.other_products_regulation)}, "local_licensing_requirements" = ${sqlLiteral(u.local_licensing_requirements)}, "international_broker_access" = ${sqlLiteral(u.international_broker_access)}, "account_opening_restrictions" = ${sqlLiteral(u.account_opening_restrictions)}, "leverage_restrictions" = ${sqlLiteral(u.leverage_restrictions)}, "consumer_protection" = ${sqlLiteral(u.consumer_protection)}, "investor_compensation" = ${sqlLiteral(u.investor_compensation)}, "marketing_restrictions" = ${sqlLiteral(u.marketing_restrictions)}, "regulatory_warnings" = ${sqlLiteral(u.regulatory_warnings)}, "local_payment_considerations" = ${sqlLiteral(u.local_payment_considerations)}, "last_verified_at" = ${sqlLiteral(COVERAGE_VERIFICATION_DATE)}, "updated_at" = datetime('now') WHERE UPPER("iso2") = UPPER(${sqlLiteral(u.iso2)});`
    );
  }
  m0008Lines.push('');

  // 4.4 Stage 2 missing regulated overseas legal entities & active licences
  m0008Lines.push(`-- 4. Stage 2 regulated overseas legal entities & licences (${STAGE2_LEGAL_ENTITIES.length} entities)`);
  for (const ent of STAGE2_LEGAL_ENTITIES) {
    m0008Lines.push(
      `INSERT OR IGNORE INTO "legal_entities" ("slug", "broker_id", "legal_name", "jurisdiction_id", "verification_status", "commercial_enabled", "negative_balance_protection", "client_fund_segregation", "compensation_scheme", "max_retail_leverage", "notes", "last_verified_at") SELECT ${[
        sqlLiteral(ent.slug),
        `(SELECT id FROM brokers WHERE slug = ${sqlLiteral(ent.broker_slug)})`,
        sqlLiteral(ent.legal_name),
        `(SELECT id FROM jurisdictions WHERE UPPER(iso2) = UPPER(${sqlLiteral(ent.jurisdiction_iso2)}))`,
        sqlLiteral('verified'),
        '0',
        sqlLiteral(ent.negative_balance_protection),
        sqlLiteral(ent.client_fund_segregation),
        sqlLiteral(ent.compensation_scheme),
        sqlLiteral(ent.max_retail_leverage),
        sqlLiteral(ent.notes),
        sqlLiteral(COVERAGE_VERIFICATION_DATE),
      ].join(', ')} WHERE EXISTS (SELECT 1 FROM brokers WHERE slug = ${sqlLiteral(ent.broker_slug)}) AND EXISTS (SELECT 1 FROM jurisdictions WHERE UPPER(iso2) = UPPER(${sqlLiteral(ent.jurisdiction_iso2)}));`
    );
    m0008Lines.push(
      `INSERT INTO "regulatory_licences" ("legal_entity_id", "regulator_id", "licence_number", "licence_type", "permissions_json", "status", "register_entry_url", "verified_at") SELECT (SELECT id FROM legal_entities WHERE slug = ${sqlLiteral(ent.slug)}), (SELECT id FROM regulators WHERE slug = ${sqlLiteral(ent.regulator_slug)}), ${sqlLiteral(ent.licence_number)}, ${sqlLiteral(ent.licence_type)}, ${sqlLiteral(JSON.stringify(ent.permissions))}, ${sqlLiteral(ent.licence_status)}, ${sqlLiteral(ent.register_entry_url)}, ${sqlLiteral(COVERAGE_VERIFICATION_DATE)} WHERE EXISTS (SELECT 1 FROM legal_entities WHERE slug = ${sqlLiteral(ent.slug)}) AND EXISTS (SELECT 1 FROM regulators WHERE slug = ${sqlLiteral(ent.regulator_slug)}) AND NOT EXISTS (SELECT 1 FROM regulatory_licences WHERE legal_entity_id = (SELECT id FROM legal_entities WHERE slug = ${sqlLiteral(ent.slug)}) AND regulator_id = (SELECT id FROM regulators WHERE slug = ${sqlLiteral(ent.regulator_slug)}) AND licence_number = ${sqlLiteral(ent.licence_number)});`
    );
  }
  m0008Lines.push('');

  // 4.5 Broker-to-jurisdiction eligibility mappings (commercial_promotion_permitted = 0; affiliate_promotion_status defaults to 'unknown')
  m0008Lines.push(`-- 5. Broker-to-jurisdiction eligibility mappings (${COVERAGE_ELIGIBILITY_MAPPINGS.length} mappings; commercial_promotion_permitted = 0)`);
  for (const m of COVERAGE_ELIGIBILITY_MAPPINGS) {
    const verifiedAtSql = m.eligibility_status === 'unverified' ? 'NULL' : sqlLiteral(COVERAGE_VERIFICATION_DATE);
    const entitySubquery = m.entity_slug
      ? `(SELECT id FROM legal_entities WHERE slug = ${sqlLiteral(m.entity_slug)})`
      : 'NULL';
    const brokerSubquery = `(SELECT id FROM brokers WHERE slug = ${sqlLiteral(m.broker_slug)})`;
    const jurSubquery = `(SELECT id FROM jurisdictions WHERE UPPER(iso2) = UPPER(${sqlLiteral(m.jurisdiction_iso2)}))`;
    m0008Lines.push(
      `INSERT OR IGNORE INTO "broker_jurisdiction_eligibility" ("broker_id", "legal_entity_id", "jurisdiction_id", "customer_category", "eligibility_status", "products_available_json", "leverage_cap", "consumer_protection_summary", "explanation", "commercial_promotion_permitted", "last_verified_at") SELECT ${brokerSubquery}, ${entitySubquery}, ${jurSubquery}, ${sqlLiteral(m.customer_category)}, ${sqlLiteral(m.eligibility_status)}, ${sqlLiteral(JSON.stringify(m.products))}, ${sqlLiteral(m.leverage_cap)}, ${sqlLiteral(m.consumer_protection_summary)}, ${sqlLiteral(m.explanation)}, 0, ${verifiedAtSql} WHERE EXISTS (SELECT 1 FROM brokers WHERE slug = ${sqlLiteral(m.broker_slug)}) AND EXISTS (SELECT 1 FROM jurisdictions WHERE UPPER(iso2) = UPPER(${sqlLiteral(m.jurisdiction_iso2)}));`
    );
    if (m.allowUpdateExisting) {
      m0008Lines.push(
        `UPDATE "broker_jurisdiction_eligibility" SET "legal_entity_id" = ${entitySubquery}, "eligibility_status" = ${sqlLiteral(m.eligibility_status)}, "products_available_json" = ${sqlLiteral(JSON.stringify(m.products))}, "leverage_cap" = ${sqlLiteral(m.leverage_cap)}, "consumer_protection_summary" = ${sqlLiteral(m.consumer_protection_summary)}, "explanation" = ${sqlLiteral(m.explanation)}, "last_verified_at" = ${verifiedAtSql} WHERE "broker_id" = ${brokerSubquery} AND "jurisdiction_id" = ${jurSubquery} AND "customer_category" = ${sqlLiteral(m.customer_category)};`
      );
    }
  }
  m0008Lines.push('');

  // 4.6 Supporting evidence records (additive & idempotent; never alters existing evidence records)
  m0008Lines.push(`-- 6. Supporting evidence records (${COVERAGE_EVIDENCE_RECORDS.length} records; preserves all existing evidence)`);
  for (const ev of COVERAGE_EVIDENCE_RECORDS) {
    const brokerSubquery = ev.broker_slug
      ? `(SELECT id FROM brokers WHERE slug = ${sqlLiteral(ev.broker_slug)})`
      : 'NULL';
    const entitySubquery = ev.entity_slug
      ? `(SELECT id FROM legal_entities WHERE slug = ${sqlLiteral(ev.entity_slug)})`
      : 'NULL';
    const jurSubquery = ev.jurisdiction_iso2
      ? `(SELECT id FROM jurisdictions WHERE UPPER(iso2) = UPPER(${sqlLiteral(ev.jurisdiction_iso2)}))`
      : 'NULL';
    m0008Lines.push(
      `INSERT INTO "evidence_records" ("entity_type", "broker_id", "legal_entity_id", "jurisdiction_id", "source_url", "source_organisation", "verified_fact", "verification_date", "expiry_date", "evidence_status", "conflicting_notes", "created_by") SELECT ${sqlLiteral(ev.entity_type)}, ${brokerSubquery}, ${entitySubquery}, ${jurSubquery}, ${sqlLiteral(ev.source_url)}, ${sqlLiteral(ev.source_organisation)}, ${sqlLiteral(ev.verified_fact)}, ${sqlLiteral(COVERAGE_VERIFICATION_DATE)}, ${sqlLiteral(COVERAGE_EXPIRY_DATE)}, ${sqlLiteral(ev.evidence_status)}, ${sqlLiteral(ev.conflicting_notes ?? '')}, 'ymg-coverage-improvement' WHERE NOT EXISTS (SELECT 1 FROM evidence_records WHERE source_url = ${sqlLiteral(ev.source_url)} AND verified_fact = ${sqlLiteral(ev.verified_fact)});`
    );
  }
  m0008Lines.push('');
  m0008Lines.push(
    `INSERT OR IGNORE INTO "schema_migrations" ("version", "name") VALUES (8, 'jurisdiction_coverage_improvement');`,
    ''
  );

  const m0008Path = path.join(OUT_DIR, '0008_jurisdiction_coverage_improvement.sql');
  fs.writeFileSync(m0008Path, m0008Lines.join('\n'), 'utf8');

  db.close();

  console.log('Generated Cloudflare D1 SQL files successfully:');
  console.log(` - ${path.relative(process.cwd(), schemaPath)} (${fs.statSync(schemaPath).size} bytes)`);
  console.log(` - ${path.relative(process.cwd(), seedPath)} (${fs.statSync(seedPath).size} bytes)`);
  console.log(` - ${path.relative(process.cwd(), phase4aPath)} (${fs.statSync(phase4aPath).size} bytes)`);
  console.log(` - ${path.relative(process.cwd(), m0008Path)} (${fs.statSync(m0008Path).size} bytes)`);
  console.log('Core row counts:', JSON.stringify(counts));
  console.log('Phase 4A row counts:', JSON.stringify(phase4aCounts));
}

main();

