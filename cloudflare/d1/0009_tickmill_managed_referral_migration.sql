-- =============================================================================
-- Your Market Gateway — Cloudflare D1 Additive Migration 0009
-- Tickmill Managed Commercial Referral Migration & Programme Country Exclusions
--
-- Strictly additive, non-destructive, and 100% idempotent (safe to re-run).
-- Do NOT include BEGIN/COMMIT (required for wrangler d1 execute --file).
-- Preserves Affiliate ID 37570, existing partnership & approval records,
-- owner commercial activation control (link_enabled = 0 by default),
-- and ALL existing IC Markets, Blueberry Markets, and other broker records.
-- =============================================================================

-- 1. Strictly additive table for programme-level excluded ISO2 markets
--    (covers both DB-tracked jurisdictions and non-DB ISO2 markets such as ES, FR, PT, PK, BD)
CREATE TABLE IF NOT EXISTS affiliate_programme_country_exclusions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  programme_id INTEGER NOT NULL REFERENCES affiliate_programmes(id) ON DELETE CASCADE,
  broker_id INTEGER NOT NULL REFERENCES brokers(id) ON DELETE CASCADE,
  country_iso2 TEXT NOT NULL,
  restriction_reason TEXT NOT NULL DEFAULT '',
  evidence_reference TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(programme_id, country_iso2)
);

CREATE INDEX IF NOT EXISTS idx_apce_broker_iso2
  ON affiliate_programme_country_exclusions (broker_id, country_iso2);

CREATE INDEX IF NOT EXISTS idx_apce_programme_iso2
  ON affiliate_programme_country_exclusions (programme_id, country_iso2);

-- 2. Separate Tickmill's untracked official website from its commercial affiliate destination
--    (ONLY touches tickmill / tickmill-group when still holding the legacy tracking URL;
--     IC Markets and Blueberry Markets remain completely unchanged)
UPDATE brokers
SET official_website = 'https://www.tickmill.com',
    updated_at = datetime('now')
WHERE slug = 'tickmill'
  AND (official_website LIKE '%go.tickmill.com%' OR official_website LIKE '%bta=37570%');

UPDATE corporate_groups
SET website = 'https://www.tickmill.com'
WHERE slug = 'tickmill-group'
  AND (website LIKE '%go.tickmill.com%' OR website LIKE '%bta=37570%');

-- 3. Create Tickmill's managed affiliate_programmes record if none exists yet
--    Preserves existing approved CPA relationship (ID 37570) while NOT inventing unapproved
--    campaign/promotional-material sign-offs (compliance_status = 'pending', campaign_enabled = 0).
INSERT INTO affiliate_programmes (
  broker_id,
  legal_entity_id,
  programme_name,
  affiliate_id,
  agreement_status,
  compliance_status,
  promotional_restrictions,
  required_disclosure,
  required_risk_warning,
  campaign_enabled,
  review_date,
  notes
)
SELECT
  b.id,
  COALESCE(
    (SELECT id FROM legal_entities WHERE slug = 'tickmill-uk' LIMIT 1),
    (SELECT id FROM legal_entities WHERE broker_id = b.id ORDER BY id ASC LIMIT 1)
  ),
  'Tickmill Affiliate Programme (CPA — ID 37570)',
  '37570',
  'active',
  'pending',
  'Excluded markets: ES, FR, PT, JP, AU, US, CA, PK, IN, BD, SG; Brazil (BR) CVM Declaratory Act / Stop Order prohibits active solicitation. Strict ban on PPC brand bidding on "Tickmill" without written consent; no unapproved bonus/incentive wording; UK/EU/ZA financial promotion compliance required.',
  'Affiliate disclosure: Your Market Gateway (operated by Topquest Limited) may earn a referral fee if you open an account via an enabled Tickmill partner link. Commercial relationships do not influence our independent research, regulatory assessments, or broker rankings.',
  'CFDs are complex instruments and come with a high risk of losing money rapidly due to leverage. Consider whether you understand how CFDs work and whether you can afford to take the high risk of losing your money.',
  0,
  '2027-06-28',
  'Existing approved YMG CPA affiliate partnership (Affiliate ID: 37570). Migrated from legacy official_website field into managed referral controls; owner activation control retained (link_enabled = 0 by default).'
FROM brokers b
WHERE b.slug = 'tickmill'
  AND NOT EXISTS (
    SELECT 1 FROM affiliate_programmes ap WHERE ap.broker_id = b.id
  );

-- Ensure Affiliate ID 37570 is populated if a Tickmill programme row existed with a blank affiliate_id
UPDATE affiliate_programmes
SET affiliate_id = '37570',
    updated_at = datetime('now')
