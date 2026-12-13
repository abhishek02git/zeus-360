// Modal, drawer, confirm dialog, toasts, menu (DS-120..125).
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, CircleCheck, OctagonAlert, Info, TriangleAlert, Ellipsis } from 'lucide-react';
import { cx, Button, IconButton, Field, TextArea } from './core.jsx';

function useFocusTrap(open, onClose) {
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement;
    const el = ref.current;
    const focusables = () => el?.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])') || [];
    setTimeout(() => (el?.querySelector('[data-autofocus]') || focusables()[0])?.focus(), 10);
    const onKey = e => {
      if (e.key === 'Escape') { if (e.target?.closest?.('#ask-zeus-panel')) return; e.stopPropagation(); onClose?.(); }
      if (e.key === 'Tab' && !e.target?.closest?.('#ask-zeus-panel')) {
        const f = [...focusables()]; if (!f.length) return;
        if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); prev?.focus?.(); };
  }, [open, onClose]);
  return ref;
}

export function Modal({ open, onClose, title, children, footer, width = 640 }) {
  const ref = useFocusTrap(open, onClose);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 animate-fade-in">
      <div className="absolute inset-0 bg-navy-950/50" onClick={onClose} aria-hidden />
      <div ref={ref} role="dialog" aria-modal="true" aria-label={title} className="relative flex max-h-[90vh] w-full flex-col rounded-xl bg-surface shadow-overlay" style={{ maxWidth: width }}>
        <div className="flex items-center justify-between border-b border-line px-6 py-4">
          <h2 className="text-[18px] font-semibold text-ink-900">{title}</h2>
          <IconButton icon={X} label="Close" onClick={onClose} />
        </div>
        <div className="overflow-y-auto px-6 py-5">{children}</div>
        {footer && <div className="flex justify-end gap-3 border-t border-line px-6 py-4">{footer}</div>}
      </div>
    </div>, document.body);
}

/** Side drawer (rule 3.10). Sits left of the docked Ask Zeus panel (--z-assist). onPrev/onNext step through the list page. */
export function Drawer({ open, onClose, title, subtitle, children, footer, width = 560, onPrev, onNext }) {
  const ref = useFocusTrap(open, onClose);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-y-0 left-0 right-0 z-40 xl:right-[var(--z-assist,0px)]">
      <div className="absolute inset-0 bg-navy-950/30" onClick={onClose} aria-hidden />
      <aside ref={ref} role="dialog" aria-modal="true" aria-label={typeof title === 'string' ? title : undefined} className="absolute bottom-0 right-0 top-14 flex w-full flex-col bg-surface shadow-overlay animate-slide-in" style={{ maxWidth: width }}>
        <div className="flex items-start justify-between gap-3 border-b border-line px-6 py-4">
          <div className="min-w-0"><h2 className="text-[18px] font-semibold text-ink-900">{title}</h2>{subtitle && <p className="text-small text-ink-500">{subtitle}</p>}</div>
          <div className="flex shrink-0 items-center gap-1">
            {(onPrev || onNext) && <>
              <Button variant="ghost" size="sm" disabled={!onPrev} onClick={onPrev}>Previous</Button>
              <Button variant="ghost" size="sm" disabled={!onNext} onClick={onNext}>Next</Button>
            </>}
            <IconButton icon={X} label="Close" onClick={onClose} />
          </div>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>
        {footer && <div className="flex justify-end gap-3 border-t border-line px-6 py-4">{footer}</div>}
      </aside>
    </div>, document.body);
}

/** Confirmation (DS-122). reason: true → required reason field; onConfirm(reason) may be async. */
export function ConfirmDialog({ open, onClose, title, message, confirmLabel = 'Confirm', danger, reason, reasonLabel = 'Reason', onConfirm }) {
  const [text, setText] = useState(''); const [busy, setBusy] = useState(false); const [err, setErr] = useState(null);
  useEffect(() => { if (open) { setText(''); setErr(null); } }, [open]);
  const go = async () => {
    if (reason && !text.trim()) { setErr('Enter a reason.'); return; }
    setBusy(true);
    try { await onConfirm?.(text.trim()); onClose(); } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title={title} width={480} footer={<>
      <Button variant="tertiary" onClick={onClose}>Cancel</Button>
      <Button variant={danger ? 'danger' : 'primary'} loading={busy} onClick={go}>{confirmLabel}</Button></>}>
      {message && <p className="text-body text-ink-700">{message}</p>}
      {reason && <Field className="mt-4" label={reasonLabel} required error={err}><TextArea value={text} onChange={e => setText(e.target.value)} rows={3} /></Field>}
      {!reason && err && <p className="mt-3 text-small text-danger-fg">{err}</p>}
    </Modal>
  );
}

