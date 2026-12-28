import heroArchitecture from '../assets/images/ymg_hero_architecture_1796635586632.jpg';
import heroGlobe from '../assets/images/ymg_global_intelligence_globe_1796681462746.jpg';
import regulatoryInstitution from '../assets/images/ymg_regulatory_institution_1796635586716.jpg';
import educationDesk from '../assets/images/ymg_education_desk_1796635587982.jpg';
import globalMarkets from '../assets/images/ymg_global_markets_1796635588955.jpg';

export const YMG_IMAGES = {
  heroArchitecture,
  heroGlobe,
  regulatoryInstitution,
  educationDesk,
  globalMarkets,
} as const;

export class ApiError extends Error {
  status: number;
  isNonJsonResponse: boolean;

  constructor(message: string, status = 0, isNonJsonResponse = false) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.isNonJsonResponse = isNonJsonResponse;
  }
}

export function asArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

async function parseJsonResponse<T>(res: Response, url: string): Promise<T> {
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const isJson = contentType.includes('application/json') || contentType.includes('+json');

  if (!isJson) {
    throw new ApiError(
      `The data service for ${url} returned an unexpected non-JSON response (${res.status}).`,
      res.status,
      true
    );
  }

  let data: unknown;
  try {
    data = await res.json();
  } catch {
    throw new ApiError(
      `The data service for ${url} returned malformed JSON (${res.status}).`,
      res.status,
      true
    );
  }

  if (!res.ok) {
    const errMsg =
      data && typeof data === 'object' && 'error' in data && typeof (data as { error?: unknown }).error === 'string'
        ? (data as { error: string }).error
        : `Request failed (${res.status})`;
    throw new ApiError(errMsg, res.status, false);
  }

  if (data === null || typeof data !== 'object') {
    throw new ApiError(`Unexpected empty payload from ${url}.`, res.status, false);
  }

  return data as T;
}

export function isAbortError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'name' in err &&
    (err as { name?: unknown }).name === 'AbortError'
  );
}

export async function apiGet<T>(
  url: string,
  token?: string | null,
  options?: { signal?: AbortSignal }
): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(url, { headers, signal: options?.signal });
  return parseJsonResponse<T>(res, url);
}

export async function apiSend<T>(
  url: string,
  method: 'POST' | 'PATCH' | 'PUT' | 'DELETE',
  body: unknown,
  token?: string | null
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(url, {
    method,
    headers,
    body: JSON.stringify(body),
  });
  return parseJsonResponse<T>(res, url);
}

export function formatAdmissionLabel(status: string): string {
  switch (status) {
    case 'commercially_eligible':
      return 'Commercially Eligible';
    case 'verified_comparison':
      return 'Verified Comparison Profile';
    case 'informational_listing':
      return 'Informational Listing';
    case 'research_candidate':
      return 'Research Candidate';
    default:
      return status;
  }
}

export function formatEligibilityLabel(status: string): string {
  switch (status) {
    case 'verified_available':
      return 'Verified Availability';
    case 'informational_only':
      return 'Informational Only';
    case 'unverified':
      return 'Eligibility Unverified';
    case 'restricted':
      return 'Restricted Market';
    case 'prohibited':
      return 'Prohibited';
    default:
      return status;
  }
}

export function formatJurisdictionStatus(status: string): string {
  switch (status) {
    case 'verified_comparison':
      return 'Verified Comparison Coverage';
    case 'verified_brokers':
      return 'Verified Broker Availability';
    case 'verified_info':
      return 'Verified Regulatory Info';
    case 'commercial_permitted':
      return 'Commercial Referrals Permitted';
    case 'restricted':
      return 'Restricted / Special Rules';
    case 'research_only':
      return 'Research Only';
    case 'discovered':
      return 'Discovered Jurisdiction';
    default:
      return status;
  }
}

export function statusColorClass(status: string): string {
  switch (status) {
    case 'verified_available':
    case 'verified_comparison':
    case 'commercially_eligible':
    case 'commercial_permitted':
    case 'verified':
    case 'active':
    case 'approved':
      return 'text-[#146C43]';
    case 'informational_listing':
    case 'informational_only':
    case 'verified_brokers':
    case 'verified_info':
    case 'representative_office':
    case 'pending':
    case 'in_review':
    case 'research_only':
    case 'research_candidate':
    case 'unverified':
      return 'text-[#9A5B13]';
    case 'restricted':
    case 'prohibited':
    case 'revoked':
    case 'suspended':
    case 'rejected':
    case 'expired':
    case 'conflicting':
      return 'text-[#B42318]';
    default:
      return 'text-[#5B6472]';
  }
}
