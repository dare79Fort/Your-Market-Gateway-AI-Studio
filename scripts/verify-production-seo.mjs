// Read-only smoke test. Run after Cloudflare deployment: node scripts/verify-production-seo.mjs [--all]
import assert from 'node:assert/strict';
const origin = 'https://yourmarketgateway.com';
const fetchOnce = url => fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(20000) });
const path = '/tools/pip-value?example=pv-eurusd-raw';
for (const alias of ['http://yourmarketgateway.com','https://www.yourmarketgateway.com','http://www.yourmarketgateway.com']) {
  const response = await fetchOnce(alias + path);
  assert.ok([301, 308].includes(response.status), `${alias}: expected permanent redirect, got ${response.status}`);
  // An edge HTTP -> HTTPS redirect may be the first of at most two redirects.
  let destination = new URL(response.headers.get('location'), alias).href;
  if (destination !== origin + path) {
    const next = await fetchOnce(destination);
    assert.ok([301, 308].includes(next.status), destination);
    destination = new URL(next.headers.get('location'), destination).href;
  }
  assert.equal(destination, origin + path);
}
const sitemap = await fetchOnce(origin + '/sitemap.xml');
assert.equal(sitemap.status, 200);
const xml = await sitemap.text();
const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
assert.ok(urls.length > 0);
assert.equal(new Set(urls).size, urls.length);
for (const address of urls) {
  const url = new URL(address);
  assert.equal(url.origin, origin);
  assert.equal(url.search, '');
  assert.ok(!url.pathname.startsWith('/admin') && !url.pathname.startsWith('/api'));
}
const critical = ['/', '/glossary', '/brokers/pfd-nz', '/countries/british-virgin-islands', '/countries/kenya', '/regulators/scb-bs', '/tools/pip-value', '/legal/affiliate-disclosure'];
const checked = process.argv.includes('--all') ? urls : critical.map(p => origin + p);
const documents = new Map();
for (const address of checked) {
  const res = await fetchOnce(address);
  assert.equal(res.status, 200, address);
  assert.ok(!/noindex/i.test(res.headers.get('x-robots-tag') || ''), address);
  const html = await res.text();
  assert.equal((html.match(/rel="canonical"/g) || []).length, 1, address);
  assert.ok(html.includes(`rel="canonical" href="${address}"`), address);
  assert.ok(html.includes('<h1'), address);
  documents.set(address, html);
  if (process.argv.includes('--all')) await new Promise(resolve => setTimeout(resolve, 75));
}
assert.notEqual(documents.get(origin + '/countries/british-virgin-islands'), documents.get(origin + '/countries/kenya'));
if (documents.has(origin + '/countries/british-virgin-islands')) {
  assert.match(documents.get(origin + '/countries/british-virgin-islands'), /British Virgin Islands Financial Regulation/);
  assert.match(documents.get(origin + '/countries/kenya'), /Kenya Financial Regulation/);
}
const robots = await fetchOnce(origin + '/robots.txt');
assert.match(await robots.text(), /Disallow: \/admin/);
const admin = await fetchOnce(origin + '/admin');
assert.match(admin.headers.get('x-robots-tag') || '', /noindex/);
assert.match(admin.headers.get('cache-control') || '', /no-store/);
const missing = await fetchOnce(origin + '/countries/ymg-nonexistent-seo-probe');
assert.equal(missing.status, 404);
assert.match(missing.headers.get('x-robots-tag') || '', /noindex/);
const health = await fetchOnce(origin + '/api/health');
assert.equal(health.status, 200);
assert.equal((await health.json()).databaseBound, true);
console.log(`PASS: ${checked.length} public documents, ${urls.length} sitemap URLs, production redirects, admin exclusions, real 404, API health.`);
