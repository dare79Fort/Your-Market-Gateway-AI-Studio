// Phase 4B.7 — Jurisdiction Eligibility Visibility, Evidence Freshness & Granular Governance Types

export type ReviewPolicyCategoryKey =
  | 'regulatory_licence_status'
  | 'active_affiliate_jurisdiction_eligibility'
  | 'restricted_prohibited_jurisdictions'
  | 'affiliate_promotional_permissions'
  | 'other_broker_jurisdiction_eligibility'
  | 'cpa_rates_commercial_terms'
  | 'broker_products_trading_conditions'
  | 'corporate_info_headquarters'
  | 'general_educational_content';

export type FreshnessStatus = 'current' | 'review_approaching' | 'review_overdue';

export type SourceHealthStatus =
  | 'unchecked'
  | 'healthy'
  | 'potential_change_detected'
  | 'source_unavailable';

export type ReviewTaskWorkflowStatus =
  | 'research_required'
  | 'in_progress'
  | 'awaiting_owner_approval'
  | 'completed'
  | 'dismissed';

export type ReviewTaskOrigin =
  | 'scheduled_freshness'
  | 'source_change'
  | 'event_driven'
  | 'manual';

export type ReviewTaskEventType =
  | 'regulatory_warning'
  | 'licence_suspension_or_change'
  | 'broker_correspondence'
  | 'new_jurisdiction_restriction'
  | 'affiliate_agreement_change'
  | 'commercial_terms_change'
  | 'new_legal_entity'
  | 'official_source_material_change'
  | 'evidence_overdue'
  | 'evidence_approaching'
  | 'source_unavailable'
  | 'manual_review';

export type ReviewTaskPriority = 'critical' | 'high' | 'medium' | 'low';

export type ProposalChangeApprovalState =
  | 'research_required'
  | 'awaiting_owner_approval'
  | 'approved'
  | 'rejected'
  | 'deferred'
  | 'applied'
  | 'application_failed';

export type RiskClassification = 'low' | 'medium' | 'high' | 'critical';

export type AffiliatePromotionStatus = 'permitted' | 'restricted' | 'unknown';

export type ClientEligibilityStatus =
  | 'verified_available'
  | 'informational_only'
  | 'unverified'
  | 'restricted'
  | 'prohibited';

export type EffectiveReferralAvailability =
  | 'available'
  | 'preserved_website_link'
  | 'suppressed';

export type FactCertaintyLevel = 'confirmed' | 'incomplete' | 'unverified';

export interface EvidenceReviewPolicyRecord {
  category_key: ReviewPolicyCategoryKey;
  display_name: string;
  review_interval_days: number;
  approaching_window_days: number;
  priority_rank: number;
  description: string;
  updated_by: string;
  updated_at: string;
}

export interface FreshnessEvaluation {
  freshnessStatus: FreshnessStatus;
  lastVerifiedAt: string | null;
  nextReviewDate: string | null;
  daysUntilReview: number | null;
  daysOverdue: number | null;
  reviewIntervalDays: number;
  approachingWindowDays: number;
  neverVerified: boolean;
}

export interface BrokerJurisdictionEvidenceLink {
  id: number;
  source_organisation: string;
  source_url: string;
  verified_fact: string;
  verification_date: string;
  evidence_status: string;
  entity_type: string;
}

export interface BrokerJurisdictionEligibilityRow {
  brokerId: number;
  brokerSlug: string;
  brokerName: string;
  jurisdictionId: number;
  jurisdictionSlug: string;
  countryName: string;
  iso2: string;
  iso3: string;
  flagEmoji: string;
  region: string;
  continent: string;
  jurisdictionResearchStatus: string;
  jurisdictionPublicationStatus: string;

  // Authoritative eligibility record (null if no row mapped yet)
  eligibilityRecordId: number | null;
  customerCategory: string;
  clientEligibilityStatus: ClientEligibilityStatus;
  clientEligibilityLabel: string;
  factCertainty: FactCertaintyLevel;
  factCertaintyNote: string;

  // Entity & Regulator
  legalEntityId: number | null;
  legalEntityName: string | null;
  entityVerificationStatus: string | null;
  regulatorName: string | null;
  regulatorAbbr: string | null;
  licenceNumber: string | null;
  licenceStatus: string | null;
  licenceRegisterUrl: string | null;

  // Products & Leverage
  productsAvailable: string[];
  leverageCap: string;
  consumerProtectionSummary: string;
  explanation: string;

  // Affiliate Promotional Eligibility & Commercial Restrictions (never inferred!)
  affiliatePromotionStatus: AffiliatePromotionStatus;
  affiliatePromotionLabel: string;
  commercialRestrictions: string[];
  cpaTierSummary: string | null;

  // Effective Public Website Referral Decision (single authoritative source of truth)
  effectiveReferralAvailability: EffectiveReferralAvailability;
  effectiveReferralLabel: string;
  effectiveReferralReasons: string[];
  effectiveReferralCode: string | null;
  hasSavedUnpublishedLink: boolean;

