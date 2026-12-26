import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import Database from 'better-sqlite3';
import { createApp } from '../server.ts';
import worker from '../worker/index.ts';
import { createD1Adapter, type D1Database, type D1PreparedStatement, type WorkerEnv } from '../worker/db.ts';
import { createSqliteAsyncAdapter } from '../server/db/asyncAdapter.ts';
import { runEvidenceFreshnessMonitoring } from '../shared/governance/monitoring.ts';
import { getEnhancedEvidenceQueue } from '../shared/governance/evidenceQueue.ts';

function createMockD1(sqlite: Database.Database): D1Database {
  function makeStmt(query: string, boundParams: unknown[] = []): D1PreparedStatement {
    return {
      bind(...values: unknown[]) {
        for (const v of values) {
          if (v === undefined) throw new TypeError('D1_TYPE_ERROR: undefined');
        }
        return makeStmt(query, values);
      },
      async first<T = Record<string, unknown>>(colName?: string): Promise<T | null> {
        const row = sqlite.prepare(query).get(...boundParams) as Record<string, unknown> | undefined;
        if (!row) return null;
        if (colName) return (row[colName] as T) ?? null;
        return row as T;
      },
      async all<T = Record<string, unknown>>() {
        const results = sqlite.prepare(query).all(...boundParams) as T[];
        return { results, success: true };
      },
      async run() {
        const info = sqlite.prepare(query).run(...boundParams);
        return {
          success: true,
          meta: { changes: info.changes, last_row_id: Number(info.lastInsertRowid) },
        };
      },
    };
  }
  return {
    prepare: (q: string) => makeStmt(q),
    async batch<T = unknown>(stmts: D1PreparedStatement[]): Promise<T[]> {
      const out: T[] = [];
      for (const s of stmts) out.push((await s.run()) as T);
      return out;
    },
  };
}

function createCleanMonitoringDb(): {
  db: Database.Database;
  brokerId: number;
  jurisdictionId: number;
} {
  const { db } = createApp(':memory:');
  db.prepare('DELETE FROM evidence_review_tasks').run();
  db.prepare('DELETE FROM source_monitor_state').run();
  db.prepare('DELETE FROM source_monitor_runs').run();
  db.prepare('DELETE FROM evidence_records').run();
  const broker = db.prepare('SELECT id FROM brokers LIMIT 1').get() as { id: number };
  const jur = db.prepare('SELECT id FROM jurisdictions LIMIT 1').get() as { id: number };
  return { db, brokerId: broker.id, jurisdictionId: jur.id };
}

function insertEvidence(
  db: Database.Database,
  params: {
    entityType: string;
    brokerId: number;
    jurisdictionId: number;
    sourceUrl: string;
    sourceOrg?: string;
    verifiedFact?: string;
    verificationDate: string;
  }
): number {
  return Number(
    db
      .prepare(
        `INSERT INTO evidence_records (
           entity_type, broker_id, jurisdiction_id, source_url, source_organisation,
           verified_fact, verification_date, evidence_status
         ) VALUES (?, ?, ?, ?, ?, ?, ?, 'verified')`
      )
      .run(
        params.entityType,
        params.brokerId,
        params.jurisdictionId,
        params.sourceUrl,
        params.sourceOrg || 'Official Register',
        params.verifiedFact || 'Verified regulatory fact',
        params.verificationDate
      ).lastInsertRowid
  );
}

function addHoursIso(baseIso: string, hours: number): string {
  return new Date(Date.parse(baseIso) + hours * 3_600_000).toISOString();
}

function addDaysIso(baseIso: string, days: number): string {
  return addHoursIso(baseIso, days * 24);
}

test('4B7.1-1. Current evidence records are eligible for manual initial baseline capture without false alerts or formal freshness tasks', async () => {
  const { db, brokerId, jurisdictionId } = createCleanMonitoringDb();
  try {
    // All 16 records verified 2 days ago (100% 'current' across high, medium, and lower risk categories)
    for (let i = 1; i <= 16; i++) {
      const entityType = i <= 6 ? 'broker_licence' : i <= 11 ? 'commission_schedule' : 'corporate_info';
      insertEvidence(db, {
        entityType,
        brokerId,
        jurisdictionId,
        sourceUrl: `https://official-current.example/source-${String(i).padStart(2, '0')}`,
        sourceOrg: `Authority ${i}`,
        verifiedFact: `Current verified fact #${i}`,
        verificationDate: '2026-04-18',
      });
    }

    const asyncDb = createSqliteAsyncAdapter(db);
    const mockFetch: typeof fetch = async (input) =>
      new Response(`<html><body><main>Stable content for ${String(input)}</main></body></html>`, {
        status: 200,
        headers: { ETag: `"etag-${String(input)}"` },
      });

    const run1 = await runEvidenceFreshnessMonitoring(asyncDb, {
      triggerType: 'manual',
      batchSize: 12,
      nowDate: '2026-04-20',
      nowIso: '2026-04-20T09:00:00.000Z',
      fetchImpl: mockFetch,
    });

    assert.equal(run1.skipped, false);
    assert.equal(run1.totalMonitorableSources, 16);
    assert.equal(run1.sourcesDue, 16);
    assert.equal(run1.sourcesChecked, 12);
    assert.equal(run1.baselinesCreatedInRun, 12);
    assert.equal(run1.baselinesEstablished, 12);
    assert.equal(run1.sourcesAwaitingBaseline, 4);
    assert.equal(run1.potentialChangesDetected, 0, 'Initial baseline capture must never trigger false-positive change alerts');
    assert.equal(run1.tasksCreated, 0, 'Current evidence records must not generate premature formal freshness tasks');

    const taskCount = (db.prepare('SELECT COUNT(*) as c FROM evidence_review_tasks').get() as { c: number }).c;
    assert.equal(taskCount, 0);

    // High-risk sources (01..06) must be prioritised first for initial baseline capture
    for (let i = 1; i <= 6; i++) {
      assert.ok(
        run1.checkedUrls.includes(`https://official-current.example/source-${String(i).padStart(2, '0')}`),
        `Expected high-risk source ${i} to be baselined in Run 1`
      );
    }

    // Monitoring coverage API accurately reflects unique sources, established baselines, awaiting baselines, and latest run
    const queue = await getEnhancedEvidenceQueue(asyncDb, { nowDate: '2026-04-20' });
    assert.equal(queue.monitoringCoverage.totalMonitorableSources, 16);
    assert.equal(queue.monitoringCoverage.baselinesEstablished, 12);
    assert.equal(queue.monitoringCoverage.sourcesAwaitingBaseline, 4);
    assert.equal(queue.monitoringCoverage.sourcesHealthy, 12);
    assert.equal(queue.monitoringCoverage.latestRun?.sourcesChecked, 12);
    assert.equal(queue.monitoringCoverage.latestRun?.baselinesCreatedInRun, 12);
  } finally {
    db.close();
  }
});

