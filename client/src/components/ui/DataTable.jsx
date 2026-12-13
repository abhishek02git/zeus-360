// Data table (DS-070..079): server-side paging/sorting via URL params, export, row links, skeleton/empty/error.
import { withBase } from '@/lib/base.js';
import { Link, useNavigate } from 'react-router-dom';
import { ChevronUp, ChevronDown, ChevronsUpDown, ChevronLeft, ChevronRight, Download } from 'lucide-react';
import { cx, Skeleton, ErrorState, EmptyState, Button, TC } from './core.jsx';
import { num } from '../../lib/format.js';

/**
 * columns: [{ key, label, render?(row), align?: 'left'|'right'|'center', sortable?, width?, className? }]
 * data: { items, total, page, pageSize } (list response) or an array.
 * sort: 'field:dir'; onSort(sortString); onPage(n); rowTo(row) → path; onRow(row); compact.
 */
export function DataTable({ columns, data, loading, error, onRetry, sort, onSort, onPage, onPageSize, rowTo, onRow, compact, empty,
  onExport, exportLabel = 'Export', title, toolbar, className, rowKey = r => r.id ?? r.ref ?? r.sku, selectedKey, stickyFirst = true }) {
  const navigate = useNavigate();
  const items = Array.isArray(data) ? data : data?.items || [];
  const total = Array.isArray(data) ? items.length : data?.total ?? 0;
  const page = data?.page || 1; const pageSize = data?.pageSize || items.length || 25;
  const [sf, sd] = String(sort || '').split(':');
  const rowH = compact ? 'h-10' : 'h-12';

  const head = (
    <thead>
      <tr className="border-b border-line bg-canvas">
        {columns.map((c, i) => {
          const sorted = sf === c.key;
          return (
            <th key={c.key} scope="col" style={{ width: c.width }} aria-sort={sorted ? (sd === 'desc' ? 'descending' : 'ascending') : undefined}
              className={cx('h-9 whitespace-nowrap px-3 text-caption font-medium text-ink-500', align(c), i === 0 && stickyFirst && 'sticky left-0 z-[1] bg-canvas')}>
              {c.sortable && onSort ? (
                <button type="button" className="group inline-flex items-center gap-1" onClick={() => onSort(`${c.key}:${sorted && sd !== 'desc' ? 'desc' : 'asc'}`)}>
                  {c.label}{sorted ? (sd === 'desc' ? <ChevronDown size={14} /> : <ChevronUp size={14} />) : <ChevronsUpDown size={14} className="opacity-0 group-hover:opacity-60" />}
                </button>
              ) : c.label}
            </th>
          );
        })}
      </tr>
    </thead>
  );

  let body;
  if (loading) body = Array.from({ length: 5 }).map((_, i) => <tr key={i} className={cx(rowH, 'border-b border-line-soft')}>{columns.map(c => <td key={c.key} className="px-3"><Skeleton className="h-4 w-full" /></td>)}</tr>);
  else if (error) body = <tr><td colSpan={columns.length}><ErrorState error={error} onRetry={onRetry} compact /></td></tr>;
  else if (!items.length) body = <tr><td colSpan={columns.length}>{empty || <EmptyState compact title="No records" />}</td></tr>;
  else body = items.map((r, ri) => {
    const to = rowTo?.(r); const key = rowKey(r);
    const selected = selectedKey != null && key === selectedKey;
    // Rows that open a page are real links (first cell), so Ctrl/middle-click and keyboard work (rule 3.6.3);
    // rows that open a drawer are focusable buttons.
    const interactive = e => e.target.closest?.('a, button, input, select, textarea, label');
    const onClick = to ? e => { if (interactive(e)) return; if (e.ctrlKey || e.metaKey) window.open(withBase(to), '_blank'); else navigate(to); }
      : onRow ? e => { if (!interactive(e)) onRow(r); } : undefined;
    return (
      <tr key={key ?? ri} onClick={onClick} onAuxClick={to ? e => { if (e.button === 1 && !interactive(e)) window.open(withBase(to), '_blank'); } : undefined}
        tabIndex={!to && onRow ? 0 : undefined} role={!to && onRow ? 'button' : undefined} aria-current={selected ? 'true' : undefined}
        onKeyDown={!to && onRow ? e => { if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) { e.preventDefault(); onRow(r); } } : undefined}
        className={cx(rowH, 'group border-b border-line-soft bg-surface text-body text-ink-700 last:border-0', (to || onRow) && 'cursor-pointer hover:bg-canvas focus-visible:bg-blue-50 focus-visible:outline-none', selected && '!bg-blue-50')}>
        {columns.map((c, i) => {
          const content = c.render ? c.render(r) : <TC value={r[c.key]} />;
          return (
            <td key={c.key} className={cx('px-3', c.wrap ? 'py-2' : 'whitespace-nowrap', align(c), c.className, i === 0 && stickyFirst && 'sticky left-0 bg-inherit', i === 0 && 'font-medium text-ink-900', c.key === 'sku' && 'font-medium text-ink-900')}>
              {i === 0 && to && c.link !== false ? <Link to={to} className="text-blue-600 hover:underline focus-visible:underline">{content}</Link> : content}
            </td>
          );
        })}
      </tr>
    );
  });

  const pages = Math.max(1, Math.ceil(total / pageSize));
  return (
    <div className={className}>
      {(title || toolbar || onExport) && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          {title ? <h2 className="text-section">{title}</h2> : <span />}
          <div className="flex flex-wrap items-center gap-2">{toolbar}{onExport && <Button variant="secondary" size="sm" icon={Download} onClick={onExport}>{exportLabel}</Button>}</div>
        </div>
      )}
      <div className="relative overflow-x-auto rounded-md border border-line scrollbar-thin">
        <table className="w-full border-collapse">{head}<tbody>{body}</tbody></table>
      </div>
      {onPage && total > pageSize && !Array.isArray(data) && (
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 text-small text-ink-500">
          <span>{num((page - 1) * pageSize + 1)}–{num(Math.min(total, page * pageSize))} of {num(total)}</span>
          <div className="flex items-center gap-3">
            {onPageSize && <label className="flex items-center gap-2">Rows <select className="field h-8 w-20" value={pageSize} onChange={e => onPageSize(+e.target.value)}>{[25, 50, 100].map(n => <option key={n}>{n}</option>)}</select></label>}
            <button type="button" className="rounded p-1.5 hover:bg-canvas-alt disabled:opacity-40" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous page"><ChevronLeft size={18} /></button>
            <span>Page {page} of {pages}</span>
            <button type="button" className="rounded p-1.5 hover:bg-canvas-alt disabled:opacity-40" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label="Next page"><ChevronRight size={18} /></button>
          </div>
        </div>
      )}
    </div>
  );
}
const align = c => c.align === 'right' ? 'text-right' : c.align === 'center' ? 'text-center' : 'text-left';
