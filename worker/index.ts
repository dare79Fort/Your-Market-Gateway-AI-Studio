import { createD1Adapter, type WorkerEnv } from './db.ts';
import { handlePublicRequest } from './publicApi.ts';
import { handleAdminRequest } from './adminApi.ts';
import {
  handleCellxpertPostbackRequest,
  handleExternalApiRequest,
  handleWebhookRequest,
  handleWorkerScheduledSync,
} from './integrationApi.ts';
import { jsonResponse, withSecurityHeaders } from './http.ts';
import { getWorkerReferenceFxRates } from './marketFeeds.ts';

function isWorkerApiPath(pathname: string): boolean {
  return (
    pathname === '/api' ||
    pathname.startsWith('/api/') ||
    pathname === '/sitemap.xml' ||
    pathname === '/robots.txt'
  );
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    const { pathname } = url;

    // 1. Handle API, sitemap, and robots routes strictly on the Worker (never fall through to index.html)
    if (isWorkerApiPath(pathname)) {
      if (request.method.toUpperCase() === 'GET' && pathname === '/api/health') {
        return jsonResponse({
          status: 'ok',
          service: 'Your Market Gateway',
          runtime: 'cloudflare-workers',
          databaseBound: Boolean(env.DB),
        });
      }

      if (request.method.toUpperCase() === 'GET' && pathname === '/api/public/tools/fx-rates') {
        const base = (url.searchParams.get('base') || 'USD').trim().toUpperCase();
        const forceRefresh =
          url.searchParams.get('refresh') === '1' || url.searchParams.get('refresh') === 'true';
        const payload = await getWorkerReferenceFxRates(base, { forceRefresh });
        return jsonResponse(payload, 200, {
          'Cache-Control': forceRefresh ? 'no-store' : 'public, max-age=300',
        });
      }

      if (!env.DB) {
        return jsonResponse(
          {
            error:
              'Database binding (DB) is not configured in Cloudflare Workers. Bind the Cloudflare D1 database named your-market-gateway-db as DB.',
          },
          503,
          { 'Cache-Control': 'no-store' }
        );
      }

      const db = createD1Adapter(env.DB);
      try {
        if (pathname.startsWith('/api/external/v1')) {
          const extRes = await handleExternalApiRequest(request, url, db, env);
          if (extRes) return extRes;
        } else if (pathname.startsWith('/api/integrations/webhooks/')) {
          const whRes = await handleWebhookRequest(request, url, db, env);
          if (whRes) return whRes;
        } else if (pathname.startsWith('/api/integrations/postbacks/')) {
          const pbRes = await handleCellxpertPostbackRequest(request, url, db, env);
          if (pbRes) return pbRes;
        } else if (pathname.startsWith('/api/admin')) {
          const adminRes = await handleAdminRequest(request, url, db, env);
          if (adminRes) {
            const headers = new Headers(adminRes.headers);
            headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
            headers.set('Pragma', 'no-cache');
            headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
            return new Response(adminRes.body, {
              status: adminRes.status,
              statusText: adminRes.statusText,
              headers,
            });
          }
        } else {
          const pubRes = await handlePublicRequest(request, url, db, env);
          if (pubRes) return pubRes;
        }
        return jsonResponse({ error: 'Endpoint not found.' }, 404);
      } catch (err) {
        console.error('Worker API error on', pathname, err);
        return jsonResponse(
          { error: 'An internal database or server error occurred.' },
          500,
          { 'Cache-Control': 'no-store' }
        );
      }
    }

    // 2. Serve compiled Vite static assets & SPA routes via Cloudflare Static Assets binding
    if (env.ASSETS) {
      const assetRes = await env.ASSETS.fetch(request);
      const headers = withSecurityHeaders(assetRes.headers);
      if (pathname === '/admin' || pathname.startsWith('/admin/')) {
        headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
        headers.set('Pragma', 'no-cache');
        headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
      }
      return new Response(assetRes.body, {
        status: assetRes.status,
        statusText: assetRes.statusText,
        headers,
      });
    }

    return jsonResponse({ error: 'Static assets binding (ASSETS) is not configured.' }, 503);
  },

  /**
   * Cloudflare Workers Cron Trigger handler for scheduled affiliate reporting synchronisation.
   * Free-tier friendly (runs every 6 hours per wrangler.jsonc; respects per-provider interval & backoff).
   */
  async scheduled(
    _event: { scheduledTime?: number; cron?: string },
    env: WorkerEnv,
    ctx?: { waitUntil?: (promise: Promise<unknown>) => void }
  ): Promise<void> {
    if (!env.DB) return;
    const db = createD1Adapter(env.DB);
    const task = handleWorkerScheduledSync(db, env).catch((err) => {
      console.error('Scheduled affiliate sync failed:', err);
    });
    if (ctx?.waitUntil) {
      ctx.waitUntil(task);
    } else {
      await task;
    }
  },
};

