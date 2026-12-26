// Phase 4B.7 — Resource-Efficient Official Source Monitoring
// Designed conservatively for Cloudflare Workers free tier (50 subrequest cap, daily cadence gate).
// NEVER modifies authoritative production research, eligibility records, affiliate links, or verification dates.

import type { YmgAsyncDb } from '../../worker/db.ts';
import { sha256Hex } from '../integrations/crypto.ts';
import {
  calculateEvidenceFreshness,
  classifyEvidenceCategory,
  hasPhase4B7Tables,
  loadReviewPoliciesMap,
} from './freshness.ts';
import type { ReviewTaskPriority } from './types.ts';

export interface SafeFetchResult {
  ok: boolean;
  status: number;
  notModified: boolean;
  etag: string;
  lastModified: string;
  contentFingerprint: string;
  finalUrl: string;
  error?: string;
}

export type MonitorFetchLike = (
  input: string | URL | Request,
  init?: RequestInit
) => Promise<Response>;

const MAX_BATCH_SIZE_CAP = 20;
const DEFAULT_BATCH_SIZE = 12;
const DEFAULT_TIMEOUT_MS = 5000;
const MAX_REDIRECT_HOPS = 3;
const MAX_BODY_BYTES = 131_072; // 128 KB cap per official page for fingerprinting

/**
 * Hardened SSRF & unsafe-URL guard for server-side official source retrieval.
 * Blocks non-HTTPS, credentials, raw private/loopback/link-local/CGNAT/metadata IPs, and internal hosts.
 */
export function isSafeOfficialMonitorUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL((rawUrl || '').trim());
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    if (parsed.port && parsed.port !== '443') return false;

    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (!host || !host.includes('.')) return false;
    if (
      host === 'localhost' ||
      host.endsWith('.localhost') ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host.endsWith('.lan') ||
      host === 'metadata.google.internal' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host === '::'
    ) {
      return false;
    }

    // Block raw IPv4 literals (private, loopback, link-local, CGNAT, or direct IP bypasses)
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
      return false;
    }
    // Block IPv6 literals or encoded IP forms
    if (host.includes(':') || /^0x[0-9a-f]+$/i.test(host) || /^\d+$/.test(host)) {
      return false;
    }

    return true;
  } catch {
    return false;
  }
}

export function normalizeCanonicalMonitorUrl(rawUrl: string): string | null {
  if (!isSafeOfficialMonitorUrl(rawUrl)) return null;
  const parsed = new URL(rawUrl.trim());
  parsed.hash = '';
  // Normalize trailing slash on root paths for clean source deduplication
  if (parsed.pathname === '') parsed.pathname = '/';
  return parsed.toString();
}

function stripVolatileHtmlForFingerprint(rawText: string): string {
  return rawText
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 65_536);
}

/**
 * Fetches an official source with conditional HTTP headers, strict SSRF check on every redirect hop,
 * timeout, and response size cap. Never attempts to bypass CAPTCHA, authentication, or anti-bot walls.
 */
