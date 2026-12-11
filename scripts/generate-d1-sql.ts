import fs from 'node:fs';
import path from 'node:path';
import { initDatabase } from '../server/db/schema.ts';
import { seedDatabaseIfEmpty } from '../server/db/seed.ts';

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

  const db = initDatabase(':memory:');
  seedDatabaseIfEmpty(db);

  // 1. Export pure D1-compatible full schema DDL (tables & indexes, excluding sqlite_sequence)
  const schemaObjects = db
    .prepare(
      `SELECT type, name, sql
       FROM sqlite_master
       WHERE sql IS NOT NULL
         AND name NOT LIKE 'sqlite_%'
         AND type IN ('table', 'index')
       ORDER BY CASE type WHEN 'table' THEN 0 ELSE 1 END, rowid ASC`
    )
    .all() as Array<{ type: string; name: string; sql: string }>;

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
    const columns = Object.keys(rows[0]);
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
    const columns = Object.keys(rows[0]).filter((c) => c !== 'id');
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

  db.close();

  console.log('Generated Cloudflare D1 SQL files successfully:');
  console.log(` - ${path.relative(process.cwd(), schemaPath)} (${fs.statSync(schemaPath).size} bytes)`);
  console.log(` - ${path.relative(process.cwd(), seedPath)} (${fs.statSync(seedPath).size} bytes)`);
  console.log(` - ${path.relative(process.cwd(), phase4aPath)} (${fs.statSync(phase4aPath).size} bytes)`);
  console.log('Core row counts:', JSON.stringify(counts));
  console.log('Phase 4A row counts:', JSON.stringify(phase4aCounts));
}

main();

