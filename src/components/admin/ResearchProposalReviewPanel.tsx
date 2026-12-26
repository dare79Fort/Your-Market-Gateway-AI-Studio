import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  GitCompare,
  Lock,
  Play,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { apiGet, apiSend } from '../../lib/api';
import {
  APPROVAL_STATE_LABELS,
  type IndirectCommercialImpactDisclosure,
  type ProposalChangeApprovalState,
  type ResearchProposalChangeRecord,
  type ResearchProposalRecord,
} from '../../../shared/governance/types';

interface Props {
  adminToken: string;
  adminRole: string;
  onNotify: (type: 'ok' | 'err', text: string) => void;
  onChanged?: () => void;
  onOpenBrokerJurisdictions?: (brokerId: number, jurisdictionId?: number | null) => void;
}

function safeParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function formatJsonValue(raw: string): string {
  const parsed = safeParse<unknown>(raw, raw);
  if (parsed === null || parsed === undefined) return 'Not Set / Unknown';
  if (typeof parsed === 'string') return parsed || 'Empty';
  if (typeof parsed === 'number' || typeof parsed === 'boolean') return String(parsed);
  return JSON.stringify(parsed, null, 2);
}

function stateBadgeClass(state: ProposalChangeApprovalState): string {
  switch (state) {
    case 'approved':
      return 'bg-[#EFF6FF] text-[#1E40AF] border-[#BFDBFE]';
    case 'applied':
      return 'bg-[#ECFDF5] text-[#065F46] border-[#A7F3D0]';
    case 'rejected':
      return 'bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]';
    case 'deferred':
      return 'bg-[#F3F4F6] text-[#4B5563] border-[#D1D5DB]';
    case 'application_failed':
      return 'bg-[#FEF2F2] text-[#7F1D1D] border-[#F87171]';
    case 'research_required':
      return 'bg-[#FDF4FF] text-[#86198F] border-[#F5D0FE]';
    default:
      return 'bg-[#FFFBEB] text-[#92400E] border-[#FDE68A]';
  }
}

