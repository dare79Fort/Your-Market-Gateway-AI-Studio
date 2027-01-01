import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { SafeArticleBody } from '../src/components/SafeArticleBody.tsx';
import { parseEducationInline, safeEducationHref } from '../shared/education/markdown.ts';
import worker from '../worker/index.ts';
import type { D1Database, D1PreparedStatement, WorkerEnv } from '../worker/db.ts';

// Faithfully mimics Cloudflare D1's async prepare/bind/first/all/run/batch API
// including D1's strict rejection of `undefined` bind parameters.
function createMockD1(sqlite: Database.Database): D1Database {
  function makeStmt(query: string, boundParams: unknown[] = []): D1PreparedStatement {
    return {
      bind(...values: unknown[]) {
        for (const v of values) {
          if (v === undefined) {
            throw new TypeError('D1_TYPE_ERROR: Type undefined not supported');
          }
        }
        return makeStmt(query, values);
      },
      async first<T = Record<string, unknown>>(colName?: string): Promise<T | null> {
        const row = sqlite.prepare(query).get(...boundParams) as Record<string, unknown> | undefined;
        if (!row) return null;
        if (colName) return (row[colName] as T) ?? null;
        return row as T;
      },
      async all<T = Record<string, unknown>>() {
        const results = sqlite.prepare(query).all(...boundParams) as T[];
        return { results, success: true };
      },
      async run() {
        const info = sqlite.prepare(query).run(...boundParams);
        return {
          success: true,
          meta: {
            changes: info.changes,
            last_row_id: Number(info.lastInsertRowid),
          },
        };
      },
    };
  }

  return {
    prepare(query: string) {
      return makeStmt(query);
    },
    async batch<T = unknown>(statements: D1PreparedStatement[]): Promise<T[]> {
      const out: T[] = [];
      for (const s of statements) {
        out.push((await s.run()) as T);
      }
      return out;
    },
  };
}

const mockAssets: NonNullable<WorkerEnv['ASSETS']> = {
  async fetch(input: RequestInfo | URL) {
    const reqUrl = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const { pathname } = new URL(reqUrl);
    if (pathname === '/broker-logos/ig.svg') {
      return new Response('<svg></svg>', {
        status: 200,
        headers: { 'Content-Type': 'image/svg+xml' },
      });
    }
    return new Response(fs.readFileSync(path.resolve(fs.existsSync('dist/index.html') ? 'dist/index.html' : 'index.html'), 'utf8'), {
      status: 200,
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    });
  },
};

let sqliteDb: Database.Database;
let workerEnv: WorkerEnv;

test.before(() => {
  sqliteDb = new Database(':memory:');
  sqliteDb.pragma('foreign_keys = ON');

  const schemaSql = fs.readFileSync(
    path.resolve(process.cwd(), 'cloudflare/d1/0001_schema.sql'),
    'utf8'
  );
  const seedSql = fs.readFileSync(
    path.resolve(process.cwd(), 'cloudflare/d1/0002_seed.sql'),
    'utf8'
  );

  // Verify generated D1 SQL contains no BEGIN/COMMIT statements (forbidden in wrangler d1 --file)
  assert.ok(!/^\s*(BEGIN|COMMIT)\b/im.test(schemaSql), '0001_schema.sql must not contain BEGIN/COMMIT');
  assert.ok(!/^\s*(BEGIN|COMMIT)\b/im.test(seedSql), '0002_seed.sql must not contain BEGIN/COMMIT');

  sqliteDb.exec(schemaSql);
  sqliteDb.exec(seedSql);

  workerEnv = {
    DB: createMockD1(sqliteDb),
    ASSETS: mockAssets,
    APP_URL: 'https://yourmarketgateway.com',
    YMG_SESSION_SECRET: 'test-cloudflare-worker-session-secret-64chars',
  };
});

test.after(() => {
  sqliteDb.close();
});

async function callWorker(
  urlPath: string,
  init: RequestInit = {},
  customEnv: WorkerEnv = workerEnv
) {
  const req = new Request(`https://yourmarketgateway.com${urlPath}`, init);
  const res = await worker.fetch(req, customEnv);
  const text = await res.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    // Non-JSON response
  }
  return { status: res.status, headers: res.headers, text, json };
}

