import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../lib/auth.jsx';
import { useTitle } from '../../lib/hooks.js';
import { useOrigin } from '../../lib/nav.js';
import { Button, Card } from '../../components/ui';

/** "Go back" (only with an in-app origin) and "Go to home" (rule 3.11.2–3). */
function WaysOn() {
  const origin = useOrigin(); const navigate = useNavigate();
  return (
    <div className="mt-6 flex justify-center gap-2">
      {origin && <Button variant="secondary" onClick={() => navigate(origin.delta)}>Go back</Button>}
      <Button variant={origin ? 'tertiary' : 'secondary'} className={origin ? 'ml-2' : ''} to="/">Go to home</Button>
    </div>
  );
}

export function Forbidden() {
  useTitle('No access');
  const { user } = useAuth();
  return (
    <Card className="mx-auto mt-10 max-w-xl text-center">
      <h1 className="text-page-title">You don't have access to this page</h1>
      <p className="mt-2 text-body text-ink-700">Your role is <strong>{user?.roleLabel}</strong>. Ask your administrator if you need access.</p>
      <WaysOn />
    </Card>
  );
}

export function NotFound() {
  useTitle('Page not found');
  return (
    <Card className="mx-auto mt-10 max-w-xl text-center">
      <h1 className="text-page-title">Page not found</h1>
      <p className="mt-2 text-body text-ink-700">The link may be out of date. Use the navigation or search to find what you need.</p>
      <WaysOn />
    </Card>
  );
}
