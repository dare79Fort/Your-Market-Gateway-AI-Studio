// Phase 4B — Optional, Modular Impact.com Media Partner API v16 Client
// Zero Node-only dependencies: safe for Express and Cloudflare Workers.
//
// Security guarantees:
// - Credentials (IMPACT_ACCOUNT_SID, IMPACT_AUTH_TOKEN) are read ONLY from server-side
//   environment variables / Cloudflare Worker secrets. Never persisted in DB or frontend.
// - Hardcoded HTTPS endpoint allowlist (https://api.impact.com) prevents SSRF.
// - Fail-closed by default: when credentials are absent, mode is 'not_connected' and ZERO
//   simulated records are returned or written. Mock mode is strictly restricted to explicit
//   development/testing opt-in (`allowMock: true`).
// - Generated tracking links are strictly stored as drafts; never auto-published.

import type { ImpactIntegrationStatus } from './types.ts';

const IMPACT_API_BASE = 'https://api.impact.com';
const IMPACT_API_VERSION = 'Media Partner REST API v16';
const SAFE_ID_REGEX = /^[A-Za-z0-9_-]{1,64}$/;
const NOT_CONNECTED_ERROR =
  'Impact.com API is Not Connected. Configure IMPACT_ACCOUNT_SID and IMPACT_AUTH_TOKEN as server-side secrets to enable live integration.';

export interface ImpactClientConfig {
  accountSid?: string;
  authToken?: string;
  /** Strictly restricted to development & automated testing. MUST be false/omitted in production. */
  allowMock?: boolean;
}

export interface ImpactCampaignSummary {
  externalId: string;
  name: string;
  programType?: string;
  contractStatus: string;
  insertionOrderStatus: string;
  trackingLink: string;
  publicTermsUri: string;
  contractUri: string;
  advertiserUrl: string;
  reusabilityNote: string;
  matchedBrokerSlugHint: string;
}

export interface ImpactContractSummary {
  externalId: string;
  campaignId: string;
  campaignName: string;
  status: string;
  startDate: string;
  endDate: string;
  commercialTermsSummary: string;
  matchedBrokerSlugHint: string;
}

export interface ImpactTrackingLinkResult {
  externalId: string;
  programId: string;
  programName: string;
  trackingUrl: string;
  deepLink: string;
  subId1: string;
  sharedId: string;
  mode: 'live' | 'mock';
  draftOnlyNote: string;
}

export interface ImpactConnectionTestResult {
  ok: boolean;
  mode: 'live' | 'mock' | 'not_connected';
  accountSidPreview: string;
  httpStatus: number;
  message: string;
  rateLimitRemaining?: string | null;
  checkedAt: string;
}

export const IMPACT_MINIMUM_PERMISSIONS: ImpactIntegrationStatus['requiredPermissions'] = [
  {
    action: 'Test Connection',
    endpoint: 'GET /Mediapartners/{AccountSID}/Campaigns?PageSize=1',
    permission: 'Programs / Campaigns — Read (GET)',
  },
  {
    action: 'Sync Joined Programmes',
    endpoint: 'GET /Mediapartners/{AccountSID}/Campaigns?PageSize=100',
    permission: 'Programs / Campaigns — Read (GET)',
  },
  {
    action: 'Sync Partnerships & Contracts',
    endpoint: 'GET /Mediapartners/{AccountSID}/Contracts?PageSize=100',
    permission: 'Contracts — Read (GET)',
  },
  {
    action: 'Generate Draft Tracking Link',
    endpoint: 'POST /Mediapartners/{AccountSID}/Programs/{ProgramId}/TrackingLinks',
    permission: 'Tracking Links — Write (POST) + Active Approved Brand Contract',
  },
];

export const IMPACT_VERIFIED_CAPABILITIES: string[] = [
  'Test API connectivity against Impact.com Media Partner REST API v16 (HTTP Basic Auth)',
  'Synchronise joined brand programmes via the active v16 Programs/Campaigns endpoint (GET /Mediapartners/{AccountSID}/Campaigns)',
  'Synchronise active and pending partnership contracts (GET /Mediapartners/{AccountSID}/Contracts)',
  'Generate owner-requested custom/deep tracking links as DRAFTS via the v16 Programs endpoint (POST /Mediapartners/{AccountSID}/Programs/{ProgramId}/TrackingLinks)',
];

