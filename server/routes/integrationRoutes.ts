// Phase 4B.3 — Express Router for External Assistant API, Signed Webhooks,
// Universal Affiliate Integrations, and Unified Commercial Reporting.

import express, { Router } from 'express';
import type Database from 'better-sqlite3';
import { createSqliteAsyncAdapter } from '../db/asyncAdapter.ts';
import { createAuthMiddleware } from '../services/security.ts';
import { buildExternalAssistantOpenApiSpec } from '../../shared/integrations/openapi.ts';
import {
  authenticateExternalBearerToken,
  getExternalPartnershipBySlug,
  listExternalPartnerships,
  updateExternalPartnershipSingle,
  updateExternalPartnershipsBatch,
} from '../../shared/integrations/externalAssistantService.ts';
import {
  createExternalApiToken,
  getIntegrationsOverview,
  getUnifiedCommercialReport,
  importCsvAffiliateReport,
  importEmailDerivedAffiliateReport,
  ingestSignedWebhook,
  revokeExternalApiToken,
  runProviderSync,
  runScheduledIntegrationsSync,
  testProviderConnection,
  updateBrokerApiDiscovery,
  updateProviderConnection,
} from '../../shared/integrations/integrationService.ts';
import {
  ingestCellxpertPostback,
  listCellxpertBrokerConfigs,
  upsertCellxpertBrokerConfig,
} from '../../shared/integrations/cellxpertPostback.ts';
import type { AdapterCredentialsEnv } from '../../shared/integrations/types.ts';
import { BASELINE_USD_RATES } from '../../shared/tools/instruments.ts';

function readProcessEnv(): AdapterCredentialsEnv {
  const out: AdapterCredentialsEnv = {
    IMPACT_ACCOUNT_SID: process.env.IMPACT_ACCOUNT_SID,
    IMPACT_AUTH_TOKEN: process.env.IMPACT_AUTH_TOKEN,
    CELLXPERT_API_KEY: process.env.CELLXPERT_API_KEY,
    CELLXPERT_API_BASE_URL: process.env.CELLXPERT_API_BASE_URL,
    HFM_AFFILIATE_API_KEY: process.env.HFM_AFFILIATE_API_KEY,
    HFM_AFFILIATE_API_BASE_URL: process.env.HFM_AFFILIATE_API_BASE_URL,
    DIRECT_BROKER_API_KEY: process.env.DIRECT_BROKER_API_KEY,
    NETWORK_API_KEY: process.env.NETWORK_API_KEY,
    SCHEDULED_FEED_API_KEY: process.env.SCHEDULED_FEED_API_KEY,
    YMG_WEBHOOK_SECRET: process.env.YMG_WEBHOOK_SECRET,
    YMG_WEBHOOK_SECRET_CELLXPERT: process.env.YMG_WEBHOOK_SECRET_CELLXPERT,
    YMG_WEBHOOK_SECRET_IMPACT: process.env.YMG_WEBHOOK_SECRET_IMPACT,
    YMG_WEBHOOK_SECRET_XM: process.env.YMG_WEBHOOK_SECRET_XM,
    YMG_WEBHOOK_SECRET_BLACKBULL: process.env.YMG_WEBHOOK_SECRET_BLACKBULL,
    YMG_POSTBACK_ID_HASH_SECRET: process.env.YMG_POSTBACK_ID_HASH_SECRET,
    YMG_ALLOW_MOCK_IMPACT: process.env.YMG_ALLOW_MOCK_IMPACT,
    YMG_ALLOW_MOCK_INTEGRATIONS: process.env.YMG_ALLOW_MOCK_INTEGRATIONS,
    NODE_ENV: process.env.NODE_ENV,
  };
  for (const [k, v] of Object.entries(process.env)) {
    if (k.startsWith('YMG_CELLXPERT_POSTBACK_TOKEN_') && typeof v === 'string') {
      out[k] = v;
    }
  }
  return out;
}

function safeAsync(
  fn: (req: express.Request, res: express.Response, next: express.NextFunction) => Promise<void>
): express.RequestHandler {
  return (req, res, next) => {
    fn(req, res, next).catch((err) => {
      console.error('Integration API error:', err);
      if (!res.headersSent) {
        res.status(500).json({ error: 'An internal integration server error occurred.' });
      }
    });
  };
}

