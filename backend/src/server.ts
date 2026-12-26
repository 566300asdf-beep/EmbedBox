import fs from 'fs';
import path from 'path';
import express, { Request, Response } from 'express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { config } from './config';
import { initDatabase } from './db';
import { authRouter } from './routes/auth';
import { syncRouter } from './routes/sync';
import { vaultRouter } from './routes/vault';

async function bootstrap(): Promise<void> {
  await initDatabase();

  const app = express();
  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
    }),
  );
  app.use(express.json({ limit: '5mb' }));
  app.use(cookieParser());

  // Public health check
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      app: 'EmbedBox IT-Tools',
      domain: config.appDomain,
      timestamp: new Date().toISOString(),
    });
  });

  // API routes
  app.use('/api/auth', authRouter);
  app.use('/api/sync', syncRouter);
  app.use('/api/vault', vaultRouter);

  // Reject unknown API endpoints as JSON
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'NOT_FOUND', message: 'API endpoint not found' });
  });

  // Serve built frontend static bundle in production/integrated mode
  const frontendDistCandidates = [
    path.resolve(__dirname, '../../frontend/dist'),
    path.resolve(process.cwd(), 'frontend/dist'),
    path.resolve('/app/public'),
  ];
  const staticDir = frontendDistCandidates.find((dir) =>
    fs.existsSync(path.join(dir, 'index.html')),
  );

  if (staticDir) {
    app.use(
      express.static(staticDir, {
        maxAge: '7d',
        setHeaders(res, filePath) {
          if (filePath.endsWith('index.html')) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      }),
    );

    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(staticDir, 'index.html'));
    });
  }

  app.listen(config.port, config.host, () => {
    console.log(`[EmbedBox] Server listening on http://${config.host}:${config.port}`);
    console.log(`[EmbedBox] Target Domain: https://${config.appDomain}`);
    console.log(`[EmbedBox] SQLite DB: ${config.dbPath}`);
    if (staticDir) {
      console.log(`[EmbedBox] Serving static frontend from ${staticDir}`);
    }
    if (config.isDefaultPasswordEnv) {
      console.warn(
        `[EmbedBox] WARNING: Using default admin password (${config.adminUsername} / ${config.adminPassword}). Set ADMIN_PASSWORD in .env before production deployment!`,
      );
    }
  });
}

bootstrap().catch((err) => {
  console.error('[EmbedBox] Fatal startup error:', err);
  process.exit(1);
});
