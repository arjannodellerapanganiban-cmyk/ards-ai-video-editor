import { useRegisterSW } from 'virtual:pwa-register/react';

/**
 * Registers the service worker. When a new version is downloaded the user
 * chooses when to reload, so an update never interrupts a sale.
 */
export function UpdatePrompt() {
  const {
    offlineReady: [offlineReady, setOfflineReady],
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisterError(error) {
      console.error('Service worker registration failed', error);
    },
  });

  if (!offlineReady && !needRefresh) return null;

  const close = () => {
    setOfflineReady(false);
    setNeedRefresh(false);
  };

  return (
    <div className="fixed inset-x-0 bottom-20 z-30 px-4 pb-safe" role="alert">
      <div className="mx-auto flex max-w-md items-center gap-3 rounded-2xl bg-slate-900 p-4 text-sm text-white shadow-lg">
        <p className="flex-1">
          {needRefresh ? 'A new version is available.' : 'Ready to work offline.'}
        </p>
        {needRefresh && (
          <button
            type="button"
            onClick={() => void updateServiceWorker(true)}
            className="min-h-10 rounded-lg bg-brand-500 px-3 font-semibold text-slate-950"
          >
            Update
          </button>
        )}
        <button type="button" onClick={close} className="min-h-10 rounded-lg px-3 font-semibold text-slate-300">
          {needRefresh ? 'Later' : 'OK'}
        </button>
      </div>
    </div>
  );
}
