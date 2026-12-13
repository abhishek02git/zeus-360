// Administration page frame: header + tabs (Users · Audit Log · Settings · Reference Data).
import { PageHeader } from '@/components/ui';
import { AdminTabs } from './common.jsx';

export function AdminHeader({ active, actions, description }) {
  return (
    <PageHeader section="admin" title="Administration" description={description} actions={actions} nav={<AdminTabs />} />
  );
}

export function AdminFooter() {
  return <p className="mt-6 text-caption text-ink-500">Every change made here is written to the audit log with the before and after values. E-mail is queued in the outbox only in phase 1 (no SMTP).</p>;
}

/** Market picker: "All markets" or a selection (ADM-002). */
export function MarketPicker({ markets, allMarkets, selected, onChange, canAll = true, error }) {
  return (
    <fieldset>
      <legend className="label">Markets <span className="font-normal text-ink-500">(required)</span></legend>
      {canAll && (
        <label className="mb-2 inline-flex items-center gap-2 text-body"><input type="checkbox" className="h-4 w-4 accent-blue-600" checked={allMarkets} onChange={e => onChange(e.target.checked, selected)} />All markets</label>
      )}
      <div className="flex flex-wrap gap-2">
        {markets.map(m => {
          const on = allMarkets || selected.includes(m.code);
          return (
            <label key={m.code} className={`inline-flex h-8 cursor-pointer items-center gap-2 rounded-md border px-3 text-small ${on ? 'border-blue-600 bg-blue-50 text-ink-900' : 'border-line text-ink-700'} ${allMarkets ? 'opacity-60' : ''}`}>
              <input type="checkbox" className="h-4 w-4 accent-blue-600" disabled={allMarkets} checked={on}
                onChange={e => onChange(false, e.target.checked ? [...selected, m.code] : selected.filter(c => c !== m.code))} />{m.name}
            </label>
          );
        })}
      </div>
      {error && <p className="mt-1 text-small text-danger-fg" role="alert">{error}</p>}
    </fieldset>
  );
}
