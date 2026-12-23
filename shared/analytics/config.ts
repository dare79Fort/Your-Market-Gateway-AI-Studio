// Phase 4B.4 — Central GA4 Configuration, Hostname/Route Guardrails,
// Event Schema Sanitisation & Marketing Campaign UTM Builder.
// Pure TypeScript module (zero DOM or Node-only dependencies).

export const GA4_CONFIG = {
  accountName: 'Topquest Limited',
  propertyName: 'Your Market Gateway',
  websiteUrl: 'https://yourmarketgateway.com',
  measurementId: 'G-QRQD3J3HT0',
  streamId: '16614438161',
  reportingTimeZone: 'United Kingdom (Europe/London)',
  reportingCurrency: 'GBP',
  dashboardUrl: 'https://analytics.google.com/analytics/web/',
  approvedHostnames: ['yourmarketgateway.com', 'www.yourmarketgateway.com'] as const,
} as const;

export const ALLOWED_UTM_PARAMS = [
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_content',
  'utm_term',
] as const;

export type UtmParamKey = (typeof ALLOWED_UTM_PARAMS)[number];

export type YmgAnalyticsEventName =
  | 'broker_profile_view'
  | 'broker_search'
  | 'broker_comparison'
  | 'jurisdiction_selected'
  | 'affiliate_link_click'
  | 'calculator_view'
  | 'calculator_used'
  | 'education_article_view'
  | 'calculator_guide_view'
  | 'platform_view'
  | 'contact_form_success';

export interface AnalyticsEventDefinition {
  event: YmgAnalyticsEventName;
  purpose: string;
  trigger: string;
  allowedParams: readonly string[];
  privacyNote: string;
}

export const ANALYTICS_EVENT_CATALOG: readonly AnalyticsEventDefinition[] = [
  {
    event: 'broker_profile_view',
    purpose: 'Broker profile engagement',
    trigger: 'Fired once when a published broker profile finishes loading on /brokers/:slug.',
    allowedParams: [
      'broker_slug',
      'broker_name',
      'admission_status',
      'selected_jurisdiction',
      'page_category',
    ],
    privacyNote: 'Uses public broker catalog identifiers and jurisdiction ISO2 code only.',
  },
  {
    event: 'broker_search',
    purpose: 'Broker discovery usage',
    trigger: 'Fired after debounced user-initiated filter or discovery changes on /brokers or /find-a-broker.',
    allowedParams: [
      'search_surface',
      'selected_jurisdiction',
      'product_filter',
      'platform_filter',
      'admission_filter',
      'has_text_query',
      'results_count',
    ],
    privacyNote: 'Raw free-text search strings are never sent to GA4 (only a boolean has_text_query flag).',
  },
  {
    event: 'broker_comparison',
    purpose: 'Broker comparison engagement',
    trigger: 'Fired when a multi-broker comparison view loads or when a visitor adds, replaces, or filters compared brokers.',
    allowedParams: [
      'broker_slugs',
      'broker_count',
      'selected_jurisdiction',
      'comparison_action',
      'differences_only',
    ],
    privacyNote: 'Contains only public broker slugs, count, and jurisdiction context.',
  },
  {
    event: 'jurisdiction_selected',
    purpose: 'Country or jurisdiction selection',
    trigger: 'Fired when a visitor manually changes their country/jurisdiction selector.',
    allowedParams: ['selected_jurisdiction', 'previous_jurisdiction', 'selection_source'],
    privacyNote: 'Automatic geo-detection does not emit this event; records ISO2 country codes only.',
  },
  {
    event: 'affiliate_link_click',
    purpose: 'Outbound broker referral clicks',
    trigger: 'Fired on genuine user clicks of preserved operational affiliate links or owner-managed referral links.',
    allowedParams: [
      'broker_slug',
      'broker_name',
      'link_placement',
      'page_category',
      'selected_jurisdiction',
      'referral_link_category',
      'destination_host',
      'outcome_scope',
    ],
    privacyNote:
      'Measures outbound referral click intent only (outcome_scope="outbound_click_only"). Never represents confirmed broker registrations, funded accounts, or commissions.',
  },
  {
    event: 'calculator_view',
    purpose: 'Trading calculator interest',
    trigger: 'Fired once when a visitor opens a Trader’s Toolkit calculator on /tools/:toolSlug.',
    allowedParams: ['calculator_slug', 'calculator_category', 'selected_jurisdiction'],
    privacyNote: 'Public calculator identifier and selected jurisdiction only.',
  },
  {
    event: 'calculator_used',
    purpose: 'Successful calculator usage',
    trigger: 'Fired (debounced and deduplicated) when a visitor actively interacts with a calculator or loads a worked example.',
    allowedParams: [
      'calculator_slug',
      'calculator_category',
      'selected_jurisdiction',
      'interaction_type',
    ],
    privacyNote:
      'Account balances, risk amounts, lot sizes, prices, and user numeric inputs are strictly excluded.',
  },
  {
    event: 'education_article_view',
    purpose: 'Educational content engagement',
    trigger: 'Fired once when an educational guide finishes loading on /education/:slug.',
    allowedParams: ['article_slug', 'content_category', 'content_type', 'reading_time_minutes'],
    privacyNote: 'Public editorial metadata only.',
  },
  {
    event: 'calculator_guide_view',
    purpose: 'Calculator guide engagement',
    trigger: 'Fired when a visitor opens a dedicated calculator guide (/tools/:toolSlug/guide) or the in-tool guide drawer.',
    allowedParams: ['calculator_slug', 'calculator_category', 'guide_surface'],
    privacyNote: 'Public calculator guide identifier only.',
  },
  {
    event: 'platform_view',
    purpose: 'Trading platform interest',
    trigger: 'Fired on Trading Platforms directory view or when a visitor selects a platform profile to explore brokers.',
    allowedParams: ['platform_slug', 'platform_name', 'platform_type', 'interaction_type'],
    privacyNote: 'Public trading platform catalog metadata only.',
  },
  {
    event: 'contact_form_success',
    purpose: 'Successfully submitted public enquiries',
    trigger: 'Fired only after POST /api/public/contact returns a confirmed success response.',
    allowedParams: ['selected_jurisdiction', 'page_category', 'enquiry_recorded'],
    privacyNote:
      'Visitor name, email address, subject line, and enquiry message contents are strictly never transmitted to GA4.',
  },
] as const;