export const IMPACT_VERIFIED_LIMITATIONS: string[] = [
  'Impact.com does NOT provide a public Media Partner API endpoint to submit new broker programme applications or accept legal contracts — apply and accept terms inside the Impact.com Partner Marketplace UI using YMG assisted application packages.',
  'Impact.com rebranded Campaigns to Programs conceptually while retaining GET /Mediapartners/{AccountSID}/Campaigns as the active v16 REST path for listing joined programmes (not deprecated; v16 adds the Type field). Tracking link creation uses POST /Programs/{ProgramId}/TrackingLinks.',
  'API rate limit on Campaigns, Contracts, and TrackingLinks is 1,000 requests/hour (free for approved Media Partners); custom vanity tracking links have an account cap of 5,000 links.',
  'In production, missing API credentials show "Not Connected" and block all sync/link actions. Generated or synchronised tracking links are ALWAYS stored as drafts in YMG and NEVER become public without explicit owner publication.',
];

export function maskAccountSid(sid?: string, allowMock = false): string {
  const clean = (sid || '').trim();
  if (!clean) return allowMock ? 'Not configured (Mocked Dev/Test Mode)' : 'Not Connected';
  if (clean.length <= 6) return `${clean.slice(0, 2)}••••`;
  return `${clean.slice(0, 4)}••••${clean.slice(-4)}`;
}

export function isImpactConfigured(config: ImpactClientConfig): boolean {
  const sid = (config.accountSid || '').trim();
  const token = (config.authToken || '').trim();
  return Boolean(sid && token && SAFE_ID_REGEX.test(sid));
}

export function buildImpactStatus(
  config: ImpactClientConfig,
  counts: ImpactIntegrationStatus['counts'],
  lastSyncedAt: string | null
): ImpactIntegrationStatus {
  const configured = isImpactConfigured(config);
  const allowMock = Boolean(config.allowMock);
  const mode: ImpactIntegrationStatus['mode'] = configured ? 'live' : allowMock ? 'mock' : 'not_connected';
  return {
    provider: 'impact',
    configured,
    mode,
    accountSidPreview: maskAccountSid(config.accountSid, allowMock),
    apiBaseUrl: `${IMPACT_API_BASE}/Mediapartners/{AccountSID}`,
    apiVersion: IMPACT_API_VERSION,
    lastSyncedAt,
    counts,
    capabilities: IMPACT_VERIFIED_CAPABILITIES,
    limitations: IMPACT_VERIFIED_LIMITATIONS,
    requiredPermissions: IMPACT_MINIMUM_PERMISSIONS,
    securityNote:
      'Credentials (IMPACT_ACCOUNT_SID and IMPACT_AUTH_TOKEN) are read exclusively from server-side environment variables / Cloudflare Worker secrets and are never stored in the database, Git repository, or browser.',
  };
}

function encodeBasicAuth(sid: string, token: string): string {
  const raw = `${sid}:${token}`;
  if (typeof btoa === 'function') {
    return `Basic ${btoa(raw)}`;
  }
  return `Basic ${Buffer.from(raw, 'utf8').toString('base64')}`;
}

async function impactFetchJson<T>(
  config: ImpactClientConfig,
  relativePath: string,
  options?: { method?: 'GET' | 'POST'; body?: Record<string, unknown> }
): Promise<{ ok: boolean; status: number; data?: T; error?: string; rateLimitRemaining?: string | null }> {
  const sid = (config.accountSid || '').trim();
  const token = (config.authToken || '').trim();
  if (!SAFE_ID_REGEX.test(sid)) {
    return { ok: false, status: 400, error: 'Invalid IMPACT_ACCOUNT_SID format.' };
  }
  if (!relativePath.startsWith('/')) {
    return { ok: false, status: 400, error: 'Invalid Impact.com API path.' };
  }

  const url = `${IMPACT_API_BASE}/Mediapartners/${encodeURIComponent(sid)}${relativePath}`;
  const method = options?.method || 'GET';
  const headers: Record<string, string> = {
    Accept: 'application/json',
    Authorization: encodeBasicAuth(sid, token),
  };
  let bodyStr: string | undefined;
  if (method === 'POST' && options?.body) {
    headers['Content-Type'] = 'application/json';
    bodyStr = JSON.stringify(options.body);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(url, {
      method,
      headers,
      body: bodyStr,
      signal: controller.signal,
    });
    const rateLimitRemaining =
      response.headers.get('X-RateLimit-Remaining-hour') || response.headers.get('X-RateLimit-Remaining');
    if (!response.ok) {
      let errMsg = `Impact.com API responded with HTTP ${response.status}`;
      if (response.status === 401 || response.status === 403) {
        errMsg = `Impact.com API authorisation failed (HTTP ${response.status}). Verify IMPACT_ACCOUNT_SID, IMPACT_AUTH_TOKEN, and API permissions.`;
      } else if (response.status === 429) {
        const retryAfter = response.headers.get('Retry-After');
        errMsg = `Impact.com API rate limit reached (HTTP 429)${retryAfter ? ` — retry after ${retryAfter}s` : ''}.`;
      }
      return { ok: false, status: response.status, error: errMsg, rateLimitRemaining };
    }
    const data = (await response.json()) as T;
    return { ok: true, status: response.status, data, rateLimitRemaining };
  } catch (err) {
    const msg = err instanceof Error && err.name === 'AbortError'
      ? 'Impact.com API request timed out after 12 seconds.'
      : 'Unable to reach Impact.com API endpoint.';
    return { ok: false, status: 502, error: msg };
  } finally {
    clearTimeout(timer);
  }
}