WHERE broker_id = (SELECT id FROM brokers WHERE slug = 'tickmill')
  AND TRIM(COALESCE(affiliate_id, '')) = '';

-- 4. Create Tickmill's managed referral_links record if none exists yet
--    Retains owner activation control (link_enabled = 0, compliance_approved = 0) and preserves
--    the confirmed official tracking URL: https://go.tickmill.com/visit/?bta=37570&brand=tickmill
INSERT INTO referral_links (
  programme_id,
  broker_id,
  legal_entity_id,
  jurisdiction_id,
  product_id,
  customer_category,
  referral_code,
  campaign_name,
  destination_url,
  link_enabled,
  compliance_approved,
  required_disclosure,
  required_risk_warning
)
SELECT
  (SELECT id FROM affiliate_programmes WHERE broker_id = b.id ORDER BY id ASC LIMIT 1),
  b.id,
  le.id,
  le.jurisdiction_id,
  COALESCE(
    (SELECT id FROM financial_products WHERE slug = 'forex' LIMIT 1),
    (SELECT id FROM financial_products ORDER BY id ASC LIMIT 1)
  ),
  'retail',
  'tickmill-cpa-37570',
  'Tickmill Managed CPA Partner Link (ID 37570)',
  'https://go.tickmill.com/visit/?bta=37570&brand=tickmill',
  0,
  0,
  'Affiliate disclosure: Your Market Gateway (operated by Topquest Limited) may earn a referral fee if you open an account via an enabled Tickmill partner link. Commercial relationships do not influence our independent research, regulatory assessments, or broker rankings.',
  'CFDs are complex instruments and come with a high risk of losing money rapidly due to leverage. Consider whether you understand how CFDs work and whether you can afford to take the high risk of losing your money.'
FROM brokers b
JOIN legal_entities le ON le.id = COALESCE(
  (SELECT id FROM legal_entities WHERE slug = 'tickmill-uk' LIMIT 1),
  (SELECT id FROM legal_entities WHERE broker_id = b.id ORDER BY id ASC LIMIT 1)
)
WHERE b.slug = 'tickmill'
  AND EXISTS (SELECT 1 FROM affiliate_programmes ap WHERE ap.broker_id = b.id)
  AND NOT EXISTS (SELECT 1 FROM referral_links rl WHERE rl.broker_id = b.id);

-- 5. Link existing Tickmill broker_partnerships record to the managed affiliate programme
--    WITHOUT creating a duplicate partnership or overwriting existing approval/admin records.
UPDATE broker_partnerships
SET existing_affiliate_programme_id = COALESCE(
      existing_affiliate_programme_id,
      (SELECT id FROM affiliate_programmes WHERE broker_id = (SELECT id FROM brokers WHERE slug = 'tickmill') ORDER BY id ASC LIMIT 1)
    ),
    external_affiliate_id = CASE
      WHEN TRIM(COALESCE(external_affiliate_id, '')) = '' THEN '37570'
      ELSE external_affiliate_id
    END,
    commercial_model = CASE
      WHEN commercial_model = 'unconfirmed' THEN 'cpa'
      ELSE commercial_model
    END,
    referral_link_verified = 1,
    updated_at = datetime('now')
WHERE broker_id = (SELECT id FROM brokers WHERE slug = 'tickmill');

-- 6. Seed Tickmill's documented country promotional exclusions (ES, FR, PT, JP, AU, US, CA, PK, IN, BD, SG + BR CVM Stop Order)
INSERT OR IGNORE INTO affiliate_programme_country_exclusions (programme_id, broker_id, country_iso2, restriction_reason, evidence_reference)
SELECT ap.id, b.id, 'ES', 'Spain (ES) is an excluded market under Tickmill affiliate promotional restrictions (CNMV retail CFD marketing restrictions).', 'Tickmill CPA Affiliate Programme exclusions & YMG jurisdiction governance'
FROM brokers b JOIN affiliate_programmes ap ON ap.broker_id = b.id WHERE b.slug = 'tickmill' ORDER BY ap.id ASC LIMIT 1;

INSERT OR IGNORE INTO affiliate_programme_country_exclusions (programme_id, broker_id, country_iso2, restriction_reason, evidence_reference)
SELECT ap.id, b.id, 'FR', 'France (FR) is an excluded market under Tickmill affiliate promotional restrictions (AMF retail CFD advertising restrictions).', 'Tickmill CPA Affiliate Programme exclusions & YMG jurisdiction governance'
FROM brokers b JOIN affiliate_programmes ap ON ap.broker_id = b.id WHERE b.slug = 'tickmill' ORDER BY ap.id ASC LIMIT 1;

