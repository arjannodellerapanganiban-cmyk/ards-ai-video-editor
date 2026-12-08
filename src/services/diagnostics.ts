import type { PosDatabase } from '../db/db';
import { BUSINESS_TABLES, type BusinessTableName } from '../db/schema';

/** Number of records per table for one business (for the Settings screen). */
export async function countBusinessRecords(
  database: PosDatabase,
  businessId: string,
): Promise<Record<BusinessTableName, number>> {
  const entries = await Promise.all(
    BUSINESS_TABLES.map(async (name) => {
      const table = database.table(name);
      const count =
        name === 'businesses'
          ? await table.where('id').equals(businessId).count()
          : await table.where('business_id').equals(businessId).count();
      return [name, count] as const;
    }),
  );
  return Object.fromEntries(entries) as Record<BusinessTableName, number>;
}

/** Records changed locally that a future sync engine would push. */
export async function countPendingSync(database: PosDatabase): Promise<number> {
  const counts = await Promise.all(
    BUSINESS_TABLES.map((name) => database.table(name).where('sync_status').equals('pending').count()),
  );
  return counts.reduce((a, b) => a + b, 0);
}
