// Phase 4B.7 — Enhanced Evidence Queue, Event-Driven Priority Reviews & Policy Service
// All counts are strictly derived from real database records (zero fabricated metrics).

import type { YmgAsyncDb } from '../../worker/db.ts';
import {
  calculateEvidenceFreshness,
  classifyEvidenceCategory,
  hasPhase4B7Tables,
  loadReviewPoliciesMap,
  REVIEW_POLICY_KEYS,
} from './freshness.ts';
import { GovernanceError, type GovernanceActor } from './proposals.ts';
import { normalizeCanonicalMonitorUrl } from './monitoring.ts';
import type {
  EvidenceReviewPolicyRecord,
  EvidenceReviewTaskRecord,
  FreshnessStatus,
  ReviewPolicyCategoryKey,
  ReviewTaskEventType,
  ReviewTaskPriority,
  ReviewTaskWorkflowStatus,
  SourceHealthStatus,
} from './types.ts';

export interface EnhancedEvidenceQueueFilters {
  brokerId?: number | null;
  jurisdictionId?: number | null;
  categoryKey?: string | null;
  priority?: string | null;
  freshnessStatus?: string | null;
  approvalState?: string | null;
  search?: string | null;
  nowDate?: string;
}

export async function getEnhancedEvidenceQueue(
  db: YmgAsyncDb,
  filters: EnhancedEvidenceQueueFilters = {}
) {
  const today = filters.nowDate || new Date().toISOString().slice(0, 10);
  const policiesMap = await loadReviewPoliciesMap(db);
  const policies = REVIEW_POLICY_KEYS.map((k) => policiesMap[k]);
  const hasGovTables = await hasPhase4B7Tables(db);

  const [evidenceRows, activeAffiliateRows] = await Promise.all([
    db.all<{
      id: number;
      entity_type: string;
      broker_id: number | null;
      broker_name: string | null;
      broker_slug: string | null;
      jurisdiction_id: number | null;
      jurisdiction_name: string | null;
      jurisdiction_iso2: string | null;
      source_url: string;
      source_organisation: string;
      verified_fact: string;
      verification_date: string;
      expiry_date: string | null;
      evidence_status: string;
      conflicting_notes: string;
      created_by: string;
      created_at: string;
    }>(
      `SELECT er.*, b.name as broker_name, b.slug as broker_slug,
              j.name as jurisdiction_name, j.iso2 as jurisdiction_iso2
       FROM evidence_records er
       LEFT JOIN brokers b ON b.id = er.broker_id
       LEFT JOIN jurisdictions j ON j.id = er.jurisdiction_id
       ORDER BY er.verification_date ASC, er.id DESC`
    ),
    db.all<{ broker_id: number }>(
      `SELECT DISTINCT broker_id FROM referral_links WHERE link_enabled = 1
       UNION
       SELECT DISTINCT broker_id FROM broker_partnerships WHERE lifecycle_state IN ('partnership_active','partnership_approved')`
    ),
  ]);

  const activeAffiliateSet = new Set(activeAffiliateRows.map((r) => Number(r.broker_id)));

  let monitorStates: Array<{
    source_url: string;
    source_health: SourceHealthStatus;
    last_checked_at: string | null;
    next_check_after: string | null;
    last_http_status: number | null;
    content_fingerprint?: string;
    consecutive_failures: number;
    last_error: string;
    change_detected_at: string | null;
  }> = [];
  let reviewTasks: EvidenceReviewTaskRecord[] = [];
  let recentRuns: Array<Record<string, unknown>> = [];
  let proposalCounts = {
    awaitingApproval: 0,
    approvedAwaitingApply: 0,
    failedApplications: 0,
    recentlyCompleted: 0,
  };

  if (hasGovTables) {
    const [ms, tasks, runs, propAgg] = await Promise.all([
      db.all<(typeof monitorStates)[number]>('SELECT * FROM source_monitor_state ORDER BY updated_at DESC'),
      db.all<EvidenceReviewTaskRecord>(
        `SELECT ert.*, b.name as broker_name, b.slug as broker_slug,
                j.name as jurisdiction_name, j.iso2 as jurisdiction_iso2
         FROM evidence_review_tasks ert
         LEFT JOIN brokers b ON b.id = ert.broker_id
         LEFT JOIN jurisdictions j ON j.id = ert.jurisdiction_id
         ORDER BY
           CASE ert.priority WHEN 'critical' THEN 1 WHEN 'high' THEN 2 WHEN 'medium' THEN 3 ELSE 4 END ASC,
           CASE ert.workflow_status WHEN 'research_required' THEN 1 WHEN 'in_progress' THEN 2 WHEN 'awaiting_owner_approval' THEN 3 ELSE 4 END ASC,
           ert.created_at DESC`
      ),
      db.all<Record<string, unknown>>(
        'SELECT * FROM source_monitor_runs ORDER BY id DESC LIMIT 10'
      ),
      db.get<{
        awaiting_approval: number;
        approved_awaiting_apply: number;
        failed_applications: number;
        recently_completed: number;
      }>(
        `SELECT
           SUM(CASE WHEN approval_state = 'awaiting_owner_approval' THEN 1 ELSE 0 END) as awaiting_approval,
           SUM(CASE WHEN approval_state = 'approved' THEN 1 ELSE 0 END) as approved_awaiting_apply,
           SUM(CASE WHEN approval_state = 'application_failed' THEN 1 ELSE 0 END) as failed_applications,
           SUM(CASE WHEN approval_state = 'applied' AND applied_at >= datetime('now', '-30 days') THEN 1 ELSE 0 END) as recently_completed
         FROM research_proposal_changes`
      ),
    ]);
    monitorStates = ms;
    reviewTasks = tasks;
    recentRuns = runs;
    proposalCounts = {
      awaitingApproval: Number(propAgg?.awaiting_approval ?? 0),
      approvedAwaitingApply: Number(propAgg?.approved_awaiting_apply ?? 0),
      failedApplications: Number(propAgg?.failed_applications ?? 0),
      recentlyCompleted: Number(propAgg?.recently_completed ?? 0),
    };
  }

  const monitorByUrl = new Map(monitorStates.map((s) => [s.source_url, s]));

  // Enrich every evidence record with risk-based freshness + distinct source health
  const enrichedEvidence = evidenceRows.map((ev) => {
    const isActiveAffiliate = ev.broker_id != null && activeAffiliateSet.has(ev.broker_id);
    const categoryKey = classifyEvidenceCategory({
      entityType: ev.entity_type,
      verifiedFact: ev.verified_fact,
      isActiveAffiliate,
    });
    const policy = policiesMap[categoryKey];
    const freshness = calculateEvidenceFreshness({
      lastVerifiedAt: ev.verification_date,
      reviewIntervalDays: policy.review_interval_days,
      approachingWindowDays: policy.approaching_window_days,
      nowDate: today,
    });
    const canonicalUrl = normalizeCanonicalMonitorUrl(ev.source_url);
    const mon = (canonicalUrl ? monitorByUrl.get(canonicalUrl) : undefined) ?? monitorByUrl.get(ev.source_url);
    const sourceHealth: SourceHealthStatus = mon?.source_health || 'unchecked';
    const priority: ReviewTaskPriority =
      sourceHealth === 'potential_change_detected' ||
      (freshness.freshnessStatus === 'review_overdue' && policy.priority_rank <= 25)
        ? 'high'
        : freshness.freshnessStatus === 'review_overdue'
          ? 'medium'
          : 'low';

    return {
      ...ev,
      categoryKey,
      categoryLabel: policy.display_name,
      reviewIntervalDays: policy.review_interval_days,
      isActiveAffiliate,
      priority,
      priorityRank: policy.priority_rank,
      freshnessStatus: freshness.freshnessStatus as FreshnessStatus,
      nextReviewDate: freshness.nextReviewDate,
      daysUntilReview: freshness.daysUntilReview,
      daysOverdue: freshness.daysOverdue,
      sourceHealth,
      lastCheckedAt: mon?.last_checked_at ?? null,
      lastHttpStatus: mon?.last_http_status ?? null,
      lastMonitorError: mon?.last_error ?? '',
    };
  });

  // Real DB-derived summary KPIs (Section 13)
  const completedTasksRecent = reviewTasks.filter(
    (t) => t.workflow_status === 'completed'
  ).length;
  const summary = {
    totalEvidence: enrichedEvidence.length,
    currentEvidenceCount: enrichedEvidence.filter((e) => e.freshnessStatus === 'current').length,
    reviewsApproachingCount: enrichedEvidence.filter((e) => e.freshnessStatus === 'review_approaching').length,
    overdueReviewsCount: enrichedEvidence.filter((e) => e.freshnessStatus === 'review_overdue').length,
    potentialChangesDetectedCount: monitorStates.filter((s) => s.source_health === 'potential_change_detected').length,
    unavailableSourcesCount: monitorStates.filter((s) => s.source_health === 'source_unavailable').length,
    researchTasksAwaitingCompletionCount: reviewTasks.filter((t) =>
      ['research_required', 'in_progress'].includes(t.workflow_status)
    ).length,
    criticalTasksCount: reviewTasks.filter(
      (t) => t.priority === 'critical' && !['completed', 'dismissed'].includes(t.workflow_status)
    ).length,
    proposedChangesAwaitingApprovalCount: proposalCounts.awaitingApproval,
    approvedChangesAwaitingApplicationCount: proposalCounts.approvedAwaitingApply,
    failedApplicationsCount: proposalCounts.failedApplications,
    recentlyCompletedReviewsCount: proposalCounts.recentlyCompleted + completedTasksRecent,
  };

  // Apply filters
  const q = (filters.search || '').trim().toLowerCase();
  const filterEvidence = enrichedEvidence.filter((ev) => {
    if (filters.brokerId && ev.broker_id !== filters.brokerId) return false;
    if (filters.jurisdictionId && ev.jurisdiction_id !== filters.jurisdictionId) return false;
    if (filters.categoryKey && ev.categoryKey !== filters.categoryKey) return false;
    if (filters.priority && ev.priority !== filters.priority) return false;
    if (filters.freshnessStatus && ev.freshnessStatus !== filters.freshnessStatus) return false;
    if (q) {
      const hay = `${ev.source_organisation} ${ev.verified_fact} ${ev.broker_name || ''} ${ev.jurisdiction_name || ''} ${ev.source_url}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  // Prioritise regulatory risks, active affiliate partnerships, and overdue evidence first
  filterEvidence.sort((a, b) => {
    const fRank = (s: FreshnessStatus) =>
      s === 'review_overdue' ? 1 : s === 'review_approaching' ? 2 : 3;
    const fc = fRank(a.freshnessStatus) - fRank(b.freshnessStatus);
    if (fc !== 0) return fc;
    if (a.priorityRank !== b.priorityRank) return a.priorityRank - b.priorityRank;
    if (a.isActiveAffiliate !== b.isActiveAffiliate) return a.isActiveAffiliate ? -1 : 1;
    return (a.nextReviewDate || '0000-00-00').localeCompare(b.nextReviewDate || '0000-00-00');
  });

  const filteredTasks = reviewTasks.filter((t) => {
    if (filters.brokerId && t.broker_id !== filters.brokerId) return false;
    if (filters.jurisdictionId && t.jurisdiction_id !== filters.jurisdictionId) return false;
    if (filters.categoryKey && t.category_key !== filters.categoryKey) return false;
    if (filters.priority && t.priority !== filters.priority) return false;
    if (filters.approvalState && t.workflow_status !== filters.approvalState) return false;
    if (q) {
      const hay = `${t.title} ${t.summary} ${t.broker_name || ''} ${t.jurisdiction_name || ''} ${t.source_url}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  // Compute accurate source monitoring coverage across unique valid canonical URLs (Phase 4B.7.1)
  const uniqueMonitorableUrls = new Set<string>();
  let validUrlReferences = 0;
  let invalidUrlReferences = 0;
  for (const ev of evidenceRows) {
    const canonical = normalizeCanonicalMonitorUrl(ev.source_url);
    if (!canonical) {
      invalidUrlReferences++;
      continue;
    }
    validUrlReferences++;
    uniqueMonitorableUrls.add(canonical);
  }
  let baselinesEstablished = 0;
  let sourcesHealthy = 0;
  let sourcesPotentialChange = 0;
  let sourcesUnavailable = 0;
  for (const url of uniqueMonitorableUrls) {
    const st = monitorByUrl.get(url);
    if (st?.content_fingerprint) baselinesEstablished++;
    if (st?.source_health === 'healthy') sourcesHealthy++;
    else if (st?.source_health === 'potential_change_detected') sourcesPotentialChange++;
    else if (st?.source_health === 'source_unavailable') sourcesUnavailable++;
  }

  let latestRunSummary: {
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
  } | null = null;
  if (recentRuns.length > 0) {
    const r = recentRuns.find((run) => run.status === 'completed') || recentRuns[0];
    let parsedSummary: Record<string, unknown> = {};
    try {
      parsedSummary = JSON.parse(String(r.summary_json || '{}')) as Record<string, unknown>;
    } catch {
      parsedSummary = {};
    }
    latestRunSummary = {
      id: Number(r.id),
      triggerType: String(r.trigger_type || 'manual'),
      status: String(r.status || 'completed'),
      startedAt: String(r.started_at || ''),
      completedAt: r.completed_at ? String(r.completed_at) : null,
      batchLimit: Number(r.batch_limit ?? 12),
      sourcesDue: Number(r.sources_due ?? 0),
      sourcesChecked: Number(r.sources_checked ?? 0),
      sourcesDeduplicated: Number(r.sources_deduplicated ?? 0),
      baselinesCreatedInRun: Number(parsedSummary.baselinesCreatedInRun ?? 0),
      potentialChangesDetected: Number(r.potential_changes_detected ?? 0),
      sourcesUnavailable: Number(r.sources_unavailable ?? 0),
      sourcesExcludedByCooldown: Number(parsedSummary.sourcesExcludedByCooldown ?? 0),
      sourcesExcludedByBackoff: Number(parsedSummary.sourcesExcludedByBackoff ?? 0),
      invalidUrlsExcluded: Number(parsedSummary.invalidUrlsExcluded ?? 0),
    };
  }

  const monitoringCoverage = {
    totalMonitorableSources: uniqueMonitorableUrls.size,
    baselinesEstablished,
    sourcesAwaitingBaseline: Math.max(0, uniqueMonitorableUrls.size - baselinesEstablished),
    sourcesHealthy,
    sourcesPotentialChange,
    sourcesUnavailable,
    duplicateUrlReferences: Math.max(0, validUrlReferences - uniqueMonitorableUrls.size),
    invalidUrlReferences,
    latestRun: latestRunSummary,
  };

  return {
    summary,
    monitoringCoverage,
    policies,
    evidence: filterEvidence,
    tasks: filteredTasks,
    sourceMonitors: monitorStates,
    recentRuns,
  };
}

export async function updateReviewPolicy(
  db: YmgAsyncDb,
  categoryKey: string,
  input: { review_interval_days: number; approaching_window_days?: number },
  actor: GovernanceActor
): Promise<EvidenceReviewPolicyRecord> {
  if (actor.role !== 'super_admin') {
    throw new GovernanceError(403, 'OWNER_ONLY', 'Only super_admin may configure evidence review intervals.');
  }
  if (!REVIEW_POLICY_KEYS.includes(categoryKey as ReviewPolicyCategoryKey)) {
    throw new GovernanceError(404, 'POLICY_NOT_FOUND', `Unknown evidence review policy '${categoryKey}'.`);
  }
  const intervalDays = Math.trunc(Number(input.review_interval_days));
  if (!Number.isFinite(intervalDays) || intervalDays < 1 || intervalDays > 1095) {
    throw new GovernanceError(400, 'INVALID_INTERVAL', 'review_interval_days must be between 1 and 1095 days.');
  }
  const approachingDays =
    input.approaching_window_days !== undefined
      ? Math.max(1, Math.min(intervalDays - 1, Math.trunc(Number(input.approaching_window_days))))
      : Math.max(1, Math.min(intervalDays - 1, Math.min(30, Math.floor(intervalDays * 0.25))));

  await db.run(
    `UPDATE evidence_review_policies
     SET review_interval_days = ?, approaching_window_days = ?, updated_by = ?, updated_at = datetime('now')
     WHERE category_key = ?`,
    intervalDays,
    approachingDays,
    actor.email,
    categoryKey
  );

  await db.run(
    `INSERT INTO audit_logs (actor_email, actor_role, action, target_type, target_id, details_json)
     VALUES (?, ?, 'UPDATE_EVIDENCE_REVIEW_POLICY', 'evidence_review_policy', ?, ?)`,
    actor.email,
    actor.role,
    categoryKey,
    JSON.stringify({ review_interval_days: intervalDays, approaching_window_days: approachingDays })
  );

  const updated = await db.get<EvidenceReviewPolicyRecord>(
    'SELECT * FROM evidence_review_policies WHERE category_key = ?',
    categoryKey
  );
  return updated!;
}

const VALID_EVENT_TYPES = new Set<ReviewTaskEventType>([
  'regulatory_warning',
  'licence_suspension_or_change',
  'broker_correspondence',
  'new_jurisdiction_restriction',
  'affiliate_agreement_change',
  'commercial_terms_change',
  'new_legal_entity',
  'official_source_material_change',
  'evidence_overdue',
  'evidence_approaching',
  'source_unavailable',
  'manual_review',
]);

export async function createEventDrivenReviewTask(
  db: YmgAsyncDb,
  input: {
    eventType: ReviewTaskEventType;
    priority?: ReviewTaskPriority;
    brokerId?: number | null;
    jurisdictionId?: number | null;
    evidenceRecordId?: number | null;
    categoryKey?: string;
    sourceUrl?: string;
    title: string;
    summary?: string;
    recommendedAction?: string;
    dueDate?: string | null;
  },
  actor: GovernanceActor
): Promise<EvidenceReviewTaskRecord> {
  if (!VALID_EVENT_TYPES.has(input.eventType)) {
    throw new GovernanceError(400, 'INVALID_EVENT_TYPE', `Unsupported event type '${input.eventType}'.`);
  }
  if (!input.title || input.title.trim().length < 3) {
    throw new GovernanceError(400, 'INVALID_TITLE', 'Review task title must be at least 3 characters.');
  }

  const defaultPriority: ReviewTaskPriority = [
    'regulatory_warning',
    'licence_suspension_or_change',
    'new_jurisdiction_restriction',
  ].includes(input.eventType)
    ? 'critical'
    : 'high';

  const today = new Date().toISOString().slice(0, 10);
  const ins = await db.run(
    `INSERT INTO evidence_review_tasks (
       dedupe_key, task_origin, event_type, priority, workflow_status,
       broker_id, jurisdiction_id, evidence_record_id, category_key,
       source_url, title, summary, recommended_action, due_date, created_by
     ) VALUES (NULL, 'event_driven', ?, ?, 'research_required', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    input.eventType,
    input.priority || defaultPriority,
    input.brokerId ?? null,
    input.jurisdictionId ?? null,
    input.evidenceRecordId ?? null,
    input.categoryKey || 'regulatory_licence_status',
    (input.sourceUrl || '').trim(),
    input.title.trim(),
    (input.summary || '').trim(),
    (input.recommendedAction || 'Investigate immediately and create a granular research proposal for owner review.').trim(),
    input.dueDate || today,
    actor.email
  );

  await db.run(
    `INSERT INTO audit_logs (actor_email, actor_role, action, target_type, target_id, details_json)
     VALUES (?, ?, 'CREATE_EVENT_DRIVEN_REVIEW', 'evidence_review_task', ?, ?)`,
    actor.email,
    actor.role,
    String(ins.lastInsertRowid),
    JSON.stringify({
      eventType: input.eventType,
      priority: input.priority || defaultPriority,
      brokerId: input.brokerId ?? null,
      jurisdictionId: input.jurisdictionId ?? null,
    })
  );

  const created = await db.get<EvidenceReviewTaskRecord>(
    `SELECT ert.*, b.name as broker_name, b.slug as broker_slug,
            j.name as jurisdiction_name, j.iso2 as jurisdiction_iso2
     FROM evidence_review_tasks ert
     LEFT JOIN brokers b ON b.id = ert.broker_id
     LEFT JOIN jurisdictions j ON j.id = ert.jurisdiction_id
     WHERE ert.id = ?`,
    ins.lastInsertRowid
  );
  return created!;
}

export async function updateReviewTaskStatus(
  db: YmgAsyncDb,
  taskId: number,
  status: ReviewTaskWorkflowStatus,
  actor: GovernanceActor
): Promise<EvidenceReviewTaskRecord> {
  const valid: ReviewTaskWorkflowStatus[] = [
    'research_required',
    'in_progress',
    'awaiting_owner_approval',
    'completed',
    'dismissed',
  ];
  if (!valid.includes(status)) {
    throw new GovernanceError(400, 'INVALID_STATUS', `Invalid task workflow status '${status}'.`);
  }
  const existing = await db.get<{ id: number }>('SELECT id FROM evidence_review_tasks WHERE id = ?', taskId);
  if (!existing) {
    throw new GovernanceError(404, 'TASK_NOT_FOUND', `Review task #${taskId} not found.`);
  }

  const resolvedAt = status === 'completed' || status === 'dismissed' ? new Date().toISOString() : null;
  await db.run(
    `UPDATE evidence_review_tasks
     SET workflow_status = ?, resolved_at = COALESCE(?, resolved_at), updated_at = datetime('now')
     WHERE id = ?`,
    status,
    resolvedAt,
    taskId
  );

  await db.run(
    `INSERT INTO audit_logs (actor_email, actor_role, action, target_type, target_id, details_json)
     VALUES (?, ?, 'UPDATE_EVIDENCE_REVIEW_TASK', 'evidence_review_task', ?, ?)`,
    actor.email,
    actor.role,
    String(taskId),
    JSON.stringify({ workflow_status: status })
  );

  const updated = await db.get<EvidenceReviewTaskRecord>(
    `SELECT ert.*, b.name as broker_name, b.slug as broker_slug,
            j.name as jurisdiction_name, j.iso2 as jurisdiction_iso2
     FROM evidence_review_tasks ert
     LEFT JOIN brokers b ON b.id = ert.broker_id
     LEFT JOIN jurisdictions j ON j.id = ert.jurisdiction_id
     WHERE ert.id = ?`,
    taskId
  );
  return updated!;
}

export async function listChangeAuditHistory(
  db: YmgAsyncDb,
  filters: { brokerId?: number | null; proposalId?: number | null; changeUid?: string | null; action?: string | null } = {}
) {
  let sql = `
    SELECT l.*, b.name as broker_name, b.slug as broker_slug,
           j.name as jurisdiction_name, j.iso2 as jurisdiction_iso2
    FROM research_change_audit_log l
    LEFT JOIN brokers b ON b.id = l.broker_id
    LEFT JOIN jurisdictions j ON j.id = l.jurisdiction_id
    WHERE 1=1
  `;
  const params: unknown[] = [];
  if (filters.brokerId) {
    sql += ' AND l.broker_id = ?';
    params.push(filters.brokerId);
  }
  if (filters.proposalId) {
    sql += ' AND l.proposal_id = ?';
    params.push(filters.proposalId);
  }
  if (filters.changeUid) {
    sql += ' AND l.change_uid = ?';
    params.push(filters.changeUid);
  }
  if (filters.action) {
    sql += ' AND l.action = ?';
    params.push(filters.action);
  }
  sql += ' ORDER BY l.id DESC LIMIT 250';
  return db.all<Record<string, unknown>>(sql, ...params);
}