INSERT OR IGNORE INTO affiliate_programme_country_exclusions (programme_id, broker_id, country_iso2, restriction_reason, evidence_reference)
SELECT ap.id, b.id, 'PT', 'Portugal (PT) is an excluded market under Tickmill affiliate promotional restrictions.', 'Tickmill CPA Affiliate Programme exclusions & YMG jurisdiction governance'
FROM brokers b JOIN affiliate_programmes ap ON ap.broker_id = b.id WHERE b.slug = 'tickmill' ORDER BY ap.id ASC LIMIT 1;

INSERT OR IGNORE INTO affiliate_programme_country_exclusions (programme_id, broker_id, country_iso2, restriction_reason, evidence_reference)
SELECT ap.id, b.id, 'JP', 'Japan (JP) is an excluded market under Tickmill affiliate promotional restrictions (JFSA domestic registration required).', 'Tickmill CPA Affiliate Programme exclusions & YMG jurisdiction governance'
FROM brokers b JOIN affiliate_programmes ap ON ap.broker_id = b.id WHERE b.slug = 'tickmill' ORDER BY ap.id ASC LIMIT 1;

INSERT OR IGNORE INTO affiliate_programme_country_exclusions (programme_id, broker_id, country_iso2, restriction_reason, evidence_reference)
SELECT ap.id, b.id, 'AU', 'Australia (AU) is an excluded market under Tickmill affiliate promotional restrictions; Tickmill does not serve Australian retail clients.', 'Tickmill CPA Affiliate Programme exclusions & YMG broker research'
FROM brokers b JOIN affiliate_programmes ap ON ap.broker_id = b.id WHERE b.slug = 'tickmill' ORDER BY ap.id ASC LIMIT 1;

INSERT OR IGNORE INTO affiliate_programme_country_exclusions (programme_id, broker_id, country_iso2, restriction_reason, evidence_reference)
SELECT ap.id, b.id, 'US', 'United States (US) is an excluded market under Tickmill affiliate promotional restrictions; US residents are prohibited.', 'Tickmill CPA Affiliate Programme exclusions & YMG broker research'
FROM brokers b JOIN affiliate_programmes ap ON ap.broker_id = b.id WHERE b.slug = 'tickmill' ORDER BY ap.id ASC LIMIT 1;

INSERT OR IGNORE INTO affiliate_programme_country_exclusions (programme_id, broker_id, country_iso2, restriction_reason, evidence_reference)
SELECT ap.id, b.id, 'CA', 'Canada (CA) is an excluded market under Tickmill affiliate promotional restrictions; Canadian retail residents are restricted.', 'Tickmill CPA Affiliate Programme exclusions & YMG broker research'
FROM brokers b JOIN affiliate_programmes ap ON ap.broker_id = b.id WHERE b.slug = 'tickmill' ORDER BY ap.id ASC LIMIT 1;

INSERT OR IGNORE INTO affiliate_programme_country_exclusions (programme_id, broker_id, country_iso2, restriction_reason, evidence_reference)
SELECT ap.id, b.id, 'PK', 'Pakistan (PK) is an excluded market under Tickmill affiliate promotional restrictions.', 'Tickmill CPA Affiliate Programme exclusions & YMG jurisdiction governance'
FROM brokers b JOIN affiliate_programmes ap ON ap.broker_id = b.id WHERE b.slug = 'tickmill' ORDER BY ap.id ASC LIMIT 1;

INSERT OR IGNORE INTO affiliate_programme_country_exclusions (programme_id, broker_id, country_iso2, restriction_reason, evidence_reference)
SELECT ap.id, b.id, 'IN', 'India (IN) is an excluded market under Tickmill affiliate promotional restrictions and a YMG restricted jurisdiction (RBI/FEMA retail overseas FX rules).', 'Tickmill CPA Affiliate Programme exclusions & YMG jurisdiction governance'
FROM brokers b JOIN affiliate_programmes ap ON ap.broker_id = b.id WHERE b.slug = 'tickmill' ORDER BY ap.id ASC LIMIT 1;

INSERT OR IGNORE INTO affiliate_programme_country_exclusions (programme_id, broker_id, country_iso2, restriction_reason, evidence_reference)
SELECT ap.id, b.id, 'BD', 'Bangladesh (BD) is an excluded market under Tickmill affiliate promotional restrictions.', 'Tickmill CPA Affiliate Programme exclusions & YMG jurisdiction governance'
FROM brokers b JOIN affiliate_programmes ap ON ap.broker_id = b.id WHERE b.slug = 'tickmill' ORDER BY ap.id ASC LIMIT 1;

