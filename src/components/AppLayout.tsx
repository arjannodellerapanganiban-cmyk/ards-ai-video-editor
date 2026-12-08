import { Outlet } from 'react-router-dom';
import { BottomNav } from './BottomNav';
import { OnlineStatusBadge } from './OnlineStatusBadge';
import { StoreIcon } from './icons';
import { useActiveBusiness } from '../hooks/useActiveBusiness';

export function AppLayout() {
  const business = useActiveBusiness();
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="pt-safe sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-3xl items-center gap-3 px-4">
          <span className="flex size-9 items-center justify-center rounded-xl bg-brand-700 text-white">
            <StoreIcon width={20} height={20} />
          </span>
          <p className="min-w-0 flex-1 truncate text-base font-bold">{business?.name ?? 'Sari-Sari POS'}</p>
          <OnlineStatusBadge />
        </div>
      </header>
      {/* Bottom padding keeps content clear of the fixed navigation bar. */}
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 pt-4 pb-28">
        <Outlet />
      </main>
      <BottomNav />
    </div>
  );
}
