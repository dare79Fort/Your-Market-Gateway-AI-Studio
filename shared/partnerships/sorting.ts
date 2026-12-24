// Phase 4B.6 — Shared Broker Partnership Directory Sorting
// Zero Node-only dependencies: shared by Express, Cloudflare Worker, and React Admin UI.

import {
  mapLifecycleToSimpleStatus,
  type BrokerAffiliateIntelligenceRecord,
  type EligibilityStatus,
  type SimplePartnershipStatus,
} from './types.ts';

export type DirectorySortColumn =
  | 'broker'
  | 'priority'
  | 'corporate_eligibility'
  | 'individual_eligibility'
  | 'network'
  | 'link_status'
  | 'status'
  | 'followup';

export type DirectorySortDirection = 'asc' | 'desc';

export interface DirectorySortSpec {
  column: DirectorySortColumn;
  direction: DirectorySortDirection;
}

export const DEFAULT_DIRECTORY_SORT: DirectorySortSpec = {
  column: 'priority',
  direction: 'desc',
};

export const DEFAULT_DIRECTORY_SORT_BY = 'priority_desc';

export const DIRECTORY_SORT_COLUMN_LABELS: Record<DirectorySortColumn, string> = {
  broker: 'Broker & Programme',
  priority: 'Priority Score',
  corporate_eligibility: 'Corporate Eligibility',
  individual_eligibility: 'Individual Eligibility',
  network: 'Network / Registration Route',
  link_status: 'Affiliate Link Status',
  status: 'Partnership Status',
  followup: 'Follow-Up Date',
};

// Meaningful business rank for corporate/individual eligibility (best/most actionable first in ASC)
const ELIGIBILITY_ORDER: Record<EligibilityStatus, number> = {
  confirmed_accepted: 1,
  accepted_with_conditions: 2,
  direct_confirmation_required: 3,
  research_pending: 4,
  restricted: 5,
  confirmed_unavailable: 6,
};

// Meaningful lifecycle progression rank (active commercial partners first in ASC)
const SIMPLE_STATUS_ORDER: Record<SimplePartnershipStatus, number> = {
  active: 1,
  approved: 2,
  under_review: 3,
  submitted: 4,
  application_in_progress: 5,
  not_applied: 6,
  suspended: 7,
  rejected: 8,
  terminated: 9,
  not_pursuing: 10,
};

export type AffiliateLinkStatusKey = 'live' | 'preserved' | 'suspended' | 'none';

const AFFILIATE_LINK_STATUS_ORDER: Record<AffiliateLinkStatusKey, number> = {
  live: 1,
  preserved: 2,
  suspended: 3,
  none: 4,
};

export function getDirectoryAffiliateLinkStatus(
  row: Pick<BrokerAffiliateIntelligenceRecord, 'active_referral_link_count' | 'preserved_existing_link' | 'lifecycle_state'>
): AffiliateLinkStatusKey {
  if (Number(row.active_referral_link_count || 0) > 0) return 'live';
  if (Boolean(row.preserved_existing_link)) return 'preserved';
  if (row.lifecycle_state === 'partnership_suspended') return 'suspended';
  return 'none';
}

export function getDirectoryNetworkRouteLabel(
  row: Pick<BrokerAffiliateIntelligenceRecord, 'network_name' | 'tracking_platform_name'>
): string {
  if (row.network_name && row.network_name.trim()) return row.network_name.trim();
  if (row.tracking_platform_name && row.tracking_platform_name.trim()) {
    return `Direct (${row.tracking_platform_name.trim()})`;
  }
  return 'Direct';
}

export function getDirectorySimpleStatus(
  row: Pick<
    BrokerAffiliateIntelligenceRecord,
    'simple_status' | 'lifecycle_state' | 'active_referral_link_count' | 'preserved_existing_link'
  >
): SimplePartnershipStatus {
  if (row.simple_status) return row.simple_status;
  const hasLive = Number(row.active_referral_link_count || 0) > 0 || Boolean(row.preserved_existing_link);
  return mapLifecycleToSimpleStatus(row.lifecycle_state, hasLive);
}

export function formatDirectorySortBy(spec: DirectorySortSpec): string {
  if (spec.column === 'broker') return spec.direction === 'asc' ? 'name_asc' : 'name_desc';
  if (spec.column === 'status') return spec.direction === 'asc' ? 'state_asc' : 'state_desc';
  return `${spec.column}_${spec.direction}`;
}

