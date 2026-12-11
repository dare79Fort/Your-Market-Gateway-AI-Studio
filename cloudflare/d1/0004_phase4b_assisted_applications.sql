-- =============================================================================
-- Your Market Gateway — Cloudflare D1 Additive Migration 0004
-- Phase 4B: Assisted Affiliate Applications, Multi-Address Profiles,
-- Reusable Network Publisher Accounts & Optional Impact.com Sync
--
-- IMPORTANT: Strictly additive. NEVER drops tables, NEVER reseeds production
-- broker or partnership data, and NEVER overwrites owner-maintained rows.
-- =============================================================================

-- 1. Partner Profiles: separate Registered Office, Correspondence, and Courier addresses
ALTER TABLE partner_profiles ADD COLUMN correspondence_address TEXT NOT NULL DEFAULT '';
ALTER TABLE partner_profiles ADD COLUMN courier_address TEXT NOT NULL DEFAULT '';
ALTER TABLE partner_profiles ADD COLUMN default_address_type TEXT NOT NULL DEFAULT 'registered';

-- 2. Marketing Channels: archive/restore & verified analytics notes
ALTER TABLE marketing_channels ADD COLUMN is_archived INTEGER NOT NULL DEFAULT 0;
ALTER TABLE marketing_channels ADD COLUMN analytics_notes TEXT NOT NULL DEFAULT '';

-- 3. Broker Affiliate Intelligence: explicit programme type & IB publisher eligibility distinction
ALTER TABLE broker_affiliate_intelligence ADD COLUMN programme_type TEXT NOT NULL DEFAULT 'direct_portal';
ALTER TABLE broker_affiliate_intelligence ADD COLUMN ib_accepts_publishers TEXT NOT NULL DEFAULT 'direct_confirmation_required';

-- Conditional non-destructive backfill for rows still at default values
UPDATE broker_affiliate_intelligence
SET programme_type = 'unavailable'
WHERE programme_type = 'direct_portal'
  AND has_affiliate_programme = 'confirmed_unavailable';

UPDATE broker_affiliate_intelligence
SET programme_type = 'shared_network'
WHERE programme_type = 'direct_portal'
  AND affiliate_network_id IN (
    SELECT id FROM affiliate_networks WHERE network_type = 'shared_network'
  );

UPDATE broker_affiliate_intelligence
SET programme_type = 'tracking_platform'
WHERE programme_type = 'direct_portal'
  AND affiliate_network_id IN (
    SELECT id FROM affiliate_networks WHERE network_type = 'tracking_platform'
  );

UPDATE broker_affiliate_intelligence
SET programme_type = 'group_hub'
WHERE programme_type = 'direct_portal'
  AND affiliate_network_id IN (
    SELECT id FROM affiliate_networks WHERE network_type = 'group_hub'
  );

UPDATE broker_affiliate_intelligence
SET ib_accepts_publishers = 'restricted'
WHERE ib_accepts_publishers = 'direct_confirmation_required'
  AND broker_id = (SELECT id FROM brokers WHERE slug = 'ig');

-- 4. Reusable Shared Affiliate Network Publisher Accounts (no passwords, tokens, or secrets stored)
CREATE TABLE IF NOT EXISTS network_publisher_accounts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  affiliate_network_id INTEGER NOT NULL REFERENCES affiliate_networks(id) ON DELETE CASCADE,
  slug TEXT NOT NULL UNIQUE,
  account_name TEXT NOT NULL,
  applicant_type TEXT NOT NULL DEFAULT 'unverified'
    CHECK (applicant_type IN ('corporate','individual','unverified')),
  partner_profile_id INTEGER REFERENCES partner_profiles(id) ON DELETE SET NULL,
  account_identifier TEXT NOT NULL DEFAULT '',
  account_status TEXT NOT NULL DEFAULT 'pending_verification'
    CHECK (account_status IN ('not_registered','pending_verification','active','suspended','inactive')),
  reusability_confirmed INTEGER NOT NULL DEFAULT 0,
  reusability_notes TEXT NOT NULL DEFAULT '',
  is_default INTEGER NOT NULL DEFAULT 0,
  portal_url TEXT NOT NULL DEFAULT '',
  last_verified_at TEXT,
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 5. Optional External Affiliate Network Sync Records (Impact.com programmes, contracts, terms, draft links)
CREATE TABLE IF NOT EXISTS external_network_sync_records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  provider TEXT NOT NULL DEFAULT 'impact',
  record_type TEXT NOT NULL
    CHECK (record_type IN ('programme','contract','terms','tracking_link')),
  external_id TEXT NOT NULL,
  external_name TEXT NOT NULL DEFAULT '',
  broker_id INTEGER REFERENCES brokers(id) ON DELETE SET NULL,
  affiliate_network_id INTEGER REFERENCES affiliate_networks(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT '',
  commercial_terms_summary TEXT NOT NULL DEFAULT '',
  tracking_link_url TEXT NOT NULL DEFAULT '',
  is_draft_link INTEGER NOT NULL DEFAULT 1,
  raw_summary_json TEXT NOT NULL DEFAULT '{}',
  synced_mode TEXT NOT NULL DEFAULT 'mock'
    CHECK (synced_mode IN ('mock','live')),
  synced_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(provider, record_type, external_id)
);

