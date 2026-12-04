// Adapter for the "My Orders" export from USAdrop. It turns order lines into quotation rows.
// Customer name, country, tracking number and payment details are never read into records.
export const USADROP_STORE_BY_PREFIX = { L: 'Lily Rose', M: 'Maison Vance', B: 'Blanc Project' };
const USED = ['Store', 'Order Number', 'Order Time', 'ProductName', 'ProductRealSku', 'QuotedPrice', 'Num'];

export function isUsadropExport(headers) {
  return ['Order Number', 'ProductName', 'QuotedPrice', 'Num'].every((h) => headers.includes(h));
}

const toNum = (v) => { const n = Number(String(v).replace(',', '.')); return Number.isFinite(n) ? n : null; };

export function adaptUsadrop(rows) {
  let order = '';
  let time = '';
  const out = [];
  let blank = 0;
  for (const r of rows) {
    // Rows of the same order after the first have the order number left empty.
    if (String(r['Order Number']).trim()) { order = String(r['Order Number']).trim(); time = String(r['Order Time'] ?? '').trim(); }
    const name = String(r.ProductName ?? '').trim();
    if (!name) { blank++; continue; }
    const cost = toNum(r.QuotedPrice);
    const qty = toNum(r.Num);
    const row = {
      supplier: 'USAdrop',
      product_name: name,
      order_number: order || undefined,
      store: USADROP_STORE_BY_PREFIX[order[0]?.toUpperCase()] || undefined,
      sku: String(r.ProductRealSku ?? '').trim() || undefined,
      // QuotedPrice is per piece (Order QuotedPrice = sum of pieces + shipping/tax).
      quoted_cost: cost && cost > 0 ? cost : undefined,
      approval_status: cost && cost > 0 ? 'Quote received' : 'Quote requested',
      notes: `Imported from USAdrop order export. Qty ${qty ?? '?'}${time ? `. USAdrop order time ${time}` : ''}.`,
    };
    out.push(row);
  }
  return { rows: out, blank, used: USED };
}