export function createIntegrationRouter(db: Database.Database): Router {
  const router = Router();
  const asyncDb = createSqliteAsyncAdapter(db);
  const { requireAuth, requireRole } = createAuthMiddleware(db);

  // =========================================================================
  // 1. EXTERNAL ASSISTANT PARTNERSHIP API (/api/external/v1/*)
  // =========================================================================

  router.get('/api/external/v1/openapi.json', (req, res) => {
    const baseUrl =
      process.env.APP_URL ||
      `${req.protocol || 'https'}://${req.get('host') || 'yourmarketgateway.com'}`;
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.json(buildExternalAssistantOpenApiSpec(baseUrl));
  });

  router.use('/api/external/v1', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
    next();
  });

  router.get(
    '/api/external/v1/partnerships',
    safeAsync(async (req, res) => {
      const auth = await authenticateExternalBearerToken(asyncDb, req.headers.authorization);
      if (!auth.ok) {
        res.status(auth.status).json({ error: auth.error });
        return;
      }
      const result = await listExternalPartnerships(asyncDb, auth.token, {
        brokerSlug: typeof req.query.brokerSlug === 'string' ? req.query.brokerSlug : null,
        status: typeof req.query.status === 'string' ? req.query.status : null,
        limit: req.query.limit ? Number(req.query.limit) : 100,
      });
      res.status(result.status).json(result.body);
    })
  );

  router.get(
    '/api/external/v1/partnerships/:brokerSlug',
    safeAsync(async (req, res) => {
      const auth = await authenticateExternalBearerToken(asyncDb, req.headers.authorization);
      if (!auth.ok) {
        res.status(auth.status).json({ error: auth.error });
        return;
      }
      const result = await getExternalPartnershipBySlug(asyncDb, auth.token, req.params.brokerSlug);
      res.status(result.status).json(result.body);
    })
  );

  router.patch(
    '/api/external/v1/partnerships/:brokerSlug',
    safeAsync(async (req, res) => {
      const auth = await authenticateExternalBearerToken(asyncDb, req.headers.authorization);
      if (!auth.ok) {
        res.status(auth.status).json({ error: auth.error });
        return;
      }
      const idempKey = req.header('Idempotency-Key') || req.header('X-Idempotency-Key') || null;
      const result = await updateExternalPartnershipSingle(
        asyncDb,
        auth.token,
        req.params.brokerSlug,
        req.body,
        idempKey
      );
      res.status(result.status).json(result.body);
    })
  );

  router.post(
    '/api/external/v1/partnerships/batch',
    safeAsync(async (req, res) => {
      const auth = await authenticateExternalBearerToken(asyncDb, req.headers.authorization);
      if (!auth.ok) {
        res.status(auth.status).json({ error: auth.error });
        return;
      }
      const idempKey = req.header('Idempotency-Key') || req.header('X-Idempotency-Key') || null;
      const result = await updateExternalPartnershipsBatch(asyncDb, auth.token, req.body, idempKey);
      res.status(result.status).json(result.body);
    })
  );

  // =========================================================================
  // 2. SIGNED WEBHOOKS & S2S POSTBACKS (/api/integrations/webhooks/:providerKey)
  // =========================================================================
  router.post(
    '/api/integrations/webhooks/:providerKey',
    express.text({ type: '*/*', limit: '512kb' }),
    safeAsync(async (req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      const rawBody =
        typeof (req as any).rawBody === 'string'
          ? (req as any).rawBody
          : typeof req.body === 'string'
            ? req.body
            : JSON.stringify(req.body ?? {});

      const result = await ingestSignedWebhook(
        asyncDb,
        req.params.providerKey,
        rawBody,
        {
          signature: req.header('X-YMG-Signature') || req.header('X-Hub-Signature-256'),
          timestamp: req.header('X-YMG-Timestamp'),
        },
        readProcessEnv()
      );
      res.status(result.status).json(result.body);
    })
  );

  // =========================================================================
  // 2B. UNIVERSAL CELLXPERT S2S POSTBACKS (/api/integrations/postbacks/cellxpert/:brokerSlug)
  // =========================================================================
  router.all(
    '/api/integrations/postbacks/cellxpert/:brokerSlug',
    express.urlencoded({ extended: false, limit: '64kb' }),
    express.json({ limit: '64kb' }),
    safeAsync(async (req, res) => {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
      res.setHeader('Referrer-Policy', 'no-referrer');

      const method = req.method.toUpperCase();
      if (method !== 'GET' && method !== 'POST') {
        res.status(405).json({ error: 'Method not allowed. Use GET or POST.' });
        return;
      }

      const params: Record<string, string> = {};
      for (const [k, v] of Object.entries(req.query || {})) {
        if (typeof v === 'string') {
          params[k] = v;
        } else if (Array.isArray(v) && typeof v[0] === 'string') {
          params[k] = v[0];
        }
      }
      if (method === 'POST' && req.body && typeof req.body === 'object' && !Array.isArray(req.body)) {
        for (const [k, v] of Object.entries(req.body as Record<string, unknown>)) {
          if (v !== null && v !== undefined && typeof v !== 'object') {
            params[k] = String(v);
          }
        }
      }

      const forwarded = req.header('X-Forwarded-For');
      const sourceIp =
        req.header('CF-Connecting-IP') ||
        (forwarded ? forwarded.split(',')[0].trim() : null) ||
        req.ip ||
        null;

      const result = await ingestCellxpertPostback(
        asyncDb,
        {
          method,
          brokerSlug: req.params.brokerSlug,
          params,
          headers: {
            postbackToken: req.header('X-YMG-Postback-Token') || null,
            authorization: req.header('Authorization') || null,
            sourceIp,
          },
        },
        readProcessEnv()
      );
      res.status(result.status).json(result.body);
    })
  );

  // =========================================================================
  // 3. ADMIN AFFILIATE INTEGRATIONS & UNIFIED REPORTS (/api/admin/...)
  // =========================================================================
  router.get(
    '/api/admin/integrations/overview',
    requireAuth,
    safeAsync(async (req, res) => {
      const baseUrl =
        process.env.APP_URL ||
        `${req.protocol || 'https'}://${req.get('host') || 'yourmarketgateway.com'}`;
      const overview = await getIntegrationsOverview(asyncDb, readProcessEnv(), baseUrl);
      res.json(overview);
    })
  );

  router.get(
    '/api/admin/integrations/cellxpert',
    requireAuth,
    safeAsync(async (req, res) => {
      const baseUrl =
        process.env.APP_URL ||
        `${req.protocol || 'https'}://${req.get('host') || 'yourmarketgateway.com'}`;
      const brokers = await listCellxpertBrokerConfigs(asyncDb, readProcessEnv(), baseUrl);
      res.json({ brokers });
    })
  );

  router.put(
    '/api/admin/integrations/cellxpert/:brokerSlug',
    requireAuth,
    requireRole('super_admin', 'commercial'),
    safeAsync(async (req, res) => {
      const actor = { email: req.admin!.email, role: req.admin!.role };
      const baseUrl =
        process.env.APP_URL ||
        `${req.protocol || 'https'}://${req.get('host') || 'yourmarketgateway.com'}`;
      const result = await upsertCellxpertBrokerConfig(
        asyncDb,
        actor,
        req.params.brokerSlug,
        req.body,
        readProcessEnv(),
        baseUrl
      );
      res.status(result.status).json(result.body);
    })
  );

  router.post(
    '/api/admin/integrations/assistant-tokens',
    requireAuth,
    requireRole('super_admin', 'commercial'),
    safeAsync(async (req, res) => {
      const actor = { email: req.admin!.email, role: req.admin!.role };
      const result = await createExternalApiToken(asyncDb, actor, req.body);
      res.status(result.status).json(result.body);
    })
  );

  router.delete(
    '/api/admin/integrations/assistant-tokens/:id',
    requireAuth,
    requireRole('super_admin', 'commercial'),
    safeAsync(async (req, res) => {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid token id.' });
        return;
      }
      const actor = { email: req.admin!.email, role: req.admin!.role };
      const result = await revokeExternalApiToken(asyncDb, actor, id);
      res.status(result.status).json(result.body);
    })
  );

  router.patch(
    '/api/admin/integrations/providers/:providerKey',
    requireAuth,
    requireRole('super_admin', 'commercial'),
    safeAsync(async (req, res) => {
      const actor = { email: req.admin!.email, role: req.admin!.role };
      const result = await updateProviderConnection(
        asyncDb,
        actor,
        req.params.providerKey,
        req.body,
        readProcessEnv()
      );
      res.status(result.status).json(result.body);
    })
  );

  router.post(
    '/api/admin/integrations/providers/:providerKey/test',
    requireAuth,
    requireRole('super_admin', 'commercial'),
    safeAsync(async (req, res) => {
      const actor = { email: req.admin!.email, role: req.admin!.role };
      const result = await testProviderConnection(
        asyncDb,
        actor,
        req.params.providerKey,
        readProcessEnv()
      );
      res.status(result.status).json(result.body);
    })
  );

  router.post(
    '/api/admin/integrations/providers/:providerKey/sync',
    requireAuth,
    requireRole('super_admin', 'commercial'),
    safeAsync(async (req, res) => {
      const actor = { email: req.admin!.email, role: req.admin!.role };
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
      const result = await runProviderSync(asyncDb, req.params.providerKey, readProcessEnv(), {
        triggerType: 'manual',
        actorEmail: actor.email,
        actorRole: actor.role,
        startDate: typeof body.startDate === 'string' ? body.startDate : undefined,
        endDate: typeof body.endDate === 'string' ? body.endDate : undefined,
      });
      res.status(result.status).json(result.body);
    })
  );

  router.post(
    '/api/admin/integrations/sync-all',
    requireAuth,
    requireRole('super_admin', 'commercial'),
    safeAsync(async (req, res) => {
      const actor = { email: req.admin!.email, role: req.admin!.role };
      const force = Boolean(req.body && typeof req.body === 'object' && (req.body as any).forceAllEnabled);
      const summary = await runScheduledIntegrationsSync(asyncDb, readProcessEnv(), {
        forceAllEnabled: force,
        actorEmail: actor.email,
        actorRole: actor.role,
      });
      res.json(summary);
    })
  );

  router.post(
    '/api/admin/integrations/import/csv',
    requireAuth,
    requireRole('super_admin', 'commercial'),
    safeAsync(async (req, res) => {
      const actor = { email: req.admin!.email, role: req.admin!.role };
      const result = await importCsvAffiliateReport(asyncDb, actor, req.body);
      res.status(result.status).json(result.body);
    })
  );

  router.post(
    '/api/admin/integrations/import/email',
    requireAuth,
    requireRole('super_admin', 'commercial'),
    safeAsync(async (req, res) => {
      const actor = { email: req.admin!.email, role: req.admin!.role };
      const result = await importEmailDerivedAffiliateReport(asyncDb, actor, req.body);
      res.status(result.status).json(result.body);
    })
  );

  router.patch(
    '/api/admin/integrations/discovery/:brokerSlug',
    requireAuth,
    requireRole('super_admin', 'commercial', 'researcher'),
    safeAsync(async (req, res) => {
      const actor = { email: req.admin!.email, role: req.admin!.role };
      const result = await updateBrokerApiDiscovery(asyncDb, actor, req.params.brokerSlug, req.body);
      res.status(result.status).json(result.body);
    })
  );

  router.get(
    '/api/admin/reports/unified',
    requireAuth,
    safeAsync(async (req, res) => {
      const displayCurrency =
        typeof req.query.displayCurrency === 'string' && req.query.displayCurrency.trim()
          ? req.query.displayCurrency.trim().toUpperCase()
          : null;
      const includeSimulated = req.query.includeSimulated === '1' || req.query.includeSimulated === 'true';

      const report = await getUnifiedCommercialReport(asyncDb, readProcessEnv(), {
        preset: typeof req.query.preset === 'string' ? req.query.preset : 'monthly',
        startDate: typeof req.query.startDate === 'string' ? req.query.startDate : null,
        endDate: typeof req.query.endDate === 'string' ? req.query.endDate : null,
        brokerSlug: typeof req.query.brokerSlug === 'string' ? req.query.brokerSlug : null,
        displayCurrency,
        includeSimulated,
        fxRatesUsd: displayCurrency ? BASELINE_USD_RATES : null,
      });
      res.json(report);
    })
  );

  return router;
}
