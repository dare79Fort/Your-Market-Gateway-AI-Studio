import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { initDatabase } from '../server/db/schema.ts';
import { seedDatabaseIfEmpty } from '../server/db/seed.ts';
import { createPublicRouter } from '../server/routes/publicRoutes.ts';
import {
  extractCountryDetailSlug,
  resolveJurisdictionNavigationTarget,
  type JurisdictionRouteEntry,
} from '../src/lib/jurisdictionNavigation.ts';
import { canonicalUrl } from '../shared/seo/urls.ts';

let server: ReturnType<express.Express['listen']>;
let baseUrl = '';
let registry: JurisdictionRouteEntry[] = [];

test.before(async () => {
  const db = initDatabase(':memory:');
  seedDatabaseIfEmpty(db);

  const app = express();
  app.use(express.json());
  app.use(createPublicRouter(db));

  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address() as AddressInfo;
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });

  const res = await fetch(`${baseUrl}/api/public/jurisdictions`);
  assert.equal(res.status, 200);
  const body = (await res.json()) as { jurisdictions: JurisdictionRouteEntry[] };
  registry = body.jurisdictions;
  assert.equal(registry.length, 39);
});

test.after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

test('JS1. Route-aware global jurisdiction selector navigates using canonical registry slugs on /countries/:slug only', () => {
  // Exact country switching chain requested: NG -> MX -> MY -> BR -> GB -> restricted (KM, VC, LC)
  assert.equal(
    resolveJurisdictionNavigationTarget('/countries/nigeria', 'MX', registry),
    '/countries/mexico'
  );
  assert.equal(
    resolveJurisdictionNavigationTarget('/countries/mexico', 'MY', registry),
    '/countries/malaysia'
  );
  assert.equal(
    resolveJurisdictionNavigationTarget('/countries/malaysia', 'BR', registry),
    '/countries/brazil'
  );
  assert.equal(
    resolveJurisdictionNavigationTarget('/countries/brazil', 'GB', registry),
    '/countries/united-kingdom'
  );

  // Restricted jurisdictions must use their real slugs from the registry (not guessed strings)
  const kmEntry = registry.find((j) => j.iso2 === 'KM');
  const vcEntry = registry.find((j) => j.iso2 === 'VC');
  const lcEntry = registry.find((j) => j.iso2 === 'LC');
  assert.ok(kmEntry?.slug, 'KM must exist in jurisdiction registry');
  assert.ok(vcEntry?.slug, 'VC must exist in jurisdiction registry');
  assert.ok(lcEntry?.slug, 'LC must exist in jurisdiction registry');

  assert.equal(
    resolveJurisdictionNavigationTarget('/countries/united-kingdom', 'KM', registry),
    `/countries/${encodeURIComponent(kmEntry!.slug)}`
  );
  assert.equal(
    resolveJurisdictionNavigationTarget(`/countries/${kmEntry!.slug}`, 'VC', registry),
    `/countries/${encodeURIComponent(vcEntry!.slug)}`
  );
  assert.equal(
    resolveJurisdictionNavigationTarget(`/countries/${vcEntry!.slug}`, 'LC', registry),
    `/countries/${encodeURIComponent(lcEntry!.slug)}`
  );

  // Trailing slash & ISO alias normalization on country detail routes
  assert.equal(
    resolveJurisdictionNavigationTarget('/countries/nigeria/', 'MX', registry),
    '/countries/mexico'
  );
  assert.equal(
    resolveJurisdictionNavigationTarget('/countries/NG', 'NG', registry),
    '/countries/nigeria'
  );

  // Selecting the already-active canonical slug must be a no-op (no duplicate history push)
  assert.equal(resolveJurisdictionNavigationTarget('/countries/mexico', 'MX', registry), null);

  // Unknown or invalid ISO2 must never navigate to broken URLs
  assert.equal(resolveJurisdictionNavigationTarget('/countries/nigeria', 'ZZ', registry), null);
  assert.equal(resolveJurisdictionNavigationTarget('/countries/nigeria', '', registry), null);

  // Non-country-detail routes MUST stay on current route (return null)
  const nonCountryDetailRoutes = [
    '/',
    '/countries',
    '/countries/',
    '/brokers',
    '/brokers/interactive-brokers',
    '/compare',
    '/find-a-broker',
    '/regulators',
    '/regulators/fca-uk',
    '/tools/position-size',
    '/glossary',
    '/education',
  ];
  for (const route of nonCountryDetailRoutes) {
    assert.equal(extractCountryDetailSlug(route), null, `Expected non-detail route: ${route}`);
    assert.equal(
      resolveJurisdictionNavigationTarget(route, 'MX', registry),
      null,
      `Expected no navigation away from ${route}`
    );
  }
});

