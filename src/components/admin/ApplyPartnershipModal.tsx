import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Check,
  ClipboardCopy,
  Download,
  ExternalLink,
  FileJson,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import { apiGet, apiSend } from '../../lib/api';
import {
  ADDRESS_TYPES,
  ADDRESS_TYPE_LABELS,
  SIMPLE_STATUS_LABELS,
  type AddressType,
  type ApplicationPreparationPackage,
  type SimplePartnershipStatus,
} from '../../../shared/partnerships/types';

interface ApplyPartnershipModalProps {
  brokerId: number;
  brokerName: string;
  adminToken: string;
  initialPackage: ApplicationPreparationPackage;
  onClose: () => void;
  onRecorded: () => Promise<void> | void;
  onNotify: (type: 'ok' | 'err', text: string) => void;
}

function safeHttpHref(url: string | null | undefined): string | null {
  const trimmed = (url || '').trim();
  return /^https?:\/\//i.test(trimmed) ? trimmed : null;
}

export function ApplyPartnershipModal({
  brokerId,
  brokerName,
  adminToken,
  initialPackage,
  onClose,
  onRecorded,
  onNotify,
}: ApplyPartnershipModalProps) {
  const [pkg, setPkg] = useState<ApplicationPreparationPackage>(initialPackage);
  const [profileType, setProfileType] = useState<'corporate' | 'individual'>(initialPackage.selectedApplicantType);
  const [addressType, setAddressType] = useState<AddressType>(initialPackage.selectedAddressType);
  const [programmeTrack, setProgrammeTrack] = useState<'affiliate' | 'shared_network' | 'ib'>(
    initialPackage.selectedProgrammeTrack
  );
  const [reloading, setReloading] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [portalOpened, setPortalOpened] = useState(false);

  // Record Submission Form
  const todayIso = new Date().toISOString().slice(0, 10);
  const [recordStatus, setRecordStatus] = useState<SimplePartnershipStatus>('submitted');
  const [applicationDate, setApplicationDate] = useState(todayIso);
  const [confirmationReference, setConfirmationReference] = useState('');
  const [expectedResponseDate, setExpectedResponseDate] = useState('');
  const [nextAction, setNextAction] = useState('Await broker review and approval confirmation.');
  const [notes, setNotes] = useState('');
  const [savingRecord, setSavingRecord] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const reloadPackage = async (
    nextProfile: 'corporate' | 'individual',
    nextAddress: AddressType,
    nextTrack: 'affiliate' | 'shared_network' | 'ib'
  ) => {
    setReloading(true);
    try {
      const qs = new URLSearchParams({
        profileType: nextProfile,
        addressType: nextAddress,
        programmeTrack: nextTrack,
      });
      const data = await apiGet<{ applicationPackage: ApplicationPreparationPackage | null }>(
        `/api/admin/partnerships/brokers/${brokerId}?${qs.toString()}`,
        adminToken
      );
      if (data.applicationPackage) {
        setPkg(data.applicationPackage);
      }
    } catch (err: any) {
      onNotify('err', err?.message || 'Could not regenerate application package.');
    } finally {
      setReloading(false);
    }
  };

  const handleProfileChange = (next: 'corporate' | 'individual') => {
    setProfileType(next);
    reloadPackage(next, addressType, programmeTrack);
  };

  const handleAddressChange = (next: AddressType) => {
    setAddressType(next);
    reloadPackage(profileType, next, programmeTrack);
  };

  const handleTrackChange = (next: 'affiliate' | 'shared_network' | 'ib') => {
    setProgrammeTrack(next);
    reloadPackage(profileType, addressType, next);
  };

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
    } catch {
      onNotify('err', 'Clipboard write failed — please copy manually.');
    }
  };

  const downloadPortableJson = () => {
    const blob = new Blob([JSON.stringify(pkg.portableAssistantPackage, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ymg-assisted-application-${pkg.brokerSlug}-${profileType}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const downloadWorksheet = () => {
    const lines = [
      `YOUR MARKET GATEWAY — ASSISTED AFFILIATE APPLICATION WORKSHEET`,
      `Generated: ${pkg.generatedAt}`,
      `Broker: ${pkg.brokerName} (${pkg.brokerSlug})`,
      `Programme: ${pkg.programmeName} [${pkg.programmeTypeLabel}]`,
      `Selected Track: ${pkg.selectedProgrammeTrack.toUpperCase()}`,
      `Selected Applicant Profile: ${pkg.selectedApplicantType.toUpperCase()} (${pkg.selectedProfileSummary.profileName})`,
      `Selected Address (${pkg.selectedAddressLabel}): ${pkg.selectedAddressValue || '[Owner input required]'}`,
      `Official Application URL: ${pkg.officialRegistrationUrl || 'Direct confirmation required'}`,
      ...(pkg.reusableNetworkAccount
        ? [
            `Reusable Network Publisher Account: ${pkg.reusableNetworkAccount.accountName} on ${pkg.reusableNetworkAccount.networkName} (${pkg.reusableNetworkAccount.accountStatus}; reusability ${pkg.reusableNetworkAccount.reusabilityConfirmed ? 'confirmed' : 'unconfirmed'})`,
          ]
        : []),
      ``,
      `--- PREPARED FORM FIELDS ---`,
      ...pkg.suggestedFormFields.map((f) => `${f.label}: ${f.suggestedValue}`),
      ``,
      `--- MISSING INFORMATION ONLY ---`,
      ...(pkg.missingInformationChecklist.length
        ? pkg.missingInformationChecklist.map((m) => `- ${m}`)
        : ['- None — saved profile fields are ready']),
      ``,
      `--- REQUIRED KYC/KYB DOCUMENTS (UPLOAD ONLY INSIDE OFFICIAL PORTAL) ---`,
      ...pkg.requiredDocumentsChecklist.map((d) => `- ${d}`),
      ``,
      `--- CHATGPT WORK / BROWSER ASSISTANT PROMPT ---`,
      pkg.portableAssistantPackage.assistantPromptText,
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ymg-application-worksheet-${pkg.brokerSlug}-${profileType}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRecordSubmission = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingRecord(true);
    try {
      const trackSummary = `Assisted application (${profileType} profile, ${ADDRESS_TYPE_LABELS[addressType]}, track: ${programmeTrack})`;
      const mergedNotes = [trackSummary, notes.trim()].filter(Boolean).join(' — ');
      const res = await apiSend<{ simpleStatusLabel?: string }>(
        `/api/admin/partnerships/brokers/${brokerId}/transition`,
        'POST',
        {
          simpleStatus: recordStatus,
          applicationDate,
          expectedResponseDate,
          confirmationReference,
          nextAction,
          notes: mergedNotes,
        },
        adminToken
      );
      onNotify(
        'ok',
        `Recorded ${brokerName} application status as ${res.simpleStatusLabel || SIMPLE_STATUS_LABELS[recordStatus]}.`
      );
      await onRecorded();
      onClose();
    } catch (err: any) {
      onNotify('err', err?.message || 'Failed to record application submission.');
    } finally {
      setSavingRecord(false);
    }
  };

  const activeTrackInfo = pkg.availableProgrammeTracks.find((t) => t.track === programmeTrack);
  const targetPortalUrl =
    safeHttpHref(activeTrackInfo?.url) ||
    safeHttpHref(pkg.officialRegistrationUrl) ||
    safeHttpHref(pkg.partnerPortalUrl);

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0F1B2D]/70 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="apply-partnership-title"
    >
      <div className="bg-[#FAF9F5] border-2 border-[#0F1B2D] w-full max-w-4xl max-h-[92vh] flex flex-col shadow-2xl">
        {/* Modal Header */}
        <div className="bg-[#0F1B2D] text-white px-5 py-4 flex items-start justify-between gap-4 shrink-0">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#C4A269]">
              Assisted Affiliate Application Workflow · Human-in-the-Loop
            </p>
            <h2 id="apply-partnership-title" className="font-serif text-xl sm:text-2xl text-white mt-0.5">
              Apply for Partnership — {brokerName}
            </h2>
            <p className="text-xs text-[#CBD5E1] mt-0.5">
              {pkg.programmeName} · {pkg.programmeTypeLabel}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close application workflow"
            className="p-1.5 text-[#CBD5E1] hover:text-white border border-white/20 hover:border-white/50 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-5 space-y-5 overflow-y-auto text-xs flex-1">
          {/* Duplicate Warning */}
          {pkg.duplicateRegistrationBlocked && (
            <div className="bg-[#FFFBEB] border border-[#F59E0B] p-3.5 flex items-start gap-3 text-[#78350F]">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-[#B45309]" />
              <div>
                <p className="font-semibold text-[#92400E]">Existing Relationship Recorded — Duplicate Application Guard</p>
                <p className="mt-0.5">
                  An existing affiliate relationship is already recorded for {brokerName}. Review your existing portal or send the tailored enquiry email before creating any duplicate registration.
                </p>
              </div>
            </div>
          )}

          {/* Step 1: Select Programme Track, Applicant Profile & Address */}
          <div className="bg-white border border-[#E6E2DA] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-mono text-[11px] uppercase font-semibold text-[#0F1B2D]">
                1. Choose Programme Track, Applicant Profile &amp; Business Address
              </h3>
              {reloading && <span className="font-mono text-[11px] text-[#1A4B84]">Refreshing package...</span>}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block font-mono text-[10px] uppercase text-[#5B6472] mb-1">Programme Track</label>
                <select
                  value={programmeTrack}
                  onChange={(e) => handleTrackChange(e.target.value as 'affiliate' | 'shared_network' | 'ib')}
                  className="w-full border border-[#D7D2C8] bg-white px-2.5 py-2"
                >
                  {pkg.availableProgrammeTracks.map((t) => (
                    <option key={t.track} value={t.track}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-mono text-[10px] uppercase text-[#5B6472] mb-1">Applicant Profile</label>
                <select
                  value={profileType}
                  onChange={(e) => handleProfileChange(e.target.value as 'corporate' | 'individual')}
                  className="w-full border border-[#D7D2C8] bg-white px-2.5 py-2"
                >
                  <option value="corporate">Corporate (Topquest Limited — UK)</option>
                  <option value="individual">Individual (Founder / Personal)</option>
                </select>
              </div>

              <div>
                <label className="block font-mono text-[10px] uppercase text-[#5B6472] mb-1">Address to Include</label>
                <select
                  value={addressType}
                  onChange={(e) => handleAddressChange(e.target.value as AddressType)}
                  className="w-full border border-[#D7D2C8] bg-white px-2.5 py-2"
                >
                  {ADDRESS_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {ADDRESS_TYPE_LABELS[t]}
                      {pkg.savedAddresses[t] ? '' : ' (not saved yet)'}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {activeTrackInfo?.caution && (
              <div className="bg-[#FEF2F2] border border-[#FECACA] p-3 flex items-start gap-2.5 text-[#991B1B]">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">Programme Track Caution</p>
                  <p className="mt-0.5">{activeTrackInfo.caution}</p>
                </div>
              </div>
            )}

            {pkg.reusableNetworkAccount && (
              <div
                className={`p-3 border ${
                  pkg.reusableNetworkAccount.reusabilityConfirmed
                    ? 'bg-[#F0FDF4] border-[#BBF7D0] text-[#14532D]'
                    : 'bg-[#FFFBEB] border-[#FDE68A] text-[#78350F]'
                }`}
              >
                <p className="font-mono text-[10px] uppercase font-semibold">
                  Shared Network Publisher Account: {pkg.reusableNetworkAccount.networkName} —{' '}
                  {pkg.reusableNetworkAccount.accountName} ({pkg.reusableNetworkAccount.accountStatus.replace(/_/g, ' ')})
                </p>
                <p className="mt-1">{pkg.reusableNetworkAccount.reusabilityNotes}</p>
              </div>
            )}
          </div>

          {/* Step 2: Review Prepared Fields & Missing Information Only */}
          <div className="bg-white border border-[#E6E2DA] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-mono text-[11px] uppercase font-semibold text-[#0F1B2D]">
                2. Prepared Application Fields ({pkg.suggestedFormFields.length})
              </h3>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => copyText('assistant-prompt', pkg.portableAssistantPackage.assistantPromptText)}
                  className="inline-flex items-center gap-1 border border-[#0F1B2D] bg-[#0F1B2D] text-white px-2.5 py-1 font-mono text-[11px] hover:bg-[#1A4B84] cursor-pointer"
                >
                  {copiedKey === 'assistant-prompt' ? <Check className="w-3 h-3" /> : <Bot className="w-3 h-3" />}
                  Copy ChatGPT Work Prompt
                </button>
                <button
                  type="button"
                  onClick={() => copyText('portable-json', JSON.stringify(pkg.portableAssistantPackage, null, 2))}
                  className="inline-flex items-center gap-1 border border-[#D7D2C8] px-2.5 py-1 font-mono text-[11px] text-[#0F1B2D] hover:bg-[#F3F1EC] cursor-pointer"
                >
                  {copiedKey === 'portable-json' ? <Check className="w-3 h-3 text-[#146C43]" /> : <FileJson className="w-3 h-3" />}
                  Copy Portable JSON
                </button>
                <button
                  type="button"
                  onClick={downloadPortableJson}
                  className="inline-flex items-center gap-1 border border-[#D7D2C8] px-2.5 py-1 font-mono text-[11px] text-[#0F1B2D] hover:bg-[#F3F1EC] cursor-pointer"
                >
                  <Download className="w-3 h-3" /> JSON
                </button>
                <button
                  type="button"
                  onClick={downloadWorksheet}
                  className="inline-flex items-center gap-1 border border-[#D7D2C8] px-2.5 py-1 font-mono text-[11px] text-[#0F1B2D] hover:bg-[#F3F1EC] cursor-pointer"
                >
                  <Download className="w-3 h-3" /> Worksheet (.txt)
                </button>
              </div>
            </div>

            {pkg.missingInformationChecklist.length > 0 ? (
              <div className="bg-[#FFFBEB] border border-[#FDE68A] p-3 text-[#92400E]">
                <p className="font-mono text-[10px] uppercase font-semibold">
                  Genuinely Missing Items Only ({pkg.missingInformationChecklist.length})
                </p>
                <ul className="list-disc pl-4 mt-1 space-y-0.5">
                  {pkg.missingInformationChecklist.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              </div>
            ) : (
              <div className="bg-[#F0FDF4] border border-[#BBF7D0] p-2.5 text-[#146C43] flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>All core saved profile, address, and marketing channel details are populated and ready.</span>
              </div>
            )}

            <div className="divide-y divide-[#EEEAE2] border border-[#E6E2DA] max-h-60 overflow-y-auto">
              {pkg.suggestedFormFields.map((field) => (
                <div key={field.fieldName} className="p-2.5 flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-mono text-[10px] uppercase text-[#5B6472]">
                      {field.label}
                      {field.needsOwnerInput && <span className="ml-2 text-[#B42318]">· MISSING / OWNER INPUT</span>}
                    </p>
                    <p
                      className={`mt-0.5 whitespace-pre-wrap break-words ${
                        field.needsOwnerInput ? 'text-[#9A5B13] font-mono' : 'text-[#0F1B2D]'
                      }`}
                    >
                      {field.suggestedValue}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyText(field.fieldName, field.suggestedValue)}
                    className="shrink-0 inline-flex items-center gap-1 border border-[#D7D2C8] px-2 py-1 font-mono text-[10px] text-[#0F1B2D] hover:bg-[#F3F1EC] cursor-pointer"
                  >
                    {copiedKey === field.fieldName ? (
                      <Check className="w-3 h-3 text-[#146C43]" />
                    ) : (
                      <ClipboardCopy className="w-3 h-3" />
                    )}
                    Copy
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Step 3: Open Official Portal Safely */}
          <div className="bg-white border border-[#E6E2DA] p-4 space-y-2.5">
            <h3 className="font-mono text-[11px] uppercase font-semibold text-[#0F1B2D]">
              3. Open Official Application Portal (Manual Review &amp; Submission)
            </h3>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-[#4A5568] max-w-xl">
                <p>
                  Opening the official portal launches a new browser tab for you (or your assisted browser workflow) to complete the form, verify email/CAPTCHA, upload any KYB/KYC documents directly on the broker&apos;s site, and explicitly review legal terms.
                </p>
                <p className="font-semibold text-[#0F1B2D] mt-1">
                  Important: Opening the portal does NOT automatically record submission or publish any affiliate link.
                </p>
              </div>
              {targetPortalUrl ? (
                <a
                  href={targetPortalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setPortalOpened(true)}
                  className="inline-flex items-center gap-2 bg-[#C4A269] text-[#0F1B2D] font-semibold px-4 py-2.5 font-mono text-xs hover:bg-[#b59258] shrink-0"
                >
                  <ExternalLink className="w-4 h-4" /> Open Official Portal
                </a>
              ) : (
                <span className="font-mono text-[11px] text-[#9A5B13] border border-[#FDE68A] bg-[#FFFBEB] px-3 py-2">
                  No official URL saved yet — update research record or use Enquiry Email first
                </span>
              )}
            </div>
            {portalOpened && (
              <p className="text-[11px] font-mono text-[#1A4B84]">
                Official portal opened in a new tab. Once you have actually submitted or started the application, record the status below.
              </p>
            )}
          </div>

          {/* Step 4: Record Application Submission & Follow-Up */}
          <form onSubmit={handleRecordSubmission} className="bg-white border border-[#0F1B2D] p-4 space-y-3">
            <h3 className="font-mono text-[11px] uppercase font-semibold text-[#0F1B2D]">
              4. Record Application Progress or Submission
            </h3>
            <p className="text-[11px] text-[#5B6472]">
              Save the current application outcome directly into the partnership audit trail. Recording a status never publishes an affiliate link automatically.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
              <div>
                <label className="block font-mono text-[10px] uppercase text-[#5B6472] mb-1">Status to Record *</label>
                <select
                  value={recordStatus}
                  onChange={(e) => setRecordStatus(e.target.value as SimplePartnershipStatus)}
                  className="w-full border border-[#D7D2C8] bg-white px-2.5 py-1.5"
                >
                  <option value="application_in_progress">Application in Progress</option>
                  <option value="submitted">Submitted</option>
                  <option value="under_review">Under Review</option>
                  <option value="approved">Approved</option>
                  <option value="not_pursuing">Not Pursuing</option>
                </select>
              </div>
              <div>
                <label className="block font-mono text-[10px] uppercase text-[#5B6472] mb-1">Application Date</label>
                <input
                  type="date"
                  value={applicationDate}
                  onChange={(e) => setApplicationDate(e.target.value)}
                  className="w-full border border-[#D7D2C8] px-2.5 py-1.5"
                />
              </div>
              <div>
                <label className="block font-mono text-[10px] uppercase text-[#5B6472] mb-1">Expected Response Date</label>
                <input
                  type="date"
                  value={expectedResponseDate}
                  onChange={(e) => setExpectedResponseDate(e.target.value)}
                  className="w-full border border-[#D7D2C8] px-2.5 py-1.5"
                />
              </div>
              <div>
                <label className="block font-mono text-[10px] uppercase text-[#5B6472] mb-1">Confirmation / Portal Ref</label>
                <input
                  value={confirmationReference}
                  onChange={(e) => setConfirmationReference(e.target.value)}
                  placeholder="e.g. impact.com ref, email date, ticket #"
                  className="w-full border border-[#D7D2C8] px-2.5 py-1.5"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-mono text-[10px] uppercase text-[#5B6472] mb-1">Follow-Up / Next Action</label>
                <input
                  value={nextAction}
                  onChange={(e) => setNextAction(e.target.value)}
                  className="w-full border border-[#D7D2C8] px-2.5 py-1.5"
                />
              </div>
              <div className="sm:col-span-2 md:col-span-3">
                <label className="block font-mono text-[10px] uppercase text-[#5B6472] mb-1">Notes</label>
                <input
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional submission notes (no passwords, IDs, or bank numbers)..."
                  className="w-full border border-[#D7D2C8] px-2.5 py-1.5"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="border border-[#D7D2C8] bg-white px-4 py-2 font-mono text-[#5B6472] hover:bg-[#F3F1EC] cursor-pointer"
              >
                Close Without Recording
              </button>
              <button
                type="submit"
                disabled={savingRecord}
                className="inline-flex items-center gap-1.5 bg-[#0F1B2D] text-white px-4 py-2 font-mono hover:bg-[#1A4B84] cursor-pointer disabled:opacity-60"
              >
                <ShieldCheck className="w-4 h-4" />
                {savingRecord ? 'Saving...' : 'Save Application Record'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
