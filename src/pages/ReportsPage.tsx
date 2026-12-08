import { EmptyState, PageTitle, PhaseNote } from '../components/ui';

export function ReportsPage() {
  return (
    <>
      <PageTitle title="Reports" subtitle="Sales, expenses and profit" />
      <EmptyState title="No report data yet">Reports are built from recorded sales and expenses.</EmptyState>
      <PhaseNote>daily and monthly sales, best sellers, expenses, and owner-only profit estimates.</PhaseNote>
    </>
  );
}
