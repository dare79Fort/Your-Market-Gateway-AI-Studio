import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileCheck2,
  Flag,
  History,
  Play,
  RefreshCw,
  Search,
  Settings2,
} from 'lucide-react';
import { apiGet, apiSend } from '../../lib/api';
import {
  EVENT_TYPE_LABELS,
  FRESHNESS_LABELS,
  type EvidenceReviewPolicyRecord,
  type EvidenceReviewTaskRecord,
  type FreshnessStatus,
} from '../../../shared/governance/types';
import { ResearchProposalReviewPanel } from './ResearchProposalReviewPanel';

interface Props {
  adminToken: string;
  adminRole: string;
  brokers: Array<{ id: number; name: string; slug: string }>;
  jurisdictions: Array<{ id: number; name: string; iso2: string }>;
  onNotify: (type: 'ok' | 'err', text: string) => void;
  onOpenBrokerJurisdictions: (brokerId: number, jurisdictionId?: number | null) => void;
  initialSubTab?: 'queue' | 'events' | 'proposals' | 'policies' | 'audit' | 'primary_log';
}

interface QueueResponse {
  summary: {
    totalEvidence: number;
    currentEvidenceCount: number;
    reviewsApproachingCount: number;
    overdueReviewsCount: number;
    potentialChangesDetectedCount: number;
    unavailableSourcesCount: number;
    researchTasksAwaitingCompletionCount: number;
    criticalTasksCount: number;
    proposedChangesAwaitingApprovalCount: number;
    approvedChangesAwaitingApplicationCount: number;
    failedApplicationsCount: number;
    recentlyCompletedReviewsCount: number;
  };
  policies: EvidenceReviewPolicyRecord[];
  evidence: Array<{
    id: number;
    entity_type: string;
    broker_id: number | null;
    broker_name: string | null;
    jurisdiction_id: number | null;
    jurisdiction_name: string | null;
    jurisdiction_iso2: string | null;
    source_url: string;
    source_organisation: string;
    verified_fact: string;
    verification_date: string;
    evidence_status: string;
    categoryKey: string;
    categoryLabel: string;
    reviewIntervalDays: number;
    isActiveAffiliate: boolean;
    priority: string;
    freshnessStatus: FreshnessStatus;
    nextReviewDate: string | null;
    daysOverdue: number | null;
    sourceHealth: string;
    lastCheckedAt: string | null;
    lastMonitorError: string;
  }>;
  tasks: EvidenceReviewTaskRecord[];
  recentRuns: Array<{
    id: number;
    trigger_type: string;
    status: string;
    sources_due: number;
    sources_checked: number;
    sources_deduplicated: number;
    potential_changes_detected: number;
    sources_unavailable: number;
    tasks_created: number;
    started_at: string;
  }>;
  monitoringCoverage?: {
    totalMonitorableSources: number;
    baselinesEstablished: number;
    sourcesAwaitingBaseline: number;
    sourcesHealthy: number;
    sourcesPotentialChange: number;
    sourcesUnavailable: number;
    duplicateUrlReferences: number;
    invalidUrlReferences: number;
    latestRun: {
      id: number;
      triggerType: string;
      status: string;
      startedAt: string;
      completedAt: string | null;
      batchLimit: number;
      sourcesDue: number;
      sourcesChecked: number;
      sourcesDeduplicated: number;
      baselinesCreatedInRun: number;
      potentialChangesDetected: number;
      sourcesUnavailable: number;
      sourcesExcludedByCooldown: number;
      sourcesExcludedByBackoff: number;
      invalidUrlsExcluded: number;
    } | null;
  };
}

