// Unsaved-changes guard for form pages (UI-FLOW 3.9.3, 3.9.6). BrowserRouter has no useBlocker, so in-app links are
// intercepted in the capture phase and the browser's own unload gets beforeunload.
import { stripBase } from '@/lib/base.js';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Modal } from './Overlay.jsx';
import { Button } from './core.jsx';

/**
 * const guard = useLeaveGuard(dirty);  …  <Button onClick={() => guard.confirm(returnTo)}>Cancel</Button>  …  {guard.dialog}
 * Call guard.release() before navigating after a successful submit.
 */
export function useLeaveGuard(dirty) {
  const navigate = useNavigate();
  const [pending, setPending] = useState(null); // function to run on Discard
  const dirtyRef = useRef(dirty); dirtyRef.current = dirty;
  const released = useRef(false);
  useEffect(() => {
    const onUnload = e => { if (dirtyRef.current && !released.current) { e.preventDefault(); e.returnValue = ''; } };
    const onClick = e => {
      if (!dirtyRef.current || released.current || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = e.target.closest?.('a[href]');
      if (!a || a.target === '_blank' || a.hasAttribute('download')) return;
      const url = new URL(a.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      if (a.closest('[data-leave-guard-ignore]')) return;
      e.preventDefault(); e.stopPropagation();
      setPending(() => () => navigate(stripBase(url.pathname) + url.search + url.hash));
    };
    window.addEventListener('beforeunload', onUnload);
    document.addEventListener('click', onClick, true);
    return () => { window.removeEventListener('beforeunload', onUnload); document.removeEventListener('click', onClick, true); };
  }, [navigate]);
  const confirm = useCallback(fn => { if (dirtyRef.current && !released.current) setPending(() => fn); else fn(); }, []);
  const release = useCallback(() => { released.current = true; }, []);
  const dialog = (
    <Modal open={!!pending} onClose={() => setPending(null)} title="Discard changes?" width={440}
      footer={<><Button variant="secondary" onClick={() => setPending(null)} data-autofocus>Keep editing</Button>
        <Button variant="danger" onClick={() => { const fn = pending; setPending(null); released.current = true; fn?.(); setTimeout(() => { released.current = false; }, 0); }}>Discard</Button></>}>
      <p className="text-body text-ink-700">What you entered on this page will be lost.</p>
    </Modal>
  );
  return { confirm, release, dialog };
}