export function parseDirectorySortBy(sortBy?: string | null, sortColumn?: string | null, sortDir?: string | null): DirectorySortSpec {
  const validColumns: DirectorySortColumn[] = [
    'broker',
    'priority',
    'corporate_eligibility',
    'individual_eligibility',
    'network',
    'link_status',
    'status',
    'followup',
  ];

  const colParam = (sortColumn || '').trim().toLowerCase();
  if (colParam && (validColumns as string[]).includes(colParam)) {
    const dir: DirectorySortDirection = (sortDir || '').trim().toLowerCase() === 'desc' ? 'desc' : 'asc';
    return { column: colParam as DirectorySortColumn, direction: dir };
  }

  const raw = (sortBy || '').trim().toLowerCase();
  switch (raw) {
    case 'name_asc':
    case 'broker_asc':
      return { column: 'broker', direction: 'asc' };
    case 'name_desc':
    case 'broker_desc':
      return { column: 'broker', direction: 'desc' };
    case 'priority_asc':
      return { column: 'priority', direction: 'asc' };
    case 'priority_desc':
      return { column: 'priority', direction: 'desc' };
    case 'corporate_eligibility_asc':
      return { column: 'corporate_eligibility', direction: 'asc' };
    case 'corporate_eligibility_desc':
      return { column: 'corporate_eligibility', direction: 'desc' };
    case 'individual_eligibility_asc':
      return { column: 'individual_eligibility', direction: 'asc' };
    case 'individual_eligibility_desc':
      return { column: 'individual_eligibility', direction: 'desc' };
    case 'network_asc':
      return { column: 'network', direction: 'asc' };
    case 'network_desc':
      return { column: 'network', direction: 'desc' };
    case 'link_status_asc':
      return { column: 'link_status', direction: 'asc' };
    case 'link_status_desc':
      return { column: 'link_status', direction: 'desc' };
    case 'state_asc':
    case 'status_asc':
      return { column: 'status', direction: 'asc' };
    case 'state_desc':
    case 'status_desc':
      return { column: 'status', direction: 'desc' };
    case 'followup_asc':
      return { column: 'followup', direction: 'asc' };
    case 'followup_desc':
      return { column: 'followup', direction: 'desc' };
    default:
      return { ...DEFAULT_DIRECTORY_SORT };
  }
}

export function isDefaultDirectorySort(spec: DirectorySortSpec): boolean {
  return spec.column === DEFAULT_DIRECTORY_SORT.column && spec.direction === DEFAULT_DIRECTORY_SORT.direction;
}

/**
 * Click a column heading to sort ascending; click again to sort descending.
 */
export function getNextDirectoryColumnSort(
  current: DirectorySortSpec,
  clickedColumn: DirectorySortColumn
): DirectorySortSpec {
  if (current.column !== clickedColumn) {
    return { column: clickedColumn, direction: 'asc' };
  }
  return {
    column: clickedColumn,
    direction: current.direction === 'asc' ? 'desc' : 'asc',
  };
}

function compareText(a: string | null | undefined, b: string | null | undefined): number {
  return (a || '').trim().localeCompare((b || '').trim(), 'en', { sensitivity: 'base' });
}

function compareNumeric(a: unknown, b: unknown): number {
  const numA = Number(a);
  const numB = Number(b);
  const safeA = Number.isFinite(numA) ? numA : 0;
  const safeB = Number.isFinite(numB) ? numB : 0;
  return safeA - safeB;
}

export function sortPartnershipDirectoryRows<
  T extends Partial<BrokerAffiliateIntelligenceRecord> & {
    broker_name?: string;
    programme_name?: string;
    priority_score?: number;
    corporate_eligibility_status?: EligibilityStatus;
    individual_eligibility_status?: EligibilityStatus;
    network_name?: string | null;
    tracking_platform_name?: string;
    active_referral_link_count?: number;
    preserved_existing_link?: boolean;
    lifecycle_state?: BrokerAffiliateIntelligenceRecord['lifecycle_state'];
    simple_status?: SimplePartnershipStatus;
    follow_up_date?: string | null;
  },
