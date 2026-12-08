import type { PosDatabase } from '../db/db';
import { addCentavos, type Centavos } from '../lib/money';

/** The Philippines uses UTC+8 all year (no daylight saving). */
const MANILA_OFFSET_MS = 8 * 60 * 60 * 1000;

/** UTC instants bounding the Manila calendar day containing `now`. */
export function manilaDayRange(now: Date): { start: string; end: string } {
  const local = now.getTime() + MANILA_OFFSET_MS;
  const startLocal = local - (((local % 86_400_000) + 86_400_000) % 86_400_000);
  const start = startLocal - MANILA_OFFSET_MS;
  return { start: new Date(start).toISOString(), end: new Date(start + 86_400_000).toISOString() };
}

export interface DashboardSummary {
  todaySalesTotal: Centavos;
  todaySalesCount: number;
  activeProducts: number;
  lowStockProducts: number;
}

export async function getDashboardSummary(
  database: PosDatabase,
  businessId: string,
  now: Date = new Date(),
): Promise<DashboardSummary> {
  const { start, end } = manilaDayRange(now);
  const sales = await database.sales
    .where('[business_id+created_at]')
    .between([businessId, start], [businessId, end], true, false)
    .filter((s) => s.status === 'completed' && s.deleted_at === null)
    .toArray();
  const products = await database.products
    .where('business_id')
    .equals(businessId)
    .filter((p) => p.is_active && p.deleted_at === null)
    .toArray();
  return {
    todaySalesTotal: addCentavos(...sales.map((s) => s.total)),
    todaySalesCount: sales.length,
    activeProducts: products.length,
    lowStockProducts: products.filter((p) => p.stock_quantity <= p.low_stock_threshold).length,
  };
}
