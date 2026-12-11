// Phase 4A — Shared Partnership Intelligence Engine
// Lifecycle state-machine validation, transparent prioritisation, sensitive-data guard,
// intelligent application preparation packages, and broker-specific enquiry emails.

import {
  LIFECYCLE_LABELS,
  LIFECYCLE_STATES,
  type AffiliateNetworkRecord,
  type ApplicationPreparationPackage,
  type AutomationReadiness,
  type BrokerAffiliateIntelligenceRecord,
  type BrokerPartnershipRecord,
  type MarketingChannelRecord,
  type PartnerProfileRecord,
  type PartnershipLifecycleState,
  type PriorityTier,
} from './types.ts';

export function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function escapeSafeCsvCell(value: unknown): string {
  let s = value === null || value === undefined ? '' : String(value);
  // Neutralize CSV/Excel formula injection (OWASP guidance)
  if (/^[=+\-@\t\r]/.test(s)) {
    s = `'${s}`;
  }
  if (s.includes(',') || s.includes('"') || s.includes('\n') || s.includes('\r')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

/**
 * Sensitive Data Minimisation Guard (Section 11 & 19)
 * Rejects accidental entry of passwords, passport/ID numbers, bank account/IBAN/sort codes,
 * or payment card numbers in reusable partner profiles.
 */
const FORBIDDEN_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'possible payment card number', regex: /\b(?:\d[ -]*?){13,19}\b/ },
  { label: 'possible IBAN bank account identifier', regex: /\b[A-Z]{2}\d{2}[A-Z0-9]{11,30}\b/ },
  { label: 'possible UK bank sort code & account number', regex: /\b\d{2}-\d{2}-\d{2}\b/ },
  { label: 'possible password credential entry', regex: /\bpassword\s*[:=]\s*\S+/i },
  { label: 'possible passport number entry', regex: /\bpassport\s*(?:no|number|#)\s*[:=]?\s*[A-Z0-9]{6,12}/i },
];

export function detectForbiddenSensitiveData(payload: Record<string, unknown>): string[] {
  const findings: string[] = [];
  for (const [key, val] of Object.entries(payload)) {
    if (typeof val !== 'string' || !val.trim()) continue;
    // Skip company_registration_number (8 chars/digits) and business_phone for generic digit checks
    const isPhoneOrReg = key === 'business_phone' || key === 'company_registration_number';
    for (const rule of FORBIDDEN_PATTERNS) {
      if (isPhoneOrReg && rule.label === 'possible payment card number') continue;
      if (rule.regex.test(val)) {
        findings.push(`Field '${key}' appears to contain a ${rule.label}. Do not store passwords, identity documents, bank accounts, or payment cards in YMG.`);
      }
    }
  }
  return findings;
}

// --- 27-STATE AUDITABLE LIFECYCLE STATE MACHINE ---

const TERMINAL_OR_PAUSE_STATES: PartnershipLifecycleState[] = [
  'not_currently_pursuing',
  'programme_unavailable',
  'partnership_suspended',
  'partnership_terminated',
  'application_rejected',
];

const OWNER_CONFIRMATION_REQUIRED_STATES = new Set<PartnershipLifecycleState>([
  'application_submitted',
  'partnership_approved',
  'commercial_activation_authorised',
  'partnership_active',
  'partnership_terminated',
]);

const ALLOWED_TRANSITIONS: Record<PartnershipLifecycleState, PartnershipLifecycleState[]> = {
  programme_research_pending: [
    'programme_discovered',
    'eligibility_research_in_progress',
    'existing_partnership_identified',
    'direct_confirmation_required',
    'programme_unavailable',
    'not_currently_pursuing',
  ],
  programme_discovered: [
    'eligibility_research_in_progress',
    'direct_confirmation_required',
    'existing_partnership_identified',
    'application_eligibility_established',
    'programme_unavailable',
    'not_currently_pursuing',
  ],
  eligibility_research_in_progress: [
    'direct_confirmation_required',
    'existing_partnership_identified',
    'application_eligibility_established',
    'programme_unavailable',
    'not_currently_pursuing',
  ],
  direct_confirmation_required: [
    'eligibility_research_in_progress',
    'existing_partnership_identified',
    'application_eligibility_established',
    'application_preparation_pending',
    'programme_unavailable',
    'not_currently_pursuing',
  ],
  existing_partnership_identified: [
    'direct_confirmation_required',
    'application_eligibility_established',
    'application_preparation_pending',
    'owner_review_required',
    'commercial_terms_under_review',
    'partnership_approved',
    'referral_links_received',
    'compliance_review_required',
    'partnership_suspended',
    'partnership_terminated',
    'not_currently_pursuing',
  ],
  application_eligibility_established: [
    'application_preparation_pending',
    'application_prepared',
    'direct_confirmation_required',
    'not_currently_pursuing',
  ],
  application_preparation_pending: [
    'application_prepared',
    'direct_confirmation_required',
    'owner_review_required',
    'not_currently_pursuing',
  ],
  application_prepared: [
    'owner_review_required',
    'application_preparation_pending',
    'direct_confirmation_required',
    'not_currently_pursuing',
  ],
  owner_review_required: [
    'application_prepared',
    'application_submitted',
    'direct_confirmation_required',
    'commercial_terms_under_review',
    'not_currently_pursuing',
  ],
  application_submitted: [
    'email_verification_required',
    'identity_verification_required',
    'corporate_verification_required',
    'awaiting_broker_approval',
    'commercial_terms_under_review',
    'partnership_approved',
    'application_rejected',
  ],
  email_verification_required: [
    'identity_verification_required',
    'corporate_verification_required',
    'awaiting_broker_approval',
    'application_rejected',
  ],
  identity_verification_required: [
    'corporate_verification_required',
    'awaiting_broker_approval',
    'commercial_terms_under_review',
    'partnership_approved',
    'application_rejected',
  ],
  corporate_verification_required: [
    'identity_verification_required',
    'awaiting_broker_approval',
    'commercial_terms_under_review',
    'partnership_approved',
    'application_rejected',
  ],
  awaiting_broker_approval: [
    'identity_verification_required',
    'corporate_verification_required',
    'commercial_terms_under_review',
    'partnership_approved',
    'application_rejected',
  ],
  commercial_terms_under_review: [
    'owner_review_required',
    'partnership_approved',
    'application_rejected',
    'not_currently_pursuing',
  ],
  partnership_approved: [
    'referral_links_received',
    'referral_links_verified',
    'commercial_activation_authorised',
    'partnership_active',
    'compliance_review_required',
    'partnership_suspended',
    'partnership_terminated',
  ],
  referral_links_received: [
    'referral_links_verified',
    'partnership_active',
    'compliance_review_required',
    'partnership_suspended',
    'partnership_terminated',
  ],
  referral_links_verified: [
    'partnership_active',
    'commercial_activation_authorised',
    'compliance_review_required',
    'commercial_activation_eligible',
    'partnership_suspended',
    'partnership_terminated',
  ],
  compliance_review_required: [
    'commercial_activation_eligible',
    'partnership_active',
    'referral_links_verified',
    'partnership_suspended',
    'partnership_terminated',
    'not_currently_pursuing',
  ],
  commercial_activation_eligible: [
    'commercial_activation_authorised',
    'partnership_active',
    'compliance_review_required',
    'partnership_suspended',
    'partnership_terminated',
  ],
  commercial_activation_authorised: [
    'partnership_active',
    'partnership_suspended',
    'partnership_terminated',
  ],
  partnership_active: ['partnership_suspended', 'partnership_terminated'],
  partnership_suspended: [
    'compliance_review_required',
    'partnership_approved',
    'partnership_active',
    'partnership_terminated',
    'not_currently_pursuing',
  ],
  application_rejected: [
    'direct_confirmation_required',
    'application_preparation_pending',
    'not_currently_pursuing',
  ],
  partnership_terminated: ['programme_research_pending', 'not_currently_pursuing'],
  programme_unavailable: ['programme_research_pending', 'direct_confirmation_required', 'not_currently_pursuing'],
  not_currently_pursuing: [
    'programme_research_pending',
    'programme_discovered',
    'eligibility_research_in_progress',
    'application_eligibility_established',
    'application_preparation_pending',
  ],
};

export interface LifecycleTransitionCheck {
  allowed: boolean;
  reason?: string;
  requiresOwnerConfirmation: boolean;
}

export function validateLifecycleTransition(params: {
  fromState: PartnershipLifecycleState;
  toState: PartnershipLifecycleState;
  ownerConfirmed: boolean;
  globalCommercialActive: boolean;
  complianceApproved?: boolean;
  referralLinkVerified?: boolean;
}): LifecycleTransitionCheck {
  const { fromState, toState, ownerConfirmed } = params;

  if (!LIFECYCLE_STATES.includes(toState)) {
    return { allowed: false, reason: `Unknown lifecycle state '${toState}'.`, requiresOwnerConfirmation: false };
  }
  if (fromState === toState) {
    return { allowed: true, requiresOwnerConfirmation: false };
  }

  const allowedTargets = ALLOWED_TRANSITIONS[fromState] || [];
  if (!allowedTargets.includes(toState)) {
    return {
      allowed: false,
      reason: `Invalid transition from '${LIFECYCLE_LABELS[fromState]}' to '${LIFECYCLE_LABELS[toState]}'. Follow the structured lifecycle sequence.`,
      requiresOwnerConfirmation: OWNER_CONFIRMATION_REQUIRED_STATES.has(toState),
    };
  }

  const needsOwner = OWNER_CONFIRMATION_REQUIRED_STATES.has(toState);
  if (needsOwner && !ownerConfirmed) {
    return {
      allowed: false,
      reason: `Transition to '${LIFECYCLE_LABELS[toState]}' requires explicit owner confirmation.`,
      requiresOwnerConfirmation: true,
    };
  }

  return { allowed: true, requiresOwnerConfirmation: needsOwner };
}

export function getAllowedNextStates(fromState: PartnershipLifecycleState): PartnershipLifecycleState[] {
  return ALLOWED_TRANSITIONS[fromState] || TERMINAL_OR_PAUSE_STATES;
}

// --- TRANSPARENT PARTNERSHIP PRIORITISATION ENGINE (Section 15) ---
// Strictly excludes commission rates from any public broker ranking; used ONLY inside private admin workflow.

export function computePartnershipPriority(params: {
  intel: Partial<BrokerAffiliateIntelligenceRecord>;
  hasExistingRelationship: boolean;
  network?: AffiliateNetworkRecord | null;
  verifiedEntityCount?: number;
}): { score: number; tier: PriorityTier; explanation: string } {
  const { intel, hasExistingRelationship, network, verifiedEntityCount = 1 } = params;
  const reasons: string[] = [];

  if (
    intel.has_affiliate_programme === 'confirmed_unavailable' ||
    intel.lifecycle_state === 'programme_unavailable' ||
    intel.lifecycle_state === 'not_currently_pursuing'
  ) {
    return {
      score: 5,
      tier: 'not_applicable',
      explanation: 'No suitable public commercial affiliate programme identified or currently deferred.',
    };
  }

  let score = 20;

  if (hasExistingRelationship) {
    score += 38;
    reasons.push('Existing owner-supplied relationship can potentially be extended without duplicate onboarding (+38)');
  }

  if (intel.topquest_eligibility_assessment === 'confirmed_accepted' || intel.corporate_eligibility_status === 'confirmed_accepted') {
    score += 18;
    reasons.push('Corporate partnership structure confirmed accepted for Topquest Limited (+18)');
  } else if (intel.corporate_eligibility_status === 'accepted_with_conditions') {
    score += 12;
    reasons.push('Corporate partnership accepted subject to KYB/regional conditions (+12)');
  } else if (intel.individual_eligibility_status === 'confirmed_accepted') {
    score += 8;
    reasons.push('Individual partnership option confirmed (+8)');
  }

  if (intel.affiliate_registration_url && /^https?:\/\//i.test(intel.affiliate_registration_url)) {
    score += 10;
    reasons.push('Direct official registration portal documented (+10)');
  }

  if (network && network.network_type === 'shared_network') {
    score += 12;
    reasons.push(`Available through shared affiliate network ${network.name} — enables multi-broker consolidation (+12)`);
  } else if (network && network.network_type === 'group_hub') {
    score += 8;
    reasons.push(`Consolidated multi-brand partner hub (${network.name}) (+8)`);
  }

  if (verifiedEntityCount >= 3) {
    score += 8;
    reasons.push(`Broad multi-jurisdiction regulatory footprint (${verifiedEntityCount} verified entities) (+8)`);
  } else if (verifiedEntityCount >= 2) {
    score += 4;
    reasons.push(`Multi-jurisdiction presence (${verifiedEntityCount} verified entities) (+4)`);
  }

  if (intel.verification_status === 'verified_official') {
    score += 8;
    reasons.push('Official primary evidence complete (+8)');
  } else if (intel.verification_status === 'partial_official' || intel.verification_status === 'owner_supplied') {
    score += 4;
    reasons.push('Partial official or owner-supplied provenance recorded (+4)');
  } else if (intel.verification_status === 'direct_confirmation_required') {
    score -= 4;
    reasons.push('Requires direct broker confirmation before registration (-4)');
  }

  if (intel.financial_promotion_compliance_flag === 1) {
    score -= 4;
    reasons.push('Requires UK FSMA Section 21 / regional financial promotion compliance review before activation (-4)');
  }

  const bounded = Math.max(0, Math.min(100, score));
  let tier: PriorityTier = 'medium';
  if (hasExistingRelationship || (bounded >= 74 && (network?.network_type === 'shared_network' || intel.corporate_eligibility_status === 'confirmed_accepted'))) {
    tier = 'quick_win';
  } else if (bounded >= 62) {
    tier = 'high';
  } else if (bounded >= 42) {
    tier = 'medium';
  } else if (bounded >= 22) {
    tier = 'low';
  } else {
    tier = 'deferred';
  }

  return {
    score: bounded,
    tier,
    explanation: reasons.length > 0 ? reasons.join('; ') + '.' : 'Standard research baseline priority.',
  };
}

// --- INTELLIGENT APPLICATION PREPARATION PACKAGE & BROKER-SPECIFIC ENQUIRY EMAILS (Sections 13 & 14) ---

export function computeProfileMissingFields(profile: PartnerProfileRecord): string[] {
  const missing: string[] = [];
  if (profile.profile_type === 'corporate') {
    if (!profile.legal_entity_name.trim()) missing.push('Registered company name');
    if (!profile.company_registration_number.trim()) missing.push('UK Companies House registration number');
    if (!profile.country_of_incorporation_or_residence.trim()) missing.push('Country of incorporation');
    if (!profile.registered_address.trim()) missing.push('Registered business address');
    if (!profile.authorised_representative.trim()) missing.push('Authorised representative / director full name');
    if (!profile.business_email.trim()) missing.push('Official corporate partnerships email');
    if (!profile.business_phone.trim()) missing.push('Business contact phone number');
    if (!profile.primary_website.trim()) missing.push('Primary website URL');
    if (!profile.business_activities.trim()) missing.push('Corporate business activities description');
  } else {
    if (!profile.legal_entity_name.trim()) missing.push('Applicant full legal name');
    if (!profile.country_of_incorporation_or_residence.trim()) missing.push('Country of residence');
    if (!profile.business_email.trim()) missing.push('Contact email address');
    if (!profile.business_phone.trim()) missing.push('Contact telephone number');
    if (!profile.primary_website.trim()) missing.push('Primary website URL');
    if (!profile.professional_background.trim()) missing.push('Professional background summary');
  }
  return missing;
}

export function buildApplicationPackage(params: {
  intel: BrokerAffiliateIntelligenceRecord;
  brokerName: string;
  brokerSlug: string;
  profiles: PartnerProfileRecord[];
  channels: MarketingChannelRecord[];
  existingRelationships: BrokerPartnershipRecord[];
  network?: AffiliateNetworkRecord | null;
}): ApplicationPreparationPackage {
  const { intel, brokerName, brokerSlug, profiles, channels, existingRelationships, network } = params;

  const corporateProfile =
    profiles.find((p) => p.profile_type === 'corporate' && p.is_preferred === 1) ||
    profiles.find((p) => p.profile_type === 'corporate') ||
    null;
  const individualProfile = profiles.find((p) => p.profile_type === 'individual') || null;

  const existingRecords = existingRelationships.filter((r) => r.is_existing_relationship === 1);
  const duplicateRegistrationBlocked = existingRecords.length > 0;

  // Determine recommended applicant structure
  let recommendedType: ApplicationPreparationPackage['recommendedApplicantType'] = 'corporate';
  let alternativeType: ApplicationPreparationPackage['alternativeApplicantType'] = 'individual';
  let reasoning = intel.preferred_applicant_reasoning || '';

  if (duplicateRegistrationBlocked) {
    recommendedType = 'review_existing';
    alternativeType =
      existingRecords.some((r) => r.applicant_type === 'individual') &&
      (intel.corporate_eligibility_status === 'confirmed_accepted' || intel.corporate_eligibility_status === 'accepted_with_conditions')
        ? 'corporate'
        : 'none';
    reasoning =
      reasoning ||
      `An owner-supplied existing relationship already exists for ${brokerName}. Do not submit a duplicate registration until account status, sub-campaign support for yourmarketgateway.com, and corporate conversion/coexistence options are confirmed directly with the partner desk.`;
  } else if (intel.has_affiliate_programme === 'confirmed_unavailable') {
    recommendedType = 'not_applicable';
    alternativeType = 'none';
    reasoning =
      reasoning ||
      `${brokerName} does not currently offer an open public commercial affiliate programme suitable for UK publisher onboarding.`;
  } else if (
    intel.corporate_eligibility_status === 'confirmed_accepted' ||
    intel.corporate_eligibility_status === 'accepted_with_conditions'
  ) {
    recommendedType = 'corporate';
    alternativeType =
      intel.individual_eligibility_status === 'confirmed_accepted' ||
      intel.individual_eligibility_status === 'accepted_with_conditions'
        ? 'individual'
        : 'none';
    reasoning =
      reasoning ||
      `Topquest Limited (UK-registered company) is the preferred applicant structure for new YMG partnerships where corporate onboarding is permitted.`;
  } else if (
    intel.individual_eligibility_status === 'confirmed_accepted' ||
    intel.individual_eligibility_status === 'accepted_with_conditions'
  ) {
    recommendedType = 'individual';
    alternativeType = 'corporate';
    reasoning =
      reasoning ||
      `Individual registration is documented while corporate terms require direct confirmation with ${brokerName}.`;
  } else {
    recommendedType = 'corporate';
    alternativeType = 'individual';
    reasoning =
      reasoning ||
      `Corporate registration under Topquest Limited is preferred pending direct confirmation of UK publisher eligibility from ${brokerName}.`;
  }

  const activeProfile =
    recommendedType === 'individual'
      ? individualProfile
      : recommendedType === 'corporate'
        ? corporateProfile
        : existingRecords[0]?.applicant_type === 'individual'
          ? individualProfile || corporateProfile
          : corporateProfile;

  const approvedChannels = channels.filter((c) => c.is_approved_for_applications === 1);
  const channelNamesList = approvedChannels.map((c) => `${c.name}${c.official_url ? ` (${c.official_url})` : ''}`).join('; ');

  const profileMissing = activeProfile ? computeProfileMissingFields(activeProfile) : ['No partner profile configured'];

  const baseAutomation = safeJsonParse<AutomationReadiness>(intel.automation_readiness_json, {
    automationEligible: false,
    applicationUrl: intel.affiliate_registration_url || intel.partner_portal_url || '',
    formFields: [],
    prerequisites: [],
    manualCheckpoints: [],
    requiresCaptchaOrAntiBot: true,
    requiresEmailVerification: true,
    requiresManualKycOrKyb: true,
    requiresContractAcceptance: true,
    submissionConfirmationRequirement: 'Explicit owner confirmation required before any external submission.',
  });

  const valOrFlag = (val: string | undefined, placeholder: string): { value: string; missing: boolean } => {
    const trimmed = (val || '').trim();
    if (!trimmed) return { value: `[OWNER INPUT REQUIRED: ${placeholder}]`, missing: true };
    return { value: trimmed, missing: false };
  };

  const applicantEntity = valOrFlag(activeProfile?.legal_entity_name, recommendedType === 'individual' ? 'Full legal name' : 'Topquest Limited');
  const regNo = valOrFlag(activeProfile?.company_registration_number, 'UK Companies House number');
  const country = valOrFlag(activeProfile?.country_of_incorporation_or_residence, 'United Kingdom');
  const repName = valOrFlag(activeProfile?.authorised_representative || activeProfile?.legal_entity_name, 'Authorised director / contact name');
  const email = valOrFlag(activeProfile?.business_email, 'Corporate partnership email');
  const phone = valOrFlag(activeProfile?.business_phone, 'Business contact telephone');
  const website = valOrFlag(activeProfile?.primary_website || 'https://yourmarketgateway.com', 'Primary website URL');
  const promoSummary = valOrFlag(
    activeProfile?.intended_promotional_activities ||
      'Independent financial broker research, jurisdictional regulatory comparison, and educational trading calculators on Your Market Gateway (yourmarketgateway.com), supported by established educational brand Your Trade Mentor.',
    'Intended promotional activities'
  );

  const suggestedFormFields: ApplicationPreparationPackage['suggestedFormFields'] = [
    {
      fieldName: 'account_type',
      label: 'Partner Account Type',
      fieldType: 'select',
      required: true,
      suggestedValue: recommendedType === 'individual' ? 'Individual' : 'Corporate / Company',
      needsOwnerInput: recommendedType === 'review_existing',
      notes: recommendedType === 'review_existing' ? 'Confirm whether extending existing account or opening corporate account.' : undefined,
    },
    {
      fieldName: 'company_or_applicant_name',
      label: recommendedType === 'individual' ? 'Applicant Legal Name' : 'Registered Company Name',
      fieldType: 'text',
      required: true,
      suggestedValue: applicantEntity.value,
      needsOwnerInput: applicantEntity.missing,
    },
    ...(recommendedType !== 'individual'
      ? [
          {
            fieldName: 'company_registration_number',
            label: 'Company Registration Number',
            fieldType: 'text',
            required: true,
            suggestedValue: regNo.value,
            needsOwnerInput: regNo.missing,
          },
        ]
      : []),
    {
      fieldName: 'country',
      label: 'Country of Incorporation / Residence',
      fieldType: 'select',
      required: true,
      suggestedValue: country.value,
      needsOwnerInput: country.missing,
    },
    {
      fieldName: 'contact_person',
      label: 'Authorised Representative / Primary Contact',
      fieldType: 'text',
      required: true,
      suggestedValue: repName.value,
      needsOwnerInput: repName.missing,
    },
    {
      fieldName: 'email',
      label: 'Business Email Address',
      fieldType: 'email',
      required: true,
      suggestedValue: email.value,
      needsOwnerInput: email.missing,
    },
    {
      fieldName: 'phone',
      label: 'Business Telephone',
      fieldType: 'tel',
      required: true,
      suggestedValue: phone.value,
      needsOwnerInput: phone.missing,
    },
    {
      fieldName: 'primary_website',
      label: 'Primary Website / Publisher Property',
      fieldType: 'url',
      required: true,
      suggestedValue: website.value,
      needsOwnerInput: website.missing,
    },
    {
      fieldName: 'marketing_channels',
      label: 'Approved Marketing Assets & Channels',
      fieldType: 'textarea',
      required: true,
      suggestedValue: channelNamesList || 'https://yourmarketgateway.com',
      needsOwnerInput: approvedChannels.length === 0,
      notes: 'Do not claim unverified traffic volumes; state that Your Market Gateway is newly launched alongside Your Trade Mentor educational channels.',
    },
    {
      fieldName: 'promotional_method',
      label: 'Intended Promotional Activities & Compliance Approach',
      fieldType: 'textarea',
      required: true,
      suggestedValue: promoSummary.value,
      needsOwnerInput: promoSummary.missing,
    },
  ];

  const requiredDocs = safeJsonParse<string[]>(intel.required_verification_documents_json, []);
  const docsChecklist = [
    ...(requiredDocs.length > 0
      ? requiredDocs
      : recommendedType === 'individual'
        ? ['Government-issued photo ID (Passport or Driving Licence)', 'Recent proof of UK residential address (within 3 months)']
        : [
            'Certificate of Incorporation (Topquest Limited, Companies House)',
            'Memorandum & Articles of Association / Confirmation Statement',
            'Director & UBO (>25%) Identity & Address Verification',
            'Corporate Bank Account Confirmation (matching Topquest Limited)',
          ]),
    'SECURITY RULE: Upload all KYC/KYB identity and banking documents ONLY inside the broker’s official secure partner portal — never store them in YMG.',
  ];

  const missingInfoChecklist = [
    ...profileMissing.map((m) => `Reusable profile incomplete: ${m}`),
    ...(intel.contact_email ? [] : [`Partner desk email not publicly listed for ${brokerName} — verify via official website contact form.`]),
    ...(intel.corporate_eligibility_status === 'direct_confirmation_required'
      ? [`Confirm directly with ${brokerName} whether UK-registered company Topquest Limited is accepted.`]
      : []),
    ...(approvedChannels.some((c) => c.analytics_verified === 0)
      ? ['Channel audience/traffic analytics are not yet verified — do not enter estimated traffic counts on broker forms.']
      : []),
  ];

  const restrictions: string[] = [];
  if (intel.promotional_restrictions) restrictions.push(intel.promotional_restrictions);
  if (intel.financial_promotion_compliance_flag === 1) {
    restrictions.push(
      'UK FSMA Section 21 / FCA Financial Promotions Flag: Qualified compliance review is required before displaying any public referral CTA or promotional material accessible to UK residents.'
    );
  }
  restrictions.push('Affiliate account approval does NOT authorise public commercial activation on Your Market Gateway.');

  const ownerDecisions: string[] = [];
  if (duplicateRegistrationBlocked) {
    ownerDecisions.push(
      `Confirm existing ${brokerName} account status, current entity/tier, and whether to add yourmarketgateway.com as a tracked campaign or enquire about corporate transition.`
    );
  } else {
    ownerDecisions.push(
      `Confirm applicant structure (${recommendedType === 'corporate' ? 'Topquest Limited (Corporate)' : recommendedType === 'individual' ? 'Individual' : 'Review'}) before proceeding.`
    );
  }
  if (network && network.network_type === 'shared_network') {
    ownerDecisions.push(
      `Decide whether to onboard via shared network ${network.name} (single publisher registration across multiple brands) or pursue direct onboarding.`
    );
  }
  ownerDecisions.push('Complete mandatory email verification, KYC/KYB identity checks, and contractual agreement acceptance directly on the official broker portal.');
  ownerDecisions.push('Complete compliance review and explicit activation authorisation before any public link is enabled.');

  // Build tailored broker-specific enquiry email (NEVER generic!)
  const existingNote = existingRecords[0];
  let emailPurpose: ApplicationPreparationPackage['enquiryEmailDraft']['purpose'] = 'corporate_eligibility_confirmation';
  let subject = '';
  let body = '';

  const senderSig = `${activeProfile?.authorised_representative || '[Authorised Representative Name]'}\n${
    activeProfile?.legal_entity_name || 'Topquest Limited'
  } (United Kingdom)\nYour Market Gateway — https://yourmarketgateway.com\n${activeProfile?.business_email || '[Corporate Email]'}`;

  if (existingNote) {
    emailPurpose = 'existing_account_extension';
    const refIdText = existingNote.external_affiliate_id ? ` (existing reference/ID: ${existingNote.external_affiliate_id})` : '';
    subject = `Existing Partner Account Enquiry — Adding Your Market Gateway (yourmarketgateway.com) & Corporate Structure Clarification (${brokerName})`;
    body = `Dear ${brokerName} Partnerships Team,

We currently hold an existing ${existingNote.applicant_type} partner relationship with ${brokerName}${refIdText}. Before taking any new registration steps — and strictly to avoid creating a duplicate account — we would appreciate your written confirmation on the following points:

1. Account Status & Contracting Entity: Please confirm the current status of our existing partner account, the contracting ${brokerName} legal entity, and the commercial model currently applied.
2. Adding Your Market Gateway (https://yourmarketgateway.com): We are launching Your Market Gateway, an independent financial broker research, regulatory comparison, and trading education platform operated by Topquest Limited (UK). Can our existing partner account support Your Market Gateway with dedicated, separate tracking links and campaign IDs?
3. ${
      existingNote.applicant_type === 'individual'
        ? 'Corporate Structure / Coexistence: As Your Market Gateway is operated by Topquest Limited (a UK-registered limited company), can the existing individual account be converted to a corporate account while preserving existing referrals and accrued entitlements, or may a separate corporate partner account coexist for Topquest Limited?'
        : 'Corporate Scope & Multi-Site Compliance: Please confirm whether additional websites operated by Topquest Limited may be registered under our existing corporate agreement and specify any country, product, or UK/EEA financial promotion approval requirements.'
    }
4. Permitted Jurisdictions & Products: Please confirm which client jurisdictions and financial products we are contractually permitted to reference, together with any mandatory risk warnings or brand bidding restrictions.

We look forward to your guidance before configuring any campaigns.

Kind regards,
${senderSig}`;
  } else if (intel.has_affiliate_programme === 'confirmed_unavailable') {
    emailPurpose = 'direct_programme_enquiry';
    subject = `Institutional / Publisher Partnership Enquiry — Your Market Gateway (Topquest Limited, UK) & ${brokerName}`;
    body = `Dear ${brokerName} Partnerships / Business Development Team,

We operate Your Market Gateway (https://yourmarketgateway.com), an independent global financial broker research, jurisdictional regulatory verification, and trading education platform operated by Topquest Limited in the United Kingdom.

${brokerName} is currently included in our independent regulatory research directory. Our research indicates that ${brokerName} does not operate a standard public affiliate portal for UK corporate publishers. Could you kindly advise whether ${brokerName} offers any corporate publisher, introducing broker, or institutional referral arrangement available to a UK-registered limited company (Topquest Limited), and if so, outline the eligibility criteria, permitted client jurisdictions, and compliance process?

For clarity, our editorial inclusion and research methodology remain strictly independent of any commercial arrangement.

Kind regards,
${senderSig}`;
  } else {
    emailPurpose =
      network && network.network_type === 'shared_network'
        ? 'network_or_application_follow_up'
        : 'corporate_eligibility_confirmation';
    subject = `Corporate Publisher Partnership Enquiry (${intel.programme_name || `${brokerName} Partners`}) — Topquest Limited / Your Market Gateway`;
    body = `Dear ${brokerName} Partnerships Team,

We are writing on behalf of Topquest Limited, a UK-registered limited company operating Your Market Gateway (https://yourmarketgateway.com) — an independent financial broker regulatory research, comparison, and trading calculator platform — alongside our established trading education brand, Your Trade Mentor.

Ahead of submitting a formal corporate partner application${
      network ? ` (we also note your programme presence via ${network.name})` : intel.affiliate_registration_url ? ` via ${intel.affiliate_registration_url}` : ''
    }, could you please confirm:

1. UK Corporate Publisher Eligibility: Does ${intel.programme_name || `${brokerName}'s partner programme`} accept UK-registered limited companies (Topquest Limited) operating independent broker comparison and educational websites?
2. Contracting Legal Entities & Multi-Jurisdiction Coverage: Does a single partner agreement cover multiple ${brokerName} regulated entities (and separate client jurisdictions), or are separate regional partner agreements required?
3. Commercial Structure & Multi-Channel Tracking: Which commission structures (${safeJsonParse<string[]>(intel.commercial_models_json, ['unconfirmed']).join(', ')}) are available for corporate publishers, and can separate tracking links/sub-campaigns be created across our approved educational channels?
4. Compliance & Financial Promotion Requirements: Please share the current Partner Terms & Conditions and any UK FCA / regional financial promotion approval requirements prior to publishing any referral links.

Thank you for your assistance.

Kind regards,
${senderSig}`;
  }

  const evidenceUrls = safeJsonParse<string[]>(intel.evidence_urls_json, []);
  const commercialModels = safeJsonParse<string[]>(intel.commercial_models_json, ['unconfirmed']);

  return {
    generatedAt: new Date().toISOString(),
    brokerId: intel.broker_id,
    brokerName,
    brokerSlug,
    programmeName: intel.programme_name || `${brokerName} Partner Programme`,
    officialRegistrationUrl: intel.affiliate_registration_url || intel.corporate_application_url || intel.partner_portal_url || '',
    partnerPortalUrl: intel.partner_portal_url || intel.affiliate_registration_url || '',
    recommendedApplicantType: recommendedType,
    recommendedApplicantReasoning: reasoning,
    alternativeApplicantType: alternativeType,
    duplicateRegistrationBlocked,
    existingRelationships: existingRecords.map((r) => ({
      id: r.id,
      relationshipName: r.relationship_name,
      applicantType: r.applicant_type,
      provenance: r.provenance,
      externalAffiliateId: r.external_affiliate_id,
      lifecycleState: r.lifecycle_state,
      notes: r.notes,
    })),
    selectedProfileSummary: {
      id: activeProfile?.id ?? null,
      profileType: activeProfile?.profile_type ?? 'none',
      profileName: activeProfile?.profile_name ?? 'No profile selected',
    },
    approvedChannelsIncluded: approvedChannels.map((c) => ({
      slug: c.slug,
      name: c.name,
      url: c.official_url,
      analyticsVerified: c.analytics_verified === 1,
    })),
    suggestedFormFields,
    requiredDocumentsChecklist: docsChecklist,
    missingInformationChecklist: missingInfoChecklist,
    applicableMarketingRestrictions: restrictions,
    complianceReviewRequired: intel.financial_promotion_compliance_flag === 1,
    commercialOptionsSummary: {
      models: commercialModels,
      advertisedSummary: intel.advertised_commission_summary || 'Not publicly disclosed — direct confirmation required.',
      disclaimer:
        'Publicly advertised terms are indicative only and never guaranteed income. Individually negotiated terms must be recorded separately upon written broker confirmation.',
      paymentFrequency: intel.payment_frequency || 'Direct confirmation required',
      minPayout: intel.min_payout_threshold || 'Direct confirmation required',
    },
    supportingEvidenceUrls: evidenceUrls,
    ownerDecisionsRequired: ownerDecisions,
    recommendedNextAction:
      intel.recommended_next_action ||
      (duplicateRegistrationBlocked
        ? 'Send existing-account extension & corporate clarification enquiry — do NOT submit duplicate registration.'
        : 'Complete missing Topquest Limited profile fields, review package, and approve application or enquiry.'),
    automationReadiness: {
      ...baseAutomation,
      automationEligible: !duplicateRegistrationBlocked && intel.has_affiliate_programme === 'confirmed' && Boolean(intel.affiliate_registration_url),
      applicationUrl: intel.affiliate_registration_url || intel.partner_portal_url || baseAutomation.applicationUrl,
      formFields: suggestedFormFields.map((f) => ({
        fieldName: f.fieldName,
        label: f.label,
        fieldType: f.fieldType as AutomationReadiness['formFields'][number]['fieldType'],
        required: f.required,
        suggestedValue: f.suggestedValue,
        notes: f.notes,
      })),
      prerequisites: [
        'Owner completes missing fields in Topquest Limited corporate profile.',
        'Owner explicitly approves application submission.',
        ...(duplicateRegistrationBlocked ? ['BLOCKED: Existing owner-supplied partnership must be clarified before any new registration.'] : []),
      ],
      manualCheckpoints: [
        'CAPTCHA / bot verification (never bypass)',
        'Email verification link',
        'Director & UBO KYC / Corporate KYB upload on official broker portal',
        'Formal acceptance of broker Partner Terms & Conditions',
        'Post-approval compliance & UK FSMA Section 21 review before commercial activation',
      ],
      requiresCaptchaOrAntiBot: true,
      requiresEmailVerification: true,
      requiresManualKycOrKyb: true,
      requiresContractAcceptance: true,
      submissionConfirmationRequirement: 'Requires explicit owner sign-off and duplicate-check confirmation prior to execution.',
    },
    enquiryEmailDraft: {
      recipientHint: intel.contact_email || intel.partnership_department_contact || `Partnerships desk via ${intel.partner_portal_url || intel.affiliate_registration_url || 'official broker website'}`,
      subject,
      body,
      purpose: emailPurpose,
    },
  };
}