test('4B7.1-2. Scheduled initial baseline capture obeys 23.5h daily cadence gate and preserves latest completed run metrics', async () => {
  const { db, brokerId, jurisdictionId } = createCleanMonitoringDb();
  try {
    for (let i = 1; i <= 10; i++) {
      insertEvidence(db, {
        entityType: 'broker_licence',
        brokerId,
        jurisdictionId,
        sourceUrl: `https://scheduled-baseline.example/doc-${i}`,
        verificationDate: '2026-04-19',
      });
    }

    const asyncDb = createSqliteAsyncAdapter(db);
    let fetchCount = 0;
    const mockFetch: typeof fetch = async (input) => {
      fetchCount++;
      return new Response(`<html><body>Page ${String(input)}</body></html>`, { status: 200 });
    };

    // Day 1 scheduled run captures all 10 initial baselines
    const sched1 = await runEvidenceFreshnessMonitoring(asyncDb, {
      triggerType: 'scheduled',
      enforceDailyCadence: true,
      batchSize: 12,
      nowDate: '2026-04-20',
      nowIso: '2026-04-20T06:00:00.000Z',
      fetchImpl: mockFetch,
    });
    assert.equal(sched1.skipped, false);
    assert.equal(sched1.sourcesChecked, 10);
    assert.equal(sched1.baselinesCreatedInRun, 10);
    assert.equal(sched1.sourcesAwaitingBaseline, 0);
    assert.equal(fetchCount, 10);

    // 6 hours later (simulating 6h Cloudflare cron): must skip cleanly with zero HTTP requests
    const sched2 = await runEvidenceFreshnessMonitoring(asyncDb, {
      triggerType: 'scheduled',
      enforceDailyCadence: true,
      batchSize: 12,
      nowDate: '2026-04-20',
      nowIso: '2026-04-20T12:00:00.000Z',
      fetchImpl: mockFetch,
    });
    assert.equal(sched2.skipped, true);
    assert.equal(sched2.sourcesChecked, 0);
    assert.equal(fetchCount, 10);

    // Queue coverage latestRun still reports the completed run (10 checked), not the skipped cron check!
    const queueAfterSkip = await getEnhancedEvidenceQueue(asyncDb, { nowDate: '2026-04-20' });
    assert.equal(queueAfterSkip.monitoringCoverage.latestRun?.status, 'completed');
    assert.equal(queueAfterSkip.monitoringCoverage.latestRun?.sourcesChecked, 10);

    // 24 hours later (Day 2): daily cadence gate opens and checks execute normally
    const sched3 = await runEvidenceFreshnessMonitoring(asyncDb, {
      triggerType: 'scheduled',
      enforceDailyCadence: true,
      batchSize: 12,
      nowDate: '2026-04-21',
      nowIso: '2026-04-21T06:00:00.000Z',
      fetchImpl: mockFetch,
    });
    assert.equal(sched3.skipped, false);
    assert.equal(sched3.sourcesChecked, 10);
    assert.equal(fetchCount, 20);
  } finally {
    db.close();
  }
});

