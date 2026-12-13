// Conversation history (spec 3.15): search, grouped list, delete. Used in the panel and on the full page.
import { useEffect, useState } from 'react';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { cx, Skeleton, ConfirmDialog, Menu, useToast } from '@/components/ui';
import { api } from '@/lib/api.js';
import { ago } from '@/lib/format.js';
import { contextText } from './shared.js';

const PAGE = 30;

function group(d) {
  const t = new Date(d).getTime(); const now = new Date(); const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  if (t >= start) return 'Today';
  if (t >= start - 6 * 86400_000) return 'Last 7 days';
  return 'Older';
}

export function ConversationList({ currentId, onOpen, onDeleted, className }) {
  const [q, setQ] = useState(''); const [dq, setDq] = useState('');
  const [del, setDel] = useState(null); const qc = useQueryClient(); const toast = useToast();
  useEffect(() => { const t = setTimeout(() => setDq(q.trim()), 300); return () => clearTimeout(t); }, [q]);
  const list = useInfiniteQuery({
    queryKey: ['assistant', 'conversations', dq],
    queryFn: ({ pageParam = 1 }) => api('/assistant/conversations', { query: { q: dq || undefined, page: pageParam, pageSize: PAGE } }),
    getNextPageParam: (last) => (last.page * (last.pageSize || PAGE) < last.total ? last.page + 1 : undefined),
  });
  const items = (list.data?.pages || []).flatMap(p => p.items || []);
  const groups = ['Today', 'Last 7 days', 'Older'].map(g => [g, items.filter(c => group(c.lastActivityAt) === g)]).filter(([, l]) => l.length);

  return (
    <div className={cx('flex min-h-0 flex-col', className)}>
      <div className="relative px-4 pb-2 pt-3">
        <label htmlFor="ask-zeus-history-search" className="sr-only">Search conversations</label>
        <input id="ask-zeus-history-search" className="field pl-3" value={q} onChange={e => setQ(e.target.value)} placeholder="Search conversations" />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-4">
        {list.isLoading && <div className="space-y-2 px-2 pt-2">{[0, 1, 2, 3].map(i => <Skeleton key={i} className="h-11" />)}</div>}
        {list.isError && <p className="px-3 py-4 text-small text-ink-500">Conversations could not be loaded. <button className="link" onClick={() => list.refetch()}>Retry</button></p>}
        {list.isSuccess && !items.length && <p className="px-3 py-4 text-small text-ink-500">{dq ? 'No conversations match.' : 'No conversations yet.'}</p>}
        {groups.map(([g, l]) => (
          <div key={g} className="mt-3">
            <p className="mb-1 px-3 text-overline uppercase text-ink-500">{g}</p>
            <ul>
              {l.map(c => (
                <li key={c.id} className={cx('group relative flex items-center rounded-md hover:bg-canvas-alt', String(c.id) === String(currentId) && 'bg-ai-50 hover:bg-ai-50')}>
                  <button type="button" onClick={() => onOpen(c.id)} className="min-h-11 min-w-0 flex-1 px-3 py-2 text-left" aria-current={String(c.id) === String(currentId) || undefined}>
                    <span className="block truncate text-body text-ink-900">{String(c.title || 'Untitled').slice(0, 80)}</span>
                    <span className="block truncate text-caption text-ink-500">{[c.context && contextText(c.context), ago(c.lastActivityAt), c.enquiryRef].filter(Boolean).join(' · ')}</span>
                  </button>
                  <div className="pr-1 opacity-0 focus-within:opacity-100 group-hover:opacity-100">
                    <Menu label="Conversation actions" items={[{ label: 'Delete', icon: Trash2, danger: true, onClick: () => setDel(c) }]} />
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ))}
        {list.hasNextPage && <button type="button" className="mt-2 h-9 w-full rounded-md text-small font-medium text-ai-fg hover:bg-ai-50" onClick={() => list.fetchNextPage()} disabled={list.isFetchingNextPage}>Show more</button>}
      </div>
      <ConfirmDialog open={!!del} onClose={() => setDel(null)} title="Delete this conversation?" danger confirmLabel="Delete"
        message="It is removed from your history. Zeus keeps the answer log for 12 months."
        onConfirm={async () => {
          await api(`/assistant/conversations/${encodeURIComponent(del.id)}`, { method: 'DELETE' });
          qc.invalidateQueries({ queryKey: ['assistant', 'conversations'] });
          onDeleted?.(del.id); toast('Conversation deleted');
        }} />
    </div>
  );
}
