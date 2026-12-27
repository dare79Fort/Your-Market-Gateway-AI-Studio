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
import { isPublicDocument, productionRedirect, renderPublicHtml, resolvePublicPage } from './seo.ts';
import { canonicalPath, CANONICAL_ORIGIN } from '../shared/seo/urls.ts';
import { runEvidenceFreshnessMonitoring } from '../shared/governance/monitoring.ts';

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

    const method = request.method.toUpperCase();
    const redirect = productionRedirect(url, method);
    if (redirect) return new Response(null, { status: 301, headers: { Location: redirect } });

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
      // Public document responses need a real initial HTML document, not an empty SPA shell.
      // Always fetch the compiled root shell through the binding (no user query, cookie or conditional headers).
      if (['GET', 'HEAD'].includes(method) && isPublicDocument(pathname)) {
        try {
          const path = canonicalPath(pathname);
          const p = await resolvePublicPage(path, env.DB ? createD1Adapter(env.DB) : undefined);
          if (p?.redirect) return new Response(null, { status: 301, headers: { Location: CANONICAL_ORIGIN + p.redirect + url.search } });
          const shell = await env.ASSETS.fetch(new URL('/', url));
          if (!shell.ok || !(shell.headers.get('Content-Type') || '').includes('text/html')) {
            throw new Error('Compiled HTML shell unavailable');
          }
          const headers = withSecurityHeaders(shell.headers);
          for (const h of ['Content-Length', 'Content-Encoding', 'ETag', 'Last-Modified', 'Content-Range', 'Accept-Ranges']) headers.delete(h);
          // Never cache one route's rewritten shell under another route, or cache user data.
          headers.set('Cache-Control', 'no-cache');
          headers.set('Content-Type', 'text/html; charset=utf-8');
          if (!p || p.noindex) headers.set('X-Robots-Tag', 'noindex, follow');
          // A preview or workers.dev deployment must not become a second indexable host.
          if (url.origin !== CANONICAL_ORIGIN) headers.set('X-Robots-Tag', 'noindex, follow');
          const html = renderPublicHtml(await shell.text(), path, p);
          return new Response(method === 'HEAD' ? null : html, { status: p ? 200 : 404, headers });
        } catch (error) {
          console.error('Public HTML render failed', pathname, error);
          return new Response(method === 'HEAD' ? null : 'Public research temporarily unavailable. Please try again shortly.', {
            status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'Retry-After': '60' },
          });
        }
      }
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
   * Cloudflare Workers Cron Trigger handler for scheduled affiliate reporting synchronisation
   * and daily-gated Phase 4B.7 evidence freshness & official source monitoring.
   * Free-tier friendly: affiliate sync runs per provider interval; evidence monitoring self-gates
   * to at most once every 24 hours with conservative batch/subrequest limits and zero authoritative mutations.
   */
  async scheduled(
    _event: { scheduledTime?: number; cron?: string },
    env: WorkerEnv,
    ctx?: { waitUntil?: (promise: Promise<unknown>) => void }
  ): Promise<void> {
    if (!env.DB) return;
    const db = createD1Adapter(env.DB);
    const task = Promise.allSettled([
      handleWorkerScheduledSync(db, env).catch((err) => {
        console.error('Scheduled affiliate sync failed:', err);
      }),
      runEvidenceFreshnessMonitoring(db, {
        triggerType: 'scheduled',
        enforceDailyCadence: true,
        batchSize: 12,
      }).catch((err) => {
        console.error('Scheduled evidence freshness monitor failed:', err);
      }),
    ]);
    if (ctx?.waitUntil) {
      ctx.waitUntil(task);
    } else {
      await task;
    }
  },
};