const EVENT_ALLOWED_PARAM_MAP = new Map<YmgAnalyticsEventName, ReadonlySet<string>>(
  ANALYTICS_EVENT_CATALOG.map((def) => [def.event, new Set(def.allowedParams)])
);

const SENSITIVE_KEY_PATTERN =
  /(email|e_mail|mail|phone|tel|mobile|name$|full_name|first_name|last_name|message|body|subject|password|passwd|secret|token|api_key|apikey|auth|cookie|session|credit|card|cvv|iban|ssn|passport|dob|birth|address|street|postcode|zip|ip$|ip_address|balance|equity|deposit|amount|lot_size|position_size|risk_amount|stop_loss|take_profit|entry_price|account_number|query$|search_term)/i;

const EMAIL_VALUE_PATTERN = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const BEARER_OR_KEY_PATTERN = /(Bearer\s+[A-Za-z0-9._-]{10,}|ymg_ext_[A-Za-z0-9_-]{8,}|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,})/i;
const LONG_DIGIT_RUN_PATTERN = /\b\d{9,}\b/;

/**
 * Strictly restricts live GA4 collection to approved public production hostnames.
 * Excludes localhost, 127.0.0.1, AI Studio preview URLs (*.run.app), preview/dev hosts, and empty hosts.
 */
export function isApprovedProductionHostname(hostname: string | null | undefined): boolean {
  if (!hostname || typeof hostname !== 'string') return false;
  const normalized = hostname.trim().toLowerCase().replace(/:\d+$/, '');
  return (GA4_CONFIG.approvedHostnames as readonly string[]).includes(normalized);
}

/**
 * Excludes Admin Portal pages and private/API routes from all analytics activity.
 */
export function isExcludedAnalyticsPath(pathname: string | null | undefined): boolean {
  if (!pathname || typeof pathname !== 'string') return true;
  const normalized = pathname.trim().toLowerCase();
  if (!normalized.startsWith('/')) return true;
  if (normalized === '/admin' || normalized.startsWith('/admin/')) return true;
  if (normalized === '/api' || normalized.startsWith('/api/')) return true;
  return false;
}

