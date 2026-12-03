import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ReferenceLine, ResponsiveContainer, Cell, LabelList, Legend } from 'recharts';
import { Truck, FileText, Hourglass, ClipboardCheck, PackageX, ShoppingBag, Camera, ListChecks, AlertTriangle, ArrowRight, Activity } from 'lucide-react';
import { ENTITIES, ENTITY_KEYS, COGS_LIMIT_PCT, fieldOf } from '@shared/schema.js';
import { useApp } from '../lib/store.jsx';
import { ROUTES } from '../lib/routes.js';
import { api } from '../lib/api.js';
import { resolveRange, inRange, rangeLabel } from '../lib/dateRange.js';
import { fmtDuration, fmtPct, avg, relTime, fmtDate } from '../lib/format.js';
import DateRangeFilter from '../components/DateRangeFilter.jsx';
import { Badge } from '../components/ui.jsx';

// Chart palette (validated reference palette; see dataviz skill)
const SERIES = ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#008300'];
const CRITICAL = '#d03b3b';
const GRID = '#e1e0d9';
const AXIS = { fontSize: 11, fill: '#898781' };

const ACTION_LABEL = { create: 'created', update: 'updated', import: 'imported', archive: 'archived', restore: 'restored', correct_date: 'corrected a date on', login: 'signed in', logout: 'signed out', export: 'exported', user_create: 'created user', user_update: 'updated user', password_change: 'changed password', sync: 'ran', approve: 'approved', dismiss: 'dismissed' };

function Kpi({ icon: Icon, label, value, hint, to, alert }) {
  return (
    <Link to={to} className={`card p-4 group hover:border-ink-3 transition flex flex-col gap-2 ${alert && value > 0 ? 'ring-1 ring-red-200' : ''}`}>
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-ink-2">{label}</span>
        <span className={`h-8 w-8 rounded-lg grid place-items-center ${alert && value > 0 ? 'bg-red-50 text-red-700' : 'bg-neutral-100 text-ink-2'}`}><Icon size={16} /></span>
      </div>
      <div className="flex items-end justify-between">
        <span className="text-3xl font-semibold tabular tracking-tight">{value}</span>
        <ArrowRight size={15} className="text-ink-3 opacity-0 group-hover:opacity-100 transition" />
      </div>
      <span className="text-[11px] text-ink-3 -mt-1">{hint}</span>
    </Link>
  );
}

function ChartCard({ title, subtitle, children, action }) {
  return (
    <section className="card p-4 flex flex-col">
      <header className="flex items-start justify-between gap-2 mb-3">
        <div><h2 className="font-semibold text-sm">{title}</h2>{subtitle && <p className="text-xs text-ink-3 mt-0.5">{subtitle}</p>}</div>
        {action}
      </header>
      <div className="flex-1 min-h-0">{children}</div>
    </section>
  );
}

function TipBox({ active, payload, label, fmt = (v) => v }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg bg-white px-3 py-2 text-xs shadow-lg ring-1 ring-line">
      <p className="font-medium mb-1">{label ?? payload[0].payload.name}</p>
      {payload.map((p) => (
        <p key={p.dataKey} className="flex items-center gap-2 text-ink-2">
          {payload.length > 1 && <span className="h-2 w-2 rounded-sm" style={{ background: p.color }} />}
          <span>{p.name}</span><span className="ml-auto font-semibold text-ink tabular">{fmt(p.value, p.payload)}</span>
        </p>
      ))}
    </div>
  );
}

