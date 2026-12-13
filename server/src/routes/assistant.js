// Ask Zeus assistant API (docs/ASK-ZEUS-ASSISTANT-DESIGN.md §7). Any signed-in user; every lookup applies the user's own scope.
import { Router } from 'express';
import { h } from '../lib/http.js';
import * as svc from '../services/assistant/service.js';

export const mountPath = '/assistant';
const r = Router();

r.get('/config', h(async (req, res) => res.json(svc.config(req))));
r.post('/privacy-note/seen', h(async (req, res) => { svc.privacySeen(req); res.status(204).end(); }));
r.get('/suggestions', h(async (req, res) => res.json(svc.suggestions(req, req.query))));
r.post('/ask', h(async (req, res) => svc.ask(req, res)));
r.get('/conversations', h(async (req, res) => res.json(svc.listConversations(req))));
r.get('/conversations/:id', h(async (req, res) => res.json(svc.getConversation(req, req.params.id))));
r.delete('/conversations/:id', h(async (req, res) => { svc.deleteConversation(req, req.params.id); res.status(204).end(); }));
r.patch('/conversations/:id', h(async (req, res) => res.json(svc.patchConversation(req, req.params.id, req.body || {}))));
r.post('/conversations/:id/handoff', h(async (req, res) => res.status(201).json(svc.handoff(req, req.params.id, req.body || {}))));
r.put('/messages/:id/feedback', h(async (req, res) => res.json(svc.setFeedback(req, req.params.id, req.body || {}))));
r.post('/messages/:id/flag', h(async (req, res) => { svc.flag(req, req.params.id); res.status(204).end(); }));

export default r;
