// Accept invitation (NAV-R04): show who was invited, set a password, accept terms.
import { useState } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api, setToken } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.jsx';
import { useTitle } from '../../lib/hooks.js';
import { Button, Field, Input, Checkbox, Spinner } from '../../components/ui';
import { ZeusLogo, Zeus360Mark } from '../../components/brand/Brand.jsx';

export default function AcceptInvite() {
  useTitle('Accept invitation');
  const { token } = useParams(); const navigate = useNavigate(); const { reload } = useAuth();
  const q = useQuery({ queryKey: ['invite', token], queryFn: () => api(`/auth/invite/${token}`), retry: false });
  const [pw, setPw] = useState(''); const [terms, setTerms] = useState(false); const [err, setErr] = useState({}); const [busy, setBusy] = useState(false);
  const submit = async e => {
    e.preventDefault(); setBusy(true); setErr({});
    try {
      const r = await api('/auth/accept-invite', { method: 'POST', body: { token, password: pw, acceptTerms: terms } });
      setToken(r.accessToken); await reload(); navigate('/', { replace: true });
    } catch (x) { setErr(x.fields || { _: x.message }); } finally { setBusy(false); }
  };
  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-navy-950 to-navy-700 p-6">
      <div className="w-full max-w-md rounded-xl bg-surface p-8 shadow-overlay">
        <div className="mb-6 flex items-center gap-3"><ZeusLogo tone="colour" /><Zeus360Mark tone="colour" /></div>
        {q.isLoading ? <Spinner /> : q.isError ? (
          <><h1 className="text-page-title">Invitation not valid</h1><p className="mt-2 text-body text-ink-700">{q.error.message}</p>
            <Link to="/login" className="mt-6 block text-small font-semibold text-blue-600 hover:underline">Go to sign in</Link></>
        ) : (
          <>
            <h1 className="text-page-title">Welcome, {q.data.firstName}</h1>
            <p className="mt-1 text-body text-ink-700">You have been invited to Zeus 360° as <strong>{q.data.roleLabel}</strong> ({q.data.org === 'zeus' ? 'Zeus' : 'Circle K'}). Set a password for {q.data.email}.</p>
            <form onSubmit={submit} className="mt-6 space-y-4">
              <Field label="Password" required help="At least 12 characters." error={err.password}><Input type="password" autoComplete="new-password" value={pw} onChange={e => setPw(e.target.value)} /></Field>
              <Field error={err.acceptTerms || err._}><Checkbox checked={terms} onChange={setTerms} label="I accept the portal terms of use and privacy notice (draft)" /></Field>
              <Button type="submit" loading={busy} className="w-full">Activate account</Button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
