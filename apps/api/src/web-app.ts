import type { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';
import { existsSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';

/**
 * Serves the built web app from the API (single-service demo hosting, WEB_DIST).
 * Hashed files under assets/ are cached for a year; everything else, including the
 * service worker and index.html, is revalidated so new versions reach people.
 * Other GET paths outside /api get index.html (client-side routes).
 */
export function serveWebApp(app: NestExpressApplication, dir: string) {
  const root = resolve(dir);
  const index = join(root, 'index.html');
  if (!existsSync(index)) throw new Error(`WEB_DIST (${root}) has no index.html. Build the web app first.`);
  const immutable = `${sep}assets${sep}`;
  app.useStaticAssets(root, {
    index: false,
    setHeaders: (res, path) => res.setHeader('Cache-Control', path.includes(immutable) ? 'public, max-age=31536000, immutable' : 'no-cache'),
  });
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (req.method !== 'GET' || req.path === '/api' || req.path.startsWith('/api/')) return next();
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(index);
  });
}
