// Phase 4B.7 — Risk-Based Evidence Freshness Calculator & Policy Loader
// Preserves actual per-record verification dates. Never assumes a fixed date or resets dates automatically.

import type { YmgAsyncDb } from '../../worker/db.ts';
import type {
  EvidenceReviewPolicyRecord,
  FreshnessEvaluation,
  FreshnessStatus,
  ReviewPolicyCategoryKey,
} from './types.ts';

export const DEFAULT_REVIEW_POLICIES: Record<
  ReviewPolicyCategoryKey,
  {
    display_name: string;
    review_interval_days: number;
    approaching_window_days: number;
    priority_rank: number;
    description: string;
  }
> = {
  regulatory_licence_status: {
    display_name: 'Regulatory licence status',
    review_interval_days: 30,
    approaching_window_days: 7,
    priority_rank: 10,
    description: 'Regulator register verification, licence numbers, permissions, and suspension/revocation status.',
  },
  active_affiliate_jurisdiction_eligibility: {
    display_name: 'Active affiliate broker jurisdiction eligibility',
    review_interval_days: 30,
    approaching_window_days: 7,
    priority_rank: 15,
    description: 'Jurisdiction client eligibility and legal entity mapping for brokers with active or approved affiliate links.',
  },
  restricted_prohibited_jurisdictions: {
    display_name: 'Restricted or prohibited jurisdictions',
    review_interval_days: 30,
    approaching_window_days: 7,
    priority_rank: 20,
    description: 'Countries where broker onboarding or financial promotion is restricted or prohibited.',
  },
  affiliate_promotional_permissions: {
    display_name: 'Affiliate promotional permissions',
    review_interval_days: 30,
    approaching_window_days: 7,
    priority_rank: 25,
    description: 'Country-specific affiliate marketing and financial promotion permissions and exclusions.',
  },
  other_broker_jurisdiction_eligibility: {
    display_name: 'Other broker jurisdiction eligibility',
    review_interval_days: 90,
    approaching_window_days: 14,
    priority_rank: 40,
    description: 'Jurisdiction eligibility for informational or non-active-affiliate brokers.',
  },
  cpa_rates_commercial_terms: {
    display_name: 'CPA rates and commercial terms',
    review_interval_days: 90,
    approaching_window_days: 14,
    priority_rank: 50,
    description: 'Confirmed CPA country tiers, revshare schedules, and qualifying deposit/trading terms.',
  },
  broker_products_trading_conditions: {
    display_name: 'Broker products and trading conditions',
    review_interval_days: 90,
    approaching_window_days: 14,
    priority_rank: 60,
    description: 'Instrument availability, leverage caps, spreads, accounts, and trading platform specifications.',
  },
  corporate_info_headquarters: {
    display_name: 'Corporate information and headquarters',
    review_interval_days: 180,
    approaching_window_days: 21,
    priority_rank: 75,
    description: 'Corporate group structure, headquarters, official websites, and contact details.',
  },
  general_educational_content: {
    display_name: 'General educational content',
    review_interval_days: 365,
    approaching_window_days: 30,
    priority_rank: 90,
    description: 'Evergreen educational guides, glossary definitions, and general trading reference material.',
  },
};

export const REVIEW_POLICY_KEYS = Object.keys(DEFAULT_REVIEW_POLICIES) as ReviewPolicyCategoryKey[];