export async function fetchOfficialSourceSafely(params: {
  url: string;
  etag?: string;
  lastModified?: string;
  timeoutMs?: number;
  fetchImpl?: MonitorFetchLike;
}): Promise<SafeFetchResult> {
  const fetchFn: MonitorFetchLike = params.fetchImpl || (globalThis.fetch as MonitorFetchLike);
  const timeoutMs = Math.max(1000, Math.min(10_000, params.timeoutMs ?? DEFAULT_TIMEOUT_MS));

  let currentUrl = params.url;
  if (!isSafeOfficialMonitorUrl(currentUrl)) {
    return {
      ok: false,
      status: 0,
      notModified: false,
      etag: params.etag || '',
      lastModified: params.lastModified || '',
      contentFingerprint: '',
      finalUrl: currentUrl,
      error: 'Blocked unsafe or non-HTTPS source URL.',
    };
  }

  for (let hop = 0; hop <= MAX_REDIRECT_HOPS; hop++) {
    const headers: Record<string, string> = {
      'User-Agent': 'YourMarketGateway-EvidenceMonitor/1.0 (+https://yourmarketgateway.com)',
      Accept: 'text/html,application/xhtml+xml,application/json,text/plain;q=0.9,*/*;q=0.5',
    };
    if (params.etag) headers['If-None-Match'] = params.etag;
    if (params.lastModified) headers['If-Modified-Since'] = params.lastModified;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    let res: Response;
    try {
      res = await fetchFn(currentUrl, {
        method: 'GET',
        headers,
        redirect: 'manual',
        signal: controller.signal,
      });
    } catch (err: any) {
      clearTimeout(timer);
      return {
        ok: false,
        status: 0,
        notModified: false,
        etag: params.etag || '',
        lastModified: params.lastModified || '',
        contentFingerprint: '',
        finalUrl: currentUrl,
        error: err?.name === 'AbortError' ? `Request timed out after ${timeoutMs}ms.` : String(err?.message || 'Network error'),
      };
    } finally {
      clearTimeout(timer);
    }

    // Handle redirects explicitly with SSRF validation on every hop
    if ([301, 302, 303, 307, 308].includes(res.status)) {
      const location = res.headers.get('location');
      if (!location) {
        return {
          ok: false,
          status: res.status,
          notModified: false,
          etag: params.etag || '',
          lastModified: params.lastModified || '',
          contentFingerprint: '',
          finalUrl: currentUrl,
          error: `Redirect (${res.status}) missing Location header.`,
        };
      }
      let nextUrl: string;
      try {
        nextUrl = new URL(location, currentUrl).toString();
      } catch {
        return {
          ok: false,
          status: res.status,
          notModified: false,
          etag: params.etag || '',
          lastModified: params.lastModified || '',
          contentFingerprint: '',
          finalUrl: currentUrl,
          error: 'Malformed redirect target.',
        };
      }
      if (!isSafeOfficialMonitorUrl(nextUrl)) {
        return {
          ok: false,
          status: res.status,
          notModified: false,
          etag: params.etag || '',
          lastModified: params.lastModified || '',
          contentFingerprint: '',
          finalUrl: nextUrl,
          error: 'Blocked unsafe redirect target (SSRF protection).',
        };
      }
      if (hop === MAX_REDIRECT_HOPS) {
        return {
          ok: false,
          status: res.status,
          notModified: false,
          etag: params.etag || '',
          lastModified: params.lastModified || '',
          contentFingerprint: '',
          finalUrl: nextUrl,
          error: `Exceeded maximum redirect limit (${MAX_REDIRECT_HOPS}).`,
        };
      }
      currentUrl = nextUrl;
      continue;
    }

    if (res.status === 304) {
      return {
        ok: true,
        status: 304,
        notModified: true,
        etag: res.headers.get('etag') || params.etag || '',
        lastModified: res.headers.get('last-modified') || params.lastModified || '',
        contentFingerprint: '',
        finalUrl: currentUrl,
      };
    }

    if (res.status < 200 || res.status >= 300) {
      // Respect access restrictions (401/403/429/5xx) — never attempt bypass
      return {
        ok: false,
        status: res.status,
        notModified: false,
        etag: params.etag || '',
        lastModified: params.lastModified || '',
        contentFingerprint: '',
        finalUrl: currentUrl,
        error: `HTTP ${res.status} — source unavailable or access-restricted (respecting access controls).`,
      };
    }

    // Read up to MAX_BODY_BYTES safely
    let rawText = '';
    try {
      const text = await res.text();
      rawText = text.slice(0, MAX_BODY_BYTES);
    } catch {
      rawText = '';
    }

    const normalized = stripVolatileHtmlForFingerprint(rawText);
    const fingerprint = await sha256Hex(normalized);

    return {
      ok: true,
      status: res.status,
      notModified: false,
      etag: res.headers.get('etag') || '',
      lastModified: res.headers.get('last-modified') || '',
      contentFingerprint: fingerprint,
      finalUrl: currentUrl,
    };
  }

  return {
    ok: false,
    status: 0,
    notModified: false,
    etag: params.etag || '',
    lastModified: params.lastModified || '',
    contentFingerprint: '',
    finalUrl: currentUrl,
    error: 'Redirect loop terminated.',
  };
}

