// Phase 4A — Global Affiliate Intelligence & Partnership Management
// Shared domain types, 27-state lifecycle taxonomy, and eligibility enums
// Zero Node-only dependencies: safe for Express, Cloudflare Workers, and React UI

export const LIFECYCLE_STATES = [
  'programme_research_pending',
  'programme_discovered',
  'eligibility_research_in_progress',
  'direct_confirmation_required',
  'existing_partnership_identified',
  'application_eligibility_established',
  'application_preparation_pending',
  'application_prepared',
  'owner_review_required',
  'application_submitted',
  'email_verification_required',
  'identity_verification_required',
  'corporate_verification_required',
  'awaiting_broker_approval',
  'commercial_terms_under_review',
  'partnership_approved',
  'referral_links_received',
  'referral_links_verified',
  'compliance_review_required',
  'commercial_activation_eligible',
  'commercial_activation_authorised',
  'partnership_active',
  'partnership_suspended',
  'application_rejected',
  'partnership_terminated',
  'programme_unavailable',
  'not_currently_pursuing',
] as const;

export type PartnershipLifecycleState = (typeof LIFECYCLE_STATES)[number];

export const LIFECYCLE_LABELS: Record<PartnershipLifecycleState, string> = {
  programme_research_pending: '1. Programme research pending',
  programme_discovered: '2. Programme discovered',
  eligibility_research_in_progress: '3. Eligibility research in progress',
  direct_confirmation_required: '4. Direct confirmation required',
  existing_partnership_identified: '5. Existing partnership identified',
  application_eligibility_established: '6. Application eligibility established',
  application_preparation_pending: '7. Application preparation pending',
  application_prepared: '8. Application prepared',
  owner_review_required: '9. Owner review required',
  application_submitted: '10. Application submitted',
  email_verification_required: '11. Email verification required',
  identity_verification_required: '12. Identity verification required',
  corporate_verification_required: '13. Corporate verification required',
  awaiting_broker_approval: '14. Awaiting broker approval',
  commercial_terms_under_review: '15. Commercial terms under review',
  partnership_approved: '16. Partnership approved',
  referral_links_received: '17. Referral links received',
  referral_links_verified: '18. Referral links verified',
  compliance_review_required: '19. Compliance review required',
  commercial_activation_eligible: '20. Commercial activation eligible',
  commercial_activation_authorised: '21. Commercial activation authorised',
  partnership_active: '22. Partnership active',
  partnership_suspended: '23. Partnership suspended',
  application_rejected: '24. Application rejected',
  partnership_terminated: '25. Partnership terminated',
  programme_unavailable: '26. Programme unavailable',
  not_currently_pursuing: '27. Not currently pursuing',
};

// Phase 4A.1 — Simplified 10-Status Owner-Facing Partnership Lifecycle
// Preserves full backward compatibility with legacy 27-state database records and audit history.
export const SIMPLE_PARTNERSHIP_STATUSES = [
  'not_applied',
  'application_in_progress',
  'submitted',
  'under_review',
  'approved',
  'active',
  'rejected',
  'suspended',
  'terminated',
  'not_pursuing',
] as const;

export type SimplePartnershipStatus = (typeof SIMPLE_PARTNERSHIP_STATUSES)[number];

export const SIMPLE_STATUS_LABELS: Record<SimplePartnershipStatus, string> = {
  not_applied: 'Not Applied',
  application_in_progress: 'Application in Progress',
  submitted: 'Submitted',
  under_review: 'Under Review',
  approved: 'Approved',
  active: 'Active',
  rejected: 'Rejected',
  suspended: 'Suspended',
  terminated: 'Terminated',
  not_pursuing: 'Not Pursuing',
};

export const SIMPLE_TO_CANONICAL_LIFECYCLE: Record<SimplePartnershipStatus, PartnershipLifecycleState> = {
  not_applied: 'application_eligibility_established',
  application_in_progress: 'application_preparation_pending',
  submitted: 'application_submitted',
  under_review: 'awaiting_broker_approval',
  approved: 'partnership_approved',
  active: 'partnership_active',
  rejected: 'application_rejected',
  suspended: 'partnership_suspended',
  terminated: 'partnership_terminated',
  not_pursuing: 'not_currently_pursuing',
};

