// Git-tracked Phase 4A.1 (pre-Phase 4B) Cloudflare Worker compatibility fixture.
// Used exclusively by tests/partnerships.test.ts (Test 14) to verify that the
// previously deployed Phase 4A.1 Worker continues serving public, redirect, and
// private partnership admin endpoints cleanly against a D1 database migrated
// forward with 0004_phase4b_assisted_applications.sql.

import { createD1Adapter, type WorkerEnv } from '../../../worker/db.ts';
import { handlePublicRequest } from '../../../worker/publicApi.ts';
import { handleAdminRequest } from '../../../worker/adminApi.ts';
import { authenticateRequest } from '../../../worker/crypto.ts';
import { jsonResponse, withSecurityHeaders } from '../../../worker/http.ts';
import { getWorkerReferenceFxRates } from '../../../worker/marketFeeds.ts';
import { handlePhase4A1PartnershipAdminRequest } from './partnershipApi.ts';

const ADMIN_NO_STORE = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, private',
  Pragma: 'no-cache',
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
};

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
        if (pathname.startsWith('/api/admin/partnerships')) {
          const auth = await authenticateRequest(db, request, env);
          if (!auth.admin) {
            return jsonResponse(
              { error: auth.error || 'Authentication required.' },
              auth.status || 401,
              ADMIN_NO_STORE
            );
          }
          const partnershipRes = await handlePhase4A1PartnershipAdminRequest(
            request,
            url,
            db,
            auth.admin
          );
          if (partnershipRes) {
            const headers = new Headers(partnershipRes.headers);
            headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
            headers.set('Pragma', 'no-cache');
            headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
            return new Response(partnershipRes.body, {
              status: partnershipRes.status,
              statusText: partnershipRes.statusText,
              headers,
            });
          }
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
        console.error('Phase 4A.1 fixture Worker API error on', pathname, err);
        return jsonResponse(
          { error: 'An internal database or server error occurred.' },
          500,
          { 'Cache-Control': 'no-store' }
        );
      }
    }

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
};
