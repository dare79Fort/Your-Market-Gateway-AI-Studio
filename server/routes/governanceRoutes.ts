// Phase 4B.7 — Express Admin Routes for Jurisdiction Eligibility Visibility,
// Enhanced Evidence Queue, Configurable Review Policies, Official Source Monitoring,
// Event-Driven Priority Reviews, Granular Research Proposals, and Audit History.

import { Router } from 'express';
import type Database from 'better-sqlite3';
import { createSqliteAsyncAdapter } from '../db/asyncAdapter.ts';
import { createAuthMiddleware } from '../services/security.ts';
import { getBrokerJurisdictionEligibilityMatrix } from '../../shared/governance/eligibilityEngine.ts';
import {
  createEventDrivenReviewTask,
  getEnhancedEvidenceQueue,
  listChangeAuditHistory,
  updateReviewPolicy,
  updateReviewTaskStatus,
} from '../../shared/governance/evidenceQueue.ts';
import { runEvidenceFreshnessMonitoring } from '../../shared/governance/monitoring.ts';
import {
  applyApprovedProposalChanges,
  createResearchProposal,
  decideProposalChanges,
  getResearchProposalById,
  GovernanceError,
  listResearchProposals,
  updateResearchProposalChange,
} from '../../shared/governance/proposals.ts';
import { loadReviewPoliciesMap, REVIEW_POLICY_KEYS } from '../../shared/governance/freshness.ts';

function handleGovError(res: any, err: unknown) {
  if (err instanceof GovernanceError) {
    res.status(err.status).json({
      error: err.message,
      code: err.code,
      ...(err.details ? { details: err.details } : {}),
    });
    return;
  }
  console.error('Governance API error:', err);
  res.status(500).json({ error: 'An internal governance error occurred.' });
}

