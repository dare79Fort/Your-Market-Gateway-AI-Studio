// Browser smoke test against the built app and an in-memory synthetic database only.
// Run: npm run build && node --import tsx tests/browser/referralSimulator.browser.mjs
// Requires Playwright and its Chromium browser; PLAYWRIGHT_MODULE may point to an isolated installation.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import express from 'express';
import { createApp } from '../../server.ts';
import { hashPassword } from '../../server/services/security.ts';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const { app, db } = createApp(':memory:');
const CODE = 'xm-simulator-fixture';
const DESTINATION = 'https://example.invalid/xm?ref=fixture';
const suppressedMarkets = new Set(['GB', 'US', 'CA', 'BR', 'IN', 'KM', 'LC', 'VC']);
let brokerId;
let programmeId;
let jurisdictions;

function seedFixture() {
  brokerId = Number((db.prepare("SELECT id FROM brokers WHERE slug = 'xm'").get()).id);
  jurisdictions = db.prepare('SELECT id, iso2 FROM jurisdictions ORDER BY iso2').all();
  // Synthetic policy fixture mirroring the reported 31/8 split; never a production write.
  db.prepare('DELETE FROM referral_links WHERE broker_id = ?').run(brokerId);
  db.prepare('DELETE FROM affiliate_programmes WHERE broker_id = ?').run(brokerId);
  const legal = db.prepare('SELECT id FROM legal_entities WHERE broker_id = ? LIMIT 1').get(brokerId);
  const product = db.prepare('SELECT id FROM financial_products LIMIT 1').get();
  const ng = jurisdictions.find(j => j.iso2 === 'NG');
  programmeId = Number(db.prepare(`INSERT INTO affiliate_programmes
    (broker_id, legal_entity_id, programme_name, agreement_status, compliance_status, campaign_enabled)
    VALUES (?, ?, 'Synthetic simulator QA', 'active', 'approved', 1)`).run(brokerId, legal.id).lastInsertRowid);
  db.prepare(`INSERT INTO referral_links
    (programme_id, broker_id, legal_entity_id, jurisdiction_id, product_id, referral_code, destination_url, link_enabled, compliance_approved)
    VALUES (?, ?, ?, ?, ?, ?, ?, 1, 1)`).run(programmeId, brokerId, legal.id, ng.id, product.id, CODE, DESTINATION);
  for (const j of jurisdictions) {
    db.prepare(`INSERT INTO broker_jurisdiction_eligibility
      (broker_id, jurisdiction_id, customer_category, eligibility_status, affiliate_promotion_status, commercial_promotion_permitted)
      VALUES (?, ?, 'retail', ?, ?, 0)
      ON CONFLICT(broker_id, jurisdiction_id, customer_category) DO UPDATE SET
      eligibility_status=excluded.eligibility_status, affiliate_promotion_status=excluded.affiliate_promotion_status, commercial_promotion_permitted=0
    `).run(brokerId, j.id, suppressedMarkets.has(j.iso2) && j.iso2 !== 'BR' ? 'restricted' : j.iso2 === 'BR' ? 'informational_only' : 'verified_available',
      suppressedMarkets.has(j.iso2) ? 'restricted' : 'unknown');
  }
}