export function mapLifecycleToSimpleStatus(
  state: string | null | undefined,
  hasLivePublicLink?: boolean
): SimplePartnershipStatus {
  switch (state) {
    case 'partnership_active':
      return hasLivePublicLink === false ? 'approved' : 'active';
    case 'existing_partnership_identified':
      return hasLivePublicLink === true ? 'active' : 'not_applied';
    case 'partnership_suspended':
      return 'suspended';
    case 'partnership_terminated':
      return 'terminated';
    case 'application_rejected':
      return 'rejected';
    case 'not_currently_pursuing':
    case 'programme_unavailable':
      return 'not_pursuing';
    case 'partnership_approved':
    case 'referral_links_received':
    case 'referral_links_verified':
    case 'commercial_activation_eligible':
    case 'commercial_activation_authorised':
      return 'approved';
    case 'email_verification_required':
    case 'identity_verification_required':
    case 'corporate_verification_required':
    case 'awaiting_broker_approval':
    case 'commercial_terms_under_review':
    case 'compliance_review_required':
      return 'under_review';
    case 'application_submitted':
      return 'submitted';
    case 'application_preparation_pending':
    case 'application_prepared':
    case 'owner_review_required':
      return 'application_in_progress';
    case 'not_applied':
    case 'application_in_progress':
    case 'submitted':
    case 'under_review':
    case 'approved':
    case 'active':
    case 'rejected':
    case 'suspended':
    case 'terminated':
    case 'not_pursuing':
      return state;
    default:
      return 'not_applied';
  }
}

export function formatSimpleStatusLabel(
  state: string | null | undefined,
  hasLivePublicLink?: boolean
): string {
  return SIMPLE_STATUS_LABELS[mapLifecycleToSimpleStatus(state, hasLivePublicLink)];
}

export const ELIGIBILITY_STATUSES = [
  'confirmed_accepted',
  'accepted_with_conditions',
  'confirmed_unavailable',
  'restricted',
  'direct_confirmation_required',
  'research_pending',
] as const;

export type EligibilityStatus = (typeof ELIGIBILITY_STATUSES)[number];

export const ELIGIBILITY_LABELS: Record<EligibilityStatus, string> = {
  confirmed_accepted: 'Confirmed accepted',
  accepted_with_conditions: 'Accepted subject to conditions',
  confirmed_unavailable: 'Confirmed unavailable',
  restricted: 'Restricted',
  direct_confirmation_required: 'Direct confirmation required',
  research_pending: 'Research pending',
};

export const PROGRAMME_AVAILABILITY_STATUSES = [
  'confirmed',
  'likely_restricted',
  'confirmed_unavailable',
  'direct_confirmation_required',
  'research_pending',
] as const;

export type ProgrammeAvailabilityStatus = (typeof PROGRAMME_AVAILABILITY_STATUSES)[number];

export const COMMERCIAL_MODELS = [
  'cpa',
  'revenue_share',
  'ib_rebates',
  'hybrid',
  'sub_affiliate',
  'fixed_fee',
  'other',
  'unconfirmed',
] as const;

export type CommercialModel = (typeof COMMERCIAL_MODELS)[number];

export const PRIORITY_TIERS = [
  'quick_win',
  'high',
  'medium',
  'low',
  'deferred',
  'not_applicable',
] as const;

export type PriorityTier = (typeof PRIORITY_TIERS)[number];

export const VERIFICATION_STATUSES = [
  'verified_official',
  'partial_official',
  'owner_supplied',
  'direct_confirmation_required',
  'unverified',
  'stale',
] as const;

export type IntelligenceVerificationStatus = (typeof VERIFICATION_STATUSES)[number];

export interface IndividualRequirements {
  applicationRequirements: string;
  identityVerification: string;
  paymentArrangements: string;
  taxDocumentation: string;
  commercialWebsiteRestrictions: string;
}

export interface CorporateRequirements {
  registrationRequirements: string;
  companyVerification: string;
  directorUboVerification: string;
  corporateBankRequirements: string;
  taxDocumentation: string;
  websiteOwnershipVerification: string;
}

export interface PartnershipFlexibility {
  coexistence: EligibilityStatus;
  individualToCorporateConversion: EligibilityStatus;
  preserveReferralsOnConversion: EligibilityStatus;
  multiWebsiteSupport: EligibilityStatus;
  separateTrackingLinks: EligibilityStatus;
  additionalCampaigns: EligibilityStatus;
  corporateDifferentTerms: EligibilityStatus;
  subAffiliateSupported: EligibilityStatus;
  multiEntitySeparateAgreements: EligibilityStatus;
  jurisdictionProductExtension: EligibilityStatus;
}

