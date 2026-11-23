// Demo data. Every record is flagged is_demo = 1 and every name is prefixed "[DEMO]"
// so it can never be mistaken for real Vita Nostra business data.
// Store names come from the SOP workbook; all products, suppliers, orders and figures are fictitious.
import { db, hashPassword, nowUtc, audit } from './db.js';
import { createRecord } from './records.js';

const DEMO_PASSWORD = process.env.DEMO_PASSWORD || 'demo1234';
const SEED_USER = { id: null, username: 'system (demo seed)', role: 'admin' };

const ago = (days, hours = 0) => new Date(Date.now() - days * 86400000 - hours * 3600000).toISOString();
const ahead = (days) => new Date(Date.now() + days * 86400000).toISOString();
const D = (s) => `[DEMO] ${s}`;

export function seedUsers() {
  const count = db.prepare('SELECT COUNT(*) c FROM users').get().c;
  if (count) return;
  const now = nowUtc();
  const ins = db.prepare(`INSERT INTO users (username, display_name, role, password_hash, is_demo, created_at, updated_at, created_by, updated_by)
                          VALUES (?,?,?,?,1,?,?,?,?)`);
  for (const [u, n, r] of [
    ['admin', 'Demo Admin', 'admin'],
    ['manager', 'Demo Supply Chain Manager', 'manager'],
    ['editor', 'Demo Editor', 'editor'],
    ['viewer', 'Demo Viewer', 'viewer'],
  ]) {
    ins.run(u, n, r, hashPassword(DEMO_PASSWORD), now, now, 'system', 'system');
    audit({ user: SEED_USER, action: 'user_create', entity: 'users', label: u, next: { username: u, role: r, is_demo: true } });
  }
}

