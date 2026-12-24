// Phase 4B.3 — Automated Partnership Management & Universal Affiliate Integration Types
// Zero Node-only dependencies (safe for Express, Cloudflare Workers, and React frontend).

export type ExternalApiScope =
  | 'partnerships:read'
  | 'partnerships:write'
  | 'partnerships:draft_links';

export type ProviderAdapterType =
  | 'impact'
  | 'cellxpert'
  | 'direct_api'
  | 'network_api'
  | 'webhook'
  | 'scheduled_feed'
  | 'csv_import'
  | 'email_derived';

export type ProviderConnectionStatus =
  | 'not_configured'
  | 'awaiting_confirmation'
  | 'connected'
  | 'error'
  | 'disabled';

export type BrokerApiAvailability =
  | 'confirmed'
  | 'potentially_available'
  | 'awaiting_broker_confirmation'
  | 'not_publicly_documented'
  | 'confirmed_unavailable';

export type VerificationProgressStatus =
  | 'not_started'
  | 'pending'
  | 'id_verified'
  | 'address_verified'
  | 'fully_verified'
  | 'rejected';

export interface ProviderConnectionRecord {
  id: number;
  provider_key: string;
  display_name: string;
  adapter_type: ProviderAdapterType;
  broker_id: number | null;
  broker_slug?: string | null;
  broker_name?: string | null;
  enabled: number;
  connection_status: ProviderConnectionStatus;
  schedule_enabled: number;
  schedule_interval_minutes: number;
  base_url: string;
  config_json: string;
  secret_env_vars_json: string;
  capabilities_json: string;
  outstanding_requirements: string;
  sync_cursor: string;
  last_synced_at: string | null;
  last_success_at: string | null;
  last_error: string;
  consecutive_failures: number;
  next_retry_at: string | null;
  created_at: string;
  updated_at: string;
  // Computed server-side (never contains secret values!)
  configured_secrets?: Array<{ name: string; configured: boolean }>;
  live_ready?: boolean;
}

export interface BrokerApiDiscoveryRecord {
  id: number;
  broker_id: number;
  broker_slug: string;
  broker_name: string;
  affiliate_tech_provider: string;
  api_availability: BrokerApiAvailability;
  api_docs_url: string;
  auth_method: string;
  available_api_operations: string;
  webhook_postback_availability: string;
  reporting_export_capabilities: string;
  credential_requirements: string;
  known_integration_costs: string;
  connection_status: ProviderConnectionStatus;
  last_verified_at: string | null;
  supporting_evidence: string;
  outstanding_enquiries: string;
  trading_api_distinction_note: string;
  created_at: string;
  updated_at: string;
}

export interface AffiliateSyncRunRecord {
  id: number;
  provider_key: string;
  trigger_type: 'manual' | 'scheduled' | 'webhook' | 'csv_import' | 'email_import';
  status: 'running' | 'success' | 'partial' | 'failed' | 'skipped';
  mode: 'live' | 'mock' | 'import' | 'not_connected';
  records_fetched: number;
  records_upserted: number;
  duplicates_skipped: number;
  cursor_before: string;
  cursor_after: string;
  http_status: number | null;
  error_message: string;
  started_at: string;
  completed_at: string | null;
}

export interface AffiliateWebhookEventRecord {
  id: number;
  provider_key: string;
  external_event_id: string;
  event_type: string;
  signature_valid: number;
  payload_hash: string;
  status: 'processed' | 'duplicate' | 'rejected';
  error_message: string;
  received_at: string;
}

export interface ExternalApiTokenSummary {
  id: number;
  name: string;
  token_prefix: string;
  scopes: ExternalApiScope[];
  is_active: number;
  expires_at: string | null;
  last_used_at: string | null;
  created_by_email: string;
  revoked_at: string | null;
  created_at: string;
}

export interface NormalizedPerformanceMetric {
  providerKey: string;
  brokerSlug: string;
  metricDate: string; // YYYY-MM-DD
  externalRecordId: string;
  sourceType: 'api' | 'webhook' | 'csv' | 'email' | 'manual';
  isSimulated: boolean;
  reportingCurrency: string; // 3-char ISO
  clicks: number | null;
  registrations: number | null;
  qualifiedConversions: number | null;
  ftdCount: number | null;
  tradingVolume: number | null;
  cpaCommission: number | null;
  revshareCommission: number | null;
  pendingCommission: number | null;
  approvedCommission: number | null;
  paidCommission: number | null;
  notes?: string;
  rawReference?: string;
}

