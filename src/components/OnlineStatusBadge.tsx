import { useOnlineStatus } from '../hooks/useOnlineStatus';

export function OnlineStatusBadge() {
  const online = useOnlineStatus();
  return (
    <span
      role="status"
      aria-live="polite"
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
        online ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-900'
      }`}
    >
      <span className={`size-2 rounded-full ${online ? 'bg-emerald-500' : 'bg-amber-500'}`} aria-hidden="true" />
      {online ? 'Online' : 'Offline'}
    </span>
  );
}