test('W1. Graceful 503 JSON when D1 binding is missing + SPA asset routing never swallows /api/*', async () => {
  const unboundEnv: WorkerEnv = { ASSETS: mockAssets };

  const health = await callWorker('/api/health', {}, unboundEnv);
  assert.equal(health.status, 200);
  assert.equal(health.json.databaseBound, false);

  const missingDb = await callWorker('/api/public/jurisdictions', {}, unboundEnv);
  assert.equal(missingDb.status, 503);
  assert.ok((missingDb.headers.get('content-type') || '').includes('application/json'));
  assert.ok(typeof missingDb.json.error === 'string');

  // Unknown API route must return JSON 404 (never index.html)
  const unknownApi = await callWorker('/api/public/does-not-exist');
  assert.equal(unknownApi.status, 404);
  assert.ok((unknownApi.headers.get('content-type') || '').includes('application/json'));

  // Direct SPA routes and static assets serve from ASSETS with security headers
  const spaRoute = await callWorker('/brokers/ic-markets');
  assert.equal(spaRoute.status, 200);
  assert.ok((spaRoute.headers.get('content-type') || '').includes('text/html'));
  assert.equal(spaRoute.headers.get('x-content-type-options'), 'nosniff');

  const logoAsset = await callWorker('/broker-logos/ig.svg');
  assert.equal(logoAsset.status, 200);
  assert.ok((logoAsset.headers.get('content-type') || '').includes('image/svg+xml'));
});

test('W2. Cloudflare D1 seed preserves all broker research, jurisdictions, comparison, geolocation, and safe defaults', async () => {
  const stats = await callWorker('/api/public/stats');
  assert.equal(stats.status, 200);
  assert.equal(stats.json.globalCommercialActive, false);
  assert.equal(stats.json.jurisdictionsTotal, 39);
  assert.equal(stats.json.regulatorsTotal, 40);
  assert.equal(stats.json.brokersPublished, 95);

  const jurisdictions = await callWorker('/api/public/jurisdictions');
  assert.equal(jurisdictions.status, 200);
  assert.ok(Array.isArray(jurisdictions.json.jurisdictions));
  assert.equal(jurisdictions.json.jurisdictions.length, 39);

  // Cloudflare native edge country header detection
  const cfNg = await callWorker('/api/public/detect-jurisdiction', {
    headers: { 'CF-IPCountry': 'NG' },
  });
  assert.equal(cfNg.status, 200);
  assert.equal(cfNg.json.iso2, 'NG');
  assert.equal(cfNg.json.source, 'edge_header');

  // Regional fallback (France -> Cyprus EU/MiFID II)
  const cfFr = await callWorker('/api/public/detect-jurisdiction', {
    headers: { 'CF-IPCountry': 'FR' },
  });
  assert.equal(cfFr.status, 200);
  assert.equal(cfFr.json.iso2, 'CY');
  assert.equal(cfFr.json.matchType, 'regional');

  // Regulatory compliance: US retail OTC CFDs = 0, UK CFDs >= 5
  const usCfd = await callWorker('/api/public/brokers?country=US&product=cfds');
  assert.equal(usCfd.status, 200);
  assert.equal(usCfd.json.total, 0);

  const ukCfd = await callWorker('/api/public/brokers?country=GB&product=cfds');
  assert.equal(ukCfd.status, 200);
  assert.ok(ukCfd.json.total >= 5);

  // Owner referral links preserved on D1
  const icm = await callWorker('/api/public/brokers/ic-markets?country=AU');
  assert.equal(icm.status, 200);
  assert.equal(icm.json.broker.official_website, 'https://ic.com/?camp=26058');

  const tm = await callWorker('/api/public/brokers/tickmill?country=GB');
  assert.equal(tm.status, 200);
  assert.equal(tm.json.broker.official_website, 'https://go.tickmill.com/visit/?bta=37570&brand=tickmill');

  const bbm = await callWorker('/api/public/brokers/blueberry-markets?country=AU');
  assert.equal(bbm.status, 200);
  assert.equal(bbm.json.broker.official_website, 'https://portal.blueberrymarkets.com/rc/6gklvo990h');

  // Side-by-side comparison
  const cmp = await callWorker('/api/public/compare?brokers=ig,interactive-brokers,pepperstone&country=GB');
  assert.equal(cmp.status, 200);
  assert.equal(cmp.json.brokers.length, 3);
  assert.equal(cmp.json.jurisdiction.iso2, 'GB');

  // Commercial referral redirect strictly blocked (403) by default
  const blockedRef = await callWorker('/api/referrals/go/pp-uk-fx-research');
  assert.equal(blockedRef.status, 403);
  assert.equal(blockedRef.json.commercialEligible, false);

  // SEO sitemap & robots.txt use APP_URL
  const sitemap = await callWorker('/sitemap.xml');
  assert.equal(sitemap.status, 200);
  assert.ok(sitemap.text.includes('https://yourmarketgateway.com/brokers/ig'));

  const robots = await callWorker('/robots.txt');
  assert.equal(robots.status, 200);
  assert.ok(robots.text.includes('Sitemap: https://yourmarketgateway.com/sitemap.xml'));
});

