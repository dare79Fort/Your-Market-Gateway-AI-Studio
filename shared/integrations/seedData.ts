// Phase 4B.3 — Credible Seed Data for Priority Broker Affiliate API Discovery
// & Universal Affiliate Provider Connections.
//
// Research integrity rules strictly enforced:
// - Trading APIs (MT4/MT5, cTrader, FIX, OANDA v20, IG Labs, xStation) are explicitly
//   distinguished from Affiliate/Partner Reporting APIs.
// - No broker is marked 'confirmed' solely because it uses a specific affiliate platform.
// - Unverified endpoints, credentials, and capabilities are never invented.

import type { BrokerApiAvailability, ProviderAdapterType, ProviderConnectionStatus } from './types.ts';

export interface SeedBrokerApiDiscovery {
  brokerSlug: string;
  affiliateTechProvider: string;
  apiAvailability: BrokerApiAvailability;
  apiDocsUrl: string;
  authMethod: string;
  availableApiOperations: string;
  webhookPostbackAvailability: string;
  reportingExportCapabilities: string;
  credentialRequirements: string;
  knownIntegrationCosts: string;
  connectionStatus: ProviderConnectionStatus;
  supportingEvidence: string;
  outstandingEnquiries: string;
  tradingApiDistinctionNote: string;
}