export interface AutomationFieldSpec {
  fieldName: string;
  label: string;
  fieldType: 'text' | 'email' | 'url' | 'select' | 'textarea' | 'checkbox' | 'tel';
  required: boolean;
  profileMappingKey?: string;
  suggestedValue?: string;
  notes?: string;
}

export interface AutomationReadiness {
  automationEligible: boolean;
  applicationUrl: string;
  formFields: AutomationFieldSpec[];
  prerequisites: string[];
  manualCheckpoints: string[];
  requiresCaptchaOrAntiBot: boolean;
  requiresEmailVerification: boolean;
  requiresManualKycOrKyb: boolean;
  requiresContractAcceptance: boolean;
  submissionConfirmationRequirement: string;
}

export const ADDRESS_TYPES = ['registered', 'correspondence', 'courier'] as const;
export type AddressType = (typeof ADDRESS_TYPES)[number];

export const ADDRESS_TYPE_LABELS: Record<AddressType, string> = {
  registered: 'Registered Office Address',
  correspondence: 'Correspondence Address',
  courier: 'Courier / Delivery Address',
};

export const PROGRAMME_TYPES = [
  'shared_network',
  'direct_portal',
  'ib_programme',
  'tracking_platform',
  'group_hub',
  'unavailable',
] as const;

export type ProgrammeType = (typeof PROGRAMME_TYPES)[number];

export const PROGRAMME_TYPE_LABELS: Record<ProgrammeType, string> = {
  shared_network: 'Shared Affiliate Marketplace (e.g. impact.com)',
  direct_portal: 'Broker-Specific Direct Affiliate Portal',
  ib_programme: 'Introducing Broker (IB) Programme',
  tracking_platform: 'Shared Tracking Technology (Separate Registration)',
  group_hub: 'Multi-Brand Corporate Group Partner Hub',
  unavailable: 'No Public Affiliate Programme',
};

export const NETWORK_TYPE_LABELS: Record<'shared_network' | 'tracking_platform' | 'group_hub', string> = {
  shared_network: 'Shared Affiliate Marketplace (Reusable Publisher Account)',
  tracking_platform: 'Shared Tracking Technology (Separate Broker Registrations)',
  group_hub: 'Corporate Group Partner Hub (Multi-Brand)',
};

export interface NetworkPublisherAccountRecord {
  id: number;
  affiliate_network_id: number;
  network_name?: string;
  network_slug?: string;
  slug: string;
  account_name: string;
  applicant_type: 'corporate' | 'individual' | 'unverified';
  partner_profile_id: number | null;
  account_identifier: string;
  account_status: 'not_registered' | 'pending_verification' | 'active' | 'suspended' | 'inactive';
  reusability_confirmed: number;
  reusability_notes: string;
  is_default: number;
  portal_url: string;
  last_verified_at: string | null;
  notes: string;
  created_at?: string;
  updated_at?: string;
}

export interface ExternalNetworkSyncRecord {
  id: number;
  provider: string;
  record_type: 'programme' | 'contract' | 'terms' | 'tracking_link';
  external_id: string;
  external_name: string;
  broker_id: number | null;
  broker_name?: string | null;
  broker_slug?: string | null;
  affiliate_network_id: number | null;
  status: string;
  commercial_terms_summary: string;
  tracking_link_url: string;
  is_draft_link: number;
  raw_summary_json: string;
  synced_mode: 'mock' | 'live';
  synced_at: string;
  updated_at?: string;
}

export interface ImpactIntegrationStatus {
  provider: 'impact';
  configured: boolean;
  mode: 'live' | 'mock' | 'not_connected';
  accountSidPreview: string;
  apiBaseUrl: string;
  apiVersion: string;
  lastSyncedAt: string | null;
  counts: {
    programmes: number;
    contracts: number;
    terms: number;
    draftTrackingLinks: number;
  };
  capabilities: string[];
  limitations: string[];
  requiredPermissions: Array<{
    action: string;
    endpoint: string;
    permission: string;
  }>;
  securityNote: string;
}

