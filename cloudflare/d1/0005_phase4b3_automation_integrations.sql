-- Phase 4B.3 — Automated Partnership Management, Universal Affiliate Integrations & Unified Reporting
-- Strictly additive, backward-compatible Cloudflare D1 migration.
-- Preserves ALL Phase 1–4B.2 broker records, partner profiles, addresses, marketing channels,
-- affiliate intelligence, existing affiliate links (IC Markets, Blueberry Markets, Tickmill),
-- research evidence, calculators, and audit logs.
-- NOTE: No BEGIN/COMMIT statements (required by wrangler d1 execute --file).

-- 1. Scoped API tokens for authorised external assistants (e.g., ChatGPT Actions)
-- Plaintext tokens are NEVER stored — only SHA-256 hex digests.
CREATE TABLE IF NOT EXISTS external_api_tokens (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  token_prefix TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  scopes_json TEXT NOT NULL DEFAULT '["partnerships:read"]',
  is_active INTEGER NOT NULL DEFAULT 1,
  expires_at TEXT,
  last_used_at TEXT,
  created_by_email TEXT NOT NULL DEFAULT 'system',
  revoked_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 2. Idempotency replay protection for external assistant mutation endpoints
CREATE TABLE IF NOT EXISTS external_api_idempotency (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  token_id INTEGER NOT NULL REFERENCES external_api_tokens(id) ON DELETE CASCADE,
  idempotency_key TEXT NOT NULL,
  method TEXT NOT NULL,
  path TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  response_status INTEGER NOT NULL,
  response_body_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(token_id, idempotency_key, method, path)
);

-- 3. Extended partnership automation & correspondence metadata (additive 1:1 table, zero ALTER failures on repeat runs)
CREATE TABLE IF NOT EXISTS broker_partnership_automation_ext (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  partnership_id INTEGER NOT NULL UNIQUE REFERENCES broker_partnerships(id) ON DELETE CASCADE,
  submission_date TEXT,
  application_reference TEXT NOT NULL DEFAULT '',
  verification_status TEXT NOT NULL DEFAULT 'not_started'
    CHECK (verification_status IN ('not_started','pending','id_verified','address_verified','fully_verified','rejected')),
  partnership_approval_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (partnership_approval_status IN ('pending','under_review','approved','rejected','suspended')),
  broker_response_summary TEXT NOT NULL DEFAULT '',
  outstanding_actions TEXT NOT NULL DEFAULT '',
  contractual_requirements TEXT NOT NULL DEFAULT '',
  manager_name TEXT NOT NULL DEFAULT '',
  manager_email TEXT NOT NULL DEFAULT '',
  manager_contact_notes TEXT NOT NULL DEFAULT '',
  api_integration_notes TEXT NOT NULL DEFAULT '',
  last_external_update_at TEXT,
  last_external_actor TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 4. Broker Affiliate API Discovery Intelligence (strictly distinguishes Affiliate APIs from Trading APIs)
CREATE TABLE IF NOT EXISTS broker_api_discovery (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  broker_id INTEGER NOT NULL UNIQUE REFERENCES brokers(id) ON DELETE CASCADE,
  affiliate_tech_provider TEXT NOT NULL DEFAULT '',
  api_availability TEXT NOT NULL DEFAULT 'not_publicly_documented'
    CHECK (api_availability IN (
      'confirmed',
      'potentially_available',
      'awaiting_broker_confirmation',
      'not_publicly_documented',
      'confirmed_unavailable'
    )),
  api_docs_url TEXT NOT NULL DEFAULT '',
  auth_method TEXT NOT NULL DEFAULT '',
  available_api_operations TEXT NOT NULL DEFAULT '',
  webhook_postback_availability TEXT NOT NULL DEFAULT '',
  reporting_export_capabilities TEXT NOT NULL DEFAULT '',
  credential_requirements TEXT NOT NULL DEFAULT '',
  known_integration_costs TEXT NOT NULL DEFAULT '',
  connection_status TEXT NOT NULL DEFAULT 'not_configured'
    CHECK (connection_status IN ('not_configured','awaiting_confirmation','connected','error','disabled')),
  last_verified_at TEXT,
  supporting_evidence TEXT NOT NULL DEFAULT '',
  outstanding_enquiries TEXT NOT NULL DEFAULT '',
  trading_api_distinction_note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 5. Universal Affiliate Provider Connections (NO credentials stored here — secrets live ONLY in Cloudflare Worker secrets / server env)
CREATE TABLE IF NOT EXISTS affiliate_provider_connections (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  provider_key TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  adapter_type TEXT NOT NULL
    CHECK (adapter_type IN ('impact','cellxpert','direct_api','network_api','webhook','scheduled_feed','csv_import','email_derived')),
  broker_id INTEGER REFERENCES brokers(id) ON DELETE SET NULL,
  enabled INTEGER NOT NULL DEFAULT 0,
  connection_status TEXT NOT NULL DEFAULT 'not_configured'
    CHECK (connection_status IN ('not_configured','awaiting_confirmation','connected','error','disabled')),
  schedule_enabled INTEGER NOT NULL DEFAULT 0,
  schedule_interval_minutes INTEGER NOT NULL DEFAULT 360,
  base_url TEXT NOT NULL DEFAULT '',
  config_json TEXT NOT NULL DEFAULT '{}',
  secret_env_vars_json TEXT NOT NULL DEFAULT '[]',
  capabilities_json TEXT NOT NULL DEFAULT '[]',
  outstanding_requirements TEXT NOT NULL DEFAULT '',
  sync_cursor TEXT NOT NULL DEFAULT '',
  last_synced_at TEXT,
  last_success_at TEXT,
  last_error TEXT NOT NULL DEFAULT '',
  consecutive_failures INTEGER NOT NULL DEFAULT 0,
  next_retry_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 6. Synchronisation Audit History & Checkpoints
CREATE TABLE IF NOT EXISTS affiliate_sync_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  provider_key TEXT NOT NULL,
  trigger_type TEXT NOT NULL DEFAULT 'manual'
    CHECK (trigger_type IN ('manual','scheduled','webhook','csv_import','email_import')),
  status TEXT NOT NULL DEFAULT 'running'
    CHECK (status IN ('running','success','partial','failed','skipped')),
  mode TEXT NOT NULL DEFAULT 'live'
    CHECK (mode IN ('live','mock','import','not_connected')),
  records_fetched INTEGER NOT NULL DEFAULT 0,
  records_upserted INTEGER NOT NULL DEFAULT 0,
  duplicates_skipped INTEGER NOT NULL DEFAULT 0,
  cursor_before TEXT NOT NULL DEFAULT '',
  cursor_after TEXT NOT NULL DEFAULT '',
  http_status INTEGER,
  error_message TEXT NOT NULL DEFAULT '',
  started_at TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at TEXT
);

-- 7. Signed Webhook & S2S Postback Event Log (replay protection via UNIQUE provider_key + external_event_id)
CREATE TABLE IF NOT EXISTS affiliate_webhook_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  provider_key TEXT NOT NULL,
  external_event_id TEXT NOT NULL,
  event_type TEXT NOT NULL DEFAULT 'conversion',
  signature_valid INTEGER NOT NULL DEFAULT 0,
  payload_hash TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'processed'
    CHECK (status IN ('processed','duplicate','rejected')),
  error_message TEXT NOT NULL DEFAULT '',
  received_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(provider_key, external_event_id)
);

-- 8. Normalised Aggregated Affiliate Performance Metrics (NO referred-client PII; NULL explicitly distinguishes unavailable data from genuine 0)
CREATE TABLE IF NOT EXISTS affiliate_performance_metrics (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  provider_key TEXT NOT NULL,
  broker_id INTEGER NOT NULL REFERENCES brokers(id) ON DELETE CASCADE,
  metric_date TEXT NOT NULL,
  external_record_id TEXT NOT NULL,
  source_type TEXT NOT NULL DEFAULT 'api'
    CHECK (source_type IN ('api','webhook','csv','email','manual')),
  is_simulated INTEGER NOT NULL DEFAULT 0,
  reporting_currency TEXT NOT NULL DEFAULT 'USD',
  clicks INTEGER,
  registrations INTEGER,
  qualified_conversions INTEGER,
  ftd_count INTEGER,
  trading_volume REAL,
  cpa_commission REAL,
  revshare_commission REAL,
  pending_commission REAL,
  approved_commission REAL,
  paid_commission REAL,
  notes TEXT NOT NULL DEFAULT '',
  raw_reference TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(provider_key, external_record_id)
);

-- 9. Normalised Affiliate Payout History (deduplicated per provider + external_payout_id)
CREATE TABLE IF NOT EXISTS affiliate_payout_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  provider_key TEXT NOT NULL,
  broker_id INTEGER NOT NULL REFERENCES brokers(id) ON DELETE CASCADE,
  external_payout_id TEXT NOT NULL,
  payout_date TEXT NOT NULL,
  reporting_currency TEXT NOT NULL DEFAULT 'USD',
  amount REAL NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','approved','paid','reversed')),
  payment_method TEXT NOT NULL DEFAULT '',
  reference_code TEXT NOT NULL DEFAULT '',
  is_simulated INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(provider_key, external_payout_id)
);

-- Indexes for fast D1 / SQLite queries
CREATE INDEX IF NOT EXISTS idx_ext_tokens_hash ON external_api_tokens(token_hash, is_active);
CREATE INDEX IF NOT EXISTS idx_ext_idemp_lookup ON external_api_idempotency(token_id, idempotency_key);
CREATE INDEX IF NOT EXISTS idx_bpa_ext_partnership ON broker_partnership_automation_ext(partnership_id);
CREATE INDEX IF NOT EXISTS idx_bad_broker ON broker_api_discovery(broker_id, api_availability);
CREATE INDEX IF NOT EXISTS idx_apc_enabled ON affiliate_provider_connections(enabled, schedule_enabled);
CREATE INDEX IF NOT EXISTS idx_asr_provider ON affiliate_sync_runs(provider_key, started_at);
CREATE INDEX IF NOT EXISTS idx_awe_provider ON affiliate_webhook_events(provider_key, received_at);
CREATE INDEX IF NOT EXISTS idx_apm_lookup ON affiliate_performance_metrics(broker_id, metric_date, is_simulated);
CREATE INDEX IF NOT EXISTS idx_apm_date ON affiliate_performance_metrics(metric_date, reporting_currency);
CREATE INDEX IF NOT EXISTS idx_aph_lookup ON affiliate_payout_history(broker_id, payout_date, is_simulated);

-- Idempotent seed of Universal Affiliate Provider Connections (INSERT OR IGNORE never overwrites owner changes)
INSERT OR IGNORE INTO affiliate_provider_connections (
  provider_key, display_name, adapter_type, broker_id, enabled, connection_status,
  schedule_enabled, schedule_interval_minutes, base_url, config_json,
  secret_env_vars_json, capabilities_json, outstanding_requirements
) VALUES
(
  'impact', 'Impact.com Media Partner API v16', 'impact', NULL, 0, 'not_configured',
  0, 360, 'https://api.impact.com', '{"apiVersion":"v16","pageSize":100}',
  '["IMPACT_ACCOUNT_SID","IMPACT_AUTH_TOKEN"]',
  '["Programmes & Contracts sync","Incremental Actions / Conversions reporting sync","Commission & Payout status sync","Draft-only tracking link generation"]',
  'Configure IMPACT_ACCOUNT_SID and IMPACT_AUTH_TOKEN as Cloudflare Worker secrets once Pepperstone (or another Impact.com brand) approves the YMG account.'
),
(
  'cellxpert', 'Cellxpert Affiliate Platform (REST + S2S Postbacks)', 'cellxpert', NULL, 0, 'awaiting_confirmation',
  0, 360, '', '{"supportsPostbacks":true,"defaultCurrency":"USD"}',
  '["CELLXPERT_API_KEY","CELLXPERT_API_BASE_URL","YMG_WEBHOOK_SECRET_CELLXPERT"]',
  '["Broker-specific Cellxpert BI reporting API (when enabled by broker)","Signed S2S postback ingestion (clicks, registrations, FTDs, CPA, rev-share)","Deduplicated transaction storage"]',
  'Confirm broker-specific Cellxpert API endpoint and key (e.g., Vantage or Eightcap) with affiliate manager; set CELLXPERT_API_BASE_URL and CELLXPERT_API_KEY as server secrets.'
),
(
  'hfm-direct', 'HFM Affiliates REST API (v1.0.0)', 'direct_api', (SELECT id FROM brokers WHERE slug = 'hfm'), 0, 'not_configured',
  0, 360, '', '{"apiSpec":"HFM Affiliates API 1.0.0","defaultCurrency":"USD"}',
  '["HFM_AFFILIATE_API_KEY","HFM_AFFILIATE_API_BASE_URL"]',
  '["Overall performance & clicks retrieval","Payout history & unpaid commission retrieval","Incremental date-window synchronisation"]',
  'Complete HFM affiliate registration and obtain HFM_AFFILIATE_API_KEY and regional API base URL from HFM affiliate desk.'
),
(
  'direct-broker-api', 'Generic Direct Broker Affiliate API Adapter', 'direct_api', NULL, 0, 'not_configured',
  0, 360, '', '{"authHeader":"Authorization","authScheme":"Bearer"}',
  '["DIRECT_BROKER_API_KEY"]',
  '["Configurable HTTPS JSON reporting endpoint for future direct broker APIs","Strict SSRF/HTTPS URL enforcement & incremental cursor support"]',
  'Supply an approved broker HTTPS affiliate reporting endpoint and configure DIRECT_BROKER_API_KEY as a server secret.'
),
(
  'affiliate-network-api', 'Generic Affiliate Network API Adapter', 'network_api', NULL, 0, 'not_configured',
  0, 360, '', '{"authHeader":"Authorization","authScheme":"Bearer"}',
  '["NETWORK_API_KEY"]',
  '["Reusable adapter for additional shared affiliate networks (e.g., Partnerize, CJ, Awin, HasOffers)","Multi-broker normalised performance ingestion"]',
  'Configure target affiliate network HTTPS endpoint and NETWORK_API_KEY server secret when onboarding an additional network.'
),
(
  'webhooks-postbacks', 'Signed S2S Webhooks & Conversion Postbacks', 'webhook', NULL, 1, 'not_configured',
  0, 0, '/api/integrations/webhooks/{providerKey}', '{"signatureHeader":"X-YMG-Signature","timestampHeader":"X-YMG-Timestamp","replayWindowSeconds":300}',
  '["YMG_WEBHOOK_SECRET"]',
  '["Constant-time HMAC-SHA256 signature verification","±300s timestamp replay protection & external_event_id deduplication","Supports XM, Cellxpert, BlackBull, Impact.com, and custom S2S postbacks"]',
  'Set YMG_WEBHOOK_SECRET (or provider-specific YMG_WEBHOOK_SECRET_<PROVIDER>) as Cloudflare Worker secrets before registering webhook URLs with brokers.'
),
(
  'scheduled-feeds', 'Scheduled Affiliate Reporting Feeds', 'scheduled_feed', NULL, 0, 'not_configured',
  0, 1440, '', '{"format":"json_or_csv"}',
  '["SCHEDULED_FEED_API_KEY"]',
  '["Automated Cloudflare Cron Trigger retrieval of scheduled partner JSON/CSV feeds","Per-provider failure isolation & retry backoff"]',
  'Configure an approved broker HTTPS reporting feed URL and optional SCHEDULED_FEED_API_KEY secret.'
),
(
  'csv-report-import', 'CSV Partner Statement Import', 'csv_import', NULL, 1, 'connected',
  0, 0, '/api/admin/integrations/import/csv', '{"format":"RFC-4180 CSV","deduplicatesByExternalId":true}',
  '[]',
  '["Immediate ingestion of portal CSV exports from IC Markets, Blueberry Markets, Tickmill, and any broker without an API","Preserves original reporting currencies & deduplicates repeat uploads"]',
  'Ready for immediate use — no external API credentials required.'
),
(
  'email-derived-import', 'Structured Email-Derived Report Import', 'email_derived', NULL, 1, 'connected',
  0, 0, '/api/admin/integrations/import/email', '{"format":"Structured JSON extracted from broker emails/statements"}',
  '[]',
  '["Ingests structured performance & payout summaries derived from broker partner emails or assistant extractions","Strict schema validation, audit trail, and duplicate prevention"]',
  'Ready for immediate use — no external API credentials required.'
);

-- Idempotent seed of Priority Broker Affiliate API Discovery records (14 priority brokers)
INSERT OR IGNORE INTO broker_api_discovery (
  broker_id, affiliate_tech_provider, api_availability, api_docs_url, auth_method,
  available_api_operations, webhook_postback_availability, reporting_export_capabilities,
  credential_requirements, known_integration_costs, connection_status, last_verified_at,
  supporting_evidence, outstanding_enquiries, trading_api_distinction_note
)
SELECT id,
  'Impact.com (Media Partner Marketplace; regional Cellxpert/partner portals also exist)',
  'confirmed',
  'https://integrations.impact.com/impact-publisher/reference/overview',
  'HTTP Basic Auth (AccountSID:AuthToken)',
  'GET /Mediapartners/{AccountSID}/Campaigns (joined programmes), /Contracts, /Actions (conversion/commission reporting), /Reports, POST /Programs/{ProgramId}/TrackingLinks (draft links)',
  'Confirmed via Impact.com Action Event Postbacks / Webhooks configurable in Media Partner account settings once approved',
  'REST JSON API, scheduled report exports, CSV/Excel exports in Impact.com portal',
  'Server-side Cloudflare secrets IMPACT_ACCOUNT_SID and IMPACT_AUTH_TOKEN plus approved Pepperstone contract inside Impact.com',
  'Free for approved Impact.com Media Partners (rate limit: 1,000 requests/hour on standard endpoints)',
  'awaiting_confirmation',
  date('now'),
  'Official Impact.com Media Partner REST API v16 documentation verified. Owner has submitted Pepperstone application through Impact.com with domain verification live.',
  '1) Await Pepperstone approval on Impact.com (up to 5 working days). 2) Generate Impact.com API AccountSID & AuthToken and store as Cloudflare Worker secrets.',
  'Pepperstone trading APIs (cTrader Open API, MT4/MT5, TradingView) are trading execution interfaces only and are separate from the Impact.com Affiliate Reporting API.'
FROM brokers WHERE slug = 'pepperstone';

INSERT OR IGNORE INTO broker_api_discovery (
  broker_id, affiliate_tech_provider, api_availability, api_docs_url, auth_method,
  available_api_operations, webhook_postback_availability, reporting_export_capabilities,
  credential_requirements, known_integration_costs, connection_status, last_verified_at,
  supporting_evidence, outstanding_enquiries, trading_api_distinction_note
)
SELECT id,
  'Impact.com (Affiliate Marketplace — separate from IG Institutional/Regulated IB)',
  'potentially_available',
  'https://integrations.impact.com/impact-publisher/reference/overview',
  'HTTP Basic Auth via Impact.com Media Partner REST API v16 (pending IG programme approval)',
  'Impact.com Media Partner v16 Campaigns, Contracts, Actions, Reports, and TrackingLinks endpoints apply only if IG approves YMG inside Impact.com',
  'Available through Impact.com event postbacks if IG affiliate programme approval is granted',
  'Impact.com portal reporting, CSV exports, and REST API upon contract approval',
  'Approved IG programme contract on Impact.com plus IMPACT_ACCOUNT_SID and IMPACT_AUTH_TOKEN',
  'Free via Impact.com Media Partner API if approved',
  'awaiting_confirmation',
  date('now'),
  'IG operates an affiliate programme associated with Impact.com. Publisher marketplace reusability and UK FCA Section 21 financial promotion approval still require direct confirmation.',
  'Confirm whether the existing "Your Market Gateway" Impact.com account can apply to IG directly and confirm FSMA Section 21 promotional requirements.',
  'IG REST & Streaming Trading API (labs.ig.com) is strictly a trading/market-data API and NOT an affiliate reporting API.'
FROM brokers WHERE slug = 'ig';

INSERT OR IGNORE INTO broker_api_discovery (
  broker_id, affiliate_tech_provider, api_availability, api_docs_url, auth_method,
  available_api_operations, webhook_postback_availability, reporting_export_capabilities,
  credential_requirements, known_integration_costs, connection_status, last_verified_at,
  supporting_evidence, outstanding_enquiries, trading_api_distinction_note
)
SELECT id,
  'Proprietary (HFM Affiliates Portal — hfaffiliates.com)',
  'confirmed',
  'https://www.hfaffiliates.com/en/api-documentation',
  'API Key authentication (POST /api/auth/key & API key header per HFM Affiliates API 1.0.0 Swagger)',
  'GET /api/performance/overall-performance, /api/performance/client-performance, /api/clicks/, /api/clients/, /api/client-trades/, /api/payments/payouts-history, /api/payments/unpaid-commission, /api/rebates/',
  'S2S conversion postbacks configurable in partner dashboard — exact parameters to confirm with HFM affiliate manager',
  'Dedicated HFM Affiliates REST API (JSON) plus partner portal CSV/statement exports',
  'Approved HFM Affiliate account + server-side secret HFM_AFFILIATE_API_KEY and confirmed regional base URL',
  'No separate public API fee documented; requires approved HFM affiliate partnership',
  'not_configured',
  date('now'),
  'Official HFM Affiliates API 1.0.0 OpenAPI/Swagger specification documented publicly on hfaffiliates.com covering performance, clicks, payouts, and unpaid commissions.',
  'Submit individual-first affiliate application to HFM, request affiliate API key enablement, and verify exact production base URL for YMG region.',
  'HFM Affiliates API 1.0.0 is a genuine partner/affiliate reporting API, distinct from MT4/MT5 trading platform connections.'
FROM brokers WHERE slug = 'hfm';

INSERT OR IGNORE INTO broker_api_discovery (
  broker_id, affiliate_tech_provider, api_availability, api_docs_url, auth_method,
  available_api_operations, webhook_postback_availability, reporting_export_capabilities,
  credential_requirements, known_integration_costs, connection_status, last_verified_at,
  supporting_evidence, outstanding_enquiries, trading_api_distinction_note
)
SELECT id,
  'Cellxpert (Vantage Partners finance tracking stack)',
  'potentially_available',
  'https://cellxpert.com/',
  'Cellxpert REST API Key / Token (subject to broker-level partner enablement)',
  'Platform-capable of Cellxpert BI/reporting endpoints (clicks, registrations, FTDs, commissions) only if Vantage enables API access for the partner account',
  'Cellxpert supports S2S postbacks (afp, event_type, transaction_id, payout, currency) — requires Vantage partner manager enablement',
  'Partner dashboard reporting & CSV exports; API/postback subject to manager approval',
  'Approved Vantage Partner account + CELLXPERT_API_KEY / broker-specific endpoint + webhook HMAC secret if enabled',
  'No partner API fee publicly advertised; gated behind Vantage affiliate manager approval',
  'awaiting_confirmation',
  date('now'),
  'Vantage utilises the Cellxpert partner platform. Per YMG verification policy, platform usage alone does NOT confirm partner API availability until Vantage confirms access.',
  'Ask Vantage Partners desk whether individual affiliate accounts are granted Cellxpert reporting API keys and/or S2S postbacks for clicks, registrations, FTDs, and CPA.',
  'Distinct from MT4/MT5/FIX trading APIs; Cellxpert is strictly a partner attribution/reporting technology.'
FROM brokers WHERE slug = 'vantage-fx';

INSERT OR IGNORE INTO broker_api_discovery (
  broker_id, affiliate_tech_provider, api_availability, api_docs_url, auth_method,
  available_api_operations, webhook_postback_availability, reporting_export_capabilities,
  credential_requirements, known_integration_costs, connection_status, last_verified_at,
  supporting_evidence, outstanding_enquiries, trading_api_distinction_note
)
SELECT id,
  'Cellxpert (Eightcap Partners tracking stack)',
  'potentially_available',
  'https://cellxpert.com/',
  'Cellxpert API Key / S2S Postback (subject to Eightcap partner approval)',
  'Platform-capable of Cellxpert reporting feeds and postbacks only when enabled by Eightcap affiliate management',
  'Cellxpert supports configurable S2S postbacks upon Eightcap affiliate manager activation',
  'Eightcap Partners portal dashboard and CSV report exports',
  'Approved Eightcap Partner account + broker-issued API/postback configuration',
  'No separate fee publicly listed; subject to partner approval',
  'awaiting_confirmation',
  date('now'),
  'Eightcap Partners runs on a Cellxpert-based tracking stack. Classified as potentially_available pending direct broker confirmation of partner-level API credentials.',
  'Confirm with Eightcap Partners whether affiliate reporting API access or S2S postbacks are provided to approved UK/international publishers.',
  'Separate from Eightcap TradingView / MT4 / MT5 trading connections.'
FROM brokers WHERE slug = 'eightcap';

INSERT OR IGNORE INTO broker_api_discovery (
  broker_id, affiliate_tech_provider, api_availability, api_docs_url, auth_method,
  available_api_operations, webhook_postback_availability, reporting_export_capabilities,
  credential_requirements, known_integration_costs, connection_status, last_verified_at,
  supporting_evidence, outstanding_enquiries, trading_api_distinction_note
)
SELECT id,
  'Proprietary (XM Partner Personal Area — mypartners.xm.com)',
  'awaiting_broker_confirmation',
  'https://partners.xm.com/',
  'Native S2S postback URL configuration inside Partner Personal Area; REST API unconfirmed',
  'No public REST affiliate reporting API documented; S2S postback events (registrations, deposits, conversions) configurable inside PPA',
  'Confirmed inside XM Partner Personal Area (Marketing Network Integration -> Create postbacks)',
  'Partner Personal Area reporting dashboard, CSV exports, and S2S postbacks',
  'Approved XM Partner account + shared webhook signing secret (YMG_WEBHOOK_SECRET_XM) or CSV import',
  'No fee documented for XM Partner Personal Area postbacks or CSV exports',
  'awaiting_confirmation',
  date('now'),
  'XM documentation confirms native S2S postbacks in Partner Personal Area; no public REST reporting API documentation located.',
  'Email ib@xm.com to confirm: (1) whether a partner reporting REST API exists, and (2) supported S2S postback parameters & signing options.',
  'XM trading platforms (MT4/MT5) do not expose affiliate commission reporting; reporting lives in Partner Personal Area.'
FROM brokers WHERE slug = 'xm';

INSERT OR IGNORE INTO broker_api_discovery (
  broker_id, affiliate_tech_provider, api_availability, api_docs_url, auth_method,
  available_api_operations, webhook_postback_availability, reporting_export_capabilities,
  credential_requirements, known_integration_costs, connection_status, last_verified_at,
  supporting_evidence, outstanding_enquiries, trading_api_distinction_note
)
SELECT id,
  'IC Partners (icmarketspartners.com — existing operational relationship)',
  'awaiting_broker_confirmation',
  'https://www.icmarkets.com/global/en/partnerships/introducing-brokers',
  'Direct confirmation required with IC Partners manager',
  'No public affiliate reporting REST API documentation located; existing tracking link (https://ic.com/?camp=26058) operates normally via IC Partners portal',
  'Awaiting direct confirmation from IC Partners manager',
  'Partner portal dashboard reporting & manual CSV/statement exports (importable into YMG)',
  'None required for existing active link; confirm API/postback credentials with partner manager',
  'Not publicly documented',
  'awaiting_confirmation',
  date('now'),
  'Owner maintains an active operational affiliate link (https://ic.com/?camp=26058). Public IC Markets documentation does not list an affiliate reporting REST API.',
  'Ask IC Partners manager whether automated S2S postbacks, scheduled reporting feeds, or an affiliate reporting API are available for existing partner accounts.',
  'IC Markets cTrader Open API and FIX API are trading execution APIs only — NOT affiliate reporting APIs.'
FROM brokers WHERE slug = 'ic-markets';

INSERT OR IGNORE INTO broker_api_discovery (
  broker_id, affiliate_tech_provider, api_availability, api_docs_url, auth_method,
  available_api_operations, webhook_postback_availability, reporting_export_capabilities,
  credential_requirements, known_integration_costs, connection_status, last_verified_at,
  supporting_evidence, outstanding_enquiries, trading_api_distinction_note
)
SELECT id,
  'Blueberry Partners (portal.blueberrymarkets.com — existing operational relationship)',
  'awaiting_broker_confirmation',
  'https://blueberrymarkets.com/partners/',
  'Direct confirmation required with Blueberry Partners manager',
  'No public affiliate reporting REST API documentation located; existing operational tracking link (https://portal.blueberrymarkets.com/rc/6gklvo990h) active',
  'Awaiting direct confirmation from Blueberry Partners manager',
  'Partner portal dashboard reporting & CSV exports (importable into YMG)',
  'None required for existing active link; confirm API/postback options with partner desk',
  'Not publicly documented',
  'awaiting_confirmation',
  date('now'),
  'Owner maintains an active operational affiliate link (https://portal.blueberrymarkets.com/rc/6gklvo990h). No public developer docs for affiliate API.',
  'Confirm with Blueberry Partners whether S2S postbacks, scheduled report emails, or reporting API access can be enabled.',
  'Separate from Blueberry Markets MT4/MT5/TradingView trading platform interfaces.'
FROM brokers WHERE slug = 'blueberry-markets';

INSERT OR IGNORE INTO broker_api_discovery (
  broker_id, affiliate_tech_provider, api_availability, api_docs_url, auth_method,
  available_api_operations, webhook_postback_availability, reporting_export_capabilities,
  credential_requirements, known_integration_costs, connection_status, last_verified_at,
  supporting_evidence, outstanding_enquiries, trading_api_distinction_note
)
SELECT id,
  'Tickmill Affiliate Portal (go.tickmill.com / bta= tracking — existing operational relationship)',
  'not_publicly_documented',
  'https://www.tickmill.com/partners/affiliates',
  'Not publicly documented — confirm via affiliates@tickmill.com',
  'No public affiliate API specification published; existing operational tracking link (https://go.tickmill.com/visit/?bta=37570&brand=tickmill) active',
  'Tracking URL uses bta= convention common to finance tracking platforms; S2S postback availability must be confirmed with affiliates@tickmill.com',
  'Affiliate portal dashboard and CSV statement exports (importable into YMG)',
  'None required for existing active link; confirm postback/API options with affiliates@tickmill.com',
  'Not publicly documented',
  'awaiting_confirmation',
  date('now'),
  'Owner maintains an active operational affiliate link (https://go.tickmill.com/visit/?bta=37570&brand=tickmill). Per policy, bta= URL convention alone does NOT confirm API access.',
  'Email affiliates@tickmill.com to enquire about S2S conversion postbacks and automated reporting exports for partner ID bta=37570.',
  'Separate from Tickmill MT4/MT5/CQG trading APIs.'
FROM brokers WHERE slug = 'tickmill';

INSERT OR IGNORE INTO broker_api_discovery (
  broker_id, affiliate_tech_provider, api_availability, api_docs_url, auth_method,
  available_api_operations, webhook_postback_availability, reporting_export_capabilities,
  credential_requirements, known_integration_costs, connection_status, last_verified_at,
  supporting_evidence, outstanding_enquiries, trading_api_distinction_note
)
SELECT id,
  'BlackBull Partners (partner tracking dashboard)',
  'awaiting_broker_confirmation',
  'https://blackbull.com/en/partners/',
  'Gated behind approved partner portal login; confirm API/postback auth with manager',
  'Partner dashboard reporting confirmed; REST reporting API specification not publicly published',
  'Partner portal documentation references postback tracking inside approved partner accounts — verify exact format with manager',
  'Partner dashboard analytics, CSV exports, and postback configuration upon approval',
  'Approved BlackBull Partners account + manager-issued postback/API credentials',
  'Not publicly documented',
  'not_configured',
  date('now'),
  'BlackBull Partners portal offers partner analytics and postbacks inside authenticated portal; public API docs are not openly published.',
  'Confirm individual affiliate eligibility and request postback/reporting API documentation from BlackBull Partners.',
  'Distinct from BlackBull FIX/MT4/MT5/cTrader trading APIs.'
FROM brokers WHERE slug = 'blackbull-markets';

INSERT OR IGNORE INTO broker_api_discovery (
  broker_id, affiliate_tech_provider, api_availability, api_docs_url, auth_method,
  available_api_operations, webhook_postback_availability, reporting_export_capabilities,
  credential_requirements, known_integration_costs, connection_status, last_verified_at,
  supporting_evidence, outstanding_enquiries, trading_api_distinction_note
)
SELECT id,
  'Fusion Markets Partner Portal (proprietary/self-service dashboard)',
  'not_publicly_documented',
  'https://fusionmarkets.com/partners',
  'Not publicly documented',
  'No publicly documented affiliate REST API; partner dashboard provides referral analytics',
  'Not publicly documented — confirm during onboarding',
  'Self-service partner dashboard & downloadable reports (CSV importable into YMG)',
  'Approved Fusion Markets partner account; confirm reporting automation options directly',
  'Not publicly documented',
  'not_configured',
  date('now'),
  'Official Fusion Markets partner pages describe partner dashboard tracking without publishing a public affiliate API.',
  'Check individual affiliate onboarding and ask whether S2S postbacks or scheduled CSV/API reporting are supported.',
  'Separate from Fusion Markets MT4/MT5/cTrader trading platform APIs.'
FROM brokers WHERE slug = 'fusion-markets';

INSERT OR IGNORE INTO broker_api_discovery (
  broker_id, affiliate_tech_provider, api_availability, api_docs_url, auth_method,
  available_api_operations, webhook_postback_availability, reporting_export_capabilities,
  credential_requirements, known_integration_costs, connection_status, last_verified_at,
  supporting_evidence, outstanding_enquiries, trading_api_distinction_note
)
SELECT id,
  'OANDA Partner Programme (regional partner portal / Cellxpert stack reported)',
  'not_publicly_documented',
  'https://www.oanda.com/uk-en/trading/partnerships/',
  'Not publicly documented for affiliate reporting',
  'No public affiliate reporting REST API documentation located; confirm during partner application',
  'Not publicly documented — confirm with OANDA partner team',
  'Partner portal reporting & statement exports (CSV/email importable into YMG)',
  'Approved OANDA partner agreement + regional compliance review',
  'Not publicly documented',
  'not_configured',
  date('now'),
  'OANDA public developer portal documents trading APIs only; affiliate reporting API details are not publicly published.',
  'Confirm OANDA UK/international affiliate availability (individual vs corporate) and ask whether automated partner reporting or postbacks are offered.',
  'CRITICAL DISTINCTION: OANDA v20 REST & Streaming API (developer.oanda.com) is strictly a Trading & Market Pricing API — NOT an Affiliate Reporting API.'
FROM brokers WHERE slug = 'oanda';

INSERT OR IGNORE INTO broker_api_discovery (
  broker_id, affiliate_tech_provider, api_availability, api_docs_url, auth_method,
  available_api_operations, webhook_postback_availability, reporting_export_capabilities,
  credential_requirements, known_integration_costs, connection_status, last_verified_at,
  supporting_evidence, outstanding_enquiries, trading_api_distinction_note
)
SELECT id,
  'Direct / Enterprise Partner Programme (regional network/enterprise onboarding)',
  'not_publicly_documented',
  'https://www.cmcmarkets.com/en-gb/partners',
  'Not publicly documented for affiliate reporting',
  'No publicly documented affiliate reporting API',
  'Not publicly documented — confirm directly with CMC Markets partnership desk',
  'Partner statements / portal exports (importable into YMG via CSV or structured email)',
  'Direct partnership approval and regional financial promotion sign-off',
  'Not publicly documented',
  'not_configured',
  date('now'),
  'CMC Markets publishes institutional/partner contact routes but no open affiliate reporting API documentation.',
  'Confirm whether CMC Markets accepts independent UK publisher affiliates (individual or Topquest Limited) and what reporting format is supplied.',
  'CMC Markets Connect institutional liquidity/trading APIs are trading execution APIs — NOT affiliate reporting APIs.'
FROM brokers WHERE slug = 'cmc-markets';

INSERT OR IGNORE INTO broker_api_discovery (
  broker_id, affiliate_tech_provider, api_availability, api_docs_url, auth_method,
  available_api_operations, webhook_postback_availability, reporting_export_capabilities,
  credential_requirements, known_integration_costs, connection_status, last_verified_at,
  supporting_evidence, outstanding_enquiries, trading_api_distinction_note
)
SELECT id,
  'XTB Partnership Programme (proprietary partner portal)',
  'not_publicly_documented',
  'https://www.xtb.com/int/partnership',
  'Not publicly documented for affiliate reporting',
  'No publicly documented affiliate reporting API',
  'Not publicly documented — confirm directly with XTB partner desk',
  'Partner portal dashboard and periodic statements (importable into YMG)',
  'Approved XTB Partnership account; confirm reporting export options directly',
  'Not publicly documented',
  'not_configured',
  date('now'),
  'XTB Partnership pages describe partner tracking and payouts without publishing a public affiliate API specification.',
  'Confirm individual/corporate UK publisher eligibility with XTB and whether automated reporting or S2S postbacks exist.',
  'XTB legacy xStation API was a client trading API (now discontinued/restricted), completely separate from partner/affiliate reporting.'
FROM brokers WHERE slug = 'xtb';