function computeBackoffIso(consecutiveFailures: number, nowMs: number): string {
  const hours =
    consecutiveFailures <= 1
      ? 12
      : consecutiveFailures === 2
        ? 24
        : consecutiveFailures === 3
          ? 72
          : 168;
  return new Date(nowMs + hours * 3_600_000).toISOString();
}

export interface MonitoringRunOptions {
  triggerType?: 'scheduled' | 'manual';
  batchSize?: number;
  timeoutMs?: number;
  skipNetworkFetch?: boolean;
  enforceDailyCadence?: boolean;
  nowDate?: string;
  fetchImpl?: MonitorFetchLike;
}

export interface MonitoringRunSummary {
  runId: number;
  skipped: boolean;
  skipReason?: string;
  triggerType: 'scheduled' | 'manual';
  batchLimit: number;
  sourcesDue: number;
  sourcesChecked: number;
  sourcesDeduplicated: number;
  potentialChangesDetected: number;
  sourcesUnavailable: number;
  tasksCreated: number;
  checkedUrls: string[];
}

/**
 * Daily lightweight evidence freshness & official source monitor.
 * - Enforces once-per-24h cadence when invoked by the 6-hour Cloudflare Cron trigger.
 * - Deduplicates source URLs across multiple evidence records.
 * - Prioritises regulatory licences, restricted jurisdictions, and active affiliate brokers.
 * - NEVER mutates authoritative evidence_records, verification dates, eligibility, or affiliate links.
 */
