# Cloudflare Workers + D1 Free-Tier Deployment Guide

Your Market Gateway runs as a full-stack **Cloudflare Worker with Static Assets + Cloudflare D1** on Cloudflare's Free plan (zero paid subscriptions, zero Gemini/AI API keys, zero Firebase/GCP billing).

## Pre-Configured Project Bindings (`wrangler.jsonc`)
- **Worker name:** `your-market-gateway-ai-studio`
- **Production URL (`APP_URL`):** `https://yourmarketgateway.com`
- **D1 Binding:** `DB` -> `your-market-gateway-db` (`7c45c40f-c069-4f1f-88d8-30d6390cfec4`)

---

## Step 1: Sync Code to GitHub
Push this workspace to `dare79Fort/Your-Market-Gateway-AI-Studio`.
- `.gitignore` automatically excludes `.env*`, `.dev.vars*`, `.wrangler/`, `dist/`, `data/*.db*`, and `backups/` so no secrets or local SQLite files are ever committed.
- Never paste secrets into `wrangler.jsonc`, `.env`, or any `VITE_*` variable.

---

## Step 2: Import Schema & Research Seed Data into Cloudflare D1
Run these two commands once from your local checkout of `dare79Fort/Your-Market-Gateway-AI-Studio` (requires Node.js 20+ and `npx wrangler login`):

```bash
npx wrangler d1 execute your-market-gateway-db --remote --file=cloudflare/d1/0001_schema.sql
npx wrangler d1 execute your-market-gateway-db --remote --file=cloudflare/d1/0002_seed.sql
```

Verify the imported counts directly against remote D1:
```bash
npx wrangler d1 execute your-market-gateway-db --remote --command="SELECT (SELECT COUNT(*) FROM jurisdictions) AS jurisdictions, (SELECT COUNT(*) FROM regulators) AS regulators, (SELECT COUNT(*) FROM brokers WHERE publication_status='published') AS published_brokers, (SELECT COUNT(*) FROM legal_entities) AS legal_entities, (SELECT COUNT(*) FROM regulatory_licences) AS regulatory_licences, (SELECT COUNT(*) FROM evidence_records) AS evidence_records;"
```
Expected result: `39` jurisdictions, `40` regulators, `95` published brokers (`120` total including `25` archived), `355` legal entities (`304` verified across published brokers), `355` regulatory licences (`323` active total / `299` active across published brokers), `305` evidence records (`259` prior + `46` Phase 4B.8 records).

*(If you update research data locally in the future, run `npm run d1:generate` to regenerate `0001_schema.sql`, `0002_seed.sql`, `0003_phase4a_partnerships.sql`, and `0008_jurisdiction_coverage_improvement.sql`.)*

---

## Step 3: Set Server-Side Worker Secrets (Mandatory Before Initial Admin Setup)
Set these secrets either via Wrangler CLI or in **Cloudflare Dashboard -> Workers & Pages -> `your-market-gateway-ai-studio` -> Settings -> Variables and Secrets** (choose **Secret**, never Plaintext):

```bash
# 1. Required: 64-char random hex secret for session token hashing across Worker isolates
npx wrangler secret put YMG_SESSION_SECRET

# 2. Required for secure first-time Super Admin creation at /admin
npx wrangler secret put YMG_ADMIN_BOOTSTRAP_SECRET
```

- Generate strong values with `openssl rand -hex 32` (or any password manager).
- **Mandatory production protection:** Until `YMG_ADMIN_BOOTSTRAP_SECRET` (or `YMG_ADMIN_PASSCODE`) is configured, `/admin` stays locked and rejects all public registration attempts (`403 Forbidden`). Unauthorised visitors cannot claim the initial administrator account.
- **Optional alternative:** If you prefer signing in directly with a server-side master passcode instead of using the one-time bootstrap form, set `YMG_ADMIN_PASSCODE` (`npx wrangler secret put YMG_ADMIN_PASSCODE`). Setting `YMG_ADMIN_PASSCODE` permanently disables `/api/admin/auth/bootstrap`.

---

## Step 4: Deploy & Claim Your Initial Super Admin Account
1. Deploy via Cloudflare Workers Builds (connected to `dare79Fort/Your-Market-Gateway-AI-Studio` with Build command `npm run build` and Deploy command `npx wrangler deploy`), or manually via:
   ```bash
   npm run build && npx wrangler deploy
   ```
2. Verify live endpoints:
   - `https://yourmarketgateway.com/api/health` -> `{"status":"ok","service":"Your Market Gateway","runtime":"cloudflare-workers","databaseBound":true}`
   - `https://yourmarketgateway.com/api/public/stats` -> `globalCommercialActive: false`, `jurisdictionsTotal: 39`, `regulatorsTotal: 40`, `brokersPublished: 95`, `legalEntitiesVerified: 304`, `activeLicences: 299`, `evidenceRecordsVerified: 261`
3. Visit `https://yourmarketgateway.com/admin`, enter your `YMG_ADMIN_BOOTSTRAP_SECRET`, and create your Super Admin account.
4. Once created, initial bootstrap permanently locks itself. For extra hygiene, delete the one-time bootstrap secret:
   ```bash
   npx wrangler secret delete YMG_ADMIN_BOOTSTRAP_SECRET
   ```

