import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { useTitle } from '../../lib/hooks.js';
import { Button, Field, Input } from '../../components/ui';
import { ZeusLogo, Zeus360Mark } from '../../components/brand/Brand.jsx';

function Frame({ title, children }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-navy-950 to-navy-700 p-6">
      <div className="w-full max-w-md rounded-xl bg-surface p-8 shadow-overlay">
        <div className="mb-6 flex items-center gap-3"><ZeusLogo tone="colour" /><Zeus360Mark tone="colour" /></div>
        <h1 className="text-page-title">{title}</h1>{children}
      </div>
    </div>
  );
}

export function Forgot() {
  useTitle('Reset password');
  const [email, setEmail] = useState(''); const [sent, setSent] = useState(false); const [busy, setBusy] = useState(false);
  return (
    <Frame title="Reset your password">
      {sent ? <p className="mt-4 text-body text-ink-700">If an account exists for {email}, we have sent a link to reset the password. The link works for one hour.</p> : (
        <form className="mt-4 space-y-4" onSubmit={async e => { e.preventDefault(); setBusy(true); await api('/auth/forgot', { method: 'POST', body: { email } }).catch(() => {}); setSent(true); setBusy(false); }}>
          <Field label="E-mail address"><Input type="email" autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} required /></Field>
          <Button type="submit" loading={busy} className="w-full">Send reset link</Button>
        </form>)}
      <Link to="/login" className="mt-6 block text-small font-semibold text-blue-600 hover:underline">Back to sign in</Link>
    </Frame>
  );
}

export function Reset() {
  useTitle('Set a new password');
  const { token } = useParams(); const navigate = useNavigate();
  const [pw, setPw] = useState(''); const [err, setErr] = useState(null); const [busy, setBusy] = useState(false);
  return (
    <Frame title="Set a new password">
      <form className="mt-4 space-y-4" onSubmit={async e => {
        e.preventDefault(); setBusy(true); setErr(null);
        try { await api('/auth/reset', { method: 'POST', body: { token, password: pw } }); navigate('/login'); } catch (x) { setErr(x.fields?.password || x.message); } finally { setBusy(false); }
      }}>
        <Field label="New password" help="At least 12 characters." error={err}><Input type="password" autoComplete="new-password" value={pw} onChange={e => setPw(e.target.value)} /></Field>
        <Button type="submit" loading={busy} className="w-full">Save password</Button>
      </form>
    </Frame>
  );
}
