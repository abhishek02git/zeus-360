// REG-005 regulatory timeline: one lane per regulation over the next 24 months, diamond markers, "Today" marker.
// Below 1024 px it becomes a dated list.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { cx } from '@/components/ui';
import { TONE } from '@/lib/statusStyles.js';
import { date, month } from '@/lib/format.js';
import { linkTo } from '@/lib/links.js';

const DAY = 86400000;
const toneFor = m => m.status === 'done' ? 'success' : m.status === 'at_risk' ? 'danger' : m.daysRemaining < 0 ? 'neutral' : m.daysRemaining <= 90 ? 'warning' : m.daysRemaining <= 365 ? 'info' : 'neutral';

const LEGEND = [['warning', 'Due within 90 days'], ['info', 'Due within 12 months'], ['neutral', 'Later'], ['danger', 'At risk'], ['success', 'Done']];

export function RegTimeline({ items, regulations, asAt }) {
  const [hover, setHover] = useState(null);
  const start = new Date(`${asAt.slice(0, 7)}-01T00:00:00Z`).getTime() - 31 * DAY;
  const end = start + 25 * 31 * DAY;
  const pos = d => Math.max(0, Math.min(100, ((new Date(`${d}T00:00:00Z`).getTime() - start) / (end - start)) * 100));
  const lanes = regulations.map(r => ({ ...r, items: items.filter(i => i.slug === r.slug) }));
  const ticks = [];
  for (let i = 0; i <= 24; i += 3) { const d = new Date(start + 31 * DAY); d.setUTCMonth(d.getUTCMonth() + i); ticks.push(d.toISOString().slice(0, 10)); }
  if (!items.length) return <p className="py-6 text-center text-body text-ink-500">No dated milestones in the next 24 months.</p>;
  return (
    <>
      <div className="hidden lg:block">
        <div className="relative ml-36 h-6 border-b border-line">
          {ticks.map((t, i) => <span key={t} className={cx('absolute whitespace-nowrap text-caption text-ink-500', i === ticks.length - 1 ? '-translate-x-full' : '-translate-x-1/2')} style={{ left: `${pos(t)}%` }}>{month(t.slice(0, 7))} {t.slice(2, 4)}</span>)}
        </div>
        <div className="relative">
          <div className="pointer-events-none absolute bottom-0 top-0 z-[1] ml-36" style={{ left: 0, right: 0 }}>
            <div className="absolute bottom-0 top-0 border-l border-dashed border-ink-400" style={{ left: `${pos(asAt)}%` }}>
              <span className="absolute -top-0.5 left-1 text-caption text-ink-500">Today</span>
            </div>
          </div>
          {lanes.map(l => (
            <div key={l.slug} className="flex h-11 items-center border-b border-line-soft last:border-0">
              <Link to={linkTo.regulation(l.slug)} className="w-36 shrink-0 truncate pr-3 text-body font-semibold text-ink-900 hover:text-blue-600">{l.code}</Link>
              <div className="relative h-full flex-1">
                <div className="absolute left-0 right-0 top-1/2 border-t border-line" />
                {l.items.map((m, i) => {
                  const tone = toneFor(m); const key = `${l.slug}-${i}`;
                  return (
                    <Link key={key} to={linkTo.regulation(l.slug)} onMouseEnter={() => setHover(key)} onMouseLeave={() => setHover(null)}
                      onFocus={() => setHover(key)} onBlur={() => setHover(null)}
                      className="absolute top-1/2 z-[2] -translate-x-1/2 -translate-y-1/2 p-1" style={{ left: `${pos(m.due)}%` }}
                      aria-label={`${l.code}: ${m.title}, ${date(m.due)}`}>
                      <span className={cx('block h-3 w-3 rotate-45 ring-2 ring-surface', TONE[tone].solid)} />
                      {hover === key && (
                        <span className="absolute bottom-6 left-1/2 z-10 w-64 -translate-x-1/2 rounded-md border border-line bg-surface p-3 text-left shadow-raised">
                          <span className="block text-caption font-semibold text-ink-500">{l.code} · {m.dueLabel || date(m.due)}</span>
                          <span className="block text-body font-semibold text-ink-900">{m.title}</span>
                          {m.description && <span className="mt-1 block text-small text-ink-700">{m.description}</span>}
                          {!m.verified && <span className="mt-1 block text-caption text-warning-fg">Zeus QA to verify</span>}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-caption text-ink-700">
        {LEGEND.filter(([t]) => items.some(m => toneFor(m) === t)).map(([t, l]) => (
          <span key={t} className="flex items-center gap-1.5"><span className={cx('h-2 w-2 rotate-45', TONE[t].solid)} aria-hidden />{l}</span>
        ))}
      </div>
      <ol className="space-y-2 lg:hidden">
        {items.map((m, i) => (
          <li key={i} className="flex items-start gap-3">
            <span className={cx('mt-1.5 block h-2.5 w-2.5 shrink-0 rotate-45', TONE[toneFor(m)].solid)} aria-hidden />
            <div><p className="text-body text-ink-900"><span className="font-semibold">{m.regulation}</span> – {m.title}</p>
              <p className="text-caption text-ink-500">{m.dueLabel || date(m.due)}{m.daysRemaining >= 0 ? ` · in ${m.daysRemaining} days` : ''}</p></div>
          </li>
        ))}
      </ol>
    </>
  );
}