const accounts = [
  { email: 'owner@example.invalid', role: 'super_admin', displayName: 'QA Owner' },
  { email: 'researcher@example.invalid', role: 'researcher', displayName: 'QA Researcher' },
];
const password = 'Synthetic-Local-QA-Password-123!';
for (const a of accounts) {
  const { hash, salt } = hashPassword(password);
  db.prepare('INSERT INTO admin_users (email, display_name, role, password_hash, password_salt, is_active) VALUES (?, ?, ?, ?, ?, 1)')
    .run(a.email, a.displayName, a.role, hash, salt);
}
seedFixture();
assert.equal(jurisdictions.length, 39);
app.use(express.static('dist'));
app.get('*', (_req, res) => res.sendFile(path.resolve('dist/index.html')));
const server = app.listen(0, '127.0.0.1');
await new Promise((resolve, reject) => { server.once('listening', resolve); server.once('error', reject); });
const base = 'http://127.0.0.1:' + server.address().port;
const errors = [];
let browser;
const state = () => JSON.stringify({
  links: db.prepare('SELECT * FROM referral_links ORDER BY id').all(),
  programmes: db.prepare('SELECT * FROM affiliate_programmes ORDER BY id').all(),
  eligibility: db.prepare('SELECT * FROM broker_jurisdiction_eligibility ORDER BY id').all(),
  clicks: db.prepare('SELECT * FROM referral_clicks ORDER BY id').all(),
});
try {
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1040 }, locale: 'en-GB', timezoneId: 'Europe/London', serviceWorkers: 'block' });
  // No network requests to actual brokers, analytics or other external services.
  await context.route('**/*', route => {
    if (new URL(route.request().url()).origin !== base) return route.abort();
    return route.continue({ headers: { ...route.request().headers(), 'cf-ipcountry': 'GB' } });
  });
  const page = await context.newPage();
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(base + '/admin');
  await page.getByRole('button', { name: 'Sign In', exact: true }).waitFor();
  assert.equal(await page.getByRole('region', { name: 'Referral Link Simulator' }).count(), 0);
  async function signIn(account) {
    await page.locator('#admin-email').fill(account.email);
    await page.locator('#admin-password').fill(password);
    await page.getByRole('button', { name: 'Sign In', exact: true }).click();
    await page.getByRole('button', { name: 'Sign Out' }).waitFor();
  }
  await signIn(accounts[0]);
  await page.getByRole('button', { name: 'Commercial Settings & Diagnostics', exact: true }).click();
  const panel = page.getByRole('region', { name: 'Referral Link Simulator' });
  await panel.getByRole('button', { name: 'Test jurisdiction', exact: true }).waitFor();
  assert.equal(await panel.getByLabel('Requested research jurisdiction').inputValue(), 'NG');
  assert.equal(await panel.getByLabel('Simulated visitor location').inputValue(), 'NG');
  const before = state();
  const single = async () => {
    await panel.getByRole('button', { name: 'Test jurisdiction', exact: true }).click();
    await panel.getByText('1 of 1 completed', { exact: true }).waitFor();
  };
  await single();
  assert.match(await panel.innerText(), /Visit Broker \(Partner Link\)/);
  assert.match(await panel.innerText(), /Destination \(not clickable\): https:\/\/example.invalid/);
  assert.match(await panel.innerText(), /verified available \/ unknown/);
  assert.equal(await panel.locator('a').count(), 0);
  await panel.getByLabel('Simulated visitor location').selectOption('GB');
  await single();
  assert.match(await panel.innerText(), /Official Website \(Informational\)/);
  assert.ok(!(await panel.innerText()).includes(DESTINATION));
  await panel.getByLabel('Requested research jurisdiction').selectOption('GB');
  await panel.getByLabel('Simulated visitor location').selectOption('NG');
  await single();
  assert.match(await panel.innerText(), /Official Website \(Informational\)/);
  await panel.getByRole('button', { name: 'Test all 39 jurisdictions', exact: true }).click();
  await panel.getByText('39 of 39 completed', { exact: true }).waitFor({ timeout: 60_000 });
  assert.equal(await panel.locator('tbody tr').count(), 39);
  assert.equal(await panel.getByText('Visit Broker (Partner Link)', { exact: true }).count(), 31);
  assert.equal(await panel.getByText('Official Website (Informational)', { exact: true }).count(), 8);
  assert.equal(await panel.getByRole('alert').count(), 0);
  assert.equal(await panel.locator('a').count(), 0);
  assert.equal(state(), before, 'Simulation must not mutate commercial records or record referral clicks');
  await page.getByRole('button', { name: 'Sign Out' }).click();
  await page.getByRole('button', { name: 'Sign In', exact: true }).waitFor();
  assert.equal(await panel.count(), 0);
  await signIn(accounts[1]);
  assert.equal(await page.getByRole('button', { name: 'Commercial Settings & Diagnostics', exact: true }).count(), 0);
  assert.equal(await panel.count(), 0);
  assert.deepEqual(errors, []);
  console.log('PASS: authenticated browser QA; public simulator hidden; UK edge with NG/NG, NG/GB and GB/NG; all 39 markets (31 allowed/8 suppressed); no clickable destination, no errors, no referral clicks or commercial mutations; researcher access denied.');
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
  db.close();
}