// --- MOCKED DEVELOPMENT / TESTING DATA (Reflects verified YMG Phase 4B operational state) ---

const MOCK_IMPACT_CAMPAIGNS: ImpactCampaignSummary[] = [
  {
    externalId: 'mock-impact-pepperstone-21840',
    name: 'Pepperstone Global Affiliate Programme (Mock Sync)',
    contractStatus: 'PENDING',
    insertionOrderStatus: 'Pending Review (up to 5 working days)',
    trackingLink: '',
    publicTermsUri: '/Mediapartners/MOCK/Campaigns/mock-impact-pepperstone-21840/PublicTerms',
    contractUri: '/Mediapartners/MOCK/Campaigns/mock-impact-pepperstone-21840/Contracts',
    advertiserUrl: 'https://pepperstone.com/partners',
    reusabilityNote: 'Applied via "Your Market Gateway" Impact.com account with impact-site-verification confirmed.',
    matchedBrokerSlugHint: 'pepperstone',
  },
  {
    externalId: 'mock-impact-ig-14920',
    name: 'IG Group Affiliate Programme (Mock Sync — Reusability Unconfirmed)',
    contractStatus: 'UNAPPLIED',
    insertionOrderStatus: 'Marketplace Candidate — Confirm Account Reusability',
    trackingLink: '',
    publicTermsUri: '/Mediapartners/MOCK/Campaigns/mock-impact-ig-14920/PublicTerms',
    contractUri: '',
    advertiserUrl: 'https://www.ig.com/uk/introducing-broker-and-affiliates/affiliates',
    reusabilityNote:
      'IG affiliate programme is distinct from IG regulated/institutional Introducing Broker arrangements. Confirm inside Impact.com whether the "Your Market Gateway" publisher account can be reused directly.',
    matchedBrokerSlugHint: 'ig',
  },
];

const MOCK_IMPACT_CONTRACTS: ImpactContractSummary[] = [
  {
    externalId: 'mock-contract-pepperstone-001',
    campaignId: 'mock-impact-pepperstone-21840',
    campaignName: 'Pepperstone Global Affiliate Programme (Mock Sync)',
    status: 'PENDING',
    startDate: 'Pending approval',
    endDate: 'Open-ended upon approval',
    commercialTermsSummary:
      'Pending broker review (up to 5 working days). Indicative CPA schedule and regional FCA/ASIC/CySEC promotional conditions become binding only upon contract activation inside Impact.com.',
    matchedBrokerSlugHint: 'pepperstone',
  },
  {
    externalId: 'mock-contract-ig-002',
    campaignId: 'mock-impact-ig-14920',
    campaignName: 'IG Group Affiliate Programme (Mock Sync)',
    status: 'REQUIRES_CONFIRMATION',
    startDate: 'Not yet applied',
    endDate: 'N/A',
    commercialTermsSummary:
      'Commercial CPA schedule visible upon Impact.com marketplace application review. UK FSMA Section 21 financial promotion compliance mandatory; separate from IG regulated/institutional IB programme.',
    matchedBrokerSlugHint: 'ig',
  },
];

