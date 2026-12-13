// Administration → Users (spec 4.19.1 ADM-001..004, lifecycle 5.13). /admin/users/:id opens the user drawer; ?invite=1 the invite modal.
import { useEffect, useState } from 'react';
import { useNavigate, useParams, useLocation } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import {
  Card, DataTable, Drawer, Modal, ConfirmDialog, Field, Input, Select, Checkbox, Button, StatusBadge, DefList, Async, Timeline,
  SearchInput, useToast, SectionHeader, drawerSteps } from '@/components/ui';
import { api, download } from '@/lib/api.js';
import { useAuth } from '@/lib/auth.jsx';
import { backIfPrevious } from '@/lib/nav.js';
import { useApi, useListParams, useParam } from '@/lib/hooks.js';
import { dateTime, ago } from '@/lib/format.js';
import { AdminHeader, AdminFooter, MarketPicker } from '@/components/platform/AdminShell.jsx';
import { linkTo } from '@/lib/links.js';

const STATUSES = [{ value: 'invited', label: 'Invited' }, { value: 'active', label: 'Active' }, { value: 'locked', label: 'Locked' }, { value: 'deactivated', label: 'Deactivated' }];

export default function Users() {
  const { id } = useParams(); const navigate = useNavigate(); const loc = useLocation();
  const [p, setP] = useListParams({ org: '', role: '', market: '', status: '', q: '', sort: '', page: '' });
  const [invite, setInvite] = useParam('invite', '');
  const meta = useApi(['admin', 'users', 'meta'], '/admin/users/meta', undefined, { staleTime: 300_000 });
  const query = { org: p.org || undefined, role: p.role || undefined, market: p.market || undefined, status: p.status || undefined, q: p.q || undefined, sort: p.sort || undefined, page: p.page || undefined };
  const q = useApi(['admin', 'users', 'list'], '/admin/users', query, { placeholderData: prev => prev });
  const m = meta.data;
  const columns = [
    { key: 'name', label: 'Name', sortable: true, render: u => <span className="whitespace-nowrap">{u.name}</span> },
    { key: 'email', label: 'E-mail', sortable: true },
    { key: 'org', label: 'Organisation', sortable: true, render: u => <span className="whitespace-nowrap">{u.org === 'zeus' ? 'Zeus' : 'Circle K'}</span> },
    { key: 'role', label: 'Role', sortable: true, render: u => <span className="whitespace-nowrap">{u.roleLabel}</span> },
    { key: 'markets', label: 'Markets', render: u => <span className="whitespace-nowrap">{u.allMarkets ? 'All' : u.markets.join(', ')}</span> },
    { key: 'orgAdmin', label: 'Org admin', align: 'center', render: u => u.orgAdmin ? 'Yes' : 'No' },
    { key: 'status', label: 'Status', sortable: true, render: u => <StatusBadge status={u.status} /> },
    { key: 'lastLoginAt', label: 'Last sign-in', sortable: true, render: u => u.lastLoginAt ? <span className="whitespace-nowrap" title={dateTime(u.lastLoginAt)}>{ago(u.lastLoginAt)}</span> : <span className="text-ink-400">Never</span> },
    { key: 'createdAt', label: 'Created', sortable: true, render: u => <span className="whitespace-nowrap">{dateTime(u.createdAt)?.split(',')[0]}</span> },
  ];
  return (
    <>
      <AdminHeader active="users" actions={<Button icon={Plus} onClick={() => setInvite('1')}>Invite user</Button>}
        description={m && !m.superAdmin ? `Manage the ${m.orgs[0] === 'zeus' ? 'Zeus' : 'Circle K'} users of the portal (organisation admin)` : undefined} />
      <Card>
        <DataTable columns={columns} data={q.data} loading={q.isLoading} error={q.error} onRetry={q.refetch}
          sort={p.sort} onSort={s => setP({ sort: s })} onPage={n => setP({ page: String(n) })} compact
          rowTo={u => `${linkTo.user(u.id)}${loc.search}`} selectedKey={id ? Number(id) : null}
          onExport={() => download('/admin/users', { ...query, format: 'csv', page: undefined })} exportLabel="Export CSV"
          toolbar={<div className="flex flex-wrap items-center gap-2">
            <SearchInput key={p.q} value={p.q} onChange={v => setP({ q: v })} placeholder="Name, e-mail or job title" className="w-56 [&_.field]:h-8 [&_.field]:text-small" />
            {m?.superAdmin && <div className="w-36"><Select aria-label="Organisation" value={p.org} onChange={v => setP({ org: v })} placeholder="All organisations" options={[{ value: 'circle_k', label: 'Circle K' }, { value: 'zeus', label: 'Zeus' }]} className="h-8" /></div>}
            <div className="w-48"><Select aria-label="Role" value={p.role} onChange={v => setP({ role: v })} placeholder="All roles" options={(m?.roles || []).map(r => ({ value: r.id, label: r.label }))} className="h-8" /></div>
            <div className="w-36"><Select aria-label="Market" value={p.market} onChange={v => setP({ market: v })} placeholder="All markets" options={(m?.markets || []).map(x => ({ value: x.code, label: x.name }))} className="h-8" /></div>
            <div className="w-36"><Select aria-label="Status" value={p.status} onChange={v => setP({ status: v })} placeholder="All statuses" options={STATUSES} className="h-8" /></div>
          </div>} />
      </Card>
      <UserDrawer id={id} meta={m} steps={drawerSteps(q.data, id, r => r.id, v => navigate(`${linkTo.user(v)}${loc.search}`, { replace: true }))} onClose={() => { if (!backIfPrevious(navigate, `/admin/users${loc.search}`)) navigate(`/admin/users${loc.search}`, { replace: true }); }} />
      <InviteModal open={invite === '1'} meta={m} onClose={() => setInvite('')} onDone={u => { setInvite(''); navigate(linkTo.user(u.id)); }} />
      <AdminFooter />
    </>
  );
}