test('4B7.1-3. Mid-cycle source change detection works BEFORE formal revalidation deadlines without altering authoritative records', async () => {
  const { db, brokerId, jurisdictionId } = createCleanMonitoringDb();
  try {
    const url = 'https://register.fca-midcycle.example/firm/590299';
    const evId = insertEvidence(db, {
      entityType: 'broker_licence',
      brokerId,
      jurisdictionId,
      sourceUrl: url,
      sourceOrg: 'FCA Register',
      verifiedFact: 'Firm authorised with standard permissions',
      verificationDate: '2026-04-18', // 30-day formal review not due until 2026-05-18!
    });

    const asyncDb = createSqliteAsyncAdapter(db);
    let pageBody = '<html><body><h1>Firm 590299</h1><p>Status: Authorised</p></body></html>';
    const mockFetch: typeof fetch = async () => new Response(pageBody, { status: 200 });

    // Day 1 (2026-04-20): initial baseline capture
    const day1 = await runEvidenceFreshnessMonitoring(asyncDb, {
      triggerType: 'scheduled',
      enforceDailyCadence: true,
      nowDate: '2026-04-20',
      nowIso: '2026-04-20T06:00:00.000Z',
      fetchImpl: mockFetch,
    });
    assert.equal(day1.baselinesCreatedInRun, 1);
    assert.equal(day1.potentialChangesDetected, 0);
    assert.equal(day1.tasksCreated, 0);

    // Day 8 (2026-04-27 — still 21 days BEFORE formal revalidation deadline 2026-05-18!): page changes
    pageBody = '<html><body><h1>Firm 590299</h1><p>Status: Restrictions Imposed by Regulator</p></body></html>';
    const day8 = await runEvidenceFreshnessMonitoring(asyncDb, {
      triggerType: 'scheduled',
      enforceDailyCadence: true,
      nowDate: '2026-04-27',
      nowIso: '2026-04-27T06:00:00.000Z',
      fetchImpl: mockFetch,
    });
    assert.equal(day8.potentialChangesDetected, 1);
    assert.equal(day8.tasksCreated, 1);

    // Verify source_change task created, zero formal freshness tasks created
    const tasks = db.prepare('SELECT task_origin, event_type, evidence_record_id FROM evidence_review_tasks').all() as Array<{
      task_origin: string;
      event_type: string;
      evidence_record_id: number;
    }>;
    assert.equal(tasks.length, 1);
    assert.equal(tasks[0].task_origin, 'source_change');
    assert.equal(tasks[0].event_type, 'official_source_material_change');
    assert.equal(tasks[0].evidence_record_id, evId);

    // Authoritative evidence record remains 100% untouched
    const evRow = db
      .prepare('SELECT verified_fact, verification_date, evidence_status FROM evidence_records WHERE id = ?')
      .get(evId) as { verified_fact: string; verification_date: string; evidence_status: string };
    assert.equal(evRow.verified_fact, 'Firm authorised with standard permissions');
    assert.equal(evRow.verification_date, '2026-04-18');
    assert.equal(evRow.evidence_status, 'verified');
  } finally {
    db.close();
  }
});

test('4B7.1-4. Multi-day fair rotation across 26 unique sources (batchSize: 12) baselines and rotates every URL with zero starvation', async () => {
  const { db, brokerId, jurisdictionId } = createCleanMonitoringDb();
  try {
    const allUrls: string[] = [];
    for (let i = 1; i <= 26; i++) {
      const entityType = i <= 10 ? 'broker_licence' : i <= 18 ? 'commission_schedule' : 'corporate_info';
      const url = `https://rotation-26.example/item-${String(i).padStart(2, '0')}`;
      allUrls.push(url);
      insertEvidence(db, {
        entityType,
        brokerId,
        jurisdictionId,
        sourceUrl: url,
        verificationDate: '2026-04-19',
      });
    }

    const asyncDb = createSqliteAsyncAdapter(db);
    const mockFetch: typeof fetch = async (input) =>
      new Response(`<html><body>Stable ${String(input)}</body></html>`, { status: 200 });

    const seenByDay: string[][] = [];
    const baseIso = '2026-04-20T06:00:00.000Z';

    for (let day = 0; day < 4; day++) {
      const iso = addDaysIso(baseIso, day);
      const summary = await runEvidenceFreshnessMonitoring(asyncDb, {
        triggerType: 'scheduled',
        enforceDailyCadence: true,
        batchSize: 12,
        nowDate: iso.slice(0, 10),
        nowIso: iso,
        fetchImpl: mockFetch,
      });
      assert.equal(summary.skipped, false);
      assert.equal(summary.sourcesChecked, 12);
      seenByDay.push(summary.checkedUrls);
    }

    // Day 1 and Day 2 must check completely disjoint sets (first 24 baselines)
    const day1Set = new Set(seenByDay[0]);
    const day2Overlap = seenByDay[1].filter((u) => day1Set.has(u));
    assert.equal(day2Overlap.length, 0, 'Day 2 must prioritise remaining unbaselined sources rather than re-checking Day 1');

    // Across Days 1..3, ALL 26 unique URLs must have received baselines (zero starvation of 13th..26th sources!)
    const first3DaysSet = new Set([...seenByDay[0], ...seenByDay[1], ...seenByDay[2]]);
    assert.equal(first3DaysSet.size, 26, 'All 26 sources must be baselined within 3 daily runs of batchSize=12');
    for (const url of allUrls) {
      assert.ok(first3DaysSet.has(url), `Source ${url} was starved during initial baseline capture`);
    }

    // Day 4 rotates onto ALL 8 older medium-risk sources (3/14 and 2/14 staleness) + top 4 high-risk sources
    const day3Set = new Set(seenByDay[2]);
    const day4Fresh = seenByDay[3].filter((u) => !day3Set.has(u));
    assert.equal(day4Fresh.length, 8, 'Day 4 must rotate all 8 older medium-risk sources before repeating Day 3 high-risk sources');
  } finally {
    db.close();
  }
});

