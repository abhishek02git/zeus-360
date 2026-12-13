// Ask Zeus answer log for Zeus reviewers (design §5, permission assistant.review).
import { Router } from 'express';
import { h, sendExport } from '../lib/http.js';
import { requirePermission } from '../auth/auth.js';
import { logList, logDetail, saveReview, logConversation } from '../services/assistant/service.js';

export const mountPath = '/admin/assistant-log';
const r = Router();
r.use(requirePermission('assistant.review'));

r.get('/', h(async (req, res) => {
  if (req.query.format) {
    const { items } = logList({ ...req, query: { ...req.query, page: 1, pageSize: 200 } });
    return sendExport(res, req.query.format, 'assistant-log', [
      { key: 'at', label: 'Time' }, { key: 'userName', label: 'User' }, { key: 'question', label: 'Question' }, { key: 'outcome', label: 'Outcome' },
      { key: 'sourceCount', label: 'Sources' }, { key: 'feedbackText', label: 'Feedback' }, { key: 'enquiryRef', label: 'Enquiry' }, { key: 'reviewText', label: 'Review' }, { key: 'engine', label: 'Engine' }],
    items.map(i => ({ ...i, userName: i.user.name, feedbackText: i.feedback ? `${i.feedback.rating}${i.feedback.reason ? ` · ${i.feedback.reason}` : ''}` : '', reviewText: i.review?.status || '' })));
  }
  res.json(logList(req));
}));
r.get('/conversations/:id', h(async (req, res) => res.json(logConversation(req, req.params.id))));
r.get('/:id', h(async (req, res) => res.json(logDetail(req, req.params.id))));
r.put('/:id/review', h(async (req, res) => res.json(saveReview(req, req.params.id, req.body || {}))));

export default r;
