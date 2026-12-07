# Your Market Gateway (YMG) — Technical & Operational Guide

**Platform:** Your Market Gateway (`yourmarketgateway.com`)  
**Legal Operator:** Topquest Limited, United Kingdom  
**Positioning:** Independent global financial broker discovery, jurisdiction-aware comparison, regulatory intelligence, and trader education platform (non-broker, non-adviser).

---

## 1. System Architecture

YMG is built as a full-stack TypeScript web application designed for portability, zero vendor lock-in, and institutional governance:

- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS v4, React Router v7 (`src/`).
- **Backend API & SSR-Ready Entry:** Express (`server.ts`) mounting modular public routes (`server/routes/publicRoutes.ts`) and RBAC-protected administrative routes (`server/routes/adminRoutes.ts`).
- **Database Engine:** Portable SQLite (`better-sqlite3`) in WAL mode with foreign keys enforced, versioned migrations (`schema_migrations`), 24 relational tables, and 16 indexes (`server/db/schema.ts`).
- **Domain Hierarchy:**  
  `Broker Brand → Corporate Group → Legal Entity → Regulatory Authority → Regulatory Licence → Financial Product → Customer Category → Jurisdiction`

---

## 2. Local Development & Verification

```bash
# Install dependencies
npm install

# Run full-stack development server on port 3000
npm run dev

# Run automated test suite (API, RBAC, eligibility, 9-gate referral engine, kill switch)
npm test

# Type-check & lint
npm run lint

# Build production frontend bundle
npm run build

# Start production server
NODE_ENV=production npm start
```

### Environment Variables (`.env.example`)
- `APP_URL`: Public origin used for `/sitemap.xml` and `/robots.txt`.
- `YMG_DB_PATH`: Optional custom path for the SQLite database file (defaults to `./data/ymg.sqlite`).
- `YMG_ADMIN_PASSCODE`: Optional server-side master passcode override for the Administration Console. When unset, the first visitor to `/admin` claims the primary `super_admin` account via the one-time setup form, which immediately locks bootstrap permanently.

---

## 3. Hosting, Cloudflare & Migration Readiness

The application contains no proprietary runtime lock-in:
- **Node.js / Container Hosting:** Deploy directly to Fly.io, Render, Railway, AWS ECS/EC2, GCP Cloud Run, or any Linux VPS behind **Cloudflare** (DNS, SSL/TLS Strict, WAF, DDoS protection, edge caching of static assets `/assets/*`).
- **Database Portability:** SQLite (`data/ymg.sqlite`) can run on a persistent volume with automated snapshot backups, or migrate cleanly to PostgreSQL/Cloudflare D1 using the structured JSON/CSV exporters (`/api/admin/export/:resource`) and schema definition in `server/db/schema.ts`.

---

## 4. Database Backups & Data Operations

- **Live Snapshots:** `super_admin` users can trigger a consistent SQLite backup via `POST /api/admin/backup` (or inside `/admin → Import, Export & Backups`), stored safely inside `./backups/` using path-confined filenames.
- **Structured Exports:** Export `brokers`, `jurisdictions`, `regulators`, `legal_entities`, and `evidence` in JSON or CSV format from the Admin Console.
- **Duplicate-Safe Imports:** Jurisdiction batch imports support a mandatory dry-run preview (`dryRun: true`) flagging existing ISO2/slug duplicates before committing inserts.

---

## 5. Affiliate Integration & Commercial Activation Protocol

**All commercial functionality is strictly disabled by default.** Public endpoints return `commercialEligible: false` and `referralCode: null`, never exposing disabled destination URLs.

Before activating any commercial link via `/admin → Commercial & 8-Level Controls`, Topquest Limited must satisfy **all 9 server-enforced gates** (`server/services/commercialEngine.ts`):

1. **Global Platform Switch** enabled (`super_admin` only).
2. **Customer Category Switch** enabled (`retail` / `professional` / `institutional`).
3. **Broker Eligibility:** Broker `published`, `admission_status = 'commercially_eligible'`, and `commercial_enabled = 1`.
4. **Legal Entity & Active Licence:** Contracting legal entity verified, `commercial_enabled = 1`, with an `active` licence (representative offices are automatically rejected).
5. **Jurisdiction Permission:** Jurisdiction `published`, `research_status = 'commercial_permitted'`, and `commercial_enabled = 1`.
6. **Jurisdiction-Product Eligibility:** Verified availability row with `commercial_promotion_permitted = 1` and product `commercial_enabled = 1`.
7. **Affiliate Programme & Agreement:** Signed agreement (`agreement_status = 'active'`), `compliance_status = 'approved'`, `campaign_enabled = 1`, within effective/expiry window.
8. **Individual Referral Link:** `link_enabled = 1`, `compliance_approved = 1`, safe `https://` destination URL, within effective/expiry window.
9. **Mandatory Disclosures Present:** Both `required_disclosure` and `required_risk_warning` populated.

### Emergency Deactivation
The **Emergency Global Kill Switch** (`POST /api/admin/activation/kill-switch`) atomically disables all platform switches, affiliate campaigns, and referral links in a single database transaction, reverting `/api/referrals/go/:code` to HTTP `403` immediately.

---

## 6. Security & Privacy Architecture

- **Password & Session Security:** Admin passwords use `crypto.scryptSync` with random salts and `timingSafeEqual`; Bearer session tokens are stored hashed (SHA-256) in SQLite and kept strictly in React memory on the client (never `localStorage` or `sessionStorage`).
- **RBAC:** Five server-enforced roles (`super_admin`, `researcher`, `editor`, `compliance`, `commercial`). Commercial users cannot approve compliance or toggle the global switch.
- **SQL & Output Safety:** All queries use parameterized prepared statements; article markdown renders via structured React nodes without `dangerouslySetInnerHTML`; outbound URLs are protocol-validated (`http:`/`https:`).
- **Privacy-Conscious Design:** Manual country selector (no hidden IP geolocation profiling), zero third-party ad trackers, and click logging stores only aggregate broker/jurisdiction/product counts without visitor IP addresses or PII.

---

## 7. Known Limitations & Pre-Launch Owner Actions

1. **Legal Review Required:** All legal pages (`/legal/*`) are structured institutional drafts requiring qualified UK/international legal & FCA financial-promotions sign-off before public launch or commercial activation.
2. **Corporate Registry Fields:** Topquest Limited’s UK company registration number, registered office address, and official email addresses are intentionally marked as pending entry in `/about` and `/legal/corporate`.
3. **Ongoing Research Cadence:** Regulatory registers, fee schedules, and local leverage limits change over time; schedule periodic verification sweeps using the Evidence Queue in `/admin`.
4. **Admin Claim:** Claim the initial `super_admin` account at `/admin` (or configure `YMG_ADMIN_PASSCODE` in server secrets) prior to exposing the environment externally.