export function EnhancedEvidenceQueuePanel({
  adminToken,
  adminRole,
  brokers,
  jurisdictions,
  onNotify,
  onOpenBrokerJurisdictions,
  initialSubTab = 'queue',
}: Props) {
  const [subTab, setSubTab] = useState<'queue' | 'events' | 'proposals' | 'policies' | 'audit' | 'primary_log'>(
    initialSubTab
  );
  const [queue, setQueue] = useState<QueueResponse | null>(null);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [runningMonitor, setRunningMonitor] = useState(false);

  // Filters
  const [brokerFilter, setBrokerFilter] = useState('');
  const [jurFilter, setJurFilter] = useState('');
  const [catFilter, setCatFilter] = useState('');
  const [freshFilter, setFreshFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [search, setSearch] = useState('');

  // Event-driven review form
  const [eventForm, setEventForm] = useState({
    eventType: 'regulatory_warning',
    priority: 'critical',
    brokerId: '',
    jurisdictionId: '',
    sourceUrl: '',
    title: '',
    summary: '',
  });

  // Primary Evidence form (preserved from existing Evidence Queue)
  const [newEvidence, setNewEvidence] = useState({
    entity_type: 'broker_licence',
    broker_id: '',
    jurisdiction_id: '',
    source_url: 'https://',
    source_organisation: '',
    verified_fact: '',
    verification_date: new Date().toISOString().slice(0, 10),
    evidence_status: 'verified',
  });

  // Editable policy drafts
  const [policyDrafts, setPolicyDrafts] = useState<Record<string, { days: number; window: number }>>({});

  const loadQueue = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (brokerFilter) qs.set('brokerId', brokerFilter);
      if (jurFilter) qs.set('jurisdictionId', jurFilter);
      if (catFilter) qs.set('categoryKey', catFilter);
      if (freshFilter) qs.set('freshnessStatus', freshFilter);
      if (priorityFilter) qs.set('priority', priorityFilter);
      if (search.trim()) qs.set('q', search.trim());
      const res = await apiGet<QueueResponse>(
        `/api/admin/governance/evidence-queue?${qs.toString()}`,
        adminToken
      );
      setQueue(res);
      const drafts: Record<string, { days: number; window: number }> = {};
      for (const p of res.policies || []) {
        drafts[p.category_key] = {
          days: p.review_interval_days,
          window: p.approaching_window_days,
        };
      }
      setPolicyDrafts(drafts);
    } catch (err: any) {
      onNotify('err', err?.message || 'Could not load enhanced evidence queue.');
    } finally {
      setLoading(false);
    }
  }, [adminToken, brokerFilter, jurFilter, catFilter, freshFilter, priorityFilter, search, onNotify]);

  const loadAudit = useCallback(async () => {
    try {
      const res = await apiGet<{ logs: any[] }>('/api/admin/governance/audit', adminToken);
      setAuditLogs(res.logs || []);
    } catch (err: any) {
      onNotify('err', err?.message || 'Could not load change audit history.');
    }
  }, [adminToken, onNotify]);

  useEffect(() => {
    loadQueue();
  }, [loadQueue]);

  useEffect(() => {
    if (subTab === 'audit') loadAudit();
  }, [subTab, loadAudit]);

  const handleRunMonitor = async (skipNetworkFetch = false) => {
    setRunningMonitor(true);
    try {
      const res = await apiSend<{
        totalMonitorableSources?: number;
        baselinesEstablished?: number;
        sourcesAwaitingBaseline?: number;
        baselinesCreatedInRun?: number;
        sourcesDue: number;
        sourcesChecked: number;
        sourcesDeduplicated: number;
        sourcesExcludedByCooldown?: number;
        sourcesExcludedByBackoff?: number;
        potentialChangesDetected: number;
        sourcesUnavailable: number;
        tasksCreated: number;
      }>(
        '/api/admin/governance/monitor/run',
        'POST',
        { triggerType: 'manual', batchSize: 12, skipNetworkFetch },
        adminToken
      );
      onNotify(
        'ok',
        `Monitor complete: ${res.sourcesChecked} checked (${res.baselinesCreatedInRun ?? 0} new baseline(s), ${res.baselinesEstablished ?? 0}/${res.totalMonitorableSources ?? 0} baselined, ${res.sourcesDeduplicated} duplicate ref(s) collapsed), ${res.potentialChangesDetected} potential change(s), ${res.tasksCreated} review task(s). Zero authoritative records modified.`
      );
      await loadQueue();
    } catch (err: any) {
      onNotify('err', err?.message || 'Monitoring run failed.');
    } finally {
      setRunningMonitor(false);
    }
  };

  const handleCreateEventTask = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiSend(
        '/api/admin/governance/tasks',
        'POST',
        {
          eventType: eventForm.eventType,
          priority: eventForm.priority,
          brokerId: eventForm.brokerId ? Number(eventForm.brokerId) : null,
          jurisdictionId: eventForm.jurisdictionId ? Number(eventForm.jurisdictionId) : null,
          sourceUrl: eventForm.sourceUrl.trim(),
          title: eventForm.title.trim(),
          summary: eventForm.summary.trim(),
        },
        adminToken
      );
      onNotify('ok', 'Event-driven priority review logged immediately.');
      setEventForm({
        eventType: 'regulatory_warning',
        priority: 'critical',
        brokerId: '',
        jurisdictionId: '',
        sourceUrl: '',
        title: '',
        summary: '',
      });
      await loadQueue();
    } catch (err: any) {
      onNotify('err', err?.message || 'Could not log priority review.');
    }
  };

  const handleSavePolicy = async (categoryKey: string) => {
    const draft = policyDrafts[categoryKey];
    if (!draft) return;
    try {
      await apiSend(
        `/api/admin/governance/policies/${encodeURIComponent(categoryKey)}`,
        'PUT',
        {
          review_interval_days: draft.days,
          approaching_window_days: draft.window,
        },
        adminToken
      );
      onNotify('ok', `Updated review interval policy for '${categoryKey}'.`);
      await loadQueue();
    } catch (err: any) {
      onNotify('err', err?.message || 'Could not update policy.');
    }
  };

  const handleQueueEvidenceRevalidation = async (ev: QueueResponse['evidence'][number]) => {
    const obsDate = new Date().toISOString().slice(0, 10);
    try {
      await apiSend(
        '/api/admin/governance/proposals',
        'POST',
        {
          brokerId: ev.broker_id,
          jurisdictionId: ev.jurisdiction_id,
          title: `Evidence Revalidation — ${ev.source_organisation}${ev.broker_name ? ` (${ev.broker_name})` : ''}`,
          summary: `Proposes updating verification date to ${obsDate} while preserving existing factual statement.`,
          sourceOrigin: 'manual',
          changes: [
            {
              brokerId: ev.broker_id,
              jurisdictionId: ev.jurisdiction_id,
              targetTable: 'evidence_records',
              targetRecordId: ev.id,
              targetField: '__revalidation__',
              proposedValue: {
                verified_fact: ev.verified_fact,
                evidence_status: 'verified',
                verification_date: obsDate,
              },
              supportingEvidence: `Manual check confirmed existing verified fact remains accurate as of ${obsDate}.`,
              officialSourceUrl: ev.source_url,
              observationDate: obsDate,
              reason: 'Routine evidence revalidation (preserves factual content).',
              changeCategory: 'evidence_revalidation',
              riskClassification: 'low',
            },
          ],
        },
        adminToken
      );
      onNotify('ok', 'Revalidation proposal created — review & approve in Research Proposals.');
      await loadQueue();
    } catch (err: any) {
      onNotify('err', err?.message || 'Could not create revalidation proposal.');
    }
  };

  const summary = queue?.summary;
  const criticalTasks = (queue?.tasks || []).filter(
    (t) => t.priority === 'critical' && !['completed', 'dismissed'].includes(t.workflow_status)
  );

  return (
    <div className="space-y-6">
      {/* Critical Event-Driven Findings Banner */}
      {criticalTasks.length > 0 && (
        <div className="bg-[#FEF2F2] border-2 border-[#991B1B] p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-mono font-bold uppercase tracking-wider text-[#991B1B] flex items-center gap-1.5">
              <AlertOctagon className="w-4 h-4" />
              {criticalTasks.length} Critical Event-Driven Finding(s) Requiring Immediate Owner Attention
            </p>
            <button
              type="button"
              onClick={() => setSubTab('events')}
              className="text-xs font-mono underline text-[#991B1B] cursor-pointer"
            >
              Inspect Priority Reviews →
            </button>
          </div>
          <div className="space-y-1.5">
            {criticalTasks.slice(0, 3).map((t) => (
              <div key={t.id} className="bg-white border border-[#FECACA] p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <span className="font-mono text-[10px] uppercase bg-[#991B1B] text-white px-1.5 py-0.5 mr-2">
                    {EVENT_TYPE_LABELS[t.event_type] || t.event_type}
                  </span>
                  <strong className="text-[#0F1B2D]">{t.title}</strong>
                  {t.broker_name && <span className="text-[#5B6472]"> · {t.broker_name}</span>}
                </div>
                {t.broker_id && (
                  <button
                    type="button"
                    onClick={() => onOpenBrokerJurisdictions(t.broker_id!, t.jurisdiction_id)}
                    className="text-[11px] font-mono text-[#1A4B84] underline cursor-pointer"
                  >
                    Open Broker Jurisdiction Tab →
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 10 Real DB-Derived Evidence Governance KPIs (Section 13) */}
      {summary && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 text-xs">
          {[
            { label: 'Current Evidence', val: summary.currentEvidenceCount, tone: 'text-[#065F46]' },
            { label: 'Reviews Approaching', val: summary.reviewsApproachingCount, tone: 'text-[#92400E]' },
            { label: 'Overdue Reviews', val: summary.overdueReviewsCount, tone: 'text-[#991B1B]' },
            { label: 'Potential Changes', val: summary.potentialChangesDetectedCount, tone: 'text-[#B45309]' },
            { label: 'Unavailable Sources', val: summary.unavailableSourcesCount, tone: 'text-[#7F1D1D]' },
            { label: 'Tasks Awaiting Research', val: summary.researchTasksAwaitingCompletionCount, tone: 'text-[#0F1B2D]' },
            { label: 'Proposed Awaiting Approval', val: summary.proposedChangesAwaitingApprovalCount, tone: 'text-[#92400E]' },
            { label: 'Approved Awaiting Apply', val: summary.approvedChangesAwaitingApplicationCount, tone: 'text-[#1E40AF]' },
            { label: 'Failed Applications', val: summary.failedApplicationsCount, tone: 'text-[#991B1B]' },
            { label: 'Recently Completed', val: summary.recentlyCompletedReviewsCount, tone: 'text-[#065F46]' },
          ].map((k) => (
            <div key={k.label} className="bg-white border border-[#E6E2DA] p-3">
              <p className="text-[10px] font-mono uppercase tracking-wider text-[#5B6472]">{k.label}</p>
              <p className={`text-2xl font-serif font-semibold tabular-nums mt-0.5 ${k.tone}`}>{k.val}</p>
            </div>
          ))}
        </div>
      )}

      {/* Sub-navigation bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#D7D2C8] pb-3">
        <div className="flex flex-wrap gap-2">
          {(
            [
              { id: 'queue', label: 'Freshness Queue & Monitor', icon: Activity },
              { id: 'events', label: `Priority Reviews (${queue?.tasks.length ?? 0})`, icon: Flag },
              {
                id: 'proposals',
                label: `Research Proposals (${(summary?.proposedChangesAwaitingApprovalCount ?? 0) + (summary?.approvedChangesAwaitingApplicationCount ?? 0)})`,
                icon: FileCheck2,
              },
              { id: 'policies', label: 'Review Interval Policies', icon: Settings2 },
              { id: 'audit', label: 'Change Audit History', icon: History },
              { id: 'primary_log', label: 'Add Primary Evidence', icon: CheckCircle2 },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono border cursor-pointer ${
                  subTab === t.id
                    ? 'bg-[#0F1B2D] text-white border-[#0F1B2D]'
                    : 'bg-white text-[#2C3545] border-[#D7D2C8] hover:bg-[#F8F7F3]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" /> {t.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={runningMonitor}
            onClick={() => handleRunMonitor(false)}
            className="inline-flex items-center gap-1.5 bg-[#0F1B2D] text-white px-3 py-1.5 text-xs font-mono hover:bg-[#1A4B84] disabled:opacity-50 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" /> {runningMonitor ? 'Checking Sources...' : 'Run Lightweight Monitor'}
          </button>
          <button
            type="button"
            onClick={loadQueue}
            className="inline-flex items-center gap-1 border border-[#D7D2C8] bg-white px-2.5 py-1.5 text-xs font-mono text-[#0F1B2D] cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* SUBTAB 1: FRESHNESS QUEUE */}
      {subTab === 'queue' && (
        <div className="space-y-4">
          {/* Source Monitoring Coverage & Baseline Progress (Phase 4B.7.1) */}
          {queue?.monitoringCoverage && (
            <div className="bg-[#FAF9F5] border border-[#E6E2DA] p-4 space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-mono text-[11px] uppercase tracking-wider text-[#0F1B2D] font-semibold">
                  Official Source Monitoring Coverage · Risk-Weighted Rotation (7d / 14d / 30d targets)
                </p>
                {queue.monitoringCoverage.latestRun ? (
                  <p className="font-mono text-[11px] text-[#5B6472]">
                    Latest {queue.monitoringCoverage.latestRun.triggerType} run:{' '}
                    <span className="text-[#0F1B2D] font-semibold">
                      {queue.monitoringCoverage.latestRun.startedAt.slice(0, 16).replace('T', ' ')} UTC
                    </span>
                    {' · '}status: {queue.monitoringCoverage.latestRun.status}
                  </p>
                ) : (
                  <p className="font-mono text-[11px] text-[#5B6472]">No monitoring run recorded yet</p>
                )}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                {[
                  {
                    label: 'Unique Monitorable',
                    val: queue.monitoringCoverage.totalMonitorableSources,
                    tone: 'text-[#0F1B2D]',
                  },
                  {
                    label: 'Baselines Established',
                    val: queue.monitoringCoverage.baselinesEstablished,
                    tone: 'text-[#065F46]',
                  },
                  {
                    label: 'Awaiting Baseline',
                    val: queue.monitoringCoverage.sourcesAwaitingBaseline,
                    tone: queue.monitoringCoverage.sourcesAwaitingBaseline > 0 ? 'text-[#92400E]' : 'text-[#065F46]',
                  },
                  {
                    label: 'Checked (Latest Run)',
                    val: queue.monitoringCoverage.latestRun?.sourcesChecked ?? 0,
                    tone: 'text-[#1E40AF]',
                  },
                  {
                    label: 'Duplicate Refs Collapsed',
                    val: queue.monitoringCoverage.duplicateUrlReferences,
                    tone: 'text-[#475569]',
                  },
                  {
                    label: 'Cooldown / Backoff',
                    val:
                      (queue.monitoringCoverage.latestRun?.sourcesExcludedByCooldown ?? 0) +
                      (queue.monitoringCoverage.latestRun?.sourcesExcludedByBackoff ?? 0),
                    tone: 'text-[#475569]',
                  },
                ].map((m) => (
                  <div key={m.label} className="bg-white border border-[#E6E2DA] px-2.5 py-2">
                    <p className="text-[10px] font-mono uppercase text-[#5B6472]">{m.label}</p>
                    <p className={`text-lg font-serif font-semibold tabular-nums ${m.tone}`}>{m.val}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Filters */}
          <div className="bg-white border border-[#E6E2DA] p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 text-xs">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#5B6472] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search evidence..."
                className="w-full border border-[#D7D2C8] pl-8 pr-2.5 py-1.5"
              />
            </div>
            <select
              value={brokerFilter}
              onChange={(e) => setBrokerFilter(e.target.value)}
              className="border border-[#D7D2C8] bg-white px-2.5 py-1.5"
            >
              <option value="">All Brokers</option>
              {brokers.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
            <select
              value={jurFilter}
              onChange={(e) => setJurFilter(e.target.value)}
              className="border border-[#D7D2C8] bg-white px-2.5 py-1.5"
            >
              <option value="">All Jurisdictions</option>
              {jurisdictions.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.name} ({j.iso2})
                </option>
              ))}
            </select>
            <select
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value)}
              className="border border-[#D7D2C8] bg-white px-2.5 py-1.5"
            >
              <option value="">All Categories</option>
              {(queue?.policies || []).map((p) => (
                <option key={p.category_key} value={p.category_key}>
                  {p.display_name} ({p.review_interval_days}d)
                </option>
              ))}
            </select>
            <select
              value={freshFilter}
              onChange={(e) => setFreshFilter(e.target.value)}
              className="border border-[#D7D2C8] bg-white px-2.5 py-1.5"
            >
              <option value="">All Freshness States</option>
              <option value="review_overdue">Review Overdue</option>
              <option value="review_approaching">Review Approaching</option>
              <option value="current">Current</option>
            </select>
            <select
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value)}
              className="border border-[#D7D2C8] bg-white px-2.5 py-1.5"
            >
              <option value="">All Priorities</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>
          </div>

          {/* Evidence List */}
          <div className="bg-white border border-[#E6E2DA] divide-y divide-[#EEEAE2]">
            {loading && !queue ? (
              <div className="p-6 text-xs text-[#5B6472]">Loading evidence freshness records...</div>
            ) : (queue?.evidence || []).length === 0 ? (
              <div className="p-6 text-xs text-[#5B6472]">No evidence records match the current filters.</div>
            ) : (
              (queue?.evidence || []).slice(0, 100).map((ev) => (
                <div key={ev.id} className="p-4 flex flex-col md:flex-row md:items-start justify-between gap-3 text-xs">
                  <div className="space-y-1 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
                      <span
                        className={`px-1.5 py-0.5 border ${
                          ev.freshnessStatus === 'review_overdue'
                            ? 'bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]'
                            : ev.freshnessStatus === 'review_approaching'
                              ? 'bg-[#FFFBEB] text-[#92400E] border-[#FDE68A]'
                              : 'bg-[#ECFDF5] text-[#065F46] border-[#A7F3D0]'
                        }`}
                      >
                        {FRESHNESS_LABELS[ev.freshnessStatus]}
                      </span>
                      <span className="px-1.5 py-0.5 bg-[#F8F7F3] border border-[#D7D2C8] text-[#2C3545]">
                        {ev.categoryLabel} ({ev.reviewIntervalDays}d)
                      </span>
                      {ev.sourceHealth !== 'unchecked' && (
                        <span
                          className={`px-1.5 py-0.5 border ${
                            ev.sourceHealth === 'potential_change_detected'
                              ? 'bg-[#FEF3C7] text-[#92400E] border-[#F59E0B]'
                              : ev.sourceHealth === 'source_unavailable'
                                ? 'bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]'
                                : 'bg-[#F0FDF4] text-[#166534] border-[#BBF7D0]'
                          }`}
                        >
                          Source: {ev.sourceHealth.replace(/_/g, ' ')}
                        </span>
                      )}
                      {ev.isActiveAffiliate && (
                        <span className="px-1.5 py-0.5 bg-[#0F1B2D] text-[#C4A269]">
                          ACTIVE AFFILIATE
                        </span>
                      )}
                    </div>
                    <p className="text-sm text-[#0F1B2D]">{ev.verified_fact}</p>
                    <p className="font-mono text-[11px] text-[#5B6472]">
                      {ev.source_organisation} · Last Verified: <strong>{ev.verification_date}</strong> · Next Review:{' '}
                      <strong>{ev.nextReviewDate || 'Immediate'}</strong>
                      {ev.broker_name ? ` · ${ev.broker_name}` : ''}
                      {ev.jurisdiction_name ? ` · ${ev.jurisdiction_name} (${ev.jurisdiction_iso2})` : ''}
                    </p>
                    {/^https?:\/\//i.test(ev.source_url) && (
                      <a
                        href={ev.source_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[#1A4B84] underline break-all"
                      >
                        {ev.source_url} <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>

                  <div className="flex flex-wrap md:flex-col items-end gap-1.5 shrink-0">
                    {ev.broker_id && (
                      <button
                        type="button"
                        onClick={() => onOpenBrokerJurisdictions(ev.broker_id!, ev.jurisdiction_id)}
                        className="px-2.5 py-1 text-[11px] font-mono border border-[#0F1B2D] text-[#0F1B2D] hover:bg-[#0F1B2D] hover:text-white cursor-pointer"
                      >
                        Open Jurisdiction Eligibility →
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleQueueEvidenceRevalidation(ev)}
                      className="px-2.5 py-1 text-[11px] font-mono border border-[#D7D2C8] bg-[#F8F7F3] text-[#0F1B2D] hover:bg-[#EEEAE2] cursor-pointer"
                    >
                      Propose Revalidation
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* SUBTAB 2: EVENT-DRIVEN PRIORITY REVIEWS */}
      {subTab === 'events' && (
        <div className="space-y-5">
          <form onSubmit={handleCreateEventTask} className="bg-white border border-[#E6E2DA] p-5 space-y-3 text-xs">
            <h3 className="font-serif text-lg text-[#0F1B2D]">Log Immediate Event-Driven Priority Review</h3>
            <p className="text-[#5B6472]">
              Queue targeted regulatory warnings, licence changes, broker correspondence, or new jurisdiction restrictions immediately without waiting for routine schedules.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <select
                value={eventForm.eventType}
                onChange={(e) => setEventForm({ ...eventForm, eventType: e.target.value })}
                className="border border-[#D7D2C8] bg-white px-2.5 py-1.5"
              >
                <option value="regulatory_warning">Regulatory Warning</option>
                <option value="licence_suspension_or_change">Licence Suspension / Change</option>
                <option value="broker_correspondence">Broker Correspondence</option>
                <option value="new_jurisdiction_restriction">New Jurisdiction Restriction</option>
                <option value="affiliate_agreement_change">Affiliate Agreement Change</option>
                <option value="commercial_terms_change">Commercial Terms Change</option>
                <option value="new_legal_entity">New Legal Entity</option>
                <option value="official_source_material_change">Official Source Material Change</option>
              </select>
              <select
                value={eventForm.priority}
                onChange={(e) => setEventForm({ ...eventForm, priority: e.target.value })}
                className="border border-[#D7D2C8] bg-white px-2.5 py-1.5"
              >
                <option value="critical">Critical</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
              <select
                value={eventForm.brokerId}
                onChange={(e) => setEventForm({ ...eventForm, brokerId: e.target.value })}
                className="border border-[#D7D2C8] bg-white px-2.5 py-1.5"
              >
                <option value="">Broker (optional)</option>
                {brokers.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
              <select
                value={eventForm.jurisdictionId}
                onChange={(e) => setEventForm({ ...eventForm, jurisdictionId: e.target.value })}
                className="border border-[#D7D2C8] bg-white px-2.5 py-1.5"
              >
                <option value="">Jurisdiction (optional)</option>
                {jurisdictions.map((j) => (
                  <option key={j.id} value={j.id}>
                    {j.name} ({j.iso2})
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                required
                placeholder="Review Title..."
                value={eventForm.title}
                onChange={(e) => setEventForm({ ...eventForm, title: e.target.value })}
                className="border border-[#D7D2C8] px-2.5 py-1.5"
              />
              <input
                type="url"
                placeholder="Official Source URL (optional)"
                value={eventForm.sourceUrl}
                onChange={(e) => setEventForm({ ...eventForm, sourceUrl: e.target.value })}
                className="border border-[#D7D2C8] px-2.5 py-1.5"
              />
            </div>
            <textarea
              rows={2}
              placeholder="Summary of regulatory event, correspondence, or restriction..."
              value={eventForm.summary}
              onChange={(e) => setEventForm({ ...eventForm, summary: e.target.value })}
              className="w-full border border-[#D7D2C8] px-2.5 py-1.5"
            />
            <button
              type="submit"
              className="bg-[#0F1B2D] text-white px-4 py-2 font-mono uppercase tracking-wider hover:bg-[#1A4B84] cursor-pointer"
            >
              Create Priority Review Task
            </button>
          </form>

          <div className="bg-white border border-[#E6E2DA] divide-y divide-[#EEEAE2]">
            {(queue?.tasks || []).length === 0 ? (
              <div className="p-6 text-xs text-[#5B6472]">No open evidence review tasks.</div>
            ) : (
              (queue?.tasks || []).map((t) => (
                <div key={t.id} className="p-4 flex flex-wrap items-start justify-between gap-3 text-xs">
                  <div className="space-y-1 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
                      <span
                        className={`px-1.5 py-0.5 uppercase font-bold ${
                          t.priority === 'critical'
                            ? 'bg-[#991B1B] text-white'
                            : t.priority === 'high'
                              ? 'bg-[#FEF3C7] text-[#92400E] border border-[#F59E0B]'
                              : 'bg-[#F3F4F6] text-[#4B5563]'
                        }`}
                      >
                        {t.priority}
                      </span>
                      <span className="px-1.5 py-0.5 bg-[#F8F7F3] border border-[#D7D2C8]">
                        {EVENT_TYPE_LABELS[t.event_type] || t.event_type}
                      </span>
                      <span className="px-1.5 py-0.5 border border-[#D7D2C8]">
                        {t.workflow_status.replace(/_/g, ' ')}
                      </span>
                      {t.broker_name && <span>· {t.broker_name}</span>}
                      {t.jurisdiction_name && (
                        <span>
                          · {t.jurisdiction_name} ({t.jurisdiction_iso2})
                        </span>
                      )}
                    </div>
                    <p className="font-semibold text-[#0F1B2D]">{t.title}</p>
                    {t.summary && <p className="text-[#4A5568]">{t.summary}</p>}
                  </div>
                  <div className="flex items-center gap-2">
                    {t.broker_id && (
                      <button
                        type="button"
                        onClick={() => onOpenBrokerJurisdictions(t.broker_id!, t.jurisdiction_id)}
                        className="px-2.5 py-1 font-mono text-[11px] border border-[#0F1B2D] text-[#0F1B2D] hover:bg-[#0F1B2D] hover:text-white cursor-pointer"
                      >
                        Open Dossier →
                      </button>
                    )}
                    <select
                      value={t.workflow_status}
                      onChange={async (e) => {
                        try {
                          await apiSend(
                            `/api/admin/governance/tasks/${t.id}`,
                            'PATCH',
                            { workflow_status: e.target.value },
                            adminToken
                          );
                          await loadQueue();
                        } catch (err: any) {
                          onNotify('err', err?.message || 'Could not update task status.');
                        }
                      }}
                      className="border border-[#D7D2C8] bg-white px-2 py-1 text-[11px] font-mono"
                    >
                      <option value="research_required">Research Required</option>
                      <option value="in_progress">In Progress</option>
                      <option value="awaiting_owner_approval">Awaiting Owner Approval</option>
                      <option value="completed">Completed</option>
                      <option value="dismissed">Dismissed</option>
                    </select>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* SUBTAB 3: GRANULAR RESEARCH PROPOSALS & SELECTIVE APPROVALS */}
      {subTab === 'proposals' && (
        <ResearchProposalReviewPanel
          adminToken={adminToken}
          adminRole={adminRole}
          onNotify={onNotify}
          onChanged={loadQueue}
          onOpenBrokerJurisdictions={onOpenBrokerJurisdictions}
        />
      )}

      {/* SUBTAB 4: CONFIGURABLE REVIEW INTERVAL POLICIES */}
      {subTab === 'policies' && (
        <div className="bg-white border border-[#E6E2DA] p-5 space-y-4 text-xs">
          <div>
            <h3 className="font-serif text-lg text-[#0F1B2D]">Risk-Based Evidence Review Intervals</h3>
            <p className="text-[#5B6472]">
              Next review dates are calculated from each evidence record&apos;s actual last verified date. Changing an interval recalculates review deadlines without modifying existing verification dates.
            </p>
          </div>
          <div className="divide-y divide-[#EEEAE2]">
            {(queue?.policies || []).map((p) => {
              const draft = policyDrafts[p.category_key] || {
                days: p.review_interval_days,
                window: p.approaching_window_days,
              };
              return (
                <div key={p.category_key} className="py-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="max-w-xl">
                    <p className="font-semibold text-[#0F1B2D]">{p.display_name}</p>
                    <p className="text-[#5B6472] mt-0.5">{p.description}</p>
                  </div>
                  <div className="flex items-center gap-2 font-mono">
                    <label className="flex items-center gap-1">
                      <span>Interval (days):</span>
                      <input
                        type="number"
                        min={1}
                        max={1095}
                        disabled={adminRole !== 'super_admin'}
                        value={draft.days}
                        onChange={(e) =>
                          setPolicyDrafts((prev) => ({
                            ...prev,
                            [p.category_key]: { ...draft, days: Number(e.target.value) },
                          }))
                        }
                        className="w-20 border border-[#D7D2C8] px-2 py-1"
                      />
                    </label>
                    <label className="flex items-center gap-1">
                      <span>Warn (days):</span>
                      <input
                        type="number"
                        min={1}
                        max={180}
                        disabled={adminRole !== 'super_admin'}
                        value={draft.window}
                        onChange={(e) =>
                          setPolicyDrafts((prev) => ({
                            ...prev,
                            [p.category_key]: { ...draft, window: Number(e.target.value) },
                          }))
                        }
                        className="w-16 border border-[#D7D2C8] px-2 py-1"
                      />
                    </label>
                    {adminRole === 'super_admin' && (
                      <button
                        type="button"
                        onClick={() => handleSavePolicy(p.category_key)}
                        className="bg-[#0F1B2D] text-white px-3 py-1 hover:bg-[#1A4B84] cursor-pointer"
                      >
                        Save
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* SUBTAB 5: INDIVIDUAL CHANGE-LEVEL AUDIT HISTORY */}
      {subTab === 'audit' && (
        <div className="bg-white border border-[#E6E2DA] p-5 space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <h3 className="font-serif text-lg text-[#0F1B2D]">Individual Change-Level Audit History</h3>
            <button
              type="button"
              onClick={loadAudit}
              className="border border-[#D7D2C8] px-2.5 py-1 font-mono cursor-pointer"
            >
              Refresh
            </button>
          </div>
          {auditLogs.length === 0 ? (
            <p className="text-[#5B6472]">No research proposal decisions or applications logged yet.</p>
          ) : (
            <div className="divide-y divide-[#EEEAE2]">
              {auditLogs.map((log) => (
                <div key={log.id} className="py-3 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px]">
                    <span>
                      <strong className="text-[#0F1B2D]">{log.change_uid}</strong> ·{' '}
                      <span className="uppercase font-semibold text-[#1A4B84]">{log.action}</span>
                      {log.broker_name ? ` · ${log.broker_name}` : ''}
                      {log.jurisdiction_iso2 ? ` (${log.jurisdiction_iso2})` : ''}
                    </span>
                    <span className="text-[#5B6472]">
                      {log.actor_email} ({log.actor_role}) · {log.created_at}
                    </span>
                  </div>
                  <p className="text-[#4A5568]">
                    <strong>Original:</strong> <code className="font-mono">{log.original_value_json}</code> →{' '}
                    <strong>Proposed:</strong> <code className="font-mono">{log.proposed_value_json}</code>
                    {log.resulting_value_json && log.resulting_value_json !== 'null' && (
                      <>
                        {' '}→ <strong>Verified Result:</strong>{' '}
                        <code className="font-mono text-[#065F46]">{log.resulting_value_json}</code>
                      </>
                    )}
                  </p>
                  {log.notes && <p className="text-[#5B6472] italic">{log.notes}</p>}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SUBTAB 6: PRESERVED PRIMARY EVIDENCE FORM */}
      {subTab === 'primary_log' && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              await apiSend(
                '/api/admin/evidence',
                'POST',
                {
                  ...newEvidence,
                  broker_id: newEvidence.broker_id ? Number(newEvidence.broker_id) : null,
                  jurisdiction_id: newEvidence.jurisdiction_id ? Number(newEvidence.jurisdiction_id) : null,
                },
                adminToken
              );
              onNotify('ok', 'Primary evidence record logged.');
              setNewEvidence({
                entity_type: 'broker_licence',
                broker_id: '',
                jurisdiction_id: '',
                source_url: 'https://',
                source_organisation: '',
                verified_fact: '',
                verification_date: new Date().toISOString().slice(0, 10),
                evidence_status: 'verified',
              });
              await loadQueue();
            } catch (err: any) {
              onNotify('err', err?.message || 'Could not save evidence record.');
            }
          }}
          className="bg-white border border-[#E6E2DA] p-6 space-y-3"
        >
          <h3 className="font-serif text-xl text-[#0F1B2D]">Record Primary Evidence</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <select
              value={newEvidence.broker_id}
              onChange={(e) => setNewEvidence({ ...newEvidence, broker_id: e.target.value })}
              className="border border-[#D7D2C8] bg-white px-3 py-1.5 text-sm"
            >
              <option value="">Broker (optional)</option>
              {brokers.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
            <select
              value={newEvidence.jurisdiction_id}
              onChange={(e) => setNewEvidence({ ...newEvidence, jurisdiction_id: e.target.value })}
              className="border border-[#D7D2C8] bg-white px-3 py-1.5 text-sm"
            >
              <option value="">Jurisdiction (optional)</option>
              {jurisdictions.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.name}
                </option>
              ))}
            </select>
            <input
              type="date"
              required
              value={newEvidence.verification_date}
              onChange={(e) => setNewEvidence({ ...newEvidence, verification_date: e.target.value })}
              className="border border-[#D7D2C8] px-3 py-1.5 text-sm font-mono"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              required
              placeholder="Source Organisation (e.g. Financial Conduct Authority)"
              value={newEvidence.source_organisation}
              onChange={(e) => setNewEvidence({ ...newEvidence, source_organisation: e.target.value })}
              className="border border-[#D7D2C8] px-3 py-1.5 text-sm"
            />
            <input
              type="url"
              required
              placeholder="https://register.fca.org.uk/..."
              value={newEvidence.source_url}
              onChange={(e) => setNewEvidence({ ...newEvidence, source_url: e.target.value })}
              className="border border-[#D7D2C8] px-3 py-1.5 text-sm"
            />
          </div>
          <textarea
            required
            minLength={5}
            rows={2}
            placeholder="Exact verified fact observed on authoritative source..."
            value={newEvidence.verified_fact}
            onChange={(e) => setNewEvidence({ ...newEvidence, verified_fact: e.target.value })}
            className="w-full border border-[#D7D2C8] px-3 py-1.5 text-sm"
          />
          <button
            type="submit"
            className="bg-[#0F1B2D] text-white px-4 py-2 text-xs font-mono uppercase tracking-wider hover:bg-[#1A4B84] cursor-pointer"
          >
            Save Evidence Record
          </button>
        </form>
      )}
    </div>
  );
}
