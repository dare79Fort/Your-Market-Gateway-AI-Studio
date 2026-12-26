// Phase 4B.7 — Cloudflare Worker Admin API Handler (100% behavioral parity with Express)
// Operates over D1 YmgAsyncDb via shared/governance/* services.

import type { YmgAsyncDb } from './db.ts';
import { hasAllowedRole, type AuthenticatedAdmin } from './crypto.ts';
import { jsonResponse, readJsonBody } from './http.ts';
import { getBrokerJurisdictionEligibilityMatrix } from '../shared/governance/eligibilityEngine.ts';
import {
  createEventDrivenReviewTask,
  getEnhancedEvidenceQueue,
  listChangeAuditHistory,
  updateReviewPolicy,
  updateReviewTaskStatus,
} from '../shared/governance/evidenceQueue.ts';
import { runEvidenceFreshnessMonitoring } from '../shared/governance/monitoring.ts';
import {
  applyApprovedProposalChanges,
  createResearchProposal,
  decideProposalChanges,
  getResearchProposalById,
  GovernanceError,
  listResearchProposals,
  updateResearchProposalChange,
} from '../shared/governance/proposals.ts';
import { loadReviewPoliciesMap, REVIEW_POLICY_KEYS } from '../shared/governance/freshness.ts';

const NO_STORE = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, private',
  Pragma: 'no-cache',
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
};

function govJson(body: unknown, status = 200): Response {
  return jsonResponse(body, status, NO_STORE);
}

function handleGovError(err: unknown): Response {
  if (err instanceof GovernanceError) {
    return govJson(
      {
        error: err.message,
        code: err.code,
        ...(err.details ? { details: err.details } : {}),
      },
      err.status
    );
  }
  console.error('Worker Governance API error:', err);
  return govJson({ error: 'An internal governance error occurred.' }, 500);
}

