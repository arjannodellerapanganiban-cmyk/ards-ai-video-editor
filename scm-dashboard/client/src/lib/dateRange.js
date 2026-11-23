// Date-range presets, computed in the viewer's local timezone and compared against UTC timestamps.
export const PRESETS = [
  { key: 'all', label: 'All time' },
  { key: 'today', label: 'Today' },
  { key: 'yesterday', label: 'Yesterday' },
  { key: '7d', label: 'Last 7 days' },
  { key: '30d', label: 'Last 30 days' },
  { key: 'month', label: 'This month' },
  { key: 'custom', label: 'Custom range' },
];

const startOfDay = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const endOfDay = (d) => { const x = new Date(d); x.setHours(23, 59, 59, 999); return x; };

export function resolveRange(range) {
  const now = new Date();
  switch (range?.preset) {
    case 'today': return { from: startOfDay(now), to: endOfDay(now) };
    case 'yesterday': { const y = new Date(now); y.setDate(y.getDate() - 1); return { from: startOfDay(y), to: endOfDay(y) }; }
    case '7d': { const f = new Date(now); f.setDate(f.getDate() - 6); return { from: startOfDay(f), to: endOfDay(now) }; }
    case '30d': { const f = new Date(now); f.setDate(f.getDate() - 29); return { from: startOfDay(f), to: endOfDay(now) }; }
    case 'month': return { from: new Date(now.getFullYear(), now.getMonth(), 1), to: endOfDay(now) };
    case 'custom': return {
      from: range.from ? startOfDay(new Date(`${range.from}T00:00`)) : null,
      to: range.to ? endOfDay(new Date(`${range.to}T00:00`)) : null,
    };
    default: return { from: null, to: null };
  }
}

export function inRange(iso, resolved) {
  if (!resolved.from && !resolved.to) return true;
  if (!iso) return false;
  const t = new Date(iso).getTime();
  return (!resolved.from || t >= resolved.from.getTime()) && (!resolved.to || t <= resolved.to.getTime());
}

export function rangeLabel(range) {
  const p = PRESETS.find((x) => x.key === range?.preset) || PRESETS[0];
  if (p.key !== 'custom') return p.label;
  return `${range.from || '…'} → ${range.to || '…'}`;
}