export interface NormalizedPayoutRecord {
  providerKey: string;
  brokerSlug: string;
  externalPayoutId: string;
  payoutDate: string; // YYYY-MM-DD
  reportingCurrency: string;
  amount: number;
  status: 'pending' | 'approved' | 'paid' | 'reversed';
  paymentMethod: string;
  referenceCode: string;
  isSimulated: boolean;
}

export interface AdapterCredentialsEnv {
  IMPACT_ACCOUNT_SID?: string;
  IMPACT_AUTH_TOKEN?: string;
  CELLXPERT_API_KEY?: string;
  CELLXPERT_API_BASE_URL?: string;
  HFM_AFFILIATE_API_KEY?: string;
  HFM_AFFILIATE_API_BASE_URL?: string;
  DIRECT_BROKER_API_KEY?: string;
  NETWORK_API_KEY?: string;
  SCHEDULED_FEED_API_KEY?: string;
  YMG_WEBHOOK_SECRET?: string;
  YMG_WEBHOOK_SECRET_CELLXPERT?: string;
  YMG_WEBHOOK_SECRET_IMPACT?: string;
  YMG_WEBHOOK_SECRET_XM?: string;
  YMG_WEBHOOK_SECRET_BLACKBULL?: string;
  /** Persistent server-side secret solely for HMAC-SHA256 hashing of pseudonymous client IDs. */
  YMG_POSTBACK_ID_HASH_SECRET?: string;
  /** Broker-specific Cellxpert S2S postback authentication tokens (and optional _PREVIOUS rotation tokens). */
  YMG_CELLXPERT_POSTBACK_TOKEN_BLACKBULL?: string;
  YMG_CELLXPERT_POSTBACK_TOKEN_BLACKBULL_PREVIOUS?: string;
  YMG_CELLXPERT_POSTBACK_TOKEN_BLACKBULL_MARKETS?: string;
  YMG_CELLXPERT_POSTBACK_TOKEN_BLACKBULL_MARKETS_PREVIOUS?: string;
  YMG_CELLXPERT_POSTBACK_TOKEN_TICKMILL?: string;
  YMG_CELLXPERT_POSTBACK_TOKEN_TICKMILL_PREVIOUS?: string;
  YMG_CELLXPERT_POSTBACK_TOKEN_VANTAGE_FX?: string;
  YMG_CELLXPERT_POSTBACK_TOKEN_VANTAGE_FX_PREVIOUS?: string;
  YMG_CELLXPERT_POSTBACK_TOKEN_EIGHTCAP?: string;
  YMG_CELLXPERT_POSTBACK_TOKEN_EIGHTCAP_PREVIOUS?: string;
  YMG_ALLOW_MOCK_IMPACT?: string;
  YMG_ALLOW_MOCK_INTEGRATIONS?: string;
  NODE_ENV?: string;
  /** Allow dynamic broker-scoped Cloudflare Worker secrets (YMG_CELLXPERT_POSTBACK_TOKEN_<BROKER>). */
  [key: string]: string | undefined;
}

export type CellxpertPostbackEventType =
  | 'lead'
  | 'registration'
  | 'ftd'
  | 'qualified_cpa'
  | 'commission';

export type CellxpertCommissionModel =
  | 'cpa_only'
  | 'cpa_plus_sub_affiliate'
  | 'revshare_only'
  | 'hybrid';

export type CellxpertCommissionEventMode =
  | 'audit_only'
  | 'revshare'
  | 'cpa_fallback_if_no_qualified_cpa';

export interface CellxpertBrokerPostbackConfig {
  kind: 'cellxpert_postback';
  brokerSlug: string;
  affiliateId: string;
  settlementCurrency: string | null;
  currencyConfirmed: boolean;
  commissionModel: CellxpertCommissionModel;
  subAffiliateRatePercent: number | null;
  commissionEventMode: CellxpertCommissionEventMode;
  qualifiedCpaRecognizeEarnings: boolean;
  requireTransactionIdForCommission: boolean;
  enabledEvents: Record<CellxpertPostbackEventType, boolean>;
  allowedHttpMethods: Array<'GET' | 'POST'>;
  allowedSourceIps: string[];
  reconciliationMode: 'postback_indicative_reconcile_statements' | 'postback_primary';
  notes: string;
}

export interface CellxpertPostbackUrlTemplate {
  event: CellxpertPostbackEventType;
  label: string;
  enabled: boolean;
  accountingEffect: string;
  urlTemplate: string;
}

