// Notifications (spec 4.17, API 6.5.13). Header bell uses GET /notifications?pageSize=8, POST /read-all, POST /:id/read.
import { Router } from 'express';
import { z } from 'zod';
import { h, parse } from '../lib/http.js';
import * as S from '../services/platform/notifications.js';
import { savePrefs } from '../services/platform/profile.js';

export const mountPath = '/notifications';
const r = Router();

r.get('/', h(async (req, res) => res.json(S.listNotifications(req))));
r.get('/count', h(async (req, res) => res.json(S.unreadCount(req))));
r.get('/alerts', h(async (req, res) => res.json(S.listAlerts(req))));
r.get('/preferences', h(async (req, res) => res.json(S.preferences(req))));
r.put('/preferences', h(async (req, res) => { savePrefs(req, req.body); res.json(S.preferences(req)); }));

r.post('/read', h(async (req, res) => {
  const b = parse(z.object({ ids: z.array(z.number()).optional(), all: z.boolean().optional() }), req.body || {});
  S.markRead(req, b); res.status(204).end();
}));
r.post('/read-all', h(async (req, res) => { S.markRead(req, { all: true }); res.status(204).end(); }));
r.post('/:id/read', h(async (req, res) => { S.markRead(req, { ids: [Number(req.params.id)] }); res.status(204).end(); }));
r.post('/:id/unread', h(async (req, res) => { S.markUnread(req, req.params.id); res.status(204).end(); }));

export default r;
