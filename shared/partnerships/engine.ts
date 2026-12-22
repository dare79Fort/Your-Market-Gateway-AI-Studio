// Phase 4A — Shared Partnership Intelligence Engine
// Lifecycle state-machine validation, transparent prioritisation, sensitive-data guard,
// intelligent application preparation packages, and broker-specific enquiry emails.

import { CORPORATE_INFO } from '../corporate.ts';
import {
  ADDRESS_TYPE_LABELS,
  LIFECYCLE_STATES,
  NETWORK_TYPE_LABELS,
  PROGRAMME_TYPE_LABELS,
  SIMPLE_TO_CANONICAL_LIFECYCLE,
  type AddressType,
  type AffiliateNetworkRecord,
  type ApplicationPreparationPackage,
  type AutomationReadiness,
  type BrokerAffiliateIntelligenceRecord,
  type BrokerPartnershipRecord,
  type MarketingChannelRecord,
  type NetworkPublisherAccountRecord,
  type PartnerProfileRecord,
  type PartnershipLifecycleState,
  type PortableAssistantPackage,
  type PriorityTier,
  type ProgrammeType,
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

// --- SIMPLIFIED DIRECT PARTNERSHIP STATUS VALIDATION (Phase 4A.1) ---
// Authorised administrators can select any valid partnership status directly without
// sequential intermediate steps, while Active accurately reflects actual live public publication.

const CANONICAL_SIMPLIFIED_STATES: PartnershipLifecycleState[] = Object.values(SIMPLE_TO_CANONICAL_LIFECYCLE);

export interface LifecycleTransitionCheck {
  allowed: boolean;
  reason?: string;
  requiresOwnerConfirmation: boolean;
}

export function validateLifecycleTransition(params: {
  fromState: PartnershipLifecycleState;
  toState: PartnershipLifecycleState;
  ownerConfirmed?: boolean;
  globalCommercialActive?: boolean;
  complianceApproved?: boolean;
  referralLinkVerified?: boolean;
  hasLivePublicLink?: boolean;
}): LifecycleTransitionCheck {
  const { toState, hasLivePublicLink } = params;

  if (!LIFECYCLE_STATES.includes(toState)) {
    return { allowed: false, reason: `Unknown partnership status '${toState}'.`, requiresOwnerConfirmation: false };
  }

  if (toState === 'partnership_active' && hasLivePublicLink === false) {
    return {
      allowed: false,
      reason:
        'Active status reflects live public affiliate link publication. Save and enable an approved affiliate link in Affiliate Link & Publication Control first.',
      requiresOwnerConfirmation: false,
    };
  }

  return { allowed: true, requiresOwnerConfirmation: false };
}

export function getAllowedNextStates(_fromState?: PartnershipLifecycleState): PartnershipLifecycleState[] {
  return [...CANONICAL_SIMPLIFIED_STATES];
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
  const hasAnyAddress = Boolean(
    (profile.registered_address || '').trim() || (profile.correspondence_address || '').trim()
  );
  if (profile.profile_type === 'corporate') {
    if (!profile.legal_entity_name.trim()) missing.push('Registered company name');
    if (!profile.company_registration_number.trim()) missing.push('UK Companies House registration number');
    if (!profile.country_of_incorporation_or_residence.trim()) missing.push('Country of incorporation');
    if (!profile.registered_address.trim()) missing.push('Registered office address');
    if (!profile.authorised_representative.trim()) missing.push('Authorised representative / director full name');
    if (!profile.business_email.trim()) missing.push('Official corporate partnerships email');
    if (!profile.business_phone.trim()) missing.push('Business contact phone number');
    if (!profile.primary_website.trim()) missing.push('Primary website URL');
    if (!profile.business_activities.trim()) missing.push('Corporate business activities description');
  } else {
    if (!profile.legal_entity_name.trim()) missing.push('Applicant full legal name');
    if (!profile.country_of_incorporation_or_residence.trim()) missing.push('Country of residence');
    if (!hasAnyAddress) missing.push('Residential / correspondence address');
    if (!profile.business_email.trim()) missing.push('Contact email address');
    if (!profile.business_phone.trim()) missing.push('Contact telephone number');
    if (!profile.primary_website.trim()) missing.push('Primary website URL');
    if (!profile.professional_background.trim()) missing.push('Professional background summary');
  }
  return missing;
}

export function resolveProgrammeType(
  intel: BrokerAffiliateIntelligenceRecord,
  network?: AffiliateNetworkRecord | null
): ProgrammeType {
  if (intel.programme_type && intel.programme_type in PROGRAMME_TYPE_LABELS) {
    return intel.programme_type;
  }
  if (intel.has_affiliate_programme === 'confirmed_unavailable') return 'unavailable';
  if (network?.network_type === 'shared_network') return 'shared_network';
  if (network?.network_type === 'tracking_platform') return 'tracking_platform';
  if (network?.network_type === 'group_hub') return 'group_hub';
  return 'direct_portal';
}

export function buildApplicationPackage(params: {
  intel: BrokerAffiliateIntelligenceRecord;
  brokerName: string;
  brokerSlug: string;
  profiles: PartnerProfileRecord[];
  channels: MarketingChannelRecord[];
  existingRelationships: BrokerPartnershipRecord[];
  network?: AffiliateNetworkRecord | null;
  publisherAccounts?: NetworkPublisherAccountRecord[];
  selectedProfileType?: 'corporate' | 'individual';
  selectedAddressType?: AddressType;
  selectedProgrammeTrack?: 'affiliate' | 'shared_network' | 'ib';
}): ApplicationPreparationPackage {
  const {
    intel,
    brokerName,
    brokerSlug,
    profiles,
    channels,
    existingRelationships,
    network,
    publisherAccounts = [],
    selectedProfileType,
    selectedAddressType,
    selectedProgrammeTrack,
  } = params;

  const corporateProfile =
    profiles.find((p) => p.profile_type === 'corporate' && p.is_preferred === 1) ||
    profiles.find((p) => p.profile_type === 'corporate') ||
    null;
  const individualProfile = profiles.find((p) => p.profile_type === 'individual') || null;

  const existingRecords = existingRelationships.filter((r) => r.is_existing_relationship === 1);
  const duplicateRegistrationBlocked = existingRecords.length > 0;

  // Determine recommended applicant structure — Phase 4B.3 Individual-First Strategy:
  // 1. Individual affiliate application where permitted;
  // 2. Corporate application (Topquest Limited) where individual applications are unavailable or unsuitable;
  // 3. Direct partnership enquiry where neither route is clearly accessible.
  let recommendedType: ApplicationPreparationPackage['recommendedApplicantType'] = 'individual';
  let alternativeType: ApplicationPreparationPackage['alternativeApplicantType'] = 'corporate';
  let reasoning = intel.preferred_applicant_reasoning || '';

  const individualPermitted =
    intel.individual_eligibility_status === 'confirmed_accepted' ||
    intel.individual_eligibility_status === 'accepted_with_conditions';
  const corporatePermitted =
    intel.corporate_eligibility_status === 'confirmed_accepted' ||
    intel.corporate_eligibility_status === 'accepted_with_conditions';

  if (duplicateRegistrationBlocked) {
    recommendedType = 'review_existing';
    alternativeType =
      existingRecords.some((r) => r.applicant_type === 'individual') && corporatePermitted
        ? 'corporate'
        : 'none';
    reasoning =
      reasoning ||
      `An owner-supplied existing relationship already exists for ${brokerName}. Do not submit a duplicate registration until account status and sub-campaign support for yourmarketgateway.com are confirmed directly with the partner desk.`;
  } else if (intel.has_affiliate_programme === 'confirmed_unavailable') {
    recommendedType = 'not_applicable';
    alternativeType = 'none';
    reasoning =
      reasoning ||
      `${brokerName} does not currently offer an open public commercial affiliate programme suitable for UK publisher onboarding.`;
  } else if (individualPermitted) {
    recommendedType = 'individual';
    alternativeType = corporatePermitted ? 'corporate' : 'none';
    reasoning =
      reasoning ||
      `Individual affiliate application is recommended first where permitted by ${brokerName} to minimise onboarding friction, with Topquest Limited available as corporate fallback if required.`;
  } else if (corporatePermitted) {
    recommendedType = 'corporate';
    alternativeType = 'none';
    reasoning =
      reasoning ||
      `Individual registration is unavailable or restricted for ${brokerName}; proceed with corporate onboarding under Topquest Limited.`;
  } else {
    recommendedType = 'individual';
    alternativeType = 'corporate';
    reasoning =
      reasoning ||
      `Neither individual nor corporate self-service eligibility is publicly confirmed for ${brokerName}. Start with a direct partnership enquiry requesting individual affiliate onboarding (with Topquest Limited available if corporate contracting is mandatory).`;
  }

  // Respect explicit Corporate / Individual profile choice from the owner,
  // then per-broker saved preference if set, then Phase 4B.3 individual-first recommendation.
  const effectiveProfileType: 'corporate' | 'individual' =
    selectedProfileType === 'individual'
      ? 'individual'
      : selectedProfileType === 'corporate'
        ? 'corporate'
        : intel.preferred_applicant_type === 'corporate' && corporateProfile
          ? 'corporate'
          : intel.preferred_applicant_type === 'individual' && individualProfile
            ? 'individual'
            : recommendedType === 'individual'
              ? 'individual'
              : recommendedType === 'review_existing' && existingRecords[0]?.applicant_type === 'individual'
                ? 'individual'
                : 'corporate';

  const activeProfile =
    effectiveProfileType === 'individual'
      ? individualProfile || corporateProfile
      : corporateProfile || individualProfile;

  // Resolve separate saved addresses (Registered Office, Correspondence, Courier).
  // Preserve every owner-entered value; for corporate profiles, fall back to the
  // centralised authorised correspondence address only when correspondence_address is blank.
  // Never substitute the PO Box correspondence address into registered_address.
  const savedAddresses = {
    registered: (activeProfile?.registered_address || '').trim(),
    correspondence:
      (activeProfile?.correspondence_address || '').trim() ||
      (effectiveProfileType === 'corporate' ? CORPORATE_INFO.correspondenceAddress.singleLine : ''),
    courier: (activeProfile?.courier_address || '').trim(),
  };

  const resolvedAddressType: AddressType =
    selectedAddressType && selectedAddressType in ADDRESS_TYPE_LABELS
      ? selectedAddressType
      : activeProfile?.default_address_type && activeProfile.default_address_type in ADDRESS_TYPE_LABELS
        ? activeProfile.default_address_type
        : 'registered';

  const selectedAddressLabel = ADDRESS_TYPE_LABELS[resolvedAddressType];
  const rawChosenAddress = savedAddresses[resolvedAddressType];
  const fallbackAddress =
    rawChosenAddress || savedAddresses.registered || savedAddresses.correspondence || savedAddresses.courier || '';
  const selectedAddressValue = rawChosenAddress || fallbackAddress;

  // Exclude archived channels & include only active approved channels
  const approvedChannels = channels.filter(
    (c) => c.is_approved_for_applications === 1 && (c.is_archived ?? 0) === 0
  );
  const channelNamesList = approvedChannels
    .map((c) => `${c.name}${c.official_url ? ` (${c.official_url})` : ''}`)
    .join('; ');

  const profileMissing = activeProfile ? computeProfileMissingFields(activeProfile) : ['No partner profile configured'];

  // Programme classification & available tracks (Affiliate vs Shared Network vs IB)
  const programmeType = resolveProgrammeType(intel, network);
  const programmeTypeLabel = PROGRAMME_TYPE_LABELS[programmeType];

  const availableProgrammeTracks: ApplicationPreparationPackage['availableProgrammeTracks'] = [];
  if (network && network.network_type === 'shared_network') {
    availableProgrammeTracks.push({
      track: 'shared_network',
      label: `Shared Affiliate Marketplace (${network.name})`,
      url: network.publisher_registration_url || intel.partner_portal_url || intel.affiliate_registration_url || '',
      eligibilityNote: `Managed via shared marketplace ${network.name}. Reuse existing publisher account where permitted instead of creating duplicate accounts.`,
      caution:
        brokerSlug === 'ig'
          ? 'Reusability of the existing "Your Market Gateway" Impact.com account for IG requires direct confirmation inside the marketplace.'
          : undefined,
    });
  }

  const directAffiliateUrl =
    effectiveProfileType === 'corporate'
      ? intel.corporate_application_url || intel.affiliate_registration_url || intel.partner_portal_url || ''
      : intel.individual_application_url || intel.affiliate_registration_url || intel.partner_portal_url || '';

  if (directAffiliateUrl || intel.has_affiliate_programme !== 'confirmed_unavailable') {
    availableProgrammeTracks.push({
      track: 'affiliate',
      label:
        network && network.network_type === 'tracking_platform'
          ? `Direct Broker Affiliate Portal (uses ${network.name} tracking tech — separate registration)`
          : `${intel.programme_name || `${brokerName} Affiliate Programme`} (Direct Portal)`,
      url: directAffiliateUrl,
      eligibilityNote:
        effectiveProfileType === 'corporate'
          ? `Corporate eligibility: ${intel.corporate_eligibility_status.replace(/_/g, ' ')}`
          : `Individual eligibility: ${intel.individual_eligibility_status.replace(/_/g, ' ')}`,
    });
  }

  if (intel.ib_programme_url) {
    const ibRestricted =
      intel.ib_accepts_publishers === 'restricted' ||
      intel.ib_accepts_publishers === 'confirmed_unavailable' ||
      brokerSlug === 'ig';
    availableProgrammeTracks.push({
      track: 'ib',
      label: `${brokerName} Introducing Broker (IB) Programme`,
      url: intel.ib_programme_url,
      eligibilityNote: ibRestricted
        ? 'Restricted / institutional introducer programme — NOT automatically open to ordinary publisher websites.'
        : 'Introducing Broker arrangement — confirm whether website publishers are accepted alongside or separately from affiliate CPA.',
      caution: ibRestricted
        ? `Caution: ${brokerName}'s IB programme is typically intended for regulated or institutional introducers rather than standard comparison/education publishers. Confirm eligibility before applying.`
        : 'IB programmes may require different regulatory disclosures or trading-volume structures than standard affiliate programmes.',
    });
  }

  const defaultTrack: 'affiliate' | 'shared_network' | 'ib' =
    selectedProgrammeTrack && availableProgrammeTracks.some((t) => t.track === selectedProgrammeTrack)
      ? selectedProgrammeTrack
      : availableProgrammeTracks[0]?.track || 'affiliate';

  const activeTrackObj = availableProgrammeTracks.find((t) => t.track === defaultTrack) || availableProgrammeTracks[0];
  const resolvedPortalUrl =
    activeTrackObj?.url ||
    intel.affiliate_registration_url ||
    intel.partner_portal_url ||
    intel.ib_programme_url ||
    '';

  // Reusable shared network publisher account matching
  let reusableNetworkAccount: ApplicationPreparationPackage['reusableNetworkAccount'] = null;
  if (network && network.network_type === 'shared_network') {
    const networkAccounts = publisherAccounts.filter((a) => a.affiliate_network_id === network.id);
    const matchedAccount =
      networkAccounts.find((a) => a.applicant_type === effectiveProfileType && a.is_default === 1) ||
      networkAccounts.find((a) => a.applicant_type === effectiveProfileType) ||
      networkAccounts.find((a) => a.is_default === 1) ||
      networkAccounts[0];

    if (matchedAccount) {
      const ownershipUnverified = matchedAccount.applicant_type === 'unverified';
      const brokerSpecificReusabilityConfirmed =
        brokerSlug === 'ig' || ownershipUnverified ? false : matchedAccount.reusability_confirmed === 1;
      const brokerSpecificReusabilityNotes =
        brokerSlug === 'ig'
          ? `Existing ${network.name} account "${matchedAccount.account_name}" is recorded (${matchedAccount.applicant_type} · ${matchedAccount.account_status.replace(/_/g, ' ')}), but legal ownership structure and marketplace reusability for IG have NOT been confirmed — verify inside Impact.com before assuming access.`
          : ownershipUnverified || matchedAccount.reusability_confirmed !== 1
            ? matchedAccount.reusability_notes ||
              `Existing ${network.name} account "${matchedAccount.account_name}" is recorded, but legal ownership (corporate vs individual) and multi-broker marketplace eligibility have NOT yet been verified by the owner.`
            : matchedAccount.reusability_notes ||
              `Reusable ${network.name} publisher account (${matchedAccount.applicant_type}). Confirm brand-level terms inside ${network.name} rather than creating a duplicate publisher account.`;

      reusableNetworkAccount = {
        id: matchedAccount.id,
        networkName: network.name,
        accountName: matchedAccount.account_name,
        applicantType: matchedAccount.applicant_type,
        accountStatus: matchedAccount.account_status,
        reusabilityConfirmed: brokerSpecificReusabilityConfirmed,
        reusabilityNotes: brokerSpecificReusabilityNotes,
        portalUrl: matchedAccount.portal_url || network.publisher_registration_url || 'https://app.impact.com',
      };
    }
  }

  const baseAutomation = safeJsonParse<AutomationReadiness>(intel.automation_readiness_json, {
    automationEligible: false,
    applicationUrl: resolvedPortalUrl,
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

  const applicantEntity = valOrFlag(
    activeProfile?.legal_entity_name,
    effectiveProfileType === 'individual' ? 'Full legal name' : 'Topquest Limited'
  );
  const regNo = valOrFlag(
    activeProfile?.company_registration_number ||
      (effectiveProfileType === 'corporate' ? CORPORATE_INFO.companyRegistrationNumber : ''),
    'UK Companies House number'
  );
  const country = valOrFlag(activeProfile?.country_of_incorporation_or_residence, 'United Kingdom');
  const chosenAddr = valOrFlag(selectedAddressValue, selectedAddressLabel);
  const repName = valOrFlag(
    activeProfile?.authorised_representative || activeProfile?.legal_entity_name,
    'Authorised director / contact name'
  );
  const email = valOrFlag(activeProfile?.business_email, 'Partnership contact email');
  const phone = valOrFlag(activeProfile?.business_phone, 'Business contact telephone');
  const website = valOrFlag(activeProfile?.primary_website || 'https://yourmarketgateway.com', 'Primary website URL');
  const promoSummary = valOrFlag(
    activeProfile?.intended_promotional_activities ||
      'Independent financial broker research, jurisdictional regulatory comparison, and educational trading calculators on Your Market Gateway (yourmarketgateway.com), supported by established educational brand Your Trade Mentor.',
    'Intended promotional activities'
  );

  const addressFieldNotes =
    !rawChosenAddress && fallbackAddress
      ? `Selected '${selectedAddressLabel}' is blank — fell back to saved address. Add a dedicated ${selectedAddressLabel.toLowerCase()} under Profiles & Channels if needed.`
      : savedAddresses.correspondence && savedAddresses.correspondence !== savedAddresses.registered
        ? `Using ${selectedAddressLabel}. Alternative saved addresses are also included in the portable JSON package.`
        : undefined;

  const suggestedFormFields: ApplicationPreparationPackage['suggestedFormFields'] = [
    {
      fieldName: 'account_type',
      label: 'Partner Account Type',
      fieldType: 'select',
      required: true,
      suggestedValue: effectiveProfileType === 'individual' ? 'Individual' : 'Corporate / Company',
      needsOwnerInput: duplicateRegistrationBlocked,
      notes: duplicateRegistrationBlocked
        ? 'Existing relationship detected — confirm whether extending existing account or opening corporate account.'
        : `Selected via ${effectiveProfileType === 'corporate' ? 'Corporate' : 'Individual'} profile selector.`,
    },
    ...(reusableNetworkAccount
      ? [
          {
            fieldName: 'shared_network_publisher_account',
            label: `${reusableNetworkAccount.networkName} Publisher Account`,
            fieldType: 'text',
            required: false,
            suggestedValue: `${reusableNetworkAccount.accountName} (${reusableNetworkAccount.applicantType}, status: ${reusableNetworkAccount.accountStatus})`,
            needsOwnerInput: !reusableNetworkAccount.reusabilityConfirmed,
            notes: reusableNetworkAccount.reusabilityNotes,
          },
        ]
      : []),
    {
      fieldName: 'company_or_applicant_name',
      label: effectiveProfileType === 'individual' ? 'Applicant Legal Name' : 'Registered Company Name',
      fieldType: 'text',
      required: true,
      suggestedValue: applicantEntity.value,
      needsOwnerInput: applicantEntity.missing,
    },
    ...(effectiveProfileType === 'corporate'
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
      fieldName: 'business_address',
      label:
        !rawChosenAddress &&
        resolvedAddressType === 'registered' &&
        selectedAddressValue === savedAddresses.correspondence &&
        Boolean(savedAddresses.correspondence)
          ? 'Correspondence Address (Registered Office Not Yet Entered)'
          : selectedAddressLabel,
      fieldType: 'textarea',
      required: true,
      suggestedValue: chosenAddr.value,
      needsOwnerInput: chosenAddr.missing,
      notes: addressFieldNotes,
    },
    ...(savedAddresses.correspondence && resolvedAddressType !== 'correspondence'
      ? [
          {
            fieldName: 'correspondence_address',
            label: 'Correspondence Address (Reference)',
            fieldType: 'textarea',
            required: false,
            suggestedValue: savedAddresses.correspondence,
            needsOwnerInput: false,
          },
        ]
      : []),
    ...(savedAddresses.courier && resolvedAddressType !== 'courier'
      ? [
          {
            fieldName: 'courier_address',
            label: 'Courier / Delivery Address (Reference)',
            fieldType: 'textarea',
            required: false,
            suggestedValue: savedAddresses.courier,
            needsOwnerInput: false,
          },
        ]
      : []),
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
      label: 'Approved Active Marketing Assets & Channels',
      fieldType: 'textarea',
      required: true,
      suggestedValue: channelNamesList || 'https://yourmarketgateway.com',
      needsOwnerInput: approvedChannels.length === 0,
      notes: 'Only active, non-archived approved channels are included. Never claim unverified traffic volumes.',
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
      : effectiveProfileType === 'individual'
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
    ...profileMissing.map((m) => `Reusable ${effectiveProfileType} profile missing: ${m}`),
    ...(selectedAddressValue ? [] : [`Selected address (${selectedAddressLabel}) is blank — enter it under Profiles & Channels.`]),
    ...(intel.contact_email ? [] : [`Partner desk email not publicly listed for ${brokerName} — check official portal contact form.`]),
    ...(effectiveProfileType === 'corporate' && intel.corporate_eligibility_status === 'direct_confirmation_required'
      ? [`Confirm directly with ${brokerName} whether UK-registered company Topquest Limited is accepted.`]
      : []),
    ...(reusableNetworkAccount && !reusableNetworkAccount.reusabilityConfirmed
      ? [reusableNetworkAccount.reusabilityNotes]
      : []),
    ...(defaultTrack === 'ib' && activeTrackObj?.caution ? [activeTrackObj.caution] : []),
    ...(approvedChannels.some((c) => c.analytics_verified === 0)
      ? ['One or more marketing channels have unverified audience analytics — do not enter unverified traffic estimates on broker forms.']
      : []),
  ];

  const restrictions: string[] = [];
  if (intel.promotional_restrictions) restrictions.push(intel.promotional_restrictions);
  if (intel.financial_promotion_compliance_flag === 1) {
    restrictions.push(
      'UK FSMA Section 21 / FCA Financial Promotions Flag: Review UK/regional financial promotion rules before enabling public referral links.'
    );
  }
  restrictions.push('Affiliate account approval does NOT automatically publish public referral links on Your Market Gateway.');

  const ownerDecisions: string[] = [];
  if (duplicateRegistrationBlocked) {
    ownerDecisions.push(
      `Confirm existing ${brokerName} account status, current entity/tier, and whether to add yourmarketgateway.com as a tracked campaign or enquire about corporate transition.`
    );
  } else {
    ownerDecisions.push(
      `Confirm applicant profile (${effectiveProfileType === 'corporate' ? 'Corporate — Topquest Limited' : 'Individual'}) and address (${selectedAddressLabel}) before completing the external portal.`
    );
  }
  if (reusableNetworkAccount) {
    ownerDecisions.push(
      `Sign into existing ${reusableNetworkAccount.networkName} account "${reusableNetworkAccount.accountName}" instead of creating a duplicate publisher account.`
    );
  } else if (network && network.network_type === 'tracking_platform') {
    ownerDecisions.push(
      `${network.name} is a tracking technology provider, NOT a shared marketplace — register directly with ${brokerName}'s dedicated partner portal.`
    );
  }
  ownerDecisions.push('Complete mandatory email verification, KYC/KYB uploads, and agreement acceptance directly on the official portal.');
  ownerDecisions.push('Record the application date, confirmation reference, and status back in YMG after genuine submission.');

  // Build tailored broker-specific enquiry email
  const existingNote = existingRecords[0];
  let emailPurpose: ApplicationPreparationPackage['enquiryEmailDraft']['purpose'] = 'corporate_eligibility_confirmation';
  let subject = '';
  let body = '';

  const addressLine = selectedAddressValue ? `\n${selectedAddressLabel}: ${selectedAddressValue}` : '';
  const senderSig = `${activeProfile?.authorised_representative || '[Authorised Representative Name]'}\n${
    activeProfile?.legal_entity_name || (effectiveProfileType === 'corporate' ? 'Topquest Limited' : '[Applicant Name]')
  } (${activeProfile?.country_of_incorporation_or_residence || 'United Kingdom'})${addressLine}\nYour Market Gateway — https://yourmarketgateway.com\n${activeProfile?.business_email || '[Contact Email]'}`;

  if (existingNote) {
    emailPurpose = 'existing_account_extension';
    const refIdText = existingNote.external_affiliate_id ? ` (existing reference/ID: ${existingNote.external_affiliate_id})` : '';
    subject = `Existing Partner Account Enquiry — Adding Your Market Gateway (yourmarketgateway.com) & Corporate Structure Clarification (${brokerName})`;
    body = `Dear ${brokerName} Partnerships Team,

We currently hold an existing ${existingNote.applicant_type} partner relationship with ${brokerName}${refIdText}. Before taking any new registration steps — and strictly to avoid creating a duplicate account — we would appreciate your written confirmation on the following points:

1. Account Status & Contracting Entity: Please confirm the current status of our existing partner account, the contracting ${brokerName} legal entity, and the commercial model currently applied.
2. Adding Your Market Gateway (https://yourmarketgateway.com): We operate Your Market Gateway, an independent financial broker research, regulatory comparison, and trading education platform operated by Topquest Limited (UK). Can our existing partner account support Your Market Gateway with dedicated, separate tracking links and campaign IDs?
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
    const profileLabelText =
      effectiveProfileType === 'corporate'
        ? 'Topquest Limited, a UK-registered limited company'
        : `${activeProfile?.legal_entity_name || 'an individual UK publisher'} (Individual applicant)`;
    subject = `${effectiveProfileType === 'corporate' ? 'Corporate' : 'Individual'} Publisher Partnership Enquiry (${intel.programme_name || `${brokerName} Partners`}) — Your Market Gateway`;
    body = `Dear ${brokerName} Partnerships Team,

We are writing on behalf of ${profileLabelText} operating Your Market Gateway (https://yourmarketgateway.com) — an independent financial broker regulatory research, comparison, and trading calculator platform — alongside our established trading education brand, Your Trade Mentor.

Ahead of completing our partner application${
      network && network.network_type === 'shared_network'
        ? ` via ${network.name}${reusableNetworkAccount ? ` (existing publisher account: "${reusableNetworkAccount.accountName}")` : ''}`
        : resolvedPortalUrl
          ? ` via ${resolvedPortalUrl}`
          : ''
    }, could you please confirm:

1. UK Publisher Eligibility: Does ${intel.programme_name || `${brokerName}'s partner programme`} accept ${effectiveProfileType === 'corporate' ? 'UK-registered limited companies (Topquest Limited)' : 'UK-based individual publishers'} operating independent broker comparison and educational websites?
2. Contracting Legal Entities & Multi-Jurisdiction Coverage: Does a single partner agreement cover multiple ${brokerName} regulated entities (and separate client jurisdictions), or are separate regional partner agreements required?
3. Commercial Structure & Multi-Channel Tracking: Which commission structures (${safeJsonParse<string[]>(intel.commercial_models_json, ['unconfirmed']).join(', ')}) are available, and can separate tracking links/sub-campaigns be created across our approved educational channels?
4. Compliance & Financial Promotion Requirements: Please share the current Partner Terms & Conditions and any UK FCA / regional financial promotion approval requirements prior to publishing any referral links.

Thank you for your assistance.

Kind regards,
${senderSig}`;
  }

  const evidenceUrls = safeJsonParse<string[]>(intel.evidence_urls_json, []);
  const commercialModels = safeJsonParse<string[]>(intel.commercial_models_json, ['unconfirmed']);

  const manualCheckpoints = [
    'CAPTCHA / bot verification (never bypass)',
    'Email verification link',
    'Director & UBO KYC / Corporate KYB document upload on the official broker portal only',
    'Formal owner review and acceptance of Partner Terms & Conditions',
    'Explicit owner confirmation before clicking final Submit',
  ];

  const generatedAt = new Date().toISOString();
  const promptFieldLines = suggestedFormFields
    .map((f) => `- ${f.label}: ${f.suggestedValue}${f.needsOwnerInput ? ' [ASK OWNER BEFORE ENTERING]' : ''}`)
    .join('\n');
  const promptMissingLines =
    missingInfoChecklist.length > 0
      ? missingInfoChecklist.map((m) => `- ${m}`).join('\n')
      : '- None identified in profile — verify any broker-specific custom questions directly with owner.';

  const assistantPromptText = [
    `ASSISTED BROKER PARTNER APPLICATION PACKAGE — ${brokerName.toUpperCase()}`,
    `Generated by Your Market Gateway (Topquest Limited) at ${generatedAt}`,
    ``,
    `STRICT HUMAN-IN-THE-LOOP RULES:`,
    `1. Help pre-fill ONLY standard non-sensitive business/publisher form fields on the official portal below.`,
    `2. NEVER submit the final application, NEVER accept legal terms/contracts, NEVER solve/bypass CAPTCHAs, and NEVER invent unverified traffic statistics.`,
    `3. STOP before final submission so the owner can review every field, verify email/KYC/KYB, and submit manually.`,
    ``,
    `TARGET PROGRAMME:`,
    `- Broker: ${brokerName}`,
    `- Programme: ${intel.programme_name || `${brokerName} Partner Programme`}`,
    `- Classification: ${programmeTypeLabel}`,
    `- Selected Track: ${activeTrackObj?.label || defaultTrack}`,
    `- Official Portal URL: ${resolvedPortalUrl || '[Confirm official URL before proceeding]'}`,
    ...(reusableNetworkAccount
      ? [
          `- Reusable Shared Network Account: ${reusableNetworkAccount.networkName} -> "${reusableNetworkAccount.accountName}" (${reusableNetworkAccount.applicantType}, status: ${reusableNetworkAccount.accountStatus})`,
          `- Reusability Note: ${reusableNetworkAccount.reusabilityNotes}`,
        ]
      : []),
    ``,
    `SELECTED PROFILE & ADDRESS (${effectiveProfileType.toUpperCase()} / ${selectedAddressLabel.toUpperCase()}):`,
    promptFieldLines,
    ``,
    `ITEMS REQUIRING OWNER INPUT / CONFIRMATION:`,
    promptMissingLines,
    ``,
    `AFTER OWNER SUBMITS:`,
    `- Record Application Date, Confirmation Reference, Status (Submitted / Under Review), and Next Follow-Up Action inside Your Market Gateway Admin Console.`,
  ].join('\n');

  const portableAssistantPackage: PortableAssistantPackage = {
    schemaVersion: 'ymg-assisted-application-v1',
    generatedAt,
    intendedUse:
      'Portable structured package for owner-supervised assisted completion in ChatGPT Work or another authorised browser assistant.',
    ownerApprovalPolicy:
      'Owner must explicitly review all populated fields, confirm missing items, complete KYC/KYB and legal terms acceptance, and authorise final submission.',
    broker: {
      brokerId: intel.broker_id,
      brokerName,
      brokerSlug,
      programmeName: intel.programme_name || `${brokerName} Partner Programme`,
      programmeType,
      programmeTypeLabel,
      selectedTrack: defaultTrack,
      officialRegistrationUrl: resolvedPortalUrl,
      partnerPortalUrl: intel.partner_portal_url || intel.affiliate_registration_url || '',
      ibProgrammeUrl: intel.ib_programme_url || '',
      networkName: network?.name || null,
      networkClassification: network ? NETWORK_TYPE_LABELS[network.network_type] : null,
    },
    applicant: {
      selectedProfileType: effectiveProfileType,
      profileName: activeProfile?.profile_name || 'No profile selected',
      legalEntityName: activeProfile?.legal_entity_name || '',
      companyRegistrationNumber: effectiveProfileType === 'corporate' ? activeProfile?.company_registration_number || '' : '',
      country: activeProfile?.country_of_incorporation_or_residence || '',
      authorisedRepresentative: activeProfile?.authorised_representative || '',
      businessEmail: activeProfile?.business_email || '',
      businessPhone: activeProfile?.business_phone || '',
      primaryWebsite: activeProfile?.primary_website || 'https://yourmarketgateway.com',
      selectedAddressType: resolvedAddressType,
      selectedAddressLabel,
      selectedAddress: selectedAddressValue,
      allAddresses: savedAddresses,
    },
    reusableNetworkAccount: reusableNetworkAccount
      ? {
          networkName: reusableNetworkAccount.networkName,
          accountName: reusableNetworkAccount.accountName,
          applicantType: reusableNetworkAccount.applicantType,
          accountStatus: reusableNetworkAccount.accountStatus,
          reusabilityConfirmed: reusableNetworkAccount.reusabilityConfirmed,
          reusabilityNotes: reusableNetworkAccount.reusabilityNotes,
          portalUrl: reusableNetworkAccount.portalUrl,
        }
      : null,
    marketingChannels: approvedChannels.map((c) => ({
      name: c.name,
      channelType: c.channel_type,
      url: c.official_url,
      description: c.description,
      audienceSizeVerified: c.audience_size_verified,
      audienceGeographyVerified: c.audience_geography_verified,
      analyticsVerified: c.analytics_verified === 1,
    })),
    fieldMap: suggestedFormFields.map((f) => ({
      fieldName: f.fieldName,
      label: f.label,
      value: f.suggestedValue,
      required: f.required,
      needsOwnerInput: f.needsOwnerInput,
      notes: f.notes,
    })),
    missingInformationOnly: missingInfoChecklist,
    manualCheckpoints,
    complianceCaveats: restrictions,
    assistantPromptText,
  };

  return {
    generatedAt,
    brokerId: intel.broker_id,
    brokerName,
    brokerSlug,
    programmeName: intel.programme_name || `${brokerName} Partner Programme`,
    programmeType,
    programmeTypeLabel,
    selectedProgrammeTrack: defaultTrack,
    availableProgrammeTracks,
    officialRegistrationUrl: resolvedPortalUrl,
    partnerPortalUrl: intel.partner_portal_url || intel.affiliate_registration_url || '',
    ibProgrammeUrl: intel.ib_programme_url || '',
    recommendedApplicantType: recommendedType,
    recommendedApplicantReasoning: reasoning,
    alternativeApplicantType: alternativeType,
    selectedApplicantType: effectiveProfileType,
    selectedAddressType: resolvedAddressType,
    selectedAddressLabel,
    selectedAddressValue,
    savedAddresses,
    reusableNetworkAccount,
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
      audienceSizeVerified: c.audience_size_verified,
      audienceGeographyVerified: c.audience_geography_verified,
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
        : 'Review selected profile & address, open the official portal, and record your submission in YMG.'),
    automationReadiness: {
      ...baseAutomation,
      automationEligible: !duplicateRegistrationBlocked && intel.has_affiliate_programme === 'confirmed' && Boolean(resolvedPortalUrl),
      applicationUrl: resolvedPortalUrl || baseAutomation.applicationUrl,
      formFields: suggestedFormFields.map((f) => ({
        fieldName: f.fieldName,
        label: f.label,
        fieldType: f.fieldType as AutomationReadiness['formFields'][number]['fieldType'],
        required: f.required,
        suggestedValue: f.suggestedValue,
        notes: f.notes,
      })),
      prerequisites: [
        `Owner confirms ${effectiveProfileType} profile and ${selectedAddressLabel}.`,
        'Owner explicitly approves application submission.',
        ...(duplicateRegistrationBlocked ? ['BLOCKED: Existing owner-supplied partnership must be clarified before any new registration.'] : []),
      ],
      manualCheckpoints,
      requiresCaptchaOrAntiBot: true,
      requiresEmailVerification: true,
      requiresManualKycOrKyb: true,
      requiresContractAcceptance: true,
      submissionConfirmationRequirement: 'Requires explicit owner sign-off and duplicate-check confirmation prior to execution.',
    },
    portableAssistantPackage,
    enquiryEmailDraft: {
      recipientHint: intel.contact_email || intel.partnership_department_contact || `Partnerships desk via ${intel.partner_portal_url || intel.affiliate_registration_url || 'official broker website'}`,
      subject,
      body,
      purpose: emailPurpose,
    },
  };
}
