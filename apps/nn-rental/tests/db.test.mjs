// Database tests: run the real migrations on a local PostgreSQL and exercise
// RLS, validation, availability and double-booking protection.
//   PGHOST=/tmp PGPORT=54329 PGUSER=postgres npm run test:db
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const DB = 'nn_dbtest';
const base = { host: process.env.PGHOST || '/tmp', port: +(process.env.PGPORT || 54329), user: process.env.PGUSER || 'postgres' };
let admin; // superuser pool on test DB
const ADMIN_ID = '11111111-1111-1111-1111-111111111111';
const USER_ID = '22222222-2222-2222-2222-222222222222';

async function sql(client, text, params) { return (await client.query(text, params)).rows; }

// Run fn as a Supabase API role inside a transaction, like PostgREST does.
async function as(role, sub, fn, { keepOpen } = {}) {
  const c = new pg.Client({ ...base, database: DB });
  await c.connect();
  await c.query('begin');
  await c.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(sub ? { role, sub } : { role })]);
  await c.query(`set local role ${role}`);
  if (keepOpen) return c;
  try { const r = await fn(c); await c.query('commit'); return r; }
  catch (e) { await c.query('rollback').catch(() => {}); throw e; }
  finally { await c.end(); }
}
const anon = fn => as('anon', null, fn);
const asAdmin = fn => as('authenticated', ADMIN_ID, fn);
const asUser = fn => as('authenticated', USER_ID, fn);
const rpc = async (c, fn, args = {}) => {
  const keys = Object.keys(args);
  const r = await c.query(`select public.${fn}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')}) as r`, keys.map(k => args[k]));
  return r.rows[0].r;
};
const hintOf = async p => { try { await p; return 'NO_ERROR'; } catch (e) { return e.hint || e.code || e.message; } };

function d(offset) { // Manila date string offset days from today
  const now = new Date(Date.now() + 8 * 3600e3);
  now.setUTCDate(now.getUTCDate() + offset);
  return now.toISOString().slice(0, 10);
}
const booking = (o = {}) => ({ p_full_name: 'Test Customer', p_phone: '0917 123 4567', p_email: '', p_vehicle_id: null,
  p_any_category: null, p_pickup: d(3), p_return: d(5), p_location: 'Pob. Mabinay', p_message: '', ...o });

let car1, car2, moto, seedCount, dpDefaults;

before(async () => {
  const sys = new pg.Client({ ...base, database: 'postgres' });
  await sys.connect();
  await sys.query(`drop database if exists ${DB} with (force)`);
  await sys.query(`create database ${DB}`);
  await sys.end();
  admin = new pg.Pool({ ...base, database: DB });
  const files = ['tests/sql/00_supabase_stubs.sql', ...fs.readdirSync(path.join(root, 'supabase/migrations')).sort().map(f => 'supabase/migrations/' + f)];
  for (const f of files) await admin.query(fs.readFileSync(path.join(root, f), 'utf8'));
  await admin.query(`insert into auth.users(id,email) values ($1,'owner@example.test'),($2,'someone@example.test')`, [ADMIN_ID, USER_ID]);
  await admin.query(`insert into public.admins(user_id) values ($1)`, [ADMIN_ID]);
  seedCount = (await admin.query(`select count(*)::int n, count(*) filter (where category='pickup')::int p, count(*) filter (where daily_rate is null)::int r from public.vehicles`)).rows[0];
  await admin.query(`delete from public.vehicles`); // tests use their own vehicles
  dpDefaults = (await admin.query(`select downpayment_percent, payment_deadline_hours from public.site_settings where id = 1`)).rows[0];
  // The first tests cover direct approval (down payment switched off); the down payment tests at the end switch it on.
  await admin.query(`update public.site_settings set downpayment_percent = 0 where id = 1`);
  const mk = (p) => asAdmin(c => rpc(c, 'admin_save_vehicle', { p: JSON.stringify(p) }));
  car1 = (await mk({ name: 'Test Car A', category: 'car', seats: 7, daily_rate: 2500, sort_order: 1 })).id;
  car2 = (await mk({ name: 'Test Car B', category: 'car', seats: 5, daily_rate: 1800, sort_order: 2 })).id;
  moto = (await mk({ name: 'Test Scooter', category: 'motorcycle', seats: 2, daily_rate: 500, sort_order: 3 })).id;
});
after(async () => { await admin?.end(); });

