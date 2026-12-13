// Price notice drawer (COM-041): covering text, lines, evidence, thread, workflow actions (5.11).
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { CheckCheck, MessageSquareWarning, Send, Undo2, Pencil } from 'lucide-react';
import { Drawer, RelatedPanel, StatusBadge, Button, ConfirmDialog, Modal, Field, TextArea, DefList, Timeline, ThreadMessage, DocRow, SectionHeader, useToast } from '@/components/ui';
import { api } from '@/lib/api.js';
import { useApi } from '@/lib/hooks.js';
import { useAuth } from '@/lib/auth.jsx';
import { money, date, num } from '@/lib/format.js';
import { Link } from 'react-router-dom';
import { ChangePct } from './Section.jsx';
import { DrawerAsync } from '@/components/supply/common.jsx';
import { linkTo } from '@/lib/links.js';
import { NoticeForm } from './NoticeForm.jsx';

export function NoticeDrawer({ noticeRef, onClose, asAt, steps }) {
  const q = useApi(['price-notices', 'detail', noticeRef], `/price-notices/${noticeRef}`, undefined, { enabled: !!noticeRef });
  const n = q.data;
  return (
    <Drawer {...steps} open={!!noticeRef} onClose={onClose} width={760} title={n ? `${n.ref} · ${n.title}` : noticeRef}
      subtitle={n ? `Effective ${date(n.effective)}${n.revision > 1 ? ` · Revised ${date(n.revisedAt)} (revision ${n.revision})` : ''}` : null}
      footer={n && <NoticeActions n={n} asAt={asAt} />}>
      {noticeRef && <DrawerAsync q={q} onClose={onClose} noun="price notice" id={noticeRef}>{d => <NoticeBody n={d} />}</DrawerAsync>}
    </Drawer>
  );
}

function NoticeBody({ n }) {
  const qc = useQueryClient(); const toast = useToast();
  const [text, setText] = useState(''); const [busy, setBusy] = useState(false);
  const post = async () => {
    if (!text.trim()) return;
    setBusy(true);
    try { await api(`/price-notices/${n.ref}/comments`, { method: 'POST', body: { body: text } }); setText(''); qc.invalidateQueries({ queryKey: ['price-notices'] }); }
    catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  };
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge status={n.status} />
        {n.blocked && <StatusBadge status="action_required" label="Not applied – query open on effective date" />}
        {n.shortNotice && <StatusBadge status="warning" tone="warning" label="Shorter notice agreed" title={n.shortNoticeNote} />}
      </div>
      <DefList cols={2} rows={[
        ['Issued', n.issuedAt ? date(n.issuedAt) : 'Not issued'], ['Effective date', date(n.effective)],
        ['Products', num(n.products)], ['Average change', n.avgChangePct == null ? '–' : `${n.avgChangePct > 0 ? '+' : ''}${n.avgChangePct}%`],
        ['Acknowledged', n.acknowledgedAt ? `${n.acknowledgedBy}, ${date(n.acknowledgedAt)}` : '–'],
        ['Notice period', n.noticeDays != null ? `${n.noticeDays} days (${n.agreement?.title})` : '–'],
        n.withdrawnReason && ['Withdrawn – reason', n.withdrawnReason],
      ]} />
      {n.reason && <section><h3 className="mb-1 text-subtitle text-ink-900">Reason and basis</h3><p className="whitespace-pre-line text-body text-ink-700">{n.reason}</p></section>}
      <section>
        <h3 className="mb-2 text-subtitle text-ink-900">Lines</h3>
        <div className="overflow-x-auto"><table className="w-full text-body">
          <thead><tr className="border-b border-line bg-blue-50 text-left text-caption font-semibold text-ink-900">
            <th className="h-9 px-3">SKU</th><th className="px-3">Product</th><th className="px-3 text-right">{n.status === 'effective' ? 'Previous' : 'Current'} price</th><th className="px-3 text-right">New price</th><th className="px-3 text-right">Change</th><th className="px-3">Effective</th>
          </tr></thead>
          <tbody>{n.lines.map(l => (
            <tr key={l.id} className="h-10 border-b border-line-soft last:border-0">
              <td className="px-3 font-semibold"><Link to={linkTo.product(l.sku, 'pricing')} className="text-blue-600 hover:underline">{l.sku}</Link></td><td className="px-3">{l.name}</td>
              <td className="tnum px-3 text-right">{money(l.currentPrice) ?? 'To confirm'}</td><td className="tnum px-3 text-right font-semibold">{money(l.newPrice)}</td>
              <td className="px-3 text-right"><ChangePct value={l.changePct} /></td><td className="px-3">{date(l.effective)}</td>
            </tr>))}</tbody>
        </table></div>
        <p className="mt-1 text-caption text-ink-500">Prices per case. Increases are shown in red, reductions in green.</p>
      </section>
      {(n.documents.length > 0 || n.attachments.length > 0) && (
        <section><h3 className="mb-1 text-subtitle text-ink-900">Evidence</h3>
          {n.documents.map(d => <DocRow key={d.id} doc={d} />)}
          {n.attachments.map(a => <p key={a.id} className="text-body text-ink-700">{a.fileName}</p>)}
        </section>
      )}
      <section>
        <SectionHeader title="Discussion" as="h3" count={n.comments.length} countTone="neutral" />
        {n.comments.length ? n.comments.map(c => <ThreadMessage key={c.id} m={c} />) : <p className="text-body text-ink-500">No comments yet.</p>}
        {n.status !== 'draft' && (
          <div className="mt-3">
            <Field label="Add a comment" htmlFor="pn-comment"><TextArea id="pn-comment" rows={2} value={text} onChange={e => setText(e.target.value)} /></Field>
            <div className="mt-2 flex justify-end"><Button size="sm" variant="secondary" icon={Send} loading={busy} disabled={!text.trim()} onClick={post}>Post comment</Button></div>
          </div>
        )}
      </section>
      <section><h3 className="mb-2 text-subtitle text-ink-900">History</h3><Timeline events={n.events} /></section>
      <RelatedPanel compact groups={[
        { key: 'prices', label: 'Price list', items: n.lines.map(l => ({ to: linkTo.price(l.sku), title: l.sku, sub: `Price history · ${l.name}` })) },
        n.agreement && { key: 'agreement', label: 'Agreement', items: [{ to: linkTo.agreement(n.agreement.id), title: n.agreement.title }] },
      ]} />
    </div>
  );
}

