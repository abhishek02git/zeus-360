// Login (spec 4.1): navy brand panel left, form right.
import { useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../lib/auth.jsx';
import { useTitle } from '../../lib/hooks.js';
import { Button, Field, Input } from '../../components/ui';
import { ZeusMark } from '../../components/brand/Brand.jsx';

const DEMO = [
  ['clara.kelly@circlek.example', 'Circle K · Category Manager'], ['aoife.byrne@circlek.example', 'Circle K · Ops (Ireland)'],
  ['sanna.lind@circlek.example', 'Circle K · Compliance'], ['erik.dahl@circlek.example', 'Circle K · Executive'],
  ['conor.walsh@zeus.example', 'Zeus · Account Manager'], ['marta.nowak@zeus.example', 'Zeus · QA'], ['admin@zeus.example', 'Zeus · Admin'],
];

export default function Login() {
  useTitle('Sign in');
  const { login, status } = useAuth();
  const [params] = useSearchParams(); const navigate = useNavigate();
  const [email, setEmail] = useState(''); const [password, setPassword] = useState('');
  const [err, setErr] = useState(null); const [busy, setBusy] = useState(false);
  if (status === 'in') return <Navigate to={params.get('next') || '/'} replace />;
  const submit = async e => {
    e.preventDefault(); setBusy(true); setErr(null);
    try { await login(email, password); navigate(params.get('next') || '/', { replace: true }); }
    catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-canvas px-6 py-12">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex items-center gap-2.5"><ZeusMark size={32} /><span className="text-[15px] font-semibold text-ink-900">Zeus 360°</span></div>
        <h1 className="text-page-title text-ink-900">Sign in</h1>
        <p className="mt-1 text-body text-ink-500">Circle K packaging portal</p>
        <form onSubmit={submit} className="mt-6 space-y-4" noValidate>
          <Field label="Email" htmlFor="email"><Input id="email" type="email" autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} required /></Field>
          <Field label="Password" htmlFor="pw" error={err}><Input id="pw" type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} required invalid={!!err} /></Field>
          <Button type="submit" className="w-full" loading={busy}>Sign in</Button>
          <Link to="/forgot-password" className="block text-center text-small text-ink-500 hover:text-ink-900">Forgot password?</Link>
        </form>
        <div className="mt-10 border-t border-line pt-5">
          <p className="text-small text-ink-500">Demo accounts (password <code className="text-ink-900">Zeus360-Demo!</code>)</p>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">{DEMO.map(([e, l]) => (
            <button key={e} type="button" className="text-small text-blue-600 hover:underline" onClick={() => { setEmail(e); setPassword('Zeus360-Demo!'); }}>{l}</button>))}</div>
        </div>
      </div>
    </div>
  );
}
