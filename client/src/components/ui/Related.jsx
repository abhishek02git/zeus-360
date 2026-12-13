// Related card (UI-FLOW 3.7): one group per record type, up to five rows each, "All n …" to the filtered list. No icons.
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api.js';
import { cx, Card, StatusBadge } from './core.jsx';

/**
 * groups: [{ key, label, total?, items: [{ to, title, sub?, status?, statusEl? }], allTo?, allLabel?, id? }]
 * compact: drawer form (no card frame). Empty groups are left out; all empty → "No related records."
 */
export function RelatedPanel({ groups, compact, title = 'Related', className, id }) {
  const shown = (groups || []).filter(g => g && g.items?.length);
  const body = (
    <>
      <h2 className={cx('text-ink-900', compact ? 'mb-2 text-body font-semibold' : 'mb-3 text-section')}>{title}</h2>
      {!shown.length && <p className="text-small text-ink-500">No related records.</p>}
      <div className="space-y-4">
        {shown.map(g => {
          const total = g.total ?? g.items.length;
          return (
            <section key={g.key} id={g.id || g.key} aria-label={g.label} className="scroll-mt-20">
              <h3 className="mb-1 text-small font-medium text-ink-700">{g.label} <span className="font-normal text-ink-400">{total}</span></h3>
              <ul>
                {g.items.slice(0, 5).map((it, i) => (
                  <li key={it.to || i} className="flex items-start justify-between gap-3 border-b border-line-soft py-1.5 last:border-0">
                    <div className="min-w-0">
                      {it.to ? <Link to={it.to} className="block truncate text-body font-medium text-blue-600 hover:underline">{it.title}</Link>
                        : <span className="block truncate text-body font-medium text-ink-900">{it.title}</span>}
                      {it.sub && <p className="truncate text-caption text-ink-500">{it.sub}</p>}
                    </div>
                    {it.statusEl || (it.status ? <StatusBadge status={it.status} className="shrink-0" /> : null)}
                  </li>
                ))}
              </ul>
              {g.allTo && total > Math.min(5, g.items.length) && (
                <Link to={g.allTo} className="mt-1 inline-block text-small font-medium text-blue-600 hover:underline">{g.allLabel || `All ${total} ${g.label.toLowerCase()}`}</Link>
              )}
              {g.allTo && total <= Math.min(5, g.items.length) && g.showAll && (
                <Link to={g.allTo} className="mt-1 inline-block text-small font-medium text-blue-600 hover:underline">{g.allLabel || `View in list`}</Link>
              )}
            </section>
          );
        })}
      </div>
    </>
  );
  if (compact) return <div id={id} className={cx('mt-6 border-t border-line pt-4', className)}>{body}</div>;
  return <Card id={id} className={className}>{body}</Card>;
}

/**
 * Related card fed by GET /related/:entity/:id (UI-FLOW 3.7).
 * API: { groups: [{ key, label, total, allTo?, items: [{ to, title, sub?, status? }] }] } — already scoped and ordered by the server.
 * `before`/`after` add groups the page already has data for; `fallback` is shown when the endpoint is unavailable.
 */
export function RelatedCard({ entity, id, before = [], after = [], fallback, compact, className, cardId, omit = [] }) {
  const q = useQuery({ queryKey: ['related', entity, String(id)], queryFn: () => api(`/related/${entity}/${encodeURIComponent(id)}`), enabled: id != null && id !== '', staleTime: 30_000, retry: false });
  if (q.isLoading) return compact ? null : <Card className={className} id={cardId}><h2 className="mb-3 text-section text-ink-900">Related</h2><p className="text-small text-ink-500">Loading…</p></Card>;
  const server = q.isError ? (fallback || []) : (q.data?.groups || []).filter(g => !omit.includes(g.key));
  const keys = new Set([...before, ...after].filter(Boolean).map(g => g.key));
  return <RelatedPanel groups={[...before, ...server.filter(g => !keys.has(g.key)), ...after]} compact={compact} className={className} id={cardId} />;
}
