// Profile (spec 4.18, API 6.5.2).
import { Router } from 'express';
import { z } from 'zod';
import { h, parse } from '../lib/http.js';
import * as S from '../services/platform/profile.js';

export const mountPath = '/profile';
const r = Router();

r.get('/', h(async (req, res) => res.json(S.profile(req))));
const patch = z.object({
  firstName: z.string().trim().min(1, 'Enter your first name.').max(60).optional(),
  lastName: z.string().trim().min(1, 'Enter your last name.').max(60).optional(),
  jobTitle: z.string().max(120).nullable().optional(), phone: z.string().max(40).regex(/^[+\d ()\-]*$/, 'Use digits, spaces and + only.').nullable().optional(),
  timezone: z.string().optional(), prefs: z.record(z.any()).optional(),
});
r.patch('/', h(async (req, res) => res.json(S.updateProfile(req, parse(patch, req.body)))));
r.get('/notify-prefs', h(async (req, res) => res.json(S.profile(req).notifyPrefs)));
r.put('/notify-prefs', h(async (req, res) => { S.savePrefs(req, req.body); res.status(204).end(); }));
r.post('/password', h(async (req, res) => {
  S.changePassword(req, parse(z.object({ currentPassword: z.string().min(1, 'Enter your current password.'), newPassword: z.string() }), req.body)); res.status(204).end();
}));
r.get('/sessions', h(async (req, res) => res.json(S.sessions(req))));
r.delete('/sessions/:id', h(async (req, res) => { S.revokeSession(req, req.params.id); res.status(204).end(); }));
r.get('/export', h(async (req, res) => {
  const data = S.exportData(req);
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="zeus360-my-data-${new Date().toISOString().slice(0, 10)}.json"`);
  res.send(JSON.stringify(data, null, 2));
}));

export default r;