test('starting fleet from the poster is loaded (15 units, rates left for the owner)', () => {
  assert.deepEqual(seedCount, { n: 15, p: 2, r: 15 });
});

test('vehicles without a rate can be booked; the owner sets the total later', async () => {
  const v = await asAdmin(c => rpc(c, 'admin_save_vehicle', { p: JSON.stringify({ name: 'No Rate Pickup', category: 'pickup', seats: 5, daily_rate: '' }) }));
  assert.equal(v.daily_rate, null);
  const r = await anon(c => rpc(c, 'submit_booking', booking({ p_vehicle_id: v.id, p_phone: '09170000060', p_pickup: d(120), p_return: d(122) })));
  assert.equal(r.estimated_total, null);
  const ok = await asAdmin(c => rpc(c, 'admin_approve_booking', { p_id: r.id }));
  assert.equal(ok.total_amount, null);
  const paid = await asAdmin(c => rpc(c, 'admin_update_payment', { p_id: r.id, p_payment_status: 'partial', p_amount_paid: 1000, p_total_amount: 7000 }));
  assert.equal(Number(paid.total_amount), 7000); assert.equal(Number(paid.balance), 6000);
  await asAdmin(c => rpc(c, 'admin_set_status', { p_id: r.id, p_status: 'cancelled', p_reason: 'test' }));
  await asAdmin(c => rpc(c, 'admin_remove_vehicle', { p_id: v.id }));
});

test('anonymous visitors cannot read or write tables directly', async () => {
  for (const t of ['bookings', 'customers', 'vehicles', 'admins', 'booking_events', 'notification_log', 'site_settings']) {
    const h = await hintOf(anon(c => c.query(`select * from public.${t}`)));
    assert.equal(h, '42501', `anon select ${t}`);
  }
  assert.equal(await hintOf(anon(c => c.query(`insert into public.bookings(ref) values ('x')`))), '42501');
});

test('anonymous visitors cannot call admin or service functions', async () => {
  assert.equal(await hintOf(anon(c => rpc(c, 'admin_dashboard'))), '42501');
  assert.equal(await hintOf(anon(c => rpc(c, 'admin_list_bookings'))), '42501');
  assert.equal(await hintOf(anon(c => rpc(c, 'service_pending_notifications', { p_booking: ADMIN_ID }))), '42501');
});

test('signed-in non-admin users are refused', async () => {
  assert.equal(await hintOf(asUser(c => rpc(c, 'admin_dashboard'))), 'NOT_AUTHORIZED');
  assert.equal(await hintOf(asUser(c => rpc(c, 'admin_save_vehicle', { p: '{"name":"x","seats":1,"daily_rate":1}' }))), 'NOT_AUTHORIZED');
  const rows = await asUser(c => sql(c, 'select * from public.bookings'));
  assert.equal(rows.length, 0, 'RLS hides bookings from non-admins');
});

test('public fleet and settings are readable', async () => {
  const fleet = await anon(c => rpc(c, 'get_fleet', { p_pickup: d(3), p_return: d(5) }));
  assert.equal(fleet.length, 3);
  assert.ok(fleet.every(v => v.available_for_dates === true));
  const site = await anon(c => rpc(c, 'get_site'));
  assert.equal(site.phone_primary, '0916 506 5410');
  assert.equal(site.facebook_url, 'https://www.facebook.com/profile.php?id=61574849875026');
});

test('input validation', async () => {
  const cases = [
    [{ p_full_name: 'x' }, 'INVALID_NAME'],
    [{ p_phone: '12345' }, 'INVALID_PHONE'],
    [{ p_email: 'not-an-email' }, 'INVALID_EMAIL'],
    [{ p_pickup: d(-1), p_return: d(1) }, 'INVALID_DATES'],
    [{ p_pickup: d(5), p_return: d(3) }, 'INVALID_DATES'],
    [{ p_pickup: d(1), p_return: d(70) }, 'INVALID_DATES'],
    [{ p_location: '' }, 'INVALID_LOCATION'],
    [{ p_website: 'spam' }, 'INVALID_REQUEST'],
    [{ p_vehicle_id: ADMIN_ID }, 'INVALID_VEHICLE'],
  ];
  for (const [o, code] of cases) {
    assert.equal(await hintOf(anon(c => rpc(c, 'submit_booking', booking({ p_vehicle_id: car1, ...o })))), code, JSON.stringify(o));
  }
});