export const SEED_BROKER_API_DISCOVERY: SeedBrokerApiDiscovery[] = [
  {
    brokerSlug: 'pepperstone',
    affiliateTechProvider: 'Impact.com (Media Partner Marketplace; regional Cellxpert/partner portals also exist)',
    apiAvailability: 'confirmed',
    apiDocsUrl: 'https://integrations.impact.com/impact-publisher/reference/overview',
    authMethod: 'HTTP Basic Auth (AccountSID:AuthToken)',
    availableApiOperations:
      'GET /Mediapartners/{AccountSID}/Campaigns (joined programmes), /Contracts, /Actions (conversion/commission reporting), /Reports, POST /Programs/{ProgramId}/TrackingLinks (draft links)',
    webhookPostbackAvailability:
      'Confirmed via Impact.com Action Event Postbacks / Webhooks configurable in Media Partner account settings once approved',
    reportingExportCapabilities: 'REST JSON API, scheduled report exports, CSV/Excel exports in Impact.com portal',
    credentialRequirements:
      'Server-side Cloudflare secrets IMPACT_ACCOUNT_SID and IMPACT_AUTH_TOKEN plus approved Pepperstone contract inside Impact.com',
    knownIntegrationCosts:
      'Free for approved Impact.com Media Partners (rate limit: 1,000 requests/hour on standard endpoints)',
    connectionStatus: 'awaiting_confirmation',
    supportingEvidence:
      'Official Impact.com Media Partner REST API v16 documentation verified. Owner has submitted Pepperstone application through Impact.com with domain verification live.',
    outstandingEnquiries:
      '1) Await Pepperstone approval on Impact.com (up to 5 working days). 2) Generate Impact.com API AccountSID & AuthToken and store as Cloudflare Worker secrets.',
    tradingApiDistinctionNote:
      'Pepperstone trading APIs (cTrader Open API, MT4/MT5, TradingView) are trading execution interfaces only and are separate from the Impact.com Affiliate Reporting API.',
  },
  {
    brokerSlug: 'ig',
    affiliateTechProvider: 'Impact.com (Affiliate Marketplace — separate from IG Institutional/Regulated IB)',
    apiAvailability: 'potentially_available',
    apiDocsUrl: 'https://integrations.impact.com/impact-publisher/reference/overview',
    authMethod: 'HTTP Basic Auth via Impact.com Media Partner REST API v16 (pending IG programme approval)',
    availableApiOperations:
      'Impact.com Media Partner v16 Campaigns, Contracts, Actions, Reports, and TrackingLinks endpoints apply only if IG approves YMG inside Impact.com',
    webhookPostbackAvailability:
      'Available through Impact.com event postbacks if IG affiliate programme approval is granted',
    reportingExportCapabilities: 'Impact.com portal reporting, CSV exports, and REST API upon contract approval',
    credentialRequirements:
      'Approved IG programme contract on Impact.com plus IMPACT_ACCOUNT_SID and IMPACT_AUTH_TOKEN',
    knownIntegrationCosts: 'Free via Impact.com Media Partner API if approved',
    connectionStatus: 'awaiting_confirmation',
    supportingEvidence:
      'IG operates an affiliate programme associated with Impact.com. Publisher marketplace reusability and UK FCA Section 21 financial promotion approval still require direct confirmation.',
    outstandingEnquiries:
      'Confirm whether the existing "Your Market Gateway" Impact.com account can apply to IG directly and confirm FSMA Section 21 promotional requirements.',
    tradingApiDistinctionNote:
      'IG REST & Streaming Trading API (labs.ig.com) is strictly a trading/market-data API and NOT an affiliate reporting API.',
  },
  {
    brokerSlug: 'hfm',
    affiliateTechProvider: 'Proprietary (HFM Affiliates Portal — hfaffiliates.com)',
    apiAvailability: 'confirmed',
    apiDocsUrl: 'https://www.hfaffiliates.com/en/api-documentation',
    authMethod: 'API Key authentication (POST /api/auth/key & API key header per HFM Affiliates API 1.0.0 Swagger)',
    availableApiOperations:
      'GET /api/performance/overall-performance, /api/performance/client-performance, /api/clicks/, /api/clients/, /api/client-trades/, /api/payments/payouts-history, /api/payments/unpaid-commission, /api/rebates/',
    webhookPostbackAvailability:
      'S2S conversion postbacks configurable in partner dashboard — exact parameters to confirm with HFM affiliate manager',
    reportingExportCapabilities: 'Dedicated HFM Affiliates REST API (JSON) plus partner portal CSV/statement exports',
    credentialRequirements:
      'Approved HFM Affiliate account + server-side secret HFM_AFFILIATE_API_KEY and confirmed regional base URL',
    knownIntegrationCosts: 'No separate public API fee documented; requires approved HFM affiliate partnership',
    connectionStatus: 'not_configured',
    supportingEvidence:
      'Official HFM Affiliates API 1.0.0 OpenAPI/Swagger specification documented publicly on hfaffiliates.com covering performance, clicks, payouts, and unpaid commissions.',
    outstandingEnquiries:
      'Submit individual-first affiliate application to HFM, request affiliate API key enablement, and verify exact production base URL for YMG region.',
    tradingApiDistinctionNote:
      'HFM Affiliates API 1.0.0 is a genuine partner/affiliate reporting API, distinct from MT4/MT5 trading platform connections.',
  },
  {
    brokerSlug: 'vantage-fx',
    affiliateTechProvider: 'Cellxpert (Vantage Partners finance tracking stack)',
    apiAvailability: 'potentially_available',
    apiDocsUrl: 'https://cellxpert.com/',
    authMethod: 'Cellxpert REST API Key / Token (subject to broker-level partner enablement)',
    availableApiOperations:
      'Platform-capable of Cellxpert BI/reporting endpoints (clicks, registrations, FTDs, commissions) only if Vantage enables API access for the partner account',
    webhookPostbackAvailability:
      'Cellxpert supports S2S postbacks (afp, event_type, transaction_id, payout, currency) — requires Vantage partner manager enablement',
    reportingExportCapabilities: 'Partner dashboard reporting & CSV exports; API/postback subject to manager approval',
    credentialRequirements:
      'Approved Vantage Partner account + CELLXPERT_API_KEY / broker-specific endpoint + webhook HMAC secret if enabled',
    knownIntegrationCosts: 'No partner API fee publicly advertised; gated behind Vantage affiliate manager approval',
    connectionStatus: 'awaiting_confirmation',
    supportingEvidence:
      'Vantage utilises the Cellxpert partner platform. Per YMG verification policy, platform usage alone does NOT confirm partner API availability until Vantage confirms access.',
    outstandingEnquiries:
      'Ask Vantage Partners desk whether individual affiliate accounts are granted Cellxpert reporting API keys and/or S2S postbacks for clicks, registrations, FTDs, and CPA.',
    tradingApiDistinctionNote:
      'Distinct from MT4/MT5/FIX trading APIs; Cellxpert is strictly a partner attribution/reporting technology.',
  },
  {
    brokerSlug: 'eightcap',
    affiliateTechProvider: 'Cellxpert (Eightcap Partners tracking stack)',
    apiAvailability: 'potentially_available',
    apiDocsUrl: 'https://cellxpert.com/',
    authMethod: 'Cellxpert API Key / S2S Postback (subject to Eightcap partner approval)',
    availableApiOperations:
      'Platform-capable of Cellxpert reporting feeds and postbacks only when enabled by Eightcap affiliate management',
    webhookPostbackAvailability:
      'Cellxpert supports configurable S2S postbacks upon Eightcap affiliate manager activation',
    reportingExportCapabilities: 'Eightcap Partners portal dashboard and CSV report exports',
    credentialRequirements: 'Approved Eightcap Partner account + broker-issued API/postback configuration',
    knownIntegrationCosts: 'No separate fee publicly listed; subject to partner approval',
    connectionStatus: 'awaiting_confirmation',
    supportingEvidence:
      'Eightcap Partners runs on a Cellxpert-based tracking stack. Classified as potentially_available pending direct broker confirmation of partner-level API credentials.',
    outstandingEnquiries:
      'Confirm with Eightcap Partners whether affiliate reporting API access or S2S postbacks are provided to approved UK/international publishers.',
    tradingApiDistinctionNote:
      'Separate from Eightcap TradingView / MT4 / MT5 trading connections.',
  },
  {
    brokerSlug: 'xm',
    affiliateTechProvider: 'Proprietary (XM Partner Personal Area — mypartners.xm.com)',
    apiAvailability: 'awaiting_broker_confirmation',
    apiDocsUrl: 'https://partners.xm.com/',
    authMethod: 'Native S2S postback URL configuration inside Partner Personal Area; REST API unconfirmed',
    availableApiOperations:
      'No public REST affiliate reporting API documented; S2S postback events (registrations, deposits, conversions) configurable inside PPA',
    webhookPostbackAvailability:
      'Confirmed inside XM Partner Personal Area (Marketing Network Integration → Create postbacks)',
    reportingExportCapabilities: 'Partner Personal Area reporting dashboard, CSV exports, and S2S postbacks',
    credentialRequirements:
      'Approved XM Partner account + shared webhook signing secret (YMG_WEBHOOK_SECRET_XM) or CSV import',
    knownIntegrationCosts: 'No fee documented for XM Partner Personal Area postbacks or CSV exports',
    connectionStatus: 'awaiting_confirmation',
    supportingEvidence:
      'XM documentation confirms native S2S postbacks in Partner Personal Area; no public REST reporting API documentation located.',
    outstandingEnquiries:
      'Email ib@xm.com to confirm: (1) whether a partner reporting REST API exists, and (2) supported S2S postback parameters & signing options.',
    tradingApiDistinctionNote:
      'XM trading platforms (MT4/MT5) do not expose affiliate commission reporting; reporting lives in Partner Personal Area.',
  },
  {
    brokerSlug: 'ic-markets',
    affiliateTechProvider: 'IC Partners (icmarketspartners.com — existing operational relationship)',
    apiAvailability: 'awaiting_broker_confirmation',
    apiDocsUrl: 'https://www.icmarkets.com/global/en/partnerships/introducing-brokers',
    authMethod: 'Direct confirmation required with IC Partners manager',
    availableApiOperations:
      'No public affiliate reporting REST API documentation located; existing tracking link (https://ic.com/?camp=26058) operates normally via IC Partners portal',
    webhookPostbackAvailability: 'Awaiting direct confirmation from IC Partners manager',
    reportingExportCapabilities: 'Partner portal dashboard reporting & manual CSV/statement exports (importable into YMG)',
    credentialRequirements: 'None required for existing active link; confirm API/postback credentials with partner manager',
    knownIntegrationCosts: 'Not publicly documented',
    connectionStatus: 'awaiting_confirmation',
    supportingEvidence:
      'Owner maintains an active operational affiliate link (https://ic.com/?camp=26058). Public IC Markets documentation does not list an affiliate reporting REST API.',
    outstandingEnquiries:
      'Ask IC Partners manager whether automated S2S postbacks, scheduled reporting feeds, or an affiliate reporting API are available for existing partner accounts.',
    tradingApiDistinctionNote:
      'IC Markets cTrader Open API and FIX API are trading execution APIs only — NOT affiliate reporting APIs.',
  },
  {
    brokerSlug: 'blueberry-markets',
    affiliateTechProvider: 'Blueberry Partners (portal.blueberrymarkets.com — existing operational relationship)',
    apiAvailability: 'awaiting_broker_confirmation',
    apiDocsUrl: 'https://blueberrymarkets.com/partners/',
    authMethod: 'Direct confirmation required with Blueberry Partners manager',
    availableApiOperations:
      'No public affiliate reporting REST API documentation located; existing operational tracking link (https://portal.blueberrymarkets.com/rc/6gklvo990h) active',
    webhookPostbackAvailability: 'Awaiting direct confirmation from Blueberry Partners manager',
    reportingExportCapabilities: 'Partner portal dashboard reporting & CSV exports (importable into YMG)',
    credentialRequirements: 'None required for existing active link; confirm API/postback options with partner desk',
    knownIntegrationCosts: 'Not publicly documented',
    connectionStatus: 'awaiting_confirmation',
    supportingEvidence:
      'Owner maintains an active operational affiliate link (https://portal.blueberrymarkets.com/rc/6gklvo990h). No public developer docs for affiliate API.',
    outstandingEnquiries:
      'Confirm with Blueberry Partners whether S2S postbacks, scheduled report emails, or reporting API access can be enabled.',
    tradingApiDistinctionNote:
      'Separate from Blueberry Markets MT4/MT5/TradingView trading platform interfaces.',
  },
  {
    brokerSlug: 'tickmill',
    affiliateTechProvider: 'Tickmill Affiliate Portal (go.tickmill.com / bta= tracking — existing operational relationship)',
    apiAvailability: 'not_publicly_documented',
    apiDocsUrl: 'https://www.tickmill.com/partners/affiliates',
    authMethod: 'Not publicly documented — confirm via affiliates@tickmill.com',
    availableApiOperations:
      'No public affiliate API specification published; existing operational tracking link (https://go.tickmill.com/visit/?bta=37570&brand=tickmill) active',
    webhookPostbackAvailability:
      'Tracking URL uses bta= convention common to finance tracking platforms; S2S postback availability must be confirmed with affiliates@tickmill.com',
    reportingExportCapabilities: 'Affiliate portal dashboard and CSV statement exports (importable into YMG)',
    credentialRequirements: 'None required for existing active link; confirm postback/API options with affiliates@tickmill.com',
    knownIntegrationCosts: 'Not publicly documented',
    connectionStatus: 'awaiting_confirmation',
    supportingEvidence:
      'Owner maintains an active operational affiliate link (https://go.tickmill.com/visit/?bta=37570&brand=tickmill). Per policy, bta= URL convention alone does NOT confirm API access.',
    outstandingEnquiries:
      'Email affiliates@tickmill.com to enquire about S2S conversion postbacks and automated reporting exports for partner ID bta=37570.',
    tradingApiDistinctionNote:
      'Separate from Tickmill MT4/MT5/CQG trading APIs.',
  },
  {
    brokerSlug: 'blackbull-markets',
    affiliateTechProvider: 'BlackBull Partners (partner tracking dashboard)',
    apiAvailability: 'awaiting_broker_confirmation',
    apiDocsUrl: 'https://blackbull.com/en/partners/',
    authMethod: 'Gated behind approved partner portal login; confirm API/postback auth with manager',
    availableApiOperations:
      'Partner dashboard reporting confirmed; REST reporting API specification not publicly published',
    webhookPostbackAvailability:
      'Partner portal documentation references postback tracking inside approved partner accounts — verify exact format with manager',
    reportingExportCapabilities: 'Partner dashboard analytics, CSV exports, and postback configuration upon approval',
    credentialRequirements: 'Approved BlackBull Partners account + manager-issued postback/API credentials',
    knownIntegrationCosts: 'Not publicly documented',
    connectionStatus: 'not_configured',
    supportingEvidence:
      'BlackBull Partners portal offers partner analytics and postbacks inside authenticated portal; public API docs are not openly published.',
    outstandingEnquiries:
      'Confirm individual affiliate eligibility and request postback/reporting API documentation from BlackBull Partners.',
    tradingApiDistinctionNote:
      'Distinct from BlackBull FIX/MT4/MT5/cTrader trading APIs.',
  },
  {
    brokerSlug: 'fusion-markets',
    affiliateTechProvider: 'Fusion Markets Partner Portal (proprietary/self-service dashboard)',
    apiAvailability: 'not_publicly_documented',
    apiDocsUrl: 'https://fusionmarkets.com/partners',
    authMethod: 'Not publicly documented',
    availableApiOperations: 'No publicly documented affiliate REST API; partner dashboard provides referral analytics',
    webhookPostbackAvailability: 'Not publicly documented — confirm during onboarding',
    reportingExportCapabilities: 'Self-service partner dashboard & downloadable reports (CSV importable into YMG)',
    credentialRequirements: 'Approved Fusion Markets partner account; confirm reporting automation options directly',
    knownIntegrationCosts: 'Not publicly documented',
    connectionStatus: 'not_configured',
    supportingEvidence:
      'Official Fusion Markets partner pages describe partner dashboard tracking without publishing a public affiliate API.',
    outstandingEnquiries:
      'Check individual affiliate onboarding and ask whether S2S postbacks or scheduled CSV/API reporting are supported.',
    tradingApiDistinctionNote:
      'Separate from Fusion Markets MT4/MT5/cTrader trading platform APIs.',
  },
  {
    brokerSlug: 'oanda',
    affiliateTechProvider: 'OANDA Partner Programme (regional partner portal / Cellxpert stack reported)',
    apiAvailability: 'not_publicly_documented',
    apiDocsUrl: 'https://www.oanda.com/uk-en/trading/partnerships/',
    authMethod: 'Not publicly documented for affiliate reporting',
    availableApiOperations:
      'No public affiliate reporting REST API documentation located; confirm during partner application',
    webhookPostbackAvailability: 'Not publicly documented — confirm with OANDA partner team',
    reportingExportCapabilities: 'Partner portal reporting & statement exports (CSV/email importable into YMG)',
    credentialRequirements: 'Approved OANDA partner agreement + regional compliance review',
    knownIntegrationCosts: 'Not publicly documented',
    connectionStatus: 'not_configured',
    supportingEvidence:
      'OANDA public developer portal documents trading APIs only; affiliate reporting API details are not publicly published.',
    outstandingEnquiries:
      'Confirm OANDA UK/international affiliate availability (individual vs corporate) and ask whether automated partner reporting or postbacks are offered.',
    tradingApiDistinctionNote:
      'CRITICAL DISTINCTION: OANDA v20 REST & Streaming API (developer.oanda.com) is strictly a Trading & Market Pricing API — NOT an Affiliate Reporting API.',
  },
  {
    brokerSlug: 'cmc-markets',
    affiliateTechProvider: 'Direct / Enterprise Partner Programme (regional network/enterprise onboarding)',
    apiAvailability: 'not_publicly_documented',
    apiDocsUrl: 'https://www.cmcmarkets.com/en-gb/partners',
    authMethod: 'Not publicly documented for affiliate reporting',
    availableApiOperations: 'No publicly documented affiliate reporting API',
    webhookPostbackAvailability: 'Not publicly documented — confirm directly with CMC Markets partnership desk',
    reportingExportCapabilities: 'Partner statements / portal exports (importable into YMG via CSV or structured email)',
    credentialRequirements: 'Direct partnership approval and regional financial promotion sign-off',
    knownIntegrationCosts: 'Not publicly documented',
    connectionStatus: 'not_configured',
    supportingEvidence:
      'CMC Markets publishes institutional/partner contact routes but no open affiliate reporting API documentation.',
    outstandingEnquiries:
      'Confirm whether CMC Markets accepts independent UK publisher affiliates (individual or Topquest Limited) and what reporting format is supplied.',
    tradingApiDistinctionNote:
      'CMC Markets Connect institutional liquidity/trading APIs are trading execution APIs — NOT affiliate reporting APIs.',
  },
  {
    brokerSlug: 'xtb',
    affiliateTechProvider: 'XTB Partnership Programme (proprietary partner portal)',
    apiAvailability: 'not_publicly_documented',
    apiDocsUrl: 'https://www.xtb.com/int/partnership',
    authMethod: 'Not publicly documented for affiliate reporting',
    availableApiOperations: 'No publicly documented affiliate reporting API',
    webhookPostbackAvailability: 'Not publicly documented — confirm directly with XTB partner desk',
    reportingExportCapabilities: 'Partner portal dashboard and periodic statements (importable into YMG)',
    credentialRequirements: 'Approved XTB Partnership account; confirm reporting export options directly',
    knownIntegrationCosts: 'Not publicly documented',
    connectionStatus: 'not_configured',
    supportingEvidence:
      'XTB Partnership pages describe partner tracking and payouts without publishing a public affiliate API specification.',
    outstandingEnquiries:
      'Confirm individual/corporate UK publisher eligibility with XTB and whether automated reporting or S2S postbacks exist.',
    tradingApiDistinctionNote:
      'XTB legacy xStation API was a client trading API (now discontinued/restricted), completely separate from partner/affiliate reporting.',
  },
];