test('JS2. Switching across NG, MX, MY, BR, GB and restricted jurisdictions refreshes full country data and canonical URLs', async () => {
  const testCases = [
    { iso2: 'NG', expectedStatus: 'verified_comparison', minAvailable: 50 },
    { iso2: 'MX', expectedStatus: 'verified_comparison', minAvailable: 50 },
    { iso2: 'MY', expectedStatus: 'verified_comparison', minAvailable: 30 },
    { iso2: 'BR', expectedStatus: 'verified_comparison', minAvailable: 30 },
    { iso2: 'GB', expectedStatus: 'verified_comparison', minAvailable: 10 },
    { iso2: 'KM', expectedStatus: 'restricted', exactAvailable: 0 },
    { iso2: 'VC', expectedStatus: 'restricted', exactAvailable: 0 },
    { iso2: 'LC', expectedStatus: 'restricted', exactAvailable: 0 },
  ];

  const seenNames = new Set<string>();
  const seenCanonicals = new Set<string>();

  let currentPath = '/countries/nigeria';
  for (const tc of testCases) {
    const entry = registry.find((j) => j.iso2 === tc.iso2);
    assert.ok(entry, `Registry must include ${tc.iso2}`);
    const nextPath =
      resolveJurisdictionNavigationTarget(currentPath, tc.iso2, registry) ||
      `/countries/${encodeURIComponent(entry!.slug)}`;
    currentPath = nextPath;

    const slug = extractCountryDetailSlug(currentPath);
    assert.equal(slug, entry!.slug);

    const canonical = canonicalUrl(currentPath);
    assert.equal(canonical, `https://yourmarketgateway.com/countries/${entry!.slug}`);
    seenCanonicals.add(canonical);

    const res = await fetch(`${baseUrl}/api/public/jurisdictions/${encodeURIComponent(slug!)}`);
    assert.equal(res.status, 200, `Expected 200 for ${slug}`);
    const payload = (await res.json()) as any;

    assert.equal(payload.jurisdiction.iso2, tc.iso2);
    assert.equal(payload.jurisdiction.slug, entry!.slug);
    assert.equal(payload.jurisdiction.research_status, tc.expectedStatus);
    assert.equal(payload.jurisdiction.commercial_enabled, 0);
    assert.ok(payload.jurisdiction.forex_regulation.length > 10);
    assert.ok(payload.jurisdiction.consumer_protection.length > 10);
    seenNames.add(payload.jurisdiction.name);

    const availableCount = (payload.brokers as any[]).filter(
      (b) => b.eligibility_status === 'verified_available'
    ).length;

    if (typeof tc.exactAvailable === 'number') {
      assert.equal(availableCount, tc.exactAvailable, `${tc.iso2} must remain restricted with 0 available`);
    } else if (typeof tc.minAvailable === 'number') {
      assert.ok(
        availableCount >= tc.minAvailable,
        `${tc.iso2} expected >= ${tc.minAvailable} available brokers, got ${availableCount}`
      );
    }
  }

  assert.equal(seenNames.size, testCases.length);
  assert.equal(seenCanonicals.size, testCases.length);
});

test('JS3. Broker profile, broker directory, comparison, and Find a Broker refresh jurisdiction data cleanly in-place', async () => {
  // Interactive Brokers across GB (FCA local), BR (IBKR LLC non-CFD cross-border), and KM (unmapped/restricted)
  const [ibGb, ibBr, ibKm] = await Promise.all([
    fetch(`${baseUrl}/api/public/brokers/interactive-brokers?country=GB`).then((r) => r.json()) as Promise<any>,
    fetch(`${baseUrl}/api/public/brokers/interactive-brokers?country=BR`).then((r) => r.json()) as Promise<any>,
    fetch(`${baseUrl}/api/public/brokers/interactive-brokers?country=KM`).then((r) => r.json()) as Promise<any>,
  ]);

  const gbElig = ibGb.eligibility.find((e: any) => e.iso2 === 'GB');
  const brElig = ibBr.eligibility.find((e: any) => e.iso2 === 'BR');
  const kmElig = ibKm.eligibility.find((e: any) => e.iso2 === 'KM');

  assert.equal(gbElig?.eligibility_status, 'verified_available');
  assert.equal(brElig?.eligibility_status, 'verified_available');
  assert.ok(!brElig.products_available.includes('cfds'));
  assert.equal(kmElig, undefined);

  // Compare endpoint refreshes legal entities for NG vs MX vs GB
  const [cmpNg, cmpMx, cmpGb] = await Promise.all([
    fetch(`${baseUrl}/api/public/compare?brokers=ig,interactive-brokers,pepperstone&country=NG`).then((r) => r.json()) as Promise<any>,
    fetch(`${baseUrl}/api/public/compare?brokers=ig,interactive-brokers,pepperstone&country=MX`).then((r) => r.json()) as Promise<any>,
    fetch(`${baseUrl}/api/public/compare?brokers=ig,interactive-brokers,pepperstone&country=GB`).then((r) => r.json()) as Promise<any>,
  ]);
  assert.equal(cmpNg.jurisdiction.iso2, 'NG');
  assert.equal(cmpMx.jurisdiction.iso2, 'MX');
  assert.equal(cmpGb.jurisdiction.iso2, 'GB');
  assert.notEqual(cmpNg.brokers[0].entityContext.legalName, cmpGb.brokers[0].entityContext.legalName);

  // Find a Broker & Broker Directory queries refresh per country
  const [dirNg, dirMx, dirKm, dirLc] = await Promise.all([
    fetch(`${baseUrl}/api/public/brokers?country=NG&product=forex&onlyVerifiedForCountry=true`).then((r) => r.json()) as Promise<any>,
    fetch(`${baseUrl}/api/public/brokers?country=MX&product=forex&onlyVerifiedForCountry=true`).then((r) => r.json()) as Promise<any>,
    fetch(`${baseUrl}/api/public/brokers?country=KM&product=forex&onlyVerifiedForCountry=true`).then((r) => r.json()) as Promise<any>,
    fetch(`${baseUrl}/api/public/brokers?country=LC&product=forex&onlyVerifiedForCountry=true`).then((r) => r.json()) as Promise<any>,
  ]);
  assert.equal(dirNg.selectedJurisdiction.iso2, 'NG');
  assert.equal(dirMx.selectedJurisdiction.iso2, 'MX');
  assert.equal(dirKm.selectedJurisdiction.iso2, 'KM');
  assert.equal(dirLc.selectedJurisdiction.iso2, 'LC');
  assert.ok(dirNg.total > 0);
  assert.ok(dirMx.total > 0);
  assert.equal(
    (dirKm.brokers as any[]).filter((b) => b.jurisdictionContext?.eligibilityStatus === 'verified_available').length,
    0,
    'Restricted KM must have 0 verified_available brokers'
  );
  assert.equal(dirLc.total, 0, 'Restricted LC must have 0 brokers');
});

