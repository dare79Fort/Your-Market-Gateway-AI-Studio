import type Database from 'better-sqlite3';
import {
  SEED_JURISDICTIONS,
  SEED_REGULATORS,
  VERIFICATION_DATE,
  EVIDENCE_REVIEW_DATE,
} from './seedJurisdictions.ts';
import { SEED_CORPORATE_GROUPS, SEED_BROKERS } from './seedBrokers.ts';
import { seedPartnershipsIfEmpty } from './seedPartnerships.ts';
import { seedIntegrationsIfEmpty } from './seedIntegrations.ts';
import { seedJurisdictionCoverageExpansion } from './seedJurisdictionCoverage.ts';
import { seedTickmillManagedReferralMigration } from './seedTickmillMigration.ts';
import {
  SEED_CORPORATE_GROUPS_BATCH1,
  SEED_BROKERS_BATCH1,
} from './seedBrokersBatch1.ts';
import {
  SEED_CORPORATE_GROUPS_BATCH2,
  SEED_BROKERS_BATCH2,
} from './seedBrokersBatch2.ts';
import {
  SEED_CORPORATE_GROUPS_BATCH3,
  SEED_BROKERS_BATCH3,
} from './seedBrokersBatch3.ts';
import {
  SEED_CORPORATE_GROUPS_BATCH4,
  SEED_BROKERS_BATCH4,
} from './seedBrokersBatch4.ts';
import {
  SEED_CORPORATE_GROUPS_BATCH5,
  SEED_BROKERS_BATCH5,
} from './seedBrokersBatch5.ts';
import {
  SEED_CORPORATE_GROUPS_BATCH6,
  SEED_BROKERS_BATCH6,
} from './seedBrokersBatch6.ts';
import {
  SEED_PRODUCTS,
  SEED_PLATFORMS,
  SEED_EDUCATION,
  SEED_GLOSSARY,
  SEED_FAQS,
} from './seedContent.ts';

export const EXCLUDED_PUBLIC_BROKER_SLUGS: readonly string[] = [
  // Withdrawn, surrendered, revoked, or suspended licences
  'bdswiss',
  'alvexo',
  'fxdd',
  'xtrade',
  'ifc-markets',
  'fxnovus',
  'gkfx',
  'kerfordfx',
  'arab-financial-brokers',
  'squared-financial',
  'orbex',
  // Active regulatory enforcement warnings, court bans, unregulated-only, or disputed-MISA-only structures
  'savexa',
  'paxforex',
  'modmount',
  'vt-markets',
  'mtrading',
  'forex-club',
  'alpari-international',
  'elev8',
  // Material business-model, B2B-only, acquisition, non-ODP intermediary, or marketing-mismatch findings
  'finotec',
  'nsfx',
  'legacy-fx',
  'weltrade',
  'juno-markets',
  'fintana',
];

const EXCLUDED_PUBLIC_BROKER_SET = new Set<string>(EXCLUDED_PUBLIC_BROKER_SLUGS);