export async function testImpactConnection(config: ImpactClientConfig): Promise<ImpactConnectionTestResult> {
  const checkedAt = new Date().toISOString();
  if (!isImpactConfigured(config)) {
    if (!config.allowMock) {
      return {
        ok: false,
        mode: 'not_connected',
        accountSidPreview: maskAccountSid(config.accountSid, false),
        httpStatus: 503,
        message: NOT_CONNECTED_ERROR,
        rateLimitRemaining: null,
        checkedAt,
      };
    }
    return {
      ok: true,
      mode: 'mock',
      accountSidPreview: maskAccountSid(config.accountSid, true),
      httpStatus: 200,
      message:
        'Mocked development/testing mode active (IMPACT_ACCOUNT_SID and IMPACT_AUTH_TOKEN are not configured). All sync and draft link workflows are operational in safe offline simulation.',
      rateLimitRemaining: '1000 (mock)',
      checkedAt,
    };
  }

  const res = await impactFetchJson<{ Campaigns?: unknown[] }>(config, '/Campaigns?PageSize=1');
  if (!res.ok) {
    return {
      ok: false,
      mode: 'live',
      accountSidPreview: maskAccountSid(config.accountSid, false),
      httpStatus: res.status,
      message: res.error || 'Impact.com connection test failed.',
      rateLimitRemaining: res.rateLimitRemaining,
      checkedAt,
    };
  }

  return {
    ok: true,
    mode: 'live',
    accountSidPreview: maskAccountSid(config.accountSid, false),
    httpStatus: res.status,
    message: 'Connected to Impact.com Media Partner REST API v16 successfully.',
    rateLimitRemaining: res.rateLimitRemaining,
    checkedAt,
  };
}

export async function fetchImpactCampaigns(
  config: ImpactClientConfig
): Promise<{ ok: boolean; mode: 'live' | 'mock' | 'not_connected'; campaigns: ImpactCampaignSummary[]; error?: string }> {
  if (!isImpactConfigured(config)) {
    if (!config.allowMock) {
      return { ok: false, mode: 'not_connected', campaigns: [], error: NOT_CONNECTED_ERROR };
    }
    return { ok: true, mode: 'mock', campaigns: MOCK_IMPACT_CAMPAIGNS };
  }

  const res = await impactFetchJson<{ Campaigns?: Array<Record<string, unknown>> }>(
    config,
    '/Campaigns?PageSize=100'
  );
  if (!res.ok) {
    return { ok: false, mode: 'live', campaigns: [], error: res.error };
  }

  const rawList = Array.isArray(res.data?.Campaigns) ? res.data!.Campaigns! : [];
  const campaigns: ImpactCampaignSummary[] = rawList.map((item) => {
    const id = String(item.CampaignId ?? item.Id ?? '');
    const name = String(item.CampaignName ?? item.AdvertiserName ?? `Program ${id}`);
    return {
      externalId: id,
      name,
      programType: typeof item.Type === 'string' ? item.Type : '',
      contractStatus: String(item.ContractStatus ?? item.InsertionOrderStatus ?? 'UNKNOWN'),
      insertionOrderStatus: String(item.InsertionOrderStatus ?? item.ContractStatus ?? ''),
      trackingLink: typeof item.TrackingLink === 'string' ? item.TrackingLink : '',
      publicTermsUri: typeof item.PublicTermsUri === 'string' ? item.PublicTermsUri : '',
      contractUri: typeof item.ContractUri === 'string' ? item.ContractUri : '',
      advertiserUrl: typeof item.CampaignUrl === 'string' ? item.CampaignUrl : '',
      reusabilityNote: 'Synced live from Impact.com v16 /Campaigns (Programs).',
      matchedBrokerSlugHint: name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
    };
  });

  return { ok: true, mode: 'live', campaigns };
}