export interface AffiliateNetworkRecord {
  id: number;
  slug: string;
  name: string;
  network_type: 'shared_network' | 'tracking_platform' | 'group_hub';
  official_website: string;
  publisher_registration_url: string;
  individual_eligibility: EligibilityStatus;
  corporate_eligibility: EligibilityStatus;
  uk_publisher_eligibility: EligibilityStatus;
  network_approval_requirements: string;
  broker_approval_requirements: string;
  commission_payment_arrangements: string;
  network_fees: string;
  financial_marketing_restrictions: string;
  geographic_restrictions: string;
  tracking_reporting_capabilities: string;
  comparative_assessment: string;
  evidence_urls_json: string;
  verification_status: IntelligenceVerificationStatus;
  last_researched_at: string | null;
  notes: string;
  participating_broker_count?: number;
  participating_brokers?: Array<{ broker_id: number; broker_name: string; broker_slug: string }>;
  publisher_accounts?: NetworkPublisherAccountRecord[];
}

export interface PartnerProfileRecord {
  id: number;
  slug: string;
  profile_type: 'individual' | 'corporate';
  is_preferred: number;
  profile_name: string;
  legal_entity_name: string;
  company_registration_number: string;
  country_of_incorporation_or_residence: string;
  registered_address: string;
  correspondence_address?: string;
  courier_address?: string;
  default_address_type?: AddressType;
  authorised_representative: string;
  business_email: string;
  business_phone: string;
  primary_website: string;
  business_activities: string;
  professional_background: string;
  trading_education_experience: string;
  affiliate_marketing_experience: string;
  marketing_strategy: string;
  audience_characteristics: string;
  intended_promotional_activities: string;
  website_ownership_statement: string;
  completeness_notes: string;
  missing_fields_json: string;
  last_verified_at: string | null;
  updated_at?: string;
}

export interface MarketingChannelRecord {
  id: number;
  slug: string;
  name: string;
  channel_type: 'website' | 'education_brand' | 'youtube' | 'telegram' | 'editorial_content' | 'seo_organic' | 'other';
  official_url: string;
  description: string;
  audience_size_verified: string;
  audience_geography_verified: string;
  content_categories_json: string;
  traffic_acquisition_methods: string;
  intended_promotional_activities: string;
  analytics_verified: number;
  analytics_notes?: string;
  is_approved_for_applications: number;
  is_archived?: number;
  last_verified_at: string | null;
}

export interface BrokerAffiliateIntelligenceRecord {
  id: number;
  broker_id: number;
  broker_slug?: string;
  broker_name?: string;
  broker_publication_status?: string;
  broker_official_website?: string;
  broker_headquarters?: string;
  network_name?: string | null;
  network_slug?: string | null;
  network_type?: 'shared_network' | 'tracking_platform' | 'group_hub' | null;
  has_affiliate_programme: ProgrammeAvailabilityStatus;
  programme_name: string;
  programme_type?: ProgrammeType;
  ib_accepts_publishers?: EligibilityStatus;
  programme_operator: string;
  contracting_legal_entity_id: number | null;
  contracting_entity_name: string;
  affiliate_registration_url: string;
  partner_portal_url: string;
  ib_programme_url: string;
  corporate_application_url: string;
  individual_application_url: string;
  contact_email: string;
  partnership_department_contact: string;
  affiliate_network_id: number | null;
  tracking_platform_name: string;
  partner_countries_accepted: string;
  referred_client_countries_accepted: string;
  supported_products_json: string;
  accepted_marketing_channels_json: string;
  website_publisher_requirements: string;
  min_traffic_requirements: string;
  onboarding_procedure: string;
  estimated_approval_time: string;
  required_verification_documents_json: string;
  commercial_models_json: string;
  commission_currency: string;
  advertised_commission_summary: string;
  qualifying_deposit_requirement: string;
  qualifying_trading_requirement: string;
  qualified_client_definition: string;
  payment_methods_json: string;
  payment_frequency: string;
  min_payout_threshold: string;
  clawback_reversal_conditions: string;
  negative_carryover_policy: string;
  country_commission_differences: string;
  product_commission_differences: string;
  promotional_restrictions: string;
  financial_promotion_compliance_flag: number;
  terms_url: string;
  individual_eligibility_status: EligibilityStatus;
  individual_uk_accepted: EligibilityStatus;
  individual_requirements_json: string;
  corporate_eligibility_status: EligibilityStatus;
  corporate_uk_accepted: EligibilityStatus;
  topquest_eligibility_assessment: EligibilityStatus;
  corporate_requirements_json: string;
  partnership_flexibility_json: string;
  preferred_applicant_type: 'corporate' | 'individual' | 'review_existing' | 'undecided' | 'not_applicable';
  preferred_applicant_reasoning: string;
  lifecycle_state: PartnershipLifecycleState;
  simple_status?: SimplePartnershipStatus;
  priority_score: number;
  priority_tier: PriorityTier;
  priority_override: PriorityTier | null;
  priority_explanation: string;
  recommended_next_action: string;
  follow_up_date: string | null;
  automation_readiness_json: string;
  evidence_urls_json: string;
  verification_status: IntelligenceVerificationStatus;
  research_confidence: 'high' | 'medium' | 'low' | 'pending';
  research_limitations: string;
  last_researched_at: string | null;
  existing_relationship_count?: number;
  open_task_count?: number;
  active_referral_link_count?: number;
  primary_referral_code?: string | null;
  primary_referral_url?: string;
  preserved_existing_link?: boolean;
  updated_at?: string;
}