CREATE INDEX IF NOT EXISTS idx_npa_network ON network_publisher_accounts(affiliate_network_id, is_default);
CREATE INDEX IF NOT EXISTS idx_ensr_provider ON external_network_sync_records(provider, record_type);
CREATE INDEX IF NOT EXISTS idx_ensr_broker ON external_network_sync_records(broker_id);

-- 6. Non-destructive operational records (INSERT OR IGNORE — never overwrites owner-maintained rows)
INSERT OR IGNORE INTO network_publisher_accounts (
  affiliate_network_id, slug, account_name, applicant_type, partner_profile_id,
  account_identifier, account_status, reusability_confirmed, reusability_notes,
  is_default, portal_url, last_verified_at, notes
)
SELECT
  an.id,
  'impact-your-market-gateway',
  'Your Market Gateway',
  'unverified',
  NULL,
  'Your Market Gateway (impact.com Media Partner)',
  'pending_verification',
  0,
  'Website ownership verification (impact-site-verification meta tag) and Pepperstone application submission are confirmed by the owner. Legal ownership structure (corporate Topquest Limited vs individual) and marketplace reusability/eligibility for other broker programmes (including IG) have NOT yet been verified — confirm inside Impact.com and update this record once verified.',
  1,
  'https://app.impact.com',
  date('now'),
  'Operational finding recorded in Phase 4B. Pepperstone application submitted via this account (review up to 5 working days). Legal entity ownership and multi-broker marketplace eligibility remain pending owner verification.'
FROM affiliate_networks an
WHERE an.slug = 'impact-com';

INSERT INTO partnership_evidence (
  broker_id, intelligence_id, affiliate_network_id, source_type, source_url,
  source_title, verified_fact, confidence, verification_date, status, notes, recorded_by
)
SELECT
  b.id,
  bai.id,
  (SELECT id FROM affiliate_networks WHERE slug = 'impact-com'),
  'owner_supplied',
  'https://app.impact.com',
  'Owner Operational Update — Pepperstone impact.com Application Under Review',
  'Owner confirmed Pepperstone affiliate application submitted via Impact.com publisher account "Your Market Gateway" with website ownership verified; broker review takes up to 5 working days.',
  'high',
  date('now'),
  'verified',
  'Non-destructive Phase 4B operational note. Does not overwrite live owner-maintained status.',
  'ymg-phase4b-operational'
FROM brokers b
JOIN broker_affiliate_intelligence bai ON bai.broker_id = b.id
WHERE b.slug = 'pepperstone'
  AND NOT EXISTS (
    SELECT 1 FROM partnership_evidence pe
    WHERE pe.broker_id = b.id
      AND pe.source_title = 'Owner Operational Update — Pepperstone impact.com Application Under Review'
  );

INSERT INTO partnership_evidence (
  broker_id, intelligence_id, affiliate_network_id, source_type, source_url,
  source_title, verified_fact, confidence, verification_date, status, notes, recorded_by
)
SELECT
  b.id,
  bai.id,
  (SELECT id FROM affiliate_networks WHERE slug = 'impact-com'),
  'official_affiliate_page',
  'https://www.ig.com/uk/introducing-broker-and-affiliates/affiliates',
  'IG Affiliate vs Regulated Introducer Distinction & impact.com Reusability Check',
  'IG operates an affiliate programme associated with impact.com, separate from its Introducing Broker arrangement for regulated/institutional introducers. Reusability of the existing "Your Market Gateway" impact.com publisher account for IG requires direct confirmation inside the marketplace.',
  'high',
  date('now'),
  'verified',
  'Non-destructive Phase 4B operational note distinguishing publisher affiliate access from institutional IB onboarding.',
  'ymg-phase4b-operational'
FROM brokers b
JOIN broker_affiliate_intelligence bai ON bai.broker_id = b.id
WHERE b.slug = 'ig'
  AND NOT EXISTS (
    SELECT 1 FROM partnership_evidence pe
    WHERE pe.broker_id = b.id
      AND pe.source_title = 'IG Affiliate vs Regulated Introducer Distinction & impact.com Reusability Check'
  );