test('customer submission is pending with a reference number, never confirmed', async () => {
  const r = await anon(c => rpc(c, 'submit_booking', booking({ p_vehicle_id: car1, p_phone: '+63 917 000 0001' })));
  assert.match(r.ref, /^NN-\d{6}-[A-Z2-9]{5}$/);
  assert.equal(r.status, 'pending');
  assert.equal(r.days, 2);
  assert.equal(Number(r.estimated_total), 5000);
  const [row] = await sql(admin, `select b.status, c.phone from bookings b join customers c on c.id=b.customer_id where ref=$1`, [r.ref]);
  assert.equal(row.status, 'pending');
  assert.equal(row.phone, '09170000001', 'phone normalized');
  const chk = await anon(c => rpc(c, 'check_booking', { p_ref: r.ref.toLowerCase(), p_phone: '09170000001' }));
  assert.equal(chk.status, 'pending');
  assert.equal(await hintOf(anon(c => rpc(c, 'check_booking', { p_ref: r.ref, p_phone: '09999999999' }))), 'NOT_FOUND');
});

test('approval blocks overlapping dates; pending requests do not block', async () => {
  const a = await anon(c => rpc(c, 'submit_booking', booking({ p_vehicle_id: car2, p_phone: '09170000002', p_pickup: d(10), p_return: d(12) })));
  const b = await anon(c => rpc(c, 'submit_booking', booking({ p_vehicle_id: car2, p_phone: '09170000003', p_pickup: d(12), p_return: d(14) })));
  // both pending at once is allowed
  const approved = await asAdmin(c => rpc(c, 'admin_approve_booking', { p_id: a.id }));
  assert.equal(approved.status, 'approved');
  assert.equal(Number(approved.total_amount), 3600);
  // b overlaps on day 12 (inclusive dates) -> must be refused
  assert.equal(await hintOf(asAdmin(c => rpc(c, 'admin_approve_booking', { p_id: b.id }))), 'DATE_CONFLICT');
  // customers can no longer pick car2 for overlapping dates
  assert.equal(await hintOf(anon(c => rpc(c, 'submit_booking', booking({ p_vehicle_id: car2, p_phone: '09170000004', p_pickup: d(11), p_return: d(11) })))), 'VEHICLE_UNAVAILABLE');
  const fleet = await anon(c => rpc(c, 'get_fleet', { p_pickup: d(11), p_return: d(13) }));
  assert.equal(fleet.find(v => v.id === car2).available_for_dates, false);
  assert.equal(fleet.find(v => v.id === car1).available_for_dates, true);
  // admin can approve b on another free vehicle instead
  const moved = await asAdmin(c => rpc(c, 'admin_approve_booking', { p_id: b.id, p_vehicle_id: car1 }));
  assert.equal(moved.vehicle.id, car1);
});

test('exclusion constraint blocks overlap even when functions are bypassed', async () => {
  const [{ id: cust }] = await sql(admin, `insert into customers(full_name, phone) values ('Direct','09170000099') returning id`);
  const ins = (p, r) => admin.query(`insert into bookings(ref, customer_id, vehicle_id, requested_vehicle_id, pickup_date, return_date, pickup_location, status, expires_at)
                                     values (new_booking_ref(), $1, $2, $2, $3, $4, 'x', 'approved', now())`, [cust, moto, p, r]);
  await ins(d(40), d(42));
  await assert.rejects(ins(d(42), d(43)), e => e.code === '23P01');
  await ins(d(43), d(44));
});

