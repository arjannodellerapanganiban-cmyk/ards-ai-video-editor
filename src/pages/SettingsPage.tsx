import { useLiveQuery } from 'dexie-react-hooks';
import { useDatabase } from '../hooks/DatabaseProvider';
import { useActiveBusiness } from '../hooks/useActiveBusiness';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { countBusinessRecords, countPendingSync } from '../services/diagnostics';
import { Card, PageTitle, PhaseNote } from '../components/ui';
import { StoreSetupForm } from '../components/StoreSetupForm';

function Row({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="flex justify-between gap-4 py-2 text-sm">
      <dt className="text-slate-500">{label}</dt>
      <dd className="tabular text-right font-medium">{value}</dd>
    </div>
  );
}

export function SettingsPage() {
  const { db, info } = useDatabase();
  const business = useActiveBusiness();
  const online = useOnlineStatus();
  const counts = useLiveQuery(() => (business ? countBusinessRecords(db, business.id) : undefined), [db, business?.id]);
  const pending = useLiveQuery(() => countPendingSync(db), [db]);

  return (
    <div className="flex flex-col gap-4">
      <PageTitle title="Settings" />

      <Card>
        <h2 className="mb-3 text-lg font-semibold">Store</h2>
        {business === undefined ? (
          <p className="text-sm text-slate-500">Loading…</p>
        ) : business === null ? (
          <>
            <p className="mb-4 text-sm text-slate-600">
              Set up your store and owner account. Everything is saved on this device and works offline.
            </p>
            <StoreSetupForm />
          </>
        ) : (
          <dl className="divide-y divide-slate-100">
            <Row label="Name" value={business.name} />
            <Row label="Currency" value="Philippine peso (₱)" />
            <Row label="Time zone" value={business.timezone} />
            <Row label="Created" value={new Date(business.created_at).toLocaleString('en-PH')} />
          </dl>
        )}
      </Card>

      <Card>
        <h2 className="mb-1 text-lg font-semibold">Data &amp; storage</h2>
        <dl className="divide-y divide-slate-100">
          <Row label="Network" value={online ? 'Online' : 'Offline'} />
          <Row label="Database schema" value={`v${info.schemaVersion}`} />
          <Row
            label="Persistent storage"
            value={info.persisted === null ? 'Unknown' : info.persisted ? 'Granted' : 'Not granted'}
          />
          <Row label="Changes waiting to sync" value={pending ?? '—'} />
          {counts &&
            Object.entries(counts).map(([table, count]) => (
              <Row key={table} label={table.replace(/_/g, ' ')} value={count} />
            ))}
        </dl>
        {info.persisted === false && (
          <p className="mt-2 text-xs text-amber-700">
            Install the app to your home screen so the browser keeps your data permanently.
          </p>
        )}
      </Card>

      <Card>
        <h2 className="mb-1 text-lg font-semibold">About</h2>
        <dl className="divide-y divide-slate-100">
          <Row label="Version" value={__APP_VERSION__} />
        </dl>
      </Card>

      <PhaseNote>owner and cashier sign-in, cashier accounts, receipt settings and backup export.</PhaseNote>
    </div>
  );
}
