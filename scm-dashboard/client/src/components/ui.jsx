import { useEffect } from 'react';
import { X, AlertTriangle, CheckCircle2, CircleDot, XCircle, Clock, MinusCircle } from 'lucide-react';
import { ENTITIES, COGS_LIMIT_PCT } from '@shared/schema.js';
import { fmtDate, fmtMoney, fmtPct, fmtDuration } from '../lib/format.js';

export const TONES = {
  gray: 'bg-neutral-100 text-neutral-700 ring-neutral-200',
  blue: 'bg-blue-50 text-blue-800 ring-blue-200',
  green: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  amber: 'bg-amber-50 text-amber-800 ring-amber-200',
  red: 'bg-red-50 text-red-800 ring-red-200',
  purple: 'bg-violet-50 text-violet-800 ring-violet-200',
};
const TONE_ICON = { gray: MinusCircle, blue: CircleDot, green: CheckCircle2, amber: Clock, red: XCircle, purple: CircleDot };

// Status is never colour-only: every badge carries an icon and its text label.
export function Badge({ tone = 'gray', children, icon = true, className = '' }) {
  const Icon = TONE_ICON[tone] || CircleDot;
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset whitespace-nowrap ${TONES[tone]} ${className}`}>
      {icon && <Icon size={12} aria-hidden />}{children}
    </span>
  );
}

export const DemoPill = () => (
  <span title="Example record – not real business data" className="inline-flex items-center rounded px-1.5 py-px text-[10px] font-bold tracking-wider bg-amber-100 text-amber-900 ring-1 ring-inset ring-amber-300">DEMO</span>
);

export function toneOf(entity, key, value) {
  const f = ENTITIES[entity].fields.find((x) => x.key === key);
  return f?.options?.find((o) => o.value === value)?.tone || 'gray';
}

export function Progress({ value }) {
  if (!value) return '—';
  const pct = value.total ? (value.done / value.total) * 100 : 0;
  const tone = value.done === value.total ? 'bg-emerald-500' : value.done ? 'bg-brand-500' : 'bg-neutral-300';
  return (
    <span className="inline-flex items-center gap-2 tabular">
      <span className="h-1.5 w-14 rounded-full bg-neutral-100 overflow-hidden"><span className={`block h-full rounded-full ${tone}`} style={{ width: `${pct}%` }} /></span>
      <span className="text-xs text-ink-2">{value.done}/{value.total}</span>
    </span>
  );
}

// Renders any field or computed value for display in tables / cards.
export function Value({ entity, field, record }) {
  const isComputed = !!ENTITIES[entity].computed.find((c) => c.key === field.key);
  const v = isComputed ? record.computed?.[field.key] : record[field.key];
  switch (field.type) {
    case 'select':
      if (field.key === 'store') return v ? <span className="whitespace-nowrap">{v}</span> : <span className="text-ink-3">—</span>;
      return v ? <Badge tone={toneOf(entity, field.key, v)}>{v}</Badge> : <span className="text-ink-3">—</span>;
    case 'currency': return <span className="tabular">{fmtMoney(v)}</span>;
    case 'percent':
      if (entity === 'quotations' && field.key === 'cogs_pct' && v !== null && v !== undefined) {
        const over = v > COGS_LIMIT_PCT;
        return over
          ? <span className="inline-flex items-center gap-1 font-semibold text-red-700 tabular" title={`Above the ${COGS_LIMIT_PCT}% COGS limit`}><AlertTriangle size={14} aria-hidden />{fmtPct(v)}<span className="sr-only"> above limit</span></span>
          : <span className="inline-flex items-center gap-1 text-emerald-700 tabular"><CheckCircle2 size={14} aria-hidden />{fmtPct(v)}</span>;
      }
      return <span className="tabular">{fmtPct(v)}</span>;
    case 'datetime': return <span className="tabular whitespace-nowrap">{fmtDate(v)}</span>;
    case 'duration': {
      if (field.key === 'delay_days' && v > 0) return <Badge tone="red">{fmtDuration(v)} late</Badge>;
      if (field.key === 'delay_days' && v === 0) return <span className="text-emerald-700 text-sm">On time</span>;
      return <span className="tabular text-ink-2">{fmtDuration(v)}</span>;
    }
    case 'progress': return <Progress value={v} />;
    case 'flag': return v ? <Badge tone="red">Overdue</Badge> : <span className="text-ink-3">—</span>;
    case 'textarea': return <span className="line-clamp-2 max-w-[280px] text-ink-2" title={v || ''}>{v || '—'}</span>;
    default: return v ? <span className="whitespace-nowrap">{String(v)}</span> : <span className="text-ink-3">—</span>;
  }
}

export function Modal({ open, onClose, title, children, footer, wide }) {
  useEffect(() => {
    if (!open) return;
    const h = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/30 p-0 sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={title} className={`card w-full ${wide ? 'sm:max-w-3xl' : 'sm:max-w-lg'} max-h-[92vh] flex flex-col rounded-b-none sm:rounded-xl`}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-line">
          <h2 className="font-semibold">{title}</h2>
          <button className="btn-ghost h-8 px-2" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </div>
        <div className="overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="px-5 py-3 border-t border-line flex justify-end gap-2">{footer}</div>}
      </div>
    </div>
  );
}

export function EmptyState({ icon: Icon, title, children }) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-14 px-6">
      {Icon && <div className="h-11 w-11 rounded-full bg-neutral-100 grid place-items-center mb-3"><Icon size={20} className="text-ink-3" /></div>}
      <p className="font-medium">{title}</p>
      {children && <p className="text-sm text-ink-2 mt-1 max-w-sm">{children}</p>}
    </div>
  );
}

export function Toasts({ toasts }) {
  return (
    <div className="fixed bottom-4 right-4 left-4 sm:left-auto z-[60] flex flex-col gap-2 items-end pointer-events-none" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`pointer-events-auto max-w-md w-full sm:w-auto rounded-lg px-4 py-3 text-sm shadow-lg ring-1 ${t.tone === 'red' ? 'bg-red-50 text-red-900 ring-red-200' : 'bg-ink text-white ring-black'}`}>
          {t.message}
        </div>
      ))}
    </div>
  );
}
