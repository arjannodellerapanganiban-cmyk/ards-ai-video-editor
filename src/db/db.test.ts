import { afterEach, describe, expect, it } from 'vitest';
import Dexie from 'dexie';
import { initDatabase, PosDatabase } from './db';
import { BUSINESS_TABLES, LATEST_SCHEMA_VERSION } from './schema';
import type { Sale } from './types';
import { newRecordMeta } from '../services/records';
import { getActiveBusiness, setupBusiness, type BusinessSetupInput } from '../services/businessSetup';
import { exportBusinessBackup } from '../services/backup';
import { countBusinessRecords, countPendingSync } from '../services/diagnostics';
import { AuthorizationError } from '../auth/permissions';
import { ValidationError } from '../lib/validation';
import { UUID_PATTERN } from '../lib/id';

const opened: PosDatabase[] = [];
let counter = 0;

function freshDb(name = `test-db-${++counter}-${Math.random()}`): PosDatabase {
  const database = new PosDatabase(name);
  opened.push(database);
  return database;
}

afterEach(async () => {
  for (const database of opened.splice(0)) {
    database.close();
    await Dexie.delete(database.name);
  }
});

const setupInput: BusinessSetupInput = {
  storeName: '  Aling Nena   Store ',
  ownerName: 'Nena Cruz',
  ownerUsername: 'Nena',
  ownerPin: '482913',
};
const fastPin = { pinIterations: 1000 };

function makeSale(businessId: string, receiptNo: string, overrides: Partial<Sale> = {}): Sale {
  return {
    ...newRecordMeta(),
    business_id: businessId,
    receipt_no: receiptNo,
    cashier_id: 'cashier',
    cash_session_id: null,
    status: 'completed',
    subtotal: 2500,
    discount_total: 0,
    total: 2500,
    amount_tendered: 5000,
    change_due: 2500,
    payment_method: 'cash',
    item_count: 1,
    voided_at: null,
    voided_by: null,
    void_reason: null,
    ...overrides,
  };
}

describe('database initialisation', () => {
  it('opens at the latest schema version with every table', async () => {
    const database = freshDb();
    const result = await initDatabase(database);
    expect(result.schemaVersion).toBe(LATEST_SCHEMA_VERSION);
    const names = database.tables.map((t) => t.name);
    for (const table of [...BUSINESS_TABLES, 'device_meta']) expect(names).toContain(table);
  });

  it('indexes business_id on every business-owned table', async () => {
    const database = freshDb();
    await database.open();
    for (const name of BUSINESS_TABLES.filter((n) => n !== 'businesses')) {
      expect(database.table(name).schema.idxByName.business_id, name).toBeDefined();
    }
  });

  it('keeps records after the database is closed and reopened', async () => {
    const name = `persist-${Math.random()}`;
    const first = freshDb(name);
    const { business } = await setupBusiness(first, setupInput, fastPin);
    first.close();

    const second = freshDb(name);
    await second.open();
    const reloaded = await getActiveBusiness(second);
    expect(reloaded?.id).toBe(business.id);
    expect(reloaded?.name).toBe('Aling Nena Store');
  });
});

describe('duplicate protection', () => {
  it('rejects a second record with the same id (idempotent writes)', async () => {
    const database = freshDb();
    const sale = makeSale('b1', 'R-0001');
    await database.sales.add(sale);
    await expect(database.sales.add({ ...sale })).rejects.toThrow();
    expect(await database.sales.count()).toBe(1);
  });

  it('enforces unique receipt numbers per business only', async () => {
    const database = freshDb();
    await database.sales.add(makeSale('b1', 'R-0001'));
    await expect(database.sales.add(makeSale('b1', 'R-0001'))).rejects.toThrow();
    await expect(database.sales.add(makeSale('b2', 'R-0001'))).resolves.toBeDefined();
  });
});

describe('setupBusiness', () => {
  it('creates business, owner and settings atomically with sync metadata', async () => {
    const database = freshDb();
    const { business, owner } = await setupBusiness(database, setupInput, fastPin);

    expect(business.id).toMatch(UUID_PATTERN);
    expect(business.sync_status).toBe('pending');
    expect(business.version).toBe(1);
    expect(owner.business_id).toBe(business.id);
    expect(owner.role).toBe('owner');
    expect(owner.username).toBe('nena');
    expect(owner.pin_hash).not.toContain('482913');

    const counts = await countBusinessRecords(database, business.id);
    expect(counts.businesses).toBe(1);
    expect(counts.users).toBe(1);
    expect(counts.settings).toBeGreaterThan(0);
    expect(counts.sales).toBe(0);
    expect(await countPendingSync(database)).toBe(2 + counts.settings);
  });

  it('refuses to set up a second store on the same device', async () => {
    const database = freshDb();
    await setupBusiness(database, setupInput, fastPin);
    await expect(setupBusiness(database, { ...setupInput, storeName: 'Other' }, fastPin)).rejects.toThrow(
      /already set up/,
    );
    expect(await database.businesses.count()).toBe(1);
    expect(await database.users.count()).toBe(1);
  });

  it('validates input and writes nothing when invalid', async () => {
    const database = freshDb();
    const attempt = setupBusiness(
      database,
      { storeName: ' ', ownerName: 'Nena', ownerUsername: 'n', ownerPin: '12' },
      fastPin,
    );
    await expect(attempt).rejects.toBeInstanceOf(ValidationError);
    const error = (await attempt.catch((e: unknown) => e)) as ValidationError;
    expect(Object.keys(error.fieldErrors).sort()).toEqual(['ownerPin', 'ownerUsername', 'storeName']);
    expect(await database.businesses.count()).toBe(0);
  });
});

describe('business isolation and backup', () => {
  it('exports only the actor’s business, without PIN hashes', async () => {
    const database = freshDb();
    const { business, owner } = await setupBusiness(database, setupInput, fastPin);
    await database.sales.add(makeSale(business.id, 'R-0001'));
    await database.sales.add(makeSale('other-business', 'R-0001'));

    const backup = await exportBusinessBackup(database, {
      userId: owner.id,
      businessId: business.id,
      role: 'owner',
    });
    expect(backup.business_id).toBe(business.id);
    expect(backup.schema_version).toBe(LATEST_SCHEMA_VERSION);
    expect(backup.tables.sales).toHaveLength(1);
    expect(backup.tables.businesses).toHaveLength(1);
    expect(JSON.stringify(backup)).not.toContain('pin_hash');
    expect(JSON.stringify(backup)).not.toContain('other-business');
  });

  it('denies backup export to cashiers', async () => {
    const database = freshDb();
    const { business } = await setupBusiness(database, setupInput, fastPin);
    await expect(
      exportBusinessBackup(database, { userId: 'x', businessId: business.id, role: 'cashier' }),
    ).rejects.toBeInstanceOf(AuthorizationError);
  });
});
