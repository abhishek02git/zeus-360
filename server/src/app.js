// Express application: middleware order per API-003, auto-mounted domain routers.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import express from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import { authRouter, authenticate } from './auth/auth.js';
import { errorMiddleware, ApiError } from './lib/http.js';

const here = path.dirname(fileURLToPath(import.meta.url));

export async function createApp() {
  const app = express();
  app.disable('x-powered-by');
  // Behind a reverse proxy (nginx, Caddy, a load balancer) set TRUST_PROXY, e.g. 1 or 'loopback, 172.16.0.0/12'.
  const tp = process.env.TRUST_PROXY;
  app.set('trust proxy', tp === undefined ? 'loopback' : /^\d+$/.test(tp) ? Number(tp) : tp === 'true' ? true : tp);
  app.use((req, res, next) => { req.id = req.get('x-request-id') || crypto.randomUUID(); res.setHeader('X-Request-Id', req.id); next(); });
  app.use(helmet({ contentSecurityPolicy: false, crossOriginResourcePolicy: { policy: 'same-site' } }));
  app.use(express.json({ limit: '2mb' }));
  app.use(cookieParser());

  const api = express.Router();
  api.get('/health', (_req, res) => res.json({ ok: true }));
  api.use('/auth/login', rateLimit({ windowMs: 15 * 60e3, limit: process.env.NODE_ENV === 'production' ? 30 : 500, standardHeaders: true, legacyHeaders: false,
    handler: (_req, _res, next) => next(new ApiError(429, 'rate_limited', 'Too many attempts. Wait a few minutes.')) }));
  api.use('/auth', authRouter);

  // Everything below requires a session.
  api.use(authenticate);
  api.use((req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });

  // Domain routers: each file in routes/ exports `mountPath` and a default Router.
  const routesDir = path.join(here, 'routes');
  for (const f of fs.readdirSync(routesDir).filter(f => f.endsWith('.js')).sort()) {
    const mod = await import(pathToFileURL(path.join(routesDir, f)).href);
    if (!mod.default || !mod.mountPath) { console.warn(`routes/${f}: missing mountPath or default export, skipped`); continue; }
    api.use(mod.mountPath, mod.default);
  }
  api.use((_req, _res, next) => next(new ApiError(404, 'not_found', 'No such API route.')));

  app.use('/api/v1', api);

  // Serve the built client in production.
  const dist = path.join(here, '..', '..', 'client', 'dist');
  if (fs.existsSync(dist)) {
    app.use(express.static(dist, { index: false, maxAge: '1h' }));
    app.get('*', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
  }
  app.use(errorMiddleware);
  return app;
}