test('4B7.1-5. Starvation prevention across risk tiers: High (~7d) > Medium (~14d) > Lower (~30d) while every tier rotates', async () => {
  const { db, brokerId, jurisdictionId } = createCleanMonitoringDb();
  try {
    const highUrls: string[] = [];
    const medUrls: string[] = [];
    const lowUrls: string[] = [];

    for (let i = 1; i <= 8; i++) {
      const u = `https://tiers.example/high-${i}`;
      highUrls.push(u);
      insertEvidence(db, {
        entityType: 'broker_licence', // high risk -> 7d target
        brokerId,
        jurisdictionId,
        sourceUrl: u,
        verificationDate: '2026-04-19',
      });
    }
    for (let i = 1; i <= 8; i++) {
      const u = `https://tiers.example/med-${i}`;
      medUrls.push(u);
      insertEvidence(db, {
        entityType: 'commission_schedule', // medium risk -> 14d target
        brokerId,
        jurisdictionId,
        sourceUrl: u,
        verificationDate: '2026-04-19',
      });
    }
    for (let i = 1; i <= 8; i++) {
      const u = `https://tiers.example/low-${i}`;
      lowUrls.push(u);
      insertEvidence(db, {
        entityType: 'corporate_info', // lower risk -> 30d target
        brokerId,
        jurisdictionId,
        sourceUrl: u,
        verificationDate: '2026-04-19',
      });
    }

    const asyncDb = createSqliteAsyncAdapter(db);
    const counts = new Map<string, number>();
    const mockFetch: typeof fetch = async (input) => {
      const u = String(input);
      counts.set(u, (counts.get(u) || 0) + 1);
      return new Response(`<html><body>${u}</body></html>`, { status: 200 });
    };

    const baseIso = '2026-04-20T06:00:00.000Z';
    // Simulate 35 consecutive daily runs with a tight batchSize=4 across 24 total sources
    for (let day = 0; day < 35; day++) {
      const iso = addDaysIso(baseIso, day);
      await runEvidenceFreshnessMonitoring(asyncDb, {
        triggerType: 'scheduled',
        enforceDailyCadence: true,
        batchSize: 4,
        nowDate: iso.slice(0, 10),
        nowIso: iso,
        fetchImpl: mockFetch,
      });
    }

    const avg = (urls: string[]) => urls.reduce((acc, u) => acc + (counts.get(u) || 0), 0) / urls.length;
    const min = (urls: string[]) => Math.min(...urls.map((u) => counts.get(u) || 0));

    const avgHigh = avg(highUrls);
    const avgMed = avg(medUrls);
    const avgLow = avg(lowUrls);

    assert.ok(min(highUrls) >= 6, `Every high-risk source must be checked frequently (min=${min(highUrls)})`);
    assert.ok(min(medUrls) >= 3, `Every medium-risk source must rotate without starvation (min=${min(medUrls)})`);
    assert.ok(min(lowUrls) >= 2, `Every lower-risk source must still rotate over 35 days (min=${min(lowUrls)})`);
    assert.ok(
      avgHigh > avgMed && avgMed > avgLow,
      `Expected risk-weighted cadence High (${avgHigh.toFixed(2)}) > Medium (${avgMed.toFixed(2)}) > Lower (${avgLow.toFixed(2)})`
    );
  } finally {
    db.close();
  }
});

test('4B7.1-6. Newly added lower-risk sources during ongoing monitoring do not indefinitely defer overdue high-risk sources', async () => {
  const { db, brokerId, jurisdictionId } = createCleanMonitoringDb();
  try {
    const highUrls: string[] = [];
    for (let i = 1; i <= 8; i++) {
      const u = `https://ongoing.example/high-${i}`;
      highUrls.push(u);
      insertEvidence(db, {
        entityType: 'broker_licence',
        brokerId,
        jurisdictionId,
        sourceUrl: u,
        verificationDate: '2026-04-01',
      });
    }

    const asyncDb = createSqliteAsyncAdapter(db);
    const mockFetch: typeof fetch = async (input) =>
      new Response(`<html><body>${String(input)}</body></html>`, { status: 200 });

    // Day 1: baseline all 8 high-risk sources
    const day1 = await runEvidenceFreshnessMonitoring(asyncDb, {
      triggerType: 'scheduled',
      enforceDailyCadence: true,
      batchSize: 12,
      nowDate: '2026-04-01',
      nowIso: '2026-04-01T06:00:00.000Z',
      fetchImpl: mockFetch,
    });
    assert.equal(day1.baselinesCreatedInRun, 8);

    // Day 9 (8 days later -> all 8 high-risk sources are overdue past their 7d target!):
    // Insert a sudden burst of 15 brand-new unbaselined lower-risk sources!
    const newLowUrls: string[] = [];
    for (let i = 1; i <= 15; i++) {
      const u = `https://ongoing.example/new-low-${String(i).padStart(2, '0')}`;
      newLowUrls.push(u);
      insertEvidence(db, {
        entityType: 'corporate_info',
        brokerId,
        jurisdictionId,
        sourceUrl: u,
        verificationDate: '2026-04-09',
      });
    }

    const day9 = await runEvidenceFreshnessMonitoring(asyncDb, {
      triggerType: 'scheduled',
      enforceDailyCadence: true,
      batchSize: 12,
      nowDate: '2026-04-09',
      nowIso: '2026-04-09T06:00:00.000Z',
      fetchImpl: mockFetch,
    });

    const highCheckedDay9 = day9.checkedUrls.filter((u) => highUrls.includes(u));
    const newLowCheckedDay9 = day9.checkedUrls.filter((u) => newLowUrls.includes(u));
    assert.equal(highCheckedDay9.length, 6, 'Up to 50% of slots (6/12) must be protected for overdue high-risk sources');
    assert.equal(newLowCheckedDay9.length, 6, 'Remaining 6/12 slots must establish initial baselines for newly added sources');

    // Day 10: remaining 2 overdue high-risk sources + 9 newly added lower-risk sources + 1 more slot
    const day10 = await runEvidenceFreshnessMonitoring(asyncDb, {
      triggerType: 'scheduled',
      enforceDailyCadence: true,
      batchSize: 12,
      nowDate: '2026-04-10',
      nowIso: '2026-04-10T06:00:00.000Z',
      fetchImpl: mockFetch,
    });
    const highCheckedByDay10 = new Set([...highCheckedDay9, ...day10.checkedUrls.filter((u) => highUrls.includes(u))]);
    assert.equal(highCheckedByDay10.size, 8, 'All 8 overdue high-risk sources must be rechecked without starvation');
    assert.equal(day10.sourcesAwaitingBaseline, 0, 'All 15 newly added sources must complete initial baseline capture by Day 10');
  } finally {
    db.close();
  }
});