export async function runEvidenceFreshnessMonitoring(
  db: YmgAsyncDb,
  options: MonitoringRunOptions = {}
): Promise<MonitoringRunSummary> {
  const triggerType = options.triggerType || 'manual';
  const batchLimit = Math.max(1, Math.min(MAX_BATCH_SIZE_CAP, Math.trunc(options.batchSize ?? DEFAULT_BATCH_SIZE)));
  const now = new Date();
  const nowIso = now.toISOString();
  const today = options.nowDate || nowIso.slice(0, 10);

  if (!(await hasPhase4B7Tables(db))) {
    return {
      runId: 0,
      skipped: true,
      skipReason: 'Phase 4B.7 governance tables not yet migrated.',
      triggerType,
      batchLimit,
      sourcesDue: 0,
      sourcesChecked: 0,
      sourcesDeduplicated: 0,
      potentialChangesDetected: 0,
      sourcesUnavailable: 0,
      tasksCreated: 0,
      checkedUrls: [],
    };
  }

  // Enforce daily cadence for scheduled cron calls (never runs more than once per 23.5h unless manual)
  if (triggerType === 'scheduled' && options.enforceDailyCadence !== false) {
    const lastCompleted = await db.get<{ started_at: string }>(
      `SELECT started_at FROM source_monitor_runs
       WHERE trigger_type = 'scheduled' AND status = 'completed'
       ORDER BY id DESC LIMIT 1`
    );
    if (lastCompleted?.started_at) {
      const elapsedMs = now.getTime() - Date.parse(lastCompleted.started_at);
      if (Number.isFinite(elapsedMs) && elapsedMs < 23.5 * 3_600_000) {
        const skippedRun = await db.run(
          `INSERT INTO source_monitor_runs (trigger_type, status, batch_limit, started_at, completed_at, summary_json)
           VALUES ('scheduled', 'skipped', ?, ?, ?, ?)`,
          batchLimit,
          nowIso,
          nowIso,
          JSON.stringify({ reason: 'Daily monitoring window already completed within last 24 hours.' })
        );
        return {
          runId: skippedRun.lastInsertRowid,
          skipped: true,
          skipReason: 'Daily monitoring already ran within the last 24 hours.',
          triggerType,
          batchLimit,
          sourcesDue: 0,
          sourcesChecked: 0,
          sourcesDeduplicated: 0,
          potentialChangesDetected: 0,
          sourcesUnavailable: 0,
          tasksCreated: 0,
          checkedUrls: [],
        };
      }
    }
  }

  const runInsert = await db.run(
    `INSERT INTO source_monitor_runs (trigger_type, status, batch_limit, started_at)
     VALUES (?, 'running', ?, ?)`,
    triggerType,
    batchLimit,
    nowIso
  );
  const runId = runInsert.lastInsertRowid;

  try {
    const policies = await loadReviewPoliciesMap(db);

    const [activeAffiliateBrokerRows, evidenceRows, monitorStates] = await Promise.all([
      db.all<{ broker_id: number }>(
        `SELECT DISTINCT broker_id FROM referral_links WHERE link_enabled = 1
         UNION
         SELECT DISTINCT broker_id FROM broker_partnerships WHERE lifecycle_state IN ('partnership_active','partnership_approved')`
      ),
      db.all<{
        id: number;
        entity_type: string;
        broker_id: number | null;
        jurisdiction_id: number | null;
        source_url: string;
        source_organisation: string;
        verified_fact: string;
        verification_date: string;
        evidence_status: string;
      }>(
        `SELECT id, entity_type, broker_id, jurisdiction_id, source_url, source_organisation,
                verified_fact, verification_date, evidence_status
         FROM evidence_records
         ORDER BY verification_date ASC, id ASC`
      ),
      db.all<{
        source_url: string;
        last_checked_at: string | null;
        next_check_after: string | null;
        etag: string;
        last_modified: string;
        content_fingerprint: string;
        source_health: string;
        consecutive_failures: number;
      }>('SELECT * FROM source_monitor_state'),
    ]);

    const activeAffiliateSet = new Set(activeAffiliateBrokerRows.map((r) => Number(r.broker_id)));
    const stateByUrl = new Map(monitorStates.map((s) => [s.source_url, s]));

    interface CandidateSource {
      canonicalUrl: string;
      priorityRank: number;
      isOverdue: boolean;
      isApproaching: boolean;
      primaryRecord: (typeof evidenceRows)[number];
      categoryKey: string;
      nextReviewDate: string | null;
      linkedRecordIds: number[];
    }

    const dedupMap = new Map<string, CandidateSource>();
    let totalDueReferences = 0;
    let tasksCreated = 0;

    for (const ev of evidenceRows) {
      const isActiveAffiliate = ev.broker_id != null && activeAffiliateSet.has(ev.broker_id);
      const categoryKey = classifyEvidenceCategory({
        entityType: ev.entity_type,
        verifiedFact: ev.verified_fact,
        isActiveAffiliate,
      });
      const policy = policies[categoryKey];
      const freshness = calculateEvidenceFreshness({
        lastVerifiedAt: ev.verification_date,
        reviewIntervalDays: policy.review_interval_days,
        approachingWindowDays: policy.approaching_window_days,
        nowDate: today,
      });

      if (freshness.freshnessStatus === 'current') continue;
      totalDueReferences++;

      // Create deduplicated freshness review task for overdue or approaching evidence (never mutates evidence_records!)
      const dedupeKey = `freshness:evidence:${ev.id}:${freshness.freshnessStatus}`;
      const existingTask = await db.get<{ id: number }>(
        `SELECT id FROM evidence_review_tasks
         WHERE dedupe_key = ? AND workflow_status IN ('research_required','in_progress','awaiting_owner_approval')`,
        dedupeKey
      );
      if (!existingTask) {
        const priority: ReviewTaskPriority =
          freshness.freshnessStatus === 'review_overdue' && policy.priority_rank <= 25
            ? 'high'
            : freshness.freshnessStatus === 'review_overdue'
              ? 'medium'
              : 'low';
        await db.run(
          `INSERT OR IGNORE INTO evidence_review_tasks (
             dedupe_key, task_origin, event_type, priority, workflow_status,
             broker_id, jurisdiction_id, evidence_record_id, category_key,
             source_url, title, summary, recommended_action, due_date, created_by
           ) VALUES (?, 'scheduled_freshness', ?, ?, 'research_required', ?, ?, ?, ?, ?, ?, ?, ?, ?, 'system:freshness-monitor')`,
          dedupeKey,
          freshness.freshnessStatus === 'review_overdue' ? 'evidence_overdue' : 'evidence_approaching',
          priority,
          ev.broker_id,
          ev.jurisdiction_id,
          ev.id,
          categoryKey,
          ev.source_url,
          `${freshness.freshnessStatus === 'review_overdue' ? 'Overdue' : 'Approaching'} review: ${ev.source_organisation}`,
          `${ev.verified_fact.slice(0, 220)} (Last verified: ${ev.verification_date}; review due: ${freshness.nextReviewDate || 'unknown'}).`,
          'Inspect official source and submit a granular research or revalidation proposal for owner approval.',
          freshness.nextReviewDate || today
        );
        tasksCreated++;
      }

      // Deduplicate official source URLs for lightweight HTTP monitoring
      const canonical = normalizeCanonicalMonitorUrl(ev.source_url);
      if (!canonical) continue;

      const existingState = stateByUrl.get(canonical);
      if (existingState?.next_check_after && nowIso < existingState.next_check_after) {
        // Respect retry backoff or cooldown
        continue;
      }

      const prev = dedupMap.get(canonical);
      const effectiveRank = policy.priority_rank - (freshness.freshnessStatus === 'review_overdue' ? 5 : 0);
      if (!prev) {
        dedupMap.set(canonical, {
          canonicalUrl: canonical,
          priorityRank: effectiveRank,
          isOverdue: freshness.freshnessStatus === 'review_overdue',
          isApproaching: freshness.freshnessStatus === 'review_approaching',
          primaryRecord: ev,
          categoryKey,
          nextReviewDate: freshness.nextReviewDate,
          linkedRecordIds: [ev.id],
        });
      } else {
        prev.linkedRecordIds.push(ev.id);
        if (effectiveRank < prev.priorityRank) {
          prev.priorityRank = effectiveRank;
          prev.primaryRecord = ev;
          prev.categoryKey = categoryKey;
          prev.nextReviewDate = freshness.nextReviewDate;
        }
        prev.isOverdue = prev.isOverdue || freshness.freshnessStatus === 'review_overdue';
      }
    }

    const uniqueCandidates = Array.from(dedupMap.values()).sort((a, b) => {
      if (a.priorityRank !== b.priorityRank) return a.priorityRank - b.priorityRank;
      return a.canonicalUrl.localeCompare(b.canonicalUrl);
    });

    const sourcesDeduplicated = Math.max(0, totalDueReferences - uniqueCandidates.length);
    const batch = uniqueCandidates.slice(0, batchLimit);

    let sourcesChecked = 0;
    let potentialChangesDetected = 0;
    let sourcesUnavailable = 0;
    const checkedUrls: string[] = [];

    if (!options.skipNetworkFetch) {
      for (const item of batch) {
        const prevState = stateByUrl.get(item.canonicalUrl);
        const fetchRes = await fetchOfficialSourceSafely({
          url: item.canonicalUrl,
          etag: prevState?.etag || '',
          lastModified: prevState?.last_modified || '',
          timeoutMs: options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
          fetchImpl: options.fetchImpl,
        });

        sourcesChecked++;
        checkedUrls.push(item.canonicalUrl);

        if (!fetchRes.ok) {
          sourcesUnavailable++;
          const nextFailures = (prevState?.consecutive_failures ?? 0) + 1;
          const nextCheckAfter = computeBackoffIso(nextFailures, now.getTime());
          await db.run(
            `INSERT INTO source_monitor_state (
               source_url, last_checked_at, next_check_after, last_http_status,
               etag, last_modified, content_fingerprint, source_health,
               consecutive_failures, last_error, updated_at
             ) VALUES (?, ?, ?, ?, ?, ?, ?, 'source_unavailable', ?, ?, datetime('now'))
             ON CONFLICT(source_url) DO UPDATE SET
               last_checked_at = excluded.last_checked_at,
               next_check_after = excluded.next_check_after,
               last_http_status = excluded.last_http_status,
               source_health = 'source_unavailable',
               consecutive_failures = excluded.consecutive_failures,
               last_error = excluded.last_error,
               updated_at = datetime('now')`,
            item.canonicalUrl,
            nowIso,
            nextCheckAfter,
            fetchRes.status || null,
            prevState?.etag || '',
            prevState?.last_modified || '',
            prevState?.content_fingerprint || '',
            nextFailures,
            fetchRes.error || 'Source unavailable'
          );

          const unavailKey = `source_unavailable:${item.canonicalUrl}`;
          const existsUnavail = await db.get<{ id: number }>(
            `SELECT id FROM evidence_review_tasks
             WHERE dedupe_key = ? AND workflow_status IN ('research_required','in_progress','awaiting_owner_approval')`,
            unavailKey
          );
          if (!existsUnavail) {
            await db.run(
              `INSERT OR IGNORE INTO evidence_review_tasks (
                 dedupe_key, task_origin, event_type, priority, workflow_status,
                 broker_id, jurisdiction_id, evidence_record_id, category_key,
                 source_url, title, summary, recommended_action, due_date, created_by
               ) VALUES (?, 'source_change', 'source_unavailable', 'medium', 'research_required', ?, ?, ?, ?, ?, ?, ?, ?, ?, 'system:freshness-monitor')`,
              unavailKey,
              item.primaryRecord.broker_id,
              item.primaryRecord.jurisdiction_id,
              item.primaryRecord.id,
              item.categoryKey,
              item.canonicalUrl,
              `Source unavailable: ${item.primaryRecord.source_organisation}`,
              `Official source ${item.canonicalUrl} returned an error (${fetchRes.error || fetchRes.status}). Retry backed off until ${nextCheckAfter.slice(0, 16)} UTC. Manual verification required.`,
              'Verify manually via browser or locate updated official register URL; never rely on automated bypass.',
              today
            );
            tasksCreated++;
          }
          continue;
        }

        // Determine if content fingerprint changed compared to previous baseline
        const hadBaseline = Boolean(prevState?.content_fingerprint);
        const fingerprintChanged =
          !fetchRes.notModified &&
          hadBaseline &&
          Boolean(fetchRes.contentFingerprint) &&
          fetchRes.contentFingerprint !== prevState!.content_fingerprint;

        const storedFingerprint = fetchRes.notModified
          ? prevState?.content_fingerprint || ''
          : fetchRes.contentFingerprint;
        const nextHealth = fingerprintChanged ? 'potential_change_detected' : 'healthy';
        // Normal cooldown: 23 hours before next scheduled check of same URL
        const nextCheckAfter = new Date(now.getTime() + 23 * 3_600_000).toISOString();

        await db.run(
          `INSERT INTO source_monitor_state (
             source_url, last_checked_at, next_check_after, last_http_status,
             etag, last_modified, content_fingerprint, source_health,
             consecutive_failures, last_error, change_detected_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, '', ?, datetime('now'))
           ON CONFLICT(source_url) DO UPDATE SET
             last_checked_at = excluded.last_checked_at,
             next_check_after = excluded.next_check_after,
             last_http_status = excluded.last_http_status,
             etag = excluded.etag,
             last_modified = excluded.last_modified,
             content_fingerprint = excluded.content_fingerprint,
             source_health = excluded.source_health,
             consecutive_failures = 0,
             last_error = '',
             change_detected_at = COALESCE(excluded.change_detected_at, source_monitor_state.change_detected_at),
             updated_at = datetime('now')`,
          item.canonicalUrl,
          nowIso,
          nextCheckAfter,
          fetchRes.status,
          fetchRes.etag,
          fetchRes.lastModified,
          storedFingerprint,
          nextHealth,
          fingerprintChanged ? nowIso : null
        );

        if (fingerprintChanged) {
          potentialChangesDetected++;
          const changeKey = `source_change:${item.canonicalUrl}:${storedFingerprint.slice(0, 16)}`;
          const existsChange = await db.get<{ id: number }>(
            `SELECT id FROM evidence_review_tasks
             WHERE dedupe_key = ? AND workflow_status IN ('research_required','in_progress','awaiting_owner_approval')`,
            changeKey
          );
          if (!existsChange) {
            await db.run(
              `INSERT OR IGNORE INTO evidence_review_tasks (
                 dedupe_key, task_origin, event_type, priority, workflow_status,
                 broker_id, jurisdiction_id, evidence_record_id, category_key,
                 source_url, title, summary, recommended_action, due_date, created_by
               ) VALUES (?, 'source_change', 'official_source_material_change', 'high', 'research_required', ?, ?, ?, ?, ?, ?, ?, ?, ?, 'system:freshness-monitor')`,
              changeKey,
              item.primaryRecord.broker_id,
              item.primaryRecord.jurisdiction_id,
              item.primaryRecord.id,
              item.categoryKey,
              item.canonicalUrl,
              `Potential official source change: ${item.primaryRecord.source_organisation}`,
              `Content fingerprint changed on ${item.canonicalUrl} (affecting ${item.linkedRecordIds.length} evidence record(s)). Manual verification and owner-approved research proposal required; no production records were altered.`,
              'Review official page, verify whether regulatory or eligibility facts changed, and create a granular research proposal.',
              today
            );
            tasksCreated++;
          }
        }
      }
    }

    const summaryPayload = {
      sourcesDue: uniqueCandidates.length,
      sourcesChecked,
      sourcesDeduplicated,
      potentialChangesDetected,
      sourcesUnavailable,
      tasksCreated,
      checkedUrls,
    };

    await db.run(
      `UPDATE source_monitor_runs
       SET status = 'completed',
           sources_due = ?,
           sources_checked = ?,
           sources_deduplicated = ?,
           potential_changes_detected = ?,
           sources_unavailable = ?,
           tasks_created = ?,
           completed_at = ?,
           summary_json = ?
       WHERE id = ?`,
      uniqueCandidates.length,
      sourcesChecked,
      sourcesDeduplicated,
      potentialChangesDetected,
      sourcesUnavailable,
      tasksCreated,
      new Date().toISOString(),
      JSON.stringify(summaryPayload),
      runId
    );

    return {
      runId,
      skipped: false,
      triggerType,
      batchLimit,
      sourcesDue: uniqueCandidates.length,
      sourcesChecked,
      sourcesDeduplicated,
      potentialChangesDetected,
      sourcesUnavailable,
      tasksCreated,
      checkedUrls,
    };
  } catch (err: any) {
    await db.run(
      `UPDATE source_monitor_runs
       SET status = 'failed', completed_at = ?, summary_json = ?
       WHERE id = ?`,
      new Date().toISOString(),
      JSON.stringify({ error: String(err?.message || 'Monitoring failed') }),
      runId
    );
    throw err;
  }
}