export interface SeedProviderConnection {
  providerKey: string;
  displayName: string;
  adapterType: ProviderAdapterType;
  brokerSlug: string | null;
  enabled: number;
  connectionStatus: ProviderConnectionStatus;
  scheduleEnabled: number;
  scheduleIntervalMinutes: number;
  baseUrl: string;
  configJson: string;
  secretEnvVarsJson: string;
  capabilitiesJson: string;
  outstandingRequirements: string;
}

export const SEED_PROVIDER_CONNECTIONS: SeedProviderConnection[] = [
  {
    providerKey: 'impact',
    displayName: 'Impact.com Media Partner API v16',
    adapterType: 'impact',
    brokerSlug: null,
    enabled: 0,
    connectionStatus: 'not_configured',
    scheduleEnabled: 0,
    scheduleIntervalMinutes: 360,
    baseUrl: 'https://api.impact.com',
    configJson: JSON.stringify({ apiVersion: 'v16', pageSize: 100 }),
    secretEnvVarsJson: JSON.stringify(['IMPACT_ACCOUNT_SID', 'IMPACT_AUTH_TOKEN']),
    capabilitiesJson: JSON.stringify([
      'Programmes & Contracts sync',
      'Incremental Actions / Conversions reporting sync',
      'Commission & Payout status sync',
      'Draft-only tracking link generation',
    ]),
    outstandingRequirements:
      'Configure IMPACT_ACCOUNT_SID and IMPACT_AUTH_TOKEN as Cloudflare Worker secrets once Pepperstone (or another Impact.com brand) approves the YMG account.',
  },
  {
    providerKey: 'cellxpert',
    displayName: 'Cellxpert Affiliate Platform (REST + S2S Postbacks)',
    adapterType: 'cellxpert',
    brokerSlug: null,
    enabled: 0,
    connectionStatus: 'awaiting_confirmation',
    scheduleEnabled: 0,
    scheduleIntervalMinutes: 360,
    baseUrl: '',
    configJson: JSON.stringify({ supportsPostbacks: true, defaultCurrency: 'USD' }),
    secretEnvVarsJson: JSON.stringify(['CELLXPERT_API_KEY', 'CELLXPERT_API_BASE_URL', 'YMG_WEBHOOK_SECRET_CELLXPERT']),
    capabilitiesJson: JSON.stringify([
      'Broker-specific Cellxpert BI reporting API (when enabled by broker)',
      'Signed S2S postback ingestion (clicks, registrations, FTDs, CPA, rev-share)',
      'Deduplicated transaction storage',
    ]),
    outstandingRequirements:
      'Confirm broker-specific Cellxpert API endpoint and key (e.g., Vantage or Eightcap) with affiliate manager; set CELLXPERT_API_BASE_URL and CELLXPERT_API_KEY as server secrets.',
  },
  {
    providerKey: 'cellxpert:blackbull-markets',
    displayName: 'BlackBull Markets — Cellxpert S2S Postbacks',
    adapterType: 'cellxpert',
    brokerSlug: 'blackbull-markets',
    enabled: 1,
    connectionStatus: 'not_configured',
    scheduleEnabled: 0,
    scheduleIntervalMinutes: 0,
    baseUrl: '/api/integrations/postbacks/cellxpert/blackbull-markets',
    configJson: JSON.stringify({
      kind: 'cellxpert_postback',
      brokerSlug: 'blackbull-markets',
      affiliateId: '43599',
      settlementCurrency: null,
      currencyConfirmed: false,
      commissionModel: 'cpa_plus_sub_affiliate',
      subAffiliateRatePercent: 10,
      commissionEventMode: 'audit_only',
      qualifiedCpaRecognizeEarnings: false,
      requireTransactionIdForCommission: true,
      enabledEvents: {
        lead: true,
        registration: true,
        ftd: true,
        qualified_cpa: true,
        commission: true,
      },
      allowedHttpMethods: ['GET', 'POST'],
      allowedSourceIps: [],
      reconciliationMode: 'postback_indicative_reconcile_statements',
      notes:
        'BlackBull Markets Cellxpert portal (Affiliate ID 43599; country-based CPA + 10% sub-affiliate commission). Settlement currency, Qualified CPA vs Commission behaviour, HTTP delivery method, and optional static egress IPs remain configurable without code changes.',
    }),
    secretEnvVarsJson: JSON.stringify([
      'YMG_CELLXPERT_POSTBACK_TOKEN_BLACKBULL',
      'YMG_POSTBACK_ID_HASH_SECRET',
    ]),
    capabilitiesJson: JSON.stringify([
      'Authenticated Cellxpert S2S postbacks (Lead, Registration, FTD, Qualified CPA, Commission)',
      'Separate persistent pseudonymous ID hashing secret (rotation-safe deduplication)',
      'Currency-confirmed indicative CPA & non-additive Commission overlap safeguards',
    ]),
    outstandingRequirements:
      'Configure YMG_CELLXPERT_POSTBACK_TOKEN_BLACKBULL and YMG_POSTBACK_ID_HASH_SECRET as Cloudflare Worker Secrets; confirm settlement currency, Qualified CPA vs Commission behaviour, HTTP delivery method, and optional static egress IPs with BlackBull Markets.',
  },
  {
    providerKey: 'hfm-direct',
    displayName: 'HFM Affiliates REST API (v1.0.0)',
    adapterType: 'direct_api',
    brokerSlug: 'hfm',
    enabled: 0,
    connectionStatus: 'not_configured',
    scheduleEnabled: 0,
    scheduleIntervalMinutes: 360,
    baseUrl: '',
    configJson: JSON.stringify({ apiSpec: 'HFM Affiliates API 1.0.0', defaultCurrency: 'USD' }),
    secretEnvVarsJson: JSON.stringify(['HFM_AFFILIATE_API_KEY', 'HFM_AFFILIATE_API_BASE_URL']),
    capabilitiesJson: JSON.stringify([
      'Overall performance & clicks retrieval',
      'Payout history & unpaid commission retrieval',
      'Incremental date-window synchronisation',
    ]),
    outstandingRequirements:
      'Complete HFM affiliate registration and obtain HFM_AFFILIATE_API_KEY and regional API base URL from HFM affiliate desk.',
  },
  {
    providerKey: 'direct-broker-api',
    displayName: 'Generic Direct Broker Affiliate API Adapter',
    adapterType: 'direct_api',
    brokerSlug: null,
    enabled: 0,
    connectionStatus: 'not_configured',
    scheduleEnabled: 0,
    scheduleIntervalMinutes: 360,
    baseUrl: '',
    configJson: JSON.stringify({ authHeader: 'Authorization', authScheme: 'Bearer' }),
    secretEnvVarsJson: JSON.stringify(['DIRECT_BROKER_API_KEY']),
    capabilitiesJson: JSON.stringify([
      'Configurable HTTPS JSON reporting endpoint for future direct broker APIs',
      'Strict SSRF/HTTPS URL enforcement & incremental cursor support',
    ]),
    outstandingRequirements:
      'Supply an approved broker HTTPS affiliate reporting endpoint and configure DIRECT_BROKER_API_KEY as a server secret.',
  },
  {
    providerKey: 'affiliate-network-api',
    displayName: 'Generic Affiliate Network API Adapter',
    adapterType: 'network_api',
    brokerSlug: null,
    enabled: 0,
    connectionStatus: 'not_configured',
    scheduleEnabled: 0,
    scheduleIntervalMinutes: 360,
    baseUrl: '',
    configJson: JSON.stringify({ authHeader: 'Authorization', authScheme: 'Bearer' }),
    secretEnvVarsJson: JSON.stringify(['NETWORK_API_KEY']),
    capabilitiesJson: JSON.stringify([
      'Reusable adapter for additional shared affiliate networks (e.g., Partnerize, CJ, Awin, HasOffers)',
      'Multi-broker normalised performance ingestion',
    ]),
    outstandingRequirements:
      'Configure target affiliate network HTTPS endpoint and NETWORK_API_KEY server secret when onboarding an additional network.',
  },
  {
    providerKey: 'webhooks-postbacks',
    displayName: 'Signed S2S Webhooks & Conversion Postbacks',
    adapterType: 'webhook',
    brokerSlug: null,
    enabled: 1,
    connectionStatus: 'not_configured',
    scheduleEnabled: 0,
    scheduleIntervalMinutes: 0,
    baseUrl: '/api/integrations/webhooks/{providerKey}',
    configJson: JSON.stringify({
      signatureHeader: 'X-YMG-Signature',
      timestampHeader: 'X-YMG-Timestamp',
      replayWindowSeconds: 300,
    }),
    secretEnvVarsJson: JSON.stringify(['YMG_WEBHOOK_SECRET']),
    capabilitiesJson: JSON.stringify([
      'Constant-time HMAC-SHA256 signature verification',
      '±300s timestamp replay protection & external_event_id deduplication',
      'Supports XM, Cellxpert, BlackBull, Impact.com, and custom S2S postbacks',
    ]),
    outstandingRequirements:
      'Set YMG_WEBHOOK_SECRET (or provider-specific YMG_WEBHOOK_SECRET_<PROVIDER>) as Cloudflare Worker secrets before registering webhook URLs with brokers.',
  },
  {
    providerKey: 'scheduled-feeds',
    displayName: 'Scheduled Affiliate Reporting Feeds',
    adapterType: 'scheduled_feed',
    brokerSlug: null,
    enabled: 0,
    connectionStatus: 'not_configured',
    scheduleEnabled: 0,
    scheduleIntervalMinutes: 1440,
    baseUrl: '',
    configJson: JSON.stringify({ format: 'json_or_csv' }),
    secretEnvVarsJson: JSON.stringify(['SCHEDULED_FEED_API_KEY']),
    capabilitiesJson: JSON.stringify([
      'Automated Cloudflare Cron Trigger retrieval of scheduled partner JSON/CSV feeds',
      'Per-provider failure isolation & retry backoff',
    ]),
    outstandingRequirements:
      'Configure an approved broker HTTPS reporting feed URL and optional SCHEDULED_FEED_API_KEY secret.',
  },
  {
    providerKey: 'csv-report-import',
    displayName: 'CSV Partner Statement Import',
    adapterType: 'csv_import',
    brokerSlug: null,
    enabled: 1,
    connectionStatus: 'connected',
    scheduleEnabled: 0,
    scheduleIntervalMinutes: 0,
    baseUrl: '/api/admin/integrations/import/csv',
    configJson: JSON.stringify({ format: 'RFC-4180 CSV', deduplicatesByExternalId: true }),
    secretEnvVarsJson: JSON.stringify([]),
    capabilitiesJson: JSON.stringify([
      'Immediate ingestion of portal CSV exports from IC Markets, Blueberry Markets, Tickmill, and any broker without an API',
      'Preserves original reporting currencies & deduplicates repeat uploads',
    ]),
    outstandingRequirements: 'Ready for immediate use — no external API credentials required.',
  },
  {
    providerKey: 'email-derived-import',
    displayName: 'Structured Email-Derived Report Import',
    adapterType: 'email_derived',
    brokerSlug: null,
    enabled: 1,
    connectionStatus: 'connected',
    scheduleEnabled: 0,
    scheduleIntervalMinutes: 0,
    baseUrl: '/api/admin/integrations/import/email',
    configJson: JSON.stringify({ format: 'Structured JSON extracted from broker emails/statements' }),
    secretEnvVarsJson: JSON.stringify([]),
    capabilitiesJson: JSON.stringify([
      'Ingests structured performance & payout summaries derived from broker partner emails or assistant extractions',
      'Strict schema validation, audit trail, and duplicate prevention',
    ]),
    outstandingRequirements: 'Ready for immediate use — no external API credentials required.',
  },
];