test('4B7.1-7. Duplicate URL references across different risk categories preserve highest risk priority & all linked record IDs', async () => {
  const { db, brokerId, jurisdictionId } = createCleanMonitoringDb();
  try {
    // Insert lower-risk corporate_info FIRST, then high-risk broker_licence & medium-risk eligibility pointing to same canonical URL
    const lowId = insertEvidence(db, {
      entityType: 'corporate_info',
      brokerId,
      jurisdictionId,
      sourceUrl: 'https://shared-register.example/firm/999',
      sourceOrg: 'Corporate About',
      verifiedFact: 'Headquarters address verified',
      verificationDate: '2026-04-19',
    });
    const highId = insertEvidence(db, {
      entityType: 'broker_licence',
      brokerId,
      jurisdictionId,
      sourceUrl: 'https://shared-register.example/firm/999#licence-section',
      sourceOrg: 'Primary Regulator',
      verifiedFact: 'Active licence #999 verified',
      verificationDate: '2026-04-19',
    });
    const medId = insertEvidence(db, {
      entityType: 'jurisdiction_eligibility',
      brokerId,
      jurisdictionId,
      sourceUrl: 'https://shared-register.example/firm/999#eligibility',
      sourceOrg: 'Regional Notice',
      verifiedFact: 'Country onboarding verified',
      verificationDate: '2026-04-19',
    });
    // Also add 2 unrelated lower-risk URLs
    insertEvidence(db, {
      entityType: 'corporate_info',
      brokerId,
      jurisdictionId,
      sourceUrl: 'https://other-low.example/about-1',
      verificationDate: '2026-04-19',
    });
    insertEvidence(db, {
      entityType: 'corporate_info',
      brokerId,
      jurisdictionId,
      sourceUrl: 'https://other-low.example/about-2',
      verificationDate: '2026-04-19',
    });

    const asyncDb = createSqliteAsyncAdapter(db);
    let version = 1;
    const fetchedUrls: string[] = [];
    const mockFetch: typeof fetch = async (input) => {
      const u = String(input);
      fetchedUrls.push(u);
      return new Response(`<html><body>Firm 999 content v${version} (${u})</body></html>`, { status: 200 });
    };

    // Day 1: batchSize=1 -> shared URL MUST win slot #1 because it inherited high-risk broker_licence priority!
    const run1 = await runEvidenceFreshnessMonitoring(asyncDb, {
      triggerType: 'manual',
      batchSize: 1,
      nowDate: '2026-04-20',
      nowIso: '2026-04-20T06:00:00.000Z',
      fetchImpl: mockFetch,
    });
    assert.equal(run1.totalMonitorableSources, 3);
    assert.equal(run1.sourcesDeduplicated, 2, 'Exactly 2 duplicate URL references collapsed');
    assert.equal(run1.sourcesChecked, 1);
    assert.equal(run1.checkedUrls[0], 'https://shared-register.example/firm/999');
    assert.equal(fetchedUrls.length, 1);

    // Day 8 (8 days later -> overdue past 7d high-risk target even though other-low-1 & 2 are still unbaselined!)
    version = 2;
    const run2 = await runEvidenceFreshnessMonitoring(asyncDb, {
      triggerType: 'manual',
      batchSize: 2,
      nowDate: '2026-04-28',
      nowIso: '2026-04-28T06:00:00.000Z',
      fetchImpl: mockFetch,
    });
    assert.ok(
      run2.checkedUrls.includes('https://shared-register.example/firm/999'),
      'Shared URL must inherit high-risk 7-day target and qualify for Tier 0 overdue high-risk protection'
    );
    assert.equal(run2.potentialChangesDetected, 1);

    // Review task summary must list ALL 3 linked evidence record IDs (#lowId, #highId, #medId)
    const changeTask = db
      .prepare("SELECT summary, evidence_record_id FROM evidence_review_tasks WHERE event_type = 'official_source_material_change'")
      .get() as { summary: string; evidence_record_id: number };
    assert.equal(changeTask.evidence_record_id, highId, 'Primary record should be the highest-risk broker_licence record');
    assert.ok(changeTask.summary.includes(`#${lowId}`));
    assert.ok(changeTask.summary.includes(`#${highId}`));
    assert.ok(changeTask.summary.includes(`#${medId}`));
    assert.ok(changeTask.summary.includes('3 evidence record(s)'));
  } finally {
    db.close();
  }
});