function InviteModal({ open, meta, onClose, onDone }) {
  const blank = { firstName: '', lastName: '', email: '', jobTitle: '', org: '', role: '', allMarkets: false, markets: [], orgAdmin: false };
  const [f, setF] = useState(blank); const [err, setErr] = useState({}); const [busy, setBusy] = useState(false); const [result, setResult] = useState(null);
  const toast = useToast(); const qc = useQueryClient();
  useEffect(() => { if (open) { setF({ ...blank, org: meta?.orgs?.[0] || 'circle_k' }); setErr({}); setResult(null); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const roles = (meta?.roles || []).filter(r => r.org === f.org);
  const submit = async () => {
    setBusy(true); setErr({});
    try {
      const r = await api('/admin/users', { method: 'POST', body: { ...f, jobTitle: f.jobTitle || null } });
      qc.invalidateQueries({ queryKey: ['admin', 'users'] }); toast(`Invitation queued for ${r.email}`); setResult(r);
    } catch (e) { setErr(e.fields || { _: e.message }); } finally { setBusy(false); }
  };
  const url = result ? `${window.location.origin}${result.inviteUrl}` : '';
  return (
    <Modal open={open} onClose={onClose} title={result ? 'Invitation created' : 'Invite user'} width={640}
      footer={result ? <><Button variant="secondary" onClick={() => navigator.clipboard?.writeText(url).then(() => toast('Link copied'))}>Copy link</Button><Button onClick={() => onDone(result)}>Open user</Button></>
        : <><Button variant="tertiary" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={submit}>Send invitation</Button></>}>
      {result ? (
        <div className="space-y-3">
          <p className="text-body text-ink-700">An invitation e-mail to <strong>{result.email}</strong> was added to the outbox. E-mail delivery is not configured in this environment, so copy the link below and send it yourself. It is valid for 7 days.</p>
          <Input readOnly value={url} onFocus={e => e.target.select()} aria-label="Invitation link" />
        </div>
      ) : (
        <div className="space-y-4">
          {err._ && <p className="text-small text-danger-fg" role="alert">{err._}</p>}
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="First name" required htmlFor="inv-first" error={err.firstName}><Input id="inv-first" value={f.firstName} onChange={e => setF({ ...f, firstName: e.target.value })} data-autofocus /></Field>
            <Field label="Last name" required htmlFor="inv-last" error={err.lastName}><Input id="inv-last" value={f.lastName} onChange={e => setF({ ...f, lastName: e.target.value })} /></Field>
            <Field label="E-mail" required htmlFor="inv-email" error={err.email}><Input id="inv-email" type="email" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} /></Field>
            <Field label="Job title" htmlFor="inv-title"><Input id="inv-title" value={f.jobTitle} onChange={e => setF({ ...f, jobTitle: e.target.value })} /></Field>
            <Field label="Organisation" htmlFor="inv-org" help={meta?.superAdmin ? undefined : 'Organisation admins invite users of their own organisation.'}>
              <Select id="inv-org" value={f.org} disabled={!meta?.superAdmin} onChange={v => setF({ ...f, org: v, role: '', orgAdmin: false })} options={(meta?.orgs || []).map(o => ({ value: o, label: o === 'zeus' ? 'Zeus' : 'Circle K' }))} />
            </Field>
            <Field label="Role" required htmlFor="inv-role" error={err.role}>
              <Select id="inv-role" value={f.role} onChange={v => setF({ ...f, role: v })} placeholder="Choose a role" options={roles.map(r => ({ value: r.id, label: r.label }))} />
            </Field>
          </div>
          <MarketPicker markets={meta?.markets || []} allMarkets={f.allMarkets} selected={f.markets} canAll={meta?.canGrantAllMarkets} error={err.markets}
            onChange={(all, sel) => setF({ ...f, allMarkets: all, markets: sel })} />
          {(f.org === 'circle_k' || meta?.superAdmin) && <Checkbox checked={f.orgAdmin} onChange={v => setF({ ...f, orgAdmin: v })} label="Organisation admin — can invite and manage users of this organisation" />}
        </div>
      )}
    </Modal>
  );
}

const ACTION = {
  resend_invite: { label: 'Resend invitation', confirm: 'A new invitation link is created and the old one stops working.' },
  deactivate: { label: 'Deactivate', danger: true, confirm: 'The user can no longer sign in and all their sessions end at once. Their records stay, shown with their name.' },
  reactivate: { label: 'Reactivate', confirm: 'The user can sign in again (or receives a new invitation if they never accepted one).' },
  unlock: { label: 'Unlock', confirm: 'Clears the failed sign-in count so the user can try again at once.' },
  send_reset: { label: 'Send password reset', confirm: 'The user receives a link valid for 1 hour to choose a new password.' },
};

function UserDrawer({ id, meta, onClose, steps }) {
  const { can } = useAuth();
  const q = useApi(['admin', 'users', 'detail', id], `/admin/users/${id}`, undefined, { enabled: !!id });
  const u = q.data;
  return (
    <Drawer {...steps} open={!!id} onClose={onClose} width={640} title={u ? u.name : 'User'} subtitle={u ? `${u.email} · ${u.roleLabel}` : undefined}
      footer={u && can('audit.view') && <Button variant="secondary" to={`/admin/audit-log?user=${u.id}`}>Activity in audit log</Button>}>
      <Async q={q}>{data => <UserDetail key={`${data.id}-${data.updatedAt}`} u={data} meta={meta} />}</Async>
    </Drawer>
  );
}

function UserDetail({ u, meta }) {
  const toast = useToast(); const qc = useQueryClient();
  const [f, setF] = useState({ firstName: u.firstName, lastName: u.lastName, jobTitle: u.jobTitle || '', phone: u.phone || '', role: u.role, allMarkets: u.allMarkets, markets: u.allMarkets ? [] : u.markets, orgAdmin: u.orgAdmin });
  const [err, setErr] = useState({}); const [busy, setBusy] = useState(false); const [act, setAct] = useState(null); const [link, setLink] = useState(null);
  const roles = (meta?.roles || []).filter(r => r.org === u.org);
  const refresh = r => { qc.setQueryData(['admin', 'users', 'detail', String(u.id), undefined], r); qc.invalidateQueries({ queryKey: ['admin', 'users'] }); };
  const save = async () => {
    setBusy(true); setErr({});
    try {
      const body = { ...f, jobTitle: f.jobTitle || null, phone: f.phone || null };
      if (u.isSelf) { delete body.role; delete body.orgAdmin; }
      const r = await api(`/admin/users/${u.id}`, { method: 'PATCH', body }); refresh(r); toast('User saved');
    } catch (e) { setErr(e.fields || {}); toast(e.message, 'error'); } finally { setBusy(false); }
  };
  const run = async action => {
    const r = await api(`/admin/users/${u.id}/actions`, { method: 'POST', body: { action } });
    refresh(r); toast(`${ACTION[action].label}: done`);
    if (r.inviteUrl || r.resetUrl) setLink(`${window.location.origin}${r.inviteUrl || r.resetUrl}`);
  };
  const dirty = JSON.stringify(f) !== JSON.stringify({ firstName: u.firstName, lastName: u.lastName, jobTitle: u.jobTitle || '', phone: u.phone || '', role: u.role, allMarkets: u.allMarkets, markets: u.allMarkets ? [] : u.markets, orgAdmin: u.orgAdmin });
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2"><StatusBadge status={u.status} /><span className="text-small text-ink-500">{u.org === 'zeus' ? 'Zeus' : 'Circle K'}</span>{u.orgAdmin && <span className="text-small text-ink-500">Organisation admin</span>}{u.isSelf && <span className="text-small text-ink-500">This is you</span>}</div>
      {u.allowedActions.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {u.allowedActions.map(a => <Button key={a} size="sm" variant={ACTION[a].danger ? 'danger' : 'secondary'} onClick={() => setAct(a)}>{ACTION[a].label}</Button>)}
        </div>
      )}
      {link && (
        <div className="rounded-md border border-line p-3">
          <p className="mb-2 text-small text-ink-700">E-mail is queued in the outbox only. Copy this link and send it to the user:</p>
          <div className="flex gap-2"><Input readOnly value={link} onFocus={e => e.target.select()} aria-label="Link" /><Button size="sm" variant="secondary" onClick={() => navigator.clipboard?.writeText(link).then(() => toast('Link copied'))}>Copy</Button></div>
        </div>
      )}
      <DefList cols={2} rows={[
        ['Last sign-in', u.lastLoginAt ? dateTime(u.lastLoginAt) : 'Never'], ['Created', dateTime(u.createdAt)], ['Invited by', u.invitedBy || '—'],
        ['Password changed', u.passwordChangedAt ? dateTime(u.passwordChangedAt) : '—'],
        u.invite && ['Invitation', `${u.invite.expired ? 'Expired' : 'Valid until'} ${dateTime(u.invite.expiresAt)}`],
        u.failedLogins > 0 && ['Failed sign-ins', String(u.failedLogins)],
      ]} />
      <section>
        <SectionHeader title="Details and access" as="h3" />
        <div className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="First name" htmlFor="u-first" error={err.firstName}><Input id="u-first" value={f.firstName} onChange={e => setF({ ...f, firstName: e.target.value })} /></Field>
            <Field label="Last name" htmlFor="u-last" error={err.lastName}><Input id="u-last" value={f.lastName} onChange={e => setF({ ...f, lastName: e.target.value })} /></Field>
            <Field label="Job title" htmlFor="u-title"><Input id="u-title" value={f.jobTitle} onChange={e => setF({ ...f, jobTitle: e.target.value })} /></Field>
            <Field label="Phone" htmlFor="u-phone"><Input id="u-phone" value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} /></Field>
            <Field label="E-mail" htmlFor="u-email" help="E-mail addresses are not reused for a different person."><Input id="u-email" value={u.email} disabled /></Field>
            <Field label="Role" htmlFor="u-role" error={err.role} help={u.isSelf ? 'You cannot change your own role.' : undefined}>
              <Select id="u-role" value={f.role} disabled={u.isSelf} onChange={v => setF({ ...f, role: v })} options={roles.some(r => r.id === f.role) ? roles.map(r => ({ value: r.id, label: r.label })) : [{ value: f.role, label: u.roleLabel }, ...roles.map(r => ({ value: r.id, label: r.label }))]} />
            </Field>
          </div>
          <MarketPicker markets={meta?.markets || []} allMarkets={f.allMarkets} selected={f.markets} canAll={meta?.canGrantAllMarkets} error={err.markets}
            onChange={(all, sel) => setF({ ...f, allMarkets: all, markets: sel })} />
          <Checkbox checked={f.orgAdmin} disabled={u.isSelf} onChange={v => setF({ ...f, orgAdmin: v })} label="Organisation admin" />
          <p className="text-caption text-ink-500">Reducing a user’s role, markets or admin flag ends their sessions at once; other changes apply at their next token refresh (within 15 minutes).</p>
          <div className="flex justify-end"><Button loading={busy} disabled={!dirty} onClick={save}>Save changes</Button></div>
        </div>
      </section>
      <section>
        <SectionHeader title="History" as="h3" sub="Changes to this user, newest first" />
        <Timeline events={u.history.map(h => ({ at: h.at, user: h.by || 'System', kind: h.action, title: h.summary, comment: diffText(h.before, h.after) }))} empty="No changes recorded yet." />
      </section>
      <ConfirmDialog open={!!act} onClose={() => setAct(null)} title={act ? `${ACTION[act].label}: ${u.name}` : ''} message={act && ACTION[act].confirm}
        confirmLabel={act ? ACTION[act].label : ''} danger={act && ACTION[act].danger} onConfirm={() => run(act)} />
    </div>
  );
}

function diffText(before, after) {
  if (!after) return null;
  const keys = Object.keys(after);
  return keys.map(k => `${k}: ${fmt(before?.[k])} → ${fmt(after[k])}`).join('\n');
}
const fmt = v => v == null ? '—' : Array.isArray(v) ? v.join(', ') || '—' : typeof v === 'boolean' ? (v ? 'Yes' : 'No') : String(v);