function NoticeActions({ n, asAt }) {
  const qc = useQueryClient(); const toast = useToast(); const { can } = useAuth();
  const [dlg, setDlg] = useState(null); const [comment, setComment] = useState(''); const [busy, setBusy] = useState(false);
  const go = async (to, c) => {
    const d = await api(`/price-notices/${n.ref}/transitions`, { method: 'POST', body: { to, comment: c || null } });
    qc.invalidateQueries({ queryKey: ['price-notices'] }); qc.invalidateQueries({ queryKey: ['commercial'] }); qc.invalidateQueries({ queryKey: ['prices'] });
    toast({ issued: `${n.ref} issued`, acknowledged: 'Receipt acknowledged', queried: 'Query sent to Zeus', withdrawn: `${n.ref} withdrawn` }[to]);
    return d;
  };
  const allowed = Object.fromEntries(n.allowedTransitions.map(t => [t.to, t]));
  const editable = can('prices.publish') && ['draft', 'queried'].includes(n.status);
  if (!n.allowedTransitions.length && !editable) return null;
  return (
    <>
      {allowed.withdrawn && <Button variant="tertiary" icon={Undo2} onClick={() => setDlg('withdrawn')}>Withdraw</Button>}
      {editable && <Button variant="secondary" icon={Pencil} onClick={() => setDlg('edit')}>{n.status === 'queried' ? 'Revise lines' : 'Edit'}</Button>}
      {allowed.queried && <Button variant="secondary" icon={MessageSquareWarning} onClick={() => setDlg('queried')}>Query</Button>}
      {allowed.acknowledged && <Button icon={CheckCheck} onClick={() => setDlg('acknowledged')}>Acknowledge receipt</Button>}
      {allowed.issued && <Button icon={Send} onClick={() => { setComment(''); setDlg('issued'); }}>{allowed.issued.label}</Button>}

      <ConfirmDialog open={dlg === 'acknowledged'} onClose={() => setDlg(null)} title="Acknowledge receipt" confirmLabel="Acknowledge receipt"
        message={`This records that Circle K has received and read ${n.ref} (${n.products} products, effective ${date(n.effective)}). Whether acknowledgement is acceptance is a matter for the agreement.`}
        onConfirm={() => go('acknowledged')} />
      <ConfirmDialog open={dlg === 'queried'} onClose={() => setDlg(null)} title={`Query ${n.ref}`} confirmLabel="Send query" reason reasonLabel="Your query"
        message="Zeus will reply in the discussion. A notice still queried on its effective date does not take effect." onConfirm={c => go('queried', c)} />
      <ConfirmDialog open={dlg === 'withdrawn'} onClose={() => setDlg(null)} title={`Withdraw ${n.ref}`} confirmLabel="Withdraw notice" danger reason
        message="Circle K is notified. A withdrawn notice cannot be reissued." onConfirm={c => go('withdrawn', c)} />
      <Modal open={dlg === 'issued'} onClose={() => setDlg(null)} width={520} title={n.status === 'queried' ? 'Respond and re-issue' : `Issue ${n.ref}`}
        footer={<><Button variant="tertiary" onClick={() => setDlg(null)}>Cancel</Button>
          <Button loading={busy} onClick={async () => { setBusy(true); try { await go('issued', comment); setDlg(null); } catch (e) { toast(e.message, 'error'); } finally { setBusy(false); } }}>
            {n.status === 'queried' ? 'Send reply and re-issue' : 'Issue to Circle K'}</Button></>}>
        <p className="text-body text-ink-700">{n.status === 'queried' ? 'Your reply is added to the discussion and the notice returns to Issued. Use "Revise lines" first to change prices.' : `Circle K category managers are notified. Effective ${date(n.effective)}.`}</p>
        {n.status === 'queried' && <Field className="mt-4" label="Reply to the query" htmlFor="pn-reply"><TextArea id="pn-reply" rows={3} value={comment} onChange={e => setComment(e.target.value)} /></Field>}
      </Modal>
      <NoticeForm open={dlg === 'edit'} onClose={() => setDlg(null)} notice={n} asAt={asAt} />
    </>
  );
}