test('W3. Cloudflare Worker mandatory production bootstrap protection, Web-Crypto PBKDF2 auth, RBAC, and wrangler config', async () => {
  // Verify wrangler.jsonc matches target Worker and D1 database binding
  const wranglerConfig = JSON.parse(
    fs.readFileSync(path.resolve(process.cwd(), 'wrangler.jsonc'), 'utf8')
  );
  assert.equal(wranglerConfig.name, 'your-market-gateway-ai-studio');
  assert.equal(wranglerConfig.vars.APP_URL, 'https://yourmarketgateway.com');
  assert.equal(wranglerConfig.d1_databases[0].binding, 'DB');
  assert.equal(wranglerConfig.d1_databases[0].database_name, 'your-market-gateway-db');
  assert.equal(wranglerConfig.d1_databases[0].database_id, '7c45c40f-c069-4f1f-88d8-30d6390cfec4');

  // Public contact form
  const contact = await callWorker('/api/public/contact', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Compliance Reviewer',
      email: 'reviewer@example.com',
      subject: 'Production D1 verification',
      country_code: 'GB',
      message: 'Testing Cloudflare Worker D1 contact persistence cleanly.',
    }),
  });
  assert.equal(contact.status, 201);

  // Admin overview blocked without token
  const unauth = await callWorker('/api/admin/overview');
  assert.equal(unauth.status, 401);

  // Fail-closed in production: when neither YMG_ADMIN_BOOTSTRAP_SECRET nor YMG_ADMIN_PASSCODE is set,
  // unauthorised public visitors CANNOT create the initial admin account.
  const lockedStatus = await callWorker('/api/admin/auth/status');
  assert.equal(lockedStatus.json.requiresSetup, false);
  assert.equal(lockedStatus.json.bootstrapLocked, true);

  const blockedPublicBoot = await callWorker('/api/admin/auth/bootstrap', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'attacker@example.com',
      displayName: 'Unauthorised Visitor',
      password: 'AttackerPassword!2026',
      bootstrapSecret: 'guessed-secret',
    }),
  });
  assert.equal(blockedPublicBoot.status, 403);

  // Configure server-side bootstrap secret for owner initialisation
  const bootstrapEnv: WorkerEnv = {
    ...workerEnv,
    YMG_ADMIN_BOOTSTRAP_SECRET: 'owner-one-time-bootstrap-secret-9988',
  };

  const statusReady = await callWorker('/api/admin/auth/status', {}, bootstrapEnv);
  assert.equal(statusReady.json.requiresSetup, true);
  assert.equal(statusReady.json.bootstrapSecretRequired, true);
  assert.equal(statusReady.json.bootstrapLocked, false);

  // Wrong bootstrap secret rejected with 403
  const wrongSecretBoot = await callWorker(
    '/api/admin/auth/bootstrap',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'intruder@example.com',
        displayName: 'Intruder',
        password: 'IntruderPassword!2026',
        bootstrapSecret: 'wrong-secret',
      }),
    },
    bootstrapEnv
  );
  assert.equal(wrongSecretBoot.status, 403);

  // Correct bootstrap secret succeeds once and permanently locks bootstrap
  const boot = await callWorker(
    '/api/admin/auth/bootstrap',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'owner@yourmarketgateway.com',
        displayName: 'YMG Owner',
        password: 'CloudflareWorkerStrongPass!2026',
        bootstrapSecret: 'owner-one-time-bootstrap-secret-9988',
      }),
    },
    bootstrapEnv
  );
  assert.equal(boot.status, 201);
  assert.ok(boot.json.token.length >= 64);

  // Second bootstrap rejected with 409 even with the valid bootstrap secret
  const boot2 = await callWorker(
    '/api/admin/auth/bootstrap',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'intruder2@example.com',
        displayName: 'Intruder 2',
        password: 'AnotherStrongPassword!2026',
        bootstrapSecret: 'owner-one-time-bootstrap-secret-9988',
      }),
    },
    bootstrapEnv
  );
  assert.equal(boot2.status, 409);

  // Login with PBKDF2 password works
  const login = await callWorker('/api/admin/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'owner@yourmarketgateway.com',
      password: 'CloudflareWorkerStrongPass!2026',
    }),
  });
  assert.equal(login.status, 200);
  const token = login.json.token;

  // Authenticated admin overview & logical backup
  const overview = await callWorker('/api/admin/overview', {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(overview.status, 200);
  assert.equal(overview.json.quality.globalCommercialEnabled, false);
  assert.equal(overview.json.quality.unreadContacts, 1);

  const backup = await callWorker('/api/admin/backup', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(backup.status, 201);
  assert.ok(backup.json.sizeBytes > 10000);
});

test('SEO: every sitemap URL returns a distinct initial document with exactly one canonical', async () => {
  const sitemap = await callWorker('/sitemap.xml');
  const urls = [...sitemap.text.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
  assert.ok(urls.length >= 200);
  assert.equal(new Set(urls).size, urls.length);
  for (const address of urls) {
    const url = new URL(address);
    assert.equal(url.origin, 'https://yourmarketgateway.com');
    assert.equal(url.search, '');
    const result = await callWorker(url.pathname);
    assert.equal(result.status, 200, address);
    assert.equal(result.headers.get('x-robots-tag'), null, address);
    assert.equal((result.text.match(/rel="canonical"/g) || []).length, 1, address);
    assert.ok(result.text.includes(`rel="canonical" href="${address}"`), address);
    assert.ok(result.text.includes('<h1'), address);
    assert.ok(result.text.includes('<meta name="description"'), address);
  }
});

test('SEO: domain variants, trailing slash, aliases, and query parameters', async () => {
  for (const host of ['http://yourmarketgateway.com', 'https://www.yourmarketgateway.com', 'http://www.yourmarketgateway.com']) {
    const res = await worker.fetch(new Request(host + '/tools/pip-value/?example=pv-eurusd-raw'), workerEnv);
    assert.equal(res.status, 301);
    assert.equal(res.headers.get('location'), 'https://yourmarketgateway.com/tools/pip-value?example=pv-eurusd-raw');
  }
  const alias = await callWorker('/tools/help');
  assert.equal(alias.status, 301);
  assert.equal(alias.headers.get('location'), 'https://yourmarketgateway.com/tools/guides');
  const countryAlias = await callWorker('/countries/KE');
  assert.equal(countryAlias.status, 301);
  assert.equal(countryAlias.headers.get('location'), 'https://yourmarketgateway.com/countries/kenya');
  const example = await callWorker('/tools/pip-value?example=pv-eurusd-raw');
  assert.equal(example.status, 200);
  assert.ok(example.text.includes('rel="canonical" href="https://yourmarketgateway.com/tools/pip-value"'));
  const head = await callWorker('/glossary', { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(head.text, '');
  const preview = await worker.fetch(new Request('https://preview.example.com/glossary'), workerEnv);
  assert.match(preview.headers.get('x-robots-tag') || '', /noindex/);
  assert.ok((await preview.text()).includes('rel="canonical" href="https://yourmarketgateway.com/glossary"'));
});

test('SEO: country, broker and glossary initial HTML are route-specific; missing records return 404', async () => {
  const bvi = await callWorker('/countries/british-virgin-islands');
  const kenya = await callWorker('/countries/kenya');
  assert.equal(bvi.status, 200);
  assert.equal(kenya.status, 200);
  assert.ok(bvi.text.includes('British Virgin Islands Financial Regulation &amp; Broker Guide'));
  assert.ok(kenya.text.includes('Kenya Financial Regulation &amp; Broker Guide'));
  assert.notEqual(bvi.text, kenya.text);
  const pfd = await callWorker('/brokers/pfd-nz');
  assert.equal(pfd.status, 200);
  assert.ok(pfd.text.includes('Broker Profile &amp; Legal Entities'));
  const glossary = await callWorker('/glossary');
  assert.ok(glossary.text.includes('Financial Markets Glossary'));
  for (const url of ['/missing-page', '/brokers/does-not-exist', '/countries/does-not-exist', '/tools/does-not-exist']) {
    const result = await callWorker(url);
    assert.equal(result.status, 404, url);
    assert.match(result.headers.get('x-robots-tag') || '', /noindex/);
  }
  const admin = await callWorker('/admin');
  assert.equal(admin.status, 200);
  assert.match(admin.headers.get('x-robots-tag') || '', /noindex/);
  assert.match(admin.headers.get('cache-control') || '', /no-store/);
  const unavailable = await callWorker('/countries/kenya', {}, { ASSETS: mockAssets });
  assert.equal(unavailable.status, 503);
});

test('SEO: preserve publication boundaries and escape database text', async () => {
  const draft = await callWorker('/brokers/xp-investimentos');
  assert.ok([404, 200].includes(draft.status));
  assert.match(draft.headers.get('x-robots-tag') || '', /noindex/);
  // Only temporary, isolated test DB data is changed.
  const original = sqliteDb.prepare("SELECT overview FROM brokers WHERE slug='pfd-nz'").get() as { overview: string };
  sqliteDb.prepare("UPDATE brokers SET overview=? WHERE slug='pfd-nz'").run('<script>alert("x")</script> & $&');
  try {
    const result = await callWorker('/brokers/pfd-nz');
    assert.equal(result.status, 200);
    assert.ok(result.text.includes('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; $&amp;'));
    assert.ok(!result.text.includes('<script>alert("x")</script>'));
  } finally {
    sqliteDb.prepare("UPDATE brokers SET overview=? WHERE slug='pfd-nz'").run(original.overview);
  }
});

test('SEO: education article links and headings are crawlable without JavaScript; draft remains private', async () => {
  const slug = 'test-education-markdown-links';
  const markdown = [
    '## [UK guide](/countries/united-kingdom)',
    'Research [FCA guidance](https://www.fca.org.uk/consumers/fca-firm-checker) and **[broker eligibility](https://yourmarketgateway.com/find-a-broker)**.',
    '### Important checks',
    '- [Firm register](https://register.fca.org.uk/s/)\n- [Broker directory](/brokers)',
    '1. [Compare](https://yourmarketgateway.com/compare?one=1&two=2)\n2. [Licence details](/regulators/fca-uk)',
    '[bad](javascript:alert(1)) [insecure](http://example.com/) [offsite](//example.com/) [credential](https://user:secret@example.com/)',
    '![image](https://example.com/image.png) [<img src=x onerror=alert(1)>](https://example.com/) <script>alert("x")</script>',
  ].join('\n\n');
  const canonical = 'https://yourmarketgateway.com/education/' + slug;
  sqliteDb.prepare(
    "INSERT INTO education_articles (slug,title,summary,category,body_markdown,publication_status) VALUES (?,?,?,?,?,?)"
  ).run(slug, 'Test education links', 'Test educational copy.', 'Regulatory Awareness', markdown, 'draft');
  try {
    const draft = await callWorker('/education/' + slug);
    assert.equal(draft.status, 404);
    assert.match(draft.headers.get('x-robots-tag') || '', /noindex/);
    assert.ok(!(await callWorker('/sitemap.xml')).text.includes(canonical));
    sqliteDb.prepare("UPDATE education_articles SET publication_status='published' WHERE slug=?").run(slug);

    const result = await callWorker('/education/' + slug);
    assert.equal(result.status, 200);
    assert.equal(result.headers.get('x-robots-tag'), null);
    assert.ok(result.text.includes(`rel="canonical" href="${canonical}"`));
    assert.ok((await callWorker('/sitemap.xml')).text.includes(canonical));
    assert.ok(result.text.includes('<h2'));
    assert.ok(result.text.includes('<h3'));
    assert.ok(result.text.includes('<ul'));
    assert.ok(result.text.includes('<ol'));
    const anchors = extractEducationAnchors(result.text);
    assert.deepEqual(anchors, [
      ['/countries/united-kingdom', 'UK guide'],
      ['https://www.fca.org.uk/consumers/fca-firm-checker', 'FCA guidance'],
      ['https://yourmarketgateway.com/find-a-broker', 'broker eligibility'],
      ['https://register.fca.org.uk/s/', 'Firm register'],
      ['/brokers', 'Broker directory'],
      ['https://yourmarketgateway.com/compare?one=1&amp;two=2', 'Compare'],
      ['/regulators/fca-uk', 'Licence details'],
      ['https://example.com/', '&lt;img src=x onerror=alert(1)&gt;'],
    ]);
    assert.ok(!result.text.includes('<script>alert("x")</script>'));
    assert.ok(!result.text.includes('<img src=x onerror=alert(1)>'));
    assert.ok(!result.text.includes('[FCA guidance]('));

    // The same article rendered through the actual React component must expose
    // the same safe anchor hrefs and labels as the initial public document.
    const clientHtml = renderToStaticMarkup(createElement(SafeArticleBody, { markdown }));
    assert.deepEqual(extractEducationAnchors('<article>' + clientHtml + '</article>'), anchors);
    for (const tag of ['h2', 'h3', 'ul', 'ol', 'strong']) assert.match(clientHtml, new RegExp('<' + tag + '\\b'));
    assert.ok(!clientHtml.includes('[FCA guidance]('));
    assert.ok(!clientHtml.includes('<script>alert("x")</script>'));
    assert.ok(!clientHtml.includes('<img src=x onerror=alert(1)>'));
  } finally {
    // This is the isolated SQLite test database, never production.
    sqliteDb.prepare('DELETE FROM education_articles WHERE slug=?').run(slug);
  }
});

test('SEO: education URL validation rejects unsafe and ambiguous destinations', () => {
  for (const href of [
    'javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'data:text/html,x',
    '//attacker.example/', '/\\attacker.example/', 'https://user@example.com/',
    'https://example.com/\nanything', 'https://example.com/a b',
    'https:///attacker.example', 'https://example.com/"x',
    'http://example.com/', 'mailto:foo@example.com', 'relative/path',
    ' https://example.com/', 'https://example.com/\u0000',
  ]) assert.equal(safeEducationHref(href), null, href);
  for (const href of [
    '/brokers', '/education/guide#faq', 'https://yourmarketgateway.com/compare',
    'https://www.fca.org.uk/consumers/fca-firm-checker', 'https://example.com/wiki/Name_(suffix)',
    'https://example.com/?a=1&b=2',
  ]) assert.equal(safeEducationHref(href), href);
  const malformed = parseEducationInline('An [unfinished](https://example.com and **bold**');
  assert.ok(malformed.every(token => token.kind !== 'link'));
  const balanced = parseEducationInline('[Wikipedia](https://example.com/wiki/Name_(suffix))');
  assert.deepEqual(balanced, [{ kind: 'link', href: 'https://example.com/wiki/Name_(suffix)', text: 'Wikipedia' }]);
});

// Extract only actual anchors in the article, not site navigation or metadata.
// Their escaped attribute values and labels should agree across both renderers.
function extractEducationAnchors(html: string): string[][] {
  const body = html.match(/<article\b[^>]*>([\s\S]*?)<\/article>/)?.[1] || '';
  return [...body.matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)].map(match => [match[1], match[2]]);
}

test('Education CMS: editorial public byline is separate from the administrator audit actor', async () => {
  const login = await callWorker('/api/admin/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'owner@yourmarketgateway.com',
      password: 'CloudflareWorkerStrongPass!2026',
    }),
  });
  assert.equal(login.status, 200);
  const headers = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + login.json.token };
  const input = {
    title: 'Test editorial attribution',
    category: 'Regulatory Awareness',
    summary: 'Test educational byline and audit attribution.',
    body_markdown: 'See [broker directory](/brokers) for research.',
    publication_status: 'published',
  };
  const created = await callWorker('/api/admin/education', {
    method: 'POST', headers, body: JSON.stringify(input),
  });
  assert.equal(created.status, 201);
  const { id, slug } = created.json;
  const expected = 'YMG Editorial Research Team';
  const detail = '/api/public/education/' + slug;
  const readRow = () => sqliteDb.prepare('SELECT * FROM education_articles WHERE id = ?').get(id) as Record<string, unknown>;
  try {
    assert.equal(readRow().author_name, expected);
    const creationAudit = sqliteDb.prepare("SELECT actor_email,actor_role FROM audit_logs WHERE action='CREATE_ARTICLE' AND target_type='education_articles' AND target_id=?").get(String(id)) as Record<string, unknown>;
    assert.equal(creationAudit.actor_email, 'owner@yourmarketgateway.com');
    assert.equal(creationAudit.actor_role, 'super_admin');
    assert.equal((await callWorker(detail)).json.article.author_name, expected);
    const list = await callWorker('/api/public/education');
    assert.equal(list.json.articles.find((a: any) => a.id === id).author_name, expected);
    const initialHtml = await callWorker('/education/' + slug);
    assert.ok(initialHtml.text.includes(expected));

    // Simulate an existing legacy record created before the correction.
    sqliteDb.prepare("UPDATE education_articles SET author_name='Legacy publisher name' WHERE id=?").run(id);
    const before = readRow();
    const endpoint = '/api/admin/education/' + id;
    const denied = await callWorker(endpoint, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ author_name: expected }),
    });
    assert.equal(denied.status, 401);
    const rejected = await callWorker(endpoint, {
      method: 'PATCH', headers, body: JSON.stringify({ author_name: 'Unverified external author' }),
    });
    assert.equal(rejected.status, 400);
    assert.deepEqual(readRow(), before);

    const patched = await callWorker(endpoint, {
      method: 'PATCH', headers, body: JSON.stringify({ author_name: expected }),
    });
    assert.equal(patched.status, 200);
    const after = readRow();
    assert.equal(after.author_name, expected);
    assert.deepEqual({ ...after, author_name: before.author_name, updated_at: before.updated_at }, before);
    const updateAudit = sqliteDb.prepare("SELECT actor_email,actor_role,details_json FROM audit_logs WHERE action='UPDATE_ARTICLE' AND target_type='education_articles' AND target_id=? ORDER BY id DESC LIMIT 1").get(String(id)) as Record<string, string>;
    assert.equal(updateAudit.actor_email, 'owner@yourmarketgateway.com');
    assert.equal(updateAudit.actor_role, 'super_admin');
    assert.deepEqual(JSON.parse(updateAudit.details_json), { author_name: expected });
    assert.equal((await callWorker(detail)).json.article.author_name, expected);
    assert.ok((await callWorker('/education/' + slug)).text.includes(expected));
    assert.ok((await callWorker('/sitemap.xml')).text.includes('/education/' + slug));
    const missing = await callWorker('/api/admin/education/999999', {
      method: 'PATCH', headers, body: JSON.stringify({ author_name: expected }),
    });
    assert.equal(missing.status, 404);
  } finally {
    sqliteDb.prepare('DELETE FROM education_articles WHERE id=?').run(id);
    sqliteDb.prepare("DELETE FROM audit_logs WHERE target_type='education_articles' AND target_id=?").run(String(id));
  }
});

