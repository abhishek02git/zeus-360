// Composer (spec 3.13): auto-growing field, Enter sends, Shift+Enter new line, 1,000 limit, Send / Stop, disclaimer.
import { useEffect, useLayoutEffect, useState } from 'react';
import { ArrowUp, Square } from 'lucide-react';
import { cx } from '@/components/ui';
import { num } from '@/lib/format.js';
import { COPY } from './shared.js';

function useOnline() {
  const [on, setOn] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  useEffect(() => {
    const a = () => setOn(true); const b = () => setOn(false);
    window.addEventListener('online', a); window.addEventListener('offline', b);
    return () => { window.removeEventListener('online', a); window.removeEventListener('offline', b); };
  }, []);
  return on;
}

export function Composer({ value, onChange, onSend, onStop, running, inputRef, lastQuestion, onEscapeEmpty, onTalk, isZeus, max = 1000, mobile }) {
  const online = useOnline();
  const empty = !value.trim();
  useLayoutEffect(() => {
    const el = inputRef.current; if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(136, Math.max(40, el.scrollHeight + 2))}px`;
  }, [value, inputRef]);
  const send = () => { if (!empty && !running && online) onSend(value); };
  const onKey = e => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (e.nativeEvent.isComposing) return;
      send();
    } else if (e.key === 'Escape' && !value) { e.stopPropagation(); onEscapeEmpty?.(); }
    else if (e.key === 'ArrowUp' && !value && lastQuestion) { e.preventDefault(); onChange(lastQuestion); }
  };
  const count = value.length;
  return (
    <div className="border-t border-line bg-surface p-3">
      <div className="relative">
        <label htmlFor="ask-zeus-input" className="sr-only">Ask a question</label>
        <textarea id="ask-zeus-input" ref={inputRef} rows={1} value={value} maxLength={max} disabled={!online}
          onChange={e => onChange(e.target.value.slice(0, max))} onKeyDown={onKey} placeholder="Ask a question"
          className={cx('field ai-field block resize-none overflow-y-auto py-[9px] pr-11 leading-5', mobile && 'text-[16px]')} style={{ minHeight: 40, maxHeight: 136 }} />
        {running ? (
          <button type="button" onClick={onStop} aria-label="Stop" title="Stop"
            className="absolute bottom-1 right-1 inline-flex h-8 w-8 items-center justify-center rounded-md bg-ink-900 text-white hover:bg-navy-800">
            <Square size={12} fill="currentColor" aria-hidden />
          </button>
        ) : (
          <button type="button" onClick={send} aria-label="Send" title="Send" disabled={empty || !online}
            className="absolute bottom-1 right-1 inline-flex h-8 w-8 items-center justify-center rounded-md bg-ai text-white hover:brightness-95 disabled:bg-none disabled:bg-canvas-alt disabled:text-ink-400">
            <ArrowUp size={16} strokeWidth={2.25} aria-hidden />
          </button>
        )}
      </div>
      {count >= 900 && (
        <p className={cx('mt-1 text-right text-caption', count >= max ? 'text-danger-fg' : 'text-ink-500')} aria-live="polite">{num(count)} / {num(max)}</p>
      )}
      {!online
        ? <p className="mt-2 text-caption text-ink-500">You are offline.</p>
        : <p className="mt-2 text-caption text-ink-500">{COPY.disclaimer}{!isZeus && onTalk ? <> or <button type="button" className="font-medium text-ai-fg hover:underline" onClick={onTalk}>talk to a person</button>.</> : '.'}</p>}
    </div>
  );
}