test('"any available vehicle" picks a free vehicle and fails when none is free', async () => {
  const r = await anon(c => rpc(c, 'submit_booking', booking({ p_any_category: 'motorcycle', p_phone: '09170000005', p_pickup: d(20), p_return: d(21) })));
  const ok = await asAdmin(c => rpc(c, 'admin_approve_booking', { p_id: r.id }));
  assert.equal(ok.vehicle.id, moto);
  assert.equal(await hintOf(anon(c => rpc(c, 'submit_booking', booking({ p_any_category: 'motorcycle', p_phone: '09170000006', p_pickup: d(21), p_return: d(21) })))), 'NO_VEHICLE_AVAILABLE');
  const anyCar = await anon(c => rpc(c, 'submit_booking', booking({ p_phone: '09170000007', p_pickup: d(21), p_return: d(21) })));
  assert.equal(anyCar.status, 'pending');
});

test('two admins approving overlapping requests at the same time: exactly one wins', async () => {
  const x = await anon(c => rpc(c, 'submit_booking', booking({ p_vehicle_id: car1, p_phone: '09170000010', p_pickup: d(30), p_return: d(32) })));
  const y = await anon(c => rpc(c, 'submit_booking', booking({ p_vehicle_id: car1, p_phone: '09170000011', p_pickup: d(31), p_return: d(33) })));
  const c1 = await as('authenticated', ADMIN_ID, null, { keepOpen: true });
  const c2 = await as('authenticated', ADMIN_ID, null, { keepOpen: true });
  await rpc(c1, 'admin_approve_booking', { p_id: x.id });         // holds the vehicle row lock
  const second = rpc(c2, 'admin_approve_booking', { p_id: y.id }).then(() => 'NO_ERROR', e => e.hint || e.code); // blocks
  await new Promise(r => setTimeout(r, 300));
  await c1.query('commit');
  assert.equal(await second, 'DATE_CONFLICT');
  await c2.query('rollback'); await c1.end(); await c2.end();
  const rows = await sql(admin, `select status from bookings where id = any($1) order by created_at`, [[x.id, y.id]]);
  assert.deepEqual(rows.map(r => r.status), ['approved', 'pending']);
});

test('reject, cancel, complete and payment tracking', async () => {
  const r = await anon(c => rpc(c, 'submit_booking', booking({ p_vehicle_id: moto, p_phone: '09170000020', p_pickup: d(50), p_return: d(51) })));
  const rej = await asAdmin(c => rpc(c, 'admin_set_status', { p_id: r.id, p_status: 'rejected', p_reason: 'Fully booked' }));
  assert.equal(rej.status, 'rejected');
  assert.equal(await hintOf(asAdmin(c => rpc(c, 'admin_approve_booking', { p_id: r.id }))), 'INVALID_STATUS');
  const s = await anon(c => rpc(c, 'submit_booking', booking({ p_vehicle_id: moto, p_phone: '09170000021', p_pickup: d(50), p_return: d(51) })));
  await asAdmin(c => rpc(c, 'admin_approve_booking', { p_id: s.id }));
  const paid = await asAdmin(c => rpc(c, 'admin_update_payment', { p_id: s.id, p_payment_status: 'partial', p_amount_paid: 200 }));
  assert.equal(paid.payment_status, 'partial'); assert.equal(Number(paid.balance), 300);
  const can = await asAdmin(c => rpc(c, 'admin_set_status', { p_id: s.id, p_status: 'cancelled', p_reason: 'Customer called' }));
  assert.equal(can.status, 'cancelled');
  // cancelled booking frees the dates
  const t = await anon(c => rpc(c, 'submit_booking', booking({ p_vehicle_id: moto, p_phone: '09170000022', p_pickup: d(50), p_return: d(51) })));
  assert.equal(t.status, 'pending');
  const detail = await asAdmin(c => rpc(c, 'admin_get_booking', { p_id: s.id }));
  assert.deepEqual(detail.events.map(e => e.event), ['submitted', 'approved', 'payment', 'cancelled']);
});

