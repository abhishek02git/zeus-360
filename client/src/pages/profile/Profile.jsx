// Profile (spec 4.18 PRF-001..006): Details · Preferences · Notifications · Security.
import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import {
  PageHeader, Card, Tabs, Grid, Col, Field, Input, Select, Checkbox, Button, DefList, Async, useToast, ConfirmDialog, StatusBadge, SectionHeader, RANGES,
} from '@/components/ui';
import { api, download } from '@/lib/api.js';
import { useApi, useParam, useReference } from '@/lib/hooks.js';
import { useAuth } from '@/lib/auth.jsx';
import { dateTime, ago } from '@/lib/format.js';

const TABS = [
  { value: 'details', label: 'Details' }, { value: 'preferences', label: 'Preferences' },
  { value: 'notifications', label: 'Notifications' }, { value: 'security', label: 'Security' },
];

export default function Profile() {
  const [tab, setTab] = useParam('tab', 'details');
  const q = useApi(['profile'], '/profile');
  return (
    <>
      <PageHeader title="Profile"
        tabs={<Tabs tabs={TABS} value={tab} onChange={setTab} />} />
      <Async q={q}>{d => (
        <>
          {tab === 'details' && <Details d={d} />}
          {tab === 'preferences' && <Preferences d={d} />}
          {tab === 'notifications' && <NotifyMatrix d={d} />}
          {tab === 'security' && <Security d={d} />}
        </>
      )}</Async>
    </>
  );
}

function useSave() {
  const qc = useQueryClient(); const toast = useToast(); const { reload } = useAuth();
  return async (body, msg = 'Saved') => {
    try { const r = await api('/profile', { method: 'PATCH', body }); qc.setQueryData(['profile'], r); reload?.().catch(() => {}); toast(msg); return r; }
    catch (e) { toast(e.message, 'error'); throw e; }
  };
}

function Details({ d }) {
  const u = d.user; const save = useSave(); const ref = useReference();
  const [f, setF] = useState({ firstName: u.firstName, lastName: u.lastName, jobTitle: u.jobTitle || '', phone: u.phone || '' });
  const [err, setErr] = useState({}); const [busy, setBusy] = useState(false);
  const dirty = f.firstName !== u.firstName || f.lastName !== u.lastName || f.jobTitle !== (u.jobTitle || '') || f.phone !== (u.phone || '');
  const submit = async e => {
    e.preventDefault(); setBusy(true); setErr({});
    try { await save(f, 'Your details were saved'); } catch (ex) { setErr(ex.fields || {}); } finally { setBusy(false); }
  };
  const marketNames = u.allMarkets ? 'All markets' : u.markets.map(c => ref?.markets?.find(m => m.code === c)?.name || c).join(', ');
  return (
    <Grid>
      <Col span={7}>
        <Card>
          <SectionHeader title="Your details" />
          <form onSubmit={submit} className="space-y-4" noValidate>
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="First name" required htmlFor="pf-first" error={err.firstName}><Input id="pf-first" value={f.firstName} onChange={e => setF({ ...f, firstName: e.target.value })} /></Field>
              <Field label="Last name" required htmlFor="pf-last" error={err.lastName}><Input id="pf-last" value={f.lastName} onChange={e => setF({ ...f, lastName: e.target.value })} /></Field>
            </div>
            <Field label="Job title" htmlFor="pf-title" error={err.jobTitle}><Input id="pf-title" value={f.jobTitle} onChange={e => setF({ ...f, jobTitle: e.target.value })} /></Field>
            <Field label="Phone" htmlFor="pf-phone" error={err.phone} help="Optional. Used by the Zeus team for urgent supply or quality issues."><Input id="pf-phone" type="tel" value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} /></Field>
            <Field label="E-mail" htmlFor="pf-email" help="Changed by an administrator."><Input id="pf-email" value={u.email} disabled /></Field>
            <div className="flex justify-end"><Button type="submit" loading={busy} disabled={!dirty}>Save details</Button></div>
          </form>
        </Card>
      </Col>
      <Col span={5}>
        <Card>
          <div className="mb-3">
            <p className="text-section text-ink-900">{u.firstName} {u.lastName}</p><p className="text-small text-ink-500">{u.jobTitle}</p>
          </div>
          <DefList rows={[
            ['Organisation', u.org === 'zeus' ? 'Zeus' : 'Circle K'], ['Role', u.roleLabel], ['Market scope', marketNames],
            ['Organisation admin', u.orgAdmin ? 'Yes' : 'No'], ['Member since', dateTime(d.createdAt)], ['Last sign-in', u.lastLoginAt ? dateTime(u.lastLoginAt) : null],
          ]} />
          <p className="mt-3 text-small text-ink-500">Ask your administrator to change your organisation, role or markets.</p>
        </Card>
      </Col>
    </Grid>
  );
}

