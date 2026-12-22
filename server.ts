import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { createServer as createViteServer } from 'vite';
import type Database from 'better-sqlite3';
import { initDatabase } from './server/db/schema.ts';
import { seedDatabaseIfEmpty } from './server/db/seed.ts';
import { createPublicRouter } from './server/routes/publicRoutes.ts';
import { createAdminRouter } from './server/routes/adminRoutes.ts';
import { createIntegrationRouter } from './server/routes/integrationRoutes.ts';

export function createApp(customDbPath?: string): { app: express.Express; db: Database.Database } {
  const db = initDatabase(customDbPath);
  seedDatabaseIfEmpty(db);

  const app = express();
  app.disable('x-powered-by');
  app.use(
    express.json({
      limit: '2mb',
      verify: (req, _res, buf) => {
        (req as any).rawBody = buf.toString('utf8');
      },
    })
  );

  // Baseline security headers compatible with AI Studio iframe preview
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    if (req.path === '/admin' || req.path.startsWith('/admin/') || req.path.startsWith('/api/admin')) {
      const applyAdminHeaders = () => {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
        res.setHeader('Pragma', 'no-cache');
        res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
      };
      applyAdminHeaders();
      const origWriteHead = res.writeHead.bind(res);
      res.writeHead = ((...args: any[]) => {
        applyAdminHeaders();
        return (origWriteHead as any)(...args);
      }) as typeof res.writeHead;
    }
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'Your Market Gateway' });
  });

  app.use(createPublicRouter(db));
  app.use(createAdminRouter(db));
  app.use(createIntegrationRouter(db));

  return { app, db };
}

async function startServer() {
  const { app } = createApp();
  const port = Number(process.env.PORT || 3000);
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'Endpoint not found.' });
        return;
      }
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        next();
      }
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Your Market Gateway running on http://0.0.0.0:${port}`);
  });
}

const isDirectRun =
  process.argv[1] &&
  (process.argv[1].endsWith('server.ts') || process.argv[1].endsWith('server.js'));

if (isDirectRun) {
  startServer();
}