---

## Step 5: Phase 4A Additive D1 Migration (Upgrading an Existing Live Database)
When upgrading an already-populated Phase 3C.1 Cloudflare D1 database to Phase 4A (**Global Affiliate Intelligence & Partnership Management**):

1. **Export a remote backup first** (recommended before any production schema update):
   ```bash
   npx wrangler d1 export your-market-gateway-db --remote --output=ymg-prod-pre-phase4a.sql
   ```
2. **Apply only the additive Phase 4A migration file** (safe & idempotent; never drops or modifies existing tables, admin accounts, sessions, audit logs, or commercial switches):
   ```bash
   npx wrangler d1 execute your-market-gateway-db --remote --file=cloudflare/d1/0003_phase4a_partnerships.sql
   ```
3. **Verify baseline preservation + Phase 4A counts:**
   ```bash
   npx wrangler d1 execute your-market-gateway-db --remote --command="SELECT (SELECT COUNT(*) FROM brokers WHERE publication_status='published') AS published_brokers, (SELECT COUNT(*) FROM broker_affiliate_intelligence) AS affiliate_intel, (SELECT COUNT(*) FROM broker_partnerships) AS partnerships, (SELECT COUNT(*) FROM affiliate_networks) AS networks, (SELECT is_enabled FROM activation_controls WHERE scope_type='global' AND scope_key='platform') AS global_commercial;"
   ```
   Expected result: `95` published brokers, `95` affiliate intelligence records, `3` owner-supplied existing partnerships, `6` affiliate networks, `global_commercial: 0`.
4. **Rollback:** If required, redeploy the previous Git commit (`Phase 3C.1`). Because Phase 4A adds only isolated tables and does not modify existing Phase 3C.1 tables or columns, rolling back the Worker code restores exact Phase 3C.1 behaviour without data loss.

---

## Step 6: Phase 4B.8 Additive D1 Migration (Jurisdiction Coverage Expansion)
When upgrading an existing production Cloudflare D1 database (already on `0007_phase4b7_freshness_governance.sql`) to Phase 4B.8:

1. **Export a remote backup first:**
   ```bash
   npx wrangler d1 export your-market-gateway-db --remote --output=ymg-prod-pre-0008.sql
   ```
2. **Apply the idempotent additive migration `0008`** (adds Bermuda `BM` & BMA regulator `bma-bm`, upgrades `NG`, `MX`, `BR`, `MY` to `verified_comparison`, adds 11 regulated overseas legal entities & active licences, updates Interactive Brokers Brazil non-CFD eligibility, and inserts all 46 new verified evidence records without enabling any commercial switches or modifying prior evidence verification dates):
   ```bash
   npx wrangler d1 execute your-market-gateway-db --remote --file=cloudflare/d1/0008_jurisdiction_coverage_improvement.sql
   ```
3. **Verify post-migration counts & test suite parity:**
   - D1 totals: `39` jurisdictions, `40` regulators, `95` published brokers, `355` legal entities, `355` regulatory licences (`323` active total / `299` active on published brokers), `305` total evidence records (`+46` new), `0` jurisdictions with `commercial_enabled = 1`, `global_commercial: 0`.
   - Automated verification (`npm test`): `123` passing tests across 14 test suites (including `tests/phase4b8.test.ts`, `tests/worker.test.ts`, and `tests/partnerships.test.ts`).

---

## Technical SEO verification (27 December 2026)
- The production canonical host is `https://yourmarketgateway.com`. The Worker permanently redirects GET/HEAD page URLs on HTTP/www variants that reach it, keeps query parameters, and leaves API requests untouched.
- **Cloudflare prerequisite:** both apex and www must resolve through the proxied zone and TLS must work on both. Confirm the www host either reaches this Worker or an equivalent Cloudflare permanent redirect to HTTPS apex preserving path and query. HTTP must be upgraded at the edge or by the Worker. Source code cannot by itself bind a hostname that is missing from Cloudflare.
- Worker-first routing now covers public documents, with static bundles, logos and favicons excluded to preserve free static asset serving. Monitor Worker/D1 quotas (dynamic document requests now use the Worker; most dynamic details require one read query).
- Public pages receive visible server-generated research excerpts and crawlable links in the initial HTML, then the existing React interface takes over. This is not full React SSR, and the same HTML is served to bots and normal browsers. Draft/archived records are never added to the sitemap; published research-only pages remain informational and are noindexed. Admin remains private/noindex.
- No D1 migration or reseeding is needed. After deployment run `node scripts/verify-production-seo.mjs` (and optionally `--all` for the full sitemap). This checks real HTTP responses and HTML, not just a browser's JS-rendered DOM.
- Only after production verification: use Google Search Console URL Inspection live tests on the Glossary, PFD and the British Virgin Islands/Kenya routes, then request indexing for representative corrected canonical URLs and validate the two duplicate exclusion categories. Monitor the sitemap-only report (baseline on 25 Dec: 103/226 indexed, 99 canonical-related exclusions, 24 discovered). Do not validate intentional admin robots exclusions or calculator parameter alternatives. Google's index changes asynchronously; no specific indexing count or timetable is guaranteed.
