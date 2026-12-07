export const YMG_IMAGES = {
  heroArchitecture: '/src/assets/images/ymg_hero_architecture_1796635586632.jpg',
  regulatoryInstitution: '/src/assets/images/ymg_regulatory_institution_1796635586716.jpg',
  educationDesk: '/src/assets/images/ymg_education_desk_1796635587982.jpg',
  globalMarkets: '/src/assets/images/ymg_global_markets_1796635588955.jpg',
} as const;

export async function apiGet<T>(url: string, token?: string | null): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(url, { headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data as T;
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
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data as T;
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