  // Supporting evidence & Freshness (Admin-only!)
  supportingEvidence: BrokerJurisdictionEvidenceLink[];
  lastVerifiedAt: string | null;
  nextReviewDate: string | null;
  freshnessCategoryKey: ReviewPolicyCategoryKey;
  freshnessStatus: FreshnessStatus;
  daysUntilReview: number | null;
  daysOverdue: number | null;
  neverVerified: boolean;

  // Open workflow indicators (Admin-only!)
  openReviewTaskCount: number;
  pendingProposalChangeCount: number;
}

export interface IndirectCommercialImpactDisclosure {
  hasIndirectImpact: boolean;
  brokerId: number | null;
  brokerName: string;
  affectedJurisdictions: Array<{
    jurisdictionId: number;
    iso2: string;
    countryName: string;
    beforeAvailability: EffectiveReferralAvailability;
    afterAvailability: EffectiveReferralAvailability;
    beforeReason: string;
    afterReason: string;
  }>;
  affectedLinkIds: number[];
  disclosure: string;
}

export interface ResearchProposalChangeRecord {
  id: number;
  change_uid: string;
  proposal_id: number;
  broker_id: number | null;
  broker_name?: string | null;
  broker_slug?: string | null;
  jurisdiction_id: number | null;
  jurisdiction_name?: string | null;
  jurisdiction_iso2?: string | null;
  target_table: string;
  target_record_id: number | null;
  target_field: string;
  target_lookup_json: string;
  current_value_json: string;
  proposed_value_json: string;
  supporting_evidence: string;
  official_source_url: string;
  observation_date: string;
  reason: string;
  change_category: string;
  risk_classification: RiskClassification;
  is_commercial_change: number;
  public_impact_summary: string;
  commercial_impact_summary: string;
  indirect_commercial_impact_json: string;
  dependency_group_key: string;
  dependency_explanation: string;
  depends_on_change_uids_json: string;
  payload_hash: string;
  approval_state: ProposalChangeApprovalState;
  approved_payload_hash: string;
  commercial_auth_explicit: number;
  commercial_impact_acknowledged: number;
  decision_by_email: string;
  decision_by_role: string;
  decision_at: string | null;
  decision_notes: string;
  apply_idempotency_key: string;
  applied_by_email: string;
  applied_at: string | null;
  implementation_result_json: string;
  created_at: string;
  updated_at: string;
}

export interface ResearchProposalRecord {
  id: number;
  proposal_code: string;
  broker_id: number | null;
  broker_name?: string | null;
  broker_slug?: string | null;
  jurisdiction_id: number | null;
  jurisdiction_name?: string | null;
  review_task_id: number | null;
  title: string;
  summary: string;
  source_origin: 'manual' | 'assisted_research' | 'monitoring' | 'event_driven';
  status: 'open' | 'partially_resolved' | 'completed' | 'closed';
  created_by_email: string;
  created_by_role: string;
  created_at: string;
  updated_at: string;
  changes?: ResearchProposalChangeRecord[];
}

export interface EvidenceReviewTaskRecord {
  id: number;
  dedupe_key: string | null;
  task_origin: ReviewTaskOrigin;
  event_type: ReviewTaskEventType;
  priority: ReviewTaskPriority;
  workflow_status: ReviewTaskWorkflowStatus;
  broker_id: number | null;
  broker_name?: string | null;
  broker_slug?: string | null;
  jurisdiction_id: number | null;
  jurisdiction_name?: string | null;
  jurisdiction_iso2?: string | null;
  evidence_record_id: number | null;
  partnership_evidence_id: number | null;
  category_key: string;
  source_url: string;
  title: string;
  summary: string;
  recommended_action: string;
  due_date: string | null;
  created_by: string;
  resolved_at: string | null;
  created_at: string;
  updated_at: string;
}

export const EVENT_TYPE_LABELS: Record<ReviewTaskEventType, string> = {
  regulatory_warning: 'Regulatory Warning',
  licence_suspension_or_change: 'Licence Suspension / Change',
  broker_correspondence: 'Broker Correspondence',
  new_jurisdiction_restriction: 'New Jurisdiction Restriction',
  affiliate_agreement_change: 'Affiliate Agreement Change',
  commercial_terms_change: 'Commercial Terms Change',
  new_legal_entity: 'New Legal Entity',
  official_source_material_change: 'Official Source Content Change',
  evidence_overdue: 'Review Overdue',
  evidence_approaching: 'Review Approaching',
  source_unavailable: 'Source Unavailable',
  manual_review: 'Manual Targeted Review',
};

export const FRESHNESS_LABELS: Record<FreshnessStatus, string> = {
  current: 'Current',
  review_approaching: 'Review Approaching',
  review_overdue: 'Review Overdue',
};

export const APPROVAL_STATE_LABELS: Record<ProposalChangeApprovalState, string> = {
  research_required: 'Research Required',
  awaiting_owner_approval: 'Awaiting Owner Approval',
  approved: 'Approved',
  rejected: 'Rejected',
  deferred: 'Deferred',
  applied: 'Applied',
  application_failed: 'Application Failed',
};
