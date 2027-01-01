import { EDUCATION_CATEGORY_SQL, educationCategoryLabel } from '../../shared/education/categories.ts';
import { CANONICAL_ORIGIN } from '../../shared/seo/urls.ts';
import { STATIC_SITEMAP_PATHS } from '../../worker/seo.ts';
import { Router } from 'express';
import type Database from 'better-sqlite3';
import { z } from 'zod';
import { parseJsonArray } from '../services/security.ts';
import {
  evaluateReferralLinkByCode,
  findSafePublicReferralForBroker,
} from '../services/commercialEngine.ts';
import {
  detectVisitorJurisdiction,
  extractCountryFromHeaders,
} from '../services/geoLocation.ts';
import { getReferenceFxRates } from '../services/marketFeeds.ts';

export function createPublicRouter(db: Database.Database): Router {
  const router = Router();

  // Live database coverage statistics (never fabricated or hardcoded)
  router.get('/api/public/stats', (_req, res) => {
    const stats = {
      jurisdictionsTotal: (db.prepare("SELECT COUNT(*) as c FROM jurisdictions WHERE publication_status = 'published'").get() as { c: number }).c,
      jurisdictionsVerifiedComparison: (db.prepare("SELECT COUNT(*) as c FROM jurisdictions WHERE publication_status = 'published' AND research_status IN ('verified_comparison','commercial_permitted')").get() as { c: number }).c,
      continentsCovered: (db.prepare("SELECT COUNT(DISTINCT continent) as c FROM jurisdictions WHERE publication_status = 'published'").get() as { c: number }).c,
      regulatorsTotal: (db.prepare('SELECT COUNT(*) as c FROM regulators').get() as { c: number }).c,
      brokersPublished: (db.prepare("SELECT COUNT(*) as c FROM brokers WHERE publication_status = 'published'").get() as { c: number }).c,
      brokersVerifiedComparison: (db.prepare("SELECT COUNT(*) as c FROM brokers WHERE publication_status = 'published' AND admission_status IN ('verified_comparison','commercially_eligible')").get() as { c: number }).c,
      brokersInformational: (db.prepare("SELECT COUNT(*) as c FROM brokers WHERE publication_status = 'published' AND admission_status = 'informational_listing'").get() as { c: number }).c,
      brokersResearchCandidates: (db.prepare("SELECT COUNT(*) as c FROM brokers WHERE publication_status = 'published' AND admission_status = 'research_candidate'").get() as { c: number }).c,
      legalEntitiesVerified: (db.prepare("SELECT COUNT(*) as c FROM legal_entities le JOIN brokers b ON b.id = le.broker_id WHERE b.publication_status = 'published' AND le.verification_status = 'verified'").get() as { c: number }).c,
      activeLicences: (db.prepare("SELECT COUNT(*) as c FROM regulatory_licences rl JOIN legal_entities le ON le.id = rl.legal_entity_id JOIN brokers b ON b.id = le.broker_id WHERE b.publication_status = 'published' AND rl.status = 'active'").get() as { c: number }).c,
      evidenceRecordsVerified: (db.prepare("SELECT COUNT(*) as c FROM evidence_records er LEFT JOIN brokers b ON b.id = er.broker_id WHERE er.evidence_status = 'verified' AND (er.broker_id IS NULL OR b.publication_status = 'published')").get() as { c: number }).c,
      productsTotal: (db.prepare('SELECT COUNT(*) as c FROM financial_products').get() as { c: number }).c,
      articlesPublished: (db.prepare("SELECT COUNT(*) as c FROM education_articles WHERE publication_status = 'published'").get() as { c: number }).c,
      glossaryTerms: (db.prepare('SELECT COUNT(*) as c FROM glossary_terms').get() as { c: number }).c,
      globalCommercialActive:
        ((db.prepare("SELECT is_enabled FROM activation_controls WHERE scope_type = 'global' AND scope_key = 'platform'").get() as { is_enabled: number } | undefined)?.is_enabled ?? 0) === 1,
    };
    res.json(stats);
  });

  // Visitor geolocation -> default jurisdiction detection (privacy-preserving, never logs raw IPs)
  router.get('/api/public/detect-jurisdiction', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store, private');
    try {
      const detected = await detectVisitorJurisdiction(db, req);
      res.json(detected);
    } catch {
      res.json({
        iso2: 'GB',
        detectedCountry: null,
        matchType: 'default',
        source: 'default',
        jurisdiction: null,
      });
    }
  });

  // Trader's Toolkit reference FX rates (zero secrets, free multi-currency reference feed + ECB fallback + offline fallback)
  router.get('/api/public/tools/fx-rates', async (req, res) => {
    const base = String(req.query.base || 'USD').trim().toUpperCase();
    const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
    const payload = await getReferenceFxRates(base, { forceRefresh });
    res.setHeader('Cache-Control', forceRefresh ? 'no-store' : 'public, max-age=300');
    res.json(payload);
  });

  // Global search across all public entities
  router.get('/api/public/search', (req, res) => {
    const q = String(req.query.q || '').trim();
    if (!q || q.length < 2) {
      res.json({
        query: q,
        brokers: [],
        legalEntities: [],
        jurisdictions: [],
        regulators: [],
        products: [],
        platforms: [],
        articles: [],
        glossary: [],
      });
      return;
    }

    const like = `%${q}%`;
    const brokers = db
      .prepare(
        `SELECT slug, name, brand_monogram, headquarters, admission_status
         FROM brokers
         WHERE publication_status = 'published' AND (name LIKE ? OR overview LIKE ? OR headquarters LIKE ?)
         LIMIT 8`
      )
      .all(like, like, like);

    const legalEntities = db
      .prepare(
        `SELECT le.legal_name, le.slug, b.slug as broker_slug, b.name as broker_name, j.name as jurisdiction_name, rl.licence_number, r.abbreviation as regulator
         FROM legal_entities le
         JOIN brokers b ON b.id = le.broker_id
         JOIN jurisdictions j ON j.id = le.jurisdiction_id
         LEFT JOIN regulatory_licences rl ON rl.legal_entity_id = le.id
         LEFT JOIN regulators r ON r.id = rl.regulator_id
         WHERE b.publication_status = 'published' AND (le.legal_name LIKE ? OR rl.licence_number LIKE ?)
         LIMIT 8`
      )
      .all(like, like);

    const jurisdictions = db
      .prepare(
        `SELECT slug, name, iso2, flag_emoji, continent, research_status
         FROM jurisdictions
         WHERE publication_status = 'published' AND (name LIKE ? OR official_name LIKE ? OR iso2 LIKE ? OR continent LIKE ?)
         LIMIT 8`
      )
      .all(like, like, like, like);

    const regulators = db
      .prepare(
        `SELECT r.slug, r.official_name, r.abbreviation, j.name as jurisdiction_name, j.flag_emoji
         FROM regulators r
         JOIN jurisdictions j ON j.id = r.jurisdiction_id
         WHERE r.official_name LIKE ? OR r.abbreviation LIKE ? OR j.name LIKE ?
         LIMIT 8`
      )
      .all(like, like, like);

    const products = db
      .prepare(
        `SELECT slug, name, category, is_derivative
         FROM financial_products
         WHERE name LIKE ? OR description LIKE ? OR category LIKE ?
         LIMIT 6`
      )
      .all(like, like, like);

    const platforms = db
      .prepare(
        `SELECT slug, name, vendor, platform_type
         FROM trading_platforms
         WHERE name LIKE ? OR vendor LIKE ? OR description LIKE ?
         LIMIT 6`
      )
      .all(like, like, like);

    const articles = db
      .prepare(
        `SELECT slug, title, ${EDUCATION_CATEGORY_SQL} AS category, content_type, reading_time_minutes
         FROM education_articles
         WHERE publication_status = 'published' AND (title LIKE ? OR summary LIKE ? OR category LIKE ? OR ${EDUCATION_CATEGORY_SQL} LIKE ?)
         LIMIT 6`
      )
      .all(like, like, like, like);

    const glossary = db
      .prepare(
        `SELECT slug, term, category, definition
         FROM glossary_terms
         WHERE term LIKE ? OR definition LIKE ?
         LIMIT 6`
      )
      .all(like, like);

    res.json({
      query: q,
      brokers,
      legalEntities,
      jurisdictions,
      regulators,
      products,
      platforms,
      articles,
      glossary,
    });
  });

  // Jurisdictions directory
  router.get('/api/public/jurisdictions', (req, res) => {
    const continent = String(req.query.continent || '').trim();
    const status = String(req.query.status || '').trim();
    const search = String(req.query.q || '').trim();

    let sql = `
      SELECT
        j.*,
        (SELECT COUNT(*) FROM regulators r WHERE r.jurisdiction_id = j.id) as regulator_count,
        (SELECT COUNT(DISTINCT bje.broker_id)
         FROM broker_jurisdiction_eligibility bje
         JOIN brokers b ON b.id = bje.broker_id
         WHERE bje.jurisdiction_id = j.id
           AND bje.eligibility_status = 'verified_available'
           AND b.publication_status = 'published') as verified_broker_count
      FROM jurisdictions j
      WHERE j.publication_status = 'published'
    `;
    const params: string[] = [];

    if (continent) {
      sql += ' AND j.continent = ?';
      params.push(continent);
    }
    if (status) {
      sql += ' AND j.research_status = ?';
      params.push(status);
    }
    if (search) {
      sql += ' AND (j.name LIKE ? OR j.official_name LIKE ? OR j.iso2 LIKE ?)';
      const like = `%${search}%`;
      params.push(like, like, like);
    }
    sql += ' ORDER BY verified_broker_count DESC, j.name ASC';

    const rows = db.prepare(sql).all(...params) as Record<string, unknown>[];
    res.json({
      jurisdictions: rows.map((r) => ({
        ...r,
        official_languages: parseJsonArray(r.official_languages),
      })),
    });
  });

  // Single Jurisdiction Landing Page
  router.get('/api/public/jurisdictions/:slug', (req, res) => {
    const { slug } = req.params;
    const jurisdiction = db
      .prepare("SELECT * FROM jurisdictions WHERE (slug = ? OR UPPER(iso2) = UPPER(?)) AND publication_status = 'published'")
      .get(slug, slug) as Record<string, unknown> | undefined;

    if (!jurisdiction) {
      res.status(404).json({ error: 'Jurisdiction not found.' });
      return;
    }

    const jId = Number(jurisdiction.id);
    const regulators = db
      .prepare('SELECT * FROM regulators WHERE jurisdiction_id = ? ORDER BY official_name ASC')
      .all(jId)
      .map((r: any) => ({
        ...r,
        financial_products: parseJsonArray(r.financial_products_json),
      }));

    const eligibleBrokers = db
      .prepare(
        `SELECT
           b.id as broker_id, b.slug as broker_slug, b.name as broker_name, b.brand_monogram,
           b.admission_status, b.headquarters, b.founded_year,
           le.id as legal_entity_id, le.legal_name, le.jurisdiction_id as entity_home_jurisdiction_id,
           ej.name as entity_home_country_name, ej.iso2 as entity_home_country_iso2,
           le.negative_balance_protection, le.compensation_scheme,
           rl.licence_number, rl.status as licence_status,
           reg.abbreviation as regulator_abbr, reg.slug as regulator_slug,
           bje.customer_category, bje.eligibility_status, bje.products_available_json,
           bje.leverage_cap, bje.consumer_protection_summary, bje.explanation, bje.last_verified_at
         FROM broker_jurisdiction_eligibility bje
         JOIN brokers b ON b.id = bje.broker_id
         LEFT JOIN legal_entities le ON le.id = bje.legal_entity_id
         LEFT JOIN jurisdictions ej ON ej.id = le.jurisdiction_id
         LEFT JOIN regulatory_licences rl ON rl.legal_entity_id = le.id
         LEFT JOIN regulators reg ON reg.id = rl.regulator_id
         WHERE bje.jurisdiction_id = ? AND b.publication_status = 'published'
         ORDER BY
           CASE bje.eligibility_status
             WHEN 'verified_available' THEN 1
             WHEN 'informational_only' THEN 2
             WHEN 'unverified' THEN 3
             ELSE 4
           END,
           b.name ASC`
      )
      .all(jId)
      .map((row: any) => ({
        ...row,
        isLocallyRegulated: row.entity_home_jurisdiction_id === jId,
        products_available: parseJsonArray(row.products_available_json),
        referral: findSafePublicReferralForBroker(db, row.broker_id, jId, null, 'retail', {
          requestedCountryIso2: String(jurisdiction.iso2 || ''),
          visitorCountryIso2: extractCountryFromHeaders(req.headers),
        }),
      }));

    const evidence = db
      .prepare(
        `SELECT er.*, b.name as broker_name, b.slug as broker_slug
         FROM evidence_records er
         LEFT JOIN brokers b ON b.id = er.broker_id
         WHERE er.jurisdiction_id = ?
           AND (er.broker_id IS NULL OR b.publication_status = 'published')
         ORDER BY er.verification_date DESC`
      )
      .all(jId);

    const faqs = db
      .prepare('SELECT * FROM faqs WHERE jurisdiction_id = ? OR jurisdiction_id IS NULL ORDER BY display_order ASC LIMIT 6')
      .all(jId);

    res.json({
      jurisdiction: {
        ...jurisdiction,
        official_languages: parseJsonArray(jurisdiction.official_languages),
      },
      regulators,
      brokers: eligibleBrokers,
      evidence,
      faqs,
    });
  });

  // Regulators directory & detail
  router.get('/api/public/regulators', (req, res) => {
    const continent = String(req.query.continent || '').trim();
    const search = String(req.query.q || '').trim();
    let sql = `
      SELECT r.*, j.name as jurisdiction_name, j.slug as jurisdiction_slug, j.flag_emoji, j.continent,
        (SELECT COUNT(DISTINCT rl.legal_entity_id)
         FROM regulatory_licences rl
         JOIN legal_entities le ON le.id = rl.legal_entity_id
         JOIN brokers b ON b.id = le.broker_id
         WHERE rl.regulator_id = r.id AND b.publication_status = 'published') as entity_count
      FROM regulators r
      JOIN jurisdictions j ON j.id = r.jurisdiction_id
      WHERE 1=1
    `;
    const params: string[] = [];
    if (continent) {
      sql += ' AND j.continent = ?';
      params.push(continent);
    }
    if (search) {
      sql += ' AND (r.official_name LIKE ? OR r.abbreviation LIKE ? OR j.name LIKE ?)';
      const like = `%${search}%`;
      params.push(like, like, like);
    }
    sql += ' ORDER BY entity_count DESC, r.official_name ASC';

    const rows = db.prepare(sql).all(...params).map((r: any) => ({
      ...r,
      financial_products: parseJsonArray(r.financial_products_json),
    }));
    res.json({ regulators: rows });
  });

  router.get('/api/public/regulators/:slug', (req, res) => {
    const regulator = db
      .prepare(
        `SELECT r.*, j.name as jurisdiction_name, j.slug as jurisdiction_slug, j.flag_emoji, j.iso2, j.continent
         FROM regulators r
         JOIN jurisdictions j ON j.id = r.jurisdiction_id
         WHERE r.slug = ?`
      )
      .get(req.params.slug) as Record<string, unknown> | undefined;

    if (!regulator) {
      res.status(404).json({ error: 'Regulatory authority not found.' });
      return;
    }

    const regulatedEntities = db
      .prepare(
        `SELECT
           le.id, le.slug as entity_slug, le.legal_name, le.verification_status,
           le.negative_balance_protection, le.compensation_scheme, le.max_retail_leverage,
           rl.licence_number, rl.licence_type, rl.status as licence_status, rl.register_entry_url, rl.verified_at,
           b.slug as broker_slug, b.name as broker_name, b.brand_monogram, b.admission_status
         FROM regulatory_licences rl
         JOIN legal_entities le ON le.id = rl.legal_entity_id
         JOIN brokers b ON b.id = le.broker_id
         WHERE rl.regulator_id = ? AND b.publication_status = 'published'
         ORDER BY b.name ASC`
      )
      .all(Number(regulator.id));

    res.json({
      regulator: {
        ...regulator,
        financial_products: parseJsonArray(regulator.financial_products_json),
      },
      entities: regulatedEntities,
    });
  });

  // Jurisdiction-aware Broker Directory & Guided Discovery Engine
  router.get('/api/public/brokers', (req, res) => {
    const country = String(req.query.country || '').trim().toUpperCase();
    const product = String(req.query.product || '').trim().toLowerCase();
    const platform = String(req.query.platform || '').trim().toLowerCase();
    const regulator = String(req.query.regulator || '').trim().toLowerCase();
    const admission = String(req.query.admission || '').trim();
    const currency = String(req.query.currency || '').trim().toUpperCase();
    const islamic = String(req.query.islamic || '').trim() === 'true';
    const demo = String(req.query.demo || '').trim() === 'true';
    const automated = String(req.query.automated || '').trim() === 'true';
    const search = String(req.query.q || '').trim();
    const sort = String(req.query.sort || 'relevance').trim();
    const customerCategory = String(req.query.category || 'retail').trim();
    const includeCandidates = String(req.query.includeCandidates || 'false') === 'true';

    let selectedJurisdiction: Record<string, unknown> | undefined;
    if (country) {
      selectedJurisdiction = db
        .prepare("SELECT id, slug, name, iso2, flag_emoji, research_status, cfd_regulation FROM jurisdictions WHERE UPPER(iso2) = ? OR slug = ?")
        .get(country, country.toLowerCase()) as Record<string, unknown> | undefined;
    }

    let sql = `
      SELECT b.*, cg.name as corporate_group_name, cg.public_listing
      FROM brokers b
      LEFT JOIN corporate_groups cg ON cg.id = b.corporate_group_id
      WHERE b.publication_status = 'published'
    `;
    const params: unknown[] = [];

    if (!includeCandidates && !admission) {
      sql += " AND b.admission_status != 'research_candidate'";
    }
    if (admission) {
      sql += ' AND b.admission_status = ?';
      params.push(admission);
    }
    if (search) {
      sql += ' AND (b.name LIKE ? OR b.overview LIKE ? OR b.headquarters LIKE ?)';
      const like = `%${search}%`;
      params.push(like, like, like);
    }

    const rawBrokers = db.prepare(sql).all(...params) as any[];

    const entitiesStmt = db.prepare(`
      SELECT le.*, j.name as jurisdiction_name, j.iso2 as jurisdiction_iso2, j.flag_emoji,
             rl.licence_number, rl.status as licence_status, rl.licence_type,
             r.abbreviation as regulator_abbr, r.slug as regulator_slug
      FROM legal_entities le
      JOIN jurisdictions j ON j.id = le.jurisdiction_id
      LEFT JOIN regulatory_licences rl ON rl.legal_entity_id = le.id
      LEFT JOIN regulators r ON r.id = rl.regulator_id
      WHERE le.broker_id = ?
    `);

    const accountsStmt = db.prepare('SELECT * FROM trading_accounts WHERE broker_id = ?');
    const eligibilityStmt = db.prepare(`
      SELECT bje.*, le.legal_name, le.jurisdiction_id as entity_home_jurisdiction_id,
             ej.name as entity_home_country_name, ej.iso2 as entity_home_country_iso2,
             le.negative_balance_protection, le.compensation_scheme,
             rl.licence_number, r.abbreviation as regulator_abbr
      FROM broker_jurisdiction_eligibility bje
      LEFT JOIN legal_entities le ON le.id = bje.legal_entity_id
      LEFT JOIN jurisdictions ej ON ej.id = le.jurisdiction_id
      LEFT JOIN regulatory_licences rl ON rl.legal_entity_id = le.id
      LEFT JOIN regulators r ON r.id = rl.regulator_id
      WHERE bje.broker_id = ? AND bje.jurisdiction_id = ? AND bje.customer_category = ?
    `);

    let enriched = rawBrokers.map((b) => {
      const entities = entitiesStmt.all(b.id) as any[];
      const accounts = accountsStmt.all(b.id) as any[];
      const primaryAccount = accounts[0] || null;
      const allPlatforms = Array.from(
        new Set(accounts.flatMap((a) => parseJsonArray<string>(a.platforms_json)))
      );
      const allCurrencies = Array.from(
        new Set(accounts.flatMap((a) => parseJsonArray<string>(a.base_currencies_json)))
      );

      let jurisdictionContext: any = null;
      let matchReasons: string[] = [];

      if (selectedJurisdiction) {
        const el = eligibilityStmt.get(
          b.id,
          Number(selectedJurisdiction.id),
          customerCategory
        ) as any;
        if (el) {
          const availableProducts = parseJsonArray<string>(el.products_available_json);
          const isLocallyRegulated =
            el.entity_home_jurisdiction_id !== null &&
            el.entity_home_jurisdiction_id !== undefined &&
            Number(el.entity_home_jurisdiction_id) === Number(selectedJurisdiction.id);
          jurisdictionContext = {
            jurisdictionIso2: selectedJurisdiction.iso2,
            jurisdictionName: selectedJurisdiction.name,
            eligibilityStatus: el.eligibility_status,
            applicableLegalEntity: el.legal_name || 'Not established',
            isLocallyRegulated,
            entityHomeCountry: el.entity_home_country_name || null,
            entityHomeCountryIso2: el.entity_home_country_iso2 || null,
            regulator: el.regulator_abbr || 'Not verified',
            licenceNumber: el.licence_number || 'Not verified',
            productsAvailable: availableProducts,
            leverageCap: el.leverage_cap,
            consumerProtection: el.consumer_protection_summary,
            explanation: el.explanation,
          };
          if (el.eligibility_status === 'verified_available') {
            matchReasons.push(`Verified ${el.regulator_abbr || 'regulated'} entity (${el.legal_name}) for ${selectedJurisdiction.name}`);
          } else if (el.eligibility_status === 'informational_only') {
            matchReasons.push(`Informational listing for ${selectedJurisdiction.name} — confirm contracting entity`);
          } else if (el.eligibility_status === 'restricted') {
            matchReasons.push(`Restricted in ${selectedJurisdiction.name}: ${el.explanation}`);
          }
        } else {
          jurisdictionContext = {
            jurisdictionIso2: selectedJurisdiction.iso2,
            jurisdictionName: selectedJurisdiction.name,
            eligibilityStatus: 'unverified',
            applicableLegalEntity: 'No verified entity mapped for this jurisdiction',
            regulator: 'Not established',
            licenceNumber: 'Not established',
            productsAvailable: [],
            leverageCap: 'Not verified',
            consumerProtection: 'No verified local regulatory coverage mapped for this jurisdiction.',
            explanation: `No verified legal entity is currently mapped for ${b.name} in ${selectedJurisdiction.name}.`,
          };
        }
      } else {
        const activeRegs = Array.from(new Set(entities.filter((e) => e.licence_status === 'active').map((e) => e.regulator_abbr))).filter(Boolean);
        if (activeRegs.length > 0) {
          matchReasons.push(`Regulated across ${activeRegs.join(', ')}`);
        }
      }

      if (product && jurisdictionContext?.productsAvailable?.includes(product)) {
        matchReasons.push(`Verified product availability: ${product.toUpperCase()}`);
      }
      if (platform && allPlatforms.some((p) => p.toLowerCase().includes(platform))) {
        matchReasons.push(`Supports matching trading platform`);
      }

      const referral = findSafePublicReferralForBroker(
        db,
        b.id,
        selectedJurisdiction ? Number(selectedJurisdiction.id) : null,
        product || null,
        customerCategory,
        {
          requestedCountryIso2:
            (selectedJurisdiction?.iso2 ? String(selectedJurisdiction.iso2) : country) || null,
          visitorCountryIso2: extractCountryFromHeaders(req.headers),
        }
      );

      return {
        id: b.id,
        slug: b.slug,
        name: b.name,
        brand_monogram: b.brand_monogram,
        corporate_group_name: b.corporate_group_name,
        public_listing: b.public_listing,
        founded_year: b.founded_year,
        headquarters: b.headquarters,
        official_website: b.official_website,
        overview: b.overview,
        admission_status: b.admission_status,
        verification_date: b.verification_date,
        operating_regions: parseJsonArray<string>(b.operating_regions_json),
        entitiesCount: entities.length,
        regulators: Array.from(new Set(entities.filter((e) => e.licence_status === 'active').map((e) => e.regulator_abbr).filter(Boolean))),
        regulatorSlugs: Array.from(new Set(entities.filter((e) => e.licence_status === 'active').map((e) => e.regulator_slug).filter(Boolean))),
        platforms: allPlatforms,
        baseCurrencies: allCurrencies,
        minDeposit: primaryAccount?.min_deposit_amount ?? null,
        minDepositCurrency: primaryAccount?.min_deposit_currency ?? 'USD',
        typicalSpreadEurUsd: primaryAccount?.typical_spread_eurusd ?? 'Not verified',
        islamic_account_available: b.islamic_account_available,
        demo_account_available: b.demo_account_available,
        automated_trading_available: b.automated_trading_available,
        jurisdictionContext,
        matchReasons,
        referral,
      };
    });

    // Apply structured filters
    if (selectedJurisdiction && req.query.onlyVerifiedForCountry !== 'false') {
      enriched = enriched.filter(
        (b) =>
          b.jurisdictionContext &&
          ['verified_available', 'informational_only', 'restricted'].includes(
            b.jurisdictionContext.eligibilityStatus
          )
      );
    }

    if (product) {
      enriched = enriched.filter((b) => {
        if (b.jurisdictionContext) {
          return b.jurisdictionContext.productsAvailable.includes(product);
        }
        const anyMatch = db
          .prepare('SELECT COUNT(*) as c FROM broker_jurisdiction_eligibility WHERE broker_id = ? AND products_available_json LIKE ?')
          .get(b.id, `%"${product}"%`) as { c: number };
        return anyMatch.c > 0;
      });
    }

    if (platform) {
      enriched = enriched.filter((b) =>
        b.platforms.some((p) => p.toLowerCase().includes(platform))
      );
    }

    if (regulator) {
      enriched = enriched.filter((b) =>
        b.regulatorSlugs.some((rs) => rs.toLowerCase() === regulator) ||
        b.regulators.some((r) => r.toLowerCase().includes(regulator))
      );
    }

    if (currency) {
      enriched = enriched.filter((b) => b.baseCurrencies.includes(currency));
    }

    if (islamic) {
      enriched = enriched.filter((b) => b.islamic_account_available.toLowerCase().startsWith('yes'));
    }

    if (demo) {
      enriched = enriched.filter((b) => b.demo_account_available.toLowerCase().startsWith('yes'));
    }

    if (automated) {
      enriched = enriched.filter((b) => b.automated_trading_available.toLowerCase().startsWith('yes'));
    }

    // Sorting
    if (sort === 'name') {
      enriched.sort((a, b) => a.name.localeCompare(b.name));
    } else if (sort === 'founded') {
      enriched.sort((a, b) => (a.founded_year || 9999) - (b.founded_year || 9999));
    } else if (sort === 'entities') {
      enriched.sort((a, b) => b.entitiesCount - a.entitiesCount);
    } else if (sort === 'min_deposit') {
      enriched.sort((a, b) => (a.minDeposit ?? 999999) - (b.minDeposit ?? 999999));
    } else {
      // Relevance: verified_available first, then verified_comparison, then alphabetical
      const rank = (b: any) => {
        if (b.jurisdictionContext?.eligibilityStatus === 'verified_available') return 1;
        if (b.jurisdictionContext?.eligibilityStatus === 'informational_only') return 2;
        if (b.jurisdictionContext?.eligibilityStatus === 'restricted') return 4;
        if (b.admission_status === 'verified_comparison') return 1;
        if (b.admission_status === 'informational_listing') return 2;
        return 3;
      };
      enriched.sort((a, b) => rank(a) - rank(b) || b.entitiesCount - a.entitiesCount || a.name.localeCompare(b.name));
    }

    res.json({
      selectedJurisdiction: selectedJurisdiction || null,
      total: enriched.length,
      brokers: enriched,
    });
  });

  // Single Broker Profile
  router.get('/api/public/brokers/:slug', (req, res) => {
    const country = String(req.query.country || '').trim().toUpperCase();
    const broker = db
      .prepare(
        `SELECT b.*, cg.name as corporate_group_name, cg.public_listing, cg.overview as corporate_group_overview, cg.headquarters_country as corporate_group_hq
         FROM brokers b
         LEFT JOIN corporate_groups cg ON cg.id = b.corporate_group_id
         WHERE b.slug = ? AND b.publication_status = 'published'`
      )
      .get(req.params.slug) as any;

    if (!broker) {
      res.status(404).json({ error: 'Broker profile not found.' });
      return;
    }

    const entities = db
      .prepare(
        `SELECT le.*, j.name as jurisdiction_name, j.slug as jurisdiction_slug, j.iso2, j.flag_emoji,
                rl.licence_number, rl.licence_type, rl.permissions_json, rl.status as licence_status,
                rl.register_entry_url, rl.verified_at as licence_verified_at,
                r.official_name as regulator_name, r.abbreviation as regulator_abbr, r.slug as regulator_slug
         FROM legal_entities le
         JOIN jurisdictions j ON j.id = le.jurisdiction_id
         LEFT JOIN regulatory_licences rl ON rl.legal_entity_id = le.id
         LEFT JOIN regulators r ON r.id = rl.regulator_id
         WHERE le.broker_id = ?
         ORDER BY le.id ASC`
      )
      .all(broker.id)
      .map((e: any) => ({
        ...e,
        permissions: parseJsonArray(e.permissions_json),
      }));

    const eligibility = db
      .prepare(
        `SELECT bje.*, j.name as jurisdiction_name, j.slug as jurisdiction_slug, j.iso2, j.flag_emoji,
                le.legal_name, rl.licence_number, r.abbreviation as regulator_abbr
         FROM broker_jurisdiction_eligibility bje
         JOIN jurisdictions j ON j.id = bje.jurisdiction_id
         LEFT JOIN legal_entities le ON le.id = bje.legal_entity_id
         LEFT JOIN regulatory_licences rl ON rl.legal_entity_id = le.id
         LEFT JOIN regulators r ON r.id = rl.regulator_id
         WHERE bje.broker_id = ?
         ORDER BY j.name ASC`
      )
      .all(broker.id)
      .map((el: any) => ({
        ...el,
        products_available: parseJsonArray<string>(el.products_available_json),
      }));

    const accounts = db
      .prepare(
        `SELECT ta.*, le.legal_name
         FROM trading_accounts ta
         LEFT JOIN legal_entities le ON le.id = ta.legal_entity_id
         WHERE ta.broker_id = ?`
      )
      .all(broker.id)
      .map((a: any) => ({
        ...a,
        base_currencies: parseJsonArray<string>(a.base_currencies_json),
        platforms: parseJsonArray<string>(a.platforms_json),
      }));

    const evidence = db
      .prepare(
        `SELECT er.*, j.name as jurisdiction_name, le.legal_name
         FROM evidence_records er
         LEFT JOIN jurisdictions j ON j.id = er.jurisdiction_id
         LEFT JOIN legal_entities le ON le.id = er.legal_entity_id
         WHERE er.broker_id = ?
         ORDER BY er.verification_date DESC`
      )
      .all(broker.id);

    let selectedJurisdictionId: number | null = null;
    if (country) {
      const j = db.prepare('SELECT id FROM jurisdictions WHERE UPPER(iso2) = ?').get(country) as { id: number } | undefined;
      selectedJurisdictionId = j?.id ?? null;
    }

    const referral = findSafePublicReferralForBroker(db, broker.id, selectedJurisdictionId, null, 'retail', {
      requestedCountryIso2: country || null,
      visitorCountryIso2: extractCountryFromHeaders(req.headers),
    });

    res.json({
      broker: {
        ...broker,
        operating_regions: parseJsonArray(broker.operating_regions_json),
        pros: parseJsonArray(broker.pros_json),
        cons: parseJsonArray(broker.cons_json),
        material_risks: parseJsonArray(broker.material_risks_json),
        support_channels: parseJsonArray(broker.support_channels_json),
        supported_languages: parseJsonArray(broker.supported_languages_json),
        deposit_methods: parseJsonArray(broker.deposit_methods_json),
        withdrawal_methods: parseJsonArray(broker.withdrawal_methods_json),
      },
      entities,
      eligibility,
      accounts,
      evidence,
      referral,
    });
  });

  // Jurisdiction-aware Side-by-Side Comparison Engine
  router.get('/api/public/compare', (req, res) => {
    const slugsParam = String(req.query.brokers || '').trim();
    const country = String(req.query.country || 'GB').trim().toUpperCase();
    const category = String(req.query.category || 'retail').trim();

    const jurisdiction = db
      .prepare('SELECT id, slug, name, iso2, flag_emoji, research_status, leverage_restrictions, investor_compensation FROM jurisdictions WHERE UPPER(iso2) = ? OR slug = ?')
      .get(country, country.toLowerCase()) as any;

    const slugs = slugsParam
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 4);

    if (slugs.length === 0) {
      res.json({ jurisdiction: jurisdiction || null, brokers: [] });
      return;
    }

    const placeholders = slugs.map(() => '?').join(',');
    const brokers = db
      .prepare(
        `SELECT b.*, cg.name as corporate_group_name, cg.public_listing
         FROM brokers b
         LEFT JOIN corporate_groups cg ON cg.id = b.corporate_group_id
         WHERE b.slug IN (${placeholders}) AND b.publication_status = 'published'`
      )
      .all(...slugs) as any[];

    const ordered = slugs
      .map((slug) => brokers.find((b) => b.slug === slug))
      .filter(Boolean)
      .map((b) => {
        const el = jurisdiction
          ? (db
              .prepare(
                `SELECT bje.*, le.legal_name, le.negative_balance_protection, le.client_fund_segregation,
                        le.compensation_scheme, le.max_retail_leverage,
                        rl.licence_number, rl.status as licence_status, rl.register_entry_url,
                        r.abbreviation as regulator_abbr, r.official_name as regulator_name, r.slug as regulator_slug
                 FROM broker_jurisdiction_eligibility bje
                 LEFT JOIN legal_entities le ON le.id = bje.legal_entity_id
                 LEFT JOIN regulatory_licences rl ON rl.legal_entity_id = le.id
                 LEFT JOIN regulators r ON r.id = rl.regulator_id
                 WHERE bje.broker_id = ? AND bje.jurisdiction_id = ? AND bje.customer_category = ?`
              )
              .get(b.id, jurisdiction.id, category) as any)
          : null;

        const accounts = db
          .prepare('SELECT * FROM trading_accounts WHERE broker_id = ?')
          .all(b.id) as any[];
        const primaryAccount = accounts[0] || null;
        const referral = findSafePublicReferralForBroker(db, b.id, jurisdiction?.id ?? null, null, category, {
          requestedCountryIso2: (jurisdiction?.iso2 ? String(jurisdiction.iso2) : country) || null,
          visitorCountryIso2: extractCountryFromHeaders(req.headers),
        });

        return {
          id: b.id,
          slug: b.slug,
          name: b.name,
          brand_monogram: b.brand_monogram,
          founded_year: b.founded_year,
          headquarters: b.headquarters,
          corporate_group_name: b.corporate_group_name,
          public_listing: b.public_listing,
          admission_status: b.admission_status,
          verification_date: b.verification_date,
          info_limitations: b.info_limitations,
          entityContext: el
            ? {
                eligibilityStatus: el.eligibility_status,
                legalName: el.legal_name || 'Not established',
                regulator: el.regulator_abbr ? `${el.regulator_abbr} (${el.regulator_name})` : 'Not verified',
                regulatorSlug: el.regulator_slug || null,
                licenceNumber: el.licence_number || 'Not verified',
                licenceStatus: el.licence_status || 'unverified',
                negativeBalanceProtection: el.negative_balance_protection || 'Not verified',
                clientFundSegregation: el.client_fund_segregation || 'Not verified',
                compensationScheme: el.compensation_scheme || 'Not verified',
                leverageCap: el.leverage_cap || 'Not verified',
                productsAvailable: parseJsonArray<string>(el.products_available_json),
                consumerProtectionSummary: el.consumer_protection_summary,
                explanation: el.explanation,
              }
            : {
                eligibilityStatus: 'unverified',
                legalName: 'No verified legal entity mapped for this jurisdiction',
                regulator: 'Not verified for selected country',
                regulatorSlug: null,
                licenceNumber: 'Not verified',
                licenceStatus: 'unverified',
                negativeBalanceProtection: 'Not verified for selected country',
                clientFundSegregation: 'Not verified for selected country',
                compensationScheme: 'Not verified for selected country',
                leverageCap: 'Not verified',
                productsAvailable: [],
                consumerProtectionSummary: 'No verified jurisdiction-specific entity mapped.',
                explanation: `No verified entity record exists for ${b.name} in ${jurisdiction?.name || country}.`,
              },
          trading: {
            accountTypes: accounts.map((a) => a.account_name).join(', ') || 'Not verified',
            minDeposit:
              primaryAccount && primaryAccount.min_deposit_amount !== null
                ? `${primaryAccount.min_deposit_currency} ${primaryAccount.min_deposit_amount}`
                : 'Not verified',
            typicalSpreadEurUsd: primaryAccount?.typical_spread_eurusd || 'Not verified',
            commissionStructure: primaryAccount?.commission_structure || 'Not verified',
            otherFees: primaryAccount?.other_fees || 'Not verified',
            baseCurrencies: primaryAccount ? parseJsonArray<string>(primaryAccount.base_currencies_json).join(', ') : 'Not verified',
            platforms: Array.from(new Set(accounts.flatMap((a) => parseJsonArray<string>(a.platforms_json)))),
            islamicAccount: b.islamic_account_available,
            demoAccount: b.demo_account_available,
            automatedTrading: b.automated_trading_available,
            copyTrading: b.copy_trading_available,
          },
          fundingAndSupport: {
            depositMethods: parseJsonArray<string>(b.deposit_methods_json).join(', ') || 'Not verified',
            withdrawalMethods: parseJsonArray<string>(b.withdrawal_methods_json).join(', ') || 'Not verified',
            fundingFees: b.funding_fees || 'Not verified',
            withdrawalFees: b.withdrawal_fees || 'Not verified',
            supportChannels: parseJsonArray<string>(b.support_channels_json).join(', ') || 'Not verified',
            supportedLanguages: parseJsonArray<string>(b.supported_languages_json).join(', ') || 'Not verified',
            educationSummary: b.education_summary || 'Not verified',
            researchToolsSummary: b.research_tools_summary || 'Not verified',
          },
          referral,
        };
      });

    res.json({
      jurisdiction: jurisdiction || null,
      customerCategory: category,
      brokers: ordered,
    });
  });

  // Financial Products & Platforms
  router.get('/api/public/products', (_req, res) => {
    const products = db.prepare('SELECT * FROM financial_products ORDER BY id ASC').all();
    res.json({ products });
  });

  router.get('/api/public/products/:slug', (req, res) => {
    const product = db
      .prepare('SELECT * FROM financial_products WHERE slug = ?')
      .get(req.params.slug) as any;
    if (!product) {
      res.status(404).json({ error: 'Financial product not found.' });
      return;
    }

    const brokerMatches = db
      .prepare(
        `SELECT DISTINCT b.slug, b.name, b.brand_monogram, b.admission_status,
                j.name as jurisdiction_name, j.iso2, j.flag_emoji,
                le.legal_name, bje.leverage_cap, bje.eligibility_status
         FROM broker_jurisdiction_eligibility bje
         JOIN brokers b ON b.id = bje.broker_id
         JOIN jurisdictions j ON j.id = bje.jurisdiction_id
         LEFT JOIN legal_entities le ON le.id = bje.legal_entity_id
         WHERE b.publication_status = 'published'
           AND bje.eligibility_status = 'verified_available'
           AND bje.products_available_json LIKE ?
         ORDER BY b.name ASC, j.name ASC`
      )
      .all(`%"${product.slug}"%`);

    res.json({ product, availability: brokerMatches });
  });

  router.get('/api/public/platforms', (_req, res) => {
    const platforms = db
      .prepare('SELECT * FROM trading_platforms ORDER BY id ASC')
      .all()
      .map((p: any) => ({
        ...p,
        supported_os: parseJsonArray<string>(p.supported_os_json),
      }));
    res.json({ platforms });
  });

  // Education, Glossary & FAQs
  router.get('/api/public/education', (req, res) => {
    const category = String(req.query.category || '').trim();
    const type = String(req.query.type || '').trim();
    let sql = `SELECT id, slug, title, ${EDUCATION_CATEGORY_SQL} AS category, content_type, summary, reading_time_minutes, key_takeaways_json, author_name, published_at FROM education_articles WHERE publication_status = 'published'`;
    const params: string[] = [];
    if (category) {
      sql += ` AND ${EDUCATION_CATEGORY_SQL} = ?`;
      params.push(educationCategoryLabel(category));
    }
    if (type) {
      sql += ' AND content_type = ?';
      params.push(type);
    }
    sql += ' ORDER BY published_at DESC, id ASC';

    const articles = db.prepare(sql).all(...params).map((a: any) => ({
      ...a,
      key_takeaways: parseJsonArray<string>(a.key_takeaways_json),
    }));
    res.json({ articles });
  });

  router.get('/api/public/education/:slug', (req, res) => {
    const article = db
      .prepare("SELECT * FROM education_articles WHERE slug = ? AND publication_status = 'published'")
      .get(req.params.slug) as any;
    if (!article) {
      res.status(404).json({ error: 'Educational article not found.' });
      return;
    }
    const related = db
      .prepare(`SELECT slug, title, ${EDUCATION_CATEGORY_SQL} AS category, reading_time_minutes FROM education_articles WHERE publication_status = 'published' AND slug != ? LIMIT 3`)
      .all(article.slug);

    res.json({
      article: {
        ...article,
        category: educationCategoryLabel(article.category),
        key_takeaways: parseJsonArray<string>(article.key_takeaways_json),
      },
      related,
    });
  });

  router.get('/api/public/glossary', (req, res) => {
    const q = String(req.query.q || '').trim();
    const category = String(req.query.category || '').trim();
    let sql = 'SELECT * FROM glossary_terms WHERE 1=1';
    const params: string[] = [];
    if (category) {
      sql += ' AND category = ?';
      params.push(category);
    }
    if (q) {
      sql += ' AND (term LIKE ? OR definition LIKE ?)';
      const like = `%${q}%`;
      params.push(like, like);
    }
    sql += ' ORDER BY term ASC';
    res.json({ terms: db.prepare(sql).all(...params) });
  });

  router.get('/api/public/faqs', (_req, res) => {
    const faqs = db.prepare('SELECT * FROM faqs ORDER BY display_order ASC, id ASC').all();
    res.json({ faqs });
  });

  // Public contact form
  const contactSchema = z.object({
    name: z.string().trim().min(2).max(120),
    email: z.string().trim().email().max(180),
    subject: z.string().trim().min(3).max(180),
    country_code: z.string().trim().max(10).optional().default(''),
    message: z.string().trim().min(10).max(3000),
  });

  router.post('/api/public/contact', (req, res) => {
    const parsed = contactSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please complete all required fields with valid information.', details: parsed.error.flatten() });
      return;
    }
    const info = db
      .prepare('INSERT INTO contact_submissions (name, email, subject, country_code, message) VALUES (?, ?, ?, ?, ?)')
      .run(parsed.data.name, parsed.data.email, parsed.data.subject, parsed.data.country_code, parsed.data.message);
    res.status(201).json({ id: Number(info.lastInsertRowid), status: 'received' });
  });

  // SERVER-ENFORCED COMMERCIAL REFERRAL REDIRECT GATE
  // Strictly verifies all mandatory commercial, geographic, and promotional restriction checks;
  // returns 403 and NEVER leaks disabled or restricted destinations.
  router.get('/api/referrals/go/:code', (req, res) => {
    const code = String(req.params.code || '').trim();
    const queryCountry = typeof req.query.country === 'string' ? req.query.country.trim().toUpperCase() : null;
    const visitorCountry = extractCountryFromHeaders(req.headers);
    const evaluation = evaluateReferralLinkByCode(db, code, {
      requestedCountryIso2: queryCountry,
      visitorCountryIso2: visitorCountry,
    });

    if (!evaluation.allowed || !evaluation.destinationUrl || !evaluation.linkId) {
      res.status(403).json({
        error: 'Commercial referral is currently disabled or unavailable.',
        commercialEligible: false,
      });
      return;
    }

    // Privacy-conscious click logging (zero PII, zero IP address stored)
    const refPath = typeof req.headers.referer === 'string' ? req.headers.referer.slice(0, 200) : '';
    db.prepare(
      `INSERT INTO referral_clicks (referral_link_id, broker_id, jurisdiction_id, product_id, referrer_path)
       VALUES (?, ?, ?, ?, ?)`
    ).run(
      evaluation.linkId,
      evaluation.brokerId,
      evaluation.jurisdictionId,
      evaluation.productId,
      refPath
    );

    res.redirect(302, evaluation.destinationUrl);
  });

  // Dynamic SEO XML Sitemap (published informational & verified pages only; excludes /admin and research candidates)
  router.get('/sitemap.xml', (req, res) => {
    const baseUrl = CANONICAL_ORIGIN;
    const urls: string[] = [...STATIC_SITEMAP_PATHS];

    const brokers = db
      .prepare("SELECT slug FROM brokers WHERE publication_status = 'published' AND admission_status != 'research_candidate'")
      .all() as { slug: string }[];
    brokers.forEach((b) => urls.push(`/brokers/${encodeURIComponent(b.slug)}`));

    const jurisdictions = db
      .prepare("SELECT slug FROM jurisdictions WHERE publication_status = 'published' AND research_status NOT IN ('discovered','research_only')")
      .all() as { slug: string }[];
    jurisdictions.forEach((j) => urls.push(`/countries/${encodeURIComponent(j.slug)}`));

    const regulators = db.prepare('SELECT slug FROM regulators').all() as { slug: string }[];
    regulators.forEach((r) => urls.push(`/regulators/${encodeURIComponent(r.slug)}`));

    const products = db.prepare('SELECT slug FROM financial_products').all() as { slug: string }[];
    products.forEach((p) => urls.push(`/products/${encodeURIComponent(p.slug)}`));

    const articles = db
      .prepare("SELECT slug FROM education_articles WHERE publication_status = 'published'")
      .all() as { slug: string }[];
    articles.forEach((a) => urls.push(`/education/${encodeURIComponent(a.slug)}`));

    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
      .map((u) => `  <url><loc>${baseUrl}${u}</loc></url>`)
      .join('\n')}\n</urlset>`;

    res.type('application/xml').send(xml);
  });

  router.get('/robots.txt', (req, res) => {
    const baseUrl = CANONICAL_ORIGIN;
    res.type('text/plain').send(
      `User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/admin\nDisallow: /api/referrals/go/\nSitemap: ${baseUrl}/sitemap.xml\n`
    );
  });

  return router;
}
