import { afterEach, describe, expect, it } from 'vitest';
import Dexie from 'dexie';
import { PosDatabase } from '../db/db';
import { newRecordMeta } from './records';
import { getDashboardSummary, manilaDayRange } from './dashboard';
import type { Sale } from '../db/types';

let database: PosDatabase | undefined;
afterEach(async () => {
  if (!database) return;
  database.close();
  await Dexie.delete(database.name);
  database = undefined;
});

function sale(businessId: string, createdAt: string, total: number, status: Sale['status'] = 'completed'): Sale {
  return {
    ...newRecordMeta(createdAt),
    business_id: businessId,
    receipt_no: `R-${Math.random()}`,
    cashier_id: 'c',
    cash_session_id: null,
    status,
    subtotal: total,
    discount_total: 0,
    total,
    amount_tendered: total,
    change_due: 0,
    payment_method: 'cash',
    item_count: 1,
    voided_at: null,
    voided_by: null,
    void_reason: null,
  };
}

describe('manilaDayRange', () => {
  it('uses the Manila calendar day', () => {
    // 2026-12-08 01:00 in Manila is 2026-12-07 17:00 UTC.
    expect(manilaDayRange(new Date('2026-12-07T17:00:00Z'))).toEqual({
      start: '2026-12-07T16:00:00.000Z',
      end: '2026-12-08T16:00:00.000Z',
    });
  });
});

describe('getDashboardSummary', () => {
  it('totals only today’s completed sales for the business', async () => {
    database = new PosDatabase(`dash-${Math.random()}`);
    await database.sales.bulkAdd([
      sale('b1', '2026-12-08T01:00:00.000Z', 2550),
      sale('b1', '2026-12-08T02:00:00.000Z', 1000),
      sale('b1', '2026-12-08T03:00:00.000Z', 9999, 'voided'),
      sale('b1', '2026-12-07T15:59:59.000Z', 5000), // previous Manila day
      sale('b2', '2026-12-08T01:00:00.000Z', 7000), // other business
    ]);
    const summary = await getDashboardSummary(database, 'b1', new Date('2026-12-08T04:00:00Z'));
    expect(summary.todaySalesTotal).toBe(3550);
    expect(summary.todaySalesCount).toBe(2);
    expect(summary.activeProducts).toBe(0);
  });
});
