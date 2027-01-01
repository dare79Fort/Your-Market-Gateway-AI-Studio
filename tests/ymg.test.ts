import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createApp } from '../server.ts';
import { EXCLUDED_PUBLIC_BROKER_SLUGS } from '../server/db/seed.ts';
import { BROKER_LOGO_MAP } from '../src/lib/brokerLogos.ts';

let server: http.Server;
let baseUrl: string;
let dbInstance: ReturnType<typeof createApp>['db'];

let superAdminToken = '';
let commercialToken = '';

async function reqJson(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    token?: string;
    redirect?: RequestRedirect;
    headers?: Record<string, string>;
  } = {}
) {
  const headers: Record<string, string> = { Accept: 'application/json', ...(options.headers || {}) };
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (options.token) headers.Authorization = `Bearer ${options.token}`;

  const res = await fetch(`${baseUrl}${path}`, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    redirect: options.redirect || 'follow',
  });
  const text = await res.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    // Non-JSON response (e.g. XML/CSV/redirect)
  }
  return { status: res.status, headers: res.headers, text, json };
}

test.before(async () => {
  // Ensure clean test env without external master passcode interfering with bootstrap test
  delete process.env.YMG_ADMIN_PASSCODE;
  const created = createApp(':memory:');
  dbInstance = created.db;
  server = created.app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  const addr = server.address() as { port: number };
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

test.after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  dbInstance.close();
});