test('pending requests expire and can no longer be approved', async () => {
  const r = await anon(c => rpc(c, 'submit_booking', booking({ p_vehicle_id: car1, p_phone: '09170000030', p_pickup: d(60), p_return: d(60) })));
  const [{ expires_at }] = await sql(admin, `select expires_at from bookings where id=$1`, [r.id]);
  const hours = (new Date(expires_at) - Date.now()) / 3600e3;
  assert.ok(hours > 47.9 && hours <= 48, `48h expiry for far pickup, got ${hours}`);
  await admin.query(`update bookings set expires_at = now() - interval '1 minute' where id=$1`, [r.id]);
  assert.equal(await hintOf(asAdmin(c => rpc(c, 'admin_approve_booking', { p_id: r.id }))), 'EXPIRED');
  await asAdmin(c => rpc(c, 'admin_dashboard')); // dashboard / list views persist the expiry
  const [{ status }] = await sql(admin, `select status from bookings where id=$1`, [r.id]);
  assert.equal(status, 'expired');
  // same-day pickup still gets at least 3 hours
  const t = await anon(c => rpc(c, 'submit_booking', booking({ p_vehicle_id: car1, p_phone: '09170000031', p_pickup: d(0), p_return: d(0) })));
  const [{ expires_at: e2 }] = await sql(admin, `select expires_at from bookings where id=$1`, [t.id]);
  assert.ok((new Date(e2) - Date.now()) / 3600e3 >= 2.99);
});

test('rate limit: at most 3 pending requests per phone', async () => {
  for (let i = 0; i < 3; i++) await anon(c => rpc(c, 'submit_booking', booking({ p_vehicle_id: car1, p_phone: '09170000040', p_pickup: d(70 + i), p_return: d(70 + i) })));
  assert.equal(await hintOf(anon(c => rpc(c, 'submit_booking', booking({ p_vehicle_id: car1, p_phone: '09170000040', p_pickup: d(80), p_return: d(80) })))), 'TOO_MANY_PENDING');
});

test('vehicle availability switch and archiving', async () => {
  await asAdmin(c => rpc(c, 'admin_save_vehicle', { p: JSON.stringify({ id: car2, name: 'Test Car B', category: 'car', seats: 5, daily_rate: 1900, is_available: false }) }));
  assert.equal(await hintOf(anon(c => rpc(c, 'submit_booking', booking({ p_vehicle_id: car2, p_phone: '09170000050', p_pickup: d(90), p_return: d(90) })))), 'VEHICLE_UNAVAILABLE');
  assert.equal(await hintOf(asAdmin(c => rpc(c, 'admin_remove_vehicle', { p_id: car2 }))), 'VEHICLE_IN_USE', 'has upcoming approved booking');
  const v = await asAdmin(c => rpc(c, 'admin_save_vehicle', { p: JSON.stringify({ name: 'Temp Van', category: 'van', seats: 12, daily_rate: 4000 }) }));
  await anon(c => rpc(c, 'submit_booking', booking({ p_vehicle_id: v.id, p_phone: '09170000051', p_pickup: d(95), p_return: d(95) })));
  const res = await asAdmin(c => rpc(c, 'admin_remove_vehicle', { p_id: v.id }));
  assert.equal(res.archived, true, 'vehicle with history is archived, not deleted');
  const fleet = await anon(c => rpc(c, 'get_fleet'));
  assert.ok(!fleet.some(x => x.id === v.id));
  const fresh = await asAdmin(c => rpc(c, 'admin_save_vehicle', { p: JSON.stringify({ name: 'Unused', category: 'car', seats: 4, daily_rate: 1 }) }));
  assert.equal((await asAdmin(c => rpc(c, 'admin_remove_vehicle', { p_id: fresh.id }))).deleted, true);
});

test('storage: only admins can upload photos', async () => {
  const up = (fn) => fn(c => c.query(`insert into storage.objects(bucket_id, name) values ('vehicle-photos', 'vehicles/' || gen_random_uuid() || '.jpg')`));
  assert.equal(await hintOf(up(anon)), '42501');
  assert.equal(await hintOf(up(asUser)), '42501');
  assert.equal(await hintOf(up(asAdmin)), 'NO_ERROR');
});

test('service functions refuse callers without the service role', async () => {
  assert.equal(await hintOf(asAdmin(c => rpc(c, 'service_pending_notifications', { p_booking: ADMIN_ID }))), '42501');
  const r = await as('service_role', null, c => rpc(c, 'service_pending_notifications', { p_booking: ADMIN_ID }));
  assert.equal(r, null);
});