test('4B7.1-8. Failed-source exponential backoff protects healthy sources from starvation even after backoff expires', async () => {
  const { db, brokerId, jurisdictionId } = createCleanMonitoringDb();
  try {
    const failingUrls: string[] = [];
    const healthyUrls: string[] = [];
    for (let i = 1; i <= 10; i++) {
      const f = `https://broken-host.example/fail-${String(i).padStart(2, '0')}`;
      failingUrls.push(f);
      insertEvidence(db, {
        entityType: 'broker_licence',
        brokerId,
        jurisdictionId,
        sourceUrl: f,
        verificationDate: '2026-04-18',
      });
    }
    for (let i = 1; i <= 10; i++) {
      const h = `https://healthy-host.example/ok-${String(i).padStart(2, '0')}`;
      healthyUrls.push(h);
      insertEvidence(db, {
        entityType: 'broker_licence',
        brokerId,
        jurisdictionId,
        sourceUrl: h,
        verificationDate: '2026-04-19',
      });
    }

    const asyncDb = createSqliteAsyncAdapter(db);
    const mockFetch: typeof fetch = async (input) => {
      const u = String(input);
      if (u.includes('broken-host.example')) {
        return new Response('Service Unavailable', { status: 503 });
      }
      return new Response(`<html><body>Healthy ${u}</body></html>`, { status: 200 });
    };

    // Run 1 (Day 1): 10 failing URLs (older verification_date) + 2 healthy URLs checked -> 10 enter 12h backoff
    const run1 = await runEvidenceFreshnessMonitoring(asyncDb, {
      triggerType: 'manual',
      batchSize: 12,
      nowDate: '2026-04-20',
      nowIso: '2026-04-20T06:00:00.000Z',
      fetchImpl: mockFetch,
    });
    assert.equal(run1.sourcesUnavailable, 10);
    assert.equal(run1.baselinesCreatedInRun, 2);

    // Run 2 (+6h later): all 10 failing URLs are excluded by backoff, 2 healthy excluded by cooldown -> remaining 8 healthy get baselined!
    const run2 = await runEvidenceFreshnessMonitoring(asyncDb, {
      triggerType: 'manual',
      batchSize: 12,
      nowDate: '2026-04-20',
      nowIso: '2026-04-20T12:00:00.000Z',
      fetchImpl: mockFetch,
    });
    assert.equal(run2.sourcesExcludedByBackoff, 10);
    assert.equal(run2.sourcesExcludedByCooldown, 2);
    assert.equal(run2.baselinesCreatedInRun, 8);
    assert.equal(run2.baselinesEstablished, 10);

    // Run 3 (+10 days later): ALL 10 failing URLs' backoff has expired AND ALL 10 healthy URLs are overdue!
    // Failing retries must be capped (<= 25% of batch = 3) so healthy sources take at least 9/12 slots!
    const run3 = await runEvidenceFreshnessMonitoring(asyncDb, {
      triggerType: 'manual',
      batchSize: 12,
      nowDate: '2026-04-30',
      nowIso: '2026-04-30T06:00:00.000Z',
      fetchImpl: mockFetch,
    });
    const healthyCheckedRun3 = run3.checkedUrls.filter((u) => healthyUrls.includes(u));
    const failingCheckedRun3 = run3.checkedUrls.filter((u) => failingUrls.includes(u));
    assert.ok(healthyCheckedRun3.length >= 9, `Healthy sources must take majority of batch (got ${healthyCheckedRun3.length}/12)`);
    assert.ok(failingCheckedRun3.length <= 3, `Failing retries must be capped <= 3/12 (got ${failingCheckedRun3.length})`);
  } finally {
    db.close();
  }
});

test('4B7.1-9. Monitoring statistics accurately distinguish duplicates, cooldown, backoff, and invalid URLs', async () => {
  const { db, brokerId, jurisdictionId } = createCleanMonitoringDb();
  try {
    // 4 valid unique URLs + 2 duplicate refs to URL #1 = 6 valid refs -> sourcesDeduplicated === 2
    insertEvidence(db, { entityType: 'broker_licence', brokerId, jurisdictionId, sourceUrl: 'https://stats.example/a', verificationDate: '2026-04-19' });
    insertEvidence(db, { entityType: 'broker_licence', brokerId, jurisdictionId, sourceUrl: 'https://stats.example/a#copy1', verificationDate: '2026-04-19' });
    insertEvidence(db, { entityType: 'corporate_info', brokerId, jurisdictionId, sourceUrl: 'https://stats.example/a#copy2', verificationDate: '2026-04-19' });
    insertEvidence(db, { entityType: 'broker_licence', brokerId, jurisdictionId, sourceUrl: 'https://stats.example/b', verificationDate: '2026-04-19' });
    insertEvidence(db, { entityType: 'broker_licence', brokerId, jurisdictionId, sourceUrl: 'https://stats.example/c', verificationDate: '2026-04-19' });
    insertEvidence(db, { entityType: 'broker_licence', brokerId, jurisdictionId, sourceUrl: 'https://stats.example/down', verificationDate: '2026-04-19' });

    // 2 invalid/unsafe URLs -> invalidUrlsExcluded === 2
    insertEvidence(db, { entityType: 'corporate_info', brokerId, jurisdictionId, sourceUrl: 'http://insecure.example/page', verificationDate: '2026-04-19' });
    insertEvidence(db, { entityType: 'corporate_info', brokerId, jurisdictionId, sourceUrl: 'https://127.0.0.1/internal', verificationDate: '2026-04-19' });

    const asyncDb = createSqliteAsyncAdapter(db);
    const mockFetch: typeof fetch = async (input) => {
      if (String(input).endsWith('/down')) return new Response('Down', { status: 503 });
      return new Response('<html><body>OK</body></html>', { status: 200 });
    };

    const run1 = await runEvidenceFreshnessMonitoring(asyncDb, {
      triggerType: 'manual',
      batchSize: 12,
      nowDate: '2026-04-20',
      nowIso: '2026-04-20T06:00:00.000Z',
      fetchImpl: mockFetch,
    });
    assert.equal(run1.totalMonitorableSources, 4);
    assert.equal(run1.sourcesDeduplicated, 2);
    assert.equal(run1.invalidUrlsExcluded, 2);
    assert.equal(run1.sourcesDue, 4);
    assert.equal(run1.sourcesChecked, 4);
    assert.equal(run1.baselinesCreatedInRun, 3);
    assert.equal(run1.baselinesEstablished, 3);
    assert.equal(run1.sourcesAwaitingBaseline, 1);
    assert.equal(run1.sourcesUnavailable, 1);
    assert.equal(run1.sourcesExcludedByCooldown, 0);
    assert.equal(run1.sourcesExcludedByBackoff, 0);

    // Run 2 two hours later: 3 excluded by cooldown, 1 excluded by backoff, 2 duplicates still accurately reported!
    const run2 = await runEvidenceFreshnessMonitoring(asyncDb, {
      triggerType: 'manual',
      batchSize: 12,
      nowDate: '2026-04-20',
      nowIso: '2026-04-20T08:00:00.000Z',
      fetchImpl: mockFetch,
    });
    assert.equal(run2.totalMonitorableSources, 4);
    assert.equal(run2.sourcesDeduplicated, 2, 'Deduplicated count must reflect duplicate refs only, not cooldown/backoff exclusions');
    assert.equal(run2.sourcesExcludedByCooldown, 3);
    assert.equal(run2.sourcesExcludedByBackoff, 1);
    assert.equal(run2.invalidUrlsExcluded, 2);
    assert.equal(run2.sourcesDue, 0);
    assert.equal(run2.sourcesChecked, 0);
    assert.equal(run2.baselinesEstablished, 3);
    assert.equal(run2.sourcesAwaitingBaseline, 1);
  } finally {
    db.close();
  }
});