export interface BrokerPartnershipRecord {
  id: number;
  broker_id: number;
  broker_name?: string;
  broker_slug?: string;
  intelligence_id: number | null;
  legal_entity_id: number | null;
  legal_entity_name?: string | null;
  affiliate_network_id: number | null;
  partner_profile_id: number | null;
  existing_affiliate_programme_id: number | null;
  relationship_name: string;
  programme_operator: string;
  contracting_counterparty: string;
  applicant_type: 'individual' | 'corporate';
  applicant_identity: string;
  provenance: 'owner_supplied' | 'ymg_application' | 'verified_official' | 'network_registration';
  is_existing_relationship: number;
  external_affiliate_id: string;
  approved_channels_json: string;
  permitted_jurisdictions_json: string;
  permitted_products_json: string;
  lifecycle_state: PartnershipLifecycleState;
  commercial_model: CommercialModel;
  negotiated_terms_summary: string;
  agreement_effective_date: string | null;
  agreement_expiry_date: string | null;
  termination_provisions: string;
  referral_link_verified: number;
  compliance_review_status: 'not_started' | 'pending' | 'legal_review_flagged' | 'approved' | 'rejected';
  owner_activation_authorised: number;
  commercial_activation_eligible: number;
  duplicate_guard_key: string;
  follow_up_date: string | null;
  notes: string;
  created_at?: string;
  updated_at?: string;
  // Phase 4B.3 / 4B.6 joined administrative & correspondence metadata (broker_partnership_automation_ext)
  submission_date?: string | null;
  application_reference?: string;
  verification_status?: 'not_started' | 'pending' | 'id_verified' | 'address_verified' | 'fully_verified' | 'rejected';
  partnership_approval_status?: 'pending' | 'under_review' | 'approved' | 'rejected' | 'suspended';
  broker_response_summary?: string;
  outstanding_actions?: string;
  contractual_requirements?: string;
  manager_name?: string;
  manager_email?: string;
  manager_contact_notes?: string;
  api_integration_notes?: string;
  last_external_update_at?: string | null;
  last_external_actor?: string;
}

export interface PartnershipAdminRecord {
  partnership_id: number | null;
  lifecycle_state: PartnershipLifecycleState;
  submission_date: string | null;
  application_reference: string;
  verification_status: 'not_started' | 'pending' | 'id_verified' | 'address_verified' | 'fully_verified' | 'rejected';
  partnership_approval_status: 'pending' | 'under_review' | 'approved' | 'rejected' | 'suspended';
  broker_response_summary: string;
  outstanding_actions: string;
  contractual_requirements: string;
  manager_name: string;
  manager_email: string;
  manager_contact_notes: string;
  api_integration_notes: string;
  follow_up_date: string | null;
  notes: string;
  last_external_update_at: string | null;
  last_external_actor: string;
  updated_at: string | null;
}