test('Education topics: all nine launch articles are grouped; format filters, legacy aliases, drafts and SEO agree', async () => {
  const insert = sqliteDb.prepare("INSERT INTO education_articles (slug,title,summary,category,content_type,body_markdown,publication_status) VALUES (?,?,?,?,?,?,?)");
  const fca = 'test-fca-launch-guide';
  const platformDraft = 'test-unpublished-platform-guide';
  const archived = 'test-archived-platform-guide';
  const insertFixture = (slug: string, category: string, status: string) =>
    insert.run(slug, slug, 'Test educational copy.', category, 'guide', 'Test body.', status);
  insertFixture(fca, 'Regulatory Awareness', 'published');
  insertFixture(platformDraft, 'Platform Literacy', 'draft');
  insertFixture(archived, 'Platform Literacy', 'archived');
  const before = sqliteDb.prepare('SELECT * FROM education_articles ORDER BY id').all();
  try {
    const expected = {
      'Regulation & Safety': ['why-your-brokers-legal-entity-matters', fca],
      'Product Mechanics': ['understanding-cfds-vs-underlying-asset-ownership', 'forex-margin-leverage-and-stop-out-mechanics'],
      'Risk Management': ['risk-management-and-position-sizing-fundamentals'],
      'Trading Costs': ['trading-costs-spreads-commissions-and-swaps'],
      'Platform Literacy': [],
      'Trader Protection': ['how-to-verify-a-broker-licence-on-official-registers', 'investor-compensation-schemes-compared-globally', 'spotting-scam-brokers-and-recovery-room-frauds'],
    };
    const slugs = (articles: any[]) => articles.map(a => a.slug).sort();
    const all = await callWorker('/api/public/education');
    assert.equal(all.status, 200);
    assert.deepEqual(slugs(all.json.articles), Object.values(expected).flat().sort());
    for (const [category, expectedSlugs] of Object.entries(expected)) {
      const route = '/api/public/education?category=' + encodeURIComponent(category);
      const result = await callWorker(route);
      assert.equal(result.status, 200);
      assert.deepEqual(slugs(result.json.articles), [...expectedSlugs].sort(), category);
      assert.ok(result.json.articles.every((a: any) => a.category === category));
      for (const type of ['guide', 'article', 'tutorial', 'protection']) {
        const filtered = await callWorker(route + '&type=' + type);
        assert.deepEqual(slugs(filtered.json.articles), slugs(all.json.articles.filter((a: any) => a.category === category && a.content_type === type)));
      }
    }
    const alias = await callWorker('/api/public/education?category=regulatory%20awareness');
    assert.deepEqual(slugs(alias.json.articles), expected['Regulation & Safety'].slice().sort());
    const unknown = await callWorker('/api/public/education?category=' + encodeURIComponent("' OR 1=1 --"));
    assert.deepEqual(unknown.json.articles, []);
    const detail = await callWorker('/api/public/education/' + fca);
    assert.equal(detail.json.article.category, 'Regulation & Safety');
    assert.ok(detail.json.related.every((a: any) => Object.keys(expected).includes(a.category)));
    assert.ok((await callWorker('/education/' + fca)).text.includes('Regulation &amp; Safety'));
    const search = await callWorker('/api/public/search?q=' + encodeURIComponent('Product Mechanics'));
    assert.deepEqual(slugs(search.json.articles), expected['Product Mechanics'].slice().sort());
    assert.deepEqual(sqliteDb.prepare('SELECT * FROM education_articles ORDER BY id').all(), before, 'Read-time grouping must not modify records');
  } finally {
    sqliteDb.prepare('DELETE FROM education_articles WHERE slug IN (?, ?, ?)').run(fca, platformDraft, archived);
  }
});