export function normalizeIsoDate(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = String(raw).trim();
  const match = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
  if (!match) return null;
  const d = new Date(`${match[1]}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime())) return null;
  return match[1];
}

export function addDaysIso(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + Math.trunc(days));
  return d.toISOString().slice(0, 10);
}

export function diffDaysIso(fromIso: string, toIso: string): number {
  const a = Date.parse(`${fromIso}T00:00:00.000Z`);
  const b = Date.parse(`${toIso}T00:00:00.000Z`);
  return Math.round((b - a) / 86_400_000);
}

/**
 * Calculates deterministic freshness from an individual record's actual last verified date.
 * Never invents or assumes a verification date.
 */
export function calculateEvidenceFreshness(input: {
  lastVerifiedAt: string | null | undefined;
  reviewIntervalDays: number;
  approachingWindowDays?: number;
  nowDate?: string;
}): FreshnessEvaluation {
  const today = normalizeIsoDate(input.nowDate) || new Date().toISOString().slice(0, 10);
  const interval = Math.max(1, Math.trunc(input.reviewIntervalDays || 90));
  const approachingWindow = Math.max(
    1,
    Math.min(interval - 1, Math.trunc(input.approachingWindowDays ?? Math.min(14, Math.max(7, Math.floor(interval * 0.2)))))
  );

  const verifiedDate = normalizeIsoDate(input.lastVerifiedAt);
  if (!verifiedDate) {
    return {
      freshnessStatus: 'review_overdue',
      lastVerifiedAt: null,
      nextReviewDate: null,
      daysUntilReview: null,
      daysOverdue: null,
      reviewIntervalDays: interval,
      approachingWindowDays: approachingWindow,
      neverVerified: true,
    };
  }

  const nextReviewDate = addDaysIso(verifiedDate, interval);
  const daysUntilReview = diffDaysIso(today, nextReviewDate);

  let freshnessStatus: FreshnessStatus = 'current';
  let daysOverdue: number | null = null;
  if (daysUntilReview < 0) {
    freshnessStatus = 'review_overdue';
    daysOverdue = Math.abs(daysUntilReview);
  } else if (daysUntilReview <= approachingWindow) {
    freshnessStatus = 'review_approaching';
    daysOverdue = 0;
  }

  return {
    freshnessStatus,
    lastVerifiedAt: verifiedDate,
    nextReviewDate,
    daysUntilReview,
    daysOverdue,
    reviewIntervalDays: interval,
    approachingWindowDays: approachingWindow,
    neverVerified: false,
  };
}

/**
 * Maps an authoritative evidence record or eligibility context to its risk-based policy category.
 */
export function classifyEvidenceCategory(input: {
  entityType?: string | null;
  verifiedFact?: string | null;
  isActiveAffiliate?: boolean;
  eligibilityStatus?: string | null;
  jurisdictionResearchStatus?: string | null;
  affiliatePromotionStatus?: string | null;
}): ReviewPolicyCategoryKey {
  const et = (input.entityType || '').toLowerCase().trim();
  const fact = (input.verifiedFact || '').toLowerCase();

  if (
    et.includes('licence') ||
    et.includes('license') ||
    et.includes('regulator') ||
    et === 'legal_entity'
  ) {
    return 'regulatory_licence_status';
  }

  if (
    input.eligibilityStatus === 'restricted' ||
    input.eligibilityStatus === 'prohibited' ||
    input.jurisdictionResearchStatus === 'restricted' ||
    et.includes('restriction') ||
    et.includes('prohibited')
  ) {
    return 'restricted_prohibited_jurisdictions';
  }

  if (
    et.includes('affiliate_promo') ||
    et.includes('promotional') ||
    et.includes('marketing_restriction')
  ) {
    return 'affiliate_promotional_permissions';
  }

  if (et.includes('cpa') || et.includes('commission') || et.includes('commercial_term')) {
    return 'cpa_rates_commercial_terms';
  }

  if (et.includes('product') || et.includes('trading_condition') || et.includes('account') || et.includes('leverage')) {
    return 'broker_products_trading_conditions';
  }

  if (et.includes('corporate') || et.includes('headquarter') || et === 'broker_profile') {
    return 'corporate_info_headquarters';
  }

  if (et.includes('education') || et.includes('article') || et.includes('glossary') || et.includes('faq')) {
    return 'general_educational_content';
  }

  if (et.includes('jurisdiction') || et.includes('eligibility') || input.eligibilityStatus) {
    return input.isActiveAffiliate
      ? 'active_affiliate_jurisdiction_eligibility'
      : 'other_broker_jurisdiction_eligibility';
  }

  // Fallback inspection of text only when entity_type is generic
  if (fact.includes('afsl') || fact.includes('frn ') || fact.includes('licence') || fact.includes('license') || fact.includes('regulated by')) {
    return 'regulatory_licence_status';
  }
  if (fact.includes('cpa') || fact.includes('commission')) {
    return 'cpa_rates_commercial_terms';
  }

  return input.isActiveAffiliate
    ? 'active_affiliate_jurisdiction_eligibility'
    : 'other_broker_jurisdiction_eligibility';
}

export async function hasPhase4B7Tables(db: YmgAsyncDb): Promise<boolean> {
  try {
    const row = await db.get<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'evidence_review_policies'"
    );
    return Boolean(row?.name);
  } catch {
    return false;
  }
}

export async function loadReviewPoliciesMap(
  db: YmgAsyncDb
): Promise<Record<ReviewPolicyCategoryKey, EvidenceReviewPolicyRecord>> {
  const now = new Date().toISOString();
  const out = {} as Record<ReviewPolicyCategoryKey, EvidenceReviewPolicyRecord>;
  for (const key of REVIEW_POLICY_KEYS) {
    const def = DEFAULT_REVIEW_POLICIES[key];
    out[key] = {
      category_key: key,
      display_name: def.display_name,
      review_interval_days: def.review_interval_days,
      approaching_window_days: def.approaching_window_days,
      priority_rank: def.priority_rank,
      description: def.description,
      updated_by: 'default',
      updated_at: now,
    };
  }

  if (!(await hasPhase4B7Tables(db))) {
    return out;
  }

  const rows = await db.all<EvidenceReviewPolicyRecord>(
    'SELECT * FROM evidence_review_policies ORDER BY priority_rank ASC, category_key ASC'
  );
  for (const row of rows) {
    const key = row.category_key as ReviewPolicyCategoryKey;
    if (key in out) {
      out[key] = {
        ...row,
        review_interval_days: Number(row.review_interval_days),
        approaching_window_days: Number(row.approaching_window_days),
        priority_rank: Number(row.priority_rank),
      };
    }
  }
  return out;
}
