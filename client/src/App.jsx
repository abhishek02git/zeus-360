import { lazy, Suspense } from 'react';
import { BASE } from './lib/base.js';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from './lib/auth.jsx';
import { ROUTES, REDIRECTS } from './routes.js';
import AppShell from './components/layout/AppShell.jsx';
import { Spinner } from './components/ui';
import Login from './pages/auth/Login.jsx';
import AcceptInvite from './pages/auth/AcceptInvite.jsx';
import { Forgot, Reset } from './pages/auth/Password.jsx';
import { Forbidden, NotFound } from './pages/system/System.jsx';

const modules = import.meta.glob('./pages/**/*.jsx');
const cache = {};
const pageFor = p => (cache[p] ||= lazy(modules[`./pages/${p}.jsx`]));

function Guard({ route, children }) {
  const { can } = useAuth();
  if (route.section && !can(`section.${route.section}`)) return <Forbidden />;
  if (route.perm && !can(route.perm)) return <Forbidden />;
  return children;
}

function Redirect({ to }) {
  const { search, hash } = useLocation();
  return <Navigate to={`${to}${search}${hash}`} replace />;
}

function RequireAuth({ children }) {
  const { status } = useAuth(); const loc = useLocation();
  if (status === 'loading') return <div className="flex h-screen items-center justify-center bg-canvas"><Spinner label="Loading…" /></div>;
  if (status === 'out') return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname + loc.search)}`} replace />;
  return children;
}

export default function App() {
  return (
    <BrowserRouter basename={BASE || undefined} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/forgot-password" element={<Forgot />} />
        <Route path="/reset-password/:token" element={<Reset />} />
        <Route path="/accept-invite/:token" element={<AcceptInvite />} />
        <Route element={<RequireAuth><AppShell /></RequireAuth>}>
          {ROUTES.map(r => {
            const Page = pageFor(r.page);
            return <Route key={r.path} path={r.path} element={<Guard route={r}><Suspense fallback={<Spinner />}><Page /></Suspense></Guard>} />;
          })}
          {REDIRECTS.map(r => <Route key={r.from} path={r.from} element={<Redirect to={r.to} />} />)}
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
