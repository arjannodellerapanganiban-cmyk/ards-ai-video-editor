import type { PosDatabase } from '../db/db';
import { BUSINESS_TABLES, type BusinessTableName } from '../db/schema';
import { assertCan, type Actor } from '../auth/permissions';
import { nowIso } from '../lib/id';

export const BACKUP_FORMAT = 'sari-sari-pos-backup';
export const BACKUP_FORMAT_VERSION = 1;

export interface BusinessBackup {
  format: typeof BACKUP_FORMAT;
  format_version: number;
  schema_version: number;
  exported_at: string;
  business_id: string;
  tables: Record<BusinessTableName, unknown[]>;
}

/** Tables whose rows must never leave the device in a backup file. */
const REDACTED_FIELDS: Partial<Record<BusinessTableName, string[]>> = {
  users: ['pin_hash'],
};

/**
 * Exports every record of the actor's business (and only that business) as a
 * JSON-serialisable object. Owner-only. PIN hashes are excluded.
 */
export async function exportBusinessBackup(database: PosDatabase, actor: Actor): Promise<BusinessBackup> {
  assertCan(actor, 'backup.export');
  const tables = {} as Record<BusinessTableName, unknown[]>;
  await database.transaction('r', BUSINESS_TABLES.map((name) => database.table(name)), async () => {
    for (const name of BUSINESS_TABLES) {
      const table = database.table(name);
      const rows =
        name === 'businesses'
          ? await table.where('id').equals(actor.businessId).toArray()
          : await table.where('business_id').equals(actor.businessId).toArray();
      const redacted = REDACTED_FIELDS[name];
      tables[name] = redacted
        ? rows.map((row: Record<string, unknown>) => {
            const copy = { ...row };
            for (const field of redacted) delete copy[field];
            return copy;
          })
        : rows;
    }
  });
  return {
    format: BACKUP_FORMAT,
    format_version: BACKUP_FORMAT_VERSION,
    schema_version: database.verno,
    exported_at: nowIso(),
    business_id: actor.businessId,
    tables,
  };
}
