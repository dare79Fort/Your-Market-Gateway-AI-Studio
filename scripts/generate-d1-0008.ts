import fs from 'node:fs';
import path from 'node:path';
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
  const outDir = path.resolve(process.cwd(), 'cloudflare', 'd1');
  fs.mkdirSync(outDir, { recursive: true });

  const lines: string[] = [
    '-- Your Market Gateway — Migration 0008: Jurisdiction Coverage Improvement (Stages 1 & 2)',
    '-- Safe, strictly additive & idempotent Cloudflare D1 production upgrade.',
    '-- Upgrades Nigeria (NG), Mexico (MX), Brazil (BR), and Malaysia (MY) regulatory profiles and coverage;',
    '-- adds Bermuda (BM) & BMA regulator plus 11 regulated overseas legal entities & active licences;',
    '-- adds verified cross-border broker-to-jurisdiction eligibility mappings, CVM stop-order disclosures, and evidence records.',
    '-- GUARANTEES: Zero destructive statements; commercial_enabled / referral_links / broker_partnerships / existing evidence untouched.',
    '-- NOTE: Do NOT wrap in BEGIN/COMMIT for Cloudflare D1 --file execution.',
    '',
  ];

  // 1. Additive jurisdictions (commercial_enabled = 0)
  lines.push('-- 1. Additive jurisdictions (commercial_enabled = 0)');
  for (const j of NEW_JURISDICTIONS) {
    lines.push(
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
  lines.push('');

  // 2. Additive regulators
  lines.push('-- 2. Additive regulators');
  for (const r of NEW_REGULATORS) {
    lines.push(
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
  lines.push('');

  // 3. Jurisdiction classification & disclosure upgrades (preserves commercial_enabled!)
  lines.push('-- 3. Jurisdiction classification & disclosure upgrades (preserves commercial_enabled)');
  for (const u of JURISDICTION_UPGRADES) {
    lines.push(
      `UPDATE "jurisdictions" SET "research_status" = ${sqlLiteral(u.research_status)}, "forex_regulation" = ${sqlLiteral(u.forex_regulation)}, "cfd_regulation" = ${sqlLiteral(u.cfd_regulation)}, "other_products_regulation" = ${sqlLiteral(u.other_products_regulation)}, "local_licensing_requirements" = ${sqlLiteral(u.local_licensing_requirements)}, "international_broker_access" = ${sqlLiteral(u.international_broker_access)}, "account_opening_restrictions" = ${sqlLiteral(u.account_opening_restrictions)}, "leverage_restrictions" = ${sqlLiteral(u.leverage_restrictions)}, "consumer_protection" = ${sqlLiteral(u.consumer_protection)}, "investor_compensation" = ${sqlLiteral(u.investor_compensation)}, "marketing_restrictions" = ${sqlLiteral(u.marketing_restrictions)}, "regulatory_warnings" = ${sqlLiteral(u.regulatory_warnings)}, "local_payment_considerations" = ${sqlLiteral(u.local_payment_considerations)}, "last_verified_at" = ${sqlLiteral(COVERAGE_VERIFICATION_DATE)}, "updated_at" = datetime('now') WHERE UPPER("iso2") = UPPER(${sqlLiteral(u.iso2)});`
    );
  }
  lines.push('');

  // 4. Stage 2 regulated overseas legal entities & active licences
  lines.push(`-- 4. Stage 2 regulated overseas legal entities & licences (${STAGE2_LEGAL_ENTITIES.length} entities)`);
  for (const ent of STAGE2_LEGAL_ENTITIES) {
    lines.push(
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
    lines.push(
      `INSERT INTO "regulatory_licences" ("legal_entity_id", "regulator_id", "licence_number", "licence_type", "permissions_json", "status", "register_entry_url", "verified_at") SELECT (SELECT id FROM legal_entities WHERE slug = ${sqlLiteral(ent.slug)}), (SELECT id FROM regulators WHERE slug = ${sqlLiteral(ent.regulator_slug)}), ${sqlLiteral(ent.licence_number)}, ${sqlLiteral(ent.licence_type)}, ${sqlLiteral(JSON.stringify(ent.permissions))}, ${sqlLiteral(ent.licence_status)}, ${sqlLiteral(ent.register_entry_url)}, ${sqlLiteral(COVERAGE_VERIFICATION_DATE)} WHERE EXISTS (SELECT 1 FROM legal_entities WHERE slug = ${sqlLiteral(ent.slug)}) AND EXISTS (SELECT 1 FROM regulators WHERE slug = ${sqlLiteral(ent.regulator_slug)}) AND NOT EXISTS (SELECT 1 FROM regulatory_licences WHERE legal_entity_id = (SELECT id FROM legal_entities WHERE slug = ${sqlLiteral(ent.slug)}) AND regulator_id = (SELECT id FROM regulators WHERE slug = ${sqlLiteral(ent.regulator_slug)}) AND licence_number = ${sqlLiteral(ent.licence_number)});`
    );
  }
  lines.push('');

  // 5. Broker-to-jurisdiction eligibility mappings (commercial_promotion_permitted = 0; affiliate_promotion_status defaults to 'unknown')
  lines.push(`-- 5. Broker-to-jurisdiction eligibility mappings (${COVERAGE_ELIGIBILITY_MAPPINGS.length} mappings; commercial_promotion_permitted = 0)`);
  for (const m of COVERAGE_ELIGIBILITY_MAPPINGS) {
    const verifiedAtSql = m.eligibility_status === 'unverified' ? 'NULL' : sqlLiteral(COVERAGE_VERIFICATION_DATE);
    const entitySubquery = m.entity_slug
      ? `(SELECT id FROM legal_entities WHERE slug = ${sqlLiteral(m.entity_slug)})`
      : 'NULL';
    const brokerSubquery = `(SELECT id FROM brokers WHERE slug = ${sqlLiteral(m.broker_slug)})`;
    const jurSubquery = `(SELECT id FROM jurisdictions WHERE UPPER(iso2) = UPPER(${sqlLiteral(m.jurisdiction_iso2)}))`;
    lines.push(
      `INSERT OR IGNORE INTO "broker_jurisdiction_eligibility" ("broker_id", "legal_entity_id", "jurisdiction_id", "customer_category", "eligibility_status", "products_available_json", "leverage_cap", "consumer_protection_summary", "explanation", "commercial_promotion_permitted", "last_verified_at") SELECT ${brokerSubquery}, ${entitySubquery}, ${jurSubquery}, ${sqlLiteral(m.customer_category)}, ${sqlLiteral(m.eligibility_status)}, ${sqlLiteral(JSON.stringify(m.products))}, ${sqlLiteral(m.leverage_cap)}, ${sqlLiteral(m.consumer_protection_summary)}, ${sqlLiteral(m.explanation)}, 0, ${verifiedAtSql} WHERE EXISTS (SELECT 1 FROM brokers WHERE slug = ${sqlLiteral(m.broker_slug)}) AND EXISTS (SELECT 1 FROM jurisdictions WHERE UPPER(iso2) = UPPER(${sqlLiteral(m.jurisdiction_iso2)}));`
    );
    if (m.allowUpdateExisting) {
      lines.push(
        `UPDATE "broker_jurisdiction_eligibility" SET "legal_entity_id" = ${entitySubquery}, "eligibility_status" = ${sqlLiteral(m.eligibility_status)}, "products_available_json" = ${sqlLiteral(JSON.stringify(m.products))}, "leverage_cap" = ${sqlLiteral(m.leverage_cap)}, "consumer_protection_summary" = ${sqlLiteral(m.consumer_protection_summary)}, "explanation" = ${sqlLiteral(m.explanation)}, "last_verified_at" = ${verifiedAtSql} WHERE "broker_id" = ${brokerSubquery} AND "jurisdiction_id" = ${jurSubquery} AND "customer_category" = ${sqlLiteral(m.customer_category)};`
      );
    }
  }
  lines.push('');

  // 6. Supporting evidence records (additive & idempotent; never alters existing evidence records)
  lines.push(`-- 6. Supporting evidence records (${COVERAGE_EVIDENCE_RECORDS.length} records; preserves all existing evidence)`);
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
    lines.push(
      `INSERT INTO "evidence_records" ("entity_type", "broker_id", "legal_entity_id", "jurisdiction_id", "source_url", "source_organisation", "verified_fact", "verification_date", "expiry_date", "evidence_status", "conflicting_notes", "created_by") SELECT ${sqlLiteral(ev.entity_type)}, ${brokerSubquery}, ${entitySubquery}, ${jurSubquery}, ${sqlLiteral(ev.source_url)}, ${sqlLiteral(ev.source_organisation)}, ${sqlLiteral(ev.verified_fact)}, ${sqlLiteral(COVERAGE_VERIFICATION_DATE)}, ${sqlLiteral(COVERAGE_EXPIRY_DATE)}, ${sqlLiteral(ev.evidence_status)}, ${sqlLiteral(ev.conflicting_notes ?? '')}, 'ymg-coverage-improvement' WHERE NOT EXISTS (SELECT 1 FROM evidence_records WHERE source_url = ${sqlLiteral(ev.source_url)} AND verified_fact = ${sqlLiteral(ev.verified_fact)});`
    );
  }
  lines.push('');
  lines.push(
    `INSERT OR IGNORE INTO "schema_migrations" ("version", "name") VALUES (8, 'jurisdiction_coverage_improvement');`,
    ''
  );

  const outPath = path.join(outDir, '0008_jurisdiction_coverage_improvement.sql');
  fs.writeFileSync(outPath, lines.join('\n'), 'utf8');
  console.log(`Generated ${path.relative(process.cwd(), outPath)} (${fs.statSync(outPath).size} bytes)`);
}

main();