INSERT OR IGNORE INTO affiliate_programme_country_exclusions (programme_id, broker_id, country_iso2, restriction_reason, evidence_reference)
SELECT ap.id, b.id, 'SG', 'Singapore (SG) is an excluded market under Tickmill affiliate promotional restrictions (MAS CMS licence required for local solicitation).', 'Tickmill CPA Affiliate Programme exclusions & YMG jurisdiction governance'
FROM brokers b JOIN affiliate_programmes ap ON ap.broker_id = b.id WHERE b.slug = 'tickmill' ORDER BY ap.id ASC LIMIT 1;

INSERT OR IGNORE INTO affiliate_programme_country_exclusions (programme_id, broker_id, country_iso2, restriction_reason, evidence_reference)
SELECT ap.id, b.id, 'BR', 'Brazil (BR) CVM Declaratory Act / Stop Order prohibits active solicitation or affiliate promotion targeting Brazilian residents without CVM registration.', 'CVM Brazil public enforcement Stop Order & Phase 4B.8 jurisdiction evidence'
FROM brokers b JOIN affiliate_programmes ap ON ap.broker_id = b.id WHERE b.slug = 'tickmill' ORDER BY ap.id ASC LIMIT 1;

-- 7. Enforce documented promotional restrictions on broker_jurisdiction_eligibility
--    7a. Brazil (BR): preserve eligibility_status = 'informational_only' and last_verified_at;
--        explicitly restrict affiliate promotion due to public CVM Stop Order.
UPDATE broker_jurisdiction_eligibility
SET commercial_promotion_permitted = 0,
    affiliate_promotion_status = 'restricted',
    commercial_restrictions_note = CASE
      WHEN TRIM(COALESCE(commercial_restrictions_note, '')) = ''
      THEN 'Brazil (BR) CVM Declaratory Act / Stop Order prohibits active solicitation or affiliate promotion targeting Brazilian residents without CVM registration.'
      ELSE commercial_restrictions_note
    END
WHERE broker_id = (SELECT id FROM brokers WHERE slug = 'tickmill')
  AND jurisdiction_id = (SELECT id FROM jurisdictions WHERE UPPER(iso2) = 'BR')
  AND customer_category = 'retail';

--    7b. Add explicit restricted rows for the 6 DB-tracked excluded markets (AU, US, CA, JP, IN, SG)
INSERT OR IGNORE INTO broker_jurisdiction_eligibility (
  broker_id, legal_entity_id, jurisdiction_id, customer_category,
  eligibility_status, products_available_json, leverage_cap,
  consumer_protection_summary, explanation, commercial_promotion_permitted,
  affiliate_promotion_status, commercial_restrictions_note, last_verified_at
)
SELECT
  (SELECT id FROM brokers WHERE slug = 'tickmill'),
  NULL,
  j.id,
  'retail',
  'restricted',
  '[]',
  'N/A',
  'No ASIC AFSL authorisation; Australian retail clients are not served by Tickmill.',
  'Tickmill does not serve Australian retail clients and excludes Australia (AU) from affiliate promotion.',
  0,
  'restricted',
  'Australia (AU) is an excluded market under Tickmill affiliate promotional restrictions.',
  '2026-12-28'
FROM jurisdictions j
WHERE UPPER(j.iso2) = 'AU'
  AND EXISTS (SELECT 1 FROM brokers WHERE slug = 'tickmill');

INSERT OR IGNORE INTO broker_jurisdiction_eligibility (
  broker_id, legal_entity_id, jurisdiction_id, customer_category,
  eligibility_status, products_available_json, leverage_cap,
  consumer_protection_summary, explanation, commercial_promotion_permitted,
  affiliate_promotion_status, commercial_restrictions_note, last_verified_at
)
SELECT
  (SELECT id FROM brokers WHERE slug = 'tickmill'),
  NULL,
  j.id,
  'retail',
  'restricted',
  '[]',
  'N/A',
  'Not CFTC/NFA registered for US retail FX; United States residents are restricted.',
  'Tickmill excludes US residents and prohibits affiliate promotion targeting the United States.',
  0,
  'restricted',
  'United States (US) is an excluded market under Tickmill affiliate promotional restrictions.',
  '2026-12-28'
FROM jurisdictions j
WHERE UPPER(j.iso2) = 'US'
  AND EXISTS (SELECT 1 FROM brokers WHERE slug = 'tickmill');

