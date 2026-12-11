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
npx wrangler d1 execute your-market-gateway-db --remote --command="SELECT (SELECT COUNT(*) FROM jurisdictions) AS jurisdictions, (SELECT COUNT(*) FROM regulators) AS regulators, (SELECT COUNT(*) FROM brokers WHERE publication_status='published') AS published_brokers, (SELECT COUNT(*) FROM legal_entities) AS legal_entities, (SELECT COUNT(*) FROM evidence_records) AS evidence_records;"
```
Expected result: `38` jurisdictions, `39` regulators, `95` published brokers (`120` total including `25` archived), `344` legal entities, `259` evidence records.

*(If you update research data locally in the future, run `npm run d1:generate` to regenerate `0001_schema.sql` and `0002_seed.sql`.)*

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
   - `https://yourmarketgateway.com/api/public/stats` -> `globalCommercialActive: false`, `jurisdictionsTotal: 38`, `brokersPublished: 95`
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