export function seedDatabaseIfEmpty(
  db: Database.Database,
  opts?: { includeIntegrations?: boolean }
): void {
  const runSeed = db.transaction(() => {
    // 1. Default activation controls — ALL COMMERCIAL FUNCTIONALITY DISABLED BY DEFAULT
    const insertControl = db.prepare(`
      INSERT OR IGNORE INTO activation_controls (scope_type, scope_key, is_enabled, updated_by, reason)
      VALUES (?, ?, 0, 'system', ?)
    `);
    insertControl.run('global', 'platform', 'Disabled by default pending owner compliance & legal approval');
    insertControl.run('customer_category', 'retail', 'Disabled by default');
    insertControl.run('customer_category', 'professional', 'Disabled by default');
    insertControl.run('customer_category', 'institutional', 'Disabled by default');

    // 2. Jurisdictions (idempotent sync by iso2/slug)
    const selectJurisdictionByIso2 = db.prepare('SELECT id FROM jurisdictions WHERE UPPER(iso2) = UPPER(?)');
    const insertJurisdiction = db.prepare(`
      INSERT INTO jurisdictions (
        slug, name, official_name, iso2, iso3, flag_emoji, region, continent,
        local_currency, official_languages, forex_regulation, cfd_regulation,
        other_products_regulation, local_licensing_requirements, international_broker_access,
        account_opening_restrictions, leverage_restrictions, consumer_protection,
        investor_compensation, marketing_restrictions, regulatory_warnings,
        local_payment_considerations, research_status, publication_status,
        commercial_enabled, last_verified_at
      ) VALUES (
        @slug, @name, @official_name, @iso2, @iso3, @flag_emoji, @region, @continent,
        @local_currency, @official_languages, @forex_regulation, @cfd_regulation,
        @other_products_regulation, @local_licensing_requirements, @international_broker_access,
        @account_opening_restrictions, @leverage_restrictions, @consumer_protection,
        @investor_compensation, @marketing_restrictions, @regulatory_warnings,
        @local_payment_considerations, @research_status, @publication_status,
        0, @last_verified_at
      )
    `);

    const jurisdictionIdByIso2 = new Map<string, number>();
    for (const j of SEED_JURISDICTIONS) {
      const existing = selectJurisdictionByIso2.get(j.iso2) as { id: number } | undefined;
      if (existing) {
        jurisdictionIdByIso2.set(j.iso2, existing.id);
      } else {
        const info = insertJurisdiction.run(j);
        jurisdictionIdByIso2.set(j.iso2, Number(info.lastInsertRowid));
      }
    }

    // 3. Regulators (idempotent sync by slug)
    const selectRegulatorBySlug = db.prepare('SELECT id FROM regulators WHERE slug = ?');
    const insertRegulator = db.prepare(`
      INSERT INTO regulators (
        slug, official_name, abbreviation, jurisdiction_id, official_website,
        register_url, responsibilities, financial_products_json, licensing_framework,
        consumer_protection, investor_compensation, enforcement_warnings,
        verification_status, last_verified_at
      ) VALUES (
        @slug, @official_name, @abbreviation, @jurisdiction_id, @official_website,
        @register_url, @responsibilities, @financial_products_json, @licensing_framework,
        @consumer_protection, @investor_compensation, @enforcement_warnings,
        @verification_status, @last_verified_at
      )
    `);

    const regulatorIdBySlug = new Map<string, number>();
    for (const r of SEED_REGULATORS) {
      const existing = selectRegulatorBySlug.get(r.slug) as { id: number } | undefined;
      if (existing) {
        regulatorIdBySlug.set(r.slug, existing.id);
        continue;
      }
      const jId = jurisdictionIdByIso2.get(r.jurisdiction_iso2);
      if (!jId) continue;
      const info = insertRegulator.run({
        ...r,
        jurisdiction_id: jId,
        last_verified_at: VERIFICATION_DATE,
      });
      regulatorIdBySlug.set(r.slug, Number(info.lastInsertRowid));
    }

    // 4. Financial Products (idempotent sync by slug)
    const selectProductBySlug = db.prepare('SELECT id FROM financial_products WHERE slug = ?');
    const insertProduct = db.prepare(`
      INSERT INTO financial_products (
        slug, name, category, is_derivative, ownership_distinction, description,
        how_it_works, principal_risks, regulatory_considerations, customer_restrictions,
        commercial_enabled
      ) VALUES (
        @slug, @name, @category, @is_derivative, @ownership_distinction, @description,
        @how_it_works, @principal_risks, @regulatory_considerations, @customer_restrictions,
        0
      )
    `);
    const productIdBySlug = new Map<string, number>();
    for (const p of SEED_PRODUCTS) {
      const existing = selectProductBySlug.get(p.slug) as { id: number } | undefined;
      if (existing) {
        productIdBySlug.set(p.slug, existing.id);
      } else {
        const info = insertProduct.run(p);
        productIdBySlug.set(p.slug, Number(info.lastInsertRowid));
      }
    }

    // 5. Trading Platforms (idempotent sync by slug)
    const selectPlatformBySlug = db.prepare('SELECT id FROM trading_platforms WHERE slug = ?');
    const insertPlatform = db.prepare(`
      INSERT INTO trading_platforms (
        slug, name, vendor, platform_type, description, supported_os_json,
        automated_trading, web_trading, mobile_trading, charting_tools
      ) VALUES (
        @slug, @name, @vendor, @platform_type, @description, @supported_os_json,
        @automated_trading, @web_trading, @mobile_trading, @charting_tools
      )
    `);
    for (const pl of SEED_PLATFORMS) {
      if (!selectPlatformBySlug.get(pl.slug)) {
        insertPlatform.run(pl);
      }
    }

    // 6. Corporate Groups (idempotent sync by slug)
    const selectGroupBySlug = db.prepare('SELECT id FROM corporate_groups WHERE slug = ?');
    const insertGroup = db.prepare(`
      INSERT INTO corporate_groups (
        slug, name, headquarters_country, founded_year, public_listing, overview, website
      ) VALUES (
        @slug, @name, @headquarters_country, @founded_year, @public_listing, @overview, @website
      )
    `);
    const groupIdBySlug = new Map<string, number>();
    const allCorporateGroups = [
      ...SEED_CORPORATE_GROUPS,
      ...SEED_CORPORATE_GROUPS_BATCH1,
      ...SEED_CORPORATE_GROUPS_BATCH2,
      ...SEED_CORPORATE_GROUPS_BATCH3,
      ...SEED_CORPORATE_GROUPS_BATCH4,
      ...SEED_CORPORATE_GROUPS_BATCH5,
      ...SEED_CORPORATE_GROUPS_BATCH6,
    ];
    for (const g of allCorporateGroups) {
      const existing = selectGroupBySlug.get(g.slug) as { id: number } | undefined;
      if (existing) {
        groupIdBySlug.set(g.slug, existing.id);
      } else {
        const info = insertGroup.run(g);
        groupIdBySlug.set(g.slug, Number(info.lastInsertRowid));
      }
    }

    // 7. Brokers, Legal Entities, Licences, Eligibility, Accounts, Evidence, Research-only Affiliates
    const selectBrokerBySlug = db.prepare('SELECT id FROM brokers WHERE slug = ?');
    const insertBroker = db.prepare(`
      INSERT INTO brokers (
        slug, name, corporate_group_id, brand_monogram, founded_year, headquarters,
        official_website, overview, operating_regions_json, admission_status,
        publication_status, editorial_review_status, commercial_enabled,
        pros_json, cons_json, material_risks_json, info_limitations,
        support_channels_json, supported_languages_json, education_summary,
        research_tools_summary, deposit_methods_json, withdrawal_methods_json,
        funding_fees, withdrawal_fees, islamic_account_available, demo_account_available,
        copy_trading_available, automated_trading_available, verification_date, methodology_notes
      ) VALUES (
        @slug, @name, @corporate_group_id, @brand_monogram, @founded_year, @headquarters,
        @official_website, @overview, @operating_regions_json, @admission_status,
        @publication_status, @editorial_review_status, 0,
        @pros_json, @cons_json, @material_risks_json, @info_limitations,
        @support_channels_json, @supported_languages_json, @education_summary,
        @research_tools_summary, @deposit_methods_json, @withdrawal_methods_json,
        @funding_fees, @withdrawal_fees, @islamic_account_available, @demo_account_available,
        @copy_trading_available, @automated_trading_available, @verification_date, @methodology_notes
      )
    `);

    const insertEntity = db.prepare(`
      INSERT INTO legal_entities (
        slug, broker_id, legal_name, jurisdiction_id, verification_status,
        commercial_enabled, negative_balance_protection, client_fund_segregation,
        compensation_scheme, max_retail_leverage, notes, last_verified_at
      ) VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?)
    `);

    const insertLicence = db.prepare(`
      INSERT INTO regulatory_licences (
        legal_entity_id, regulator_id, licence_number, licence_type,
        permissions_json, status, register_entry_url, verified_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const insertEligibility = db.prepare(`
      INSERT OR REPLACE INTO broker_jurisdiction_eligibility (
        broker_id, legal_entity_id, jurisdiction_id, customer_category,
        eligibility_status, products_available_json, leverage_cap,
        consumer_protection_summary, explanation, commercial_promotion_permitted, last_verified_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
    `);

    const insertAccount = db.prepare(`
      INSERT INTO trading_accounts (
        broker_id, legal_entity_id, account_name, account_type,
        min_deposit_amount, min_deposit_currency, base_currencies_json,
        typical_spread_eurusd, commission_structure, other_fees, max_leverage,
        margin_call_level, stop_out_level, islamic_available, demo_available,
        platforms_json, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const insertEvidence = db.prepare(`
      INSERT INTO evidence_records (
        entity_type, broker_id, legal_entity_id, jurisdiction_id,
        source_url, source_organisation, verified_fact, verification_date,
        expiry_date, evidence_status, conflicting_notes, created_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ymg-research-seed')
    `);

    const insertAffiliate = db.prepare(`
      INSERT INTO affiliate_programmes (
        broker_id, legal_entity_id, programme_name, affiliate_id,
        agreement_status, compliance_status, promotional_restrictions,
        campaign_enabled, review_date, notes
      ) VALUES (?, ?, ?, '', 'research_only', 'unreviewed', ?, 0, ?, ?)
    `);

    const insertReferral = db.prepare(`
      INSERT INTO referral_links (
        programme_id, broker_id, legal_entity_id, jurisdiction_id, product_id,
        customer_category, referral_code, campaign_name, destination_url,
        link_enabled, compliance_approved, required_disclosure, required_risk_warning
      ) VALUES (?, ?, ?, ?, ?, 'retail', ?, 'Public Research Placeholder (Disabled)', ?, 0, 0, ?, ?)
    `);

    const allSeedBrokers = [
      ...SEED_BROKERS,
      ...SEED_BROKERS_BATCH1,
      ...SEED_BROKERS_BATCH2,
      ...SEED_BROKERS_BATCH3,
      ...SEED_BROKERS_BATCH4,
      ...SEED_BROKERS_BATCH5,
      ...SEED_BROKERS_BATCH6,
    ];

    for (const b of allSeedBrokers) {
      if (selectBrokerBySlug.get(b.slug)) {
        continue;
      }
      const groupId = groupIdBySlug.get(b.group_slug) ?? null;
      const bInfo = insertBroker.run({
        slug: b.slug,
        name: b.name,
        corporate_group_id: groupId,
        brand_monogram: b.brand_monogram,
        founded_year: b.founded_year,
        headquarters: b.headquarters,
        official_website: b.official_website,
        overview: b.overview,
        operating_regions_json: JSON.stringify(b.operating_regions),
        admission_status: b.admission_status,
        publication_status: EXCLUDED_PUBLIC_BROKER_SET.has(b.slug) ? 'archived' : b.publication_status,
        editorial_review_status: b.editorial_review_status,
        pros_json: JSON.stringify(b.pros),
        cons_json: JSON.stringify(b.cons),
        material_risks_json: JSON.stringify(b.material_risks),
        info_limitations: b.info_limitations,
        support_channels_json: JSON.stringify(b.support_channels),
        supported_languages_json: JSON.stringify(b.supported_languages),
        education_summary: b.education_summary,
        research_tools_summary: b.research_tools_summary,
        deposit_methods_json: JSON.stringify(b.deposit_methods),
        withdrawal_methods_json: JSON.stringify(b.withdrawal_methods),
        funding_fees: b.funding_fees,
        withdrawal_fees: b.withdrawal_fees,
        islamic_account_available: b.islamic_account_available,
        demo_account_available: b.demo_account_available,
        copy_trading_available: b.copy_trading_available,
        automated_trading_available: b.automated_trading_available,
        verification_date: b.admission_status === 'research_candidate' ? null : VERIFICATION_DATE,
        methodology_notes: b.methodology_notes,
      });
      const brokerId = Number(bInfo.lastInsertRowid);

      const entityIdBySlug = new Map<string, number>();
      for (const e of b.entities) {
        const jId = jurisdictionIdByIso2.get(e.jurisdiction_iso2);
        const rId = regulatorIdBySlug.get(e.regulator_slug);
        if (!jId || !rId) continue;

        const eStatus =
          e.licence_status === 'unverified'
            ? 'unverified'
            : e.licence_status === 'revoked'
              ? 'inactive'
              : e.licence_status === 'suspended'
                ? 'disputed'
                : 'verified';
        const verifiedTimestamp = e.licence_status === 'unverified' ? null : VERIFICATION_DATE;
        const eInfo = insertEntity.run(
          e.slug,
          brokerId,
          e.legal_name,
          jId,
          eStatus,
          e.negative_balance_protection,
          e.client_fund_segregation,
          e.compensation_scheme,
          e.max_retail_leverage,
          e.notes,
          verifiedTimestamp
        );
        const entityId = Number(eInfo.lastInsertRowid);
        entityIdBySlug.set(e.slug, entityId);

        insertLicence.run(
          entityId,
          rId,
          e.licence_number,
          e.licence_type,
          JSON.stringify(e.permissions),
          e.licence_status,
          e.register_entry_url,
          verifiedTimestamp
        );

        for (const el of e.eligibility) {
          const targetJId = jurisdictionIdByIso2.get(el.jurisdiction_iso2);
          if (!targetJId) continue;
          insertEligibility.run(
            brokerId,
            entityId,
            targetJId,
            el.customer_category,
            el.eligibility_status,
            JSON.stringify(el.products),
            el.leverage_cap,
            el.consumer_protection_summary,
            el.explanation,
            el.eligibility_status === 'unverified' ? null : VERIFICATION_DATE
          );
        }
      }

      for (const acc of b.accounts) {
        const entityId = acc.entity_slug ? (entityIdBySlug.get(acc.entity_slug) ?? null) : null;
        insertAccount.run(
          brokerId,
          entityId,
          acc.account_name,
          acc.account_type,
          acc.min_deposit_amount,
          acc.min_deposit_currency,
          JSON.stringify(acc.base_currencies),
          acc.typical_spread_eurusd,
          acc.commission_structure,
          acc.other_fees,
          acc.max_leverage,
          acc.margin_call_level,
          acc.stop_out_level,
          acc.islamic_available,
          acc.demo_available,
          JSON.stringify(acc.platforms),
          acc.notes
        );
      }

      for (const ev of b.evidence) {
        const jId = ev.jurisdiction_iso2 ? (jurisdictionIdByIso2.get(ev.jurisdiction_iso2) ?? null) : null;
        const eId = ev.entity_slug ? (entityIdBySlug.get(ev.entity_slug) ?? null) : null;
        insertEvidence.run(
          'broker_licence',
          brokerId,
          eId,
          jId,
          ev.source_url,
          ev.source_organisation,
          ev.verified_fact,
          VERIFICATION_DATE,
          EVIDENCE_REVIEW_DATE,
          ev.status ?? 'verified',
          ev.conflicting_notes ?? ''
        );
      }

      if (b.affiliate_research) {
        const ar = b.affiliate_research;
        const eId = entityIdBySlug.get(ar.entity_slug);
        const jId = jurisdictionIdByIso2.get(ar.jurisdiction_iso2);
        const pId = productIdBySlug.get(ar.product_slug);
        if (eId && jId && pId) {
          const progInfo = insertAffiliate.run(
            brokerId,
            eId,
            ar.programme_name,
            ar.promotional_restrictions,
            EVIDENCE_REVIEW_DATE,
            'Publicly researched affiliate programme record. Not registered and disabled by default pending owner agreement and compliance review.'
          );
          const progId = Number(progInfo.lastInsertRowid);
          insertReferral.run(
            progId,
            brokerId,
            eId,
            jId,
            pId,
            ar.referral_code,
            ar.destination_url,
            'Affiliate disclosure: Your Market Gateway may earn a referral fee if you open an account via an approved link. Editorial research remains independent.',
            'CFDs are complex instruments and come with a high risk of losing money rapidly due to leverage. Consider whether you understand how CFDs work and whether you can afford to take the high risk of losing your money.'
          );
        }
      }
    }

    // Enforce owner compliance policy: exclude brokers with material regulatory or business-model findings from public exposure
    const archiveExcludedBroker = db.prepare(`
      UPDATE brokers
      SET publication_status = 'archived',
          commercial_enabled = 0,
          updated_at = datetime('now')
      WHERE slug = ? AND (publication_status != 'archived' OR commercial_enabled != 0)
    `);
    for (const slug of EXCLUDED_PUBLIC_BROKER_SLUGS) {
      archiveExcludedBroker.run(slug);
    }

    // Sync owner-provided direct referral URLs for existing preserved-link brokers (IC Markets & Blueberry Markets unchanged; Tickmill migrated to managed referral link)
    const OWNER_DIRECT_REFERRALS = [
      { brokerSlug: 'ic-markets', groupSlug: 'ic-markets-group', url: 'https://ic.com/?camp=26058' },
      { brokerSlug: 'blueberry-markets', groupSlug: 'blueberry-markets-group', url: 'https://portal.blueberrymarkets.com/rc/6gklvo990h' },
    ];
    const updateBrokerUrl = db.prepare(
      "UPDATE brokers SET official_website = ?, updated_at = datetime('now') WHERE slug = ? AND official_website != ?"
    );
    const updateGroupUrl = db.prepare(
      'UPDATE corporate_groups SET website = ? WHERE slug = ? AND website != ?'
    );
    const updateReferralUrl = db.prepare(
      'UPDATE referral_links SET destination_url = ? WHERE broker_id = (SELECT id FROM brokers WHERE slug = ?) AND destination_url != ?'
    );
    for (const ref of OWNER_DIRECT_REFERRALS) {
      updateBrokerUrl.run(ref.url, ref.brokerSlug, ref.url);
      updateGroupUrl.run(ref.url, ref.groupSlug, ref.url);
      updateReferralUrl.run(ref.url, ref.brokerSlug, ref.url);
    }
    db.prepare(
      "UPDATE evidence_records SET source_url = ? WHERE broker_id = (SELECT id FROM brokers WHERE slug = 'blueberry-markets') AND source_url LIKE '%blueberrymarkets.com%'"
    ).run('https://portal.blueberrymarkets.com/rc/6gklvo990h');

    // 8. Education Articles (idempotent by slug)
    const selectArticleBySlug = db.prepare('SELECT id FROM education_articles WHERE slug = ?');
    const insertArticle = db.prepare(`
      INSERT INTO education_articles (
        slug, title, category, content_type, summary, body_markdown,
        reading_time_minutes, key_takeaways_json, publication_status, published_at
      ) VALUES (
        @slug, @title, @category, @content_type, @summary, @body_markdown,
        @reading_time_minutes, @key_takeaways_json, 'published', @published_at
      )
    `);
    for (const art of SEED_EDUCATION) {
      if (!selectArticleBySlug.get(art.slug)) {
        insertArticle.run({ ...art, published_at: VERIFICATION_DATE });
      }
    }

    // 9. Glossary (idempotent by slug)
    const selectGlossaryBySlug = db.prepare('SELECT id FROM glossary_terms WHERE slug = ?');
    const insertGlossary = db.prepare(`
      INSERT INTO glossary_terms (
        slug, term, category, definition, example_context, related_product_slug
      ) VALUES (
        @slug, @term, @category, @definition, @example_context, @related_product_slug
      )
    `);
    for (const g of SEED_GLOSSARY) {
      if (!selectGlossaryBySlug.get(g.slug)) {
        insertGlossary.run(g);
      }
    }

    // 10. FAQs (only seed if empty)
    const faqCount = (db.prepare('SELECT COUNT(*) as c FROM faqs').get() as { c: number }).c;
    if (faqCount === 0) {
      const insertFaq = db.prepare(`
        INSERT INTO faqs (category, question, answer, display_order)
        VALUES (@category, @question, @answer, @display_order)
      `);
      for (const f of SEED_FAQS) {
        insertFaq.run(f);
      }
    }
  });

  runSeed();

  // 10b. Jurisdiction Coverage Improvement (Stages 1 & 2 — NG, MX, BR, MY, BM + Stage 2 entities; additive, idempotent)
  seedJurisdictionCoverageExpansion(db);

  // 11. Phase 4A Global Affiliate Intelligence & Partnership Management (additive, idempotent)
  seedPartnershipsIfEmpty(db);

  // 11b. Tickmill Managed Commercial Referral Migration (additive, idempotent; preserves ID 37570 & existing partnership)
  seedTickmillManagedReferralMigration(db);

  // 12. Phase 4B.3 Universal Affiliate Integrations & Broker API Discovery (additive, idempotent)
  if (opts?.includeIntegrations !== false) {
    seedIntegrationsIfEmpty(db);
  }
}