export interface CellxpertBrokerOverviewItem {
  providerKey: string;
  brokerSlug: string;
  brokerName: string;
  enabled: boolean;
  connectionStatus: ProviderConnectionStatus;
  config: CellxpertBrokerPostbackConfig;
  secrets: {
    authTokenEnvVar: string;
    authTokenPreviousEnvVar: string;
    authTokenConfigured: boolean;
    authTokenPreviousConfigured: boolean;
    idHashSecretEnvVar: string;
    idHashSecretConfigured: boolean;
    liveReady: boolean;
  };
  endpointPath: string;
  templates: CellxpertPostbackUrlTemplate[];
  eventStats: {
    totalProcessed: number;
    leadCount: number;
    registrationCount: number;
    ftdCount: number;
    qualifiedCpaCount: number;
    commissionAuditCount: number;
    rejectedCount: number;
    lastReceivedAt: string | null;
  };
}

export interface AdapterTestResult {
  ok: boolean;
  providerKey: string;
  status: ProviderConnectionStatus;
  mode: 'live' | 'mock' | 'not_connected';
  httpStatus: number;
  message: string;
  rateLimitRemaining?: string | null;
  checkedAt: string;
}

export interface AdapterSyncResult {
  ok: boolean;
  providerKey: string;
  mode: 'live' | 'mock' | 'not_connected';
  httpStatus: number;
  metrics: NormalizedPerformanceMetric[];
  payouts: NormalizedPayoutRecord[];
  nextCursor: string;
  rateLimited?: boolean;
  retryAfterSeconds?: number;
  error?: string;
  summaryNote?: string;
}

export interface AffiliateProviderAdapter {
  readonly adapterType: ProviderAdapterType;
  testConnection(
    connection: ProviderConnectionRecord,
    env: AdapterCredentialsEnv
  ): Promise<AdapterTestResult>;
  syncIncremental(
    connection: ProviderConnectionRecord,
    env: AdapterCredentialsEnv,
    options?: { startDate?: string; endDate?: string; allowMock?: boolean }
  ): Promise<AdapterSyncResult>;
}

export interface CurrencyTotals {
  currency: string;
  cpaCommission: number | null;
  revshareCommission: number | null;
  pendingCommission: number | null;
  approvedCommission: number | null;
  paidCommission: number | null;
  totalReportedCommission: number | null;
}

export interface UnifiedBrokerReportRow {
  brokerId: number;
  brokerSlug: string;
  brokerName: string;
  providers: string[];
  clicks: number | null;
  registrations: number | null;
  qualifiedConversions: number | null;
  ftdCount: number | null;
  tradingVolume: number | null;
  currencies: CurrencyTotals[];
  latestMetricDate: string | null;
  recordCount: number;
  calculatedDisplayTotal: number | null;
}

export interface UnifiedCommercialReport {
  range: {
    preset: 'daily' | 'weekly' | 'monthly' | 'annual' | 'custom';
    startDate: string;
    endDate: string;
  };
  displayCurrency: string | null;
  conversionMethodologyNote: string;
  fxRatesUsed: Record<string, number> | null;
  includesSimulated: boolean;
  reconciliation: {
    precedenceRule: string;
    suppressedOverlappingWebhookRows: number;
    reconciledBrokerDates: number;
    indicativeWebhookRowsIncluded: number;
  };
  summary: {
    connectedProvidersCount: number;
    brokersWithDataCount: number;
    clicks: number | null;
    registrations: number | null;
    qualifiedConversions: number | null;
    ftdCount: number | null;
    tradingVolume: number | null;
    byCurrency: CurrencyTotals[];
    calculatedDisplayCurrencyTotals: {
      currency: string;
      isCalculatedEstimate: true;
      cpaCommission: number | null;
      revshareCommission: number | null;
      pendingCommission: number | null;
      approvedCommission: number | null;
      paidCommission: number | null;
      unconvertedCurrencies: string[];
    } | null;
  };
  brokers: UnifiedBrokerReportRow[];
  timeline: Array<{
    period: string;
    clicks: number | null;
    registrations: number | null;
    qualifiedConversions: number | null;
    ftdCount: number | null;
    byCurrency: CurrencyTotals[];
  }>;
  payoutHistory: Array<{
    id: number;
    providerKey: string;
    brokerSlug: string;
    brokerName: string;
    externalPayoutId: string;
    payoutDate: string;
    reportingCurrency: string;
    amount: number;
    status: string;
    paymentMethod: string;
    referenceCode: string;
  }>;
}