test('4B7.1-10. Full preservation of authoritative evidence, verification dates, jurisdiction eligibility, affiliate links, partnerships, and commercial settings', async () => {
  const { db } = createApp(':memory:');
  try {
    const snapshot = () => ({
      brokers: db.prepare('SELECT * FROM brokers ORDER BY id ASC').all(),
      licences: db.prepare('SELECT * FROM regulatory_licences ORDER BY id ASC').all(),
      evidence: db.prepare('SELECT * FROM evidence_records ORDER BY id ASC').all(),
      eligibility: db.prepare('SELECT * FROM broker_jurisdiction_eligibility ORDER BY id ASC').all(),
      referralLinks: db.prepare('SELECT * FROM referral_links ORDER BY id ASC').all(),
      programmes: db.prepare('SELECT * FROM affiliate_programmes ORDER BY id ASC').all(),
      partnerships: db.prepare('SELECT * FROM broker_partnerships ORDER BY id ASC').all(),
      activationControls: db.prepare('SELECT * FROM activation_controls ORDER BY id ASC').all(),
    });

    const before = snapshot();
    const asyncDb = createSqliteAsyncAdapter(db);
    let callIdx = 0;
    const mockFetch: typeof fetch = async (input) => {
      callIdx++;
      if (callIdx % 7 === 0) return new Response('Unavailable', { status: 503 });
      if (callIdx % 9 === 0) return new Response(null, { status: 302, headers: { Location: 'https://127.0.0.1/blocked' } });
      return new Response(`<html><body>Version ${callIdx > 24 ? 2 : 1} for ${String(input)}</body></html>`, {
        status: 200,
      });
    };

    const baseIso = '2026-04-20T06:00:00.000Z';
    for (let day = 0; day < 3; day++) {
      const iso = addDaysIso(baseIso, day * 8);
      const res = await runEvidenceFreshnessMonitoring(asyncDb, {
        triggerType: 'scheduled',
        enforceDailyCadence: true,
        batchSize: 12,
        nowDate: iso.slice(0, 10),
        nowIso: iso,
        fetchImpl: mockFetch,
      });
      assert.equal(res.skipped, false);
      assert.equal(res.sourcesChecked, 12);
    }

    const after = snapshot();
    assert.deepEqual(after, before, 'Automated monitoring must NEVER modify authoritative research, eligibility, or commercial tables');
  } finally {
    db.close();
  }
});

