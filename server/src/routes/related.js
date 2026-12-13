// Related records for record pages and drawers (UI-FLOW-AND-NAVIGATION.md 3.7). GET /related/:entity/:id
import { Router } from 'express';
import { h, notFound, forbidden } from '../lib/http.js';
import { can } from '../auth/permissions.js';
import { related, RELATED_ENTITIES } from '../services/related.js';

export const mountPath = '/related';
const r = Router();

r.get('/:entity/:id', h(async (req, res) => {
  const def = RELATED_ENTITIES[req.params.entity];
  if (!def) throw notFound('Unknown record type.');
  if (!can(req.user, `section.${def.section}`)) throw forbidden();
  res.json(related(req, req.params.entity, req.params.id));
}));

export default r;