// ───────── Toasts ─────────
const ToastCtx = createContext(() => {});
export const useToast = () => useContext(ToastCtx);
const TOAST_TONE = { success: ['border-success-solid', CircleCheck, 'text-success-fg'], error: ['border-danger-solid', OctagonAlert, 'text-danger-fg'],
  info: ['border-info-solid', Info, 'text-info-fg'], warning: ['border-warning-solid', TriangleAlert, 'text-warning-fg'] };
export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const push = useCallback((message, tone = 'success', action) => {
    const id = Math.random().toString(36).slice(2);
    setToasts(t => [...t.slice(-2), { id, message, tone, action }]);
    if (tone !== 'error') setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 5000);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      {createPortal(
        <div className="fixed bottom-4 right-4 z-[60] flex w-[360px] flex-col gap-2">
          {toasts.map(t => { const [b, Icon, fg] = TOAST_TONE[t.tone] || TOAST_TONE.info; return (
            <div key={t.id} role={t.tone === 'error' ? 'alert' : 'status'} className={cx('flex items-start gap-3 rounded-md border-l-4 bg-surface p-3 shadow-overlay animate-fade-in', b)}>
              <Icon size={20} className={fg} aria-hidden />
              <div className="flex-1 text-body text-ink-900">{t.message}{t.action && <button className="ml-2 font-semibold text-blue-600 hover:underline" onClick={t.action.onClick}>{t.action.label}</button>}</div>
              <button aria-label="Dismiss" className="text-ink-500 hover:text-ink-900" onClick={() => setToasts(x => x.filter(y => y.id !== t.id))}><X size={16} /></button>
            </div>); })}
        </div>, document.body)}
    </ToastCtx.Provider>
  );
}

// ───────── Menu (DS-124) ─────────
export function Menu({ items, label = 'More actions', icon = Ellipsis, align = 'right', trigger }) {
  const [open, setOpen] = useState(false); const ref = useRef(null);
  useEffect(() => {
    if (!open) return;
    const close = e => { if (!ref.current?.contains(e.target)) setOpen(false); };
    const esc = e => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); };
  }, [open]);
  return (
    <div ref={ref} className="relative inline-block">
      {trigger ? trigger({ open, toggle: () => setOpen(o => !o) }) : <IconButton icon={icon} label={label} onClick={e => { e.stopPropagation(); setOpen(o => !o); }} aria-expanded={open} />}
      {open && (
        <div role="menu" className={cx('absolute z-30 mt-1 min-w-[200px] rounded-md border border-line bg-surface py-1 shadow-raised', align === 'right' ? 'right-0' : 'left-0')}>
          {items.filter(Boolean).map((it, i) => it.divider ? <div key={i} className="my-1 border-t border-line" /> : (
            <button key={i} role="menuitem" type="button" disabled={it.disabled}
              className={cx('flex h-9 w-full items-center gap-2 px-3 text-left text-body hover:bg-blue-50 disabled:opacity-50', it.danger ? 'text-danger-fg' : 'text-ink-900')}
              onClick={e => { e.stopPropagation(); setOpen(false); it.onClick?.(); }}>
              {it.icon && <it.icon size={16} aria-hidden />}{it.label}
            </button>))}
        </div>
      )}
    </div>
  );
}

/**
 * Previous/Next for a drawer opened from a list (rule 3.10): steps through the rows on the current list page.
 * const steps = drawerSteps(rows, current, r => r.id, id => setId(String(id)));  <Drawer {...steps} …>
 */
export function drawerSteps(items, current, keyOf, open) {
  const list = Array.isArray(items) ? items : items?.items || [];
  const i = list.findIndex(r => String(keyOf(r)) === String(current));
  if (i < 0 || list.length < 2) return {};
  return {
    onPrev: i > 0 ? () => open(keyOf(list[i - 1])) : undefined,
    onNext: i < list.length - 1 ? () => open(keyOf(list[i + 1])) : undefined,
  };
}
