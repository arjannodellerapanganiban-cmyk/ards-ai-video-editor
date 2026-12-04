import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, Link, useNavigate, useSearchParams } from 'react-router-dom';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import { RefreshCw, ExternalLink, Download, Upload, Plus, Search, Ruler, X, CheckCircle2, AlertTriangle, Info, ShieldCheck, Save, Trash2, History, ChevronLeft, ChevronRight } from 'lucide-react';
import { STORE_SITES, GROUPS, RECS, MEASURES, COMPARABLE, SOURCE_LABEL, fmtRange, DEFAULT_SETTINGS } from '@shared/sizecharts.js';
import { useApp } from '../lib/store.jsx';
import { api, download } from '../lib/api.js';
import { fmtDateTime, relTime } from '../lib/format.js';
import { Badge, Modal, EmptyState, DemoPill } from '../components/ui.jsx';

const REC_ORDER = ['add_chart', 'remove_duplicate', 'adjust', 'fix_rows', 'show_cm', 'add_conversion', 'review', 'request_supplier', 'ok'];
const REC_COLOR = { add_chart: '#d03b3b', remove_duplicate: '#e66767', adjust: '#eb6834', fix_rows: '#eda100', show_cm: '#c98a1b', add_conversion: '#d9b84a', review: '#8f6fd1', request_supplier: '#2a78d6', ok: '#1baf7a' };
const BASIS_LABEL = { body: 'Body measurements', garment: 'Garment, full circumference', garment_flat: 'Garment, laid flat (×2)' };
const recBadge = (r) => (r === 'not_checked' ? <Badge tone="gray">Not checked yet</Badge> : <Badge tone={RECS[r]?.tone || 'gray'}>{RECS[r]?.label || r}</Badge>);

function Tabs() {
  const t = ({ isActive }) => `px-3 h-9 inline-flex items-center rounded-lg text-sm whitespace-nowrap ${isActive ? 'bg-ink text-white' : 'text-ink-2 hover:bg-neutral-100'}`;
  return (
    <div className="flex gap-1 overflow-x-auto -mx-1 px-1 pb-1">
      <NavLink end to="/size-charts" className={t}>Overview</NavLink>
      <NavLink to="/size-charts/products" className={t}>Products</NavLink>
      <NavLink to="/size-charts/supplier" className={t}>Supplier charts</NavLink>
      <NavLink to="/size-charts/rules" className={t}>Rules</NavLink>
    </div>
  );
}

function Header({ children }) {
  return (
    <header className="mb-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight flex items-center gap-2"><Ruler size={20} /> Size chart monitor</h1>
          <p className="text-sm text-ink-2 mt-1 max-w-2xl">Reads the three public storefronts and checks each product’s size chart against the sizes sold and the supplier’s chart. <span className="inline-flex items-center gap-1 text-emerald-700"><ShieldCheck size={14} /> Read-only: nothing is ever changed in Shopify.</span></p>
        </div>
        {children}
      </div>
      <Tabs />
    </header>
  );
}

// ---------------- Sync ----------------
function useSync(onDone) {
  const { toast } = useApp();
  const [job, setJob] = useState(null);
  const running = job?.running;
  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  useEffect(() => { api.get('/api/sc/sync').then((r) => setJob(r.job)).catch(() => {}); }, []);
  useEffect(() => {
    if (!running) return;
    const t = setInterval(async () => {
      const r = await api.get('/api/sc/sync').catch(() => null);
      if (!r) return;
      setJob(r.job);
      if (!r.job?.running) { toast(r.job?.status === 'done' ? 'Sync finished' : 'Sync finished with errors', r.job?.status === 'done' ? 'green' : 'red'); doneRef.current?.(); }
    }, 3000);
    return () => clearInterval(t);
  }, [running, toast]);
  const start = async (mode) => {
    try { const r = await api.post('/api/sc/sync', { mode }); setJob(r.job); toast(mode === 'full' ? 'Full re-scan started. This takes about 10 minutes.' : 'Sync started'); } catch (e) {
      if (e.status === 409) { const r = await api.get('/api/sc/sync').catch(() => null); if (r) setJob(r.job); toast('A scan is already running. Progress is shown above.'); } else toast(e.message, 'red');
    }
  };
  return { job, running, start };
}