export function classifyPublicPageCategory(pathname: string): string {
  const path = (pathname || '/').trim().toLowerCase().replace(/\/+$/, '') || '/';
  if (path === '/') return 'home';
  if (path === '/brokers') return 'broker_directory';
  if (path.startsWith('/brokers/')) return 'broker_profile';
  if (path === '/find-a-broker') return 'broker_discovery';
  if (path === '/compare') return 'broker_comparison';
  if (path === '/countries' || path.startsWith('/countries/')) return 'jurisdictions';
  if (path === '/regulators' || path.startsWith('/regulators/')) return 'regulators';
  if (path === '/products' || path.startsWith('/products/')) return 'products';
  if (path === '/platforms') return 'platforms';
  if (path === '/tools') return 'tools_hub';
  if (path === '/tools/guides' || /^\/tools\/[^/]+\/guide$/.test(path)) return 'calculator_guide';
  if (path.startsWith('/tools/')) return 'calculator';
  if (path === '/education' || path.startsWith('/education/')) return 'education';
  if (path === '/trader-protection') return 'trader_protection';
  if (path === '/glossary') return 'glossary';
  if (path === '/faq') return 'faq';
  if (path === '/about' || path === '/methodology') return 'corporate_trust';
  if (path.startsWith('/legal/')) return 'legal';
  if (path === '/contact') return 'contact';
  return 'other';
}

export function sanitizeScalarValue(value: unknown): string | number | boolean | undefined {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return undefined;
    return value;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return undefined;
    if (
      EMAIL_VALUE_PATTERN.test(trimmed) ||
      BEARER_OR_KEY_PATTERN.test(trimmed) ||
      LONG_DIGIT_RUN_PATTERN.test(trimmed)
    ) {
      return undefined;
    }
    return trimmed.slice(0, 100);
  }
  return undefined;
}

/**
 * Validates and scrubs event parameters against the event's strict allowlist
 * and removes any potentially sensitive or PII-bearing keys/values.
 */
export function sanitizeEventParams(
  eventName: YmgAnalyticsEventName,
  rawParams?: Record<string, unknown>
): Record<string, string | number | boolean> {
  const allowlist = EVENT_ALLOWED_PARAM_MAP.get(eventName);
  const clean: Record<string, string | number | boolean> = {};
  if (!allowlist || !rawParams) return clean;

  for (const [key, rawVal] of Object.entries(rawParams)) {
    if (!allowlist.has(key)) continue;
    // Allow explicit public non-personal fields broker_name and platform_name
    if (key !== 'broker_name' && key !== 'platform_name' && SENSITIVE_KEY_PATTERN.test(key)) {
      continue;
    }
    const safeVal = sanitizeScalarValue(rawVal);
    if (safeVal !== undefined) {
      clean[key] = safeVal;
    }
  }
  return clean;
}

/**
 * Extracts only approved, non-sensitive UTM campaign parameters from a query string.
 */
export function extractSafeUtmParams(search: string): Partial<Record<UtmParamKey, string>> {
  const result: Partial<Record<UtmParamKey, string>> = {};
  if (!search) return result;
  try {
    const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
    for (const key of ALLOWED_UTM_PARAMS) {
      const val = params.get(key);
      const safe = sanitizeScalarValue(val);
      if (typeof safe === 'string' && safe.length > 0) {
        result[key] = safe;
      }
    }
  } catch {
    return {};
  }
  return result;
}

/**
 * Strips unexpected or sensitive query parameters from page URLs sent to GA4,
 * preserving only the clean path and approved UTM parameters.
 */
export function sanitizeAnalyticsPageUrl(origin: string, pathname: string, search = ''): {
  page_path: string;
  page_location: string;
  utm: Partial<Record<UtmParamKey, string>>;
} {
  const cleanPath = (pathname || '/').split('#')[0] || '/';
  const utm = extractSafeUtmParams(search);
  const cleanParams = new URLSearchParams();
  for (const key of ALLOWED_UTM_PARAMS) {
    if (utm[key]) cleanParams.set(key, utm[key]!);
  }
  const qs = cleanParams.toString();
  const safeOrigin = origin.replace(/\/+$/, '');
  return {
    page_path: qs ? `${cleanPath}?${qs}` : cleanPath,
    page_location: qs ? `${safeOrigin}${cleanPath}?${qs}` : `${safeOrigin}${cleanPath}`,
    utm,
  };
}

