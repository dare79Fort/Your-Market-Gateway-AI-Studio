import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';

export interface Migration {
  version: number;
  name: string;
  up: (db: Database.Database) => void;
}

const migrations: Migration[] = [
  {
    version: 1,
    name: 'initial_ymg_relational_schema',
    up: (db) => {
      db.exec(`
        CREATE TABLE IF NOT EXISTS jurisdictions (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          slug TEXT NOT NULL UNIQUE,
          name TEXT NOT NULL,
          official_name TEXT NOT NULL,
          iso2 TEXT NOT NULL UNIQUE,
          iso3 TEXT NOT NULL UNIQUE,
          flag_emoji TEXT NOT NULL DEFAULT '',
          region TEXT NOT NULL,
          continent TEXT NOT NULL,
          local_currency TEXT NOT NULL,
          official_languages TEXT NOT NULL DEFAULT '[]',
          forex_regulation TEXT NOT NULL DEFAULT '',
          cfd_regulation TEXT NOT NULL DEFAULT '',
          other_products_regulation TEXT NOT NULL DEFAULT '',
          local_licensing_requirements TEXT NOT NULL DEFAULT '',
          international_broker_access TEXT NOT NULL DEFAULT '',
          account_opening_restrictions TEXT NOT NULL DEFAULT '',
          leverage_restrictions TEXT NOT NULL DEFAULT '',
          consumer_protection TEXT NOT NULL DEFAULT '',
          investor_compensation TEXT NOT NULL DEFAULT '',
          marketing_restrictions TEXT NOT NULL DEFAULT '',
          regulatory_warnings TEXT NOT NULL DEFAULT '',
          local_payment_considerations TEXT NOT NULL DEFAULT '',
          research_status TEXT NOT NULL DEFAULT 'discovered'
            CHECK (research_status IN ('discovered','research_only','verified_info','verified_brokers','verified_comparison','commercial_permitted','restricted')),
          publication_status TEXT NOT NULL DEFAULT 'draft'
            CHECK (publication_status IN ('draft','published','archived')),
          commercial_enabled INTEGER NOT NULL DEFAULT 0,
          last_verified_at TEXT,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS regulators (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          slug TEXT NOT NULL UNIQUE,
          official_name TEXT NOT NULL,
          abbreviation TEXT NOT NULL,
          jurisdiction_id INTEGER NOT NULL REFERENCES jurisdictions(id) ON DELETE RESTRICT,
          official_website TEXT NOT NULL DEFAULT '',
          register_url TEXT NOT NULL DEFAULT '',
          responsibilities TEXT NOT NULL DEFAULT '',
          financial_products_json TEXT NOT NULL DEFAULT '[]',
          licensing_framework TEXT NOT NULL DEFAULT '',
          consumer_protection TEXT NOT NULL DEFAULT '',
          investor_compensation TEXT NOT NULL DEFAULT '',
          enforcement_warnings TEXT NOT NULL DEFAULT '',
          verification_status TEXT NOT NULL DEFAULT 'unverified'
            CHECK (verification_status IN ('unverified','verified','needs_review')),
          last_verified_at TEXT,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS corporate_groups (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          slug TEXT NOT NULL UNIQUE,
          name TEXT NOT NULL,
          headquarters_country TEXT NOT NULL DEFAULT '',
          founded_year INTEGER,
          public_listing TEXT NOT NULL DEFAULT '',
          overview TEXT NOT NULL DEFAULT '',
          website TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS brokers (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          slug TEXT NOT NULL UNIQUE,
          name TEXT NOT NULL,
          corporate_group_id INTEGER REFERENCES corporate_groups(id) ON DELETE SET NULL,
          brand_monogram TEXT NOT NULL DEFAULT 'YM',
          founded_year INTEGER,
          headquarters TEXT NOT NULL DEFAULT '',
          official_website TEXT NOT NULL DEFAULT '',
          overview TEXT NOT NULL DEFAULT '',
          operating_regions_json TEXT NOT NULL DEFAULT '[]',
          admission_status TEXT NOT NULL DEFAULT 'research_candidate'
            CHECK (admission_status IN ('research_candidate','informational_listing','verified_comparison','commercially_eligible')),
          publication_status TEXT NOT NULL DEFAULT 'draft'
            CHECK (publication_status IN ('draft','published','archived')),
          editorial_review_status TEXT NOT NULL DEFAULT 'pending'
            CHECK (editorial_review_status IN ('pending','in_review','verified','needs_update')),
          commercial_enabled INTEGER NOT NULL DEFAULT 0,
          pros_json TEXT NOT NULL DEFAULT '[]',
          cons_json TEXT NOT NULL DEFAULT '[]',
          material_risks_json TEXT NOT NULL DEFAULT '[]',
          info_limitations TEXT NOT NULL DEFAULT '',
          support_channels_json TEXT NOT NULL DEFAULT '[]',
          supported_languages_json TEXT NOT NULL DEFAULT '[]',
          education_summary TEXT NOT NULL DEFAULT '',
          research_tools_summary TEXT NOT NULL DEFAULT '',
          deposit_methods_json TEXT NOT NULL DEFAULT '[]',
          withdrawal_methods_json TEXT NOT NULL DEFAULT '[]',
          funding_fees TEXT NOT NULL DEFAULT '',
          withdrawal_fees TEXT NOT NULL DEFAULT '',
          islamic_account_available TEXT NOT NULL DEFAULT 'unverified',
          demo_account_available TEXT NOT NULL DEFAULT 'unverified',
          copy_trading_available TEXT NOT NULL DEFAULT 'unverified',
          automated_trading_available TEXT NOT NULL DEFAULT 'unverified',
          verification_date TEXT,
          methodology_notes TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS legal_entities (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          slug TEXT NOT NULL UNIQUE,
          broker_id INTEGER NOT NULL REFERENCES brokers(id) ON DELETE CASCADE,
          legal_name TEXT NOT NULL,
          jurisdiction_id INTEGER NOT NULL REFERENCES jurisdictions(id) ON DELETE RESTRICT,
          registration_number TEXT NOT NULL DEFAULT '',
          registered_address TEXT NOT NULL DEFAULT '',
          verification_status TEXT NOT NULL DEFAULT 'unverified'
            CHECK (verification_status IN ('unverified','verified','disputed','inactive')),
          commercial_enabled INTEGER NOT NULL DEFAULT 0,
          negative_balance_protection TEXT NOT NULL DEFAULT 'unverified',
          client_fund_segregation TEXT NOT NULL DEFAULT 'unverified',
          compensation_scheme TEXT NOT NULL DEFAULT 'None verified',
          max_retail_leverage TEXT NOT NULL DEFAULT 'Not verified',
          notes TEXT NOT NULL DEFAULT '',
          last_verified_at TEXT,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS regulatory_licences (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          legal_entity_id INTEGER NOT NULL REFERENCES legal_entities(id) ON DELETE CASCADE,
          regulator_id INTEGER NOT NULL REFERENCES regulators(id) ON DELETE RESTRICT,
          licence_number TEXT NOT NULL,
          licence_type TEXT NOT NULL DEFAULT '',
          permissions_json TEXT NOT NULL DEFAULT '[]',
          status TEXT NOT NULL DEFAULT 'unverified'
            CHECK (status IN ('active','suspended','revoked','unverified','representative_office')),
          register_entry_url TEXT NOT NULL DEFAULT '',
          verified_at TEXT,
          expires_at TEXT,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS financial_products (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          slug TEXT NOT NULL UNIQUE,
          name TEXT NOT NULL,
          category TEXT NOT NULL,
          is_derivative INTEGER NOT NULL DEFAULT 0,
          ownership_distinction TEXT NOT NULL DEFAULT '',
          description TEXT NOT NULL DEFAULT '',
          how_it_works TEXT NOT NULL DEFAULT '',
          principal_risks TEXT NOT NULL DEFAULT '',
          regulatory_considerations TEXT NOT NULL DEFAULT '',
          customer_restrictions TEXT NOT NULL DEFAULT '',
          commercial_enabled INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS trading_platforms (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          slug TEXT NOT NULL UNIQUE,
          name TEXT NOT NULL,
          vendor TEXT NOT NULL DEFAULT '',
          platform_type TEXT NOT NULL DEFAULT 'third_party',
          description TEXT NOT NULL DEFAULT '',
          supported_os_json TEXT NOT NULL DEFAULT '[]',
          automated_trading INTEGER NOT NULL DEFAULT 0,
          web_trading INTEGER NOT NULL DEFAULT 1,
          mobile_trading INTEGER NOT NULL DEFAULT 1,
          charting_tools TEXT NOT NULL DEFAULT ''
        );

        CREATE TABLE IF NOT EXISTS trading_accounts (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          broker_id INTEGER NOT NULL REFERENCES brokers(id) ON DELETE CASCADE,
          legal_entity_id INTEGER REFERENCES legal_entities(id) ON DELETE SET NULL,
          account_name TEXT NOT NULL,
          account_type TEXT NOT NULL DEFAULT 'Standard',
          min_deposit_amount REAL,
          min_deposit_currency TEXT NOT NULL DEFAULT 'USD',
          base_currencies_json TEXT NOT NULL DEFAULT '[]',
          typical_spread_eurusd TEXT NOT NULL DEFAULT 'Not verified',
          commission_structure TEXT NOT NULL DEFAULT 'Not verified',
          other_fees TEXT NOT NULL DEFAULT 'Not verified',
          max_leverage TEXT NOT NULL DEFAULT 'Varies by jurisdiction',
          margin_call_level TEXT NOT NULL DEFAULT 'Not verified',
          stop_out_level TEXT NOT NULL DEFAULT 'Not verified',
          islamic_available TEXT NOT NULL DEFAULT 'unverified',
          demo_available TEXT NOT NULL DEFAULT 'unverified',
          platforms_json TEXT NOT NULL DEFAULT '[]',
          notes TEXT NOT NULL DEFAULT ''
        );

        CREATE TABLE IF NOT EXISTS broker_jurisdiction_eligibility (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          broker_id INTEGER NOT NULL REFERENCES brokers(id) ON DELETE CASCADE,
          legal_entity_id INTEGER REFERENCES legal_entities(id) ON DELETE SET NULL,
          jurisdiction_id INTEGER NOT NULL REFERENCES jurisdictions(id) ON DELETE CASCADE,
          customer_category TEXT NOT NULL DEFAULT 'retail'
            CHECK (customer_category IN ('retail','professional','institutional')),
          eligibility_status TEXT NOT NULL DEFAULT 'unverified'
            CHECK (eligibility_status IN ('verified_available','informational_only','unverified','restricted','prohibited')),
          products_available_json TEXT NOT NULL DEFAULT '[]',
          leverage_cap TEXT NOT NULL DEFAULT 'Not verified',
          consumer_protection_summary TEXT NOT NULL DEFAULT '',
          explanation TEXT NOT NULL DEFAULT '',
          commercial_promotion_permitted INTEGER NOT NULL DEFAULT 0,
          last_verified_at TEXT,
          UNIQUE(broker_id, jurisdiction_id, customer_category)
        );

        CREATE TABLE IF NOT EXISTS evidence_records (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          entity_type TEXT NOT NULL,
          entity_id INTEGER,
          broker_id INTEGER REFERENCES brokers(id) ON DELETE CASCADE,
          legal_entity_id INTEGER REFERENCES legal_entities(id) ON DELETE CASCADE,
          jurisdiction_id INTEGER REFERENCES jurisdictions(id) ON DELETE CASCADE,
          product_id INTEGER REFERENCES financial_products(id) ON DELETE CASCADE,
          source_url TEXT NOT NULL,
          source_organisation TEXT NOT NULL,
          verified_fact TEXT NOT NULL,
          verification_date TEXT NOT NULL,
          expiry_date TEXT,
          evidence_status TEXT NOT NULL DEFAULT 'verified'
            CHECK (evidence_status IN ('verified','unverified','expired','conflicting')),
          conflicting_notes TEXT NOT NULL DEFAULT '',
          created_by TEXT NOT NULL DEFAULT 'system',
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS affiliate_programmes (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          broker_id INTEGER NOT NULL REFERENCES brokers(id) ON DELETE CASCADE,
          legal_entity_id INTEGER REFERENCES legal_entities(id) ON DELETE SET NULL,
          programme_name TEXT NOT NULL,
          affiliate_id TEXT NOT NULL DEFAULT '',
          agreement_status TEXT NOT NULL DEFAULT 'research_only'
            CHECK (agreement_status IN ('none','research_only','pending','active','suspended','expired')),
          compliance_status TEXT NOT NULL DEFAULT 'unreviewed'
            CHECK (compliance_status IN ('unreviewed','pending','approved','rejected')),
          promotional_restrictions TEXT NOT NULL DEFAULT '',
          required_disclosure TEXT NOT NULL DEFAULT 'Your Market Gateway may receive compensation if you open an account through an enabled partner referral link. Commercial relationships do not affect our independent research or rankings.',
          required_risk_warning TEXT NOT NULL DEFAULT 'Trading leveraged financial instruments carries a high risk of losing money rapidly. Ensure you understand how these products work and whether you can afford to take the high risk of losing your money.',
          effective_date TEXT,
          expiry_date TEXT,
          campaign_enabled INTEGER NOT NULL DEFAULT 0,
          review_date TEXT,
          notes TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS referral_links (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          programme_id INTEGER NOT NULL REFERENCES affiliate_programmes(id) ON DELETE CASCADE,
          broker_id INTEGER NOT NULL REFERENCES brokers(id) ON DELETE CASCADE,
          legal_entity_id INTEGER NOT NULL REFERENCES legal_entities(id) ON DELETE CASCADE,
          jurisdiction_id INTEGER NOT NULL REFERENCES jurisdictions(id) ON DELETE CASCADE,
          product_id INTEGER NOT NULL REFERENCES financial_products(id) ON DELETE CASCADE,
          customer_category TEXT NOT NULL DEFAULT 'retail'
            CHECK (customer_category IN ('retail','professional','institutional')),
          referral_code TEXT NOT NULL UNIQUE,
          campaign_name TEXT NOT NULL DEFAULT '',
          destination_url TEXT NOT NULL,
          link_enabled INTEGER NOT NULL DEFAULT 0,
          compliance_approved INTEGER NOT NULL DEFAULT 0,
          effective_date TEXT,
          expiry_date TEXT,
          required_disclosure TEXT NOT NULL DEFAULT '',
          required_risk_warning TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS activation_controls (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          scope_type TEXT NOT NULL,
          scope_key TEXT NOT NULL,
          is_enabled INTEGER NOT NULL DEFAULT 0,
          updated_by TEXT NOT NULL DEFAULT 'system',
          updated_at TEXT NOT NULL DEFAULT (datetime('now')),
          reason TEXT NOT NULL DEFAULT '',
          UNIQUE(scope_type, scope_key)
        );

        CREATE TABLE IF NOT EXISTS referral_clicks (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          referral_link_id INTEGER NOT NULL REFERENCES referral_links(id) ON DELETE CASCADE,
          broker_id INTEGER NOT NULL REFERENCES brokers(id) ON DELETE CASCADE,
          jurisdiction_id INTEGER NOT NULL REFERENCES jurisdictions(id) ON DELETE CASCADE,
          product_id INTEGER NOT NULL REFERENCES financial_products(id) ON DELETE CASCADE,
          clicked_at TEXT NOT NULL DEFAULT (datetime('now')),
          referrer_path TEXT NOT NULL DEFAULT ''
        );

        CREATE TABLE IF NOT EXISTS commercial_reports (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          broker_id INTEGER NOT NULL REFERENCES brokers(id) ON DELETE CASCADE,
          jurisdiction_id INTEGER REFERENCES jurisdictions(id) ON DELETE SET NULL,
          product_id INTEGER REFERENCES financial_products(id) ON DELETE SET NULL,
          period_month TEXT NOT NULL,
          clicks INTEGER NOT NULL DEFAULT 0,
          qualified_accounts INTEGER NOT NULL DEFAULT 0,
          commission_amount REAL NOT NULL DEFAULT 0,
          commission_currency TEXT NOT NULL DEFAULT 'GBP',
          source_note TEXT NOT NULL DEFAULT '',
          recorded_by TEXT NOT NULL DEFAULT 'admin',
          recorded_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS education_articles (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          slug TEXT NOT NULL UNIQUE,
          title TEXT NOT NULL,
          category TEXT NOT NULL,
          content_type TEXT NOT NULL DEFAULT 'article'
            CHECK (content_type IN ('article','guide','tutorial','protection')),
          summary TEXT NOT NULL,
          body_markdown TEXT NOT NULL,
          reading_time_minutes INTEGER NOT NULL DEFAULT 5,
          key_takeaways_json TEXT NOT NULL DEFAULT '[]',
          publication_status TEXT NOT NULL DEFAULT 'published'
            CHECK (publication_status IN ('draft','published','archived')),
          author_name TEXT NOT NULL DEFAULT 'YMG Editorial Research Team',
          published_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS glossary_terms (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          slug TEXT NOT NULL UNIQUE,
          term TEXT NOT NULL,
          category TEXT NOT NULL,
          definition TEXT NOT NULL,
          example_context TEXT NOT NULL DEFAULT '',
          related_product_slug TEXT NOT NULL DEFAULT ''
        );

        CREATE TABLE IF NOT EXISTS faqs (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          category TEXT NOT NULL,
          question TEXT NOT NULL,
          answer TEXT NOT NULL,
          jurisdiction_id INTEGER REFERENCES jurisdictions(id) ON DELETE SET NULL,
          display_order INTEGER NOT NULL DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS admin_users (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          email TEXT NOT NULL UNIQUE,
          display_name TEXT NOT NULL,
          role TEXT NOT NULL
            CHECK (role IN ('super_admin','researcher','editor','compliance','commercial')),
          password_hash TEXT NOT NULL,
          password_salt TEXT NOT NULL,
          is_active INTEGER NOT NULL DEFAULT 1,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          last_login_at TEXT
        );

        CREATE TABLE IF NOT EXISTS admin_sessions (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          token_hash TEXT NOT NULL UNIQUE,
          user_id INTEGER,
          role TEXT NOT NULL,
          display_name TEXT NOT NULL,
          email TEXT NOT NULL,
          expires_at TEXT NOT NULL,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS audit_logs (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          actor_email TEXT NOT NULL,
          actor_role TEXT NOT NULL,
          action TEXT NOT NULL,
          target_type TEXT NOT NULL,
          target_id TEXT NOT NULL DEFAULT '',
          details_json TEXT NOT NULL DEFAULT '{}',
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS contact_submissions (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          email TEXT NOT NULL,
          subject TEXT NOT NULL,
          country_code TEXT NOT NULL DEFAULT '',
          message TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','reviewed','resolved')),
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE INDEX IF NOT EXISTS idx_jurisdictions_continent ON jurisdictions(continent);
        CREATE INDEX IF NOT EXISTS idx_jurisdictions_status ON jurisdictions(publication_status, research_status);
        CREATE INDEX IF NOT EXISTS idx_regulators_jurisdiction ON regulators(jurisdiction_id);
        CREATE INDEX IF NOT EXISTS idx_brokers_status ON brokers(publication_status, admission_status);
        CREATE INDEX IF NOT EXISTS idx_legal_entities_broker ON legal_entities(broker_id);
        CREATE INDEX IF NOT EXISTS idx_legal_entities_jurisdiction ON legal_entities(jurisdiction_id);
        CREATE INDEX IF NOT EXISTS idx_licences_entity ON regulatory_licences(legal_entity_id);
        CREATE INDEX IF NOT EXISTS idx_licences_regulator ON regulatory_licences(regulator_id);
        CREATE INDEX IF NOT EXISTS idx_eligibility_lookup ON broker_jurisdiction_eligibility(jurisdiction_id, customer_category, eligibility_status);
        CREATE INDEX IF NOT EXISTS idx_eligibility_broker ON broker_jurisdiction_eligibility(broker_id, jurisdiction_id);
        CREATE INDEX IF NOT EXISTS idx_evidence_broker ON evidence_records(broker_id, evidence_status);
        CREATE INDEX IF NOT EXISTS idx_evidence_expiry ON evidence_records(expiry_date, evidence_status);
        CREATE INDEX IF NOT EXISTS idx_referrals_code ON referral_links(referral_code);
        CREATE INDEX IF NOT EXISTS idx_referrals_lookup ON referral_links(broker_id, jurisdiction_id, product_id, customer_category);
        CREATE INDEX IF NOT EXISTS idx_sessions_hash ON admin_sessions(token_hash);
        CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at);
      `);
    },
  },
];

