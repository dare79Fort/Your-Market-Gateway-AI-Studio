import { EDUCATION_CATEGORY_SQL, educationCategoryLabel } from '../shared/education/categories.ts';
import { CANONICAL_ORIGIN } from '../shared/seo/urls.ts';
import { STATIC_SITEMAP_PATHS } from './seo.ts';
import { z } from 'zod';
import type { WorkerEnv, YmgAsyncDb } from './db.ts';
import { parseJsonArray } from './crypto.ts';
import { evaluateReferralLinkByCode, findSafePublicReferralForBroker } from './commercialEngine.ts';
import { detectWorkerVisitorJurisdiction, extractWorkerEdgeCountry } from './geo.ts';
import { jsonResponse, readJsonBody, textResponse } from './http.ts';

const contactSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(180),
  subject: z.string().trim().min(3).max(180),
  country_code: z.string().trim().max(10).optional().default(''),
  message: z.string().trim().min(10).max(3000),
});

export async function handlePublicRequest(
  request: Request,
  url: URL,
  db: YmgAsyncDb,
  env: WorkerEnv
): Promise<Response | null> {
  const pathname = url.pathname;
  const method = request.method.toUpperCase();

  // 1. Health check
  if (method === 'GET' && pathname === '/api/health') {
    return jsonResponse({ status: 'ok', service: 'Your Market Gateway', runtime: 'cloudflare-workers' });
  }

  // 2. Live database coverage statistics (single D1 query for free-tier speed)
  if (method === 'GET' && pathname === '/api/public/stats') {
    const row = await db.get<Record<string, number>>(`
      SELECT
        (SELECT COUNT(*) FROM jurisdictions WHERE publication_status = 'published') as jurisdictionsTotal,
        (SELECT COUNT(*) FROM jurisdictions WHERE publication_status = 'published' AND research_status IN ('verified_comparison','commercial_permitted')) as jurisdictionsVerifiedComparison,
        (SELECT COUNT(DISTINCT continent) FROM jurisdictions WHERE publication_status = 'published') as continentsCovered,
        (SELECT COUNT(*) FROM regulators) as regulatorsTotal,
        (SELECT COUNT(*) FROM brokers WHERE publication_status = 'published') as brokersPublished,
        (SELECT COUNT(*) FROM brokers WHERE publication_status = 'published' AND admission_status IN ('verified_comparison','commercially_eligible')) as brokersVerifiedComparison,
        (SELECT COUNT(*) FROM brokers WHERE publication_status = 'published' AND admission_status = 'informational_listing') as brokersInformational,
        (SELECT COUNT(*) FROM brokers WHERE publication_status = 'published' AND admission_status = 'research_candidate') as brokersResearchCandidates,
        (SELECT COUNT(*) FROM legal_entities le JOIN brokers b ON b.id = le.broker_id WHERE b.publication_status = 'published' AND le.verification_status = 'verified') as legalEntitiesVerified,
        (SELECT COUNT(*) FROM regulatory_licences rl JOIN legal_entities le ON le.id = rl.legal_entity_id JOIN brokers b ON b.id = le.broker_id WHERE b.publication_status = 'published' AND rl.status = 'active') as activeLicences,
        (SELECT COUNT(*) FROM evidence_records er LEFT JOIN brokers b ON b.id = er.broker_id WHERE er.evidence_status = 'verified' AND (er.broker_id IS NULL OR b.publication_status = 'published')) as evidenceRecordsVerified,
        (SELECT COUNT(*) FROM financial_products) as productsTotal,
        (SELECT COUNT(*) FROM education_articles WHERE publication_status = 'published') as articlesPublished,
        (SELECT COUNT(*) FROM glossary_terms) as glossaryTerms,
        COALESCE((SELECT is_enabled FROM activation_controls WHERE scope_type = 'global' AND scope_key = 'platform'), 0) as globalCommercialInt
    `);
    return jsonResponse({
      jurisdictionsTotal: Number(row?.jurisdictionsTotal ?? 0),
      jurisdictionsVerifiedComparison: Number(row?.jurisdictionsVerifiedComparison ?? 0),
      continentsCovered: Number(row?.continentsCovered ?? 0),
      regulatorsTotal: Number(row?.regulatorsTotal ?? 0),
      brokersPublished: Number(row?.brokersPublished ?? 0),
      brokersVerifiedComparison: Number(row?.brokersVerifiedComparison ?? 0),
      brokersInformational: Number(row?.brokersInformational ?? 0),
      brokersResearchCandidates: Number(row?.brokersResearchCandidates ?? 0),
      legalEntitiesVerified: Number(row?.legalEntitiesVerified ?? 0),
      activeLicences: Number(row?.activeLicences ?? 0),
      evidenceRecordsVerified: Number(row?.evidenceRecordsVerified ?? 0),
      productsTotal: Number(row?.productsTotal ?? 0),
      articlesPublished: Number(row?.articlesPublished ?? 0),
      glossaryTerms: Number(row?.glossaryTerms ?? 0),
      globalCommercialActive: Number(row?.globalCommercialInt ?? 0) === 1,
    });
  }

  // 3. Visitor geolocation -> default jurisdiction detection
  if (method === 'GET' && pathname === '/api/public/detect-jurisdiction') {
    const detected = await detectWorkerVisitorJurisdiction(db, request);
    return jsonResponse(detected, 200, { 'Cache-Control': 'no-store, private' });
  }

  // 4. Global Search
  if (method === 'GET' && pathname === '/api/public/search') {
    const q = (url.searchParams.get('q') || '').trim();
    if (!q || q.length < 2) {
      return jsonResponse({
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
    }

    const like = `%${q}%`;
    const [brokers, legalEntities, jurisdictions, regulators, products, platforms, articles, glossary] =
      await Promise.all([
        db.all(
          `SELECT slug, name, brand_monogram, headquarters, admission_status
           FROM brokers
           WHERE publication_status = 'published' AND (name LIKE ? OR overview LIKE ? OR headquarters LIKE ?)
           LIMIT 8`,
          like,
          like,
          like
        ),
        db.all(
          `SELECT le.legal_name, le.slug, b.slug as broker_slug, b.name as broker_name, j.name as jurisdiction_name, rl.licence_number, r.abbreviation as regulator
           FROM legal_entities le
           JOIN brokers b ON b.id = le.broker_id
           JOIN jurisdictions j ON j.id = le.jurisdiction_id
           LEFT JOIN regulatory_licences rl ON rl.legal_entity_id = le.id
           LEFT JOIN regulators r ON r.id = rl.regulator_id
           WHERE b.publication_status = 'published' AND (le.legal_name LIKE ? OR rl.licence_number LIKE ?)
           LIMIT 8`,
          like,
          like
        ),
        db.all(
          `SELECT slug, name, iso2, flag_emoji, continent, research_status
           FROM jurisdictions
           WHERE publication_status = 'published' AND (name LIKE ? OR official_name LIKE ? OR iso2 LIKE ? OR continent LIKE ?)
           LIMIT 8`,
          like,
          like,
          like,
          like
        ),
        db.all(
          `SELECT r.slug, r.official_name, r.abbreviation, j.name as jurisdiction_name, j.flag_emoji
           FROM regulators r
           JOIN jurisdictions j ON j.id = r.jurisdiction_id
           WHERE r.official_name LIKE ? OR r.abbreviation LIKE ? OR j.name LIKE ?
           LIMIT 8`,
          like,
          like,
          like
        ),
        db.all(
          `SELECT slug, name, category, is_derivative
           FROM financial_products
           WHERE name LIKE ? OR description LIKE ? OR category LIKE ?
           LIMIT 6`,
          like,
          like,
          like
        ),
        db.all(
          `SELECT slug, name, vendor, platform_type
           FROM trading_platforms
           WHERE name LIKE ? OR vendor LIKE ? OR description LIKE ?
           LIMIT 6`,
          like,
          like,
          like
        ),
        db.all(
          `SELECT slug, title, ${EDUCATION_CATEGORY_SQL} AS category, content_type, reading_time_minutes
           FROM education_articles
           WHERE publication_status = 'published' AND (title LIKE ? OR summary LIKE ? OR category LIKE ? OR ${EDUCATION_CATEGORY_SQL} LIKE ?)
           LIMIT 6`,
          like,
          like,
          like,
          like
        ),
        db.all(
          `SELECT slug, term, category, definition
           FROM glossary_terms
           WHERE term LIKE ? OR definition LIKE ?
           LIMIT 6`,
          like,
          like
        ),
      ]);

    return jsonResponse({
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
  }

  // 5. Jurisdictions Directory
  if (method === 'GET' && pathname === '/api/public/jurisdictions') {
    const continent = (url.searchParams.get('continent') || '').trim();
    const status = (url.searchParams.get('status') || '').trim();
    const search = (url.searchParams.get('q') || '').trim();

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

    const rows = await db.all<Record<string, unknown>>(sql, ...params);
    return jsonResponse({
      jurisdictions: rows.map((r) => ({
        ...r,
        official_languages: parseJsonArray(r.official_languages),
      })),
    });
  }

  // 6. Single Jurisdiction Detail
  const jurisdictionMatch = method === 'GET' && pathname.match(/^\/api\/public\/jurisdictions\/([^/]+)$/);
  if (jurisdictionMatch) {
    const slug = decodeURIComponent(jurisdictionMatch[1]);
    const jurisdiction = await db.get<Record<string, unknown>>(
      "SELECT * FROM jurisdictions WHERE (slug = ? OR UPPER(iso2) = UPPER(?)) AND publication_status = 'published'",
      slug,
      slug
    );
    if (!jurisdiction) {
      return jsonResponse({ error: 'Jurisdiction not found.' }, 404);
    }

    const jId = Number(jurisdiction.id);
    const [regulatorsRaw, brokersRaw, evidence, faqs, globalSwitch] = await Promise.all([
      db.all<any>('SELECT * FROM regulators WHERE jurisdiction_id = ? ORDER BY official_name ASC', jId),
      db.all<any>(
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
           b.name ASC`,
        jId
      ),
      db.all(
        `SELECT er.*, b.name as broker_name, b.slug as broker_slug
         FROM evidence_records er
         LEFT JOIN brokers b ON b.id = er.broker_id
         WHERE er.jurisdiction_id = ?
           AND (er.broker_id IS NULL OR b.publication_status = 'published')
         ORDER BY er.verification_date DESC`,
        jId
      ),
      db.all(
        'SELECT * FROM faqs WHERE jurisdiction_id = ? OR jurisdiction_id IS NULL ORDER BY display_order ASC LIMIT 6',
        jId
      ),
      db.all<{ broker_id: number }>(
        'SELECT DISTINCT broker_id FROM referral_links WHERE link_enabled = 1'
      ),
    ]);

    const enabledBrokerIds = new Set((globalSwitch as any[]).map((r: { broker_id: number }) => r.broker_id));
    const visitorEdgeCountry = extractWorkerEdgeCountry(request);
    const eligibleBrokers = await Promise.all(
      brokersRaw.map(async (row) => ({
        ...row,
        isLocallyRegulated: row.entity_home_jurisdiction_id === jId,
        products_available: parseJsonArray(row.products_available_json),
        referral: enabledBrokerIds.has(row.broker_id)
          ? await findSafePublicReferralForBroker(db, row.broker_id, jId, null, 'retail', {
              requestedCountryIso2: String(jurisdiction.iso2 || ''),
              visitorCountryIso2: visitorEdgeCountry,
            })
          : { commercialEligible: false, referralCode: null, disclosure: null, riskWarning: null },
      }))
    );

    return jsonResponse({
      jurisdiction: {
        ...jurisdiction,
        official_languages: parseJsonArray(jurisdiction.official_languages),
      },
      regulators: regulatorsRaw.map((r) => ({
        ...r,
        financial_products: parseJsonArray(r.financial_products_json),
      })),
      brokers: eligibleBrokers,
      evidence,
      faqs,
    });
  }

  // 7. Regulators Directory & Detail
  if (method === 'GET' && pathname === '/api/public/regulators') {
    const continent = (url.searchParams.get('continent') || '').trim();
    const search = (url.searchParams.get('q') || '').trim();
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

    const rows = await db.all<any>(sql, ...params);
    return jsonResponse({
      regulators: rows.map((r) => ({
        ...r,
        financial_products: parseJsonArray(r.financial_products_json),
      })),
    });
  }

  const regulatorMatch = method === 'GET' && pathname.match(/^\/api\/public\/regulators\/([^/]+)$/);
  if (regulatorMatch) {
    const slug = decodeURIComponent(regulatorMatch[1]);
    const regulator = await db.get<Record<string, unknown>>(
      `SELECT r.*, j.name as jurisdiction_name, j.slug as jurisdiction_slug, j.flag_emoji, j.iso2, j.continent
       FROM regulators r
       JOIN jurisdictions j ON j.id = r.jurisdiction_id
       WHERE r.slug = ?`,
      slug
    );
    if (!regulator) {
      return jsonResponse({ error: 'Regulatory authority not found.' }, 404);
    }

    const entities = await db.all(
      `SELECT
         le.id, le.slug as entity_slug, le.legal_name, le.verification_status,
         le.negative_balance_protection, le.compensation_scheme, le.max_retail_leverage,
         rl.licence_number, rl.licence_type, rl.status as licence_status, rl.register_entry_url, rl.verified_at,
         b.slug as broker_slug, b.name as broker_name, b.brand_monogram, b.admission_status
       FROM regulatory_licences rl
       JOIN legal_entities le ON le.id = rl.legal_entity_id
       JOIN brokers b ON b.id = le.broker_id
       WHERE rl.regulator_id = ? AND b.publication_status = 'published'
       ORDER BY b.name ASC`,
      Number(regulator.id)
    );

    return jsonResponse({
      regulator: {
        ...regulator,
        financial_products: parseJsonArray(regulator.financial_products_json),
      },
      entities,
    });
  }

  // 8. Jurisdiction-Aware Broker Directory & Guided Discovery Engine (bulk-queried for D1 free-plan speed!)
  if (method === 'GET' && pathname === '/api/public/brokers') {
    const country = (url.searchParams.get('country') || '').trim().toUpperCase();
    const product = (url.searchParams.get('product') || '').trim().toLowerCase();
    const platform = (url.searchParams.get('platform') || '').trim().toLowerCase();
    const regulator = (url.searchParams.get('regulator') || '').trim().toLowerCase();
    const admission = (url.searchParams.get('admission') || '').trim();
    const currency = (url.searchParams.get('currency') || '').trim().toUpperCase();
    const islamic = (url.searchParams.get('islamic') || '').trim() === 'true';
    const demo = (url.searchParams.get('demo') || '').trim() === 'true';
    const automated = (url.searchParams.get('automated') || '').trim() === 'true';
    const search = (url.searchParams.get('q') || '').trim();
    const sort = (url.searchParams.get('sort') || 'relevance').trim();
    const customerCategory = (url.searchParams.get('category') || 'retail').trim();
    const includeCandidates = (url.searchParams.get('includeCandidates') || 'false') === 'true';
    const onlyVerifiedForCountry = url.searchParams.get('onlyVerifiedForCountry') !== 'false';

    let selectedJurisdiction: Record<string, unknown> | undefined;
    if (country) {
      selectedJurisdiction = await db.get<Record<string, unknown>>(
        'SELECT id, slug, name, iso2, flag_emoji, research_status, cfd_regulation FROM jurisdictions WHERE UPPER(iso2) = ? OR slug = ?',
        country,
        country.toLowerCase()
      );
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

    const [rawBrokers, allEntities, allAccounts, eligibilityRows, productBrokerRows, globalSwitch] =
      await Promise.all([
        db.all<any>(sql, ...params),
        db.all<any>(`
          SELECT le.broker_id, le.id,
                 rl.licence_number, rl.status as licence_status, rl.licence_type,
                 r.abbreviation as regulator_abbr, r.slug as regulator_slug
          FROM legal_entities le
          LEFT JOIN regulatory_licences rl ON rl.legal_entity_id = le.id
          LEFT JOIN regulators r ON r.id = rl.regulator_id
        `),
        db.all<any>(
          'SELECT broker_id, min_deposit_amount, min_deposit_currency, typical_spread_eurusd, base_currencies_json, platforms_json FROM trading_accounts'
        ),
        selectedJurisdiction
          ? db.all<any>(
              `SELECT bje.*, le.legal_name, le.jurisdiction_id as entity_home_jurisdiction_id,
                      ej.name as entity_home_country_name, ej.iso2 as entity_home_country_iso2,
                      le.negative_balance_protection, le.compensation_scheme,
                      rl.licence_number, r.abbreviation as regulator_abbr
               FROM broker_jurisdiction_eligibility bje
               LEFT JOIN legal_entities le ON le.id = bje.legal_entity_id
               LEFT JOIN jurisdictions ej ON ej.id = le.jurisdiction_id
               LEFT JOIN regulatory_licences rl ON rl.legal_entity_id = le.id
               LEFT JOIN regulators r ON r.id = rl.regulator_id
               WHERE bje.jurisdiction_id = ? AND bje.customer_category = ?`,
              Number(selectedJurisdiction.id),
              customerCategory
            )
          : Promise.resolve([]),
        product && !selectedJurisdiction
          ? db.all<{ broker_id: number }>(
              'SELECT DISTINCT broker_id FROM broker_jurisdiction_eligibility WHERE products_available_json LIKE ?',
              `%"${product}"%`
            )
          : Promise.resolve([]),
        db.all<{ broker_id: number }>(
          'SELECT DISTINCT broker_id FROM referral_links WHERE link_enabled = 1'
        ),
      ]);

    const entitiesByBroker = new Map<number, any[]>();
    for (const row of allEntities) {
      const arr = entitiesByBroker.get(row.broker_id) || [];
      arr.push(row);
      entitiesByBroker.set(row.broker_id, arr);
    }

    const accountsByBroker = new Map<number, any[]>();
    for (const row of allAccounts) {
      const arr = accountsByBroker.get(row.broker_id) || [];
      arr.push(row);
      accountsByBroker.set(row.broker_id, arr);
    }

    const eligibilityByBroker = new Map<number, any>();
    for (const row of eligibilityRows) {
      if (!eligibilityByBroker.has(row.broker_id)) {
        eligibilityByBroker.set(row.broker_id, row);
      }
    }

    const productBrokerIds = new Set(productBrokerRows.map((r) => r.broker_id));
    const enabledReferralBrokerIds = new Set((globalSwitch as any[]).map((r: { broker_id: number }) => r.broker_id));

    let enriched = await Promise.all(
      rawBrokers.map(async (b) => {
        const entities = entitiesByBroker.get(b.id) || [];
        const uniqueEntityIds = new Set(entities.map((e) => e.id));
        const accounts = accountsByBroker.get(b.id) || [];
        const primaryAccount = accounts[0] || null;
        const allPlatforms = Array.from(
          new Set(accounts.flatMap((a) => parseJsonArray<string>(a.platforms_json)))
        );
        const allCurrencies = Array.from(
          new Set(accounts.flatMap((a) => parseJsonArray<string>(a.base_currencies_json)))
        );

        let jurisdictionContext: any = null;
        const matchReasons: string[] = [];

        if (selectedJurisdiction) {
          const el = eligibilityByBroker.get(b.id);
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
              matchReasons.push(
                `Verified ${el.regulator_abbr || 'regulated'} entity (${el.legal_name}) for ${selectedJurisdiction.name}`
              );
            } else if (el.eligibility_status === 'informational_only') {
              matchReasons.push(
                `Informational listing for ${selectedJurisdiction.name} — confirm contracting entity`
              );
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
          const activeRegs = Array.from(
            new Set(entities.filter((e) => e.licence_status === 'active').map((e) => e.regulator_abbr))
          ).filter(Boolean);
          if (activeRegs.length > 0) {
            matchReasons.push(`Regulated across ${activeRegs.join(', ')}`);
          }
        }

        if (product && jurisdictionContext?.productsAvailable?.includes(product)) {
          matchReasons.push(`Verified product availability: ${product.toUpperCase()}`);
        }
        if (platform && allPlatforms.some((p) => p.toLowerCase().includes(platform))) {
          matchReasons.push('Supports matching trading platform');
        }

        const referral = enabledReferralBrokerIds.has(b.id)
          ? await findSafePublicReferralForBroker(
              db,
              b.id,
              selectedJurisdiction ? Number(selectedJurisdiction.id) : null,
              product || null,
              customerCategory,
              {
                requestedCountryIso2:
                  (selectedJurisdiction?.iso2 ? String(selectedJurisdiction.iso2) : country) || null,
                visitorCountryIso2: extractWorkerEdgeCountry(request),
              }
            )
          : { commercialEligible: false, referralCode: null, disclosure: null, riskWarning: null };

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
          entitiesCount: uniqueEntityIds.size,
          regulators: Array.from(
            new Set(
              entities
                .filter((e) => e.licence_status === 'active')
                .map((e) => e.regulator_abbr)
                .filter(Boolean)
            )
          ),
          regulatorSlugs: Array.from(
            new Set(
              entities
                .filter((e) => e.licence_status === 'active')
                .map((e) => e.regulator_slug)
                .filter(Boolean)
            )
          ),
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
      })
    );

    if (selectedJurisdiction && onlyVerifiedForCountry) {
      enriched = enriched.filter(
        (b) =>
          b.jurisdictionContext &&
          ['verified_available', 'informational_only', 'restricted'].includes(
            b.jurisdictionContext.eligibilityStatus
          )
      );
    }
    if (product) {
      enriched = enriched.filter((b) =>
        b.jurisdictionContext
          ? b.jurisdictionContext.productsAvailable.includes(product)
          : productBrokerIds.has(b.id)
      );
    }
    if (platform) {
      enriched = enriched.filter((b) => b.platforms.some((p) => p.toLowerCase().includes(platform)));
    }
    if (regulator) {
      enriched = enriched.filter(
        (b) =>
          b.regulatorSlugs.some((rs: string) => rs.toLowerCase() === regulator) ||
          b.regulators.some((r: string) => r.toLowerCase().includes(regulator))
      );
    }
    if (currency) {
      enriched = enriched.filter((b) => b.baseCurrencies.includes(currency));
    }
    if (islamic) {
      enriched = enriched.filter((b) =>
        String(b.islamic_account_available || '').toLowerCase().startsWith('yes')
      );
    }
    if (demo) {
      enriched = enriched.filter((b) =>
        String(b.demo_account_available || '').toLowerCase().startsWith('yes')
      );
    }
    if (automated) {
      enriched = enriched.filter((b) =>
        String(b.automated_trading_available || '').toLowerCase().startsWith('yes')
      );
    }

    if (sort === 'name') {
      enriched.sort((a, b) => a.name.localeCompare(b.name));
    } else if (sort === 'founded') {
      enriched.sort((a, b) => (a.founded_year || 9999) - (b.founded_year || 9999));
    } else if (sort === 'entities') {
      enriched.sort((a, b) => b.entitiesCount - a.entitiesCount);
    } else if (sort === 'min_deposit') {
      enriched.sort((a, b) => (a.minDeposit ?? 999999) - (b.minDeposit ?? 999999));
    } else {
      const rank = (b: any) => {
        if (b.jurisdictionContext?.eligibilityStatus === 'verified_available') return 1;
        if (b.jurisdictionContext?.eligibilityStatus === 'informational_only') return 2;
        if (b.jurisdictionContext?.eligibilityStatus === 'restricted') return 4;
        if (b.admission_status === 'verified_comparison') return 1;
        if (b.admission_status === 'informational_listing') return 2;
        return 3;
      };
      enriched.sort(
        (a, b) => rank(a) - rank(b) || b.entitiesCount - a.entitiesCount || a.name.localeCompare(b.name)
      );
    }

    return jsonResponse({
      selectedJurisdiction: selectedJurisdiction || null,
      total: enriched.length,
      brokers: enriched,
    });
  }

  // 9. Single Broker Profile
  const brokerMatch = method === 'GET' && pathname.match(/^\/api\/public\/brokers\/([^/]+)$/);
  if (brokerMatch) {
    const slug = decodeURIComponent(brokerMatch[1]);
    const country = (url.searchParams.get('country') || '').trim().toUpperCase();
    const broker = await db.get<any>(
      `SELECT b.*, cg.name as corporate_group_name, cg.public_listing, cg.overview as corporate_group_overview, cg.headquarters_country as corporate_group_hq
       FROM brokers b
       LEFT JOIN corporate_groups cg ON cg.id = b.corporate_group_id
       WHERE b.slug = ? AND b.publication_status = 'published'`,
      slug
    );
    if (!broker) {
      return jsonResponse({ error: 'Broker profile not found.' }, 404);
    }

    const [entitiesRaw, eligibilityRaw, accountsRaw, evidence, countryRow] = await Promise.all([
      db.all<any>(
        `SELECT le.*, j.name as jurisdiction_name, j.slug as jurisdiction_slug, j.iso2, j.flag_emoji,
                rl.licence_number, rl.licence_type, rl.permissions_json, rl.status as licence_status,
                rl.register_entry_url, rl.verified_at as licence_verified_at,
                r.official_name as regulator_name, r.abbreviation as regulator_abbr, r.slug as regulator_slug
         FROM legal_entities le
         JOIN jurisdictions j ON j.id = le.jurisdiction_id
         LEFT JOIN regulatory_licences rl ON rl.legal_entity_id = le.id
         LEFT JOIN regulators r ON r.id = rl.regulator_id
         WHERE le.broker_id = ?
         ORDER BY le.id ASC`,
        broker.id
      ),
      db.all<any>(
        `SELECT bje.*, j.name as jurisdiction_name, j.slug as jurisdiction_slug, j.iso2, j.flag_emoji,
                le.legal_name, rl.licence_number, r.abbreviation as regulator_abbr
         FROM broker_jurisdiction_eligibility bje
         JOIN jurisdictions j ON j.id = bje.jurisdiction_id
         LEFT JOIN legal_entities le ON le.id = bje.legal_entity_id
         LEFT JOIN regulatory_licences rl ON rl.legal_entity_id = le.id
         LEFT JOIN regulators r ON r.id = rl.regulator_id
         WHERE bje.broker_id = ?
         ORDER BY j.name ASC`,
        broker.id
      ),
      db.all<any>(
        `SELECT ta.*, le.legal_name
         FROM trading_accounts ta
         LEFT JOIN legal_entities le ON le.id = ta.legal_entity_id
         WHERE ta.broker_id = ?`,
        broker.id
      ),
      db.all(
        `SELECT er.*, j.name as jurisdiction_name, le.legal_name
         FROM evidence_records er
         LEFT JOIN jurisdictions j ON j.id = er.jurisdiction_id
         LEFT JOIN legal_entities le ON le.id = er.legal_entity_id
         WHERE er.broker_id = ?
         ORDER BY er.verification_date DESC`,
        broker.id
      ),
      country
        ? db.get<{ id: number }>('SELECT id FROM jurisdictions WHERE UPPER(iso2) = ?', country)
        : Promise.resolve(undefined),
    ]);

    const referral = await findSafePublicReferralForBroker(
      db,
      broker.id,
      countryRow?.id ?? null,
      null,
      'retail',
      {
        requestedCountryIso2: country || null,
        visitorCountryIso2: extractWorkerEdgeCountry(request),
      }
    );

    return jsonResponse({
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
      entities: entitiesRaw.map((e) => ({
        ...e,
        permissions: parseJsonArray(e.permissions_json),
      })),
      eligibility: eligibilityRaw.map((el) => ({
        ...el,
        products_available: parseJsonArray<string>(el.products_available_json),
      })),
      accounts: accountsRaw.map((a) => ({
        ...a,
        base_currencies: parseJsonArray<string>(a.base_currencies_json),
        platforms: parseJsonArray<string>(a.platforms_json),
      })),
      evidence,
      referral,
    });
  }

  // 10. Side-by-Side Comparison Engine
  if (method === 'GET' && pathname === '/api/public/compare') {
    const slugsParam = (url.searchParams.get('brokers') || '').trim();
    const country = (url.searchParams.get('country') || 'GB').trim().toUpperCase();
    const category = (url.searchParams.get('category') || 'retail').trim();

    const jurisdiction = await db.get<any>(
      'SELECT id, slug, name, iso2, flag_emoji, research_status, leverage_restrictions, investor_compensation FROM jurisdictions WHERE UPPER(iso2) = ? OR slug = ?',
      country,
      country.toLowerCase()
    );

    const slugs = slugsParam
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 4);

    if (slugs.length === 0) {
      return jsonResponse({ jurisdiction: jurisdiction || null, brokers: [] });
    }

    const placeholders = slugs.map(() => '?').join(',');
    const brokers = await db.all<any>(
      `SELECT b.*, cg.name as corporate_group_name, cg.public_listing
       FROM brokers b
       LEFT JOIN corporate_groups cg ON cg.id = b.corporate_group_id
       WHERE b.slug IN (${placeholders}) AND b.publication_status = 'published'`,
      ...slugs
    );

    const brokerIds = brokers.map((b) => b.id);
    if (brokerIds.length === 0) {
      return jsonResponse({ jurisdiction: jurisdiction || null, customerCategory: category, brokers: [] });
    }

    const idPlaceholders = brokerIds.map(() => '?').join(',');
    const [eligRows, accountRows] = await Promise.all([
      jurisdiction
        ? db.all<any>(
            `SELECT bje.*, le.legal_name, le.negative_balance_protection, le.client_fund_segregation,
                    le.compensation_scheme, le.max_retail_leverage,
                    rl.licence_number, rl.status as licence_status, rl.register_entry_url,
                    r.abbreviation as regulator_abbr, r.official_name as regulator_name, r.slug as regulator_slug
             FROM broker_jurisdiction_eligibility bje
             LEFT JOIN legal_entities le ON le.id = bje.legal_entity_id
             LEFT JOIN regulatory_licences rl ON rl.legal_entity_id = le.id
             LEFT JOIN regulators r ON r.id = rl.regulator_id
             WHERE bje.broker_id IN (${idPlaceholders}) AND bje.jurisdiction_id = ? AND bje.customer_category = ?`,
            ...brokerIds,
            jurisdiction.id,
            category
          )
        : Promise.resolve([]),
      db.all<any>(`SELECT * FROM trading_accounts WHERE broker_id IN (${idPlaceholders})`, ...brokerIds),
    ]);

    const eligByBroker = new Map<number, any>();
    for (const r of eligRows) {
      if (!eligByBroker.has(r.broker_id)) eligByBroker.set(r.broker_id, r);
    }

    const accountsByBroker = new Map<number, any[]>();
    for (const a of accountRows) {
      const list = accountsByBroker.get(a.broker_id) || [];
      list.push(a);
      accountsByBroker.set(a.broker_id, list);
    }

    const ordered = await Promise.all(
      slugs
        .map((slug) => brokers.find((b) => b.slug === slug))
        .filter(Boolean)
        .map(async (b) => {
          const el = eligByBroker.get(b.id) || null;
          const accounts = accountsByBroker.get(b.id) || [];
          const primaryAccount = accounts[0] || null;
          const referral = await findSafePublicReferralForBroker(
            db,
            b.id,
            jurisdiction?.id ?? null,
            null,
            category,
            {
              requestedCountryIso2:
                (jurisdiction?.iso2 ? String(jurisdiction.iso2) : country) || null,
              visitorCountryIso2: extractWorkerEdgeCountry(request),
            }
          );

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
                  regulator: el.regulator_abbr
                    ? `${el.regulator_abbr} (${el.regulator_name})`
                    : 'Not verified',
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
              baseCurrencies: primaryAccount
                ? parseJsonArray<string>(primaryAccount.base_currencies_json).join(', ')
                : 'Not verified',
              platforms: Array.from(
                new Set(accounts.flatMap((a) => parseJsonArray<string>(a.platforms_json)))
              ),
              islamicAccount: b.islamic_account_available,
              demoAccount: b.demo_account_available,
              automatedTrading: b.automated_trading_available,
              copyTrading: b.copy_trading_available,
            },
            fundingAndSupport: {
              depositMethods: parseJsonArray<string>(b.deposit_methods_json).join(', ') || 'Not verified',
              withdrawalMethods:
                parseJsonArray<string>(b.withdrawal_methods_json).join(', ') || 'Not verified',
              fundingFees: b.funding_fees || 'Not verified',
              withdrawalFees: b.withdrawal_fees || 'Not verified',
              supportChannels:
                parseJsonArray<string>(b.support_channels_json).join(', ') || 'Not verified',
              supportedLanguages:
                parseJsonArray<string>(b.supported_languages_json).join(', ') || 'Not verified',
              educationSummary: b.education_summary || 'Not verified',
              researchToolsSummary: b.research_tools_summary || 'Not verified',
            },
            referral,
          };
        })
    );

    return jsonResponse({
      jurisdiction: jurisdiction || null,
      customerCategory: category,
      brokers: ordered,
    });
  }

  // 11. Products & Platforms
  if (method === 'GET' && pathname === '/api/public/products') {
    const products = await db.all('SELECT * FROM financial_products ORDER BY id ASC');
    return jsonResponse({ products });
  }

  const productMatch = method === 'GET' && pathname.match(/^\/api\/public\/products\/([^/]+)$/);
  if (productMatch) {
    const slug = decodeURIComponent(productMatch[1]);
    const product = await db.get<any>('SELECT * FROM financial_products WHERE slug = ?', slug);
    if (!product) {
      return jsonResponse({ error: 'Financial product not found.' }, 404);
    }
    const availability = await db.all(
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
       ORDER BY b.name ASC, j.name ASC`,
      `%"${product.slug}"%`
    );
    return jsonResponse({ product, availability });
  }

  if (method === 'GET' && pathname === '/api/public/platforms') {
    const platforms = await db.all<any>('SELECT * FROM trading_platforms ORDER BY id ASC');
    return jsonResponse({
      platforms: platforms.map((p) => ({
        ...p,
        supported_os: parseJsonArray<string>(p.supported_os_json),
      })),
    });
  }

  // 12. Education, Glossary & FAQs
  if (method === 'GET' && pathname === '/api/public/education') {
    const category = (url.searchParams.get('category') || '').trim();
    const type = (url.searchParams.get('type') || '').trim();
    let sql =
      `SELECT id, slug, title, ${EDUCATION_CATEGORY_SQL} AS category, content_type, summary, reading_time_minutes, key_takeaways_json, author_name, published_at FROM education_articles WHERE publication_status = 'published'`;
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

    const articles = await db.all<any>(sql, ...params);
    return jsonResponse({
      articles: articles.map((a) => ({
        ...a,
        key_takeaways: parseJsonArray<string>(a.key_takeaways_json),
      })),
    });
  }

  const articleMatch = method === 'GET' && pathname.match(/^\/api\/public\/education\/([^/]+)$/);
  if (articleMatch) {
    const slug = decodeURIComponent(articleMatch[1]);
    const article = await db.get<any>(
      "SELECT * FROM education_articles WHERE slug = ? AND publication_status = 'published'",
      slug
    );
    if (!article) {
      return jsonResponse({ error: 'Educational article not found.' }, 404);
    }
    const related = await db.all(
      `SELECT slug, title, ${EDUCATION_CATEGORY_SQL} AS category, reading_time_minutes FROM education_articles WHERE publication_status = 'published' AND slug != ? LIMIT 3`,
      article.slug
    );
    return jsonResponse({
      article: {
        ...article,
        category: educationCategoryLabel(article.category),
        key_takeaways: parseJsonArray<string>(article.key_takeaways_json),
      },
      related,
    });
  }

  if (method === 'GET' && pathname === '/api/public/glossary') {
    const q = (url.searchParams.get('q') || '').trim();
    const category = (url.searchParams.get('category') || '').trim();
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
    const terms = await db.all(sql, ...params);
    return jsonResponse({ terms });
  }

  if (method === 'GET' && pathname === '/api/public/faqs') {
    const faqs = await db.all('SELECT * FROM faqs ORDER BY display_order ASC, id ASC');
    return jsonResponse({ faqs });
  }

  // 13. Public Contact Form
  if (method === 'POST' && pathname === '/api/public/contact') {
    const rawBody = await readJsonBody(request);
    const parsed = contactSchema.safeParse(rawBody);
    if (!parsed.success) {
      return jsonResponse(
        {
          error: 'Please complete all required fields with valid information.',
          details: parsed.error.flatten(),
        },
        400
      );
    }
    const info = await db.run(
      'INSERT INTO contact_submissions (name, email, subject, country_code, message) VALUES (?, ?, ?, ?, ?)',
      parsed.data.name,
      parsed.data.email,
      parsed.data.subject,
      parsed.data.country_code,
      parsed.data.message
    );
    return jsonResponse({ id: info.lastInsertRowid, status: 'received' }, 201);
  }

  // 14. Server-Enforced Commercial Referral Redirect Gate (with geographic & promotional exclusions)
  const referralMatch = method === 'GET' && pathname.match(/^\/api\/referrals\/go\/([^/]+)$/);
  if (referralMatch) {
    const code = decodeURIComponent(referralMatch[1]).trim();
    const queryCountry = (url.searchParams.get('country') || '').trim().toUpperCase() || null;
    const visitorCountry = extractWorkerEdgeCountry(request);
    const evaluation = await evaluateReferralLinkByCode(db, code, {
      requestedCountryIso2: queryCountry,
      visitorCountryIso2: visitorCountry,
    });
    if (!evaluation.allowed || !evaluation.destinationUrl || !evaluation.linkId) {
      return jsonResponse(
        {
          error: 'Commercial referral is currently disabled or unavailable.',
          commercialEligible: false,
        },
        403
      );
    }

    const refPath = (request.headers.get('referer') || '').slice(0, 200);
    await db.run(
      `INSERT INTO referral_clicks (referral_link_id, broker_id, jurisdiction_id, product_id, referrer_path)
       VALUES (?, ?, ?, ?, ?)`,
      evaluation.linkId,
      evaluation.brokerId,
      evaluation.jurisdictionId,
      evaluation.productId,
      refPath
    );

    return Response.redirect(evaluation.destinationUrl, 302);
  }

  // 15. Dynamic SEO Sitemap & Robots.txt
  if (method === 'GET' && pathname === '/sitemap.xml') {
    const baseUrl = CANONICAL_ORIGIN;
    const urls: string[] = [...STATIC_SITEMAP_PATHS];

    const [brokers, jurisdictions, regulators, products, articles] = await Promise.all([
      db.all<{ slug: string }>(
        "SELECT slug FROM brokers WHERE publication_status = 'published' AND admission_status != 'research_candidate'"
      ),
      db.all<{ slug: string }>(
        "SELECT slug FROM jurisdictions WHERE publication_status = 'published' AND research_status NOT IN ('discovered','research_only')"
      ),
      db.all<{ slug: string }>('SELECT slug FROM regulators'),
      db.all<{ slug: string }>('SELECT slug FROM financial_products'),
      db.all<{ slug: string }>(
        "SELECT slug FROM education_articles WHERE publication_status = 'published'"
      ),
    ]);

    brokers.forEach((b) => urls.push(`/brokers/${encodeURIComponent(b.slug)}`));
    jurisdictions.forEach((j) => urls.push(`/countries/${encodeURIComponent(j.slug)}`));
    regulators.forEach((r) => urls.push(`/regulators/${encodeURIComponent(r.slug)}`));
    products.forEach((p) => urls.push(`/products/${encodeURIComponent(p.slug)}`));
    articles.forEach((a) => urls.push(`/education/${encodeURIComponent(a.slug)}`));

    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
      .map((u) => `  <url><loc>${baseUrl}${u}</loc></url>`)
      .join('\n')}\n</urlset>`;

    return textResponse(xml, 'application/xml; charset=utf-8', 200);
  }

  if (method === 'GET' && pathname === '/robots.txt') {
    const baseUrl = CANONICAL_ORIGIN;
    return textResponse(
      `User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/admin\nDisallow: /api/referrals/go/\nSitemap: ${baseUrl}/sitemap.xml\n`,
      'text/plain; charset=utf-8',
      200
    );
  }

  return null;
}