function Preferences({ d }) {
  const save = useSave(); const ref = useReference(); const { user } = useAuth();
  const [f, setF] = useState({ default_market: d.prefs.default_market || '', default_range: d.prefs.default_range || '12m', landing: d.prefs.landing || 'home', nav_collapsed: !!d.prefs.nav_collapsed, timezone: d.user.timezone || 'Europe/Dublin' });
  const [busy, setBusy] = useState(false); const toast = useToast();
  const browserTz = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return null; } })();
  const submit = async e => {
    e.preventDefault(); setBusy(true);
    try { await save({ timezone: f.timezone, prefs: { default_market: f.default_market || null, default_range: f.default_range, landing: f.landing, nav_collapsed: f.nav_collapsed } }, 'Preferences saved'); }
    catch { /* toast shown */ } finally { setBusy(false); }
  };
  const resetFilters = () => { try { localStorage.removeItem(`z360.filters.${user.id}`); toast('Saved filters were reset'); } catch { /* ignore */ } };
  return (
    <Grid>
      <Col span={7}>
        <Card>
          <SectionHeader title="Preferences" />
          <form onSubmit={submit} className="space-y-4">
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="Default market" htmlFor="pr-market">
                <Select id="pr-market" value={f.default_market} onChange={v => setF({ ...f, default_market: v })} placeholder="All my markets" options={(ref?.markets || []).map(m => ({ value: m.code, label: m.name }))} />
              </Field>
              <Field label="Default date range" htmlFor="pr-range"><Select id="pr-range" value={f.default_range} onChange={v => setF({ ...f, default_range: v })} options={RANGES} /></Field>
              <Field label="Landing page" htmlFor="pr-landing">
                <Select id="pr-landing" value={f.landing} onChange={v => setF({ ...f, landing: v })} options={[{ value: 'home', label: 'Home' }, { value: 'executive', label: 'Executive dashboard', disabled: !d.canExecutive }]} />
              </Field>
              <Field label="Time zone" htmlFor="pr-tz" help={browserTz ? `Your browser reports ${browserTz}.` : undefined}>
                <Select id="pr-tz" value={f.timezone} onChange={v => setF({ ...f, timezone: v })} options={d.timezones} />
              </Field>
              <Field label="Language, number and date format" htmlFor="pr-lang" help="More languages are planned.">
                <Select id="pr-lang" value="en-GB" onChange={() => {}} options={[{ value: 'en-GB', label: 'English (United Kingdom)' }]} disabled />
              </Field>
            </div>
            <Checkbox checked={f.nav_collapsed} onChange={v => setF({ ...f, nav_collapsed: v })} label="Collapse the navigation by default" />
            <div className="flex justify-end"><Button type="submit" loading={busy}>Save preferences</Button></div>
          </form>
        </Card>
      </Col>
      <Col span={5}>
        <Card>
          <SectionHeader title="Saved filters" sub="Market, category, wholesaler and date range are remembered between visits on this device." />
          <Button variant="secondary" onClick={resetFilters}>Reset saved filters</Button>
        </Card>
      </Col>
    </Grid>
  );
}

