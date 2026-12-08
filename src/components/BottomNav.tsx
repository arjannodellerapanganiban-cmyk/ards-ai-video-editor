import { NavLink } from 'react-router-dom';
import type { ComponentType, SVGProps } from 'react';
import { DashboardIcon, InventoryIcon, PosIcon, ReportsIcon, SettingsIcon } from './icons';

interface NavItem {
  to: string;
  label: string;
  Icon: ComponentType<SVGProps<SVGSVGElement>>;
}

export const NAV_ITEMS: readonly NavItem[] = [
  { to: '/', label: 'Dashboard', Icon: DashboardIcon },
  { to: '/pos', label: 'POS', Icon: PosIcon },
  { to: '/inventory', label: 'Inventory', Icon: InventoryIcon },
  { to: '/reports', label: 'Reports', Icon: ReportsIcon },
  { to: '/settings', label: 'Settings', Icon: SettingsIcon },
];

export function BottomNav() {
  return (
    <nav
      aria-label="Main"
      className="pb-safe fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white/95 backdrop-blur"
    >
      <ul className="mx-auto grid max-w-3xl grid-cols-5">
        {NAV_ITEMS.map(({ to, label, Icon }) => (
          <li key={to}>
            <NavLink
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                `flex min-h-16 flex-col items-center justify-center gap-1 text-[0.7rem] font-semibold transition-colors ${
                  isActive ? 'text-brand-700' : 'text-slate-500 active:text-slate-800'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <span
                    className={`flex h-8 w-14 items-center justify-center rounded-full transition-colors ${
                      isActive ? 'bg-brand-100' : ''
                    }`}
                  >
                    <Icon />
                  </span>
                  {label}
                </>
              )}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