function SyncProgress({ job }) {
  const failed = !job?.running && Object.values(job?.stores || {}).filter((x) => x.phase === 'failed');
  if (failed?.length) {
    return (
      <div className="card p-4 mb-4 border-red-200 bg-red-50/60 text-sm">
        <p className="font-medium text-red-800 flex items-center gap-2"><AlertTriangle size={15} /> The last scan could not read {failed.map((x) => x.name).join(', ')}.</p>
        <p className="text-xs text-red-800/80 mt-1">{failed[0].error ? `Reason: ${failed[0].error}. ` : ''}Check the internet connection of the computer running the dashboard, then click Full re-scan again. Nothing was changed in Shopify.</p>
      </div>
    );
  }
  if (!job?.running) return null;
  return (
    <div className="card p-4 mb-4 border-brand-100 bg-brand-50/40">
      <p className="text-sm font-medium flex items-center gap-2"><RefreshCw size={15} className="animate-spin" /> Reading storefronts… you can keep working.</p>
      <div className="grid sm:grid-cols-3 gap-3 mt-3">
        {Object.entries(job.stores || {}).map(([k, s]) => {
          const pct = s.phase === 'pages' && s.pages_total ? Math.round((s.pages_done / s.pages_total) * 100) : s.phase === 'done' ? 100 : 5;
          return (
            <div key={k} className="text-xs">
              <div className="flex justify-between"><span className="font-medium">{s.name}</span><span className="text-ink-3 tabular">{s.phase === 'catalogue' ? `${s.products} products` : s.phase === 'pages' ? `${s.pages_done}/${s.pages_total} pages` : s.phase}</span></div>
              <div className="h-1.5 rounded-full bg-white mt-1 overflow-hidden ring-1 ring-line"><div className={`h-full ${s.phase === 'failed' ? 'bg-red-500' : 'bg-brand-500'}`} style={{ width: `${pct}%` }} /></div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ---------------- Overview ----------------
export function SizeChartsOverview() {
  const { can } = useApp();
  const nav = useNavigate();
  const [data, setData] = useState(null);
  const load = useCallback(() => api.get('/api/sc/overview').then(setData), []);
  useEffect(() => { load(); }, [load]);
  const sync = useSync(load);

  const empty = data && data.stores.every((s) => !s.products);
  const chart = data?.stores.map((s) => ({ name: s.name, ...Object.fromEntries(REC_ORDER.map((r) => [r, s.recommendations[r] || 0])) })) || [];
  const totals = data ? REC_ORDER.map((r) => ({ r, n: data.stores.reduce((a, s) => a + (s.recommendations[r] || 0), 0) })) : [];

  return (
    <div>
      <Header>
        {can('approve') && (
          <div className="flex gap-2">
            <button className="btn-secondary" disabled={sync.running} onClick={() => sync.start('changed')} title="Reads the catalogue and re-checks new or changed products"><RefreshCw size={15} /> Sync now</button>
            <button className="btn-secondary" disabled={sync.running} onClick={() => sync.start('full')} title="Re-checks every product page (about 10 minutes)">Full re-scan</button>
          </div>
        )}
      </Header>
      <SyncProgress job={sync.job} />
      {!data ? <p className="text-sm text-ink-3">Loading…</p> : empty ? (
        <div className="card"><EmptyState icon={RefreshCw} title="No storefront data yet">{can('approve') ? 'Click “Full re-scan” to read all three stores for the first time. It takes about 10 minutes and only reads public pages.' : 'Ask a manager to run the first sync.'}</EmptyState></div>
      ) : (
        <div className="space-y-5">
          <p className="text-xs text-ink-3">Last sync: {data.last_run ? `${fmtDateTime(data.last_run.started_at)} (${data.last_run.mode === 'full' ? 'full re-scan' : 'changed products'}, ${data.last_run.status})` : 'never'} · Automatic sync every {data.settings.sync_interval_hours || '—'} h</p>
          <div className="grid md:grid-cols-3 gap-4">
            {data.stores.map((s) => (
              <section key={s.key} className="card p-4">
                <div className="flex items-start justify-between">
                  <div><h2 className="font-semibold">{s.name}</h2><a href={`https://${s.domain}`} target="_blank" rel="noreferrer" className="text-xs text-ink-3 hover:underline inline-flex items-center gap-1">{s.domain} <ExternalLink size={11} /></a></div>
                  <button className="btn-ghost h-8 text-xs" onClick={() => nav(`/size-charts/products?store=${s.key}&rec=action`)}>{s.open_actions} to fix</button>
                </div>
                <dl className="grid grid-cols-2 gap-x-3 gap-y-2 mt-4 text-sm">
                  <Stat label="Products" value={s.products} />
                  <Stat label="Clothing & shoes with sizes" value={s.sized} />
                  <Stat label="Size chart shown" value={pct(s.with_chart, s.checked)} sub={s.checked < s.sized ? `${s.with_chart} of ${s.checked} checked · ${s.sized - s.checked} not checked yet` : `${s.with_chart} of ${s.checked}`} warn={s.checked && s.with_chart < s.checked * 0.9} />
                  <Stat label="Supplier chart linked" value={pct(s.with_supplier, s.sized)} sub={`${s.with_supplier} of ${s.sized}`} />
                </dl>
                {s.page_errors > 0 && <p className="text-[11px] text-red-700 mt-3">{s.page_errors} product pages could not be read last time; they are retried on the next sync.</p>}
                <p className="text-[11px] text-ink-3 mt-3">Chart sources: theme {s.sources.theme} · app {s.sources.app} · description {s.sources.description}</p>
              </section>
            ))}
          </div>

          <section className="card p-4">
            <h2 className="font-semibold text-sm">Recommendations per store</h2>
            <p className="text-xs text-ink-3 mt-0.5 mb-3">Products with sizes. Click a bar to open the list.</p>
            <div className="h-64">
              <ResponsiveContainer>
                <BarChart data={chart} layout="vertical" margin={{ left: 10, right: 16 }} onClick={(e) => { const st = STORE_SITES.find((x) => x.name === e?.activeLabel); if (st) nav(`/size-charts/products?store=${st.key}`); }}>
                  <CartesianGrid horizontal={false} stroke="#e1e0d9" />
                  <XAxis type="number" tick={{ fontSize: 11, fill: '#898781' }} />
                  <YAxis type="category" dataKey="name" width={100} tick={{ fontSize: 12, fill: '#52514e' }} />
                  <Tooltip cursor={{ fill: '#f6f6f3' }} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  {REC_ORDER.map((r) => <Bar key={r} dataKey={r} name={RECS[r].label} stackId="a" fill={REC_COLOR[r]} animationDuration={450} />)}
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="flex flex-wrap gap-2 mt-3">
              {totals.filter((t) => t.n).map((t) => <button key={t.r} onClick={() => nav(`/size-charts/products?rec=${t.r}`)} className="hover:opacity-80">{recBadge(t.r)} <span className="text-xs tabular text-ink-2 ml-0.5">{t.n}</span></button>)}
            </div>
          </section>

          <section className="card overflow-hidden">
            <div className="p-4 pb-2">
              <h2 className="font-semibold text-sm">Size chart templates in use</h2>
              <p className="text-xs text-ink-3 mt-0.5">Each storefront reuses a few charts across many products. Fixing one template fixes every product that uses it.</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-plane border-y border-line"><tr><th className="th">Store</th><th className="th">Source</th><th className="th">Chart title</th><th className="th">Measures</th><th className="th">Sizes</th><th className="th text-right">Products</th><th className="th">Used for</th></tr></thead>
                <tbody className="divide-y divide-line">
                  {data.templates.slice(0, 40).map((t, i) => (
                    <tr key={i} className="hover:bg-plane/60">
                      <td className="td whitespace-nowrap">{t.store_name}</td>
                      <td className="td"><Badge tone={t.source === 'app' ? 'amber' : 'blue'} icon={false}>{t.source_label}</Badge></td>
                      <td className="td">{t.title || <span className="text-ink-3">untitled</span>}</td>
                      <td className="td text-ink-2 text-xs">{t.measures.map((m) => MEASURES[m]).join(', ')}</td>
                      <td className="td text-xs whitespace-nowrap">{t.sizes[0]} – {t.sizes[t.sizes.length - 1]}</td>
                      <td className="td text-right tabular">{t.products}</td>
                      <td className="td text-xs text-ink-2">{Object.entries(t.groups).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([g, n]) => `${g} (${n})`).join(', ')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
const pct = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : '—');
function Stat({ label, value, sub, warn }) {
  return <div><dt className="text-[11px] text-ink-3">{label}</dt><dd className={`text-lg font-semibold tabular ${warn ? 'text-red-700' : ''}`}>{value}</dd>{sub && <dd className="text-[11px] text-ink-3 -mt-0.5">{sub}</dd>}</div>;
}

// ---------------- Products ----------------
const PAGE = 50;
export function SizeChartsProducts() {
  const [params, setParams] = useSearchParams();
  const [rows, setRows] = useState(null);
  const [page, setPage] = useState(0);
  const load = useCallback(() => api.get('/api/sc/products').then(setRows), []);
  useEffect(() => { load(); }, [load]);
  const f = {
    q: params.get('q') || '', store: params.get('store') || '', group: params.get('group') || '', rec: params.get('rec') || '',
    source: params.get('source') || '', decision: params.get('decision') || '', sized: params.get('sized') ?? '1', sort: params.get('sort') || 'priority',
  };
  const set = (k, v) => { const p = new URLSearchParams(params); if (v) p.set(k, v); else p.delete(k); p.delete('p'); setParams(p, { replace: true }); setPage(0); };
  const open = params.get('p');

  const list = useMemo(() => {
    if (!rows) return [];
    const q = f.q.toLowerCase();
    let l = rows.filter((r) => (f.sized !== '1' || (r.size_count && r.recommendation !== 'not_applicable')) && (!f.store || r.store === f.store) && (!f.group || r.group === f.group)
      && (!f.rec || (f.rec === 'action' ? (RECS[r.recommendation]?.rank >= 3 && r.review_status === 'Open') : r.recommendation === f.rec))
      && (!f.source || (f.source === 'none' ? !r.chart_sources.length : r.chart_sources.includes(f.source)))
      && (!f.decision || r.review_status === f.decision)
      && (!q || `${r.title} ${r.handle} ${r.skus.join(' ')} ${r.product_type}`.toLowerCase().includes(q)));
    const rank = (r) => RECS[r.recommendation]?.rank ?? -1;
    l = [...l].sort(f.sort === 'title' ? (a, b) => a.title.localeCompare(b.title) : f.sort === 'store' ? (a, b) => a.store.localeCompare(b.store) || a.title.localeCompare(b.title) : (a, b) => rank(b) - rank(a) || a.title.localeCompare(b.title));
    return l;
  }, [rows, f.q, f.store, f.group, f.rec, f.source, f.decision, f.sized, f.sort]);
  const shown = list.slice(page * PAGE, page * PAGE + PAGE);

  const openP = (key) => { const p = new URLSearchParams(params); p.set('p', key); setParams(p); };
  const close = () => { const p = new URLSearchParams(params); p.delete('p'); setParams(p); };

  return (
    <div>
      <Header>
        <button className="btn-secondary" onClick={() => download(`/api/sc/products/export?keys=${encodeURIComponent(list.map((r) => r.key).join(','))}`)} disabled={!list.length}><Download size={15} /> Export {list.length}</button>
      </Header>
      <div className="card p-3 mb-4 flex flex-wrap gap-2 items-center">
        <label className="relative flex-1 min-w-[200px]"><Search size={15} className="absolute left-3 top-2.5 text-ink-3" /><input className="input pl-9" placeholder="Search title, handle or SKU" value={f.q} onChange={(e) => set('q', e.target.value)} /></label>
        <Sel value={f.store} onChange={(v) => set('store', v)} label="All stores" opts={STORE_SITES.map((s) => [s.key, s.name])} />
        <Sel value={f.group} onChange={(v) => set('group', v)} label="All categories" opts={Object.entries(GROUPS)} />
        <Sel value={f.rec} onChange={(v) => set('rec', v)} label="All recommendations" opts={[['action', 'Needs action (open)'], ...REC_ORDER.map((r) => [r, RECS[r].label]), ['not_checked', 'Not checked yet']]} />
        <Sel value={f.source} onChange={(v) => set('source', v)} label="Any chart source" opts={[['theme', 'Theme chart'], ['app', 'App chart'], ['description', 'Description table'], ['none', 'No chart']]} />
        <Sel value={f.decision} onChange={(v) => set('decision', v)} label="Any decision" opts={[['Open', 'Open'], ['Approved', 'Approved'], ['Dismissed', 'Dismissed']]} />
        <Sel value={f.sort} onChange={(v) => set('sort', v)} opts={[['priority', 'Sort: most urgent'], ['title', 'Sort: title'], ['store', 'Sort: store']]} />
        <label className="text-xs text-ink-2 flex items-center gap-1.5 px-1"><input type="checkbox" checked={f.sized === '1'} onChange={(e) => set('sized', e.target.checked ? '' : '0')} /> Only clothing & shoes with sizes</label>
      </div>
      {!rows ? <p className="text-sm text-ink-3">Loading…</p> : !list.length ? (
        <div className="card"><EmptyState icon={Search} title={rows.length ? 'No products match these filters' : 'No storefront data yet'}>{rows.length ? 'Clear a filter to see more.' : 'Run a sync from the Overview tab.'}</EmptyState></div>
      ) : (
        <div className="card overflow-hidden">
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full">
              <thead className="bg-plane border-b border-line"><tr><th className="th">Product</th><th className="th">Store</th><th className="th">Category</th><th className="th">Sizes sold</th><th className="th">Chart</th><th className="th">Supplier</th><th className="th">Recommendation</th><th className="th">Main issue</th></tr></thead>
              <tbody className="divide-y divide-line">
                {shown.map((r) => (
                  <tr key={r.key} className="hover:bg-plane/60 cursor-pointer" onClick={() => openP(r.key)}>
                    <td className="td max-w-[280px]"><div className="flex items-center gap-2.5">{r.image ? <img src={`${r.image}${r.image.includes('?') ? '&' : '?'}width=80`} alt="" className="h-9 w-9 rounded object-cover bg-neutral-100 shrink-0" loading="lazy" /> : <span className="h-9 w-9 rounded bg-neutral-100 shrink-0" />}<span className="line-clamp-2 font-medium">{r.title}</span></div></td>
                    <td className="td whitespace-nowrap">{r.store_name}</td>
                    <td className="td whitespace-nowrap text-ink-2" title={r.category_source === 'tag' ? 'From store tag code' : r.category_source === 'keywords' ? 'Guessed from product title / type' : 'Unknown'}>{r.category}{r.category_source === 'keywords' && <span className="text-ink-3">*</span>}</td>
                    <td className="td text-xs text-ink-2 max-w-[160px] truncate" title={r.sizes.join(', ')}>{r.sizes.join(', ') || '—'}</td>
                    <td className="td text-xs">{r.chart_sources.length ? r.chart_sources.map((s) => SOURCE_LABEL[s]).join(' + ') : <span className="text-red-700">None</span>}</td>
                    <td className="td text-xs">{r.supplier_chart ? r.supplier_chart.name : <span className="text-ink-3">—</span>}</td>
                    <td className="td">{recBadge(r.recommendation)}{r.review_status !== 'Open' && <span className="block text-[11px] text-ink-3 mt-0.5">{r.review_status}</span>}</td>
                    <td className="td text-xs text-ink-2 max-w-[320px]"><span className="line-clamp-2" title={r.top_issue || ''}>{r.top_issue || '—'}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="md:hidden divide-y divide-line">
            {shown.map((r) => (
              <li key={r.key} className="p-3" onClick={() => openP(r.key)}>
                <div className="flex justify-between gap-2"><span className="font-medium text-sm">{r.title}</span>{recBadge(r.recommendation)}</div>
                <p className="text-xs text-ink-3 mt-1">{r.store_name} · {r.category} · {r.sizes.join(', ') || 'no sizes'}</p>
                {r.top_issue && <p className="text-xs text-ink-2 mt-1">{r.top_issue}</p>}
              </li>
            ))}
          </ul>
          <div className="flex items-center justify-between px-4 py-2.5 border-t border-line text-xs text-ink-2">
            <span className="tabular">{page * PAGE + 1}–{Math.min(list.length, page * PAGE + PAGE)} of {list.length}</span>
            <div className="flex gap-1">
              <button className="btn-ghost h-8 px-2" disabled={!page} onClick={() => setPage(page - 1)} aria-label="Previous page"><ChevronLeft size={16} /></button>
              <button className="btn-ghost h-8 px-2" disabled={(page + 1) * PAGE >= list.length} onClick={() => setPage(page + 1)} aria-label="Next page"><ChevronRight size={16} /></button>
            </div>
          </div>
        </div>
      )}
      {open && <ProductDrawer key={open} productKey={open} onClose={close} onChanged={load} />}
    </div>
  );
}
function Sel({ value, onChange, label, opts }) {
  return (
    <select className="input w-auto" value={value} onChange={(e) => onChange(e.target.value)}>
      {label && <option value="">{label}</option>}
      {opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  );
}

const SEV = { high: ['red', AlertTriangle], medium: ['amber', AlertTriangle], low: ['gray', Info], info: ['blue', Info] };

function ChartTable({ chart, highlight = [] }) {
  if (!chart.rows?.length) return <p className="text-sm text-ink-3">This chart has no rows.</p>;
  const ms = chart.measures.length ? chart.measures : [...new Set(chart.rows.flatMap((r) => Object.keys(r).filter((k) => MEASURES[k])))];
  return (
    <div className="overflow-x-auto">
      <table className="text-sm min-w-full">
        <thead><tr className="border-b border-line"><th className="th pl-0">Size</th>{ms.map((m) => <th key={m} className="th">{MEASURES[m]}</th>)}</tr></thead>
        <tbody className="divide-y divide-line">
          {chart.rows.map((r) => <tr key={r.size} className={highlight.includes(r.size) ? '' : 'text-ink-3'}><td className="td pl-0 font-medium">{r.label || r.size}</td>{ms.map((m) => <td key={m} className="td tabular whitespace-nowrap">{fmtRange(r[m])}{r.original?.[m] && <span className="text-ink-3 text-xs"> ({fmtRange(r.original[m])} in)</span>}</td>)}</tr>)}
        </tbody>
      </table>
      {chart.unit === 'in' && <p className="text-[11px] text-ink-3 mt-1">The store shows this chart in inches. Values here are converted to cm (inches in brackets).</p>}
    </div>
  );
}

function ProductDrawer({ productKey, onClose, onChanged }) {
  const { can, toast, reload } = useApp();
  const [d, setD] = useState(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { api.get(`/api/sc/products/${encodeURIComponent(productKey)}`).then(setD).catch((e) => toast(e.message, 'red')); }, [productKey, toast]);
  useEffect(() => { const h = (e) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, [onClose]);

  const decide = async (status) => {
    setBusy(true);
    try {
      const r = await api.post(`/api/sc/products/${encodeURIComponent(productKey)}/decision`, { status, note });
      setD(r); setNote(''); onChanged(); if (status === 'Approved') reload();
      toast(status === 'Approved' ? `Approved. Listing task #${r.review?.listing_id} created for the team.` : status === 'Dismissed' ? 'Recommendation dismissed' : 'Reopened');
    } catch (e) { toast(e.message, 'red'); } finally { setBusy(false); }
  };

  const p = d?.product, res = d?.result;
  const hasCompare = res?.comparison?.some((r) => r.cells.length);
  return (
    <div className="fixed inset-0 z-50 bg-black/30 flex justify-end" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside className="bg-white w-full max-w-3xl h-full overflow-y-auto shadow-xl" role="dialog" aria-modal="true" aria-label="Product size chart">
        <div className="sticky top-0 z-10 bg-white border-b border-line px-5 py-4 flex items-start gap-3">
          <div className="flex-1 min-w-0">
            <p className="text-xs text-ink-3">{p ? `${p.store_name} · ${p.category}` : '…'}</p>
            <h2 className="font-semibold leading-snug">{p?.title || 'Loading…'}</h2>
            {p && <a className="text-xs text-brand-700 hover:underline inline-flex items-center gap-1 mt-1 break-all" href={p.url} target="_blank" rel="noreferrer">{p.url} <ExternalLink size={11} /></a>}
          </div>
          <button className="btn-ghost h-8 px-2" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </div>
        {d && (
          <div className="p-5 space-y-6">
            <section className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
              <div><p className="text-[11px] text-ink-3">Recommendation</p>{recBadge(res.recommendation)}</div>
              <div><p className="text-[11px] text-ink-3">Sizes sold{p.size_option ? ` (${p.size_option})` : ''}</p><p>{p.sizes.map((s) => <span key={s} className={`inline-block mr-1 ${p.available_sizes.includes(s) ? '' : 'text-ink-3 line-through'}`} title={p.available_sizes.includes(s) ? 'In stock' : 'Sold out'}>{s}</span>)}</p></div>
              <div><p className="text-[11px] text-ink-3">Product type / tags</p><p className="text-ink-2">{p.product_type || '—'} · {p.tags.join(', ') || '—'}</p></div>
              <div><p className="text-[11px] text-ink-3">Last checked</p><p className="text-ink-2">{fmtDateTime(p.page_checked)}</p>{String(p.page_status).startsWith('error') && <p className="text-xs text-red-700">Last attempt failed ({p.page_status.slice(7)}). Retried on next sync.</p>}</div>
            </section>

            <section>
              <h3 className="font-semibold text-sm mb-2">What we found</h3>
              {!res.issues.length ? <p className="text-sm text-emerald-700 flex items-center gap-1.5"><CheckCircle2 size={15} /> No problems found.</p> : (
                <ul className="space-y-1.5">
                  {res.issues.map((i, n) => { const [tone, I] = SEV[i.severity]; return <li key={n} className="flex gap-2 text-sm"><I size={15} className={`shrink-0 mt-0.5 ${tone === 'red' ? 'text-red-600' : tone === 'amber' ? 'text-amber-600' : 'text-ink-3'}`} /><span>{i.message}</span></li>; })}
                  {p.page_notes.map((n, i) => <li key={`n${i}`} className="flex gap-2 text-sm text-ink-2"><Info size={15} className="shrink-0 mt-0.5 text-ink-3" />{n}</li>)}
                </ul>
              )}
            </section>

            {hasCompare && (
              <section>
                <h3 className="font-semibold text-sm">Store chart vs supplier chart</h3>
                <p className="text-xs text-ink-3 mb-2">Supplier “{d.supplier.name}” ({BASIS_LABEL[d.supplier.basis]}). Supplier values are converted to body measurements using the ease in Rules, then compared with the store’s chart. Tolerance ±{d.settings.tolerance_cm} cm.</p>
                <div className="overflow-x-auto">
                  <table className="text-sm min-w-full">
                    <thead><tr className="border-b border-line"><th className="th pl-0">Size</th><th className="th">Measure</th><th className="th">Store chart</th><th className="th">Supplier</th><th className="th">→ Body</th><th className="th">Difference</th><th className="th">Suggested</th></tr></thead>
                    <tbody className="divide-y divide-line">
                      {res.comparison.map((r) => r.cells.map((c, i) => (
                        <tr key={`${r.size}${c.measure}`}>
                          {i === 0 && <td className="td pl-0 font-medium align-top" rowSpan={r.cells.length}>{r.size}</td>}
                          <td className="td text-ink-2">{MEASURES[c.measure]}</td>
                          <td className="td tabular">{fmtRange(c.shop)}</td>
                          <td className="td tabular">{fmtRange(c.supplier)}</td>
                          <td className="td tabular">{fmtRange(c.body)}</td>
                          <td className="td">{c.status === 'na' ? <span className="text-ink-3">—</span> : <Badge tone={c.status === 'ok' ? 'green' : c.status === 'border' ? 'amber' : 'red'}>{c.diff > 0 ? '+' : ''}{c.diff} cm</Badge>}</td>
                          <td className="td tabular text-ink-2">{c.status === 'out' || c.status === 'border' ? fmtRange(c.suggested) : ''}</td>
                        </tr>
                      )))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            <section>
              <h3 className="font-semibold text-sm mb-2">Size charts on the product page</h3>
              {!p.charts.length ? <p className="text-sm text-ink-3">None found.</p> : p.charts.map((c, i) => (
                <div key={i} className={`rounded-lg border p-3 mb-3 ${c === res.primary || (res.primary && c.title === res.primary.title && c.source === res.primary.source) ? 'border-ink-3' : 'border-line'}`}>
                  <p className="text-xs mb-2 flex flex-wrap items-center gap-2"><Badge tone={c.source === 'app' ? 'amber' : 'blue'} icon={false}>{SOURCE_LABEL[c.source]}</Badge><span className="font-medium">{c.title}</span><span className="text-ink-3">{c.basis === 'garment' ? 'garment measurements' : 'body measurements'}</span>{res.primary && c.source === res.primary.source && c.title === res.primary.title && <span className="text-ink-3">· used for checks</span>}</p>
                  <ChartTable chart={c} highlight={p.sizes.map((s) => s.toUpperCase())} />
                </div>
              ))}
            </section>

            {d.other_stores.length > 0 && (
              <section>
                <h3 className="font-semibold text-sm mb-1">Same product in other stores</h3>
                <ul className="text-sm space-y-1">{d.other_stores.map((o) => <li key={o.key}><Link className="text-brand-700 hover:underline" to={`/size-charts/products?p=${encodeURIComponent(o.key)}`}>{o.store_name}</Link> <span className="text-ink-3">· sizes {o.sizes.join(', ')}</span></li>)}</ul>
              </section>
            )}

            <section className="rounded-xl bg-plane p-4">
              <h3 className="font-semibold text-sm">Decision</h3>
              {d.review ? (
                <p className="text-sm mt-1">{d.review.status} by {d.review.decided_by} on {fmtDateTime(d.review.decided_at)}{d.review.listing_id ? <> · <Link className="text-brand-700 hover:underline" to={`/listings?open=${d.review.listing_id}`}>Listing task #{d.review.listing_id}</Link></> : null}{d.review.note ? ` · “${d.review.note}”` : ''}</p>
              ) : <p className="text-xs text-ink-2 mt-1">Approving creates a task in Shopify Listings for the team to make the change by hand. This screen never edits Shopify.</p>}
              {can('approve') ? (
                <div className="mt-3 space-y-2">
                  <textarea className="input" rows={2} placeholder="Note (required to dismiss)" value={note} onChange={(e) => setNote(e.target.value)} />
                  <div className="flex flex-wrap gap-2">
                    {!d.review && RECS[res.recommendation]?.rank >= 2 && <button className="btn-primary" disabled={busy} onClick={() => decide('Approved')}><CheckCircle2 size={15} /> Approve & create listing task</button>}
                    {!d.review && <button className="btn-secondary" disabled={busy} onClick={() => decide('Dismissed')}>Dismiss</button>}
                    {d.review && <button className="btn-secondary" disabled={busy} onClick={() => decide('Open')}>Reopen</button>}
                  </div>
                </div>
              ) : <p className="text-xs text-ink-3 mt-2">Only a manager or admin can approve or dismiss.</p>}
              {d.history.length > 0 && (
                <ul className="mt-3 text-xs text-ink-2 space-y-0.5">{d.history.map((h) => <li key={h.id}><History size={11} className="inline mr-1" />{fmtDateTime(h.ts)} · {h.username} · {h.action}{h.note ? ` · ${h.note}` : ''}</li>)}</ul>
              )}
            </section>
          </div>
        )}
      </aside>
    </div>
  );
}

// ---------------- Supplier charts ----------------
const EMPTY_ROWS = ['XS', 'S', 'M', 'L', 'XL'].map((size) => ({ size }));
export function SupplierCharts() {
  const { can, toast } = useApp();
  const [list, setList] = useState(null);
  const [edit, setEdit] = useState(null);
  const [preview, setPreview] = useState(null);
  const [hist, setHist] = useState(null);
  const fileRef = useRef();
  const load = useCallback(() => api.get('/api/sc/supplier-charts').then(setList), []);
  useEffect(() => { load(); }, [load]);

  const onFile = async (file) => {
    if (!file) return;
    const buf = await file.arrayBuffer();
    let bin = ''; const bytes = new Uint8Array(buf);
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    try { const charts = await api.post('/api/sc/supplier-charts/parse', { fileBase64: btoa(bin) }); if (!charts.length) toast('No chart found. Use the template: a row starting with “Size”, then one row per size.', 'red'); else setPreview(charts.map((c) => ({ ...c, include: true }))); } catch (e) { toast(e.message, 'red'); }
    fileRef.current.value = '';
  };
  const saveAll = async () => {
    let ok = 0;
    for (const c of preview.filter((x) => x.include)) {
      try { await api.post('/api/sc/supplier-charts', c); ok++; } catch (e) { toast(`${c.name}: ${e.message}`, 'red'); }
    }
    if (ok) toast(`${ok} supplier chart${ok > 1 ? 's' : ''} saved`);
    setPreview(null); load();
  };
  const archive = async (c) => {
    const reason = window.prompt(`Archive “${c.name}”? Give a reason:`);
    if (reason === null) return;
    try { await api.del(`/api/sc/supplier-charts/${c.id}`, { reason }); toast('Archived'); load(); } catch (e) { toast(e.message, 'red'); }
  };

  return (
    <div>
      <Header>
        <div className="flex flex-wrap gap-2">
          <button className="btn-secondary" onClick={() => download('/api/sc/supplier-template')}><Download size={15} /> Excel template</button>
          {can('create') && <><button className="btn-secondary" onClick={() => fileRef.current.click()}><Upload size={15} /> Upload Excel</button>
            <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={(e) => onFile(e.target.files[0])} />
            <button className="btn-primary" onClick={() => setEdit({ name: '', supplier: '', basis: 'garment_flat', links: '', notes: '', rows: EMPTY_ROWS, measures: ['chest', 'waist', 'hips', 'length'] })}><Plus size={15} /> New chart</button></>}
        </div>
      </Header>
      <div className="card p-4 mb-4 text-sm text-ink-2 space-y-1">
        <p><strong className="text-ink">How it works:</strong> add the supplier’s size chart, say what they measured (the body, or the garment), and link it to products by pasting product links, handles or SKUs. The monitor then compares it with each linked product’s size chart.</p>
        <p>The same product handle is used in all three stores, so one link checks the product everywhere it is sold.</p>
      </div>
      {!list ? <p className="text-sm text-ink-3">Loading…</p> : !list.length ? (
        <div className="card"><EmptyState icon={Ruler} title="No supplier charts yet">Download the Excel template, fill it in, and upload it, or click “New chart”.</EmptyState></div>
      ) : (
        <div className="grid lg:grid-cols-2 gap-4">
          {list.map((c) => (
            <section key={c.id} className="card p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="font-semibold text-sm flex items-center gap-2">{c.is_demo && <DemoPill />}<span className="truncate">{c.name}</span></h2>
                  <p className="text-xs text-ink-3 mt-0.5">{c.supplier || 'Supplier not set'} · {BASIS_LABEL[c.basis]} · version {c.version} · updated {relTime(c.updated_at)} by {c.updated_by}</p>
                </div>
                <div className="flex gap-1 shrink-0">
                  <button className="btn-ghost h-8 px-2" onClick={async () => setHist({ c, rows: await api.get(`/api/sc/supplier-charts/${c.id}/history`) })} aria-label="History" title="History"><History size={15} /></button>
                  {can('update') && <button className="btn-secondary h-8" onClick={() => setEdit({ ...c, links: c.links.join('\n'), measures: [...new Set(c.rows.flatMap((r) => Object.keys(r).filter((k) => MEASURES[k])))], rows: c.rows.map((r) => ({ size: r.size, ...Object.fromEntries(Object.entries(r).filter(([k]) => MEASURES[k]).map(([k, v]) => [k, v[0] === v[1] ? String(v[0]) : `${v[0]}-${v[1]}`])) })) })}>Edit</button>}
                  {can('archive') && <button className="btn-ghost h-8 px-2 text-red-700" onClick={() => archive(c)} aria-label="Archive" title="Archive"><Trash2 size={15} /></button>}
                </div>
              </div>
              <div className="mt-3"><ChartTable chart={{ rows: c.rows, measures: [] }} highlight={c.rows.map((r) => r.size)} /></div>
              <p className="text-xs text-ink-2 mt-2">Linked to: {c.links.length ? c.links.slice(0, 4).map((l) => <Link key={l} className="text-brand-700 hover:underline mr-2" to={`/size-charts/products?q=${encodeURIComponent(l)}&sized=0`}>{l}</Link>) : <span className="text-amber-700">nothing yet</span>}{c.links.length > 4 && ` +${c.links.length - 4} more`}</p>
              {c.notes && <p className="text-xs text-ink-3 mt-1">{c.notes}</p>}
            </section>
          ))}
        </div>
      )}
      {edit && <SupplierEditor value={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); load(); }} />}
      <Modal open={!!preview} onClose={() => setPreview(null)} title="Check the uploaded charts" wide footer={<><button className="btn-secondary" onClick={() => setPreview(null)}>Cancel</button><button className="btn-primary" onClick={saveAll}>Save selected</button></>}>
        {preview?.map((c, i) => (
          <div key={i} className="border border-line rounded-lg p-3 mb-3">
            <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" checked={c.include} onChange={(e) => setPreview(preview.map((x, j) => (j === i ? { ...x, include: e.target.checked } : x)))} /> {c.name} <span className="text-ink-3 font-normal">(sheet {c.sheet})</span></label>
            <p className="text-xs mt-1">{c.basis ? BASIS_LABEL[c.basis] : <span className="text-red-700">“Measured on” is missing: write body, garment or garment_flat</span>} · links: {c.links || <span className="text-amber-700">none</span>}</p>
            <div className="mt-2"><ChartTable chart={{ rows: c.rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, k === 'size' ? v : String(v).split(/[-–]/).map(Number)]))), measures: [] }} highlight={c.rows.map((r) => r.size)} /></div>
          </div>
        ))}
      </Modal>
      <Modal open={!!hist} onClose={() => setHist(null)} title={`History · ${hist?.c.name || ''}`} wide>
        <ul className="space-y-3 text-sm">{hist?.rows.map((h) => <li key={h.id} className="border-b border-line pb-2"><p className="text-xs text-ink-3">{fmtDateTime(h.ts)} · {h.username} · {h.action}{h.note ? ` · ${h.note}` : ''}</p>{h.next && <pre className="text-[11px] whitespace-pre-wrap text-ink-2 mt-1 max-h-40 overflow-auto">{h.previous ? `Before: ${h.previous}\n` : ''}After: {h.next}</pre>}</li>)}</ul>
      </Modal>
    </div>
  );
}

function SupplierEditor({ value, onClose, onSaved }) {
  const { toast } = useApp();
  const [v, setV] = useState(value);
  const [busy, setBusy] = useState(false);
  const setRow = (i, k, val) => setV({ ...v, rows: v.rows.map((r, j) => (j === i ? { ...r, [k]: val } : r)) });
  const toggleM = (m) => setV({ ...v, measures: v.measures.includes(m) ? v.measures.filter((x) => x !== m) : [...v.measures, m] });
  const save = async () => {
    setBusy(true);
    const body = { name: v.name, supplier: v.supplier, basis: v.basis, links: v.links, notes: v.notes, rows: v.rows.map((r) => ({ size: r.size, ...Object.fromEntries(v.measures.map((m) => [m, r[m]])) })) };
    try { if (v.id) await api.patch(`/api/sc/supplier-charts/${v.id}`, body); else await api.post('/api/sc/supplier-charts', body); toast('Supplier chart saved'); onSaved(); } catch (e) { toast(e.message, 'red'); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title={v.id ? 'Edit supplier chart' : 'New supplier chart'} wide footer={<><button className="btn-secondary" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={busy} onClick={save}><Save size={15} /> Save</button></>}>
      <div className="grid sm:grid-cols-2 gap-3">
        <label className="block"><span className="label">Chart name</span><input className="input" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} placeholder="e.g. Supplier X – women dresses" /></label>
        <label className="block"><span className="label">Supplier</span><input className="input" value={v.supplier} onChange={(e) => setV({ ...v, supplier: e.target.value })} /></label>
        <label className="block sm:col-span-2"><span className="label">What did the supplier measure?</span>
          <select className="input" value={v.basis} onChange={(e) => setV({ ...v, basis: e.target.value })}>
            <option value="garment_flat">The garment, laid flat (we double it)</option>
            <option value="garment">The garment, all the way round</option>
            <option value="body">The body of the person (same as our store charts)</option>
          </select>
        </label>
        <label className="block sm:col-span-2"><span className="label">Linked products: product links, handles or SKUs (one per line)</span><textarea className="input font-mono text-xs" rows={3} value={v.links} onChange={(e) => setV({ ...v, links: e.target.value })} placeholder="https://lilyrose-boutique.co/products/…" /></label>
      </div>
      <p className="label mt-4">Measurements in cm. You can type a range like 84-87.</p>
      <div className="flex flex-wrap gap-2 mb-2">{Object.entries(MEASURES).map(([m, l]) => <label key={m} className="text-xs flex items-center gap-1"><input type="checkbox" checked={v.measures.includes(m)} onChange={() => toggleM(m)} />{l}</label>)}</div>
      <div className="overflow-x-auto">
        <table className="text-sm">
          <thead><tr><th className="th pl-0">Size</th>{v.measures.map((m) => <th key={m} className="th">{MEASURES[m]}{COMPARABLE.includes(m) ? '' : ' *'}</th>)}<th /></tr></thead>
          <tbody>
            {v.rows.map((r, i) => (
              <tr key={i}>
                <td className="py-1 pr-2"><input className="input w-20" value={r.size} onChange={(e) => setRow(i, 'size', e.target.value)} /></td>
                {v.measures.map((m) => <td key={m} className="py-1 pr-2"><input className="input w-24 tabular" inputMode="decimal" value={r[m] ?? ''} onChange={(e) => setRow(i, m, e.target.value)} /></td>)}
                <td><button className="btn-ghost h-8 px-2" onClick={() => setV({ ...v, rows: v.rows.filter((_, j) => j !== i) })} aria-label="Remove row"><X size={14} /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button className="btn-ghost mt-1" onClick={() => setV({ ...v, rows: [...v.rows, { size: '' }] })}><Plus size={14} /> Add size</button>
      <p className="text-[11px] text-ink-3 mt-2">* Saved for reference; store charts show body measurements only, so these are not compared.</p>
      <label className="block mt-3"><span className="label">Notes</span><textarea className="input" rows={2} value={v.notes} onChange={(e) => setV({ ...v, notes: e.target.value })} /></label>
    </Modal>
  );
}

// ---------------- Rules ----------------
const EASE_GROUPS = Object.keys(DEFAULT_SETTINGS.ease);
export function SizeChartRules() {
  const { can, toast } = useApp();
  const [s, setS] = useState(null);
  useEffect(() => { api.get('/api/sc/settings').then(setS); }, []);
  const edit = can('approve');
  const save = async () => { try { setS(await api.put('/api/sc/settings', s)); toast('Rules saved'); } catch (e) { toast(e.message, 'red'); } };
  if (!s) return <div><Header /><p className="text-sm text-ink-3">Loading…</p></div>;
  const setEase = (g, m, val) => setS({ ...s, ease: { ...s.ease, [g]: { ...s.ease[g], [m]: val } } });
  return (
    <div>
      <Header>{edit && <button className="btn-primary" onClick={save}><Save size={15} /> Save rules</button>}</Header>
      <div className="grid lg:grid-cols-2 gap-4">
        <section className="card p-4 space-y-4 min-w-0">
          <h2 className="font-semibold text-sm">Checking</h2>
          <label className="block"><span className="label">Tolerance (cm)</span><input type="number" step="0.5" min="0" max="10" className="input w-32" disabled={!edit} value={s.tolerance_cm} onChange={(e) => setS({ ...s, tolerance_cm: e.target.value })} /><span className="text-xs text-ink-3 block mt-1">A difference up to this amount is shown as “Review”, more than this is “Adjust chart”.</span></label>
          <label className="block"><span className="label">Which chart counts when a page shows more than one</span>
            <select className="input" disabled={!edit} value={s.primary_source} onChange={(e) => setS({ ...s, primary_source: e.target.value })}><option value="theme">Theme size guide (recommended)</option><option value="app">Size chart app</option><option value="description">Table in description</option></select>
          </label>
          <label className="block"><span className="label">Automatic sync</span>
            <select className="input w-56" disabled={!edit} value={s.sync_interval_hours} onChange={(e) => setS({ ...s, sync_interval_hours: Number(e.target.value) })}>{[[0, 'Off'], [6, 'Every 6 hours'], [12, 'Every 12 hours'], [24, 'Every day'], [48, 'Every 2 days'], [168, 'Every week']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
            <span className="text-xs text-ink-3 block mt-1">Runs only while the app is running.</span>
          </label>
        </section>
        <section className="card p-4 min-w-0">
          <h2 className="font-semibold text-sm">Ease per category (cm)</h2>
          <p className="text-xs text-ink-3 mt-1 mb-3">Ease is the extra room a garment has compared with the body. A supplier garment measurement minus the ease gives the body size it fits. These are starting values; change them when your sourcing team knows better.</p>
          <div className="overflow-x-auto">
            <table className="text-sm">
              <thead><tr><th className="th pl-0">Category</th>{COMPARABLE.map((m) => <th key={m} className="th">{MEASURES[m]}</th>)}</tr></thead>
              <tbody>
                {EASE_GROUPS.map((g) => (
                  <tr key={g}><td className="py-1 pr-3 whitespace-nowrap">{GROUPS[g]}</td>
                    {COMPARABLE.map((m) => <td key={m} className="py-1 pr-2">{DEFAULT_SETTINGS.ease[g][m] === undefined && s.ease[g]?.[m] === undefined ? <span className="text-ink-3 px-3">—</span> : <input type="number" step="0.5" className="input w-16 sm:w-20 tabular" disabled={!edit} value={s.ease[g]?.[m] ?? ''} onChange={(e) => setEase(g, m, e.target.value)} />}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <section className="card p-4 lg:col-span-2 text-sm text-ink-2 space-y-2">
          <h2 className="font-semibold text-sm text-ink">How products are put in a category</h2>
          <p>The stores’ “product type” field is often empty or in different languages, so the monitor reads the store’s own tag codes. V = women, H = men. Then: <strong>D</strong> dresses · <strong>J</strong> jackets & coats · <strong>TR</strong> knitwear · <strong>TOPS / BLOUSES / SHIRTS</strong> tops · <strong>P</strong> trousers & skirts · <strong>O</strong> sets & jumpsuits · <strong>S</strong> shoes. Example: VDMIDI = women’s midi dress.</p>
          <p>If a product has no tag code, the category is guessed from its title and marked with *.</p>
          <p>Charts shown in inches are converted to cm (× 2.54) before checking. Sizes are matched after cleaning: XXL = 2XL, XXS = 2XS, W30 = 30. Shoes sold in US sizes (5, 6, 7…) against an EU chart (36, 37…) are flagged “Add size conversion”.</p>
        </section>
      </div>
    </div>
  );
}