export default function Overview() {
  const { records, user } = useApp();
  const nav = useNavigate();
  const [range, setRange] = useState({ preset: '30d' });
  const [activity, setActivity] = useState([]);
  const resolved = resolveRange(range);

  useEffect(() => { api.get('/api/audit?limit=8').then((r) => setActivity(r.rows)).catch(() => {}); }, [records]);

  const R = useMemo(() => Object.fromEntries(ENTITY_KEYS.map((e) => [e, records[e].filter((r) => inRange(r[ENTITIES[e].primaryDate], resolved))])),
    [records, resolved.from?.getTime(), resolved.to?.getTime()]); // eslint-disable-line react-hooks/exhaustive-deps

  const k = {
    orders: R.shipments.length,
    pendingQuotes: R.quotations.filter((r) => r.approval_status === 'Quote requested').length,
    awaitingApproval: R.quotations.filter((r) => ['Quote received', 'Awaiting approval'].includes(r.approval_status)).length,
    delayed: R.shipments.filter((r) => r.computed.delayed).length,
    oos: R.out_of_stock.filter((r) => r.computed.open).length,
    listings: R.listings.filter((r) => r.computed.open).length,
    photos: R.photo_qc.filter((r) => r.computed.open).length,
    tasks: R.tasks.filter((r) => r.computed.open).length,
  };
  const overCogs = R.quotations.filter((r) => r.computed.cogs_exceeded && r.computed.open);

  const turnaround = [
    { label: 'Quote turnaround', hint: 'requested → received', v: avg(R.quotations.map((r) => r.computed.quote_turnaround_days)) },
    { label: 'Approval turnaround', hint: 'received → decided', v: avg(R.quotations.map((r) => r.computed.approval_turnaround_days)) },
    { label: 'Fulfillment time', hint: 'order → fulfilled', v: avg(R.shipments.map((r) => r.computed.fulfillment_days)) },
    { label: 'Shipping duration', hint: 'shipped → delivered', v: avg(R.shipments.map((r) => r.computed.shipping_days)) },
    { label: 'Issue resolution', hint: 'out-of-stock & shipment issues', v: avg([...R.out_of_stock.map((r) => r.computed.resolution_days), ...R.shipments.filter((r) => r.resolution_status === 'Resolved' && r.computed.delay_days > 0).map((r) => r.computed.resolution_days)]) },
  ];

  const pipeline = fieldOf('quotations', 'approval_status').options.map((o) => ({ name: o.value, count: R.quotations.filter((r) => r.approval_status === o.value).length }));
  const tracking = fieldOf('shipments', 'tracking_status').options.map((o) => ({ name: o.value, count: R.shipments.filter((r) => r.tracking_status === o.value).length }));
  const cogs = R.quotations.filter((r) => r.computed.cogs_pct !== null).map((r) => ({ id: r.id, name: r.product_name.replace('[DEMO] ', ''), sku: r.sku, cogs: r.computed.cogs_pct, over: r.computed.cogs_exceeded }))
    .sort((a, b) => b.cogs - a.cogs).slice(0, 10);

  // New items per day, stacked by module
  const trend = useMemo(() => {
    const end = resolved.to || new Date();
    const start = resolved.from || new Date(end.getTime() - 29 * 86400000);
    const days = [];
    for (let d = new Date(start); d <= end && days.length < 92; d.setDate(d.getDate() + 1)) days.push(new Date(d));
    const key = (d) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
    const map = new Map(days.map((d) => [key(d), { name: d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) }]));
    for (const e of ENTITY_KEYS) {
      for (const r of R[e]) {
        const v = r[ENTITIES[e].primaryDate];
        if (!v) continue;
        const row = map.get(key(new Date(v)));
        if (row) row[e] = (row[e] || 0) + 1;
      }
    }
    return [...map.values()];
  }, [R]); // eslint-disable-line react-hooks/exhaustive-deps

  const attention = [
    ...overCogs.map((r) => ({ e: 'quotations', r, msg: `COGS ${fmtPct(r.computed.cogs_pct)}, above the ${COGS_LIMIT_PCT}% limit` })),
    ...records.shipments.filter((r) => r.computed.delayed).map((r) => ({ e: 'shipments', r, msg: `${fmtDuration(r.computed.delay_days)} past expected delivery` })),
    ...records.tasks.filter((r) => r.computed.overdue).map((r) => ({ e: 'tasks', r, msg: `Overdue since ${fmtDate(r.deadline)}` })),
    ...records.quotations.filter((r) => r.computed.follow_up_due).map((r) => ({ e: 'quotations', r, msg: 'Quote follow-up is due' })),
  ].slice(0, 8);

  const hello = new Date().getHours() < 12 ? 'Good morning' : new Date().getHours() < 18 ? 'Good afternoon' : 'Good evening';

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-sm text-ink-3">{hello}, {user.display_name}</p>
          <h1 className="text-xl sm:text-2xl font-semibold tracking-tight">Supply chain overview</h1>
        </div>
        <DateRangeFilter value={range} onChange={setRange} />
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Kpi icon={Truck} label="Total orders monitored" value={k.orders} hint={`Shipments · ${rangeLabel(range).toLowerCase()}`} to="/shipments" />
        <Kpi icon={FileText} label="Pending supplier quotations" value={k.pendingQuotes} hint="No quote received yet" to="/quotations?flag=pending" />
        <Kpi icon={Hourglass} label="Orders awaiting approval" value={k.awaitingApproval} hint="Quote in, decision pending" to="/quotations?flag=approval" />
        <Kpi icon={AlertTriangle} label="Delayed shipments" value={k.delayed} hint="Past expected delivery, unresolved" to="/shipments?flag=delayed" alert />
        <Kpi icon={PackageX} label="Out-of-stock products" value={k.oos} hint="Open cases" to="/out-of-stock?flag=open" alert />
        <Kpi icon={ShoppingBag} label="Pending listing updates" value={k.listings} hint="Not yet completed" to="/listings?flag=open" />
        <Kpi icon={Camera} label="Pending photo reviews" value={k.photos} hint="Not yet approved / rejected" to="/photo-qc?flag=open" />
        <Kpi icon={ListChecks} label="Open action items" value={k.tasks} hint="Tasks not done" to="/tasks?flag=open" />
      </div>

      <section className="card p-4">
        <h2 className="font-semibold text-sm mb-3">Average turnaround · {rangeLabel(range).toLowerCase()}</h2>
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          {turnaround.map((t) => (
            <div key={t.label} className="rounded-lg bg-neutral-50 px-3 py-3">
              <p className="text-xs text-ink-2">{t.label}</p>
              <p className="text-2xl font-semibold tabular mt-1">{fmtDuration(t.v)}</p>
              <p className="text-[11px] text-ink-3">{t.hint}</p>
            </div>
          ))}
        </div>
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <ChartCard title={`COGS check vs ${COGS_LIMIT_PCT}% limit`} subtitle="Highest COGS quotes in range · click a bar to open it"
          action={<div className="flex items-center gap-3 text-[11px] text-ink-2"><span className="flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-[#2a78d6]" />Within limit</span><span className="flex items-center gap-1"><AlertTriangle size={11} className="text-[#d03b3b]" /><span className="h-2 w-2 rounded-sm bg-[#d03b3b]" />Above limit</span></div>}>
          {cogs.length ? (
            <ResponsiveContainer width="100%" height={Math.max(180, cogs.length * 34 + 30)}>
              <BarChart data={cogs} layout="vertical" margin={{ left: 0, right: 44, top: 4, bottom: 0 }}>
                <CartesianGrid horizontal={false} stroke={GRID} />
                <XAxis type="number" domain={[0, (max) => Math.max(40, Math.ceil(max / 10) * 10)]} tick={AXIS} tickFormatter={(v) => `${v}%`} axisLine={false} tickLine={false} />
                <YAxis type="category" dataKey="name" width={150} tick={{ ...AXIS, fill: '#52514e' }} axisLine={false} tickLine={false} />
                <Tooltip cursor={{ fill: 'rgba(11,11,11,.04)' }} content={<TipBox fmt={(v, p) => `${fmtPct(v)}${p.over ? ' · above limit' : ''}`} />} />
                <ReferenceLine x={COGS_LIMIT_PCT} stroke="#0b0b0b" strokeDasharray="4 3" label={{ value: `${COGS_LIMIT_PCT}% limit`, position: 'top', fontSize: 11, fill: '#0b0b0b' }} />
                <Bar animationDuration={450} dataKey="cogs" name="COGS" radius={[0, 4, 4, 0]} barSize={16} onClick={(d) => nav(`/quotations?open=${d.id}`)} className="cursor-pointer">
                  {cogs.map((c) => <Cell key={c.id} fill={c.over ? CRITICAL : SERIES[0]} />)}
                  <LabelList dataKey="cogs" position="right" formatter={(v) => fmtPct(v)} style={{ fontSize: 11, fill: '#52514e' }} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          ) : <p className="text-sm text-ink-3 py-10 text-center">No quotes with cost and price in this range.</p>}
        </ChartCard>

        <ChartCard title="Quotation pipeline" subtitle="Quotes by approval status">
          <ResponsiveContainer width="100%" height={230}>
            <BarChart data={pipeline} layout="vertical" margin={{ left: 0, right: 30, top: 4, bottom: 0 }}>
              <CartesianGrid horizontal={false} stroke={GRID} />
              <XAxis type="number" allowDecimals={false} tick={AXIS} axisLine={false} tickLine={false} />
              <YAxis type="category" dataKey="name" width={130} tick={{ ...AXIS, fill: '#52514e' }} axisLine={false} tickLine={false} />
              <Tooltip cursor={{ fill: 'rgba(11,11,11,.04)' }} content={<TipBox />} />
              <Bar animationDuration={450} dataKey="count" name="Quotes" fill={SERIES[0]} radius={[0, 4, 4, 0]} barSize={16}>
                <LabelList dataKey="count" position="right" style={{ fontSize: 11, fill: '#52514e' }} />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="Shipments by tracking status" subtitle="Orders in range">
          <ResponsiveContainer width="100%" height={250}>
            <BarChart data={tracking} layout="vertical" margin={{ left: 0, right: 30, top: 4, bottom: 0 }}>
              <CartesianGrid horizontal={false} stroke={GRID} />
              <XAxis type="number" allowDecimals={false} tick={AXIS} axisLine={false} tickLine={false} />
              <YAxis type="category" dataKey="name" width={130} tick={{ ...AXIS, fill: '#52514e' }} axisLine={false} tickLine={false} />
              <Tooltip cursor={{ fill: 'rgba(11,11,11,.04)' }} content={<TipBox />} />
              <Bar animationDuration={450} dataKey="count" name="Shipments" fill={SERIES[0]} radius={[0, 4, 4, 0]} barSize={16}>
                <LabelList dataKey="count" position="right" style={{ fontSize: 11, fill: '#52514e' }} />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="New items per day" subtitle="By business date (requested / reported / ordered / raised)">
          <ResponsiveContainer width="100%" height={250}>
            <BarChart data={trend} margin={{ left: -20, right: 4, top: 4, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke={GRID} />
              <XAxis dataKey="name" tick={AXIS} axisLine={{ stroke: '#c3c2b7' }} tickLine={false} interval="preserveStartEnd" minTickGap={24} />
              <YAxis allowDecimals={false} tick={AXIS} axisLine={false} tickLine={false} />
              <Tooltip cursor={{ fill: 'rgba(11,11,11,.04)' }} content={<TipBox />} />
              <Legend iconType="square" iconSize={8} wrapperStyle={{ fontSize: 11, color: '#52514e' }} />
              {ENTITY_KEYS.map((e, i) => (
                <Bar animationDuration={450} key={e} dataKey={e} name={ENTITIES[e].short} stackId="a" fill={SERIES[i]} stroke="#fff" strokeWidth={1} />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="card">
          <header className="px-4 pt-4 pb-2 flex items-center gap-2"><AlertTriangle size={16} className="text-red-700" /><h2 className="font-semibold text-sm">Needs attention</h2></header>
          {attention.length ? (
            <ul className="divide-y divide-line">
              {attention.map(({ e, r, msg }) => (
                <li key={`${e}-${r.id}-${msg}`}>
                  <Link to={`${ROUTES[e]}?open=${r.id}`} className="flex items-center gap-3 px-4 py-2.5 hover:bg-neutral-50">
                    <Badge tone="red">{ENTITIES[e].short}</Badge>
                    <span className="min-w-0 flex-1"><span className="block text-sm truncate">{r[ENTITIES[e].titleField]}</span><span className="block text-xs text-ink-3">{msg}</span></span>
                    <ArrowRight size={14} className="text-ink-3" />
                  </Link>
                </li>
              ))}
            </ul>
          ) : <p className="px-4 pb-6 pt-2 text-sm text-ink-3">Nothing urgent. 🎉</p>}
        </section>

        <section className="card">
          <header className="px-4 pt-4 pb-2 flex items-center justify-between"><h2 className="font-semibold text-sm flex items-center gap-2"><Activity size={16} /> Recent activity</h2><Link to="/activity" className="text-xs text-brand-600 hover:underline">View full log</Link></header>
          <ul className="divide-y divide-line">
            {activity.map((a) => (
              <li key={a.id} className="px-4 py-2.5 text-sm flex gap-3">
                <span className="h-7 w-7 shrink-0 rounded-full bg-neutral-100 grid place-items-center text-[11px] font-semibold uppercase">{a.username.slice(0, 2)}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate"><strong className="font-medium">{a.username}</strong> {ACTION_LABEL[a.action] || a.action} {a.record_label && <span className="text-ink-2">{a.record_label}</span>}</span>
                  <span className="block text-xs text-ink-3">{a.entity ? `${ENTITIES[a.entity]?.short || a.entity} · ` : ''}{relTime(a.ts)}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
