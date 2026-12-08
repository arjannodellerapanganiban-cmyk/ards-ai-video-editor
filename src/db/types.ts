import type { Centavos } from '../lib/money';
import type { Role } from '../auth/permissions';

/** ISO-8601 UTC timestamp string, e.g. "2026-12-08T04:30:00.000Z". */
export type IsoDateTime = string;

/**
 * Local sync state of a record.
 * - pending: changed locally and not yet pushed to the cloud
 * - synced:  matches the cloud copy
 * - error:   last push attempt failed (see sync_error)
 */
export type SyncStatus = 'pending' | 'synced' | 'error';

/** Fields every stored record carries to support future cloud sync. */
export interface SyncMeta {
  /** UUIDv7, generated on the device. Also serves as the idempotency key. */
  id: string;
  created_at: IsoDateTime;
  updated_at: IsoDateTime;
  /** Soft delete: records are tombstoned, never hard-deleted, so deletes can sync. */
  deleted_at: IsoDateTime | null;
  sync_status: SyncStatus;
  /** Incremented on every local change; used for conflict detection. */
  version: number;
  /** Last successful sync with the cloud, if any. */
  synced_at: IsoDateTime | null;
}

/** Any record owned by a business (tenant). */
export interface BusinessOwned extends SyncMeta {
  business_id: string;
}

export interface Business extends SyncMeta {
  name: string;
  address: string | null;
  phone: string | null;
  currency: 'PHP';
  timezone: string;
}

export interface User extends BusinessOwned {
  display_name: string;
  /** Lower-case login name, unique within a business. */
  username: string;
  role: Role;
  /** PBKDF2 hash of the PIN. The PIN itself is never stored. */
  pin_hash: string;
  is_active: boolean;
  last_login_at: IsoDateTime | null;
}

export interface Category extends BusinessOwned {
  name: string;
  sort_order: number;
}

export interface Product extends BusinessOwned {
  category_id: string | null;
  name: string;
  sku: string | null;
  barcode: string | null;
  /** Unit of sale, e.g. "pc", "pack", "sachet", "bottle". */
  unit: string;
  cost_price: Centavos;
  selling_price: Centavos;
  /**
   * Cached on-hand quantity in whole units. The inventory_movements ledger is
   * the source of truth; this value is updated in the same transaction.
   */
  stock_quantity: number;
  low_stock_threshold: number;
  is_active: boolean;
}

export type PaymentMethod = 'cash' | 'gcash' | 'maya' | 'other';
export type SaleStatus = 'completed' | 'voided';

export interface Sale extends BusinessOwned {
  /** Human-readable receipt number, unique per business. */
  receipt_no: string;
  cashier_id: string;
  cash_session_id: string | null;
  status: SaleStatus;
  subtotal: Centavos;
  discount_total: Centavos;
  total: Centavos;
  amount_tendered: Centavos;
  change_due: Centavos;
  payment_method: PaymentMethod;
  item_count: number;
  voided_at: IsoDateTime | null;
  voided_by: string | null;
  void_reason: string | null;
}

export interface SaleItem extends BusinessOwned {
  sale_id: string;
  product_id: string;
  /** Snapshot of the product at the time of sale. */
  product_name: string;
  unit_price: Centavos;
  unit_cost: Centavos;
  quantity: number;
  discount: Centavos;
  line_total: Centavos;
}

export type InventoryMovementType =
  | 'sale'
  | 'sale_void'
  | 'purchase'
  | 'adjustment'
  | 'damage'
  | 'expired'
  | 'return'
  | 'opening';

export interface InventoryMovement extends BusinessOwned {
  product_id: string;
  type: InventoryMovementType;
  /** Signed change in whole units: negative for stock out. */
  quantity_change: number;
  /** Stock on hand after this movement. */
  balance_after: number;
  unit_cost: Centavos | null;
  /** Related record, e.g. the sale id for type "sale". */
  reference_id: string | null;
  note: string | null;
  performed_by: string;
}

export interface Expense extends BusinessOwned {
  category: string;
  description: string;
  amount: Centavos;
  spent_at: IsoDateTime;
  recorded_by: string;
}

export type CashSessionStatus = 'open' | 'closed';

export interface CashSession extends BusinessOwned {
  opened_by: string;
  opened_at: IsoDateTime;
  opening_float: Centavos;
  closed_by: string | null;
  closed_at: IsoDateTime | null;
  expected_cash: Centavos | null;
  counted_cash: Centavos | null;
  status: CashSessionStatus;
}

/** Per-business key/value settings. [business_id+key] is unique. */
export interface Setting extends BusinessOwned {
  key: string;
  value: unknown;
}

/** Device-level (not business-owned) metadata, e.g. the active business. */
export interface DeviceMeta {
  key: string;
  value: unknown;
}
