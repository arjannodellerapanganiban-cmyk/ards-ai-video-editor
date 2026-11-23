import { CalendarDays } from 'lucide-react';
import { PRESETS } from '../lib/dateRange.js';

export default function DateRangeFilter({ value, onChange, label = 'Date' }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <label className="relative">
        <span className="sr-only">{label} range</span>
        <CalendarDays size={15} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-3 pointer-events-none" />
        <select className="input pl-8 pr-8 w-auto" value={value.preset} onChange={(e) => onChange({ ...value, preset: e.target.value })}>
          {PRESETS.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
        </select>
      </label>
      {value.preset === 'custom' && (
        <div className="flex items-center gap-1.5">
          <input type="date" className="input w-auto" aria-label="From date" value={value.from || ''} onChange={(e) => onChange({ ...value, from: e.target.value })} />
          <span className="text-ink-3 text-sm">to</span>
          <input type="date" className="input w-auto" aria-label="To date" value={value.to || ''} onChange={(e) => onChange({ ...value, to: e.target.value })} />
        </div>
      )}
    </div>
  );
}
