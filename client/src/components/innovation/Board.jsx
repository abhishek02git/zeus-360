// NPD board view (NPD-002/003): six stage columns, side-state strip, drag to the next stage, "Move to…" on every card.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { cx, Progress, useToast, StatusBadge } from '@/components/ui';
import { api } from '@/lib/api.js';
import { date } from '@/lib/format.js';
import { STAGES, SIDE, STAGE_INDEX, STAGE_LABEL, ZoneChip, MoveMenu } from './shared.jsx';
import { linkTo } from '@/lib/links.js';

function Card({ p, zones, canManage, onMove, onDragStart }) {
  return (
    <article draggable={canManage} onDragStart={e => { e.dataTransfer.setData('text/plain', p.ref); e.dataTransfer.effectAllowed = 'move'; onDragStart?.(p); }}
      className={cx('flex h-full flex-col rounded-md border border-line bg-surface p-2.5 transition-colors hover:border-ink-400/60', canManage && 'cursor-grab active:cursor-grabbing')}>
      <div className="flex items-start justify-between gap-2">
        <span className="tnum whitespace-nowrap text-caption text-ink-500">{p.ref}</span>
        {canManage && <div className="-mr-2 -mt-2"><MoveMenu project={p} onPick={onMove} /></div>}
      </div>
      <Link to={linkTo.npd(p.ref)} className="mt-0.5 block text-small font-medium leading-snug text-ink-900 hover:text-blue-600">{p.title}</Link>
      {p.zoneId && <p className="mt-1 text-caption text-ink-500"><ZoneChip zoneId={p.zoneId} zones={zones} className="whitespace-normal" /></p>}
      {p.awaitingDecision && <StatusBadge className="mt-2" tone="neutral" label={`${p.gate} decision`} title={`Awaiting ${p.gate} decision`} />}
      {p.gateStatus === 'changes_requested' && <StatusBadge className="mt-2" tone="warning" label="Changes requested" />}
      {p.gate && STAGE_INDEX[p.stage] != null && p.stage !== 'launched' && (
        <div className="mt-3"><div className="mb-1 flex justify-between text-caption text-ink-500"><span>{p.gate} checklist</span><span>{p.checklistProgress}%</span></div>
          <Progress value={p.checklistProgress} tone={p.checklistProgress === 100 ? 'success' : 'info'} label={`${p.ref} checklist ${p.checklistProgress}%`} /></div>
      )}
      <div className="mt-auto flex flex-wrap items-center justify-between gap-x-2 pt-3 text-caption text-ink-500">
        <span className="whitespace-nowrap">{p.owner?.name || 'Unassigned'}</span>
        {p.targetDate && <span className="tnum whitespace-nowrap" title="Target launch">{date(p.targetDate)}</span>}
      </div>
    </article>
  );
}

