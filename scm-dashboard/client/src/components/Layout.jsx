import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { LayoutDashboard, FileText, PackageX, ShoppingBag, Camera, Truck, ListChecks, ScrollText, Users, BookOpen, LogOut, Menu, X, FileSpreadsheet, KeyRound, Ruler } from 'lucide-react';
import { ENTITY_KEYS, ENTITIES, ROLE_LABELS } from '@shared/schema.js';
import { useApp } from '../lib/store.jsx';
import { ROUTES } from '../lib/routes.js';
import { api, download } from '../lib/api.js';
import { Modal } from './ui.jsx';

const ICONS = { FileText, PackageX, ShoppingBag, Camera, Truck, ListChecks };

export default function Layout() {
  const { user, logout, records, can, toast } = useApp();
  const [open, setOpen] = useState(false);
  const [pw, setPw] = useState(null);
  const loc = useLocation();
  useEffect(() => setOpen(false), [loc.pathname]);

  const hasDemo = Object.values(records).some((l) => l.some((r) => r.is_demo));
  const badge = {
    quotations: records.quotations.filter((r) => r.computed.cogs_exceeded && r.computed.open).length,
    shipments: records.shipments.filter((r) => r.computed.delayed).length,
    tasks: records.tasks.filter((r) => r.computed.overdue).length,
  };

  const link = ({ isActive }) => `flex items-center gap-3 rounded-lg px-3 h-9 text-sm transition-colors ${isActive ? 'bg-white/10 text-white font-medium' : 'text-neutral-400 hover:text-white hover:bg-white/5'}`;

  const nav = (
    <nav className="flex flex-col h-full">
      <div className="px-5 h-16 flex items-center justify-between">
        <div>
          <div className="font-serif text-lg tracking-[0.18em] text-white">VITA NOSTRA</div>
          <div className="text-[10px] uppercase tracking-[0.2em] text-neutral-500 -mt-0.5">Supply Chain</div>
        </div>
        <button className="lg:hidden text-neutral-400" onClick={() => setOpen(false)} aria-label="Close menu"><X size={20} /></button>
      </div>
      <div className="flex-1 overflow-y-auto px-3 space-y-0.5">
        <NavLink to="/" end className={link}><LayoutDashboard size={17} /> Overview</NavLink>
        <p className="px-3 pt-4 pb-1 text-[10px] uppercase tracking-wider text-neutral-500">Operations</p>
        {ENTITY_KEYS.map((e) => {
          const I = ICONS[ENTITIES[e].icon];
          return (
            <NavLink key={e} to={ROUTES[e]} className={link}>
              <I size={17} /> <span className="flex-1">{ENTITIES[e].short}</span>
              {badge[e] > 0 && <span className="rounded-full bg-[#d03b3b] text-white text-[10px] font-semibold min-w-[18px] h-[18px] px-1 grid place-items-center" title="Needs attention">{badge[e]}</span>}
            </NavLink>
          );
        })}
        <p className="px-3 pt-4 pb-1 text-[10px] uppercase tracking-wider text-neutral-500">Storefronts</p>
        <NavLink to="/size-charts" className={link}><Ruler size={17} /> Size charts</NavLink>
        <p className="px-3 pt-4 pb-1 text-[10px] uppercase tracking-wider text-neutral-500">Control</p>
        <NavLink to="/activity" className={link}><ScrollText size={17} /> Activity log</NavLink>
        <NavLink to="/playbook" className={link}><BookOpen size={17} /> SOP playbook</NavLink>
        {can('manage_users') && <NavLink to="/users" className={link}><Users size={17} /> Users & access</NavLink>}
        <button className="flex w-full items-center gap-3 rounded-lg px-3 h-9 text-sm text-neutral-400 hover:text-white hover:bg-white/5" onClick={() => download('/api/export-all')}><FileSpreadsheet size={17} /> Export workbook</button>
      </div>
      <div className="p-3 border-t border-white/10">
        <div className="flex items-center gap-3 px-2 py-2">
          <div className="h-8 w-8 rounded-full bg-white/10 grid place-items-center text-xs font-semibold text-white uppercase">{user.display_name.slice(0, 2)}</div>
          <div className="min-w-0 flex-1">
            <div className="text-sm text-white truncate">{user.display_name}</div>
            <div className="text-[11px] text-neutral-500 truncate" title={ROLE_LABELS[user.role]}>{user.role}</div>
          </div>
          <button className="text-neutral-400 hover:text-white p-1" onClick={() => setPw({ current: '', next: '' })} aria-label="Change password" title="Change password"><KeyRound size={16} /></button>
          <button className="text-neutral-400 hover:text-white p-1" onClick={logout} aria-label="Sign out" title="Sign out"><LogOut size={16} /></button>
        </div>
      </div>
    </nav>
  );

  async function changePw() {
    try { await api.post('/api/auth/password', pw); toast('Password changed'); setPw(null); } catch (e) { toast(e.message, 'red'); }
  }

  return (
    <div className="min-h-full lg:pl-60">
      <aside className="hidden lg:block fixed inset-y-0 left-0 w-60 bg-[#111110]">{nav}</aside>
      {open && (
        <div className="lg:hidden fixed inset-0 z-50 bg-black/40" onClick={() => setOpen(false)}>
          <aside className="w-64 h-full bg-[#111110]" onClick={(e) => e.stopPropagation()}>{nav}</aside>
        </div>
      )}
      <header className="lg:hidden sticky top-0 z-30 h-14 bg-white/90 backdrop-blur border-b border-line flex items-center gap-3 px-4">
        <button onClick={() => setOpen(true)} aria-label="Open menu"><Menu size={22} /></button>
        <span className="font-serif tracking-[0.15em] text-sm">VITA NOSTRA</span>
      </header>
      {hasDemo && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 text-xs sm:text-sm px-4 lg:px-8 py-2 flex items-center gap-2">
          <span className="rounded bg-amber-200 px-1.5 py-px text-[10px] font-bold tracking-wider">DEMO DATA</span>
          <span>Records marked <strong>DEMO</strong> are fictitious examples, not Vita Nostra business data.{can('clear_demo') ? ' Archive them from Users & access when you go live.' : ''}</span>
        </div>
      )}
      <main className="px-4 lg:px-8 py-5 lg:py-7 max-w-[1500px]">
        <Outlet />
      </main>
      <Modal open={!!pw} onClose={() => setPw(null)} title="Change password"
        footer={<><button className="btn-secondary" onClick={() => setPw(null)}>Cancel</button><button className="btn-primary" onClick={changePw}>Update</button></>}>
        <div className="space-y-3">
          <label className="block"><span className="label">Current password</span><input type="password" className="input" value={pw?.current || ''} onChange={(e) => setPw({ ...pw, current: e.target.value })} /></label>
          <label className="block"><span className="label">New password (min. 8)</span><input type="password" className="input" value={pw?.next || ''} onChange={(e) => setPw({ ...pw, next: e.target.value })} /></label>
        </div>
      </Modal>
    </div>
  );
}