export function createGovernanceRouter(db: Database.Database): Router {
  const router = Router();
  const asyncDb = createSqliteAsyncAdapter(db);
  const { requireRole } = createAuthMiddleware(db);

  // 1. Dynamic Broker Jurisdiction Eligibility Matrix (single authoritative source of truth)
  router.get('/api/admin/partnerships/brokers/:brokerId/jurisdictions', async (req, res) => {
    try {
      const brokerId = Number(req.params.brokerId);
      if (!Number.isInteger(brokerId) || brokerId <= 0) {
        res.status(400).json({ error: 'Valid numeric brokerId is required.' });
        return;
      }
      const data = await getBrokerJurisdictionEligibilityMatrix(asyncDb, brokerId, {
        customerCategory: String(req.query.customerCategory || 'retail'),
        search: String(req.query.q || ''),
        filter: (String(req.query.filter || 'all') as any) || 'all',
        sortBy: String(req.query.sortBy || 'eligibility'),
        sortDir: String(req.query.sortDir || 'asc') === 'desc' ? 'desc' : 'asc',
        nowDate: req.query.nowDate ? String(req.query.nowDate) : undefined,
      });
      if (!data) {
        res.status(404).json({ error: 'Broker not found.' });
        return;
      }
      res.json(data);
    } catch (err) {
      handleGovError(res, err);
    }
  });

  // 2. Enhanced Evidence Queue Dashboard (all counts derived from real DB records)
  router.get('/api/admin/governance/evidence-queue', async (req, res) => {
    try {
      const data = await getEnhancedEvidenceQueue(asyncDb, {
        brokerId: req.query.brokerId ? Number(req.query.brokerId) : null,
        jurisdictionId: req.query.jurisdictionId ? Number(req.query.jurisdictionId) : null,
        categoryKey: req.query.categoryKey ? String(req.query.categoryKey) : null,
        priority: req.query.priority ? String(req.query.priority) : null,
        freshnessStatus: req.query.freshnessStatus ? String(req.query.freshnessStatus) : null,
        approvalState: req.query.approvalState ? String(req.query.approvalState) : null,
        search: req.query.q ? String(req.query.q) : null,
        nowDate: req.query.nowDate ? String(req.query.nowDate) : undefined,
      });
      res.json(data);
    } catch (err) {
      handleGovError(res, err);
    }
  });

  // 3. Configurable Risk-Based Review Policies
  router.get('/api/admin/governance/policies', async (_req, res) => {
    try {
      const map = await loadReviewPoliciesMap(asyncDb);
      res.json({ policies: REVIEW_POLICY_KEYS.map((k) => map[k]) });
    } catch (err) {
      handleGovError(res, err);
    }
  });

  router.put('/api/admin/governance/policies/:categoryKey', requireRole('super_admin'), async (req, res) => {
    try {
      const updated = await updateReviewPolicy(
        asyncDb,
        String(req.params.categoryKey),
        req.body || {},
        { email: req.admin!.email, role: req.admin!.role }
      );
      res.json({ policy: updated });
    } catch (err) {
      handleGovError(res, err);
    }
  });

  // 4. Resource-Efficient Official Source Monitoring (never mutates authoritative research)
  router.post(
    '/api/admin/governance/monitor/run',
    requireRole('researcher', 'compliance', 'commercial'),
    async (req, res) => {
      try {
        const body = req.body || {};
        const result = await runEvidenceFreshnessMonitoring(asyncDb, {
          triggerType: body.triggerType === 'scheduled' ? 'scheduled' : 'manual',
          batchSize: body.batchSize !== undefined ? Number(body.batchSize) : undefined,
          timeoutMs: body.timeoutMs !== undefined ? Number(body.timeoutMs) : undefined,
          skipNetworkFetch: Boolean(body.skipNetworkFetch),
          enforceDailyCadence: body.triggerType === 'scheduled',
          nowDate: body.nowDate ? String(body.nowDate) : undefined,
        });
        res.json(result);
      } catch (err) {
        handleGovError(res, err);
      }
    }
  );

  // 5. Event-Driven Priority Review Tasks
  router.post(
    '/api/admin/governance/tasks',
    requireRole('researcher', 'compliance', 'commercial', 'editor'),
    async (req, res) => {
      try {
        const task = await createEventDrivenReviewTask(asyncDb, req.body || {}, {
          email: req.admin!.email,
          role: req.admin!.role,
        });
        res.status(201).json({ task });
      } catch (err) {
        handleGovError(res, err);
      }
    }
  );

  router.patch(
    '/api/admin/governance/tasks/:id',
    requireRole('researcher', 'compliance', 'commercial'),
    async (req, res) => {
      try {
        const taskId = Number(req.params.id);
        const task = await updateReviewTaskStatus(
          asyncDb,
          taskId,
          req.body?.workflow_status,
          { email: req.admin!.email, role: req.admin!.role }
        );
        res.json({ task });
      } catch (err) {
        handleGovError(res, err);
      }
    }
  );

  // 6. Granular Research Proposals (create, list, detail, edit change)
  router.get('/api/admin/governance/proposals', async (req, res) => {
    try {
      const proposals = await listResearchProposals(asyncDb, {
        brokerId: req.query.brokerId ? Number(req.query.brokerId) : null,
        status: req.query.status ? String(req.query.status) : null,
        approvalState: req.query.approvalState ? String(req.query.approvalState) : null,
      });
      res.json({ proposals });
    } catch (err) {
      handleGovError(res, err);
    }
  });

  router.get('/api/admin/governance/proposals/:id', async (req, res) => {
    try {
      const proposal = await getResearchProposalById(asyncDb, Number(req.params.id));
      if (!proposal) {
        res.status(404).json({ error: 'Research proposal not found.' });
        return;
      }
      res.json({ proposal });
    } catch (err) {
      handleGovError(res, err);
    }
  });

  router.post(
    '/api/admin/governance/proposals',
    requireRole('researcher', 'compliance', 'commercial', 'editor'),
    async (req, res) => {
      try {
        const proposal = await createResearchProposal(asyncDb, req.body || {}, {
          email: req.admin!.email,
          role: req.admin!.role,
        });
        res.status(201).json({ proposal });
      } catch (err) {
        handleGovError(res, err);
      }
    }
  );

  router.patch(
    '/api/admin/governance/proposals/:proposalId/changes/:changeUid',
    requireRole('researcher', 'compliance', 'commercial'),
    async (req, res) => {
      try {
        const change = await updateResearchProposalChange(
          asyncDb,
          Number(req.params.proposalId),
          String(req.params.changeUid),
          req.body || {},
          { email: req.admin!.email, role: req.admin!.role }
        );
        res.json({ change });
      } catch (err) {
        handleGovError(res, err);
      }
    }
  );

  // 7. Granular Individual & Selective Batch Approval / Rejection / Deferral / Request Research
  router.post('/api/admin/governance/proposals/:proposalId/decisions', async (req, res) => {
    try {
      const result = await decideProposalChanges(
        asyncDb,
        Number(req.params.proposalId),
        req.body || {},
        { email: req.admin!.email, role: req.admin!.role }
      );
      res.json(result);
    } catch (err) {
      handleGovError(res, err);
    }
  });

  // 8. Explicit Apply Approved Changes (Owner-only, optimistic concurrency, idempotent, read-back verified)
  router.post(
    '/api/admin/governance/proposals/:proposalId/apply',
    requireRole('super_admin'),
    async (req, res) => {
      try {
        const result = await applyApprovedProposalChanges(
          asyncDb,
          Number(req.params.proposalId),
          req.body || {},
          { email: req.admin!.email, role: req.admin!.role }
        );
        const status = result.conflictCount > 0 && result.appliedCount === 0 ? 409 : 200;
        res.status(status).json(result);
      } catch (err) {
        handleGovError(res, err);
      }
    }
  );

  // 9. Individual Change-Level Audit History
  router.get('/api/admin/governance/audit', async (req, res) => {
    try {
      const logs = await listChangeAuditHistory(asyncDb, {
        brokerId: req.query.brokerId ? Number(req.query.brokerId) : null,
        proposalId: req.query.proposalId ? Number(req.query.proposalId) : null,
        changeUid: req.query.changeUid ? String(req.query.changeUid) : null,
        action: req.query.action ? String(req.query.action) : null,
      });
      res.json({ logs });
    } catch (err) {
      handleGovError(res, err);
    }
  });

  return router;
}
