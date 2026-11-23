import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, Search, Upload, Download, ArrowUpDown, ArrowUp, ArrowDown, X, Archive, AlertTriangle, SlidersHorizontal, Inbox } from 'lucide-react';
import { ENTITIES, COGS_LIMIT_PCT, fieldOf } from '@shared/schema.js';
import { api, download } from '../lib/api.js';
import { useApp } from '../lib/store.jsx';
import { resolveRange, inRange } from '../lib/dateRange.js';
import { Value, DemoPill, EmptyState, TONES, toneOf } from '../components/ui.jsx';
import DateRangeFilter from '../components/DateRangeFilter.jsx';
import RecordDrawer from '../components/RecordDrawer.jsx';
import ImportDialog from '../components/ImportDialog.jsx';

// Quick filters ("flags") per module, mostly driven by calculated values.
const FLAGS = {
  quotations: [
    { key: 'open', label: 'Open', test: (r) => r.computed.open },
    { key: 'cogs', label: `COGS > ${COGS_LIMIT_PCT}%`, test: (r) => r.computed.cogs_exceeded, danger: true },
    { key: 'pending', label: 'Awaiting quote', test: (r) => r.approval_status === 'Quote requested' },
    { key: 'approval', label: 'Awaiting approval', test: (r) => ['Quote received', 'Awaiting approval'].includes(r.approval_status) },
    { key: 'followup', label: 'Follow-up due', test: (r) => r.computed.follow_up_due },
  ],
  out_of_stock: [{ key: 'open', label: 'Open cases', test: (r) => r.computed.open }],
  listings: [{ key: 'open', label: 'Pending', test: (r) => r.computed.open }],
  photo_qc: [{ key: 'open', label: 'Pending review', test: (r) => r.computed.open }],
  shipments: [
    { key: 'open', label: 'Unresolved', test: (r) => r.computed.open },
    { key: 'delayed', label: 'Delayed', test: (r) => r.computed.delayed, danger: true },
  ],
  tasks: [
    { key: 'open', label: 'Open', test: (r) => r.computed.open },
    { key: 'overdue', label: 'Overdue', test: (r) => r.computed.overdue, danger: true },
  ],
};
const PAGE = 25;

