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
  {
    version: 2,
    name: 'phase4a_global_affiliate_intelligence',
    up: (db) => {
      db.exec(`
        CREATE TABLE IF NOT EXISTS affiliate_networks (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          slug TEXT NOT NULL UNIQUE,
          name TEXT NOT NULL,
          network_type TEXT NOT NULL DEFAULT 'shared_network'
            CHECK (network_type IN ('shared_network','tracking_platform','group_hub')),
          official_website TEXT NOT NULL DEFAULT '',
          publisher_registration_url TEXT NOT NULL DEFAULT '',
          individual_eligibility TEXT NOT NULL DEFAULT 'direct_confirmation_required'
            CHECK (individual_eligibility IN ('confirmed_accepted','accepted_with_conditions','confirmed_unavailable','restricted','direct_confirmation_required','research_pending')),
          corporate_eligibility TEXT NOT NULL DEFAULT 'direct_confirmation_required'
            CHECK (corporate_eligibility IN ('confirmed_accepted','accepted_with_conditions','confirmed_unavailable','restricted','direct_confirmation_required','research_pending')),
          uk_publisher_eligibility TEXT NOT NULL DEFAULT 'direct_confirmation_required'
            CHECK (uk_publisher_eligibility IN ('confirmed_accepted','accepted_with_conditions','confirmed_unavailable','restricted','direct_confirmation_required','research_pending')),
          network_approval_requirements TEXT NOT NULL DEFAULT '',
          broker_approval_requirements TEXT NOT NULL DEFAULT '',
          commission_payment_arrangements TEXT NOT NULL DEFAULT '',
          network_fees TEXT NOT NULL DEFAULT '',
          financial_marketing_restrictions TEXT NOT NULL DEFAULT '',
          geographic_restrictions TEXT NOT NULL DEFAULT '',
          tracking_reporting_capabilities TEXT NOT NULL DEFAULT '',
          comparative_assessment TEXT NOT NULL DEFAULT '',
          evidence_urls_json TEXT NOT NULL DEFAULT '[]',
          verification_status TEXT NOT NULL DEFAULT 'partial_official'
            CHECK (verification_status IN ('verified_official','partial_official','owner_supplied','direct_confirmation_required','unverified','stale')),
          last_researched_at TEXT,
          notes TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS partner_profiles (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          slug TEXT NOT NULL UNIQUE,
          profile_type TEXT NOT NULL CHECK (profile_type IN ('individual','corporate')),
          is_preferred INTEGER NOT NULL DEFAULT 0,
          profile_name TEXT NOT NULL,
          legal_entity_name TEXT NOT NULL DEFAULT '',
          company_registration_number TEXT NOT NULL DEFAULT '',
          country_of_incorporation_or_residence TEXT NOT NULL DEFAULT '',
          registered_address TEXT NOT NULL DEFAULT '',
          authorised_representative TEXT NOT NULL DEFAULT '',
          business_email TEXT NOT NULL DEFAULT '',
          business_phone TEXT NOT NULL DEFAULT '',
          primary_website TEXT NOT NULL DEFAULT '',
          business_activities TEXT NOT NULL DEFAULT '',
          professional_background TEXT NOT NULL DEFAULT '',
          trading_education_experience TEXT NOT NULL DEFAULT '',
          affiliate_marketing_experience TEXT NOT NULL DEFAULT '',
          marketing_strategy TEXT NOT NULL DEFAULT '',
          audience_characteristics TEXT NOT NULL DEFAULT '',
          intended_promotional_activities TEXT NOT NULL DEFAULT '',
          website_ownership_statement TEXT NOT NULL DEFAULT '',
          completeness_notes TEXT NOT NULL DEFAULT '',
          missing_fields_json TEXT NOT NULL DEFAULT '[]',
          last_verified_at TEXT,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS marketing_channels (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          slug TEXT NOT NULL UNIQUE,
          name TEXT NOT NULL,
          channel_type TEXT NOT NULL DEFAULT 'website'
            CHECK (channel_type IN ('website','education_brand','youtube','telegram','editorial_content','seo_organic','other')),
          official_url TEXT NOT NULL DEFAULT '',
          description TEXT NOT NULL DEFAULT '',
          audience_size_verified TEXT NOT NULL DEFAULT 'Unverified — awaiting owner analytics confirmation',
          audience_geography_verified TEXT NOT NULL DEFAULT 'Unverified — awaiting owner analytics confirmation',
          content_categories_json TEXT NOT NULL DEFAULT '[]',
          traffic_acquisition_methods TEXT NOT NULL DEFAULT '',
          intended_promotional_activities TEXT NOT NULL DEFAULT '',
          analytics_verified INTEGER NOT NULL DEFAULT 0,
          is_approved_for_applications INTEGER NOT NULL DEFAULT 1,
          last_verified_at TEXT,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS broker_affiliate_intelligence (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          broker_id INTEGER NOT NULL UNIQUE REFERENCES brokers(id) ON DELETE CASCADE,
          has_affiliate_programme TEXT NOT NULL DEFAULT 'research_pending'
            CHECK (has_affiliate_programme IN ('confirmed','likely_restricted','confirmed_unavailable','direct_confirmation_required','research_pending')),
          programme_name TEXT NOT NULL DEFAULT '',
          programme_operator TEXT NOT NULL DEFAULT '',
          contracting_legal_entity_id INTEGER REFERENCES legal_entities(id) ON DELETE SET NULL,
          contracting_entity_name TEXT NOT NULL DEFAULT '',
          affiliate_registration_url TEXT NOT NULL DEFAULT '',
          partner_portal_url TEXT NOT NULL DEFAULT '',
          ib_programme_url TEXT NOT NULL DEFAULT '',
          corporate_application_url TEXT NOT NULL DEFAULT '',
          individual_application_url TEXT NOT NULL DEFAULT '',
          contact_email TEXT NOT NULL DEFAULT '',
          partnership_department_contact TEXT NOT NULL DEFAULT '',
          affiliate_network_id INTEGER REFERENCES affiliate_networks(id) ON DELETE SET NULL,
          tracking_platform_name TEXT NOT NULL DEFAULT '',
          partner_countries_accepted TEXT NOT NULL DEFAULT 'Direct confirmation required',
          referred_client_countries_accepted TEXT NOT NULL DEFAULT 'Varies by broker legal entity and regional regulation',
          supported_products_json TEXT NOT NULL DEFAULT '[]',
          accepted_marketing_channels_json TEXT NOT NULL DEFAULT '[]',
          website_publisher_requirements TEXT NOT NULL DEFAULT 'Direct confirmation required',
          min_traffic_requirements TEXT NOT NULL DEFAULT 'Not publicly specified — direct confirmation required',
          onboarding_procedure TEXT NOT NULL DEFAULT '',
          estimated_approval_time TEXT NOT NULL DEFAULT 'Not publicly documented',
          required_verification_documents_json TEXT NOT NULL DEFAULT '[]',
          commercial_models_json TEXT NOT NULL DEFAULT '["unconfirmed"]',
          commission_currency TEXT NOT NULL DEFAULT 'USD',
          advertised_commission_summary TEXT NOT NULL DEFAULT 'Not publicly disclosed — direct confirmation required',
          qualifying_deposit_requirement TEXT NOT NULL DEFAULT 'Not publicly disclosed',
          qualifying_trading_requirement TEXT NOT NULL DEFAULT 'Not publicly disclosed',
          qualified_client_definition TEXT NOT NULL DEFAULT 'Not publicly disclosed',
          payment_methods_json TEXT NOT NULL DEFAULT '[]',
          payment_frequency TEXT NOT NULL DEFAULT 'Not publicly disclosed',
          min_payout_threshold TEXT NOT NULL DEFAULT 'Not publicly disclosed',
          clawback_reversal_conditions TEXT NOT NULL DEFAULT 'Subject to official partner terms — direct review required',
          negative_carryover_policy TEXT NOT NULL DEFAULT 'Not publicly disclosed',
          country_commission_differences TEXT NOT NULL DEFAULT 'Varies by referred client jurisdiction and regulatory tier',
          product_commission_differences TEXT NOT NULL DEFAULT 'Varies by instrument class and account type',
          promotional_restrictions TEXT NOT NULL DEFAULT '',
          financial_promotion_compliance_flag INTEGER NOT NULL DEFAULT 1,
          terms_url TEXT NOT NULL DEFAULT '',
          individual_eligibility_status TEXT NOT NULL DEFAULT 'research_pending'
            CHECK (individual_eligibility_status IN ('confirmed_accepted','accepted_with_conditions','confirmed_unavailable','restricted','direct_confirmation_required','research_pending')),
          individual_uk_accepted TEXT NOT NULL DEFAULT 'direct_confirmation_required'
            CHECK (individual_uk_accepted IN ('confirmed_accepted','accepted_with_conditions','confirmed_unavailable','restricted','direct_confirmation_required','research_pending')),
          individual_requirements_json TEXT NOT NULL DEFAULT '{}',
          corporate_eligibility_status TEXT NOT NULL DEFAULT 'research_pending'
            CHECK (corporate_eligibility_status IN ('confirmed_accepted','accepted_with_conditions','confirmed_unavailable','restricted','direct_confirmation_required','research_pending')),
          corporate_uk_accepted TEXT NOT NULL DEFAULT 'direct_confirmation_required'
            CHECK (corporate_uk_accepted IN ('confirmed_accepted','accepted_with_conditions','confirmed_unavailable','restricted','direct_confirmation_required','research_pending')),
          topquest_eligibility_assessment TEXT NOT NULL DEFAULT 'direct_confirmation_required'
            CHECK (topquest_eligibility_assessment IN ('confirmed_accepted','accepted_with_conditions','confirmed_unavailable','restricted','direct_confirmation_required','research_pending')),
          corporate_requirements_json TEXT NOT NULL DEFAULT '{}',
          partnership_flexibility_json TEXT NOT NULL DEFAULT '{}',
          preferred_applicant_type TEXT NOT NULL DEFAULT 'corporate'
            CHECK (preferred_applicant_type IN ('corporate','individual','review_existing','undecided','not_applicable')),
          preferred_applicant_reasoning TEXT NOT NULL DEFAULT '',
          lifecycle_state TEXT NOT NULL DEFAULT 'programme_research_pending'
            CHECK (lifecycle_state IN (
              'programme_research_pending','programme_discovered','eligibility_research_in_progress',
              'direct_confirmation_required','existing_partnership_identified','application_eligibility_established',
              'application_preparation_pending','application_prepared','owner_review_required',
              'application_submitted','email_verification_required','identity_verification_required',
              'corporate_verification_required','awaiting_broker_approval','commercial_terms_under_review',
              'partnership_approved','referral_links_received','referral_links_verified',
              'compliance_review_required','commercial_activation_eligible','commercial_activation_authorised',
              'partnership_active','partnership_suspended','application_rejected',
              'partnership_terminated','programme_unavailable','not_currently_pursuing'
            )),
          priority_score INTEGER NOT NULL DEFAULT 30,
          priority_tier TEXT NOT NULL DEFAULT 'medium'
            CHECK (priority_tier IN ('quick_win','high','medium','low','deferred','not_applicable')),
          priority_override TEXT
            CHECK (priority_override IS NULL OR priority_override IN ('quick_win','high','medium','low','deferred','not_applicable')),
          priority_explanation TEXT NOT NULL DEFAULT '',
          recommended_next_action TEXT NOT NULL DEFAULT '',
          follow_up_date TEXT,
          automation_readiness_json TEXT NOT NULL DEFAULT '{}',
          evidence_urls_json TEXT NOT NULL DEFAULT '[]',
          verification_status TEXT NOT NULL DEFAULT 'unverified'
            CHECK (verification_status IN ('verified_official','partial_official','owner_supplied','direct_confirmation_required','unverified','stale')),
          research_confidence TEXT NOT NULL DEFAULT 'pending'
            CHECK (research_confidence IN ('high','medium','low','pending')),
          research_limitations TEXT NOT NULL DEFAULT '',
          last_researched_at TEXT,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS broker_partnerships (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          broker_id INTEGER NOT NULL REFERENCES brokers(id) ON DELETE CASCADE,
          intelligence_id INTEGER REFERENCES broker_affiliate_intelligence(id) ON DELETE SET NULL,
          legal_entity_id INTEGER REFERENCES legal_entities(id) ON DELETE SET NULL,
          affiliate_network_id INTEGER REFERENCES affiliate_networks(id) ON DELETE SET NULL,
          partner_profile_id INTEGER REFERENCES partner_profiles(id) ON DELETE SET NULL,
          existing_affiliate_programme_id INTEGER REFERENCES affiliate_programmes(id) ON DELETE SET NULL,
          relationship_name TEXT NOT NULL,
          programme_operator TEXT NOT NULL DEFAULT '',
          contracting_counterparty TEXT NOT NULL DEFAULT '',
          applicant_type TEXT NOT NULL CHECK (applicant_type IN ('individual','corporate')),
          applicant_identity TEXT NOT NULL DEFAULT '',
          provenance TEXT NOT NULL DEFAULT 'ymg_application'
            CHECK (provenance IN ('owner_supplied','ymg_application','verified_official','network_registration')),
          is_existing_relationship INTEGER NOT NULL DEFAULT 0,
          external_affiliate_id TEXT NOT NULL DEFAULT '',
          approved_channels_json TEXT NOT NULL DEFAULT '[]',
          permitted_jurisdictions_json TEXT NOT NULL DEFAULT '[]',
          permitted_products_json TEXT NOT NULL DEFAULT '[]',
          lifecycle_state TEXT NOT NULL DEFAULT 'application_preparation_pending'
            CHECK (lifecycle_state IN (
              'programme_research_pending','programme_discovered','eligibility_research_in_progress',
              'direct_confirmation_required','existing_partnership_identified','application_eligibility_established',
              'application_preparation_pending','application_prepared','owner_review_required',
              'application_submitted','email_verification_required','identity_verification_required',
              'corporate_verification_required','awaiting_broker_approval','commercial_terms_under_review',
              'partnership_approved','referral_links_received','referral_links_verified',
              'compliance_review_required','commercial_activation_eligible','commercial_activation_authorised',
              'partnership_active','partnership_suspended','application_rejected',
              'partnership_terminated','programme_unavailable','not_currently_pursuing'
            )),
          commercial_model TEXT NOT NULL DEFAULT 'unconfirmed'
            CHECK (commercial_model IN ('cpa','revenue_share','ib_rebates','hybrid','sub_affiliate','fixed_fee','other','unconfirmed')),
          negotiated_terms_summary TEXT NOT NULL DEFAULT '',
          agreement_effective_date TEXT,
          agreement_expiry_date TEXT,
          termination_provisions TEXT NOT NULL DEFAULT '',
          referral_link_verified INTEGER NOT NULL DEFAULT 0,
          compliance_review_status TEXT NOT NULL DEFAULT 'not_started'
            CHECK (compliance_review_status IN ('not_started','pending','legal_review_flagged','approved','rejected')),
          owner_activation_authorised INTEGER NOT NULL DEFAULT 0,
          commercial_activation_eligible INTEGER NOT NULL DEFAULT 0,
          duplicate_guard_key TEXT NOT NULL DEFAULT '',
          follow_up_date TEXT,
          notes TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS partnership_evidence (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          broker_id INTEGER REFERENCES brokers(id) ON DELETE CASCADE,
          intelligence_id INTEGER REFERENCES broker_affiliate_intelligence(id) ON DELETE CASCADE,
          partnership_id INTEGER REFERENCES broker_partnerships(id) ON DELETE CASCADE,
          affiliate_network_id INTEGER REFERENCES affiliate_networks(id) ON DELETE CASCADE,
          source_type TEXT NOT NULL DEFAULT 'official_affiliate_page'
            CHECK (source_type IN ('official_broker_website','official_affiliate_page','official_partner_portal','official_terms','official_network_page','regulatory_authority','owner_supplied','secondary_lead')),
          source_url TEXT NOT NULL,
          source_title TEXT NOT NULL DEFAULT '',
          verified_fact TEXT NOT NULL,
          confidence TEXT NOT NULL DEFAULT 'medium' CHECK (confidence IN ('high','medium','low')),
          verification_date TEXT NOT NULL,
          review_due_date TEXT,
          status TEXT NOT NULL DEFAULT 'verified'
            CHECK (status IN ('verified','owner_supplied_unverified','secondary_lead','stale','conflicting')),
          notes TEXT NOT NULL DEFAULT '',
          recorded_by TEXT NOT NULL DEFAULT 'ymg-phase4a-research',
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS partnership_lifecycle_events (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          broker_id INTEGER NOT NULL REFERENCES brokers(id) ON DELETE CASCADE,
          intelligence_id INTEGER REFERENCES broker_affiliate_intelligence(id) ON DELETE CASCADE,
          partnership_id INTEGER REFERENCES broker_partnerships(id) ON DELETE CASCADE,
          from_state TEXT NOT NULL DEFAULT '',
          to_state TEXT NOT NULL,
          action_type TEXT NOT NULL DEFAULT 'state_transition',
          actor_email TEXT NOT NULL,
          actor_role TEXT NOT NULL,
          owner_confirmed INTEGER NOT NULL DEFAULT 0,
          evidence_reference TEXT NOT NULL DEFAULT '',
          notes TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS partnership_research_tasks (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          broker_id INTEGER NOT NULL REFERENCES brokers(id) ON DELETE CASCADE,
          task_type TEXT NOT NULL DEFAULT 'incomplete_research'
            CHECK (task_type IN ('new_broker_discovery','incomplete_research','stale_evidence','direct_confirmation','existing_relationship_audit','programme_change_check','owner_reverification')),
          status TEXT NOT NULL DEFAULT 'open'
            CHECK (status IN ('open','in_progress','blocked_external','completed','dismissed')),
          priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('high','medium','low')),
          summary TEXT NOT NULL,
          next_step TEXT NOT NULL DEFAULT '',
          due_date TEXT,
          assigned_to TEXT NOT NULL DEFAULT '',
          completed_at TEXT,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE INDEX IF NOT EXISTS idx_bai_broker ON broker_affiliate_intelligence(broker_id);
        CREATE INDEX IF NOT EXISTS idx_bai_lifecycle ON broker_affiliate_intelligence(lifecycle_state);
        CREATE INDEX IF NOT EXISTS idx_bai_priority ON broker_affiliate_intelligence(priority_tier, priority_score);
        CREATE INDEX IF NOT EXISTS idx_bai_network ON broker_affiliate_intelligence(affiliate_network_id);
        CREATE INDEX IF NOT EXISTS idx_bp_broker ON broker_partnerships(broker_id);
        CREATE INDEX IF NOT EXISTS idx_bp_existing ON broker_partnerships(is_existing_relationship, lifecycle_state);
        CREATE INDEX IF NOT EXISTS idx_pe_broker ON partnership_evidence(broker_id, status);
        CREATE INDEX IF NOT EXISTS idx_ple_broker ON partnership_lifecycle_events(broker_id, created_at);
        CREATE INDEX IF NOT EXISTS idx_prt_status ON partnership_research_tasks(status, priority, broker_id);
      `);
    },
  },
  {
    version: 3,
    name: 'phase4b_assisted_applications_and_networks',
    up: (db) => {
      const addColumnIfMissing = (table: string, column: string, definition: string) => {
        const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
        if (!cols.some((c) => c.name === column)) {
          db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
        }
      };

      // 1. Partner Profiles: separate Registered Office, Correspondence, and Courier addresses
      addColumnIfMissing('partner_profiles', 'correspondence_address', "TEXT NOT NULL DEFAULT ''");
      addColumnIfMissing('partner_profiles', 'courier_address', "TEXT NOT NULL DEFAULT ''");
      addColumnIfMissing('partner_profiles', 'default_address_type', "TEXT NOT NULL DEFAULT 'registered'");

      // 2. Marketing Channels: archive/restore + verified analytics notes
      addColumnIfMissing('marketing_channels', 'is_archived', 'INTEGER NOT NULL DEFAULT 0');
      addColumnIfMissing('marketing_channels', 'analytics_notes', "TEXT NOT NULL DEFAULT ''");

      // 3. Broker Affiliate Intelligence: explicit programme type & IB publisher eligibility distinction
      addColumnIfMissing('broker_affiliate_intelligence', 'programme_type', "TEXT NOT NULL DEFAULT 'direct_portal'");
      addColumnIfMissing(
        'broker_affiliate_intelligence',
        'ib_accepts_publishers',
        "TEXT NOT NULL DEFAULT 'direct_confirmation_required'"
      );

      // Non-destructive backfill of programme_type only where still default
      db.exec(`
        UPDATE broker_affiliate_intelligence
        SET programme_type = 'unavailable'
        WHERE programme_type = 'direct_portal'
          AND has_affiliate_programme = 'confirmed_unavailable';

        UPDATE broker_affiliate_intelligence
        SET programme_type = 'shared_network'
        WHERE programme_type = 'direct_portal'
          AND affiliate_network_id IN (
            SELECT id FROM affiliate_networks WHERE network_type = 'shared_network'
          );

        UPDATE broker_affiliate_intelligence
        SET programme_type = 'tracking_platform'
        WHERE programme_type = 'direct_portal'
          AND affiliate_network_id IN (
            SELECT id FROM affiliate_networks WHERE network_type = 'tracking_platform'
          );

        UPDATE broker_affiliate_intelligence
        SET programme_type = 'group_hub'
        WHERE programme_type = 'direct_portal'
          AND affiliate_network_id IN (
            SELECT id FROM affiliate_networks WHERE network_type = 'group_hub'
          );

        UPDATE broker_affiliate_intelligence
        SET ib_accepts_publishers = 'restricted'
        WHERE ib_accepts_publishers = 'direct_confirmation_required'
          AND broker_id = (SELECT id FROM brokers WHERE slug = 'ig');
      `);

      // 4. Reusable Shared Affiliate Network Publisher Accounts (no credentials/secrets stored)
      db.exec(`
        CREATE TABLE IF NOT EXISTS network_publisher_accounts (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          affiliate_network_id INTEGER NOT NULL REFERENCES affiliate_networks(id) ON DELETE CASCADE,
          slug TEXT NOT NULL UNIQUE,
          account_name TEXT NOT NULL,
          applicant_type TEXT NOT NULL DEFAULT 'unverified'
            CHECK (applicant_type IN ('corporate','individual','unverified')),
          partner_profile_id INTEGER REFERENCES partner_profiles(id) ON DELETE SET NULL,
          account_identifier TEXT NOT NULL DEFAULT '',
          account_status TEXT NOT NULL DEFAULT 'pending_verification'
            CHECK (account_status IN ('not_registered','pending_verification','active','suspended','inactive')),
          reusability_confirmed INTEGER NOT NULL DEFAULT 0,
          reusability_notes TEXT NOT NULL DEFAULT '',
          is_default INTEGER NOT NULL DEFAULT 0,
          portal_url TEXT NOT NULL DEFAULT '',
          last_verified_at TEXT,
          notes TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS external_network_sync_records (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          provider TEXT NOT NULL DEFAULT 'impact',
          record_type TEXT NOT NULL
            CHECK (record_type IN ('programme','contract','terms','tracking_link')),
          external_id TEXT NOT NULL,
          external_name TEXT NOT NULL DEFAULT '',
          broker_id INTEGER REFERENCES brokers(id) ON DELETE SET NULL,
          affiliate_network_id INTEGER REFERENCES affiliate_networks(id) ON DELETE SET NULL,
          status TEXT NOT NULL DEFAULT '',
          commercial_terms_summary TEXT NOT NULL DEFAULT '',
          tracking_link_url TEXT NOT NULL DEFAULT '',
          is_draft_link INTEGER NOT NULL DEFAULT 1,
          raw_summary_json TEXT NOT NULL DEFAULT '{}',
          synced_mode TEXT NOT NULL DEFAULT 'mock'
            CHECK (synced_mode IN ('mock','live')),
          synced_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now')),
          UNIQUE(provider, record_type, external_id)
        );

        CREATE INDEX IF NOT EXISTS idx_npa_network ON network_publisher_accounts(affiliate_network_id, is_default);
        CREATE INDEX IF NOT EXISTS idx_ensr_provider ON external_network_sync_records(provider, record_type);
        CREATE INDEX IF NOT EXISTS idx_ensr_broker ON external_network_sync_records(broker_id);
      `);

      // 5. Non-destructive operational records (INSERT OR IGNORE — never overwrites owner-maintained rows)
      db.exec(`
        INSERT OR IGNORE INTO network_publisher_accounts (
          affiliate_network_id, slug, account_name, applicant_type, partner_profile_id,
          account_identifier, account_status, reusability_confirmed, reusability_notes,
          is_default, portal_url, last_verified_at, notes
        )
        SELECT
          an.id,
          'impact-your-market-gateway',
          'Your Market Gateway',
          'unverified',
          NULL,
          'Your Market Gateway (impact.com Media Partner)',
          'pending_verification',
          0,
          'Website ownership verification (impact-site-verification meta tag) and Pepperstone application submission are confirmed by the owner. Legal ownership structure (corporate Topquest Limited vs individual) and marketplace reusability/eligibility for other broker programmes (including IG) have NOT yet been verified — confirm inside Impact.com and update this record once verified.',
          1,
          'https://app.impact.com',
          date('now'),
          'Operational finding recorded in Phase 4B. Pepperstone application submitted via this account (review up to 5 working days). Legal entity ownership and multi-broker marketplace eligibility remain pending owner verification.'
        FROM affiliate_networks an
        WHERE an.slug = 'impact-com';

        INSERT INTO partnership_evidence (
          broker_id, intelligence_id, affiliate_network_id, source_type, source_url,
          source_title, verified_fact, confidence, verification_date, status, notes, recorded_by
        )
        SELECT
          b.id,
          bai.id,
          (SELECT id FROM affiliate_networks WHERE slug = 'impact-com'),
          'owner_supplied',
          'https://app.impact.com',
          'Owner Operational Update — Pepperstone impact.com Application Under Review',
          'Owner confirmed Pepperstone affiliate application submitted via Impact.com publisher account "Your Market Gateway" with website ownership verified; broker review takes up to 5 working days.',
          'high',
          date('now'),
          'verified',
          'Non-destructive Phase 4B operational note. Does not overwrite live owner-maintained status.',
          'ymg-phase4b-operational'
        FROM brokers b
        JOIN broker_affiliate_intelligence bai ON bai.broker_id = b.id
        WHERE b.slug = 'pepperstone'
          AND NOT EXISTS (
            SELECT 1 FROM partnership_evidence pe
            WHERE pe.broker_id = b.id
              AND pe.source_title = 'Owner Operational Update — Pepperstone impact.com Application Under Review'
          );

        INSERT INTO partnership_evidence (
          broker_id, intelligence_id, affiliate_network_id, source_type, source_url,
          source_title, verified_fact, confidence, verification_date, status, notes, recorded_by
        )
        SELECT
          b.id,
          bai.id,
          (SELECT id FROM affiliate_networks WHERE slug = 'impact-com'),
          'official_affiliate_page',
          'https://www.ig.com/uk/introducing-broker-and-affiliates/affiliates',
          'IG Affiliate vs Regulated Introducer Distinction & impact.com Reusability Check',
          'IG operates an affiliate programme associated with impact.com, separate from its Introducing Broker arrangement for regulated/institutional introducers. Reusability of the existing "Your Market Gateway" impact.com publisher account for IG requires direct confirmation inside the marketplace.',
          'high',
          date('now'),
          'verified',
          'Non-destructive Phase 4B operational note distinguishing publisher affiliate access from institutional IB onboarding.',
          'ymg-phase4b-operational'
        FROM brokers b
        JOIN broker_affiliate_intelligence bai ON bai.broker_id = b.id
        WHERE b.slug = 'ig'
          AND NOT EXISTS (
            SELECT 1 FROM partnership_evidence pe
            WHERE pe.broker_id = b.id
              AND pe.source_title = 'IG Affiliate vs Regulated Introducer Distinction & impact.com Reusability Check'
          );
      `);
    },
  },
  {
    version: 4,
    name: 'phase4b3_automation_integrations',
    up: (db) => {
      db.exec(`
        CREATE TABLE IF NOT EXISTS external_api_tokens (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          token_prefix TEXT NOT NULL,
          token_hash TEXT NOT NULL UNIQUE,
          scopes_json TEXT NOT NULL DEFAULT '["partnerships:read"]',
          is_active INTEGER NOT NULL DEFAULT 1,
          expires_at TEXT,
          last_used_at TEXT,
          created_by_email TEXT NOT NULL DEFAULT 'system',
          revoked_at TEXT,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS external_api_idempotency (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          token_id INTEGER NOT NULL REFERENCES external_api_tokens(id) ON DELETE CASCADE,
          idempotency_key TEXT NOT NULL,
          method TEXT NOT NULL,
          path TEXT NOT NULL,
          request_hash TEXT NOT NULL,
          response_status INTEGER NOT NULL,
          response_body_json TEXT NOT NULL,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          UNIQUE(token_id, idempotency_key, method, path)
        );

        CREATE TABLE IF NOT EXISTS broker_partnership_automation_ext (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          partnership_id INTEGER NOT NULL UNIQUE REFERENCES broker_partnerships(id) ON DELETE CASCADE,
          submission_date TEXT,
          application_reference TEXT NOT NULL DEFAULT '',
          verification_status TEXT NOT NULL DEFAULT 'not_started'
            CHECK (verification_status IN ('not_started','pending','id_verified','address_verified','fully_verified','rejected')),
          partnership_approval_status TEXT NOT NULL DEFAULT 'pending'
            CHECK (partnership_approval_status IN ('pending','under_review','approved','rejected','suspended')),
          broker_response_summary TEXT NOT NULL DEFAULT '',
          outstanding_actions TEXT NOT NULL DEFAULT '',
          contractual_requirements TEXT NOT NULL DEFAULT '',
          manager_name TEXT NOT NULL DEFAULT '',
          manager_email TEXT NOT NULL DEFAULT '',
          manager_contact_notes TEXT NOT NULL DEFAULT '',
          api_integration_notes TEXT NOT NULL DEFAULT '',
          last_external_update_at TEXT,
          last_external_actor TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS broker_api_discovery (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          broker_id INTEGER NOT NULL UNIQUE REFERENCES brokers(id) ON DELETE CASCADE,
          affiliate_tech_provider TEXT NOT NULL DEFAULT '',
          api_availability TEXT NOT NULL DEFAULT 'not_publicly_documented'
            CHECK (api_availability IN (
              'confirmed',
              'potentially_available',
              'awaiting_broker_confirmation',
              'not_publicly_documented',
              'confirmed_unavailable'
            )),
          api_docs_url TEXT NOT NULL DEFAULT '',
          auth_method TEXT NOT NULL DEFAULT '',
          available_api_operations TEXT NOT NULL DEFAULT '',
          webhook_postback_availability TEXT NOT NULL DEFAULT '',
          reporting_export_capabilities TEXT NOT NULL DEFAULT '',
          credential_requirements TEXT NOT NULL DEFAULT '',
          known_integration_costs TEXT NOT NULL DEFAULT '',
          connection_status TEXT NOT NULL DEFAULT 'not_configured'
            CHECK (connection_status IN ('not_configured','awaiting_confirmation','connected','error','disabled')),
          last_verified_at TEXT,
          supporting_evidence TEXT NOT NULL DEFAULT '',
          outstanding_enquiries TEXT NOT NULL DEFAULT '',
          trading_api_distinction_note TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS affiliate_provider_connections (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          provider_key TEXT NOT NULL UNIQUE,
          display_name TEXT NOT NULL,
          adapter_type TEXT NOT NULL
            CHECK (adapter_type IN ('impact','cellxpert','direct_api','network_api','webhook','scheduled_feed','csv_import','email_derived')),
          broker_id INTEGER REFERENCES brokers(id) ON DELETE SET NULL,
          enabled INTEGER NOT NULL DEFAULT 0,
          connection_status TEXT NOT NULL DEFAULT 'not_configured'
            CHECK (connection_status IN ('not_configured','awaiting_confirmation','connected','error','disabled')),
          schedule_enabled INTEGER NOT NULL DEFAULT 0,
          schedule_interval_minutes INTEGER NOT NULL DEFAULT 360,
          base_url TEXT NOT NULL DEFAULT '',
          config_json TEXT NOT NULL DEFAULT '{}',
          secret_env_vars_json TEXT NOT NULL DEFAULT '[]',
          capabilities_json TEXT NOT NULL DEFAULT '[]',
          outstanding_requirements TEXT NOT NULL DEFAULT '',
          sync_cursor TEXT NOT NULL DEFAULT '',
          last_synced_at TEXT,
          last_success_at TEXT,
          last_error TEXT NOT NULL DEFAULT '',
          consecutive_failures INTEGER NOT NULL DEFAULT 0,
          next_retry_at TEXT,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS affiliate_sync_runs (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          provider_key TEXT NOT NULL,
          trigger_type TEXT NOT NULL DEFAULT 'manual'
            CHECK (trigger_type IN ('manual','scheduled','webhook','csv_import','email_import')),
          status TEXT NOT NULL DEFAULT 'running'
            CHECK (status IN ('running','success','partial','failed','skipped')),
          mode TEXT NOT NULL DEFAULT 'live'
            CHECK (mode IN ('live','mock','import','not_connected')),
          records_fetched INTEGER NOT NULL DEFAULT 0,
          records_upserted INTEGER NOT NULL DEFAULT 0,
          duplicates_skipped INTEGER NOT NULL DEFAULT 0,
          cursor_before TEXT NOT NULL DEFAULT '',
          cursor_after TEXT NOT NULL DEFAULT '',
          http_status INTEGER,
          error_message TEXT NOT NULL DEFAULT '',
          started_at TEXT NOT NULL DEFAULT (datetime('now')),
          completed_at TEXT
        );

        CREATE TABLE IF NOT EXISTS affiliate_webhook_events (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          provider_key TEXT NOT NULL,
          external_event_id TEXT NOT NULL,
          event_type TEXT NOT NULL DEFAULT 'conversion',
          signature_valid INTEGER NOT NULL DEFAULT 0,
          payload_hash TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL DEFAULT 'processed'
            CHECK (status IN ('processed','duplicate','rejected')),
          error_message TEXT NOT NULL DEFAULT '',
          received_at TEXT NOT NULL DEFAULT (datetime('now')),
          UNIQUE(provider_key, external_event_id)
        );

        CREATE TABLE IF NOT EXISTS affiliate_performance_metrics (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          provider_key TEXT NOT NULL,
          broker_id INTEGER NOT NULL REFERENCES brokers(id) ON DELETE CASCADE,
          metric_date TEXT NOT NULL,
          external_record_id TEXT NOT NULL,
          source_type TEXT NOT NULL DEFAULT 'api'
            CHECK (source_type IN ('api','webhook','csv','email','manual')),
          is_simulated INTEGER NOT NULL DEFAULT 0,
          reporting_currency TEXT NOT NULL DEFAULT 'USD',
          clicks INTEGER,
          registrations INTEGER,
          qualified_conversions INTEGER,
          ftd_count INTEGER,
          trading_volume REAL,
          cpa_commission REAL,
          revshare_commission REAL,
          pending_commission REAL,
          approved_commission REAL,
          paid_commission REAL,
          notes TEXT NOT NULL DEFAULT '',
          raw_reference TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now')),
          UNIQUE(provider_key, external_record_id)
        );

        CREATE TABLE IF NOT EXISTS affiliate_payout_history (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          provider_key TEXT NOT NULL,
          broker_id INTEGER NOT NULL REFERENCES brokers(id) ON DELETE CASCADE,
          external_payout_id TEXT NOT NULL,
          payout_date TEXT NOT NULL,
          reporting_currency TEXT NOT NULL DEFAULT 'USD',
          amount REAL NOT NULL,
          status TEXT NOT NULL DEFAULT 'pending'
            CHECK (status IN ('pending','approved','paid','reversed')),
          payment_method TEXT NOT NULL DEFAULT '',
          reference_code TEXT NOT NULL DEFAULT '',
          is_simulated INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          UNIQUE(provider_key, external_payout_id)
        );

        CREATE INDEX IF NOT EXISTS idx_ext_tokens_hash ON external_api_tokens(token_hash, is_active);
        CREATE INDEX IF NOT EXISTS idx_ext_idemp_lookup ON external_api_idempotency(token_id, idempotency_key);
        CREATE INDEX IF NOT EXISTS idx_bpa_ext_partnership ON broker_partnership_automation_ext(partnership_id);
        CREATE INDEX IF NOT EXISTS idx_bad_broker ON broker_api_discovery(broker_id, api_availability);
        CREATE INDEX IF NOT EXISTS idx_apc_enabled ON affiliate_provider_connections(enabled, schedule_enabled);
        CREATE INDEX IF NOT EXISTS idx_asr_provider ON affiliate_sync_runs(provider_key, started_at);
        CREATE INDEX IF NOT EXISTS idx_awe_provider ON affiliate_webhook_events(provider_key, received_at);
        CREATE INDEX IF NOT EXISTS idx_apm_lookup ON affiliate_performance_metrics(broker_id, metric_date, is_simulated);
        CREATE INDEX IF NOT EXISTS idx_apm_date ON affiliate_performance_metrics(metric_date, reporting_currency);
        CREATE INDEX IF NOT EXISTS idx_aph_lookup ON affiliate_payout_history(broker_id, payout_date, is_simulated);
      `);
    },
  },
  {
    version: 5,
    name: 'phase4b7_jurisdiction_eligibility_freshness_governance',
    up: (db) => {
      const addColumnIfMissing = (table: string, column: string, definition: string) => {
        const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
        if (!cols.some((c) => c.name === column)) {
          db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
        }
      };

      // 1. Additive columns on broker_jurisdiction_eligibility (never overwrites existing last_verified_at or eligibility_status)
      addColumnIfMissing('broker_jurisdiction_eligibility', 'affiliate_promotion_status', "TEXT NOT NULL DEFAULT 'unknown'");
      addColumnIfMissing('broker_jurisdiction_eligibility', 'cpa_tier_summary', "TEXT NOT NULL DEFAULT ''");
      addColumnIfMissing('broker_jurisdiction_eligibility', 'commercial_restrictions_note', "TEXT NOT NULL DEFAULT ''");

      db.exec(`
        UPDATE broker_jurisdiction_eligibility
        SET affiliate_promotion_status = 'permitted'
        WHERE commercial_promotion_permitted = 1
          AND affiliate_promotion_status = 'unknown';

        -- 2. Configurable risk-based review interval policies
        CREATE TABLE IF NOT EXISTS evidence_review_policies (
          category_key TEXT PRIMARY KEY,
          display_name TEXT NOT NULL,
          review_interval_days INTEGER NOT NULL,
          approaching_window_days INTEGER NOT NULL DEFAULT 7,
          priority_rank INTEGER NOT NULL DEFAULT 50,
          description TEXT NOT NULL DEFAULT '',
          updated_by TEXT NOT NULL DEFAULT 'system',
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        INSERT OR IGNORE INTO evidence_review_policies (category_key, display_name, review_interval_days, approaching_window_days, priority_rank, description) VALUES
          ('regulatory_licence_status', 'Regulatory licence status', 30, 7, 10, 'Regulator register verification, licence numbers, permissions, and suspension/revocation status.'),
          ('active_affiliate_jurisdiction_eligibility', 'Active affiliate broker jurisdiction eligibility', 30, 7, 15, 'Jurisdiction client eligibility and legal entity mapping for brokers with active or approved affiliate links.'),
          ('restricted_prohibited_jurisdictions', 'Restricted or prohibited jurisdictions', 30, 7, 20, 'Countries where broker onboarding or financial promotion is restricted or prohibited.'),
          ('affiliate_promotional_permissions', 'Affiliate promotional permissions', 30, 7, 25, 'Country-specific affiliate marketing and financial promotion permissions and exclusions.'),
          ('other_broker_jurisdiction_eligibility', 'Other broker jurisdiction eligibility', 90, 14, 40, 'Jurisdiction eligibility for informational or non-active-affiliate brokers.'),
          ('cpa_rates_commercial_terms', 'CPA rates and commercial terms', 90, 14, 50, 'Confirmed CPA country tiers, revshare schedules, and qualifying deposit/trading terms.'),
          ('broker_products_trading_conditions', 'Broker products and trading conditions', 90, 14, 60, 'Instrument availability, leverage caps, spreads, accounts, and trading platform specifications.'),
          ('corporate_info_headquarters', 'Corporate information and headquarters', 180, 21, 75, 'Corporate group structure, headquarters, official websites, and contact details.'),
          ('general_educational_content', 'General educational content', 365, 30, 90, 'Evergreen educational guides, glossary definitions, and general trading reference material.');

        -- 3. Resource-efficient official source monitoring state (deduplicated per canonical source URL)
        CREATE TABLE IF NOT EXISTS source_monitor_state (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          source_url TEXT NOT NULL UNIQUE,
          last_checked_at TEXT,
          next_check_after TEXT,
          last_http_status INTEGER,
          etag TEXT NOT NULL DEFAULT '',
          last_modified TEXT NOT NULL DEFAULT '',
          content_fingerprint TEXT NOT NULL DEFAULT '',
          source_health TEXT NOT NULL DEFAULT 'unchecked'
            CHECK (source_health IN ('unchecked','healthy','potential_change_detected','source_unavailable')),
          consecutive_failures INTEGER NOT NULL DEFAULT 0,
          last_error TEXT NOT NULL DEFAULT '',
          change_detected_at TEXT,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        -- 4. Scheduled & manual monitoring execution log
        CREATE TABLE IF NOT EXISTS source_monitor_runs (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          trigger_type TEXT NOT NULL DEFAULT 'scheduled'
            CHECK (trigger_type IN ('scheduled','manual')),
          status TEXT NOT NULL DEFAULT 'running'
            CHECK (status IN ('running','completed','skipped','failed')),
          batch_limit INTEGER NOT NULL DEFAULT 12,
          sources_due INTEGER NOT NULL DEFAULT 0,
          sources_checked INTEGER NOT NULL DEFAULT 0,
          sources_deduplicated INTEGER NOT NULL DEFAULT 0,
          potential_changes_detected INTEGER NOT NULL DEFAULT 0,
          sources_unavailable INTEGER NOT NULL DEFAULT 0,
          tasks_created INTEGER NOT NULL DEFAULT 0,
          started_at TEXT NOT NULL DEFAULT (datetime('now')),
          completed_at TEXT,
          summary_json TEXT NOT NULL DEFAULT '{}'
        );

        -- 5. Evidence & Event-Driven Priority Review Tasks
        CREATE TABLE IF NOT EXISTS evidence_review_tasks (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          dedupe_key TEXT UNIQUE,
          task_origin TEXT NOT NULL DEFAULT 'manual'
            CHECK (task_origin IN ('scheduled_freshness','source_change','event_driven','manual')),
          event_type TEXT NOT NULL DEFAULT 'manual_review'
            CHECK (event_type IN (
              'regulatory_warning','licence_suspension_or_change','broker_correspondence',
              'new_jurisdiction_restriction','affiliate_agreement_change','commercial_terms_change',
              'new_legal_entity','official_source_material_change','evidence_overdue',
              'evidence_approaching','source_unavailable','manual_review'
            )),
          priority TEXT NOT NULL DEFAULT 'medium'
            CHECK (priority IN ('critical','high','medium','low')),
          workflow_status TEXT NOT NULL DEFAULT 'research_required'
            CHECK (workflow_status IN ('research_required','in_progress','awaiting_owner_approval','completed','dismissed')),
          broker_id INTEGER REFERENCES brokers(id) ON DELETE CASCADE,
          jurisdiction_id INTEGER REFERENCES jurisdictions(id) ON DELETE SET NULL,
          evidence_record_id INTEGER REFERENCES evidence_records(id) ON DELETE SET NULL,
          partnership_evidence_id INTEGER REFERENCES partnership_evidence(id) ON DELETE SET NULL,
          category_key TEXT NOT NULL DEFAULT 'other_broker_jurisdiction_eligibility',
          source_url TEXT NOT NULL DEFAULT '',
          title TEXT NOT NULL,
          summary TEXT NOT NULL DEFAULT '',
          recommended_action TEXT NOT NULL DEFAULT '',
          due_date TEXT,
          created_by TEXT NOT NULL DEFAULT 'system',
          resolved_at TEXT,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        -- 6. Research Proposals (container for independently reviewable proposed changes)
        CREATE TABLE IF NOT EXISTS research_proposals (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          proposal_code TEXT NOT NULL UNIQUE,
          broker_id INTEGER REFERENCES brokers(id) ON DELETE CASCADE,
          jurisdiction_id INTEGER REFERENCES jurisdictions(id) ON DELETE SET NULL,
          review_task_id INTEGER REFERENCES evidence_review_tasks(id) ON DELETE SET NULL,
          title TEXT NOT NULL,
          summary TEXT NOT NULL DEFAULT '',
          source_origin TEXT NOT NULL DEFAULT 'manual'
            CHECK (source_origin IN ('manual','assisted_research','monitoring','event_driven')),
          status TEXT NOT NULL DEFAULT 'open'
            CHECK (status IN ('open','partially_resolved','completed','closed')),
          created_by_email TEXT NOT NULL DEFAULT 'system',
          created_by_role TEXT NOT NULL DEFAULT 'researcher',
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        -- 7. Granular Proposed Changes
        CREATE TABLE IF NOT EXISTS research_proposal_changes (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          change_uid TEXT NOT NULL UNIQUE,
          proposal_id INTEGER NOT NULL REFERENCES research_proposals(id) ON DELETE CASCADE,
          broker_id INTEGER REFERENCES brokers(id) ON DELETE CASCADE,
          jurisdiction_id INTEGER REFERENCES jurisdictions(id) ON DELETE SET NULL,
          target_table TEXT NOT NULL,
          target_record_id INTEGER,
          target_field TEXT NOT NULL,
          target_lookup_json TEXT NOT NULL DEFAULT '{}',
          current_value_json TEXT NOT NULL DEFAULT 'null',
          proposed_value_json TEXT NOT NULL DEFAULT 'null',
          supporting_evidence TEXT NOT NULL,
          official_source_url TEXT NOT NULL DEFAULT '',
          observation_date TEXT NOT NULL,
          reason TEXT NOT NULL,
          change_category TEXT NOT NULL DEFAULT 'other_broker_jurisdiction_eligibility',
          risk_classification TEXT NOT NULL DEFAULT 'medium'
            CHECK (risk_classification IN ('low','medium','high','critical')),
          is_commercial_change INTEGER NOT NULL DEFAULT 0,
          public_impact_summary TEXT NOT NULL DEFAULT '',
          commercial_impact_summary TEXT NOT NULL DEFAULT '',
          indirect_commercial_impact_json TEXT NOT NULL DEFAULT '{}',
          dependency_group_key TEXT NOT NULL DEFAULT '',
          dependency_explanation TEXT NOT NULL DEFAULT '',
          depends_on_change_uids_json TEXT NOT NULL DEFAULT '[]',
          payload_hash TEXT NOT NULL,
          approval_state TEXT NOT NULL DEFAULT 'awaiting_owner_approval'
            CHECK (approval_state IN ('research_required','awaiting_owner_approval','approved','rejected','deferred','applied','application_failed')),
          approved_payload_hash TEXT NOT NULL DEFAULT '',
          commercial_auth_explicit INTEGER NOT NULL DEFAULT 0,
          commercial_impact_acknowledged INTEGER NOT NULL DEFAULT 0,
          decision_by_email TEXT NOT NULL DEFAULT '',
          decision_by_role TEXT NOT NULL DEFAULT '',
          decision_at TEXT,
          decision_notes TEXT NOT NULL DEFAULT '',
          apply_idempotency_key TEXT NOT NULL DEFAULT '',
          applied_by_email TEXT NOT NULL DEFAULT '',
          applied_at TEXT,
          implementation_result_json TEXT NOT NULL DEFAULT '{}',
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        -- 8. Individual Change-Level Audit History
        CREATE TABLE IF NOT EXISTS research_change_audit_log (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          change_id INTEGER REFERENCES research_proposal_changes(id) ON DELETE SET NULL,
          change_uid TEXT NOT NULL,
          proposal_id INTEGER REFERENCES research_proposals(id) ON DELETE SET NULL,
          broker_id INTEGER REFERENCES brokers(id) ON DELETE SET NULL,
          jurisdiction_id INTEGER REFERENCES jurisdictions(id) ON DELETE SET NULL,
          action TEXT NOT NULL,
          original_value_json TEXT NOT NULL DEFAULT 'null',
          proposed_value_json TEXT NOT NULL DEFAULT 'null',
          resulting_value_json TEXT NOT NULL DEFAULT 'null',
          supporting_evidence TEXT NOT NULL DEFAULT '',
          official_source_url TEXT NOT NULL DEFAULT '',
          research_timestamp TEXT NOT NULL DEFAULT '',
          actor_email TEXT NOT NULL,
          actor_role TEXT NOT NULL,
          decision_timestamp TEXT,
          application_timestamp TEXT,
          application_outcome TEXT NOT NULL DEFAULT '',
          commercial_impact_authorised INTEGER NOT NULL DEFAULT 0,
          commercial_impact_summary TEXT NOT NULL DEFAULT '',
          dependency_info_json TEXT NOT NULL DEFAULT '{}',
          conflict_info_json TEXT NOT NULL DEFAULT '{}',
          notes TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE INDEX IF NOT EXISTS idx_sms_health ON source_monitor_state(source_health, next_check_after);
        CREATE INDEX IF NOT EXISTS idx_smr_started ON source_monitor_runs(trigger_type, started_at);
        CREATE INDEX IF NOT EXISTS idx_ert_status ON evidence_review_tasks(workflow_status, priority, broker_id);
        CREATE INDEX IF NOT EXISTS idx_ert_broker_jur ON evidence_review_tasks(broker_id, jurisdiction_id);
        CREATE INDEX IF NOT EXISTS idx_rp_broker ON research_proposals(broker_id, status);
        CREATE INDEX IF NOT EXISTS idx_rpc_proposal ON research_proposal_changes(proposal_id, approval_state);
        CREATE INDEX IF NOT EXISTS idx_rpc_broker ON research_proposal_changes(broker_id, approval_state);
        CREATE INDEX IF NOT EXISTS idx_rpc_state ON research_proposal_changes(approval_state, is_commercial_change);
        CREATE INDEX IF NOT EXISTS idx_rcal_change ON research_change_audit_log(change_uid, created_at);
        CREATE INDEX IF NOT EXISTS idx_rcal_broker ON research_change_audit_log(broker_id, created_at);
      `);
    },
  },
  {
    version: 6,
    name: 'tickmill_managed_referral_and_programme_country_exclusions',
    up: (db) => {
      db.exec(`
        CREATE TABLE IF NOT EXISTS affiliate_programme_country_exclusions (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          programme_id INTEGER NOT NULL REFERENCES affiliate_programmes(id) ON DELETE CASCADE,
          broker_id INTEGER NOT NULL REFERENCES brokers(id) ON DELETE CASCADE,
          country_iso2 TEXT NOT NULL,
          restriction_reason TEXT NOT NULL DEFAULT '',
          evidence_reference TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          UNIQUE(programme_id, country_iso2)
        );
        CREATE INDEX IF NOT EXISTS idx_apce_broker_iso2
          ON affiliate_programme_country_exclusions (broker_id, country_iso2);
        CREATE INDEX IF NOT EXISTS idx_apce_programme_iso2
          ON affiliate_programme_country_exclusions (programme_id, country_iso2);
      `);
    },
  },
];

export function initDatabase(
  customPath?: string,
  opts?: { maxVersion?: number }
): Database.Database {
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
    if (opts?.maxVersion !== undefined && migration.version > opts.maxVersion) {
      continue;
    }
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
