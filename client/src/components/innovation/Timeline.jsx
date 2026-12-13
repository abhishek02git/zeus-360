// NPD timeline view (NPD-005): Gantt rows from start to target launch, segments coloured by stage, gate diamonds, Today line.
import { Link } from 'react-router-dom';
import { C } from '@/components/ui';
import { date } from '@/lib/format.js';
import { STAGES, STAGE_LABEL } from './shared.jsx';
import { linkTo } from '@/lib/links.js';

const COLOR = { idea: C.neutral, feasibility: C.c5, development: C.c1, trial: C.c3, approval: C.c4, launch: C.c6, launched: C.c2, on_hold: C.warning, rejected: C.danger };
const ms = d => new Date(String(d).slice(0, 10) + 'T00:00:00Z').getTime();

export default function Timeline({ projects, today }) {
  if (!projects.length) return null;
  const t = ms(today);
  const starts = projects.map(p => ms(p.started || today));
  const ends = projects.map(p => Math.max(ms(p.targetDate || today), ms(p.launched || today), t));
  const q0 = new Date(Math.min(...starts)); const startQ = Date.UTC(q0.getUTCFullYear(), Math.floor(q0.getUTCMonth() / 3) * 3, 1);
  const q1 = new Date(Math.max(...ends)); const endQ = Date.UTC(q1.getUTCFullYear(), Math.floor(q1.getUTCMonth() / 3) * 3 + 3, 1);
  const span = endQ - startQ;
  const x = v => `${((v - startQ) / span) * 100}%`;
  const w = (a, b) => `${(Math.max(0, b - a) / span) * 100}%`;
  const quarters = [];
  for (let d = new Date(startQ); d.getTime() < endQ; d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 3, 1)))
    quarters.push({ at: d.getTime(), label: `Q${Math.floor(d.getUTCMonth() / 3) + 1} ${d.getUTCFullYear()}` });

  return (
    <div className="overflow-x-auto scrollbar-thin">
      <div className="min-w-[900px]">
        <div className="flex border-b border-line">
          <div className="w-64 shrink-0 px-2 py-2 text-caption font-medium text-ink-500">Project</div>
          <div className="relative h-8 flex-1">
            {quarters.map(q => <span key={q.at} className="absolute top-0 h-full border-l border-line pl-1.5 pt-2 text-caption text-ink-500" style={{ left: x(q.at) }}>{q.label}</span>)}
          </div>
        </div>
        <div className="relative">
          {projects.map(p => {
            const hist = p.history?.length ? p.history : [{ stage: p.stage, at: p.started }];
            const end = p.stage === 'launched' ? ms(p.launched || today) : t;
            const segs = hist.map((h, i) => ({ stage: h.stage, from: ms(h.at), to: i < hist.length - 1 ? ms(hist[i + 1].at) : end }));
            const target = p.targetDate && ms(p.targetDate);
            return (
              <div key={p.ref} className="flex items-center border-b border-line-soft hover:bg-canvas">
                <Link to={linkTo.npd(p.ref)} className="w-64 shrink-0 truncate px-2 py-2 text-small text-ink-900 hover:text-blue-600">
                  <span className="tnum text-ink-500">{p.ref}</span> {p.title}
                </Link>
                <Link to={linkTo.npd(p.ref)} className="relative block h-9 flex-1" aria-label={`${p.ref}: ${STAGE_LABEL[p.stage]}, started ${date(p.started)}, target ${date(p.targetDate) || 'not set'}`}>
                  {target && target > end && <span className="absolute top-1/2 h-2.5 -translate-y-1/2 rounded-sm border border-dashed border-ink-400" style={{ left: x(end), width: w(end, target) }} title={`Planned to target launch ${date(p.targetDate)}`} />}
                  {segs.map((s, i) => (
                    <span key={i} className="absolute top-1/2 h-3.5 -translate-y-1/2" style={{ left: x(s.from), width: w(s.from, Math.max(s.to, s.from + 864e5)), background: COLOR[s.stage] }}
                      title={`${STAGE_LABEL[s.stage]} from ${date(new Date(s.from).toISOString())}`} />))}
                  {segs.slice(1).filter(s => STAGES.some(x => x.key === s.stage)).map((s, i) => (
                    <span key={`g${i}`} className="absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rotate-45 border border-white bg-navy-900" style={{ left: x(s.from) }} title={`Gate passed into ${STAGE_LABEL[s.stage]}`} />))}
                  {target && <span className="absolute top-1/2 h-4 w-0.5 -translate-y-1/2 bg-ink-700" style={{ left: x(target) }} title={`Target launch ${date(p.targetDate)}`} />}
                </Link>
              </div>
            );
          })}
          <div className="pointer-events-none absolute bottom-0 top-0 flex" style={{ left: `calc(16rem + (100% - 16rem) * ${(t - startQ) / span})` }}>
            <span className="h-full border-l border-ink-900" /><span className="absolute -top-0 left-1 bg-surface px-1 text-caption font-medium text-ink-900">Today</span>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap gap-3 text-caption text-ink-500">
          {[...STAGES, { key: 'on_hold' }, { key: 'rejected' }].map(s => <span key={s.key} className="flex items-center gap-1.5"><span className="h-2.5 w-3 rounded-sm" style={{ background: COLOR[s.key] }} />{STAGE_LABEL[s.key]}</span>)}
          <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rotate-45 bg-navy-900" />Gate</span>
          <span className="flex items-center gap-1.5"><span className="h-3 w-0.5 bg-ink-700" />Target launch</span>
        </div>
      </div>
    </div>
  );
}