export async function handleGovernanceAdminRequest(
  request: Request,
  url: URL,
  db: YmgAsyncDb,
  admin: AuthenticatedAdmin
): Promise<Response | null> {
  const { pathname } = url;
  const method = request.method.toUpperCase();
  const actor = { email: admin.email, role: admin.role };

  try {
    // 1. Dynamic Broker Jurisdiction Eligibility Matrix
    const brokerJurMatch = pathname.match(/^\/api\/admin\/partnerships\/brokers\/(\d+)\/jurisdictions$/);
    if (method === 'GET' && brokerJurMatch) {
      const brokerId = Number(brokerJurMatch[1]);
      const data = await getBrokerJurisdictionEligibilityMatrix(db, brokerId, {
        customerCategory: url.searchParams.get('customerCategory') || 'retail',
        search: url.searchParams.get('q') || '',
        filter: (url.searchParams.get('filter') as any) || 'all',
        sortBy: url.searchParams.get('sortBy') || 'eligibility',
        sortDir: url.searchParams.get('sortDir') === 'desc' ? 'desc' : 'asc',
        nowDate: url.searchParams.get('nowDate') || undefined,
      });
      if (!data) return govJson({ error: 'Broker not found.' }, 404);
      return govJson(data);
    }

    if (!pathname.startsWith('/api/admin/governance')) {
      return null;
    }

    // 2. Enhanced Evidence Queue Dashboard
    if (method === 'GET' && pathname === '/api/admin/governance/evidence-queue') {
      const data = await getEnhancedEvidenceQueue(db, {
        brokerId: url.searchParams.get('brokerId') ? Number(url.searchParams.get('brokerId')) : null,
        jurisdictionId: url.searchParams.get('jurisdictionId') ? Number(url.searchParams.get('jurisdictionId')) : null,
        categoryKey: url.searchParams.get('categoryKey'),
        priority: url.searchParams.get('priority'),
        freshnessStatus: url.searchParams.get('freshnessStatus'),
        approvalState: url.searchParams.get('approvalState'),
        search: url.searchParams.get('q'),
        nowDate: url.searchParams.get('nowDate') || undefined,
      });
      return govJson(data);
    }

    // 3. Configurable Review Policies
    if (method === 'GET' && pathname === '/api/admin/governance/policies') {
      const map = await loadReviewPoliciesMap(db);
      return govJson({ policies: REVIEW_POLICY_KEYS.map((k) => map[k]) });
    }

    const policyMatch = pathname.match(/^\/api\/admin\/governance\/policies\/([^/]+)$/);
    if (method === 'PUT' && policyMatch) {
      if (admin.role !== 'super_admin') {
        return govJson({ error: 'Only super_admin may configure evidence review intervals.' }, 403);
      }
      const body = ((await readJsonBody(request)) || {}) as Record<string, unknown>;
      const updated = await updateReviewPolicy(
        db,
        decodeURIComponent(policyMatch[1]),
        body as any,
        actor
      );
      return govJson({ policy: updated });
    }

    // 4. Lightweight Official Source Monitoring Run
    if (method === 'POST' && pathname === '/api/admin/governance/monitor/run') {
      if (!hasAllowedRole(admin, ['researcher', 'compliance', 'commercial'])) {
        return govJson({ error: 'Insufficient role to trigger source monitoring.' }, 403);
      }
      const body = ((await readJsonBody(request)) || {}) as Record<string, unknown>;
      const result = await runEvidenceFreshnessMonitoring(db, {
        triggerType: body.triggerType === 'scheduled' ? 'scheduled' : 'manual',
        batchSize: body.batchSize !== undefined ? Number(body.batchSize) : undefined,
        timeoutMs: body.timeoutMs !== undefined ? Number(body.timeoutMs) : undefined,
        skipNetworkFetch: Boolean(body.skipNetworkFetch),
        enforceDailyCadence: body.triggerType === 'scheduled',
        nowDate: body.nowDate ? String(body.nowDate) : undefined,
      });
      return govJson(result);
    }

    // 5. Event-Driven Priority Review Tasks
    if (method === 'POST' && pathname === '/api/admin/governance/tasks') {
      if (!hasAllowedRole(admin, ['researcher', 'compliance', 'commercial', 'editor'])) {
        return govJson({ error: 'Insufficient role to create review tasks.' }, 403);
      }
      const body = ((await readJsonBody(request)) || {}) as Record<string, unknown>;
      const task = await createEventDrivenReviewTask(db, body as any, actor);
      return govJson({ task }, 201);
    }

    const taskMatch = pathname.match(/^\/api\/admin\/governance\/tasks\/(\d+)$/);
    if (method === 'PATCH' && taskMatch) {
      if (!hasAllowedRole(admin, ['researcher', 'compliance', 'commercial'])) {
        return govJson({ error: 'Insufficient role to update review tasks.' }, 403);
      }
      const body = ((await readJsonBody(request)) || {}) as Record<string, unknown>;
      const task = await updateReviewTaskStatus(
        db,
        Number(taskMatch[1]),
        body.workflow_status as any,
        actor
      );
      return govJson({ task });
    }

    // 6. Research Proposals (list, get, create, edit change)
    if (method === 'GET' && pathname === '/api/admin/governance/proposals') {
      const proposals = await listResearchProposals(db, {
        brokerId: url.searchParams.get('brokerId') ? Number(url.searchParams.get('brokerId')) : null,
        status: url.searchParams.get('status'),
        approvalState: url.searchParams.get('approvalState'),
      });
      return govJson({ proposals });
    }

    if (method === 'POST' && pathname === '/api/admin/governance/proposals') {
      if (!hasAllowedRole(admin, ['researcher', 'compliance', 'commercial', 'editor'])) {
        return govJson({ error: 'Insufficient role to create research proposals.' }, 403);
      }
      const body = ((await readJsonBody(request)) || {}) as Record<string, unknown>;
      const proposal = await createResearchProposal(db, body as any, actor);
      return govJson({ proposal }, 201);
    }

    const propDetailMatch = pathname.match(/^\/api\/admin\/governance\/proposals\/(\d+)$/);
    if (method === 'GET' && propDetailMatch) {
      const proposal = await getResearchProposalById(db, Number(propDetailMatch[1]));
      if (!proposal) return govJson({ error: 'Research proposal not found.' }, 404);
      return govJson({ proposal });
    }

    const editChangeMatch = pathname.match(
      /^\/api\/admin\/governance\/proposals\/(\d+)\/changes\/([^/]+)$/
    );
    if (method === 'PATCH' && editChangeMatch) {
      if (!hasAllowedRole(admin, ['researcher', 'compliance', 'commercial'])) {
        return govJson({ error: 'Insufficient role to edit proposed changes.' }, 403);
      }
      const body = ((await readJsonBody(request)) || {}) as Record<string, unknown>;
      const change = await updateResearchProposalChange(
        db,
        Number(editChangeMatch[1]),
        decodeURIComponent(editChangeMatch[2]),
        body as any,
        actor
      );
      return govJson({ change });
    }

    // 7. Individual & Selective Batch Decisions
    const decisionMatch = pathname.match(/^\/api\/admin\/governance\/proposals\/(\d+)\/decisions$/);
    if (method === 'POST' && decisionMatch) {
      const body = ((await readJsonBody(request)) || {}) as Record<string, unknown>;
      const result = await decideProposalChanges(db, Number(decisionMatch[1]), body as any, actor);
      return govJson(result);
    }

    // 8. Explicit Apply Approved Changes (Owner-only)
    const applyMatch = pathname.match(/^\/api\/admin\/governance\/proposals\/(\d+)\/apply$/);
    if (method === 'POST' && applyMatch) {
      if (admin.role !== 'super_admin') {
        return govJson(
          { error: 'Only the owner (super_admin) may apply approved authoritative changes.' },
          403
        );
      }
      const body = ((await readJsonBody(request)) || {}) as Record<string, unknown>;
      const result = await applyApprovedProposalChanges(
        db,
        Number(applyMatch[1]),
        body as any,
        actor
      );
      const status = result.conflictCount > 0 && result.appliedCount === 0 ? 409 : 200;
      return govJson(result, status);
    }

    // 9. Individual Change-Level Audit History
    if (method === 'GET' && pathname === '/api/admin/governance/audit') {
      const logs = await listChangeAuditHistory(db, {
        brokerId: url.searchParams.get('brokerId') ? Number(url.searchParams.get('brokerId')) : null,
        proposalId: url.searchParams.get('proposalId') ? Number(url.searchParams.get('proposalId')) : null,
        changeUid: url.searchParams.get('changeUid'),
        action: url.searchParams.get('action'),
      });
      return govJson({ logs });
    }

    return null;
  } catch (err) {
    return handleGovError(err);
  }
}
