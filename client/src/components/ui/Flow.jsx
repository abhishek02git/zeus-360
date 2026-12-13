// Timeline (DS-126), stepper (DS-127), pipeline graphic (DS-129), document rows/tiles (DS-090..092), thread message (DS-128).
import { Link } from 'react-router-dom';
import { Check, ChevronRight, Download, FileText, FileSpreadsheet, FileImage, File as FileIcon, ArrowRight } from 'lucide-react';
import { cx, StatusBadge, OrgBadge, Avatar } from './core.jsx';
import { TONE, statusStyle } from '../../lib/statusStyles.js';
import { dateTime, sentence } from '../../lib/format.js';
import { download } from '../../lib/api.js';
import { linkTo } from '@/lib/links.js';

/** events: [{ at, user, org, kind, from, to, comment, title? }] */
export function Timeline({ events, empty = 'No history yet.' }) {
  if (!events?.length) return <p className="text-body text-ink-500">{empty}</p>;
  return (
    <ol className="relative ml-1.5 border-l-2 border-line pl-5">
      {events.map((e, i) => {
        const tone = e.to ? statusStyle(e.to).tone : 'neutral';
        return (
          <li key={i} className="relative pb-5 last:pb-0">
            <span className={cx('absolute -left-[27px] top-1 h-3 w-3 rounded-pill ring-4 ring-surface', ['danger', 'warning'].includes(tone) ? TONE[tone].solid : i === events.length - 1 ? 'bg-ink-700' : 'bg-ink-400')} aria-hidden />
            <p className="text-body font-semibold text-ink-900">{e.title || (e.to ? `${e.from ? `${statusStyle(e.from).label} → ` : ''}${statusStyle(e.to).label}` : sentence(e.kind))}</p>
            <p className="text-caption text-ink-500">{e.user}{e.org ? ` · ${e.org === 'zeus' ? 'Zeus' : 'Circle K'}` : ''} · {dateTime(e.at)}</p>
            {e.comment && <p className="mt-1 whitespace-pre-line text-small text-ink-700">{e.comment}</p>}
          </li>
        );
      })}
    </ol>
  );
}

/** steps: [{ key, label }]; current = key; done = keys before current (or explicit doneKeys) */
export function Stepper({ steps, current, doneKeys, className }) {
  const idx = steps.findIndex(s => s.key === current);
  return (
    <ol className={cx('flex w-full items-start', className)}>
      {steps.map((s, i) => {
        const done = doneKeys ? doneKeys.includes(s.key) : i < idx;
        const cur = s.key === current;
        return (
          <li key={s.key} className="flex flex-1 flex-col items-center text-center">
            <div className="flex w-full items-center">
              <span className={cx('h-0.5 flex-1', i === 0 ? 'bg-transparent' : done || cur ? 'bg-blue-600' : 'bg-line')} />
              <span className={cx('flex h-6 w-6 shrink-0 items-center justify-center rounded-pill text-caption font-semibold',
                done ? 'bg-blue-600 text-white' : cur ? 'bg-surface text-blue-600 ring-2 ring-blue-600' : 'bg-surface text-ink-400 ring-1 ring-line')}>
                {done ? <Check size={14} aria-hidden /> : i + 1}
              </span>
              <span className={cx('h-0.5 flex-1', i === steps.length - 1 ? 'bg-transparent' : done ? 'bg-blue-600' : 'bg-line')} />
            </div>
            <span className={cx('mt-1.5 px-1 text-caption', cur ? 'font-semibold text-ink-900' : 'text-ink-500')}>{s.label}</span>
          </li>
        );
      })}
    </ol>
  );
}

