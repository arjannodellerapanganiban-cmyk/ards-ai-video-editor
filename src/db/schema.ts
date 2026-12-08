/**
 * Versioned IndexedDB schema.
 *
 * RULES FOR CHANGING THE SCHEMA
 * 1. Never edit a version that has shipped. Append a new entry to MIGRATIONS
 *    with the next version number and the full store definitions.
 * 2. Only list fields that need indexes; other fields are stored regardless.
 * 3. Put data transformations in `upgrade`. It runs inside a transaction,
 *    once, on devices that still have an older version.
 * 4. Add a test in db.test.ts that opens the previous version, writes data,
 *    and checks the upgrade.
 *
 * Index notes:
 * - The first entry is the primary key. Every table uses a UUID `id` except
 *   device_meta.
 * - `&` marks a unique index. `[a+b]` is a compound index. Every business-owned
 *   table indexes `business_id` (and compound indexes beginning with it) so
 *   queries are always scoped to one tenant.
 * - `sync_status` is indexed everywhere so a future sync engine can find
 *   pending records quickly.
 */
import type { Transaction } from 'dexie';

export interface Migration {
  version: number;
  description: string;
  stores: Record<string, string | null>;
  upgrade?: (tx: Transaction) => Promise<void> | void;
}

export const MIGRATIONS: readonly Migration[] = [
  {
    version: 1,
    description: 'Initial schema',
    stores: {
      businesses: 'id, updated_at, sync_status',
      users: 'id, business_id, &[business_id+username], [business_id+role], updated_at, sync_status',
      categories: 'id, business_id, [business_id+name], [business_id+sort_order], updated_at, sync_status',
      products:
        'id, business_id, [business_id+name], [business_id+category_id], [business_id+barcode], [business_id+sku], [business_id+stock_quantity], updated_at, sync_status',
      sales:
        'id, business_id, &[business_id+receipt_no], [business_id+created_at], [business_id+status], [business_id+cashier_id], cash_session_id, updated_at, sync_status',
      sale_items: 'id, business_id, sale_id, [business_id+product_id], updated_at, sync_status',
      inventory_movements:
        'id, business_id, [business_id+product_id], [business_id+created_at], [business_id+type], reference_id, updated_at, sync_status',
      expenses: 'id, business_id, [business_id+spent_at], [business_id+category], updated_at, sync_status',
      cash_sessions: 'id, business_id, [business_id+status], [business_id+opened_at], updated_at, sync_status',
      settings: 'id, business_id, &[business_id+key], updated_at, sync_status',
      device_meta: 'key',
    },
  },
];

export const LATEST_SCHEMA_VERSION = MIGRATIONS[MIGRATIONS.length - 1]!.version;

/** Tables that hold business records (everything except device_meta). */
export const BUSINESS_TABLES = [
  'businesses',
  'users',
  'categories',
  'products',
  'sales',
  'sale_items',
  'inventory_movements',
  'expenses',
  'cash_sessions',
  'settings',
] as const;

export type BusinessTableName = (typeof BUSINESS_TABLES)[number];