export interface PortableAssistantPackage {
  schemaVersion: 'ymg-assisted-application-v1';
  generatedAt: string;
  intendedUse: string;
  ownerApprovalPolicy: string;
  broker: {
    brokerId: number;
    brokerName: string;
    brokerSlug: string;
    programmeName: string;
    programmeType: ProgrammeType;
    programmeTypeLabel: string;
    selectedTrack: 'affiliate' | 'shared_network' | 'ib';
    officialRegistrationUrl: string;
    partnerPortalUrl: string;
    ibProgrammeUrl: string;
    networkName: string | null;
    networkClassification: string | null;
  };
  applicant: {
    selectedProfileType: 'corporate' | 'individual';
    profileName: string;
    legalEntityName: string;
    companyRegistrationNumber: string;
    country: string;
    authorisedRepresentative: string;
    businessEmail: string;
    businessPhone: string;
    primaryWebsite: string;
    selectedAddressType: AddressType;
    selectedAddressLabel: string;
    selectedAddress: string;
    allAddresses: {
      registered: string;
      correspondence: string;
      courier: string;
    };
  };
  reusableNetworkAccount: {
    networkName: string;
    accountName: string;
    applicantType: 'corporate' | 'individual' | 'unverified';
    accountStatus: string;
    reusabilityConfirmed: boolean;
    reusabilityNotes: string;
    portalUrl: string;
  } | null;
  marketingChannels: Array<{
    name: string;
    channelType: string;
    url: string;
    description: string;
    audienceSizeVerified: string;
    audienceGeographyVerified: string;
    analyticsVerified: boolean;
  }>;
  fieldMap: Array<{
    fieldName: string;
    label: string;
    value: string;
    required: boolean;
    needsOwnerInput: boolean;
    notes?: string;
  }>;
  missingInformationOnly: string[];
  manualCheckpoints: string[];
  complianceCaveats: string[];
  assistantPromptText: string;
}

export interface ApplicationPreparationPackage {
  generatedAt: string;
  brokerId: number;
  brokerName: string;
  brokerSlug: string;
  programmeName: string;
  programmeType: ProgrammeType;
  programmeTypeLabel: string;
  selectedProgrammeTrack: 'affiliate' | 'shared_network' | 'ib';
  availableProgrammeTracks: Array<{
    track: 'affiliate' | 'shared_network' | 'ib';
    label: string;
    url: string;
    eligibilityNote: string;
    caution?: string;
  }>;
  officialRegistrationUrl: string;
  partnerPortalUrl: string;
  ibProgrammeUrl: string;
  recommendedApplicantType: 'corporate' | 'individual' | 'review_existing' | 'not_applicable';
  recommendedApplicantReasoning: string;
  alternativeApplicantType: 'corporate' | 'individual' | 'none';
  selectedApplicantType: 'corporate' | 'individual';
  selectedAddressType: AddressType;
  selectedAddressLabel: string;
  selectedAddressValue: string;
  savedAddresses: {
    registered: string;
    correspondence: string;
    courier: string;
  };
  reusableNetworkAccount: {
    id: number;
    networkName: string;
    accountName: string;
    applicantType: 'corporate' | 'individual' | 'unverified';
    accountStatus: string;
    reusabilityConfirmed: boolean;
    reusabilityNotes: string;
    portalUrl: string;
  } | null;
  duplicateRegistrationBlocked: boolean;
  existingRelationships: Array<{
    id: number;
    relationshipName: string;
    applicantType: 'individual' | 'corporate';
    provenance: string;
    externalAffiliateId: string;
    lifecycleState: PartnershipLifecycleState;
    notes: string;
  }>;
  selectedProfileSummary: {
    id: number | null;
    profileType: 'individual' | 'corporate' | 'none';
    profileName: string;
  };
  approvedChannelsIncluded: Array<{
    slug: string;
    name: string;
    url: string;
    analyticsVerified: boolean;
    audienceSizeVerified?: string;
    audienceGeographyVerified?: string;
  }>;
  suggestedFormFields: Array<{
    fieldName: string;
    label: string;
    fieldType: string;
    required: boolean;
    suggestedValue: string;
    needsOwnerInput: boolean;
    notes?: string;
  }>;
  requiredDocumentsChecklist: string[];
  missingInformationChecklist: string[];
  applicableMarketingRestrictions: string[];
  complianceReviewRequired: boolean;
  commercialOptionsSummary: {
    models: string[];
    advertisedSummary: string;
    disclaimer: string;
    paymentFrequency: string;
    minPayout: string;
  };
  supportingEvidenceUrls: string[];
  ownerDecisionsRequired: string[];
  recommendedNextAction: string;
  automationReadiness: AutomationReadiness;
  portableAssistantPackage: PortableAssistantPackage;
  enquiryEmailDraft: {
    recipientHint: string;
    subject: string;
    body: string;
    purpose: 'existing_account_extension' | 'corporate_eligibility_confirmation' | 'direct_programme_enquiry' | 'network_or_application_follow_up';
  };
}