/** nodes: [{ icon, label, count, to, ok }] — deck "Supply Chain Overview" */
export function Pipeline({ nodes }) {
  return (
    <div className="flex items-start justify-between gap-1">
      {nodes.map((n, i) => (
        <div key={i} className="flex flex-1 items-start">
          <Link to={n.to || '#'} className="group flex flex-1 flex-col items-center text-center">
            <span className="relative flex h-11 w-11 items-center justify-center rounded-lg border border-line bg-surface text-ink-700 shadow-xs transition-colors group-hover:border-blue-500 group-hover:text-blue-600">
              <n.icon size={20} strokeWidth={1.75} aria-hidden />
              <span className={cx('absolute -right-1 -top-1 h-2.5 w-2.5 rounded-pill ring-2 ring-surface', n.ok === false ? 'bg-warning-solid' : 'bg-success-solid')} />
            </span>
            <span className="mt-2 text-small font-medium text-ink-900 group-hover:text-blue-600">{n.label}</span>
            <span className="text-caption text-ink-500">{n.count}</span>
          </Link>
          {i < nodes.length - 1 && <span className="mt-[21px] h-px flex-1 bg-line" aria-hidden />}
        </div>
      ))}
    </div>
  );
}

export function FileTypeIcon({ mime, name, size = 20 }) {
  const t = /sheet|xlsx|csv/.test(mime || name || '') ? 'xls' : /pdf/.test(mime || name || '') ? 'pdf' : /image|png|jpe?g|webp/.test(mime || name || '') ? 'img' : 'file';
  const [I, c, l] = { pdf: [FileText, 'text-ink-400', 'PDF'], xls: [FileSpreadsheet, 'text-ink-400', 'XLS'], img: [FileImage, 'text-ink-400', 'IMG'], file: [FileIcon, 'text-ink-400', 'FILE'] }[t];
  return <span className="inline-flex"><I size={size} className={c} aria-hidden /><span className="sr-only">{l}</span></span>;
}

/** DS-091 download row. doc: { id, name, mime?, fileType? } */
export function DocRow({ doc, to, onDownload, meta }) {
  const dl = onDownload || (() => download(`/documents/${doc.id}/download`));
  return (
    <div className="flex min-h-10 items-center gap-3 border-b border-line-soft py-1.5 last:border-0">
      <FileTypeIcon mime={doc.mime || doc.fileType} />
      <Link to={to || linkTo.document(doc.id)} className="line-clamp-2 min-w-0 flex-1 text-body text-ink-900 hover:text-blue-600 hover:underline">{doc.name}</Link>
      {meta && <span className="shrink-0 text-caption text-ink-500">{meta}</span>}
      <button type="button" onClick={dl} aria-label={`Download ${doc.name}`} className="rounded-md p-1.5 text-ink-400 hover:bg-canvas-alt hover:text-ink-900"><Download size={16} /></button>
    </div>
  );
}

/** DS-090 document tile (product detail "Key Documents & Information"). */
export function DocTile({ icon: Icon, title, status, statusLabel, to, sub }) {
  return (
    <Link to={to} className="group flex min-h-[68px] items-center gap-3 rounded-lg border border-line bg-surface p-3 shadow-card transition-all hover:border-ink-400/60 hover:shadow-raised">
      <div className="min-w-0 flex-1">
        <p className="truncate text-body font-medium text-ink-900 group-hover:text-blue-600">{title}</p>
        {sub && <p className="truncate text-caption text-ink-500">{sub}</p>}
        <StatusBadge status={status} label={statusLabel} className="mt-1" />
      </div>
    </Link>
  );
}

/** DS-128 thread message */
export function ThreadMessage({ m }) {
  if (m.kind === 'system') return <p className="my-3 text-center text-caption text-ink-500">{m.body} · {dateTime(m.createdAt)}</p>;
  return (
    <div className={cx('flex gap-3 py-3', m.internal && 'rounded-md bg-gold-100 px-3')}>
      <Avatar first={m.firstName} last={m.lastName} />
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-2 text-body"><span className="font-semibold text-ink-900">{m.author}</span><OrgBadge org={m.org} />
          {m.internal && <span className="text-caption font-semibold text-gold-700">Internal note</span>}<span className="text-caption text-ink-500">{dateTime(m.createdAt)}</span></p>
        <p className="mt-1 whitespace-pre-line text-body text-ink-700">{m.body}</p>
      </div>
    </div>
  );
}