/**
 * Detects whether an outbound broker URL is a managed partner referral,
 * a preserved operational affiliate link (e.g., IC Markets, Blueberry Markets, Tickmill),
 * or an informational non-affiliate official link.
 */
export type AffiliateLinkCategory =
  | 'managed_partner_referral'
  | 'preserved_affiliate_link'
  | null;

const PRESERVED_AFFILIATE_URL_PATTERN =
  /[?&](camp|ref|aff|bta|partner|clickid)=|\/rc\/|\/go\/|\/visit\//i;

export function detectAffiliateLinkCategory(
  url: string | null | undefined,
  isManagedReferral = false
): AffiliateLinkCategory {
  if (isManagedReferral) return 'managed_partner_referral';
  if (!url || typeof url !== 'string') return null;
  if (url.startsWith('/api/referrals/go/')) return 'managed_partner_referral';
  if (PRESERVED_AFFILIATE_URL_PATTERN.test(url)) return 'preserved_affiliate_link';
  return null;
}

export function extractSafeDestinationHost(url: string | null | undefined): string {
  if (!url) return 'unknown';
  if (url.startsWith('/api/referrals/go/')) return 'yourmarketgateway.com';
  try {
    const parsed = new URL(url);
    return parsed.hostname.toLowerCase();
  } catch {
    return 'unknown';
  }
}

// --- MARKETING CAMPAIGN UTM URL BUILDER (Sections 7 & 9) ---

export interface CampaignUrlInput {
  path: string;
  utm_source: string;
  utm_medium: string;
  utm_campaign: string;
  utm_content?: string;
  utm_term?: string;
}

export interface CampaignUrlResult {
  ok: boolean;
  url: string;
  error?: string;
  normalizedParams: Partial<Record<UtmParamKey, string>>;
}

function normalizeUtmToken(value: string | undefined): string {
  if (!value) return '';
  const cleaned = value
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '_')
    .replace(/[^a-z0-9._-]/g, '')
    .slice(0, 80);
  if (EMAIL_VALUE_PATTERN.test(value) || BEARER_OR_KEY_PATTERN.test(value)) {
    return '';
  }
  return cleaned;
}

export function buildCampaignUrl(input: CampaignUrlInput): CampaignUrlResult {
  const rawPath = (input.path || '/').trim();
  let pathname = rawPath;

  if (/^https?:\/\//i.test(rawPath)) {
    try {
      const parsed = new URL(rawPath);
      if (!isApprovedProductionHostname(parsed.hostname)) {
        return {
          ok: false,
          url: '',
          error:
            'Campaign URLs must target https://yourmarketgateway.com public pages only (never external broker affiliate URLs).',
          normalizedParams: {},
        };
      }
      pathname = parsed.pathname || '/';
    } catch {
      return {
        ok: false,
        url: '',
        error: 'Provide a valid Your Market Gateway public path such as /brokers or /tools/position-size.',
        normalizedParams: {},
      };
    }
  }

  // Strip any unexpected query parameters or fragments from destination path
  pathname = pathname.split('?')[0].split('#')[0].trim() || '/';
  if (!pathname.startsWith('/')) pathname = `/${pathname}`;

  if (isExcludedAnalyticsPath(pathname)) {
    return {
      ok: false,
      url: '',
      error: 'Admin Portal and API routes cannot be used as marketing campaign landing pages.',
      normalizedParams: {},
    };
  }

  const utm_source = normalizeUtmToken(input.utm_source);
  const utm_medium = normalizeUtmToken(input.utm_medium);
  const utm_campaign = normalizeUtmToken(input.utm_campaign);
  const utm_content = normalizeUtmToken(input.utm_content);
  const utm_term = normalizeUtmToken(input.utm_term);

  if (!utm_source || !utm_medium || !utm_campaign) {
    return {
      ok: false,
      url: '',
      error: 'utm_source, utm_medium, and utm_campaign are required and must contain non-sensitive characters.',
      normalizedParams: {},
    };
  }

  const normalizedParams: Partial<Record<UtmParamKey, string>> = {
    utm_source,
    utm_medium,
    utm_campaign,
  };
  if (utm_content) normalizedParams.utm_content = utm_content;
  if (utm_term) normalizedParams.utm_term = utm_term;

  const qs = new URLSearchParams(normalizedParams as Record<string, string>).toString();
  return {
    ok: true,
    url: `${GA4_CONFIG.websiteUrl}${pathname}?${qs}`,
    normalizedParams,
  };
}

