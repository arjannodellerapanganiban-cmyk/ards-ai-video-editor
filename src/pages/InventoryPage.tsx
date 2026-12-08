import { EmptyState, PageTitle, PhaseNote } from '../components/ui';

export function InventoryPage() {
  return (
    <>
      <PageTitle title="Inventory" subtitle="Products, categories and stock levels" />
      <EmptyState title="No products yet">Adding products and stock arrives in the next phase.</EmptyState>
      <PhaseNote>add and edit products and categories, receive stock, adjust counts, and low-stock alerts.</PhaseNote>
    </>
  );
}
