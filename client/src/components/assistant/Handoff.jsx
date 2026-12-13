// "Talk to a person" handoff (spec 3.11): inline form that replaces the composer; "Add to <ref>" confirm afterwards.
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Field, Input, TextArea, Select, Checkbox, Chip, ConfirmDialog, useToast } from '@/components/ui';
import { api } from '@/lib/api.js';
import { useApi } from '@/lib/hooks.js';
import { useAuth } from '@/lib/auth.jsx';
import { contextText } from './shared.js';
import { linkTo } from '@/lib/links.js';

const cut = (s, n = 150) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); if (t.length <= n) return t; const c = t.slice(0, n); const i = c.lastIndexOf(' '); return (i > 40 ? c.slice(0, i) : c).trim(); };

export function HandoffForm({ conv, answer, onDone, onCancel }) {
  const toast = useToast(); const navigate = useNavigate(); const { can } = useAuth();
  const meta = useApi(['enquiries', 'meta'], '/enquiries/meta', undefined, { staleTime: 300_000 });
  const firstQ = conv.messages.find(m => m.role === 'question')?.text || answer?.question || '';
  const draft = answer?.handoffDraft || {};
  const related0 = draft.related || conv.context || null;
  const [f, setF] = useState({ subject: cut(draft.subject || firstQ), category: draft.category || '', note: '', urgent: false, share: true, related: related0 });
  const [errors, setErrors] = useState({}); const [busy, setBusy] = useState(false); const [failed, setFailed] = useState(false);
  const set = (k, v) => { setF(x => ({ ...x, [k]: v })); setErrors(e => ({ ...e, [k]: undefined })); };
  const upTo = answer?.id || [...conv.messages].reverse().find(m => m.role === 'answer' && m.id)?.id;
  const turns = useMemo(() => {
    let n = 0; for (const m of conv.messages) { if (m.role === 'answer') n++; if (m.id && m.id === upTo) break; } return n;
  }, [conv.messages, upTo]);
  const cats = (meta.data?.categories || []).filter(c => c.id !== 'pricing_commercial' || can('commercial.view') || c.id === f.category);

  const submit = async e => {
    e.preventDefault();
    const er = {};
    const s = f.subject.trim();
    if (s.length < 5) er.subject = 'Use at least 5 characters.'; else if (s.length > 150) er.subject = 'Use at most 150 characters.';
    if (!f.category) er.category = 'Choose a category.';
    setErrors(er); if (Object.keys(er).length) return;
    setBusy(true); setFailed(false);
    try {
      const r = await api(`/assistant/conversations/${encodeURIComponent(conv.id)}/handoff`, { method: 'POST', body: {
        subject: s, category: f.category, related: f.related ? { entity: f.related.entity, ref: f.related.ref } : null,
        note: f.note.trim() || null, priority: f.urgent ? 'urgent' : 'normal', shareWithColleagues: f.share, upToMessageId: upTo } });
      const enq = r.enquiry;
      onDone({ enquiry: enq, urgent: f.urgent, upToMessageId: upTo });
      toast(`Enquiry ${enq.ref} sent`, 'success', { label: 'View', onClick: () => navigate(enq.to || linkTo.enquiry(enq.ref)) });
    } catch (err) {
      if (err.fields) {
        const map = { shareWithColleagues: 'share', priority: 'urgent' };
        setErrors(Object.fromEntries(Object.entries(err.fields).map(([k, v]) => [map[k] || k, Array.isArray(v) ? v[0] : v])));
      } else setFailed(true);
    } finally { setBusy(false); }
  };

  return (
    <form onSubmit={submit} className="min-h-0 flex-1 overflow-y-auto border-t border-line bg-surface p-4"
      onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); onCancel(); } }} aria-label="Send to the Zeus team">
      <h3 className="text-section text-ink-900">Send to the Zeus team</h3>
      <p className="mt-0.5 text-small text-ink-500">The Zeus team will reply in Enquiries. This conversation is attached.</p>
      <div className="mt-4 space-y-3">
        <Field label="Subject" required htmlFor="ho-subject" error={errors.subject}>
          <Input id="ho-subject" data-autofocus autoFocus value={f.subject} maxLength={150} onChange={e => set('subject', e.target.value)} invalid={!!errors.subject} />
        </Field>
        <Field label="Category" required htmlFor="ho-cat" error={errors.category}>
          <Select id="ho-cat" value={f.category} onChange={v => set('category', v)} placeholder="Choose a category" options={cats.map(c => ({ value: c.id, label: c.label }))} />
        </Field>
        {f.related && (
          <div>
            <p className="label">Related to</p>
            <Chip onRemove={() => set('related', null)}>{contextText(f.related)}</Chip>
          </div>
        )}
        <Field label="Add a note" htmlFor="ho-note" error={errors.note}>
          <TextArea id="ho-note" rows={3} className="!min-h-[76px]" maxLength={2000} value={f.note} onChange={e => set('note', e.target.value)} placeholder="Anything the team should know" />
        </Field>
        <div>
          <Checkbox checked={f.urgent} onChange={v => set('urgent', v)} label="Urgent" />
          {f.urgent && <p className="ml-7 text-small text-ink-500">Use Urgent only when supply or safety is at risk.</p>}
        </div>
        <Checkbox checked={f.share} onChange={v => set('share', v)} label="Visible to my Circle K colleagues" />
        <p className="text-small text-ink-500">Attached: {turns} {turns === 1 ? 'question and answer' : 'questions and answers'} from this conversation.</p>
        {failed && <p className="text-small text-danger-fg" role="alert">The enquiry could not be sent. Your text is kept. <button type="submit" className="link">Try again</button></p>}
      </div>
      <div className="mt-4 flex items-center justify-end gap-4">
        <Button variant="tertiary" onClick={onCancel}>Cancel</Button>
        <Button type="submit" loading={busy}>Send</Button>
      </div>
    </form>
  );
}

/** "Add to <ref>": posts the new turns to the existing enquiry after a one-line confirm (AST-191). */
export function AppendConfirm({ conv, answer, onClose, onDone }) {
  const toast = useToast();
  const ref = conv.enquiry?.ref;
  return (
    <ConfirmDialog open={!!answer} onClose={onClose} title={`Add to ${ref}?`} confirmLabel="Add"
      message={`The new questions and answers are added to ${ref} as a message.`}
      onConfirm={async () => {
        const r = await api(`/assistant/conversations/${encodeURIComponent(conv.id)}/handoff`, { method: 'POST', body: { note: null, upToMessageId: answer.id } });
        onDone({ enquiry: r.enquiry || conv.enquiry, upToMessageId: answer.id, appended: true });
        toast(`Added to ${ref}`);
      }} />
  );
}