// ---------------------------------------------------------------------------
// Down payment (30%, GCash / bank, confirmed by the owner)
// ---------------------------------------------------------------------------
test('down payment defaults: 30% and 12 hours', () => {
  assert.deepEqual(dpDefaults, { downpayment_percent: 30, payment_deadline_hours: 12 });
});

test('down payment flow: approve -> awaiting payment (dates held) -> receipt -> confirmed', async () => {
  await asAdmin(c => rpc(c, 'admin_save_settings', { p: JSON.stringify({ business_name: 'N&N Car and Motorcycle Rental Services', downpayment_percent: 30, payment_deadline_hours: 12,
    gcash_name: 'N. Engreso', gcash_number: '0916 506 5410', bank_name: 'Sample Bank', bank_account_name: 'N. Engreso', bank_account_number: '000123' }) }));
  const site = await anon(c => rpc(c, 'get_site'));
  assert.equal(site.gcash_number, undefined, 'GCash/bank details are not shown to every visitor');
  const van = await asAdmin(c => rpc(c, 'admin_save_vehicle', { p: JSON.stringify({ name: 'DP Van', category: 'van', seats: 15, daily_rate: '' }) }));
  const r = await anon(c => rpc(c, 'submit_booking', booking({ p_vehicle_id: van.id, p_phone: '09170000070', p_pickup: d(130), p_return: d(132) })));
  assert.equal(await hintOf(asAdmin(c => rpc(c, 'admin_approve_booking', { p_id: r.id }))), 'TOTAL_REQUIRED', 'no rate and no total');
  const a = await asAdmin(c => rpc(c, 'admin_approve_booking', { p_id: r.id, p_total: 6000 }));
  assert.equal(a.status, 'awaiting_payment');
  assert.equal(Number(a.downpayment_due), 1800);
  const hrs = (new Date(a.payment_deadline) - Date.now()) / 3600e3;
  assert.ok(hrs > 11.9 && hrs <= 12, '12 hour deadline, got ' + hrs);
  // dates are held while waiting for the down payment
  assert.equal(await hintOf(anon(c => rpc(c, 'submit_booking', booking({ p_vehicle_id: van.id, p_phone: '09170000071', p_pickup: d(131), p_return: d(131) })))), 'VEHICLE_UNAVAILABLE');
  // the customer sees the amount and where to pay
  const chk = await anon(c => rpc(c, 'check_booking', { p_ref: a.ref, p_phone: '09170000070' }));
  assert.equal(chk.status, 'awaiting_payment'); assert.equal(Number(chk.downpayment_due), 1800);
  assert.equal(chk.payment.gcash_number, '0916 506 5410'); assert.equal(chk.payment.bank_account_number, '000123');
  // receipt upload: only into this booking's folder, only while waiting, max 3 files
  const put = (who, name) => hintOf(who(c => c.query(`insert into storage.objects(bucket_id, name) values ('payment-proofs', $1)`, [name])));
  assert.equal(await put(anon, `NN-000000-AAAAA/${'a'.repeat(12)}.jpg`), '42501', 'unknown booking folder refused');
  assert.equal(await put(anon, `${a.ref}/../x.jpg`), '42501', 'odd file names refused');
  const proof = `${a.ref}/abcdef123456.jpg`;
  assert.equal(await put(anon, proof), 'NO_ERROR');
  assert.equal((await anon(c => sql(c, `select * from storage.objects where bucket_id='payment-proofs'`))).length, 0, 'visitors cannot list receipts');
  assert.ok((await asAdmin(c => sql(c, `select * from storage.objects where bucket_id='payment-proofs'`))).length >= 1, 'admin can see receipts');
  await put(anon, `${a.ref}/abcdef123457.jpg`); await put(anon, `${a.ref}/abcdef123458.jpg`);
  assert.equal(await put(anon, `${a.ref}/abcdef123459.jpg`), '42501', 'at most 3 receipts per booking');
  // sending the receipt
  assert.equal(await hintOf(anon(c => rpc(c, 'submit_payment_proof', { p_ref: a.ref, p_phone: '09179999999', p_reference: '123', p_proof_path: null }))), 'NOT_FOUND');
  assert.equal(await hintOf(anon(c => rpc(c, 'submit_payment_proof', { p_ref: a.ref, p_phone: '09170000070', p_reference: null, p_proof_path: null }))), 'PROOF_REQUIRED');
  assert.equal(await hintOf(anon(c => rpc(c, 'submit_payment_proof', { p_ref: a.ref, p_phone: '09170000070', p_reference: null, p_proof_path: `${a.ref}/notuploaded1.jpg` }))), 'INVALID_PROOF');
  const sent = await anon(c => rpc(c, 'submit_payment_proof', { p_ref: a.ref, p_phone: '09170000070', p_reference: '5012345678901', p_proof_path: proof }));
  assert.ok(sent.proof_submitted_at);
  const dash = await asAdmin(c => rpc(c, 'admin_dashboard'));
  assert.ok(dash.awaiting_payment >= 1 && dash.proofs_to_check >= 1);
  // the owner confirms -> approved
  assert.equal(await hintOf(asAdmin(c => rpc(c, 'admin_confirm_payment', { p_id: r.id, p_amount: 0 }))), 'INVALID_PAYMENT');
  assert.equal(await hintOf(asAdmin(c => rpc(c, 'admin_confirm_payment', { p_id: r.id, p_amount: 500 }))), 'DOWNPAYMENT_SHORT', 'less than the full 30% is refused');
  const ok = await asAdmin(c => rpc(c, 'admin_confirm_payment', { p_id: r.id, p_amount: 1800 }));
  assert.equal(ok.status, 'approved'); assert.equal(ok.payment_status, 'partial'); assert.equal(Number(ok.balance), 4200);
  assert.equal(await hintOf(asAdmin(c => rpc(c, 'admin_confirm_payment', { p_id: r.id, p_amount: 1800 }))), 'INVALID_STATUS');
});

