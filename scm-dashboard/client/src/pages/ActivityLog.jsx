import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, Download, ChevronDown, ChevronRight, ScrollText } from 'lucide-react';
import { ENTITIES, ENTITY_KEYS } from '@shared/schema.js';
import { api, download } from '../lib/api.js';
import { resolveRange } from '../lib/dateRange.js';
import { ROUTES } from '../lib/routes.js';
import { fmtDateTime, relTime, TZ } from '../lib/format.js';
import DateRangeFilter from '../components/DateRangeFilter.jsx';
import { DiffTable } from '../components/RecordDrawer.jsx';
import { Badge, EmptyState } from '../components/ui.jsx';

const ACTION_TONE = { create: 'green', import: 'green', update: 'blue', archive: 'red', restore: 'purple', correct_date: 'amber', login: 'gray', logout: 'gray', export: 'gray', user_create: 'purple', user_update: 'purple', password_change: 'gray', sync: 'gray', approve: 'green', dismiss: 'amber' };
const LIMIT = 50;

export default function ActivityLog() {
  const [f, setF] = useState({ entity: '', user: '', action: '', q: '' });
  const [range, setRange] = useState({ preset: 'all' });
  const [data, setData] = useState({ rows: [], total: 0, users: [], actions: [] });
  const [offset, setOffset] = useState(0);
  const [open, setOpen] = useState(new Set());

  const query = () => {
    const r = resolveRange(range);
    const p = new URLSearchParams();
    Object.entries(f).forEach(([k, v]) => v && p.set(k, v));
    if (r.from) p.set('from', r.from.toISOString());
    if (r.to) p.set('to', r.to.toISOString());
    return p;
  };

  useEffect(() => {
    const t = setTimeout(() => {
      const p = query(); p.set('limit', LIMIT); p.set('offset', offset);
      api.get(`/api/audit?${p}`).then(setData).catch(() => {});
    }, 200);
    return () => clearTimeout(t);
  }, [f, range, offset]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => setOffset(0), [f, range]);

  const toggle = (id) => setOpen((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold tracking-tight">Activity log</h1>
          <p className="text-sm text-ink-2 mt-0.5">Append-only record of every change: who, what, previous and new value, and when. Stored in UTC, shown in {TZ}.</p>
        </div>
        <div className="flex gap-2">
          <button className="btn-secondary" onClick={() => download(`/api/audit/export?format=xlsx&${query()}`)}><Download size={15} /> Excel</button>
          <button className="btn-secondary" onClick={() => download(`/api/audit/export?format=csv&${query()}`)}><Download size={15} /> CSV</button>
        </div>
      </div>

      <div className="card">
        <div className="p-3 border-b border-line flex flex-col lg:flex-row gap-2">
          <label className="relative flex-1">
            <span className="sr-only">Search</span>
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
            <input className="input pl-9" placeholder="Search record names and values…" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} />
          </label>
          <div className="grid grid-cols-3 lg:flex gap-2">
            <select className="input lg:w-40" aria-label="Module" value={f.entity} onChange={(e) => setF({ ...f, entity: e.target.value })}>
              <option value="">All modules</option>
              {ENTITY_KEYS.map((k) => <option key={k} value={k}>{ENTITIES[k].short}</option>)}
              <option value="users">Users</option>
            </select>
            <select className="input lg:w-36" aria-label="User" value={f.user} onChange={(e) => setF({ ...f, user: e.target.value })}>
              <option value="">All users</option>
              {data.users.map((u) => <option key={u} value={u}>{u}</option>)}
            </select>
            <select className="input lg:w-36" aria-label="Action" value={f.action} onChange={(e) => setF({ ...f, action: e.target.value })}>
              <option value="">All actions</option>
              {data.actions.map((a) => <option key={a} value={a}>{a.replace('_', ' ')}</option>)}
            </select>
          </div>
          <DateRangeFilter value={range} onChange={setRange} />
        </div>

        {data.rows.length === 0 ? <EmptyState icon={ScrollText} title="No activity matches these filters" /> : (
          <ul className="divide-y divide-line">
            {data.rows.map((r) => {
              const hasDiff = r.previous || r.next;
              const isOpen = open.has(r.id);
              return (
                <li key={r.id}>
                  <button className="w-full text-left px-4 py-3 flex items-start gap-3 hover:bg-neutral-50" onClick={() => hasDiff && toggle(r.id)} aria-expanded={hasDiff ? isOpen : undefined}>
                    <span className="mt-0.5 text-ink-3 w-4">{hasDiff ? (isOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />) : null}</span>
                    <span className="flex-1 min-w-0 grid grid-cols-1 md:grid-cols-[170px_120px_1fr] gap-1 md:gap-3 items-start">
                      <span className="text-xs text-ink-2 tabular" title={`${r.ts} UTC`}>{fmtDateTime(r.ts)}<span className="block text-ink-3">{relTime(r.ts)}</span></span>
                      <span className="text-sm font-medium truncate">{r.username}</span>
                      <span className="min-w-0 text-sm">
                        <Badge tone={ACTION_TONE[r.action] || 'gray'} icon={false}>{r.action.replace('_', ' ')}</Badge>{' '}
                        {r.entity && <span className="text-ink-3">{ENTITIES[r.entity]?.short || r.entity}</span>}
                        {r.record_label && <span className="text-ink"> · {r.record_label}</span>}
                        {r.record_id && <span className="text-ink-3"> #{r.record_id}</span>}
                        {r.note && <span className="block text-xs text-ink-3 italic mt-0.5">{r.note}</span>}
                        {hasDiff && !isOpen && r.action === 'update' && <span className="block text-xs text-ink-3 mt-0.5">Changed: {Object.keys(r.next || {}).map((k) => k.replace(/_/g, ' ')).join(', ')}</span>}
                      </span>
                    </span>
                  </button>
                  {isOpen && (
                    <div className="px-4 pb-4 md:pl-[calc(1rem+28px+170px+12px)]">
                      {r.action === 'create' || r.action === 'import'
                        ? <DiffTable entity={ENTITIES[r.entity] ? r.entity : null} previous={null} next={r.next} />
                        : <DiffTable entity={ENTITIES[r.entity] ? r.entity : null} previous={r.previous} next={r.next} />}
                      {ENTITIES[r.entity] && r.record_id && <Link className="text-xs text-brand-600 hover:underline mt-2 inline-block" to={`${ROUTES[r.entity]}?open=${r.record_id}`}>Open record</Link>}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <div className="flex items-center justify-between px-4 py-3 border-t border-line text-sm text-ink-2">
          <span className="tabular">{data.total} event{data.total === 1 ? '' : 's'}</span>
          <div className="flex items-center gap-2">
            <button className="btn-secondary h-8" disabled={offset === 0} onClick={() => setOffset((o) => Math.max(0, o - LIMIT))}>Newer</button>
            <button className="btn-secondary h-8" disabled={offset + LIMIT >= data.total} onClick={() => setOffset((o) => o + LIMIT)}>Older</button>
          </div>
        </div>
      </div>
    </div>
  );
}