const CHOICES = [{ value: 'immediate', label: 'E-mail immediately' }, { value: 'digest', label: 'Daily digest' }, { value: 'off', label: 'Off' }];
function NotifyMatrix({ d }) {
  const [prefs, setPrefs] = useState(d.notifyPrefs); const [busy, setBusy] = useState(false);
  const toast = useToast(); const qc = useQueryClient();
  useEffect(() => setPrefs(d.notifyPrefs), [d.notifyPrefs]);
  const dirty = JSON.stringify(prefs) !== JSON.stringify(d.notifyPrefs);
  const save = async () => {
    setBusy(true);
    try { await api('/profile/notify-prefs', { method: 'PUT', body: prefs }); qc.invalidateQueries({ queryKey: ['profile'] }); toast('Notification settings saved'); }
    catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  };
  return (
    <Card>
      <SectionHeader title="Notification settings" sub="In-app notifications are always on. Choose how you also receive e-mail for each type. Critical items (critical complaints, failed tests, expired required documents, account security) are always e-mailed at once." />
      <div className="relative overflow-x-auto rounded-md border border-line">
        <table className="w-full border-collapse">
          <thead>
            <tr className="border-b border-line bg-canvas text-caption font-medium text-ink-500">
              <th scope="col" className="h-9 px-3 text-left">Type</th><th scope="col" className="px-3 text-center">In-app</th>
              {CHOICES.map(c => <th key={c.value} scope="col" className="px-3 text-center">{c.label}</th>)}
            </tr>
          </thead>
          <tbody>
            {d.notifyGroups.map(g => (
              <tr key={g.id} className="border-b border-line-soft last:border-0">
                <th scope="row" className="py-2.5 pl-3 pr-6 text-left font-normal"><span className="block text-body text-ink-900">{g.label}</span><span className="block text-caption text-ink-500">{g.hint}</span></th>
                <td className="px-3 text-center"><input type="checkbox" checked disabled aria-label={`${g.label}: in-app, always on`} className="h-4 w-4 accent-blue-600" /></td>
                {CHOICES.map(c => (
                  <td key={c.value} className="px-3 text-center">
                    <input type="radio" name={`np-${g.id}`} className="h-4 w-4 accent-blue-600" aria-label={`${g.label}: ${c.label}`}
                      checked={prefs[g.id] === c.value} disabled={g.locked} onChange={() => setPrefs({ ...prefs, [g.id]: c.value })} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-caption text-ink-500">Account and security messages are always e-mailed immediately. The daily digest is sent at 07:00 in your time zone when there is something to report.</p>
      <div className="mt-4 flex justify-end gap-3">
        <Button variant="tertiary" disabled={!dirty} onClick={() => setPrefs(d.notifyPrefs)}>Discard changes</Button>
        <Button loading={busy} disabled={!dirty} onClick={save}>Save notification settings</Button>
      </div>
    </Card>
  );
}

function Security({ d }) {
  const toast = useToast(); const qc = useQueryClient(); const { user } = useAuth();
  const s = useApi(['profile', 'sessions'], '/profile/sessions');
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '', confirm: '' }); const [err, setErr] = useState({}); const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(null);
  const strength = p => !p ? '' : p.length < 12 ? 'Too short — use at least 12 characters.' : p.length < 16 ? 'Acceptable. A longer passphrase is stronger.' : 'Strong — a long passphrase.';
  const change = async e => {
    e.preventDefault(); const er = {};
    if (!pw.currentPassword) er.currentPassword = 'Enter your current password.';
    if (pw.newPassword.length < 12) er.newPassword = 'Use at least 12 characters.';
    if (pw.newPassword !== pw.confirm) er.confirm = 'The passwords do not match.';
    setErr(er); if (Object.keys(er).length) return;
    setBusy(true);
    try {
      await api('/profile/password', { method: 'POST', body: { currentPassword: pw.currentPassword, newPassword: pw.newPassword } });
      setPw({ currentPassword: '', newPassword: '', confirm: '' }); toast('Password changed. Your other sessions were signed out.');
      qc.invalidateQueries({ queryKey: ['profile'] });
    } catch (ex) { setErr(ex.fields || {}); if (!ex.fields) toast(ex.message, 'error'); } finally { setBusy(false); }
  };
  const revoke = async id => {
    await api(`/profile/sessions/${id}`, { method: 'DELETE' });
    qc.invalidateQueries({ queryKey: ['profile', 'sessions'] }); toast(id === 'others' ? 'Signed out everywhere else' : 'Session signed out');
  };
  return (
    <Grid>
      <Col span={5}>
        <Card>
          <SectionHeader title="Change password" sub={d.passwordChangedAt ? `Last changed ${dateTime(d.passwordChangedAt)}` : undefined} />
          <form onSubmit={change} className="space-y-4" noValidate>
            <Field label="Current password" required htmlFor="pw-cur" error={err.currentPassword}><Input id="pw-cur" type="password" autoComplete="current-password" value={pw.currentPassword} onChange={e => setPw({ ...pw, currentPassword: e.target.value })} /></Field>
            <Field label="New password" required htmlFor="pw-new" error={err.newPassword} help={strength(pw.newPassword) || 'At least 12 characters, not a common password and not containing your e-mail name.'}>
              <Input id="pw-new" type="password" autoComplete="new-password" value={pw.newPassword} onChange={e => setPw({ ...pw, newPassword: e.target.value })} /></Field>
            <Field label="Confirm new password" required htmlFor="pw-conf" error={err.confirm}><Input id="pw-conf" type="password" autoComplete="new-password" value={pw.confirm} onChange={e => setPw({ ...pw, confirm: e.target.value })} /></Field>
            <div className="flex justify-end"><Button type="submit" loading={busy}>Change password</Button></div>
          </form>
        </Card>
      </Col>
      <Col span={7}>
        <Card>
          <SectionHeader title="Active sessions" sub={s.data?.lastLoginAt ? `Last sign-in ${dateTime(s.data.lastLoginAt)}` : undefined}
            actions={<Button size="sm" variant="secondary" disabled={!s.data || s.data.items.length < 2} onClick={() => setConfirm('others')}>Sign out everywhere else</Button>} />
          <Async q={s} compact>{data => (
            <ul className="divide-y divide-line-soft">
              {data.items.map(x => (
                <li key={x.id} className="flex items-center gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-2 text-body font-medium text-ink-900">{x.browser}{x.os ? ` on ${x.os}` : ''}{x.current && <StatusBadge status="active" label="This device" />}</p>
                    <p className="text-caption text-ink-500">IP {x.ip || 'unknown'} · signed in {dateTime(x.startedAt)} · last used {ago(x.lastUsedAt)}</p>
                  </div>
                  {!x.current && <Button size="sm" variant="ghost" onClick={() => setConfirm(x.id)}>Sign out</Button>}
                </li>
              ))}
              {!data.items.length && <li className="py-3 text-small text-ink-500">No active sessions.</li>}
            </ul>
          )}</Async>
        </Card>
        <Card className="mt-4">
          <SectionHeader title="Privacy" sub="How Zeus 360° handles your personal data is described in the privacy notice (draft)." />
          <div className="flex flex-wrap gap-3">
            <Button variant="secondary" icon={Download} onClick={() => download('/profile/export').then(() => toast('Your data was downloaded'), e => toast(e.message, 'error'))}>Download my data</Button>
            <Button variant="ghost" to={`/enquiries/new?category=portal_support&subject=${encodeURIComponent('Request account deletion')}&message=${encodeURIComponent(`Please delete my Zeus 360 account (${user?.email}) and my personal data, in line with the privacy notice.`)}`}>Request account deletion</Button>
          </div>
        </Card>
      </Col>
      <ConfirmDialog open={!!confirm} onClose={() => setConfirm(null)} title={confirm === 'others' ? 'Sign out everywhere else' : 'Sign out this session'}
        message={confirm === 'others' ? 'All your other sessions end at once. This browser stays signed in.' : 'That device will need to sign in again.'}
        confirmLabel="Sign out" danger onConfirm={() => revoke(confirm)} />
    </Grid>
  );
}


