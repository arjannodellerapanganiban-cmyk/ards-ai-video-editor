import Dexie, { type Table } from 'dexie';
import { MIGRATIONS } from './schema';
import type {
  Business,
  CashSession,
  Category,
  DeviceMeta,
  Expense,
  InventoryMovement,
  Product,
  Sale,
  SaleItem,
  Setting,
  User,
} from './types';

export const DEFAULT_DB_NAME = 'sari-sari-pos';

export class PosDatabase extends Dexie {
  businesses!: Table<Business, string>;
  users!: Table<User, string>;
  categories!: Table<Category, string>;
  products!: Table<Product, string>;
  sales!: Table<Sale, string>;
  sale_items!: Table<SaleItem, string>;
  inventory_movements!: Table<InventoryMovement, string>;
  expenses!: Table<Expense, string>;
  cash_sessions!: Table<CashSession, string>;
  settings!: Table<Setting, string>;
  device_meta!: Table<DeviceMeta, string>;

  constructor(name: string = DEFAULT_DB_NAME) {
    super(name);
    for (const migration of MIGRATIONS) {
      const version = this.version(migration.version).stores(migration.stores);
      if (migration.upgrade) version.upgrade(migration.upgrade);
    }
  }
}

/** The app-wide database instance. Tests create their own PosDatabase. */
export const db = new PosDatabase();

export type DatabaseInitResult = {
  schemaVersion: number;
  /** Whether the browser granted persistent storage (protects against eviction). */
  persisted: boolean | null;
};

/**
 * Opens the database and asks the browser to keep it permanently. Without
 * persistent storage, browsers may clear IndexedDB under storage pressure.
 */
export async function initDatabase(database: PosDatabase = db): Promise<DatabaseInitResult> {
  await database.open();
  let persisted: boolean | null = null;
  if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
    try {
      persisted = (await navigator.storage.persisted()) || (await navigator.storage.persist());
    } catch {
      persisted = null;
    }
  }
  return { schemaVersion: database.verno, persisted };
}

/** Turns low-level IndexedDB errors into messages a store owner can act on. */
export function describeDatabaseError(error: unknown): string {
  const name = error instanceof Error ? error.name : '';
  switch (name) {
    case 'QuotaExceededError':
      return 'Your phone is out of storage space. Free up space, then reopen the app.';
    case 'VersionError':
      return 'This app is older than the data on this device. Reload to update the app.';
    case 'MissingAPIError':
    case 'InvalidStateError':
      return 'This browser cannot store data offline (private browsing may be on). Use a normal browser window.';
    case 'ConstraintError':
      return 'This record already exists.';
    default:
      return error instanceof Error ? error.message : 'An unknown database error occurred.';
  }
}
