import { useEffect, useMemo, useState } from 'react';
import { X, Lock, History, FileEdit, AlertTriangle, Archive, RotateCcw, CheckCircle2, Info } from 'lucide-react';
import { ENTITIES, COGS_LIMIT_PCT, derive, fieldOf } from '@shared/schema.js';
import { api } from '../lib/api.js';
import { useApp } from '../lib/store.jsx';
import { fmtDateTime, fmtMoney, fmtPct, fmtDuration, toLocalInput, fromLocalInput, relTime, TZ } from '../lib/format.js';
import { DemoPill, Progress, Badge } from './ui.jsx';

const APPROVAL_VALUES = ['Approved', 'Rejected'];

function initialForm(entity, record) {
  const f = {};
  for (const fd of ENTITIES[entity].fields) {
    if (record) f[fd.key] = record[fd.key] ?? (fd.type === 'checklist' ? {} : '');
    else f[fd.key] = fd.default ?? (fd.type === 'checklist' ? {} : '');
  }
  return f;
}

export default function RecordDrawer({ entity, record, onClose, suggestions }) {
  const def = ENTITIES[entity];
  const { can, upsert, toast } = useApp();
  const isNew = !record;
  const archived = !!record?.archived_at;
  const readOnly = archived || !can(isNew ? 'create' : 'update');
  const [form, setForm] = useState(() => initialForm(entity, record));
  const [unlocked, setUnlocked] = useState(new Set());
  const [tab, setTab] = useState('details');
  const [errors, setErrors] = useState([]);
  const [saving, setSaving] = useState(false);
  const [history, setHistory] = useState(null);

  useEffect(() => { setForm(initialForm(entity, record)); setErrors([]); setUnlocked(new Set()); }, [entity, record]);
  useEffect(() => {
    const h = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);
  useEffect(() => {
    if (tab === 'history' && record) api.get(`/api/records/${entity}/${record.id}/history`).then(setHistory).catch((e) => toast(e.message, 'red'));
  }, [tab, record, entity, toast]);

  const computed = useMemo(() => derive(entity, form), [entity, form]);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const diff = () => {
    const out = {};
    for (const fd of def.fields) {
      const a = record?.[fd.key] ?? (fd.type === 'checklist' ? {} : '');
      const b = form[fd.key];
      if (JSON.stringify(a ?? '') !== JSON.stringify(b ?? '')) out[fd.key] = b === '' ? null : b;
    }
    return out;
  };

  async function save() {
    setSaving(true); setErrors([]);
    try {
      let saved;
      if (isNew) {
        const body = Object.fromEntries(Object.entries(form).filter(([, v]) => v !== '' && v !== null));
        saved = await api.post(`/api/records/${entity}`, body);
        toast(`${def.singular} created`);
      } else {
        const d = diff();
        if (!Object.keys(d).length) { onClose(); return; }
        saved = await api.patch(`/api/records/${entity}/${record.id}`, d);
        toast(`${def.singular} updated`);
      }
      upsert(entity, saved);
      onClose(saved);
    } catch (e) {
      setErrors(e.details?.length ? e.details : [e.message]);
    } finally { setSaving(false); }
  }

  async function archiveOrRestore() {
    try {
      if (archived) {
        const r = await api.post(`/api/records/${entity}/${record.id}/restore`);
        upsert(entity, r); toast('Record restored');
      } else {
        const reason = window.prompt('Archive this record? It stays in the history and can be restored by an admin.\n\nReason (optional):');
        if (reason === null) return;
        const r = await api.del(`/api/records/${entity}/${record.id}`, { reason });
        upsert(entity, r); toast('Record archived');
      }
      onClose();
    } catch (e) { toast(e.message, 'red'); }
  }

  const autoDateFields = new Set((def.autoDates || []).map((a) => a.field));

  function renderField(fd) {
    const v = form[fd.key];
    const id = `f-${fd.key}`;
    const locked = fd.businessDate && record?.[fd.key] && !unlocked.has(fd.key);
    const disabled = readOnly || locked;
    let control;
    switch (fd.type) {
      case 'select':
        control = (
          <select id={id} className="input" value={v || ''} disabled={disabled} onChange={(e) => set(fd.key, e.target.value)}>
            {!fd.required && <option value="">—</option>}
            {fd.options.map((o) => {
              const restricted = ((entity === 'quotations' || entity === 'photo_qc') && fd.key === 'approval_status' && APPROVAL_VALUES.includes(o.value) && !can('approve'));
              return <option key={o.value} value={o.value} disabled={restricted && record?.[fd.key] !== o.value}>{o.value}{restricted ? ' (manager only)' : ''}</option>;
            })}
          </select>
        );
        break;
      case 'textarea':
        control = <textarea id={id} rows={3} className="input" value={v || ''} disabled={disabled} onChange={(e) => set(fd.key, e.target.value)} />;
        break;
      case 'currency':
      case 'percent':
      case 'number':
        control = (
          <div className="relative">
            {fd.type === 'currency' && <span className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-3 text-sm">€</span>}
            <input id={id} type="number" step="0.01" min={fd.min} max={fd.max} className={`input tabular ${fd.type === 'currency' ? 'pl-7' : ''}`} value={v ?? ''} disabled={disabled} onChange={(e) => set(fd.key, e.target.value === '' ? '' : Number(e.target.value))} />
            {fd.type === 'percent' && <span className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-3 text-sm">%</span>}
          </div>
        );
        break;
      case 'datetime':
        control = locked ? (
          <div className="flex items-center gap-2">
            <div className="input flex items-center gap-2 bg-neutral-50 text-ink-2" id={id}><Lock size={13} aria-hidden />{fmtDateTime(v)}</div>
            {can('correct_date') && !archived && <button type="button" className="btn-ghost h-9 text-xs" onClick={() => setUnlocked((s) => new Set(s).add(fd.key))}>Correct</button>}
          </div>
        ) : (
          <input id={id} type="datetime-local" className="input" value={toLocalInput(v)} disabled={readOnly} onChange={(e) => set(fd.key, fromLocalInput(e.target.value))} />
        );
        break;
      case 'checklist':
        return (
          <fieldset key={fd.key} className="sm:col-span-2 rounded-lg border border-line p-3">
            <legend className="px-1 text-xs font-medium text-ink-2">{fd.label} <span className="ml-1"><Progress value={{ done: fd.items.filter((i) => v?.[i.key]).length, total: fd.items.length }} /></span></legend>
            <div className="space-y-1.5">
              {fd.items.map((i) => (
                <label key={i.key} className="flex items-start gap-2 text-sm cursor-pointer">
                  <input type="checkbox" className="mt-0.5 h-4 w-4 rounded border-line accent-neutral-900" disabled={readOnly} checked={!!v?.[i.key]}
                    onChange={(e) => set(fd.key, { ...(v || {}), [i.key]: e.target.checked ? (record?.[fd.key]?.[i.key] || true) : undefined })} />
                  <span className="flex-1">{i.label}</span>
                  {typeof v?.[i.key] === 'string' && <span className="text-[11px] text-ink-3 tabular whitespace-nowrap">{fmtDateTime(v[i.key])}</span>}
                </label>
              ))}
            </div>
          </fieldset>
        );
      default:
        control = (
          <>
            <input id={id} list={fd.suggest ? `${id}-list` : undefined} className="input" value={v || ''} disabled={disabled} onChange={(e) => set(fd.key, e.target.value)} />
            {fd.suggest && <datalist id={`${id}-list`}>{(suggestions?.[fd.key] || []).map((s) => <option key={s} value={s} />)}</datalist>}
          </>
        );
    }
    const wide = fd.type === 'textarea';
    return (
      <div key={fd.key} className={wide ? 'sm:col-span-2' : ''}>
        <label htmlFor={id} className="label">{fd.label}{fd.required && <span className="text-red-600"> *</span>}</label>
        {control}
        {fd.businessDate && !v && autoDateFields.has(fd.key) && !readOnly && <p className="text-[11px] text-ink-3 mt-1">Set automatically when the status reaches this step, or enter it manually.</p>}
        {fd.businessDate && unlocked.has(fd.key) && <p className="text-[11px] text-amber-700 mt-1">Admin correction. The original value is kept in the activity log.</p>}
        {fd.help && <p className="text-[11px] text-ink-3 mt-1">{fd.help}</p>}
      </div>
    );
  }

  const title = record ? record[def.titleField] : `New ${def.singular.toLowerCase()}`;
  const businessDates = def.fields.filter((f) => f.businessDate);
  const otherFields = def.fields.filter((f) => !f.businessDate);

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/25" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside role="dialog" aria-modal="true" aria-label={title} className="h-full w-full max-w-2xl bg-white shadow-2xl flex flex-col">
        <header className="px-5 pt-4 border-b border-line">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs text-ink-3">{def.short}{record ? ` · #${record.id}` : ''}</p>
              <h2 className="font-semibold text-lg truncate flex items-center gap-2">{title} {record?.is_demo && <DemoPill />}</h2>
              {archived && <Badge tone="gray" className="mt-1">Archived {fmtDateTime(record.archived_at)} by {record.archived_by}</Badge>}
            </div>
            <button className="btn-ghost h-8 px-2" onClick={() => onClose()} aria-label="Close"><X size={18} /></button>
          </div>
          {record && (
            <nav className="flex gap-4 mt-3 text-sm" role="tablist">
              {[['details', 'Details', FileEdit], ['history', 'History', History]].map(([k, l, I]) => (
                <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`pb-2.5 -mb-px border-b-2 flex items-center gap-1.5 ${tab === k ? 'border-ink text-ink font-medium' : 'border-transparent text-ink-2 hover:text-ink'}`}><I size={14} />{l}</button>
              ))}
            </nav>
          )}
        </header>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {tab === 'details' ? (
            <div className="space-y-5">
              {entity === 'quotations' && <CogsPanel form={form} computed={computed} />}
              {errors.length > 0 && (
                <div className="rounded-lg bg-red-50 ring-1 ring-red-200 p-3 text-sm text-red-900">
                  <p className="font-medium flex items-center gap-1.5"><AlertTriangle size={15} /> Could not save</p>
                  <ul className="list-disc ml-5 mt-1 space-y-0.5">{errors.map((e) => <li key={e}>{e}</li>)}</ul>
                </div>
              )}
              {readOnly && !archived && <p className="text-sm text-ink-2 flex items-center gap-1.5"><Info size={14} /> Your role has read-only access.</p>}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">{otherFields.map(renderField)}</div>

              <section>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-3 mb-2 flex items-center gap-1.5"><Lock size={12} /> Business dates · shown in {TZ}</h3>
                <p className="text-xs text-ink-3 mb-3">Historical dates are locked once set and are never overwritten by later edits.</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">{businessDates.map(renderField)}</div>
              </section>

              {def.computed.some((c) => c.type === 'duration') && (
                <section>
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-3 mb-2">Calculated</h3>
                  <dl className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    {def.computed.filter((c) => c.type === 'duration').map((c) => (
                      <div key={c.key} className="rounded-lg bg-neutral-50 px-3 py-2"><dt className="text-[11px] text-ink-3">{c.label}</dt><dd className="font-semibold tabular">{fmtDuration(computed[c.key])}</dd></div>
                    ))}
                  </dl>
                </section>
              )}

              {record && (
                <section className="text-xs text-ink-2 grid grid-cols-2 gap-2 rounded-lg border border-line p-3">
                  <div><span className="text-ink-3">Created</span><br />{fmtDateTime(record.created_at)} · {record.created_by}</div>
                  <div><span className="text-ink-3">Last updated</span><br />{fmtDateTime(record.updated_at)} · {record.updated_by}</div>
                </section>
              )}
            </div>
          ) : (
            <HistoryList entity={entity} rows={history} />
          )}
        </div>

        <footer className="px-5 py-3 border-t border-line flex items-center gap-2">
          {record && can(archived ? 'restore' : 'archive') && (
            <button className={archived ? 'btn-secondary' : 'btn-danger'} onClick={archiveOrRestore}>
              {archived ? <><RotateCcw size={15} /> Restore</> : <><Archive size={15} /> Archive</>}
            </button>
          )}
          <div className="flex-1" />
          <button className="btn-secondary" onClick={() => onClose()}>{readOnly ? 'Close' : 'Cancel'}</button>
          {!readOnly && tab === 'details' && <button className="btn-primary" disabled={saving} onClick={save}>{saving ? 'Saving…' : isNew ? 'Create' : 'Save changes'}</button>}
        </footer>
      </aside>
    </div>
  );
}

function CogsPanel({ form, computed }) {
  const c = computed.cogs_pct;
  if (c === null || c === undefined) {
    return <div className="rounded-lg bg-neutral-50 ring-1 ring-line p-3 text-sm text-ink-2">Enter quoted cost and selling price to check the {COGS_LIMIT_PCT}% COGS limit.</div>;
  }
  const over = c > COGS_LIMIT_PCT;
  const width = Math.min(100, (c / 60) * 100);
  return (
    <div className={`rounded-lg p-3 ring-1 ${over ? 'bg-red-50 ring-red-200' : 'bg-emerald-50 ring-emerald-200'}`}>
      <div className="flex items-center justify-between gap-3">
        <p className={`text-sm font-semibold flex items-center gap-1.5 ${over ? 'text-red-800' : 'text-emerald-800'}`}>
          {over ? <AlertTriangle size={16} /> : <CheckCircle2 size={16} />}
          COGS {fmtPct(c)} {over ? `exceeds the ${COGS_LIMIT_PCT}% limit` : `is within the ${COGS_LIMIT_PCT}% limit`}
        </p>
        <span className="text-xs text-ink-2 tabular">Cost {fmtMoney(form.quoted_cost)} / net price {fmtMoney(computed.net_price)}</span>
      </div>
      <div className="relative mt-2 h-2 rounded-full bg-white/70">
        <div className={`h-full rounded-full ${over ? 'bg-[#d03b3b]' : 'bg-[#0ca30c]'}`} style={{ width: `${width}%` }} />
        <div className="absolute -top-1 h-4 w-0.5 bg-ink" style={{ left: `${(COGS_LIMIT_PCT / 60) * 100}%` }} title="30% limit" />
      </div>
      {over && (
        <p className="text-xs text-red-900 mt-2">
          SOP: ask sourcing to negotiate a better cost first. If it cannot be reduced, raise the selling price to at least <strong>{fmtMoney(computed.target_price)}</strong> (same discount) to return to target. Approval is blocked until COGS ≤ {COGS_LIMIT_PCT}%.
        </p>
      )}
    </div>
  );
}

const ACTION_LABEL = { create: 'Created', update: 'Updated', import: 'Imported', archive: 'Archived', restore: 'Restored', correct_date: 'Corrected date' };

export function fmtAuditValue(entity, key, v) {
  if (v === null || v === undefined || v === '') return '—';
  const f = entity ? fieldOf(entity, key) : null;
  if (f?.type === 'datetime' || /(_at|date|_requested|_received|_decided|_resolved|deadline|expected)/.test(key) && typeof v === 'string' && !Number.isNaN(Date.parse(v)) && v.includes('T')) return fmtDateTime(v);
  if (f?.type === 'checklist' && typeof v === 'object') {
    const done = f.items.filter((i) => v[i.key]);
    return done.length ? done.map((i) => i.label.replace(/^\d+\.\s*/, '')).join('; ') : 'none ticked';
  }
  if (f?.type === 'currency') return fmtMoney(v);
  if (f?.type === 'percent') return fmtPct(v);
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}

export function DiffTable({ entity, previous, next }) {
  const keys = [...new Set([...Object.keys(previous || {}), ...Object.keys(next || {})])];
  if (!keys.length) return null;
  const label = (k) => (entity && fieldOf(entity, k)?.label) || k.replace(/_/g, ' ');
  return (
    <table className="w-full text-xs mt-2">
      <thead><tr className="text-ink-3 text-left"><th className="font-medium py-1 pr-2 w-1/3">Field</th><th className="font-medium py-1 pr-2">Previous</th><th className="font-medium py-1">New</th></tr></thead>
      <tbody>
        {keys.map((k) => (
          <tr key={k} className="border-t border-line align-top">
            <td className="py-1.5 pr-2 text-ink-2">{label(k)}</td>
            <td className="py-1.5 pr-2 text-red-800 line-through decoration-red-300 break-words">{previous ? fmtAuditValue(entity, k, previous[k]) : '—'}</td>
            <td className="py-1.5 text-emerald-800 break-words">{next ? fmtAuditValue(entity, k, next[k]) : '—'}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function HistoryList({ entity, rows }) {
  if (!rows) return <p className="text-sm text-ink-3">Loading history…</p>;
  if (!rows.length) return <p className="text-sm text-ink-3">No history yet.</p>;
  return (
    <ol className="relative border-l border-line ml-2 space-y-5">
      {rows.map((r) => (
        <li key={r.id} className="ml-4">
          <span className="absolute -left-[5px] mt-1.5 h-2.5 w-2.5 rounded-full bg-ink" />
          <p className="text-sm"><strong>{ACTION_LABEL[r.action] || r.action}</strong> by {r.username}</p>
          <p className="text-xs text-ink-3" title={`${r.ts} UTC`}>{fmtDateTime(r.ts)} · {relTime(r.ts)}</p>
          {r.note && <p className="text-xs text-ink-2 mt-1 italic">{r.note}</p>}
          {r.action !== 'create' && r.action !== 'import' && <DiffTable entity={entity} previous={r.previous} next={r.next} />}
        </li>
      ))}
    </ol>
  );
}