export function initDatabase(customPath?: string): Database.Database {
  const dbPath =
    customPath ||
    process.env.YMG_DB_PATH ||
    path.resolve(process.cwd(), 'data', 'ymg.db');

  if (dbPath !== ':memory:') {
    const dir = path.dirname(dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  const applied = new Set<number>(
    (db.prepare('SELECT version FROM schema_migrations').all() as { version: number }[]).map(
      (r) => r.version
    )
  );

  for (const migration of migrations) {
    if (!applied.has(migration.version)) {
      const tx = db.transaction(() => {
        migration.up(db);
        db.prepare('INSERT INTO schema_migrations (version, name) VALUES (?, ?)').run(
          migration.version,
          migration.name
        );
      });
      tx();
    }
  }

  return db;
}

export async function createDatabaseBackup(
  db: Database.Database,
  label = 'manual'
): Promise<{ filename: string; sizeBytes: number; createdAt: string }> {
  const backupDir = path.resolve(process.cwd(), 'data', 'backups');
  if (!fs.existsSync(backupDir)) {
    fs.mkdirSync(backupDir, { recursive: true });
  }
  const safeLabel = label.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || 'manual';
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const filename = `ymg-backup-${safeLabel}-${stamp}.db`;
  const targetPath = path.resolve(backupDir, filename);

  if (!targetPath.startsWith(backupDir + path.sep)) {
    throw new Error('Invalid backup path');
  }

  await db.backup(targetPath);
  const stats = fs.statSync(targetPath);
  return {
    filename,
    sizeBytes: stats.size,
    createdAt: new Date().toISOString(),
  };
}
