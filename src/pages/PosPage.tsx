import { SearchIcon } from '../components/icons';
import { EmptyState, PhaseNote } from '../components/ui';
import { formatPeso } from '../lib/money';

export function PosPage() {
  return (
    <div className="flex flex-col gap-4">
      <label className="relative block">
        <span className="sr-only">Search products</span>
        <SearchIcon className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-slate-400" />
        <input
          type="search"
          inputMode="search"
          placeholder="Search product or scan barcode"
          disabled
          className="min-h-14 w-full rounded-2xl border border-slate-300 bg-white pr-4 pl-12 text-base disabled:bg-slate-100"
        />
      </label>
      <EmptyState title="No products yet">Products you add in Inventory will appear here as tap-to-add cards.</EmptyState>
      <section aria-label="Cart" className="rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex items-baseline justify-between">
          <h2 className="font-semibold">Cart</h2>
          <span className="text-sm text-slate-500">0 items</span>
        </div>
        <div className="mt-3 flex items-baseline justify-between border-t border-slate-100 pt-3">
          <span className="font-medium">Total</span>
          <span className="tabular text-3xl font-bold">{formatPeso(0)}</span>
        </div>
        <button
          type="button"
          disabled
          className="mt-4 min-h-14 w-full rounded-2xl bg-brand-700 text-lg font-bold text-white disabled:bg-slate-300"
        >
          Charge
        </button>
      </section>
      <PhaseNote>product grid, cart, cash payment with change, and offline receipts.</PhaseNote>
    </div>
  );
}