INSERT OR IGNORE INTO broker_jurisdiction_eligibility (
  broker_id, legal_entity_id, jurisdiction_id, customer_category,
  eligibility_status, products_available_json, leverage_cap,
  consumer_protection_summary, explanation, commercial_promotion_permitted,
  affiliate_promotion_status, commercial_restrictions_note, last_verified_at
)
SELECT
  (SELECT id FROM brokers WHERE slug = 'tickmill'),
  NULL,
  j.id,
  'retail',
  'restricted',
  '[]',
  'N/A',
  'Not a CIRO Dealer Member; Canadian retail residents are restricted.',
  'Tickmill does not serve Canadian retail clients and excludes Canada (CA) from affiliate promotion.',
  0,
  'restricted',
  'Canada (CA) is an excluded market under Tickmill affiliate promotional restrictions.',
  '2026-12-28'
FROM jurisdictions j
WHERE UPPER(j.iso2) = 'CA'
  AND EXISTS (SELECT 1 FROM brokers WHERE slug = 'tickmill');

INSERT OR IGNORE INTO broker_jurisdiction_eligibility (
  broker_id, legal_entity_id, jurisdiction_id, customer_category,
  eligibility_status, products_available_json, leverage_cap,
  consumer_protection_summary, explanation, commercial_promotion_permitted,
  affiliate_promotion_status, commercial_restrictions_note, last_verified_at
)
SELECT
  (SELECT id FROM brokers WHERE slug = 'tickmill'),
  NULL,
  j.id,
  'retail',
  'restricted',
  '[]',
  'N/A',
  'No JFSA domestic retail FX registration; Japan is excluded from Tickmill affiliate promotion.',
  'Japan (JP) is an excluded market under Tickmill affiliate promotional restrictions (JFSA domestic registration required).',
  0,
  'restricted',
  'Japan (JP) is an excluded market under Tickmill affiliate promotional restrictions.',
  '2026-12-28'
FROM jurisdictions j
WHERE UPPER(j.iso2) = 'JP'
  AND EXISTS (SELECT 1 FROM brokers WHERE slug = 'tickmill');

INSERT OR IGNORE INTO broker_jurisdiction_eligibility (
  broker_id, legal_entity_id, jurisdiction_id, customer_category,
  eligibility_status, products_available_json, leverage_cap,
  consumer_protection_summary, explanation, commercial_promotion_permitted,
  affiliate_promotion_status, commercial_restrictions_note, last_verified_at
)
SELECT
  (SELECT id FROM brokers WHERE slug = 'tickmill'),
  NULL,
  j.id,
  'retail',
  'restricted',
  '[]',
  'N/A',
  'Overseas retail margin FX is restricted under RBI/FEMA; India is excluded from Tickmill affiliate promotion.',
  'India (IN) is both a YMG restricted jurisdiction and an excluded market under Tickmill affiliate promotional restrictions.',
  0,
  'restricted',
  'India (IN) is an excluded market under Tickmill affiliate promotional restrictions.',
  '2026-12-28'
FROM jurisdictions j
WHERE UPPER(j.iso2) = 'IN'
  AND EXISTS (SELECT 1 FROM brokers WHERE slug = 'tickmill');

INSERT OR IGNORE INTO broker_jurisdiction_eligibility (
  broker_id, legal_entity_id, jurisdiction_id, customer_category,
  eligibility_status, products_available_json, leverage_cap,
  consumer_protection_summary, explanation, commercial_promotion_permitted,
  affiliate_promotion_status, commercial_restrictions_note, last_verified_at
)
SELECT
  (SELECT id FROM brokers WHERE slug = 'tickmill'),
  NULL,
  j.id,
  'retail',
  'restricted',
  '[]',
  'N/A',
  'No MAS Capital Markets Services retail FX licence; Singapore is excluded from Tickmill affiliate promotion.',
  'Singapore (SG) is an excluded market under Tickmill affiliate promotional restrictions (MAS CMS licence required).',
  0,
  'restricted',
  'Singapore (SG) is an excluded market under Tickmill affiliate promotional restrictions.',
  '2026-12-28'
FROM jurisdictions j
WHERE UPPER(j.iso2) = 'SG'
  AND EXISTS (SELECT 1 FROM brokers WHERE slug = 'tickmill');

-- Enforce affiliate_promotion_status = 'restricted' if any of these 6 rows pre-existed
UPDATE broker_jurisdiction_eligibility
SET commercial_promotion_permitted = 0,
    affiliate_promotion_status = 'restricted'
WHERE broker_id = (SELECT id FROM brokers WHERE slug = 'tickmill')
  AND customer_category = 'retail'
  AND jurisdiction_id IN (
    SELECT id FROM jurisdictions WHERE UPPER(iso2) IN ('AU', 'US', 'CA', 'JP', 'IN', 'SG')
  );
