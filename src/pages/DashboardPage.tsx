import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { useDatabase } from '../hooks/DatabaseProvider';
import { useActiveBusiness } from '../hooks/useActiveBusiness';
import { getDashboardSummary } from '../services/dashboard';
import { formatPeso } from '../lib/money';
import { EmptyState, PageTitle, PhaseNote, StatCard } from '../components/ui';

export function DashboardPage() {
  const { db } = useDatabase();
  const business = useActiveBusiness();
  const summary = useLiveQuery(
    () => (business ? getDashboardSummary(db, business.id) : undefined),
    [db, business?.id],
  );

  if (business === null) {
    return (
      <>
        <PageTitle title="Welcome" subtitle="Let’s set up your store." />
        <EmptyState title="No store set up on this device yet">
          <Link
            to="/settings"
            className="mt-4 inline-flex min-h-12 items-center rounded-xl bg-brand-700 px-6 font-semibold text-white"
          >
            Set up store
          </Link>
        </EmptyState>
      </>
    );
  }

  const dash = '—';
  return (
    <>
      <PageTitle
        title="Dashboard"
        subtitle={new Intl.DateTimeFormat('en-PH', { dateStyle: 'full', timeZone: 'Asia/Manila' }).format(new Date())}
      />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Sales today" value={summary ? formatPeso(summary.todaySalesTotal) : dash} />
        <StatCard label="Transactions" value={summary ? String(summary.todaySalesCount) : dash} />
        <StatCard label="Products" value={summary ? String(summary.activeProducts) : dash} />
        <StatCard label="Low stock" value={summary ? String(summary.lowStockProducts) : dash} />
      </div>
      <PhaseNote>sales charts, profit estimates (owner only) and recent transactions.</PhaseNote>
    </>
  );
}