export default function ModulePage({ entity }) {
  const def = ENTITIES[entity];
  const { records, can, upsert, toast, loaded } = useApp();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState('');
  const [range, setRange] = useState({ preset: 'all' });
  const [filters, setFilters] = useState({});
  const [flag, setFlag] = useState(params.get('flag') || null);
  const [sort, setSort] = useState({ key: def.primaryDate, dir: 'desc' });
  const [page, setPage] = useState(0);
  const [showArchived, setShowArchived] = useState(false);
  const [archivedRows, setArchivedRows] = useState([]);
  const [drawer, setDrawer] = useState(null); // { record } | { record: null } for new
  const [importOpen, setImportOpen] = useState(false);
  const [showFilters, setShowFilters] = useState(false);

  // reset per module & honour deep links (?flag=…&open=id)
  useEffect(() => {
    setQ(''); setFilters({}); setRange({ preset: 'all' }); setPage(0); setShowArchived(false);
    setFlag(params.get('flag') || null);
    setSort({ key: def.primaryDate, dir: 'desc' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entity]);
  useEffect(() => {
    const id = Number(params.get('open'));
    if (id && loaded) {
      const r = records[entity].find((x) => x.id === id);
      if (r) setDrawer({ record: r });
      params.delete('open'); setParams(params, { replace: true });
    }
  }, [params, loaded, records, entity, setParams]);

  useEffect(() => {
    if (showArchived) api.get(`/api/records/${entity}?archived=1`).then((all) => setArchivedRows(all.filter((r) => r.archived_at))).catch((e) => toast(e.message, 'red'));
  }, [showArchived, entity, toast, records]);

  const base = showArchived ? archivedRows : records[entity];

  const suggestions = useMemo(() => {
    const s = {};
    for (const f of def.fields.filter((x) => x.suggest)) s[f.key] = [...new Set(records[entity].map((r) => r[f.key]).filter(Boolean))].sort();
    return s;
  }, [records, entity, def]);

  const filterOptions = useMemo(() => Object.fromEntries(def.filterFields.map((k) => {
    const f = fieldOf(entity, k);
    return [k, f.options ? f.options.map((o) => o.value) : [...new Set(base.map((r) => r[k]).filter(Boolean))].sort()];
  })), [def, entity, base]);

  const resolved = resolveRange(range);
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const flagDef = FLAGS[entity].find((f) => f.key === flag);
    let out = base.filter((r) =>
      (!needle || def.searchFields.some((k) => String(r[k] ?? '').toLowerCase().includes(needle)) || String(r.id) === needle) &&
      inRange(r[def.primaryDate], resolved) &&
      Object.entries(filters).every(([k, v]) => !v || r[k] === v) &&
      (!flagDef || flagDef.test(r)));
    const f = fieldOf(entity, sort.key);
    const isComputed = def.computed.some((c) => c.key === sort.key);
    const get = (r) => {
      const v = isComputed ? r.computed[sort.key] : r[sort.key];
      if (v && typeof v === 'object') return v.total ? v.done / v.total : 0;
      if (f?.type === 'select') return f.options.findIndex((o) => o.value === v);
      return v;
    };
    out = [...out].sort((a, b) => {
      const x = get(a), y = get(b);
      if (x === y) return 0;
      if (x === null || x === undefined || x === '') return 1;
      if (y === null || y === undefined || y === '') return -1;
      const c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true });
      return sort.dir === 'asc' ? c : -c;
    });
    return out;
  }, [base, q, filters, flag, sort, resolved.from?.getTime(), resolved.to?.getTime(), entity]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => setPage(0), [q, filters, flag, range, showArchived]);
  const pageRows = rows.slice(page * PAGE, page * PAGE + PAGE);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const cols = def.tableColumns.map((k) => fieldOf(entity, k));
  const activeFilterCount = Object.values(filters).filter(Boolean).length + (range.preset !== 'all' ? 1 : 0);

  // Status counts strip
  const statusField = fieldOf(entity, def.statusField);
  const counts = useMemo(() => Object.fromEntries(statusField.options.map((o) => [o.value, base.filter((r) => r[def.statusField] === o.value).length])), [base, statusField, def]);

  async function quickStatus(r, value) {
    try {
      const saved = await api.patch(`/api/records/${entity}/${r.id}`, { [def.statusField]: value });
      upsert(entity, saved);
      toast(`${statusField.label} → ${value}`);
    } catch (e) { toast(e.message, 'red'); }
  }

  const toggleSort = (key) => setSort((s) => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' }));
  const clearAll = () => { setFilters({}); setRange({ preset: 'all' }); setFlag(null); setQ(''); };

  const StatusCell = ({ r }) => {
    const v = r[def.statusField];
    if (!can('update') || r.archived_at) return <Value entity={entity} field={statusField} record={r} />;
    return (
      <select aria-label={statusField.label} value={v} onClick={(e) => e.stopPropagation()} onChange={(e) => quickStatus(r, e.target.value)}
        className={`rounded-full pl-2 pr-6 py-0.5 text-xs font-medium ring-1 ring-inset border-0 cursor-pointer focus:ring-2 focus:ring-brand-500 ${TONES[toneOf(entity, def.statusField, v)]}`}
        style={{ backgroundPosition: 'right 0.25rem center', backgroundSize: '1rem' }}>
        {statusField.options.map((o) => <option key={o.value} value={o.value}>{o.value}</option>)}
      </select>
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold tracking-tight">{def.label}</h1>
          <p className="text-sm text-ink-2 mt-0.5 max-w-2xl">{def.description}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {can('import') && <button className="btn-secondary" onClick={() => setImportOpen(true)}><Upload size={15} /> Import</button>}
          <div className="relative group">
            <button className="btn-secondary" aria-haspopup="menu"><Download size={15} /> Export</button>
            <div className="absolute right-0 top-full pt-1 hidden group-hover:block group-focus-within:block z-20">
              <div className="card py-1 w-44" role="menu">
                <button role="menuitem" className="w-full text-left px-3 py-2 text-sm hover:bg-neutral-50" onClick={() => download(`/api/export/${entity}?format=xlsx${showArchived ? '&archived=1' : ''}`)}>Excel (.xlsx)</button>
                <button role="menuitem" className="w-full text-left px-3 py-2 text-sm hover:bg-neutral-50" onClick={() => download(`/api/export/${entity}?format=csv${showArchived ? '&archived=1' : ''}`)}>CSV (.csv)</button>
              </div>
            </div>
          </div>
          {can('create') && <button className="btn-primary" onClick={() => setDrawer({ record: null })}><Plus size={16} /> Add {def.singular.toLowerCase()}</button>}
        </div>
      </div>

      {/* status summary */}
      <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1">
        {statusField.options.map((o) => {
          const active = filters[def.statusField] === o.value;
          return (
            <button key={o.value} onClick={() => setFilters((f) => ({ ...f, [def.statusField]: active ? '' : o.value }))}
              className={`shrink-0 card px-3 py-2 text-left min-w-[120px] transition ${active ? 'ring-2 ring-ink' : 'hover:border-ink-3'}`}>
              <div className="text-[11px] text-ink-3 flex items-center gap-1.5"><span className={`h-2 w-2 rounded-full ring-1 ${TONES[o.tone]}`} />{o.value}</div>
              <div className="text-lg font-semibold tabular">{counts[o.value]}</div>
            </button>
          );
        })}
      </div>

      <div className="card">
        <div className="p-3 border-b border-line space-y-3">
          <div className="flex flex-col lg:flex-row gap-2 lg:items-center">
            <label className="relative flex-1 min-w-0">
              <span className="sr-only">Search</span>
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
              <input className="input pl-9" placeholder={`Search ${def.searchFields.map((k) => fieldOf(entity, k).label.toLowerCase()).slice(0, 3).join(', ')}…`} value={q} onChange={(e) => setQ(e.target.value)} />
            </label>
            <div className="flex flex-wrap gap-2 items-center">
              <DateRangeFilter value={range} onChange={setRange} />
              <button className={`btn-secondary ${showFilters ? 'bg-neutral-100' : ''}`} onClick={() => setShowFilters((s) => !s)}><SlidersHorizontal size={15} /> Filters{activeFilterCount ? ` (${activeFilterCount})` : ''}</button>
              <button className={`btn-secondary ${showArchived ? 'bg-neutral-100 ring-1 ring-ink' : ''}`} onClick={() => setShowArchived((s) => !s)} aria-pressed={showArchived}><Archive size={15} /> {showArchived ? 'Viewing archive' : 'Archive'}</button>
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {FLAGS[entity].map((f) => (
              <button key={f.key} onClick={() => setFlag(flag === f.key ? null : f.key)} aria-pressed={flag === f.key}
                className={`rounded-full px-3 h-7 text-xs font-medium ring-1 inline-flex items-center gap-1 ${flag === f.key ? (f.danger ? 'bg-red-600 text-white ring-red-600' : 'bg-ink text-white ring-ink') : 'bg-white ring-line text-ink-2 hover:ring-ink-3'}`}>
                {f.danger && <AlertTriangle size={12} />}{f.label}
                <span className="tabular opacity-70">{base.filter(f.test).length}</span>
              </button>
            ))}
            {(activeFilterCount > 0 || flag || q) && <button className="btn-ghost h-7 text-xs" onClick={clearAll}><X size={13} /> Clear all</button>}
          </div>
          {showFilters && (
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-2">
              {def.filterFields.map((k) => (
                <label key={k}>
                  <span className="label">{fieldOf(entity, k).label}</span>
                  <select className="input" value={filters[k] || ''} onChange={(e) => setFilters((f) => ({ ...f, [k]: e.target.value }))}>
                    <option value="">All</option>
                    {filterOptions[k].map((o) => <option key={o} value={o}>{o}</option>)}
                  </select>
                </label>
              ))}
            </div>
          )}
        </div>

        {showArchived && <div className="px-4 py-2 bg-neutral-50 text-xs text-ink-2 border-b border-line">Showing archived records. They are read-only; admins can restore them.</div>}

        {rows.length === 0 ? (
          <EmptyState icon={Inbox} title={base.length ? 'No records match these filters' : showArchived ? 'No archived records' : `No ${def.short.toLowerCase()} yet`}>
            {base.length ? 'Try clearing a filter or widening the date range.' : can('create') && !showArchived ? 'Add a record or import a spreadsheet to get started.' : null}
          </EmptyState>
        ) : (
          <>
            {/* desktop table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full">
                <thead className="bg-neutral-50/70 border-b border-line">
                  <tr>
                    {cols.map((c) => (
                      <th key={c.key} className="th" aria-sort={sort.key === c.key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
                        <button className="inline-flex items-center gap-1 hover:text-ink uppercase" onClick={() => toggleSort(c.key)}>
                          {c.label}
                          {sort.key === c.key ? (sort.dir === 'asc' ? <ArrowUp size={12} /> : <ArrowDown size={12} />) : <ArrowUpDown size={12} className="opacity-40" />}
                        </button>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((r) => {
                    const hot = (entity === 'quotations' && r.computed.cogs_exceeded) || (entity === 'shipments' && r.computed.delayed) || (entity === 'tasks' && r.computed.overdue);
                    return (
                      <tr key={r.id} onClick={() => setDrawer({ record: r })} className={`border-b border-line last:border-0 cursor-pointer ${hot ? 'bg-red-50/60 hover:bg-red-50 shadow-[inset_3px_0_0_#d03b3b]' : 'hover:bg-neutral-50'} ${r.archived_at ? 'opacity-70' : ''}`}>
                        {cols.map((c, i) => (
                          <td key={c.key} className="td">
                            {c.key === def.statusField ? <StatusCell r={r} /> : (
                              <span className={i === 0 ? 'font-medium flex items-center gap-1.5' : ''}>
                                <Value entity={entity} field={c} record={r} />
                                {i === 0 && r.is_demo && <DemoPill />}
                              </span>
                            )}
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {/* mobile cards */}
            <ul className="md:hidden divide-y divide-line">
              {pageRows.map((r) => {
                const hot = (entity === 'quotations' && r.computed.cogs_exceeded) || (entity === 'shipments' && r.computed.delayed) || (entity === 'tasks' && r.computed.overdue);
                return (
                  <li key={r.id} className={`p-4 ${hot ? 'bg-red-50/60 shadow-[inset_3px_0_0_#d03b3b]' : ''}`} onClick={() => setDrawer({ record: r })}>
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-medium flex items-center gap-1.5 min-w-0"><span className="truncate">{r[def.titleField]}</span>{r.is_demo && <DemoPill />}</p>
                      <StatusCell r={r} />
                    </div>
                    <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
                      {cols.filter((c) => c.key !== def.statusField && c.key !== def.titleField).slice(0, 6).map((c) => (
                        <div key={c.key} className="min-w-0"><dt className="text-ink-3">{c.label}</dt><dd className="truncate"><Value entity={entity} field={c} record={r} /></dd></div>
                      ))}
                    </dl>
                  </li>
                );
              })}
            </ul>
            <div className="flex items-center justify-between px-4 py-3 border-t border-line text-sm text-ink-2">
              <span className="tabular">{rows.length} record{rows.length === 1 ? '' : 's'}{rows.length !== base.length ? ` of ${base.length}` : ''}</span>
              {pages > 1 && (
                <div className="flex items-center gap-2">
                  <button className="btn-secondary h-8" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>Previous</button>
                  <span className="tabular">{page + 1} / {pages}</span>
                  <button className="btn-secondary h-8" disabled={page >= pages - 1} onClick={() => setPage((p) => p + 1)}>Next</button>
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {drawer && <RecordDrawer entity={entity} record={drawer.record} suggestions={suggestions} onClose={() => setDrawer(null)} />}
      <ImportDialog entity={entity} open={importOpen} onClose={() => setImportOpen(false)} />
    </div>
  );
}