export default function Board({ projects, zones, canManage, onMove }) {
  const toast = useToast(); const qc = useQueryClient();
  const [dragging, setDragging] = useState(null); const [over, setOver] = useState(null);
  const [sideOpen, setSideOpen] = useState(false);
  const cols = STAGES.filter(s => s.key !== 'launched');
  const by = k => projects.filter(p => p.stage === k);
  const rows = Math.max(1, ...cols.map(s => by(s.key).length));

  const drop = async (stage) => {
    const p = dragging; setDragging(null); setOver(null);
    if (!p || p.stage === stage) return;
    if (p.stage === 'on_hold' || p.stage === 'rejected') return onMove({ project: p, to: p.priorStage || 'idea' });
    const from = STAGE_INDEX[p.stage], to = STAGE_INDEX[stage];
    if (from == null || to == null || Math.abs(to - from) !== 1 || stage === 'launched') {
      // Anything other than a plain one-step forward move needs data: open the dialog.
      if (stage === 'launched' || stage === 'on_hold' || stage === 'rejected' || to === from - 1) return onMove({ project: p, to: stage });
      toast('Projects move one stage at a time.', 'warning'); return;
    }
    if (to === from - 1) return onMove({ project: p, to: stage });
    try {
      await api(`/npd/${p.ref}/transitions`, { method: 'POST', body: { to: stage } });
      toast(`${p.ref} moved to ${STAGE_LABEL[stage]}.`);
      qc.invalidateQueries({ queryKey: ['npd'] });
    } catch (e) { toast(e.message, 'error'); }
  };

  const dz = key => canManage ? {
    onDragOver: e => { e.preventDefault(); setOver(key); }, onDragLeave: () => setOver(o => (o === key ? null : o)), onDrop: e => { e.preventDefault(); drop(key); },
  } : {};

  const closed = [{ key: 'launched', label: 'Launched' }, ...SIDE];
  return (
    <div aria-label="NPD board">
      <div className="overflow-x-auto pb-2 scrollbar-thin">
        {/* Cards share grid rows across columns (subgrid), so cards in the same row are the same height. */}
        <div className="grid min-w-[1000px] grid-cols-6 gap-x-3">
          {cols.map(s => (
            <section key={s.key} aria-label={`${s.label} column`} {...dz(s.key)} style={{ gridRow: `span ${rows + 1}` }}
              className={cx('grid min-w-0 grid-rows-subgrid gap-y-2 rounded-md bg-canvas px-2 pb-2', over === s.key && 'ring-2 ring-blue-500')}>
              <header className="-mx-2 flex items-center justify-between gap-2 px-3 pt-2.5">
                <h3 className="truncate text-small font-semibold text-ink-900">{s.label}</h3>
                <span className="tnum text-caption text-ink-500">{by(s.key).length}</span>
              </header>
              {by(s.key).map(p => <Card key={p.ref} p={p} zones={zones} canManage={canManage} onMove={onMove} onDragStart={setDragging} />)}
              {!by(s.key).length && <p className="px-1 py-4 text-center text-caption text-ink-500">No projects</p>}
            </section>
          ))}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-line-soft pt-3 text-small">
        {closed.map(s => (
          <div key={s.key} {...dz(s.key)} className={cx('rounded px-1 text-ink-500', over === s.key && 'ring-2 ring-blue-500')}>
            {s.label} <span className="tnum font-medium text-ink-900">{by(s.key).length}</span>
          </div>))}
        <button type="button" onClick={() => setSideOpen(o => !o)} aria-expanded={sideOpen} className="font-medium text-blue-600 hover:text-blue-700">
          {sideOpen ? 'Hide closed projects' : 'Show closed projects'}
        </button>
      </div>

      {sideOpen && (
        <div className="mt-3 grid gap-4 md:grid-cols-3">
          {closed.map(s => (
            <div key={s.key}>
              <h3 className="mb-1.5 flex items-center justify-between text-small font-semibold text-ink-900">{s.label}<span className="text-caption font-normal text-ink-500">{by(s.key).length}</span></h3>
              <div className="flex flex-col gap-2">
                {by(s.key).map(p => (
                  <div key={p.ref} className="rounded-md border border-line p-2">
                    <div className="flex items-start justify-between gap-1">
                      <Link to={linkTo.npd(p.ref)} className="min-w-0 text-small font-medium text-ink-900 hover:text-blue-600"><span className="block text-caption font-normal text-ink-500">{p.ref}</span>{p.title}</Link>
                      {canManage && <MoveMenu project={p} onPick={onMove} />}
                    </div>
                    {s.key !== 'launched' && <p className="mt-1 text-caption text-ink-500">From {STAGE_LABEL[p.priorStage] || '–'}</p>}
                    {s.key === 'launched' && p.launched && <p className="mt-1 text-caption text-ink-500">Launched {date(p.launched)}</p>}
                  </div>))}
                {!by(s.key).length && <p className="text-caption text-ink-500">None</p>}
              </div>
            </div>))}
        </div>
      )}
    </div>
  );
}