test('4B7.1-11. Equivalent Express/SQLite and Cloudflare Worker/D1 monitoring & evidence-queue coverage behaviour', async () => {
  const createdSqlite = createApp(':memory:');
  const createdD1 = createApp(':memory:');
  const dbSqlite = createdSqlite.db;
  const dbD1 = createdD1.db;

  process.env.YMG_SESSION_SECRET = 'phase4b71-parity-secret';
  const server = http.createServer(createdSqlite.app);

  try {
    // Seed identical deterministic records on both DBs
    for (const targetDb of [dbSqlite, dbD1]) {
      targetDb.prepare('DELETE FROM evidence_review_tasks').run();
      targetDb.prepare('DELETE FROM source_monitor_state').run();
      targetDb.prepare('DELETE FROM source_monitor_runs').run();
      targetDb.prepare('DELETE FROM evidence_records').run();
      const b = targetDb.prepare('SELECT id FROM brokers LIMIT 1').get() as { id: number };
      const j = targetDb.prepare('SELECT id FROM jurisdictions LIMIT 1').get() as { id: number };
      for (let i = 1; i <= 15; i++) {
        insertEvidence(targetDb, {
          entityType: i <= 5 ? 'broker_licence' : i <= 10 ? 'commission_schedule' : 'corporate_info',
          brokerId: b.id,
          jurisdictionId: j.id,
          sourceUrl: `https://parity.example/doc-${String(i).padStart(2, '0')}`,
          verificationDate: '2026-04-18',
        });
      }
      // Duplicate ref + invalid ref on both
      insertEvidence(targetDb, {
        entityType: 'corporate_info',
        brokerId: b.id,
        jurisdictionId: j.id,
        sourceUrl: 'https://parity.example/doc-01#dup',
        verificationDate: '2026-04-18',
      });
      insertEvidence(targetDb, {
        entityType: 'corporate_info',
        brokerId: b.id,
        jurisdictionId: j.id,
        sourceUrl: 'http://insecure-parity.example/skip',
        verificationDate: '2026-04-18',
      });
    }

    const sqliteAdapter = createSqliteAsyncAdapter(dbSqlite);
    const d1Adapter = createD1Adapter(createMockD1(dbD1));

    let bodyVer = 1;
    const makeFetch = (): typeof fetch => async (input) => {
      const u = String(input);
      if (u.endsWith('doc-05')) return new Response('Unavailable', { status: 503 });
      return new Response(`<html><body>Parity v${bodyVer} ${u}</body></html>`, { status: 200 });
    };

    // Day 1 & Day 9 parity across SQLite adapter vs D1 adapter
    const [sqDay1, d1Day1] = await Promise.all([
      runEvidenceFreshnessMonitoring(sqliteAdapter, {
        triggerType: 'scheduled',
        enforceDailyCadence: true,
        batchSize: 12,
        nowDate: '2026-04-20',
        nowIso: '2026-04-20T06:00:00.000Z',
        fetchImpl: makeFetch(),
      }),
      runEvidenceFreshnessMonitoring(d1Adapter, {
        triggerType: 'scheduled',
        enforceDailyCadence: true,
        batchSize: 12,
        nowDate: '2026-04-20',
        nowIso: '2026-04-20T06:00:00.000Z',
        fetchImpl: makeFetch(),
      }),
    ]);
    assert.deepEqual(d1Day1, sqDay1, 'Day 1 monitoring summary must match 1:1 between SQLite and D1');

    bodyVer = 2;
    const [sqDay9, d1Day9] = await Promise.all([
      runEvidenceFreshnessMonitoring(sqliteAdapter, {
        triggerType: 'scheduled',
        enforceDailyCadence: true,
        batchSize: 12,
        nowDate: '2026-04-28',
        nowIso: '2026-04-28T06:00:00.000Z',
        fetchImpl: makeFetch(),
      }),
      runEvidenceFreshnessMonitoring(d1Adapter, {
        triggerType: 'scheduled',
        enforceDailyCadence: true,
        batchSize: 12,
        nowDate: '2026-04-28',
        nowIso: '2026-04-28T06:00:00.000Z',
        fetchImpl: makeFetch(),
      }),
    ]);
    assert.deepEqual(d1Day9, sqDay9, 'Day 9 rotation + change detection summary must match 1:1 between SQLite and D1');

    // HTTP route parity between Express and Cloudflare Worker on /api/admin/governance/evidence-queue & /monitor/run
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const port = (server.address() as { port: number }).port;
    const baseUrl = `http://127.0.0.1:${port}`;
    const workerEnv: WorkerEnv = {
      DB: createMockD1(dbD1),
      YMG_SESSION_SECRET: 'phase4b71-parity-secret',
      YMG_ADMIN_BOOTSTRAP_SECRET: 'phase4b71-boot-secret',
    };

    const bootExp = await fetch(`${baseUrl}/api/admin/auth/bootstrap`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'owner@yourmarketgateway.com',
        displayName: 'YMG Owner',
        password: 'Phase4B71-OwnerPassword!',
        bootstrapSecret: 'phase4b71-boot-secret',
      }),
    });
    assert.equal(bootExp.status, 201);
    const expToken = ((await bootExp.json()) as { token: string }).token;

    const bootWrk = await worker.fetch(
      new Request('https://yourmarketgateway.com/api/admin/auth/bootstrap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'owner@yourmarketgateway.com',
          displayName: 'YMG Owner',
          password: 'Phase4B71-OwnerPassword!',
          bootstrapSecret: 'phase4b71-boot-secret',
        }),
      }),
      workerEnv
    );
    assert.equal(bootWrk.status, 201);
    const wrkToken = ((await bootWrk.json()) as { token: string }).token;

    const [expQueueRes, wrkQueueRes] = await Promise.all([
      fetch(`${baseUrl}/api/admin/governance/evidence-queue?nowDate=2026-04-28`, {
        headers: { Authorization: `Bearer ${expToken}` },
      }),
      worker.fetch(
        new Request('https://yourmarketgateway.com/api/admin/governance/evidence-queue?nowDate=2026-04-28', {
          headers: { Authorization: `Bearer ${wrkToken}` },
        }),
        workerEnv
      ),
    ]);
    assert.equal(expQueueRes.status, 200);
    assert.equal(wrkQueueRes.status, 200);
    const expQueueData = (await expQueueRes.json()) as { monitoringCoverage: unknown };
    const wrkQueueData = (await wrkQueueRes.json()) as { monitoringCoverage: unknown };
    assert.deepEqual(
      wrkQueueData.monitoringCoverage,
      expQueueData.monitoringCoverage,
      'Express and Worker evidence-queue monitoringCoverage must match 1:1'
    );

    const [expRunRes, wrkRunRes] = await Promise.all([
      fetch(`${baseUrl}/api/admin/governance/monitor/run`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${expToken}`,
        },
        body: JSON.stringify({ batchSize: 12, skipNetworkFetch: true }),
      }),
      worker.fetch(
        new Request('https://yourmarketgateway.com/api/admin/governance/monitor/run', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${wrkToken}`,
          },
          body: JSON.stringify({ batchSize: 12, skipNetworkFetch: true }),
        }),
        workerEnv
      ),
    ]);
    assert.equal(expRunRes.status, 200);
    assert.equal(wrkRunRes.status, 200);
    const expRunData = (await expRunRes.json()) as { run: Record<string, unknown> };
    const wrkRunData = (await wrkRunRes.json()) as { run: Record<string, unknown> };
    assert.deepEqual(wrkRunData.run, expRunData.run, 'Express and Worker manual monitor/run payloads must match 1:1');
  } finally {
    delete process.env.YMG_SESSION_SECRET;
    server.close();
    dbSqlite.close();
    dbD1.close();
  }
});