export interface CampaignPreset {
  id: string;
  label: string;
  channel: string;
  description: string;
  input: CampaignUrlInput;
  url: string;
}

const RAW_PRESETS: Array<Omit<CampaignPreset, 'url'>> = [
  {
    id: 'ytm-youtube',
    label: 'Your Trade Mentor — YouTube Channel',
    channel: 'YouTube',
    description: 'Video description link driving viewers to jurisdiction-aware broker comparison.',
    input: {
      path: '/compare',
      utm_source: 'youtube',
      utm_medium: 'video',
      utm_campaign: 'your_trade_mentor_broker_comparison',
      utm_content: 'video_description_cta',
    },
  },
  {
    id: 'ytm-telegram',
    label: 'Your Trade Mentor — Telegram Channel',
    channel: 'Telegram',
    description: 'Community post linking traders to the guided broker discovery tool.',
    input: {
      path: '/find-a-broker',
      utm_source: 'telegram',
      utm_medium: 'community',
      utm_campaign: 'your_trade_mentor_broker_discovery',
      utm_content: 'pinned_post',
    },
  },
  {
    id: 'social-media',
    label: 'Social Media Campaign',
    channel: 'Social',
    description: 'Cross-platform social post promoting the Global Broker Directory.',
    input: {
      path: '/brokers',
      utm_source: 'social',
      utm_medium: 'organic_social',
      utm_campaign: 'regulated_broker_directory',
      utm_content: 'profile_post',
    },
  },
  {
    id: 'email-campaign',
    label: 'Email Newsletter Campaign',
    channel: 'Email',
    description: 'Subscriber digest link pointing to Countries & Jurisdictions research.',
    input: {
      path: '/countries',
      utm_source: 'newsletter',
      utm_medium: 'email',
      utm_campaign: 'regulatory_research_digest',
      utm_content: 'primary_button',
    },
  },
  {
    id: 'education-promo',
    label: 'Educational Content Promotion',
    channel: 'Education',
    description: 'Content campaign introducing traders to the Education Centre & Trader Protection.',
    input: {
      path: '/education',
      utm_source: 'youtube',
      utm_medium: 'organic_content',
      utm_campaign: 'trader_education_guides',
      utm_content: 'education_hub_link',
    },
  },
  {
    id: 'calculator-promo',
    label: 'Trading Calculator Promotion',
    channel: 'Toolkit',
    description: 'Campaign promoting the free Position Size & Risk Calculator.',
    input: {
      path: '/tools/position-size',
      utm_source: 'telegram',
      utm_medium: 'community',
      utm_campaign: 'traders_toolkit_position_size',
      utm_content: 'calculator_spotlight',
    },
  },
];

export const EXAMPLE_CAMPAIGN_PRESETS: readonly CampaignPreset[] = RAW_PRESETS.map((preset) => ({
  ...preset,
  url: buildCampaignUrl(preset.input).url,
}));

export const CAMPAIGN_LANDING_PATHS = [
  { path: '/', label: 'Homepage (/)' },
  { path: '/find-a-broker', label: 'Find a Broker (/find-a-broker)' },
  { path: '/brokers', label: 'Broker Directory (/brokers)' },
  { path: '/compare', label: 'Compare Brokers (/compare)' },
  { path: '/countries', label: 'Countries & Jurisdictions (/countries)' },
  { path: '/regulators', label: 'Regulatory Authorities (/regulators)' },
  { path: '/platforms', label: 'Trading Platforms (/platforms)' },
  { path: '/tools', label: "Trader's Toolkit Hub (/tools)" },
  { path: '/tools/position-size', label: 'Position Size Calculator (/tools/position-size)' },
  { path: '/tools/pip-value', label: 'Pip Value Calculator (/tools/pip-value)' },
  { path: '/tools/margin-leverage', label: 'Margin & Leverage Calculator (/tools/margin-leverage)' },
  { path: '/tools/market-sessions', label: 'Global Market Sessions (/tools/market-sessions)' },
  { path: '/tools/guides', label: 'Toolkit How-To Guides (/tools/guides)' },
  { path: '/education', label: 'Education Centre (/education)' },
  { path: '/trader-protection', label: 'Trader Protection Centre (/trader-protection)' },
] as const;