export function ResearchProposalReviewPanel({
  adminToken,
  adminRole,
  onNotify,
  onChanged,
  onOpenBrokerJurisdictions,
}: Props) {
  const [proposals, setProposals] = useState<ResearchProposalRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedProposalId, setSelectedProposalId] = useState<number | null>(null);
  const [selectedUids, setSelectedUids] = useState<Record<string, boolean>>({});
  const [decisionNotes, setDecisionNotes] = useState('');
  const [ackIndirectImpact, setAckIndirectImpact] = useState(false);
  const [confirmCommercialAuth, setConfirmCommercialAuth] = useState<string | null>(null);
  const [applyConfirmOpen, setApplyConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const isOwner = adminRole === 'super_admin';

  const loadProposals = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiGet<{ proposals: ResearchProposalRecord[] }>(
        '/api/admin/governance/proposals',
        adminToken
      );
      setProposals(res.proposals || []);
      setSelectedProposalId((prev) => {
        if (prev && res.proposals.some((p) => p.id === prev)) return prev;
        return res.proposals[0]?.id ?? null;
      });
    } catch (err: any) {
      onNotify('err', err?.message || 'Could not load research proposals.');
    } finally {
      setLoading(false);
    }
  }, [adminToken, onNotify]);

  useEffect(() => {
    loadProposals();
  }, [loadProposals]);

  const activeProposal = proposals.find((p) => p.id === selectedProposalId) || null;
  const changes = activeProposal?.changes || [];

  const nonCommercialSelectable = changes.filter(
    (c) => c.is_commercial_change === 0 && c.approval_state !== 'applied'
  );
  const selectedNonCommercialUids = nonCommercialSelectable
    .filter((c) => selectedUids[c.change_uid])
    .map((c) => c.change_uid);
  const approvedReadyToApply = changes.filter((c) => c.approval_state === 'approved');

  const toggleSelectUid = (uid: string) => {
    setSelectedUids((prev) => ({ ...prev, [uid]: !prev[uid] }));
  };

  const selectAllRevalidations = () => {
    const next: Record<string, boolean> = {};
    for (const c of nonCommercialSelectable) {
      if (c.target_field === '__revalidation__' || c.change_category === 'evidence_revalidation') {
        next[c.change_uid] = true;
      }
    }
    setSelectedUids(next);
  };

  const handleDecision = async (
    proposalId: number,
    action: 'approve' | 'reject' | 'defer' | 'request_research',
    changeUids: string[],
    opts?: {
      mode?: 'individual' | 'research_batch' | 'commercial_explicit';
      commercialAuthorisationConfirmed?: boolean;
      commercialImpactAcknowledged?: boolean;
    }
  ) => {
    if (changeUids.length === 0) return;
    setBusy(true);
    try {
      await apiSend(
        `/api/admin/governance/proposals/${proposalId}/decisions`,
        'POST',
        {
          action,
          changeUids,
          mode: opts?.mode || 'individual',
          commercialAuthorisationConfirmed: Boolean(opts?.commercialAuthorisationConfirmed),
          commercialImpactAcknowledged: Boolean(opts?.commercialImpactAcknowledged),
          notes: decisionNotes.trim(),
        },
        adminToken
      );
      onNotify(
        'ok',
        `Recorded '${action}' decision on ${changeUids.length} proposed change(s). Production records remain unchanged until you explicitly run Apply Approved Changes.`
      );
      setSelectedUids({});
      setAckIndirectImpact(false);
      setConfirmCommercialAuth(null);
      setDecisionNotes('');
      await loadProposals();
      onChanged?.();
    } catch (err: any) {
      onNotify('err', err?.message || `Could not record '${action}' decision.`);
    } finally {
      setBusy(false);
    }
  };

  const handleApplyApproved = async (proposalId: number, changeUids: string[]) => {
    setBusy(true);
    try {
      const res = await apiSend<{
        appliedCount: number;
        alreadyAppliedCount: number;
        conflictCount: number;
        failedCount: number;
        results: Array<{ changeUid: string; outcome: string; verified: boolean; message: string }>;
      }>(
        `/api/admin/governance/proposals/${proposalId}/apply`,
        'POST',
        {
          changeUids,
          idempotencyKey: `ui-apply-${proposalId}-${changeUids.sort().join(',')}`,
        },
        adminToken
      );
      const summaryMsg = `Applied & verified: ${res.appliedCount}, Conflicts: ${res.conflictCount}, Failed: ${res.failedCount}.`;
      onNotify(res.conflictCount > 0 || res.failedCount > 0 ? 'err' : 'ok', summaryMsg);
      setApplyConfirmOpen(false);
      await loadProposals();
      onChanged?.();
    } catch (err: any) {
      onNotify('err', err?.message || 'Could not apply approved changes.');
    } finally {
      setBusy(false);
    }
  };

  if (loading && proposals.length === 0) {
    return (
      <div className="bg-white border border-[#E6E2DA] p-6 text-xs text-[#5B6472]">
        Loading granular research proposals...
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="bg-[#F8F7F3] border border-[#D7D2C8] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <p className="text-xs font-mono uppercase tracking-[0.12em] text-[#0F1B2D] flex items-center gap-1.5">
            <GitCompare className="w-3.5 h-3.5 text-[#C4A269]" />
            Granular Owner Approval & Two-Step Verified Application
          </p>
          <p className="text-xs text-[#4A5568]">
            Approve, reject, defer, or request further research per individual change. Commercial activation and link changes are isolated from general research batches and require separate explicit owner commercial authorisation.
          </p>
        </div>
        <button
          type="button"
          onClick={loadProposals}
          className="inline-flex items-center gap-1.5 border border-[#D7D2C8] bg-white px-3 py-1.5 text-xs font-mono text-[#0F1B2D] hover:bg-[#F3F1EC] cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" /> Refresh Proposals
        </button>
      </div>

      {proposals.length === 0 ? (
        <div className="bg-white border border-[#E6E2DA] p-8 text-center text-xs text-[#5B6472] space-y-2">
          <p className="font-serif text-base text-[#0F1B2D]">No research proposals queued yet</p>
          <p>
            Create a granular research or revalidation proposal from any broker&apos;s{' '}
            <strong>Jurisdiction Eligibility</strong> tab or from an Evidence Queue item.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left: Proposal Containers List */}
          <div className="lg:col-span-4 space-y-2">
            {proposals.map((p) => {
              const chList = p.changes || [];
              const awaiting = chList.filter((c) => c.approval_state === 'awaiting_owner_approval').length;
              const approved = chList.filter((c) => c.approval_state === 'approved').length;
              const applied = chList.filter((c) => c.approval_state === 'applied').length;
              const active = p.id === selectedProposalId;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setSelectedProposalId(p.id);
                    setSelectedUids({});
                    setApplyConfirmOpen(false);
                  }}
                  className={`w-full text-left p-3.5 border transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#0F1B2D] text-white border-[#0F1B2D]'
                      : 'bg-white text-[#0F1B2D] border-[#E6E2DA] hover:bg-[#F8F7F3]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[10px] font-mono">
                    <span className={active ? 'text-[#C4A269]' : 'text-[#5B6472]'}>
                      {p.proposal_code} · {p.source_origin}
                    </span>
                    <span className="uppercase">{p.status.replace('_', ' ')}</span>
                  </div>
                  <p className="font-serif text-sm font-semibold mt-1">{p.title}</p>
                  <p className={`text-[11px] mt-1 font-mono ${active ? 'text-gray-300' : 'text-[#5B6472]'}`}>
                    {p.broker_name || 'Platform-wide'} · {chList.length} change(s)
                  </p>
                  <div className="flex flex-wrap gap-1.5 mt-2 text-[10px] font-mono">
                    {awaiting > 0 && (
                      <span className="px-1.5 py-0.5 bg-[#FFFBEB] text-[#92400E] border border-[#FDE68A]">
                        {awaiting} awaiting
                      </span>
                    )}
                    {approved > 0 && (
                      <span className="px-1.5 py-0.5 bg-[#EFF6FF] text-[#1E40AF] border border-[#BFDBFE]">
                        {approved} approved
                      </span>
                    )}
                    {applied > 0 && (
                      <span className="px-1.5 py-0.5 bg-[#ECFDF5] text-[#065F46] border border-[#A7F3D0]">
                        {applied} applied
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right: Active Proposal Granular Changes & Batch Controls */}
          <div className="lg:col-span-8 space-y-4">
            {activeProposal && (
              <>
                <div className="bg-white border border-[#D7D2C8] p-5 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-[10px] font-mono uppercase tracking-wider text-[#5B6472]">
                        {activeProposal.proposal_code} · Created by {activeProposal.created_by_email}
                      </p>
                      <h3 className="font-serif text-xl text-[#0F1B2D]">{activeProposal.title}</h3>
                      {activeProposal.summary && (
                        <p className="text-xs text-[#4A5568] mt-1">{activeProposal.summary}</p>
                      )}
                    </div>
                    {activeProposal.broker_id && onOpenBrokerJurisdictions && (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenBrokerJurisdictions(
                            activeProposal.broker_id!,
                            activeProposal.jurisdiction_id
                          )
                        }
                        className="border border-[#D7D2C8] px-3 py-1.5 text-xs font-mono text-[#0F1B2D] hover:bg-[#F3F1EC] cursor-pointer"
                      >
                        Open Jurisdiction Eligibility →
                      </button>
                    )}
                  </div>

                  {/* Selective Batch Bar (Non-Commercial Research & Revalidations ONLY) */}
                  {isOwner && nonCommercialSelectable.length > 0 && (
                    <div className="bg-[#F8F7F3] border border-[#E6E2DA] p-3 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-[11px] font-semibold text-[#0F1B2D]">
                            Selective Batch Controls ({selectedNonCommercialUids.length} selected):
                          </span>
                          <button
                            type="button"
                            onClick={selectAllRevalidations}
                            className="underline text-[#1A4B84] text-[11px] font-mono cursor-pointer"
                          >
                            Select Routine Revalidations
                          </button>
                          <button
                            type="button"
                            onClick={() => setSelectedUids({})}
                            className="underline text-[#5B6472] text-[11px] font-mono cursor-pointer"
                          >
                            Clear
                          </button>
                        </div>
                        <input
                          type="text"
                          value={decisionNotes}
                          onChange={(e) => setDecisionNotes(e.target.value)}
                          placeholder="Optional owner decision note..."
                          className="border border-[#D7D2C8] bg-white px-2.5 py-1 text-xs min-w-[200px]"
                        />
                      </div>

                      {selectedNonCommercialUids.length > 0 && (
                        <div className="space-y-2 pt-2 border-t border-[#E6E2DA]">
                          <p className="text-[11px] font-mono text-[#4A5568]">
                            Selected for batch action:{' '}
                            <strong className="text-[#0F1B2D]">
                              {selectedNonCommercialUids.join(', ')}
                            </strong>{' '}
                            (unselected items remain untouched; commercial changes excluded).
                          </p>
                          <label className="flex items-center gap-2 text-[11px] text-[#78350F]">
                            <input
                              type="checkbox"
                              checked={ackIndirectImpact}
                              onChange={(e) => setAckIndirectImpact(e.target.checked)}
                            />
                            Acknowledge any disclosed indirect commercial referral availability impact on selected research items
                          </label>
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                handleDecision(activeProposal.id, 'approve', selectedNonCommercialUids, {
                                  mode: 'research_batch',
                                  commercialImpactAcknowledged: ackIndirectImpact,
                                })
                              }
                              className="inline-flex items-center gap-1 bg-[#065F46] text-white px-3 py-1.5 text-xs font-mono hover:bg-[#047857] disabled:opacity-50 cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" /> Approve Selected ({selectedNonCommercialUids.length})
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                handleDecision(activeProposal.id, 'defer', selectedNonCommercialUids, {
                                  mode: 'research_batch',
                                })
                              }
                              className="inline-flex items-center gap-1 bg-white border border-[#D7D2C8] text-[#0F1B2D] px-3 py-1.5 text-xs font-mono hover:bg-[#F3F1EC] cursor-pointer"
                            >
                              <Clock className="w-3.5 h-3.5" /> Defer Selected
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                handleDecision(activeProposal.id, 'reject', selectedNonCommercialUids, {
                                  mode: 'research_batch',
                                })
                              }
                              className="inline-flex items-center gap-1 bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] px-3 py-1.5 text-xs font-mono hover:bg-[#FEE2E2] cursor-pointer"
                            >
                              <XCircle className="w-3.5 h-3.5" /> Reject Selected
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Separate Step 2: Apply Approved Changes Banner */}
                  {isOwner && approvedReadyToApply.length > 0 && (
                    <div className="bg-[#EFF6FF] border-2 border-[#1E40AF] p-4 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-xs font-mono font-bold text-[#1E40AF] uppercase">
                            Step 2 · {approvedReadyToApply.length} Approved Change(s) Ready to Apply
                          </p>
                          <p className="text-xs text-[#1E3A8A]">
                            Approval and production application are strictly separated. Applying runs optimistic concurrency checks and independent read-back verification.
                          </p>
                        </div>
                        {!applyConfirmOpen ? (
                          <button
                            type="button"
                            onClick={() => setApplyConfirmOpen(true)}
                            className="inline-flex items-center gap-1.5 bg-[#0F1B2D] text-white px-4 py-2 text-xs font-mono uppercase tracking-wider hover:bg-[#1A4B84] cursor-pointer"
                          >
                            <Play className="w-3.5 h-3.5" /> Review & Apply Approved Changes
                          </button>
                        ) : (
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setApplyConfirmOpen(false)}
                              className="border border-[#1E40AF] bg-white text-[#1E40AF] px-3 py-1.5 text-xs font-mono cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                handleApplyApproved(
                                  activeProposal.id,
                                  approvedReadyToApply.map((c) => c.change_uid)
                                )
                              }
                              className="bg-[#065F46] text-white px-4 py-1.5 text-xs font-mono uppercase tracking-wider hover:bg-[#047857] disabled:opacity-50 cursor-pointer"
                            >
                              {busy ? 'Applying & Verifying...' : 'Confirm Apply & Verify Read-Back'}
                            </button>
                          </div>
                        )}
                      </div>
                      {applyConfirmOpen && (
                        <ul className="text-xs font-mono text-[#0F1B2D] bg-white border border-[#BFDBFE] p-3 space-y-1">
                          {approvedReadyToApply.map((c) => (
                            <li key={c.change_uid}>
                              • <strong>{c.change_uid}</strong> → {c.target_table}.{c.target_field}
                              {c.jurisdiction_iso2 ? ` (${c.jurisdiction_iso2})` : ''}
                              {c.is_commercial_change === 1 ? ' [EXPLICIT COMMERCIAL AUTH]' : ''}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                </div>

                {/* Individual Granular Proposed Changes */}
                <div className="space-y-3">
                  {changes.map((ch) => {
                    const indirect = safeParse<IndirectCommercialImpactDisclosure>(
                      ch.indirect_commercial_impact_json,
                      {
                        hasIndirectImpact: false,
                        brokerId: ch.broker_id,
                        brokerName: '',
                        affectedJurisdictions: [],
                        affectedLinkIds: [],
                        disclosure: '',
                      }
                    );
                    const deps = safeParse<string[]>(ch.depends_on_change_uids_json, []);
                    const impl = safeParse<Record<string, unknown>>(ch.implementation_result_json, {});
                    const isCommercial = ch.is_commercial_change === 1;

                    return (
                      <div
                        key={ch.change_uid}
                        className={`bg-white border p-4 space-y-3 ${
                          isCommercial ? 'border-2 border-[#B45309]' : 'border-[#E6E2DA]'
                        }`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="flex items-start gap-2.5">
                            {isOwner && !isCommercial && ch.approval_state !== 'applied' && (
                              <input
                                type="checkbox"
                                checked={Boolean(selectedUids[ch.change_uid])}
                                onChange={() => toggleSelectUid(ch.change_uid)}
                                className="mt-1 cursor-pointer"
                              />
                            )}
                            <div>
                              <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono">
                                <span className="font-bold text-[#0F1B2D]">{ch.change_uid}</span>
                                <span className="px-1.5 py-0.5 bg-[#F8F7F3] border border-[#D7D2C8] text-[#2C3545]">
                                  {ch.target_table}.{ch.target_field}
                                </span>
                                {ch.jurisdiction_iso2 && (
                                  <span className="px-1.5 py-0.5 bg-[#F8F7F3] border border-[#D7D2C8] text-[#0F1B2D]">
                                    {ch.jurisdiction_name} ({ch.jurisdiction_iso2})
                                  </span>
                                )}
                                <span className="px-1.5 py-0.5 uppercase border border-[#D7D2C8]">
                                  Risk: {ch.risk_classification}
                                </span>
                                {isCommercial && (
                                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-[#FEF3C7] text-[#92400E] border border-[#F59E0B] font-bold">
                                    <Lock className="w-2.5 h-2.5" /> SEPARATE COMMERCIAL AUTHORISATION
                                  </span>
                                )}
                              </div>
                              <p className="text-xs font-semibold text-[#0F1B2D] mt-1">{ch.reason}</p>
                            </div>
                          </div>

                          <span
                            className={`px-2 py-0.5 text-[10px] font-mono border whitespace-nowrap ${stateBadgeClass(
                              ch.approval_state
                            )}`}
                          >
                            {APPROVAL_STATE_LABELS[ch.approval_state]}
                          </span>
                        </div>

                        {/* Side-by-Side Current vs Proposed Diff */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                          <div className="bg-[#FAF9F6] border border-[#E6E2DA] p-3">
                            <p className="text-[10px] font-mono uppercase tracking-wider text-[#5B6472] mb-1">
                              Current Authoritative Value
                            </p>
                            <pre className="whitespace-pre-wrap break-words font-mono text-[11px] text-[#2C3545]">
                              {formatJsonValue(ch.current_value_json)}
                            </pre>
                          </div>
                          <div className="bg-[#F0FDF4] border border-[#BBF7D0] p-3">
                            <p className="text-[10px] font-mono uppercase tracking-wider text-[#065F46] mb-1">
                              Proposed Value (Observed {ch.observation_date})
                            </p>
                            <pre className="whitespace-pre-wrap break-words font-mono text-[11px] text-[#064E3B]">
                              {formatJsonValue(ch.proposed_value_json)}
                            </pre>
                          </div>
                        </div>

                        {/* Supporting Evidence & Impacts */}
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px] text-[#4A5568]">
                          <div>
                            <p>
                              <strong className="text-[#0F1B2D]">Evidence:</strong> {ch.supporting_evidence}
                            </p>
                            {ch.official_source_url && /^https?:\/\//i.test(ch.official_source_url) && (
                              <a
                                href={ch.official_source_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[#1A4B84] underline mt-0.5 break-all"
                              >
                                {ch.official_source_url} <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                          </div>
                          <div className="space-y-0.5">
                            <p>
                              <strong className="text-[#0F1B2D]">Public Impact:</strong> {ch.public_impact_summary}
                            </p>
                            <p>
                              <strong className="text-[#0F1B2D]">Commercial Impact:</strong>{' '}
                              {ch.commercial_impact_summary}
                            </p>
                          </div>
                        </div>

                        {/* Dependencies Disclosure */}
                        {(ch.dependency_group_key || deps.length > 0) && (
                          <div className="bg-[#F8FAFC] border border-[#CBD5E1] p-2.5 text-[11px] text-[#334155]">
                            <strong>Dependency Constraint:</strong>{' '}
                            {ch.dependency_group_key && (
                              <span>Atomic group <code className="font-mono">{ch.dependency_group_key}</code>. </span>
                            )}
                            {deps.length > 0 && (
                              <span>Requires <code className="font-mono">{deps.join(', ')}</code>. </span>
                            )}
                            {ch.dependency_explanation}
                          </div>
                        )}

                        {/* Indirect Commercial Impact Warning */}
                        {indirect.hasIndirectImpact && (
                          <div className="bg-[#FFFBEB] border border-[#F59E0B] p-3 text-xs text-[#78350F] flex items-start gap-2">
                            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#B45309]" />
                            <div>
                              <p className="font-semibold">Indirect Referral Availability Impact Disclosed</p>
                              <p className="mt-0.5">{indirect.disclosure}</p>
                            </div>
                          </div>
                        )}

                        {/* Read-back Verification Result */}
                        {impl && typeof impl.outcome === 'string' && (
                          <div
                            className={`p-2.5 border text-[11px] font-mono ${
                              impl.verified
                                ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
                                : 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
                            }`}
                          >
                            {impl.verified ? (
                              <CheckCircle2 className="w-3.5 h-3.5 inline mr-1.5 -mt-0.5" />
                            ) : (
                              <ShieldAlert className="w-3.5 h-3.5 inline mr-1.5 -mt-0.5" />
                            )}
                            Implementation outcome: <strong>{String(impl.outcome)}</strong>
                            {impl.verified ? ' · Independent read-back verified' : ''}
                            {impl.reason ? ` — ${String(impl.reason)}` : ''}
                            {impl.error ? ` — ${String(impl.error)}` : ''}
                          </div>
                        )}

                        {/* Individual Decision Buttons */}
                        {ch.approval_state !== 'applied' && (
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#EEEAE2]">
                            <span className="text-[10px] font-mono text-[#5B6472]">
                              {ch.decision_by_email
                                ? `Last decision by ${ch.decision_by_email} (${ch.decision_at?.slice(0, 16) || ''})`
                                : 'No owner decision recorded yet'}
                            </span>
                            <div className="flex flex-wrap gap-1.5">
                              {isOwner && !isCommercial && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    handleDecision(activeProposal.id, 'approve', [ch.change_uid], {
                                      mode: 'individual',
                                      commercialImpactAcknowledged:
                                        !indirect.hasIndirectImpact || ackIndirectImpact,
                                    })
                                  }
                                  className="px-2.5 py-1 text-[11px] font-mono bg-[#065F46] text-white hover:bg-[#047857] cursor-pointer"
                                >
                                  Approve
                                </button>
                              )}

                              {isOwner && isCommercial && (
                                <>
                                  {confirmCommercialAuth === ch.change_uid ? (
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() =>
                                        handleDecision(activeProposal.id, 'approve', [ch.change_uid], {
                                          mode: 'commercial_explicit',
                                          commercialAuthorisationConfirmed: true,
                                        })
                                      }
                                      className="px-2.5 py-1 text-[11px] font-mono bg-[#B45309] text-white hover:bg-[#92400E] cursor-pointer font-semibold"
                                    >
                                      Confirm Explicit Owner Commercial Authorisation
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => setConfirmCommercialAuth(ch.change_uid)}
                                      className="px-2.5 py-1 text-[11px] font-mono border border-[#B45309] bg-[#FFFBEB] text-[#92400E] hover:bg-[#FEF3C7] cursor-pointer"
                                    >
                                      Authorise Commercial Change...
                                    </button>
                                  )}
                                </>
                              )}

                              {isOwner && (
                                <>
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() =>
                                      handleDecision(activeProposal.id, 'defer', [ch.change_uid], {
                                        mode: 'individual',
                                      })
                                    }
                                    className="px-2.5 py-1 text-[11px] font-mono border border-[#D7D2C8] bg-white text-[#0F1B2D] hover:bg-[#F3F1EC] cursor-pointer"
                                  >
                                    Defer
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() =>
                                      handleDecision(activeProposal.id, 'reject', [ch.change_uid], {
                                        mode: 'individual',
                                      })
                                    }
                                    className="px-2.5 py-1 text-[11px] font-mono border border-[#FECACA] bg-[#FEF2F2] text-[#991B1B] hover:bg-[#FEE2E2] cursor-pointer"
                                  >
                                    Reject
                                  </button>
                                </>
                              )}

                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  handleDecision(activeProposal.id, 'request_research', [ch.change_uid], {
                                    mode: 'individual',
                                  })
                                }
                                className="px-2.5 py-1 text-[11px] font-mono border border-[#D7D2C8] bg-[#FAF9F6] text-[#4A5568] hover:bg-[#F3F1EC] cursor-pointer"
                              >
                                Request Further Research
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