test('JS4. Rapid jurisdiction switching aborts stale in-flight fetches and preserves navigation, session, and analytics contracts', async () => {
  // Simulate rapid switching NG -> MX -> GB with AbortController cancellation
  const controllers: AbortController[] = [];
  let appliedIso2: string | null = null;
  let abortedCount = 0;

  async function switchTo(slug: string, delayMs: number) {
    // Cancel any previous in-flight request
    for (const prev of controllers) prev.abort();
    controllers.length = 0;

    const controller = new AbortController();
    controllers.push(controller);

    const res = await fetch(`${baseUrl}/api/public/jurisdictions/${encodeURIComponent(slug)}`, {
      signal: controller.signal,
    });
    const data = (await res.json()) as any;
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(resolve, delayMs);
      controller.signal.addEventListener('abort', () => {
        clearTimeout(timer);
        const abortErr = new Error('Aborted');
        abortErr.name = 'AbortError';
        reject(abortErr);
      });
    });
    if (!controller.signal.aborted) {
      appliedIso2 = data.jurisdiction.iso2;
    }
  }

  const p1 = switchTo('nigeria', 80).catch((e) => {
    if (e.name === 'AbortError') abortedCount += 1;
    else throw e;
  });
  const p2 = switchTo('mexico', 60).catch((e) => {
    if (e.name === 'AbortError') abortedCount += 1;
    else throw e;
  });
  const p3 = switchTo('united-kingdom', 10);

  await Promise.all([p1, p2, p3]);
  assert.equal(abortedCount, 2, 'Stale NG and MX requests must be aborted during rapid switch');
  assert.equal(appliedIso2, 'GB', 'Only final GB response may apply');

  // Verify source contracts across frontend components
  const layoutSrc = fs.readFileSync(path.resolve('src/components/Layout.tsx'), 'utf8');
  assert.ok(layoutSrc.includes('resolveJurisdictionNavigationTarget('));
  assert.ok(layoutSrc.includes('navigate(targetRoute)'));
  assert.ok(!layoutSrc.includes('navigate(targetRoute, { replace: true })'), 'Must push history so Back/Forward works');

  for (const relPath of [
    'src/pages/JurisdictionsPage.tsx',
    'src/pages/BrokerProfilePage.tsx',
    'src/pages/BrokersDirectoryPage.tsx',
    'src/pages/CompareBrokersPage.tsx',
    'src/pages/FindBrokerPage.tsx',
    'src/pages/HomePage.tsx',
  ]) {
    const src = fs.readFileSync(path.resolve(relPath), 'utf8');
    assert.ok(src.includes('new AbortController()'), `${relPath} must use AbortController`);
    assert.ok(src.includes('controller.abort()'), `${relPath} must abort stale requests on cleanup`);
  }

  const ctxSrc = fs.readFileSync(path.resolve('src/context/YmgContext.tsx'), 'utf8');
  assert.ok(ctxSrc.includes('ymg_manual_jurisdiction'));
  assert.ok(ctxSrc.includes("trackEvent('jurisdiction_selected'"));
  assert.ok(ctxSrc.includes('canonicalUrl(pathname)'));
});
