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

  // 1. Export pure D1-compatible schema DDL (tables & indexes, excluding sqlite_sequence)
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
    '-- Your Market Gateway — Cloudflare D1 Schema',
    '-- Generated automatically from server/db/schema.ts (do not include BEGIN/COMMIT for D1 --file)',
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
  }

  const schemaPath = path.join(OUT_DIR, '0001_schema.sql');
  fs.writeFileSync(schemaPath, schemaLines.join('\n'), 'utf8');

  // 2. Export deterministic seed records in foreign-key dependency order
  const seedLines: string[] = [
    '-- Your Market Gateway — Cloudflare D1 Seed Data',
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

  // Record migration marker
  seedLines.push(
    `INSERT OR IGNORE INTO "schema_migrations" ("version", "name") VALUES (1, 'initial_ymg_relational_schema');`,
    ''
  );

  const seedPath = path.join(OUT_DIR, '0002_seed.sql');
  fs.writeFileSync(seedPath, seedLines.join('\n'), 'utf8');

  db.close();

  console.log('Generated Cloudflare D1 SQL files successfully:');
  console.log(` - ${path.relative(process.cwd(), schemaPath)} (${fs.statSync(schemaPath).size} bytes)`);
  console.log(` - ${path.relative(process.cwd(), seedPath)} (${fs.statSync(seedPath).size} bytes)`);
  console.log('Row counts:', JSON.stringify(counts));
}

main();