export function seedDemoData() {
  const count = db.prepare('SELECT COUNT(*) c FROM records').get().c;
  if (count || process.env.SEED_DEMO === 'false') return;
  const add = (entity, rows) => rows.forEach((r) => createRecord(entity, r, SEED_USER, { isDemo: true, note: 'Demo data seed' }));

  add('quotations', [
    { supplier: D('Supplier A'), product_name: D('Wool-blend cardigan'), sku: 'DEMO-Q-001', variant: 'Beige / M', store: 'Maison Vance', order_number: 'DEMO-1001', quoted_cost: 18.5, selling_price: 79.95, discount_pct: 10, details_complete: 'Yes', approval_status: 'Approved', follow_up_status: 'Completed', owner: 'Supply Chain Manager', date_requested: ago(12), date_received: ago(10), date_decided: ago(9) },
    { supplier: D('Supplier B'), product_name: D('Linen midi dress'), sku: 'DEMO-Q-002', variant: 'White / S', store: 'Lily Rose', order_number: 'DEMO-1002', quoted_cost: 24.0, selling_price: 69.95, discount_pct: 15, details_complete: 'Yes', approval_status: 'Awaiting approval', follow_up_status: 'Negotiating cost', owner: 'Supply Chain Manager', date_requested: ago(6), date_received: ago(3), notes: 'Above 30% COGS target – ask sourcing to negotiate or raise price.' },
    { supplier: D('Supplier C'), product_name: D('Merino knit sweater'), sku: 'DEMO-Q-003', variant: 'Navy / L', store: 'Blanc Project', order_number: 'DEMO-1003', quoted_cost: 21.0, selling_price: 89.0, discount_pct: 0, details_complete: 'No', approval_status: 'Needs correction', follow_up_status: 'Correction requested', owner: 'Supply Chain Manager', date_requested: ago(5), date_received: ago(2), notes: 'Material label photo missing – merino claim not yet verified.' },
    { supplier: D('Supplier A'), product_name: D('Pleated wide trousers'), sku: 'DEMO-Q-004', variant: 'Black / 38', store: 'Maison Vance', order_number: 'DEMO-1004', selling_price: 59.95, discount_pct: 0, approval_status: 'Quote requested', follow_up_status: 'Follow-up sent', next_follow_up: ago(0, 2), owner: 'Supply Chain Manager', date_requested: ago(3) },
    { supplier: D('Supplier D'), product_name: D('Cotton poplin shirt'), sku: 'DEMO-Q-005', variant: 'Blue / M', store: 'Lily Rose', order_number: 'DEMO-1005', selling_price: 49.95, discount_pct: 20, approval_status: 'Quote requested', follow_up_status: 'Not needed', next_follow_up: ahead(1), owner: 'Supply Chain Manager', date_requested: ago(1) },
    { supplier: D('Supplier B'), product_name: D('Leather ankle boots'), sku: 'DEMO-Q-006', variant: 'Brown / 39', store: 'Blanc Project', order_number: 'DEMO-1006', quoted_cost: 44.0, selling_price: 129.0, discount_pct: 0, details_complete: 'Yes', approval_status: 'Rejected', follow_up_status: 'Completed', owner: 'Supply Chain Manager', date_requested: ago(20), date_received: ago(16), date_decided: ago(15), notes: 'Rejected: visible brand logo on supplier photo.' },
    { supplier: D('Supplier C'), product_name: D('Satin slip skirt'), sku: 'DEMO-Q-007', variant: 'Champagne / S', store: 'Lily Rose', order_number: 'DEMO-1007', quoted_cost: 12.0, selling_price: 54.95, discount_pct: 10, details_complete: 'Yes', approval_status: 'Awaiting approval', follow_up_status: 'Not needed', owner: 'Supply Chain Manager', date_requested: ago(2), date_received: ago(1) },
    { supplier: D('Supplier D'), product_name: D('Cashmere-touch scarf'), sku: 'DEMO-Q-008', variant: 'Grey', store: 'Maison Vance', order_number: 'DEMO-1008', quoted_cost: 9.5, selling_price: 39.95, discount_pct: 0, details_complete: 'Yes', approval_status: 'Approved', follow_up_status: 'Completed', owner: 'Supply Chain Manager', date_requested: ago(28), date_received: ago(25), date_decided: ago(24) },
    { supplier: D('Supplier A'), product_name: D('Quilted vest'), sku: 'DEMO-Q-009', variant: 'Olive / L', store: 'Blanc Project', order_number: 'DEMO-1009', quoted_cost: 26.0, selling_price: 74.95, discount_pct: 5, details_complete: 'Yes', approval_status: 'Quote received', follow_up_status: 'Not needed', owner: 'Supply Chain Manager', date_requested: ago(4), date_received: ago(0, 5) },
  ]);

  add('out_of_stock', [
    { product_name: D('Ribbed turtleneck'), sku: 'DEMO-O-001', variant: 'Cream / S', store: 'Lily Rose', order_number: 'DEMO-2001', market: 'DEMO market', supplier: D('Supplier B'), reason: 'Example: supplier discontinued this colour.', availability_status: 'Out of stock', cs_action: 'Handed to customer support', steps: { s1: ago(3), s2: ago(3), s3: ago(2) }, date_reported: ago(4) },
    { product_name: D('Knitted beanie'), sku: 'DEMO-O-002', variant: 'Black', store: 'Maison Vance', order_number: 'DEMO-2002', supplier: D('Supplier D'), reason: 'Example: size run sold out at supplier.', availability_status: 'Alternative found', cs_action: 'Customer accepted alternative', steps: { s1: ago(10), s2: ago(10), s3: ago(9), s4: ago(8), s6: ago(6) }, resolution: 'Example: customer accepted an alternative colour.', listing_verified_by: 'Supply Chain Manager', date_reported: ago(11) },
    { product_name: D('Silk blouse'), sku: 'DEMO-O-003', variant: 'Ivory / M', store: 'Blanc Project', order_number: 'DEMO-2003', supplier: D('Supplier C'), availability_status: 'Checking with sourcing', cs_action: 'Handoff pending', date_reported: ago(1) },
    { product_name: D('Denim jacket'), sku: 'DEMO-O-004', variant: 'Light wash / L', store: 'Maison Vance', order_number: 'DEMO-2004', supplier: D('Supplier A'), availability_status: 'Discontinued', cs_action: 'Customer declined – order cancelled', steps: { s1: ago(18), s2: ago(18), s3: ago(17), s4: ago(16), s5: ago(15), s6: ago(14) }, resolution: 'Example: order cancelled; listing kept as draft with NOTAVAILABLE.', listing_verified_by: 'Supply Chain Manager', date_reported: ago(19) },
  ]);

  add('listings', [
    { product_name: D('Linen midi dress'), sku: 'DEMO-Q-002', store: 'Lily Rose', change_type: 'Price', required_changes: 'Example: raise selling price so COGS returns to 30% after discount.', reason: 'Example: quote above COGS target.', status: 'In progress', assigned_to: 'Supply Chain Manager', checklist: { c1: true, c2: true, c7: true }, date_requested: ago(2) },
    { product_name: D('Merino knit sweater'), sku: 'DEMO-Q-003', store: 'Blanc Project', change_type: 'Material claim', required_changes: 'Example: verify label; update description if material differs.', reason: 'Example: label photo pending.', status: 'Verifying details', assigned_to: 'Supply Chain Manager', date_requested: ago(2) },
    { product_name: D('Ribbed turtleneck'), sku: 'DEMO-O-001', store: 'Lily Rose', change_type: 'Availability / NOTAVAILABLE', required_changes: 'Example: set to draft and add NOTAVAILABLE tag.', status: 'Completed', assigned_to: 'Supply Chain Manager', checklist: { c1: true, c2: true, c3: true, c4: true, c5: true, c6: true, c7: true, c8: true, c9: true }, date_requested: ago(3), date_completed: ago(3) },
    { product_name: D('Cotton poplin shirt'), sku: 'DEMO-Q-005', store: 'Lily Rose', change_type: 'Images', required_changes: 'Example: replace mockup with real supplier photos.', status: 'To do', assigned_to: 'Supply Chain Manager', date_requested: ago(0, 4) },
    { product_name: D('Leather ankle boots'), sku: 'DEMO-Q-006', store: 'Blanc Project', change_type: 'Logo issue', required_changes: 'Example: remove listing variant with logo; find logo-free version.', status: 'Blocked', assigned_to: 'Supply Chain Manager', escalated: 'Yes', date_requested: ago(14) },
  ]);

  add('photo_qc', [
    { product_name: D('Wool-blend cardigan'), sku: 'DEMO-Q-001', store: 'Maison Vance', order_number: 'DEMO-1001', supplier: D('Supplier A'), second_order: 'Yes', photo_received: 'Yes', evidence: { e1: true, e2: true, e3: true, e4: true, e5: true }, material_check: 'Matches listing', appearance_check: 'Matches listing', logo_check: 'No logo', approval_status: 'Approved', photo_request_date: ago(9), date_photo_received: ago(7), date_decided: ago(7) },
    { product_name: D('Merino knit sweater'), sku: 'DEMO-Q-003', store: 'Blanc Project', order_number: 'DEMO-1003', supplier: D('Supplier C'), photo_received: 'Yes', evidence: { e1: true, e2: true }, material_check: 'Unclear – need better photo', appearance_check: 'Matches listing', logo_check: 'No logo', approval_status: 'Better photos requested', issue: 'Example: material label not readable.', photo_request_date: ago(4), date_photo_received: ago(2) },
    { product_name: D('Satin slip skirt'), sku: 'DEMO-Q-007', store: 'Lily Rose', order_number: 'DEMO-1007', supplier: D('Supplier C'), photo_received: 'Yes', evidence: { e1: true, e2: true, e3: true, e4: true, e5: true }, material_check: 'Pending', appearance_check: 'Pending', logo_check: 'Pending', approval_status: 'Pending review', photo_request_date: ago(2), date_photo_received: ago(0, 8) },
    { product_name: D('Leather ankle boots'), sku: 'DEMO-Q-006', store: 'Blanc Project', supplier: D('Supplier B'), photo_received: 'Yes', evidence: { e1: true, e5: true }, material_check: 'Matches listing', appearance_check: 'Matches listing', logo_check: 'Logo visible', approval_status: 'Rejected', issue: 'Example: brand logo visible on heel.', photo_request_date: ago(17), date_photo_received: ago(16), date_decided: ago(15) },
    { product_name: D('Quilted vest'), sku: 'DEMO-Q-009', store: 'Blanc Project', supplier: D('Supplier A'), approval_status: 'Awaiting photos', photo_request_date: ago(1) },
  ]);

  add('shipments', [
    { order_number: 'DEMO-1001', store: 'Maison Vance', supplier: D('Supplier A'), tracking_number: 'DEMO-TRK-0001', fulfillment_status: 'Fulfilled', tracking_status: 'Delivered', expected_delivery: ago(2), resolution_status: 'Resolved', order_date: ago(12), date_fulfilled: ago(8), date_shipped: ago(8), date_delivered: ago(2), date_resolved: ago(2) },
    { order_number: 'DEMO-1008', store: 'Maison Vance', supplier: D('Supplier D'), tracking_number: 'DEMO-TRK-0002', fulfillment_status: 'Fulfilled', tracking_status: 'Delivered', expected_delivery: ago(14), resolution_status: 'Resolved', order_date: ago(28), date_fulfilled: ago(23), date_shipped: ago(22), date_delivered: ago(11), date_resolved: ago(11), notes: 'Example: delivered 3 days late.' },
    { order_number: 'DEMO-1010', store: 'Lily Rose', supplier: D('Supplier B'), tracking_number: 'DEMO-TRK-0003', fulfillment_status: 'Fulfilled', tracking_status: 'Exception / stuck', expected_delivery: ago(4), supplier_follow_up: 'Awaiting reply', resolution_status: 'Issue open', order_date: ago(16), date_fulfilled: ago(12), date_shipped: ago(11), notes: 'Example: no tracking movement for several days.' },
    { order_number: 'DEMO-1011', store: 'Blanc Project', supplier: D('Supplier C'), tracking_number: 'DEMO-TRK-0004', fulfillment_status: 'Fulfilled', tracking_status: 'In transit', expected_delivery: ago(1), supplier_follow_up: 'Requested update', resolution_status: 'In progress', order_date: ago(10), date_fulfilled: ago(7), date_shipped: ago(6) },
    { order_number: 'DEMO-1012', store: 'Lily Rose', supplier: D('Supplier D'), tracking_number: 'DEMO-TRK-0005', fulfillment_status: 'Fulfilled', tracking_status: 'Out for delivery', expected_delivery: ahead(1), resolution_status: 'Monitoring', order_date: ago(7), date_fulfilled: ago(4), date_shipped: ago(4) },
    { order_number: 'DEMO-1013', store: 'Maison Vance', supplier: D('Supplier A'), fulfillment_status: 'Unfulfilled', tracking_status: 'No tracking yet', expected_delivery: ahead(6), resolution_status: 'Monitoring', order_date: ago(1) },
    { order_number: 'DEMO-1014', store: 'Blanc Project', supplier: D('Supplier B'), tracking_number: 'DEMO-TRK-0006', fulfillment_status: 'Partially fulfilled', tracking_status: 'Label created', expected_delivery: ago(0, 6), supplier_follow_up: 'Requested update', resolution_status: 'In progress', order_date: ago(9), date_fulfilled: null },
    { order_number: 'DEMO-1015', store: 'Lily Rose', supplier: D('Supplier C'), tracking_number: 'DEMO-TRK-0007', fulfillment_status: 'Fulfilled', tracking_status: 'Delivered', expected_delivery: ago(5), resolution_status: 'Resolved', order_date: ago(15), date_fulfilled: ago(11), date_shipped: ago(10), date_delivered: ago(6), date_resolved: ago(6) },
    { order_number: 'DEMO-1016', store: 'Maison Vance', supplier: D('Supplier D'), fulfillment_status: 'Cancelled', tracking_status: 'No tracking yet', resolution_status: 'Resolved', order_date: ago(19), date_resolved: ago(15), notes: 'Example: cancelled after out-of-stock case.' },
  ]);

  add('tasks', [
    { description: D('Agree a quote response-time target with Bas, Tijn and sourcing (SOP notes no formal SLA yet)'), owner: 'Supply Chain Manager', priority: 'High', deadline: ahead(3), status: 'Open', date_created: ago(5) },
    { description: D('Follow up on stuck shipment DEMO-1010 with supplier'), owner: 'Supply Chain Manager', priority: 'Critical', deadline: ago(1), status: 'In progress', date_created: ago(4) },
    { description: D('Negotiate cost for Linen midi dress quote (above 30% COGS)'), owner: 'Sourcing team', priority: 'High', deadline: ahead(1), status: 'Open', date_created: ago(3) },
    { description: D('Send customer-support handoff for out-of-stock case DEMO-2001'), owner: 'Supply Chain Manager', priority: 'Medium', deadline: ago(2), status: 'Done', date_created: ago(4), date_completed: ago(2) },
    { description: D('Review second-order photos for Satin slip skirt'), owner: 'Supply Chain Manager', priority: 'Medium', deadline: ahead(2), status: 'Open', date_created: ago(1) },
    { description: D('Escalate recurring logo issue with Supplier B to Bas & Tijn'), owner: 'Supply Chain Manager', priority: 'Low', deadline: ahead(7), status: 'Blocked', notes: 'Example: waiting for second example before escalating.', date_created: ago(14) },
  ]);
}