test('1. Public health, live stats, and safe commercial default', async () => {
  const health = await reqJson('/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.json.status, 'ok');

  const stats = await reqJson('/api/public/stats');
  assert.equal(stats.status, 200);
  assert.equal(stats.json.globalCommercialActive, false);
  assert.ok(stats.json.jurisdictionsTotal >= 20, 'Should seed >= 20 global jurisdictions');
  assert.ok(stats.json.regulatorsTotal >= 18, 'Should seed >= 18 regulators');
  assert.ok(stats.json.brokersVerifiedComparison >= 10, 'Should seed >= 10 verified comparison brokers');
  assert.ok(stats.json.legalEntitiesVerified >= 25, 'Should seed >= 25 verified legal entities');
  assert.ok(stats.json.evidenceRecordsVerified >= 20, 'Should seed >= 20 verified evidence records');
});

test('2. Jurisdiction-aware discovery enforces US CFD restrictions & UK entity mapping', async () => {
  const usCfd = await reqJson('/api/public/brokers?country=US&product=cfds');
  assert.equal(usCfd.status, 200);
  assert.equal(usCfd.json.total, 0, 'US retail OTC CFD discovery must return 0 verified brokers');

  const ukCfd = await reqJson('/api/public/brokers?country=GB&product=cfds');
  assert.equal(ukCfd.status, 200);
  assert.ok(ukCfd.json.total >= 5, 'UK retail CFD discovery should return verified FCA brokers');
  const igUk = ukCfd.json.brokers.find((b: any) => b.slug === 'ig');
  assert.ok(igUk, 'IG should appear for UK CFDs');
  assert.equal(igUk.jurisdictionContext.regulator, 'FCA');
  assert.equal(igUk.referral.commercialEligible, false);
  assert.equal(igUk.referral.referralCode, null);

  // Saxo AU restriction transparency
  const saxoProfile = await reqJson('/api/public/brokers/saxo?country=AU');
  assert.equal(saxoProfile.status, 200);
  const auRow = saxoProfile.json.eligibility.find((e: any) => e.iso2 === 'AU');
  assert.ok(auRow);
  assert.equal(auRow.eligibility_status, 'restricted');

  // IC Markets, Tickmill & Blueberry Markets verification
  const icm = await reqJson('/api/public/brokers/ic-markets?country=AU');
  assert.equal(icm.status, 200);
  assert.equal(icm.json.broker.official_website, 'https://ic.com/?camp=26058');
  assert.equal(icm.json.entities.length, 5);
  assert.equal(icm.json.eligibility.find((e: any) => e.iso2 === 'AU')?.eligibility_status, 'verified_available');
  assert.equal(icm.json.eligibility.find((e: any) => e.iso2 === 'GB')?.eligibility_status, 'restricted');

  const tickmill = await reqJson('/api/public/brokers/tickmill?country=GB');
  assert.equal(tickmill.status, 200);
  assert.equal(tickmill.json.broker.official_website, 'https://www.tickmill.com');

  const bbm = await reqJson('/api/public/brokers/blueberry-markets?country=AU');
  assert.equal(bbm.status, 200);
  assert.equal(bbm.json.broker.official_website, 'https://portal.blueberrymarkets.com/rc/6gklvo990h');
  assert.equal(bbm.json.entities.length, 3);
  assert.equal(bbm.json.eligibility.find((e: any) => e.iso2 === 'AU')?.eligibility_status, 'verified_available');
  assert.equal(bbm.json.eligibility.find((e: any) => e.iso2 === 'US')?.eligibility_status, 'restricted');

  // Verify all 58 newly compiled brokers are present (75 total published brokers)
  const expectedNewSlugs = [
    'fp-markets', 'capital-com', 'fusion-markets', 'blackbull-markets', 'cfi',
    'avatrade', 'xm', 'eightcap', 'tmgm', 'hfm',
    'multibank-group', 'axi', 'iforex', 'adss', 'ebc-financial-group',
    'fxpro', 'atfx', 'focus-markets', 'fxcm', 'vt-markets',
    'etoro', 'ironfx', 'fbs', 'acy-securities', 'trading-com',
    'fxview', 'trade-nation', 'go-markets', 'markets-com', 'orbex',
    'justmarkets', 'deriv', 'fxprimus', 'libertex', 'startrader',
    'vantage-fx', 'fxtm', 'exness', 'exinity', 'robomarkets',
    'moneta-markets', 'topfx', 'activtrades', 'dukascopy', 'easymarkets',
    'triomarkets', 'pfd-nz', 'squared-financial', 'city-index', 'windsor-brokers',
    'admirals', 'noor-cm', 'ec-markets', 'deltastock', 'thinkmarkets',
    'amana-capital', 'tradeview-forex', 'forex-com',
  ];
  // Verify all 45 newly examined brokers (Batches 4-6) are present alongside the prior 75 (120 total)
  const expectedBatch4To6Slugs = [
    'ifc-markets', 'primexbt', 'bullwaves', 'anzo-capital', 'fxcc',
    'tradequo', 'tio-markets', 'iux', 'pu-prime', 'nordfx',
    'smartfx', 'elev8', 't4trade', 'dna-markets', 'fxgt',
    'modmount', 'weltrade', 'fxnovus', 'accuindex', 'headway',
    'versustrade', 'legacy-fx', 'fintana', 'savexa', 'mtrading',
    'finansero', 'simplefx', 'fxgrow', 'nsfx', 'juno-markets',
    'litefinance', 'forex4you', 'forex-club', 'alpari-international', 'fxdd',
    'intertrader', 'xtrade', 'captrader', 'kerfordfx', 'arab-financial-brokers',
    'finotec', 'paxforex', 'bdswiss', 'alvexo', 'gkfx',
  ];
  const excludedSet = new Set(EXCLUDED_PUBLIC_BROKER_SLUGS);
  const allBrokersRes = await reqJson('/api/public/brokers');
  assert.equal(allBrokersRes.status, 200);
  const presentSlugs = new Set(allBrokersRes.json.brokers.map((b: any) => b.slug));
  for (const slug of [...expectedNewSlugs, ...expectedBatch4To6Slugs]) {
    if (excludedSet.has(slug)) {
      assert.ok(!presentSlugs.has(slug), `Excluded broker '${slug}' must NOT appear in public directory`);
    } else {
      assert.ok(presentSlugs.has(slug), `Expected clean broker '${slug}' to be published`);
    }
  }
  assert.equal(allBrokersRes.json.total, 94, 'Published non-candidate brokers should be 94 (119 minus 25 excluded)');
  const allWithCandidatesRes = await reqJson('/api/public/brokers?includeCandidates=true');
  assert.equal(allWithCandidatesRes.status, 200);
  assert.equal(allWithCandidatesRes.json.total, 95, 'Total published brokers including candidates should be 95 (120 minus 25 excluded)');
  const allWithCandSlugs = new Set(allWithCandidatesRes.json.brokers.map((b: any) => b.slug));
  for (const slug of EXCLUDED_PUBLIC_BROKER_SLUGS) {
    assert.ok(!allWithCandSlugs.has(slug), `Excluded broker '${slug}' must NOT appear even with includeCandidates=true`);
  }

  // Verify every published broker has a real locally hosted icon asset in public/broker-logos
  for (const b of allWithCandidatesRes.json.brokers) {
    const logoPath = BROKER_LOGO_MAP[b.slug];
    assert.ok(logoPath, `Published broker '${b.slug}' must have an entry in BROKER_LOGO_MAP`);
    const diskPath = path.resolve(process.cwd(), 'public', logoPath.replace(/^\//, ''));
    assert.ok(fs.existsSync(diskPath), `Logo file must exist on disk for '${b.slug}': ${diskPath}`);
    assert.ok(fs.statSync(diskPath).size > 150, `Logo file for '${b.slug}' must be a valid non-empty image`);
  }

  // Spot-check clean brokers that remain published
  const exness = await reqJson('/api/public/brokers/exness?country=GB');
  assert.equal(exness.status, 200);
  assert.equal(exness.json.eligibility.find((e: any) => e.iso2 === 'GB')?.eligibility_status, 'restricted');
  assert.equal(exness.json.eligibility.find((e: any) => e.iso2 === 'KE')?.eligibility_status, 'verified_available');

  const usFx = await reqJson('/api/public/brokers?country=US&product=forex');
  assert.equal(usFx.status, 200);
  const usFxSlugs = new Set(usFx.json.brokers.map((b: any) => b.slug));
  assert.ok(usFxSlugs.has('forex-com'), 'Forex.com should be verified available for US retail spot FX');
  assert.ok(usFxSlugs.has('trading-com'), 'Trading.com should be verified available for US retail spot FX');

  const captrader = await reqJson('/api/public/brokers/captrader?country=DE');
  assert.equal(captrader.status, 200);
  assert.equal(captrader.json.eligibility.find((e: any) => e.iso2 === 'DE')?.eligibility_status, 'verified_available');
  const captraderIe = captrader.json.entities.find((e: any) => e.iso2 === 'IE');
  assert.equal(captraderIe?.licence_number, 'C423427');

  // Verify excluded brokers return 404 on direct profile URLs and never leak into search, compare, or jurisdiction pages
  for (const excludedSlug of ['bdswiss', 'alvexo', 'fxdd', 'fxnovus', 'gkfx', 'savexa', 'paxforex', 'finotec', 'vt-markets', 'squared-financial', 'orbex', 'ifc-markets', 'juno-markets', 'kerfordfx']) {
    const profileRes = await reqJson(`/api/public/brokers/${excludedSlug}`);
    assert.equal(profileRes.status, 404, `Excluded broker '${excludedSlug}' must return 404 publicly`);
  }

  const searchBd = await reqJson('/api/public/search?q=BDSwiss');
  assert.equal(searchBd.status, 200);
  assert.equal(searchBd.json.brokers.length, 0, 'Excluded broker BDSwiss must not appear in public search');
  assert.equal(searchBd.json.legalEntities.length, 0, 'Excluded broker legal entities must not appear in public search');

  const ukJurisdiction = await reqJson('/api/public/jurisdictions/united-kingdom');
  assert.equal(ukJurisdiction.status, 200);
  assert.ok(
    ukJurisdiction.json.brokers.every((b: any) => !excludedSet.has(b.broker_slug)),
    'Jurisdiction broker list must exclude all archived brokers'
  );
  assert.ok(
    ukJurisdiction.json.evidence.every((ev: any) => !ev.broker_slug || !excludedSet.has(ev.broker_slug)),
    'Jurisdiction evidence list must exclude all archived broker records'
  );
});

test('3. Comparison engine, global search, SEO sitemap, robots.txt, and contact form', async () => {
  const cmp = await reqJson('/api/public/compare?brokers=ig,pepperstone,oanda&country=GB');
  assert.equal(cmp.status, 200);
  assert.equal(cmp.json.brokers.length, 3);
  assert.ok(cmp.json.brokers.every((b: any) => b.entityContext.eligibilityStatus === 'verified_available'));

  const search = await reqJson('/api/public/search?q=FCA');
  assert.equal(search.status, 200);
  assert.ok(search.json.regulators.length >= 1);

  const sitemap = await reqJson('/sitemap.xml');
  assert.equal(sitemap.status, 200);
  assert.ok(sitemap.text.includes('/brokers/ig'));
  assert.ok(!sitemap.text.includes('/admin'), 'Sitemap must never include /admin');
  assert.ok(!sitemap.text.includes('/brokers/xp-investimentos'), 'Sitemap must exclude research_candidate brokers');
  for (const slug of EXCLUDED_PUBLIC_BROKER_SLUGS) {
    assert.ok(!sitemap.text.includes(`/brokers/${slug}<`), `Sitemap must exclude archived broker '${slug}'`);
  }

  const cmpExcluded = await reqJson('/api/public/compare?brokers=ig,bdswiss,fxnovus&country=GB');
  assert.equal(cmpExcluded.status, 200);
  assert.equal(cmpExcluded.json.brokers.length, 1, 'Comparison engine must silently omit excluded brokers');
  assert.equal(cmpExcluded.json.brokers[0].slug, 'ig');

  const robots = await reqJson('/robots.txt');
  assert.equal(robots.status, 200);
  assert.ok(robots.text.includes('Disallow: /admin'));
  assert.ok(robots.text.includes('Disallow: /api/referrals/go/'));

  const badContact = await reqJson('/api/public/contact', {
    method: 'POST',
    body: { name: 'A', email: 'not-an-email', subject: 'Hi', message: 'short' },
  });
  assert.equal(badContact.status, 400);

  const okContact = await reqJson('/api/public/contact', {
    method: 'POST',
    body: {
      name: 'Compliance Analyst',
      email: 'analyst@example.com',
      subject: 'Register Verification Update',
      country_code: 'GB',
      message: 'Submitting official FCA register verification URL for review.',
    },
  });
  assert.equal(okContact.status, 201);
  assert.equal(okContact.json.status, 'received');
});

test('4. Admin authentication, first-run bootstrap lock, login, and RBAC enforcement', async () => {
  const unauth = await reqJson('/api/admin/overview');
  assert.equal(unauth.status, 401);

  const statusBefore = await reqJson('/api/admin/auth/status');
  assert.equal(statusBefore.json.requiresSetup, true);

  const boot = await reqJson('/api/admin/auth/bootstrap', {
    method: 'POST',
    body: {
      email: 'founder@topquest.co.uk',
      displayName: 'Primary Super Admin',
      password: 'Ymg-Strong-Test-Password-2026!',
    },
  });
  assert.equal(boot.status, 201);
  assert.ok(boot.json.token);
  assert.equal(boot.json.user.role, 'super_admin');
  superAdminToken = boot.json.token;

  // Second bootstrap must fail permanently with 409
  const secondBoot = await reqJson('/api/admin/auth/bootstrap', {
    method: 'POST',
    body: {
      email: 'attacker@example.com',
      displayName: 'Attacker',
      password: 'Another-Password-1234!',
    },
  });
  assert.equal(secondBoot.status, 409);

  // Bad password rejected
  const badLogin = await reqJson('/api/admin/auth/login', {
    method: 'POST',
    body: { email: 'founder@topquest.co.uk', password: 'wrong-password' },
  });
  assert.equal(badLogin.status, 401);

  // Create commercial role user & verify RBAC restrictions
  const createUser = await reqJson('/api/admin/users', {
    method: 'POST',
    token: superAdminToken,
    body: {
      email: 'commercial@topquest.co.uk',
      displayName: 'Commercial Manager',
      role: 'commercial',
      password: 'Commercial-Test-Password-2026!',
    },
  });
  assert.equal(createUser.status, 201);

  const comLogin = await reqJson('/api/admin/auth/login', {
    method: 'POST',
    body: { email: 'commercial@topquest.co.uk', password: 'Commercial-Test-Password-2026!' },
  });
  assert.equal(comLogin.status, 200);
  commercialToken = comLogin.json.token;

  // Commercial role CANNOT toggle global switch or create admin users
  const forbiddenGlobal = await reqJson('/api/admin/activation/toggle', {
    method: 'POST',
    token: commercialToken,
    body: { level: 'global', targetId: 'platform', enabled: true },
  });
  assert.equal(forbiddenGlobal.status, 403);

  const forbiddenUsers = await reqJson('/api/admin/users', {
    token: commercialToken,
  });
  assert.equal(forbiddenUsers.status, 403);
});

test('5. Broker admission validation, jurisdiction dry-run duplicate import, and CSV/JSON exports', async () => {
  const created = await reqJson('/api/admin/brokers', {
    method: 'POST',
    token: superAdminToken,
    body: {
      name: 'Nordic Regional Brokerage',
      brand_monogram: 'NR',
      headquarters: 'Stockholm, Sweden',
      official_website: 'https://nordic-broker.example.com',
      overview: 'Independent regional brokerage candidate awaiting official register verification.',
      admission_status: 'research_candidate',
      publication_status: 'draft',
    },
  });
  assert.equal(created.status, 201);

  // Promoting without verified entity/evidence must fail with 400
  const invalidPromote = await reqJson(`/api/admin/brokers/${created.json.id}`, {
    method: 'PATCH',
    token: superAdminToken,
    body: { admission_status: 'verified_comparison' },
  });
  assert.equal(invalidPromote.status, 400);

  // Jurisdiction import dry-run detects existing GB duplicate and allows new PT
  const dryRun = await reqJson('/api/admin/import/jurisdictions', {
    method: 'POST',
    token: superAdminToken,
    body: {
      dryRun: true,
      records: [
        {
          name: 'United Kingdom',
          official_name: 'United Kingdom',
          iso2: 'GB',
          iso3: 'GBR',
          region: 'Northern Europe',
          continent: 'Europe',
          local_currency: 'GBP',
        },
        {
          name: 'Portugal',
          official_name: 'Portuguese Republic',
          iso2: 'PT',
          iso3: 'PRT',
          region: 'Southern Europe',
          continent: 'Europe',
          local_currency: 'EUR',
        },
      ],
    },
  });
  assert.equal(dryRun.status, 200);
  assert.equal(dryRun.json.insertable, 1);

  const commitImport = await reqJson('/api/admin/import/jurisdictions', {
    method: 'POST',
    token: superAdminToken,
    body: {
      dryRun: false,
      records: [
        {
          name: 'United Kingdom',
          official_name: 'United Kingdom',
          iso2: 'GB',
          iso3: 'GBR',
          region: 'Northern Europe',
          continent: 'Europe',
          local_currency: 'GBP',
        },
        {
          name: 'Portugal',
          official_name: 'Portuguese Republic',
          iso2: 'PT',
          iso3: 'PRT',
          region: 'Southern Europe',
          continent: 'Europe',
          local_currency: 'EUR',
        },
      ],
    },
  });
  assert.equal(commitImport.status, 201);
  assert.equal(commitImport.json.inserted, 1);
  assert.equal(commitImport.json.skippedDuplicates, 1);

  // Exports
  const csvExport = await reqJson('/api/admin/export/brokers?format=csv', { token: superAdminToken });
  assert.equal(csvExport.status, 200);
  assert.ok(csvExport.text.includes('slug,name'));

  const jsonExport = await reqJson('/api/admin/export/jurisdictions?format=json', { token: superAdminToken });
  assert.equal(jsonExport.status, 200);
  assert.ok(jsonExport.json.count >= 21);
});

test('6. Simplified owner-controlled commercial referral activation, safeguards, and kill switch', async () => {
  // Disabled by default: direct redirect call returns 403 and does not leak destination URL
  const blockedDefault = await reqJson('/api/referrals/go/pp-uk-fx-research', { redirect: 'manual' });
  assert.equal(blockedDefault.status, 403);
  assert.equal(blockedDefault.json.commercialEligible, false);
  assert.ok(!blockedDefault.text.includes('pepperstone.com'), 'Disabled endpoint must never leak destination URL');

  // Inspect seeded Pepperstone UK referral link in admin affiliates
  const aff = await reqJson('/api/admin/affiliates', { token: superAdminToken });
  assert.equal(aff.status, 200);
  const ppLink = aff.json.links.find((l: any) => l.referral_code === 'pp-uk-fx-research');
  assert.ok(ppLink, 'Seeded Pepperstone UK research referral link should exist');
  assert.equal(ppLink.gateEvaluation.allowed, false);

  // Commercial role cannot grant compliance_approved on legacy endpoint
  const comApproveAttempt = await reqJson(`/api/admin/referral-links/${ppLink.id}`, {
    method: 'PATCH',
    token: commercialToken,
    body: { compliance_approved: true },
  });
  assert.equal(comApproveAttempt.status, 403);

  // Under the simplified owner-controlled model, enabling a link directly activates it
  // WITHOUT needing global platform switch or 9 separate internal toggles
  await reqJson('/api/admin/activation/toggle', {
    method: 'POST',
    token: superAdminToken,
    body: { level: 'referral_link', targetId: ppLink.id, enabled: true },
  });

  // Public API immediately exposes safe referral code + mandatory disclosure & risk warning for permitted country (GB)
  const pubLive = await reqJson('/api/public/brokers/pepperstone?country=GB');
  assert.equal(pubLive.json.referral.commercialEligible, true);
  assert.equal(pubLive.json.referral.referralCode, 'pp-uk-fx-research');
  assert.ok(pubLive.json.referral.disclosure.length > 20);
  assert.ok(pubLive.json.referral.riskWarning.length > 20);

  // Restricted jurisdiction safeguard: jurisdictions marked restricted (e.g. India / IN) must NOT expose commercial referrals
  const pubRestrictedIn = await reqJson('/api/public/brokers/pepperstone?country=IN');
  assert.equal(pubRestrictedIn.json.referral.commercialEligible, false);
  assert.equal(pubRestrictedIn.json.referral.referralCode, null);

  // Redirect returns 302 to verified destination and logs aggregate click
  const liveRedirect = await reqJson('/api/referrals/go/pp-uk-fx-research', { redirect: 'manual' });
  assert.equal(liveRedirect.status, 302);
  assert.equal(liveRedirect.headers.get('location'), 'https://pepperstone.com/en-gb/');

  const clickCount = (dbInstance.prepare('SELECT COUNT(*) as c FROM referral_clicks').get() as { c: number }).c;
  assert.equal(clickCount, 1);

  // Suspended agreement blocks redirect immediately even if link_enabled=1
  await reqJson(`/api/admin/affiliates/${ppLink.programme_id}`, {
    method: 'PATCH',
    token: superAdminToken,
    body: { agreement_status: 'suspended' },
  });
  const blockedSuspended = await reqJson('/api/referrals/go/pp-uk-fx-research', { redirect: 'manual' });
  assert.equal(blockedSuspended.status, 403);

  // Restore agreement_status to active, then verify Instant Global Kill Switch revokes redirect immediately
  await reqJson(`/api/admin/affiliates/${ppLink.programme_id}`, {
    method: 'PATCH',
    token: superAdminToken,
    body: { agreement_status: 'active' },
  });
  const kill = await reqJson('/api/admin/activation/kill-switch', {
    method: 'POST',
    token: superAdminToken,
  });
  assert.equal(kill.status, 200);

  const afterKill = await reqJson('/api/referrals/go/pp-uk-fx-research', { redirect: 'manual' });
  assert.equal(afterKill.status, 403);

  const pubAfterKill = await reqJson('/api/public/brokers/pepperstone?country=GB');
  assert.equal(pubAfterKill.json.referral.commercialEligible, false);
  assert.equal(pubAfterKill.json.referral.referralCode, null);
});

test('7. Visitor location detection resolves default jurisdiction via edge header, regional peer, timezone, and locale', async () => {
  // Exact match via Google App Engine / Cloud Run edge header
  const ngEdge = await reqJson('/api/public/detect-jurisdiction', {
    headers: { 'x-appengine-country': 'NG' },
  });
  assert.equal(ngEdge.status, 200);
  assert.equal(ngEdge.headers.get('cache-control'), 'no-store, private');
  assert.equal(ngEdge.json.iso2, 'NG');
  assert.equal(ngEdge.json.detectedCountry, 'NG');
  assert.equal(ngEdge.json.matchType, 'exact');
  assert.equal(ngEdge.json.source, 'edge_header');

  // Regional regulatory mapping for EU country without dedicated YMG profile (France -> Cyprus EU/MiFID II)
  const frEdge = await reqJson('/api/public/detect-jurisdiction', {
    headers: { 'cf-ipcountry': 'FR' },
  });
  assert.equal(frEdge.status, 200);
  assert.equal(frEdge.json.iso2, 'CY');
  assert.equal(frEdge.json.detectedCountry, 'FR');
  assert.equal(frEdge.json.matchType, 'regional');
  assert.equal(frEdge.json.source, 'edge_header');

  // Client timezone fallback (loopback IP)
  const auTz = await reqJson('/api/public/detect-jurisdiction?tz=Australia/Sydney');
  assert.equal(auTz.status, 200);
  assert.equal(auTz.json.iso2, 'AU');
  assert.equal(auTz.json.source, 'timezone');

  // Browser locale region fallback
  const usLang = await reqJson('/api/public/detect-jurisdiction?lang=en-US');
  assert.equal(usLang.status, 200);
  assert.equal(usLang.json.iso2, 'US');
  assert.equal(usLang.json.source, 'locale');

  // Safe default fallback when no location signal is present
  const fallback = await reqJson('/api/public/detect-jurisdiction', {
    headers: { 'x-appengine-country': 'ZZ' },
  });
  assert.equal(fallback.status, 200);
  assert.equal(fallback.json.iso2, 'GB');
  assert.equal(fallback.json.source, 'default');
});


test('Express education API: legacy topic grouping and canonical CMS writes match the Worker', async () => {
  const expectedCounts = { 'Regulation & Safety': 1, 'Product Mechanics': 2, 'Risk Management': 1, 'Trading Costs': 1, 'Platform Literacy': 0, 'Trader Protection': 3 };
  for (const [category, count] of Object.entries(expectedCounts)) {
    const filter = '/api/public/education?category=' + encodeURIComponent(category);
    const result = await reqJson(filter);
    assert.equal(result.status, 200);
    assert.equal(result.json.articles.length, count, category);
    assert.ok(result.json.articles.every((a: any) => a.category === category));
    const guide = await reqJson(filter + '&type=guide');
    assert.deepEqual(guide.json.articles, result.json.articles.filter((a: any) => a.content_type === 'guide'));
  }
  const legacy = await reqJson('/api/public/education?category=Consumer%20Protection');
  assert.equal(legacy.json.articles.length, 3);
  const search = await reqJson('/api/public/search?q=Product%20Mechanics');
  assert.equal(search.json.articles.length, 2);
  const input = { title: 'Express topic test', category: 'Regulatory Awareness', summary: 'An educational sample for tests.', body_markdown: 'Content to test category normalisation.', publication_status: 'draft' };
  const create = (body: object) => reqJson('/api/admin/education', { method: 'POST', token: superAdminToken, body });
  assert.equal((await create({ ...input, category: 'Unsupported topic' })).status, 400);
  const created = await create(input);
  assert.equal(created.status, 201);
  const { id, slug } = created.json;
  const row = () => dbInstance.prepare('SELECT * FROM education_articles WHERE id=?').get(id) as Record<string, unknown>;
  const patch = (category: string) => reqJson('/api/admin/education/' + id, { method: 'PATCH', token: superAdminToken, body: {category} });
  try {
    const before = row();
    assert.equal(before.category, 'Regulation & Safety');
    assert.equal((await patch('Unsupported topic')).status, 400);
    assert.deepEqual(row(), before);
    assert.equal((await patch('Platform Literacy')).status, 200);
    const after = row();
    assert.equal(after.category, 'Platform Literacy');
    assert.deepEqual({ ...after, category: before.category, updated_at: before.updated_at }, before);
    assert.equal((await reqJson('/api/public/education/' + slug)).status, 404);
    const platform = await reqJson('/api/public/education?category=Platform%20Literacy');
    assert.equal(platform.json.articles.length, 0);
  } finally {
    dbInstance.prepare('DELETE FROM education_articles WHERE id=?').run(id);
    dbInstance.prepare("DELETE FROM audit_logs WHERE target_type='education_articles' AND target_id=?").run(String(id));
  }
});
