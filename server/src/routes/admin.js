// Administration (spec 4.19, API 6.5.14). Users: users.manage (zeus_admin or org_admin, AUTH-003);
// audit log: audit.view; settings, reference data, e-mail outbox, sync runs: settings.edit.
import { Router } from 'express';
import { z } from 'zod';
import { h, parse, sendExport } from '../lib/http.js';
import { requirePermission } from '../auth/auth.js';
import { audit } from '../lib/activity.js';
import * as S from '../services/platform/admin.js';

export const mountPath = '/admin';
const r = Router();
const users = requirePermission('users.manage');
const auditView = requirePermission('audit.view');
const settings = requirePermission('settings.edit');

// ───────── users ─────────
r.get('/users/meta', users, h(async (req, res) => res.json(S.userMeta(req))));
r.get('/users', users, h(async (req, res) => {
  if (req.query.format === 'csv' || req.query.format === 'xlsx') {
    const data = S.listUsers(req, { all: true });
    audit(req, 'export', 'user', null, `Exported ${data.total} users`);
    return sendExport(res, req.query.format, 'zeus360-users', [
      { key: 'name', label: 'Name' }, { key: 'email', label: 'E-mail' }, { key: 'org', label: 'Organisation' }, { key: 'roleLabel', label: 'Role' },
      { key: 'marketsText', label: 'Markets' }, { key: 'orgAdmin', label: 'Org admin' }, { key: 'status', label: 'Status' },
      { key: 'lastLoginAt', label: 'Last sign-in' }, { key: 'createdAt', label: 'Created' }],
      data.items.map(u => ({ ...u, org: u.org === 'zeus' ? 'Zeus' : 'Circle K', marketsText: u.allMarkets ? 'All markets' : u.markets.join(', '), orgAdmin: u.orgAdmin ? 'Yes' : 'No' })));
  }
  res.json(S.listUsers(req));
}));
const invite = z.object({
  firstName: z.string().trim().min(1, 'Enter a first name.').max(60), lastName: z.string().trim().min(1, 'Enter a last name.').max(60),
  email: z.string().trim().email('Enter an e-mail address.'), jobTitle: z.string().max(120).optional().nullable(),
  org: z.enum(['circle_k', 'zeus']).optional(), role: z.string(), allMarkets: z.boolean().default(false), markets: z.array(z.string()).default([]),
  orgAdmin: z.boolean().default(false),
});
r.post('/users', users, h(async (req, res) => {
  const b = parse(invite, req.body);
  if (!b.org) b.org = req.user.org;
  res.status(201).json(S.inviteUser(req, b));
}));
r.get('/users/:id', users, h(async (req, res) => res.json(S.getUser(req, Number(req.params.id)))));
const edit = z.object({
  firstName: z.string().trim().min(1).max(60).optional(), lastName: z.string().trim().min(1).max(60).optional(), jobTitle: z.string().max(120).nullable().optional(),
  phone: z.string().max(40).nullable().optional(), role: z.string().optional(), allMarkets: z.boolean().optional(), markets: z.array(z.string()).optional(), orgAdmin: z.boolean().optional(),
});
r.patch('/users/:id', users, h(async (req, res) => res.json(S.editUser(req, Number(req.params.id), parse(edit, req.body)))));
r.post('/users/:id/actions', users, h(async (req, res) => {
  const { action } = parse(z.object({ action: z.enum(['resend_invite', 'deactivate', 'reactivate', 'unlock', 'send_reset']) }), req.body);
  res.json(S.userAction(req, Number(req.params.id), action));
}));

// ───────── audit log ─────────
r.get('/audit-log/facets', auditView, h(async (_req, res) => res.json(S.auditFacets())));
r.get('/audit-log', auditView, h(async (req, res) => {
  if (req.query.format === 'csv' || req.query.format === 'xlsx') {
    const data = S.auditLog(req, { everything: true });
    audit(req, 'export', 'audit_log', null, `Exported ${data.items.length} audit rows`);
    return sendExport(res, req.query.format, 'zeus360-audit-log', [
      { key: 'at', label: 'Time (UTC)' }, { key: 'user', label: 'User' }, { key: 'userEmail', label: 'E-mail' }, { key: 'org', label: 'Organisation' },
      { key: 'action', label: 'Action' }, { key: 'entity', label: 'Entity type' }, { key: 'entityId', label: 'Entity reference' }, { key: 'summary', label: 'Summary' },
      { key: 'ip', label: 'IP address' }, { key: 'beforeText', label: 'Before' }, { key: 'afterText', label: 'After' }],
      data.items.map(a => ({ ...a, beforeText: a.before ? JSON.stringify(a.before) : '', afterText: a.after ? JSON.stringify(a.after) : '' })));
  }
  res.json(S.auditLog(req));
}));

// ───────── settings & KPI definitions ─────────
r.get('/settings', settings, h(async (_req, res) => res.json(S.getSettings())));
r.put('/settings', settings, h(async (req, res) => res.json(S.putSettings(req, req.body))));
r.get('/kpi-definitions', settings, h(async (_req, res) => res.json(S.kpiDefinitions())));
const kpi = z.object({ target: z.number().nullable().optional(), targetOp: z.enum(['>=', '<=', '=']).optional(), amberMargin: z.number().nullable().optional(),
  goodDirection: z.enum(['up', 'down']).optional(), mode: z.enum(['seed', 'computed']).optional() });
r.put('/kpi-definitions/:metric', settings, h(async (req, res) => res.json(S.putKpi(req, req.params.metric, parse(kpi, req.body)))));

// ───────── reference data ─────────
r.get('/reference', settings, h(async (_req, res) => res.json({ tables: S.REFERENCE_TABLES })));
r.get('/reference/:table', settings, h(async (req, res) => res.json(S.referenceList(req.params.table))));
r.post('/reference/:table', settings, h(async (req, res) => res.status(201).json(S.referenceCreate(req, req.params.table, req.body || {}))));
r.patch('/reference/:table/:id', settings, h(async (req, res) => res.json(S.referenceUpdate(req, req.params.table, req.params.id, req.body || {}))));

// ───────── e-mail outbox, sync runs ─────────
r.get('/email-outbox', settings, h(async (req, res) => res.json(S.emailOutbox(req))));
r.post('/email-test', settings, h(async (req, res) => { S.emailTest(req, req.body?.to); res.status(204).end(); }));
r.get('/sync-runs', settings, h(async (req, res) => res.json(S.syncRuns(req))));

export default r;