test('Education CMS: validates topics, preserves editorial metadata and supports authorised reclassification', async () => {
  const login = await callWorker('/api/admin/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'owner@yourmarketgateway.com', password: 'CloudflareWorkerStrongPass!2026' }),
  });
  assert.equal(login.status, 200);
  const headers = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + login.json.token };
  const input = {
    title: 'Test searchable platform literacy',
    summary: 'Test platform education material.',
    body_markdown: 'This is a platform literacy test article.',
    publication_status: 'published',
    content_type: 'tutorial',
    category: 'Platform Literacy',
  };
  const create = (data: object) => callWorker('/api/admin/education', { method: 'POST', headers, body: JSON.stringify(data) });
  const bad = await create({ ...input, category: 'Invented category' });
  assert.equal(bad.status, 400);
  const created = await create(input);
  assert.equal(created.status, 201);
  const { id, slug } = created.json;
  const readRow = () => sqliteDb.prepare('SELECT * FROM education_articles WHERE id=?').get(id) as Record<string, unknown>;
  const patch = (category: string, authenticated = true) => callWorker('/api/admin/education/' + id, {
    method: 'PATCH', headers: authenticated ? headers : { 'Content-Type': 'application/json' }, body: JSON.stringify({ category }),
  });
  try {
    const platform = await callWorker('/api/public/education?category=Platform%20Literacy&type=tutorial');
    assert.ok(platform.json.articles.some((a: any) => a.slug === slug));
    const before = readRow();
    assert.equal(before.category, 'Platform Literacy');
    assert.equal((await patch('Risk Management', false)).status, 401);
    assert.equal((await patch('Invented category')).status, 400);
    assert.deepEqual(readRow(), before);
    assert.equal((await patch('Forex Education')).status, 200); // accepted legacy alias, stored canonical
    const after = readRow();
    assert.equal(after.category, 'Product Mechanics');
    assert.deepEqual({ ...after, category: before.category, updated_at: before.updated_at }, before);
    const updated = await callWorker('/api/public/education?category=Product%20Mechanics&type=tutorial');
    assert.ok(updated.json.articles.some((a: any) => a.slug === slug));
    const old = await callWorker('/api/public/education?category=Platform%20Literacy');
    assert.ok(!old.json.articles.some((a: any) => a.slug === slug));
    const audit = sqliteDb.prepare("SELECT actor_email,details_json FROM audit_logs WHERE action='UPDATE_ARTICLE' AND target_type='education_articles' AND target_id=? ORDER BY id DESC LIMIT 1").get(String(id)) as Record<string,string>;
    assert.equal(audit.actor_email, 'owner@yourmarketgateway.com');
    assert.deepEqual(JSON.parse(audit.details_json), { category: 'Product Mechanics' });
  } finally {
    sqliteDb.prepare('DELETE FROM education_articles WHERE id=?').run(id);
    sqliteDb.prepare("DELETE FROM audit_logs WHERE target_type='education_articles' AND target_id=?").run(String(id));
  }
});