>(rows: readonly T[], sortSpecOrBy?: DirectorySortSpec | string | null): T[] {
  const spec =
    typeof sortSpecOrBy === 'string' || !sortSpecOrBy
      ? parseDirectorySortBy(sortSpecOrBy)
      : sortSpecOrBy;
  const dir = spec.direction === 'asc' ? 1 : -1;

  return [...rows].sort((a, b) => {
    const tieBreakName = () => compareText(a.broker_name, b.broker_name);
    const tieBreakPriorityThenName = () =>
      compareNumeric(b.priority_score, a.priority_score) || tieBreakName();

    switch (spec.column) {
      case 'broker': {
        const cmp =
          compareText(a.broker_name, b.broker_name) ||
          compareText(a.programme_name, b.programme_name);
        return cmp * dir;
      }

      case 'priority': {
        // Strictly numeric comparison (never alphabetical)
        const cmp = compareNumeric(a.priority_score, b.priority_score);
        if (cmp !== 0) return cmp * dir;
        return tieBreakName();
      }

      case 'corporate_eligibility': {
        const rankA = a.corporate_eligibility_status ? (ELIGIBILITY_ORDER[a.corporate_eligibility_status] ?? 99) : 99;
        const rankB = b.corporate_eligibility_status ? (ELIGIBILITY_ORDER[b.corporate_eligibility_status] ?? 99) : 99;
        if (rankA !== rankB) return (rankA - rankB) * dir;
        return tieBreakPriorityThenName();
      }

      case 'individual_eligibility': {
        const rankA = a.individual_eligibility_status ? (ELIGIBILITY_ORDER[a.individual_eligibility_status] ?? 99) : 99;
        const rankB = b.individual_eligibility_status ? (ELIGIBILITY_ORDER[b.individual_eligibility_status] ?? 99) : 99;
        if (rankA !== rankB) return (rankA - rankB) * dir;
        return tieBreakPriorityThenName();
      }

      case 'network': {
        const routeA = getDirectoryNetworkRouteLabel({
          network_name: a.network_name,
          tracking_platform_name: a.tracking_platform_name || '',
        });
        const routeB = getDirectoryNetworkRouteLabel({
          network_name: b.network_name,
          tracking_platform_name: b.tracking_platform_name || '',
        });
        const cmp = compareText(routeA, routeB);
        if (cmp !== 0) return cmp * dir;
        return tieBreakName();
      }

      case 'link_status': {
        const rankA = AFFILIATE_LINK_STATUS_ORDER[
          getDirectoryAffiliateLinkStatus({
            active_referral_link_count: a.active_referral_link_count,
            preserved_existing_link: a.preserved_existing_link,
            lifecycle_state: a.lifecycle_state || 'programme_research_pending',
          })
        ];
        const rankB = AFFILIATE_LINK_STATUS_ORDER[
          getDirectoryAffiliateLinkStatus({
            active_referral_link_count: b.active_referral_link_count,
            preserved_existing_link: b.preserved_existing_link,
            lifecycle_state: b.lifecycle_state || 'programme_research_pending',
          })
        ];
        if (rankA !== rankB) return (rankA - rankB) * dir;
        return tieBreakPriorityThenName();
      }

      case 'status': {
        const stA = getDirectorySimpleStatus({
          simple_status: a.simple_status,
          lifecycle_state: a.lifecycle_state || 'programme_research_pending',
          active_referral_link_count: a.active_referral_link_count,
          preserved_existing_link: a.preserved_existing_link,
        });
        const stB = getDirectorySimpleStatus({
          simple_status: b.simple_status,
          lifecycle_state: b.lifecycle_state || 'programme_research_pending',
          active_referral_link_count: b.active_referral_link_count,
          preserved_existing_link: b.preserved_existing_link,
        });
        const rankA = SIMPLE_STATUS_ORDER[stA] ?? 99;
        const rankB = SIMPLE_STATUS_ORDER[stB] ?? 99;
        if (rankA !== rankB) return (rankA - rankB) * dir;
        return tieBreakPriorityThenName();
      }

      case 'followup': {
        const dateA = a.follow_up_date || '';
        const dateB = b.follow_up_date || '';
        // Empty dates always sort last regardless of direction
        if (!dateA && !dateB) return tieBreakName();
        if (!dateA) return 1;
        if (!dateB) return -1;
        const cmp = dateA.localeCompare(dateB);
        if (cmp !== 0) return cmp * dir;
        return tieBreakName();
      }

      default:
        return tieBreakPriorityThenName();
    }
  });
}
