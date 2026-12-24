-- Phase 4B.5 — Optional Additive Seed for BlackBull Markets Cellxpert S2S Postbacks
-- Strictly additive & idempotent (INSERT OR IGNORE only).
-- Zero schema alterations required: reuses existing Phase 4B.3 tables
-- (affiliate_provider_connections, affiliate_webhook_events, affiliate_performance_metrics, audit_logs).
-- Preserves all existing owner-entered partnership records, profiles, referral links, and settings.

INSERT OR IGNORE INTO affiliate_provider_connections (
  provider_key,
  display_name,
  adapter_type,
  broker_id,
  enabled,
  connection_status,
  schedule_enabled,
  schedule_interval_minutes,
  base_url,
  config_json,
  secret_env_vars_json,
  capabilities_json,
  outstanding_requirements
)
SELECT
  'cellxpert:blackbull-markets',
  'BlackBull Markets — Cellxpert S2S Postbacks',
  'cellxpert',
  b.id,
  1,
  'not_configured',
  0,
  0,
  '/api/integrations/postbacks/cellxpert/blackbull-markets',
  '{"kind":"cellxpert_postback","brokerSlug":"blackbull-markets","affiliateId":"43599","settlementCurrency":null,"currencyConfirmed":false,"commissionModel":"cpa_plus_sub_affiliate","subAffiliateRatePercent":10,"commissionEventMode":"audit_only","qualifiedCpaRecognizeEarnings":false,"requireTransactionIdForCommission":true,"enabledEvents":{"lead":true,"registration":true,"ftd":true,"qualified_cpa":true,"commission":true},"allowedHttpMethods":["GET","POST"],"allowedSourceIps":[],"reconciliationMode":"postback_indicative_reconcile_statements","notes":"BlackBull Markets Cellxpert portal (Affiliate ID 43599; country-based CPA + 10% sub-affiliate commission). Settlement currency, Qualified CPA vs Commission behaviour, HTTP method, and static egress IPs remain configurable pending broker confirmation."}',
  '["YMG_CELLXPERT_POSTBACK_TOKEN_BLACKBULL","YMG_POSTBACK_ID_HASH_SECRET"]',
  '["Authenticated Cellxpert S2S postbacks (Lead, Registration, FTD, Qualified CPA, Commission)","Separate persistent pseudonymous ID hashing secret (rotation-safe deduplication)","Currency-confirmed indicative CPA & non-additive Commission overlap safeguards"]',
  'Configure YMG_CELLXPERT_POSTBACK_TOKEN_BLACKBULL and YMG_POSTBACK_ID_HASH_SECRET as Cloudflare Worker Secrets; confirm settlement currency, Qualified CPA vs Commission behaviour, HTTP delivery method, and optional static egress IPs with BlackBull Markets.'
FROM brokers b
WHERE b.slug = 'blackbull-markets';