export async function fetchImpactContracts(
  config: ImpactClientConfig
): Promise<{ ok: boolean; mode: 'live' | 'mock' | 'not_connected'; contracts: ImpactContractSummary[]; error?: string }> {
  if (!isImpactConfigured(config)) {
    if (!config.allowMock) {
      return { ok: false, mode: 'not_connected', contracts: [], error: NOT_CONNECTED_ERROR };
    }
    return { ok: true, mode: 'mock', contracts: MOCK_IMPACT_CONTRACTS };
  }

  const res = await impactFetchJson<{ Contracts?: Array<Record<string, unknown>> }>(
    config,
    '/Contracts?PageSize=100'
  );
  if (!res.ok) {
    return { ok: false, mode: 'live', contracts: [], error: res.error };
  }

  const rawList = Array.isArray(res.data?.Contracts) ? res.data!.Contracts! : [];
  const contracts: ImpactContractSummary[] = rawList.map((item) => {
    const id = String(item.Id ?? item.ContractId ?? '');
    const campaignId = String(item.CampaignId ?? '');
    const campaignName = String(item.CampaignName ?? `Program ${campaignId}`);
    const status = String(item.Status ?? 'UNKNOWN');
    const eventPayouts = Array.isArray(item.EventPayouts) ? item.EventPayouts : [];
    const summaryParts = [
      `Contract Status: ${status}`,
      eventPayouts.length > 0 ? `${eventPayouts.length} payout event rule(s) defined in contract` : 'See Impact.com contract terms for payout schedule',
    ];
    return {
      externalId: id || `contract-${campaignId}`,
      campaignId,
      campaignName,
      status,
      startDate: String(item.StartDate ?? ''),
      endDate: String(item.EndDate ?? ''),
      commercialTermsSummary: summaryParts.join(' · '),
      matchedBrokerSlugHint: campaignName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
    };
  });

  return { ok: true, mode: 'live', contracts };
}

export async function createImpactTrackingLink(
  config: ImpactClientConfig,
  params: {
    programId: string;
    programName?: string;
    deepLink?: string;
    subId1?: string;
    sharedId?: string;
  }
): Promise<{ ok: boolean; mode?: 'live' | 'mock' | 'not_connected'; result?: ImpactTrackingLinkResult; error?: string }> {
  if (!isImpactConfigured(config) && !config.allowMock) {
    return { ok: false, mode: 'not_connected', error: NOT_CONNECTED_ERROR };
  }

  const programId = (params.programId || '').trim();
  if (!programId || !SAFE_ID_REGEX.test(programId)) {
    return { ok: false, error: 'A valid Impact.com Program ID (alphanumeric/hyphen/underscore) is required.' };
  }

  const deepLink = (params.deepLink || '').trim();
  if (deepLink && !/^https:\/\//i.test(deepLink)) {
    return { ok: false, error: 'Optional Deep Link must be a valid https:// URL.' };
  }

  const subId1 = (params.subId1 || 'ymg').trim().slice(0, 64);
  const sharedId = (params.sharedId || 'yourmarketgateway').trim().slice(0, 64);

  if (!isImpactConfigured(config)) {
    const slugPart = programId.replace(/[^a-zA-Z0-9_-]/g, '');
    const mockUrl = `https://mock.impact.example/c/ymg-draft/${encodeURIComponent(slugPart)}?subId1=${encodeURIComponent(subId1)}&sharedid=${encodeURIComponent(sharedId)}`;
    return {
      ok: true,
      mode: 'mock',
      result: {
        externalId: `draft-link-${slugPart}-${Date.now()}`,
        programId,
        programName: params.programName || `Impact Program ${programId}`,
        trackingUrl: mockUrl,
        deepLink,
        subId1,
        sharedId,
        mode: 'mock',
        draftOnlyNote:
          'MOCK DRAFT ONLY — Stored privately for testing. Generated tracking links NEVER become public without explicit owner publication in Affiliate Link Control.',
      },
    };
  }

  const payload: Record<string, unknown> = {
    Type: 'Regular',
    SubId1: subId1,
    SharedId: sharedId,
  };
  if (deepLink) {
    payload.DeepLink = deepLink;
  }

  const res = await impactFetchJson<{ TrackingURL?: string; TrackingUrl?: string }>(
    config,
    `/Programs/${encodeURIComponent(programId)}/TrackingLinks`,
    { method: 'POST', body: payload }
  );

  if (!res.ok) {
    return { ok: false, error: res.error || 'Impact.com tracking link generation failed.' };
  }

  const trackingUrl = res.data?.TrackingURL || res.data?.TrackingUrl || '';
  if (!trackingUrl || !/^https:\/\//i.test(trackingUrl)) {
    return { ok: false, error: 'Impact.com returned an unexpected tracking link response.' };
  }

  return {
    ok: true,
    result: {
      externalId: `live-link-${programId}-${Date.now()}`,
      programId,
      programName: params.programName || `Impact Program ${programId}`,
      trackingUrl,
      deepLink,
      subId1,
      sharedId,
      mode: 'live',
      draftOnlyNote:
        'SAVED AS DRAFT ONLY — Review and explicitly publish via Affiliate Link & Publication Control if/when approved for public display.',
    },
  };
}