test('down payment not received in time: hold expires and dates are released', async () => {
  const r = await anon(c => rpc(c, 'submit_booking', booking({ p_vehicle_id: car1, p_phone: '09170000080', p_pickup: d(140), p_return: d(141) })));
  const a = await asAdmin(c => rpc(c, 'admin_approve_booking', { p_id: r.id }));
  assert.equal(a.status, 'awaiting_payment'); assert.equal(Number(a.downpayment_due), 750, '30% of 1 day x 2500');
  await admin.query(`update bookings set payment_deadline = now() - interval '1 minute' where id = $1`, [r.id]);
  assert.equal(await hintOf(asAdmin(c => rpc(c, 'admin_confirm_payment', { p_id: r.id, p_amount: 750 }))), 'EXPIRED');
  await asAdmin(c => rpc(c, 'admin_dashboard'));
  const [{ status }] = await sql(admin, `select status from bookings where id = $1`, [r.id]);
  assert.equal(status, 'expired');
  const again = await anon(c => rpc(c, 'submit_booking', booking({ p_vehicle_id: car1, p_phone: '09170000081', p_pickup: d(140), p_return: d(141) })));
  assert.equal(again.status, 'pending', 'dates are free again');
  // a waiting booking can also be cancelled by the owner
  const b2 = await asAdmin(c => rpc(c, 'admin_approve_booking', { p_id: again.id }));
  const can = await asAdmin(c => rpc(c, 'admin_set_status', { p_id: b2.id, p_status: 'cancelled', p_reason: 'Customer changed plans' }));
  assert.equal(can.status, 'cancelled');
});

test('down payment set to 0% confirms bookings directly', async () => {
  await asAdmin(c => rpc(c, 'admin_save_settings', { p: JSON.stringify({ business_name: 'N&N Car and Motorcycle Rental Services', downpayment_percent: 0 }) }));
  const r = await anon(c => rpc(c, 'submit_booking', booking({ p_vehicle_id: car1, p_phone: '09170000090', p_pickup: d(150), p_return: d(150) })));
  assert.equal((await asAdmin(c => rpc(c, 'admin_approve_booking', { p_id: r.id }))).status, 'approved');
  const st = await asAdmin(c => rpc(c, 'admin_get_settings'));
  assert.equal(st.gcash_number, '0916 506 5410', 'partial settings save keeps the payment details');
  assert.equal(await hintOf(anon(c => rpc(c, 'admin_get_settings'))), '42501');
});
