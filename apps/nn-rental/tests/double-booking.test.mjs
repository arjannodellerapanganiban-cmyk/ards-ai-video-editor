// Double-booking audit. Runs every migration on a fresh LOCAL database (never the live project)
// and checks the Mirage scenario plus overlaps, same-day bookings, holds, releases and races.
//   PGHOST=/tmp PGPORT=54329 PGUSER=postgres node --test tests/double-booking.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const DB = 'nn_dbaudit';
const base = { host: process.env.PGHOST || '/tmp', port: +(process.env.PGPORT || 54329), user: process.env.PGUSER || 'postgres' };
const ADMIN = '11111111-1111-1111-1111-111111111111';
let su; // superuser pool

async function as(role, sub, fn, keepOpen) {
  const c = new pg.Client({ ...base, database: DB }); await c.connect();
  await c.query('begin');
  await c.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(sub ? { role, sub } : { role })]);
  await c.query(`set local role ${role}`);
  if (keepOpen) return c;
  try { const r = await fn(c); await c.query('commit'); return r; }
  catch (e) { await c.query('rollback').catch(() => {}); throw e; }
  finally { await c.end(); }
}
const anon = fn => as('anon', null, fn);
const owner = fn => as('authenticated', ADMIN, fn);
const call = async (c, fn, args = {}) => {
  const k = Object.keys(args);
  return (await c.query(`select public.${fn}(${k.map((x, i) => `${x} => $${i + 1}`).join(', ')}) as r`, k.map(x => args[x]))).rows[0].r;
};
const code = async p => { try { await p; return 'OK'; } catch (e) { return e.hint || e.code; } };
const errOf = async p => { try { await p; return null; } catch (e) { return e; } };

// Dates in the scenario: Nov 20-22 of next year (always in the future, inside the 365-day window).
const nowM = new Date(Date.now() + 8 * 3600e3);                       // Manila "today"
const Y = nowM.getUTCFullYear() + (nowM < new Date(Date.UTC(nowM.getUTCFullYear(), 10, 18)) ? 0 : 1); // tests use Nov 17-25
const D = day => `${Y}-11-${String(day).padStart(2, '0')}`;
let phoneN = 0;
const nextPhone = () => '0917' + String(1000000 + ++phoneN).slice(-7);
const req = (vehicle, p, r, extra = {}) => anon(c => call(c, 'submit_booking', {
  p_full_name: 'Customer ' + phoneN, p_phone: nextPhone(), p_email: null, p_vehicle_id: vehicle, p_any_category: null,
  p_pickup: p, p_return: r, p_location: 'Mabinay', p_message: null, ...extra }));
const approve = (id, vehicle = null) => owner(c => call(c, 'admin_approve_booking', { p_id: id, p_vehicle_id: vehicle }));
const confirm = id => owner(c => call(c, 'admin_confirm_payment', { p_id: id, p_amount: 100000 }));
const status = async id => (await su.query('select status from bookings where id=$1', [id])).rows[0].status;

let mirage, vios, scooter;
before(async () => {
  const sys = new pg.Client({ ...base, database: 'postgres' }); await sys.connect();
  await sys.query(`drop database if exists ${DB} with (force)`); await sys.query(`create database ${DB}`); await sys.end();
  su = new pg.Pool({ ...base, database: DB, max: 20 });
  for (const f of ['tests/sql/00_supabase_stubs.sql', ...fs.readdirSync(path.join(root, 'supabase/migrations')).sort().map(f => 'supabase/migrations/' + f)])
    await su.query(fs.readFileSync(path.join(root, f), 'utf8'));
  await su.query(`insert into auth.users(id,email) values ($1,'owner@audit.test')`, [ADMIN]);
  await su.query(`insert into admins(user_id) values ($1)`, [ADMIN]);
  await su.query(`delete from vehicles`);
  const mk = p => owner(c => call(c, 'admin_save_vehicle', { p: JSON.stringify(p) }));
  mirage = (await mk({ name: 'Mitsubishi Mirage G4', category: 'car', seats: 5, daily_rate: 1500, sort_order: 1 })).id;
  vios = (await mk({ name: 'Toyota Vios', category: 'car', seats: 5, daily_rate: 1800, sort_order: 2 })).id;
  scooter = (await mk({ name: 'Honda Beat', category: 'motorcycle', seats: 2, daily_rate: 500, sort_order: 3 })).id;
});
after(async () => { await su?.end(); });
const reset = () => su.query(`delete from booking_events; delete from notification_log; delete from bookings; delete from customers;`);

// ---------------------------------------------------------------------------
test('SCENARIO: A and B both request the Mirage for Nov 20-22', async () => {
  await reset();
  const a = await req(mirage, D(20), D(22));
  assert.equal(a.status, 'pending', 'A is accepted as a request');
  // Policy: a plain request does not hold the car, so B may also send a request ...
  const b = await req(mirage, D(20), D(22));
  assert.equal(b.status, 'pending', 'B is accepted as a request too (no hold yet)');
  // ... but only one can ever be approved.
  const ha = await approve(a.id);
  assert.equal(ha.status, 'awaiting_payment', 'A approved -> dates held while waiting for the down payment');
  assert.equal(await code(approve(b.id)), 'DATE_CONFLICT', 'B cannot be approved while A holds the dates');
  await confirm(a.id);
  assert.equal(await status(a.id), 'approved');
  assert.equal(await code(approve(b.id)), 'DATE_CONFLICT', 'B still cannot be approved after A is confirmed');
  const c = await errOf(req(mirage, D(20), D(22)));
  assert.equal(c?.hint, 'VEHICLE_UNAVAILABLE', 'a new request for the held dates is refused at submission');
  assert.match(c.message, /already booked|unavailable/i, 'clear message for the customer');
});

test('pending requests are shown to the owner as competing', async () => {
  await reset();
  const a = await req(mirage, D(20), D(22));
  const b = await req(mirage, D(21), D(23));
  const detail = await owner(c => call(c, 'admin_get_booking', { p_id: b.id }));
  assert.ok(detail.competing_requests?.some(x => x.ref === a.ref), 'owner sees that another pending request wants the same car and dates');
});

test('customer gets other available vehicles suggested for the same dates', async () => {
  await reset();
  const a = await req(mirage, D(20), D(22)); await approve(a.id);
  const fleet = await anon(c => call(c, 'get_fleet', { p_pickup: D(20), p_return: D(22) }));
  assert.equal(fleet.find(v => v.id === mirage).available_for_dates, false);
  assert.equal(fleet.find(v => v.id === vios).available_for_dates, true);
  const e = await errOf(req(mirage, D(20), D(22)));
  assert.deepEqual((JSON.parse(e.detail || '{}').alternatives || []).map(x => x.name), ['Toyota Vios'], 'error carries same-category alternatives');
});

test('every kind of overlap is blocked; touching-but-separate dates are allowed', async () => {
  await reset();
  const a = await req(mirage, D(20), D(22)); await approve(a.id); await confirm(a.id);
  const cases = [[18, 20, 'VEHICLE_UNAVAILABLE'], [22, 24, 'VEHICLE_UNAVAILABLE'], [21, 21, 'VEHICLE_UNAVAILABLE'],
    [18, 25, 'VEHICLE_UNAVAILABLE'], [20, 22, 'VEHICLE_UNAVAILABLE'], [23, 24, 'OK'], [17, 19, 'OK']];
  for (const [p, r, want] of cases) assert.equal(await code(req(mirage, D(p), D(r))), want, `Nov ${p}-${r}`);
});

test('same-day rental: one-day bookings and back-to-back days', async () => {
  await reset();
  const a = await req(mirage, D(20), D(20)); await approve(a.id); await confirm(a.id);
  assert.equal(await code(req(mirage, D(20), D(20))), 'VEHICLE_UNAVAILABLE', 'second one-day booking on the same day is blocked');
  assert.equal(await code(req(mirage, D(21), D(21))), 'OK', 'next day is free');
  // Policy (documented): dates are inclusive, so a car returned on the 22nd cannot be picked up by someone else on the 22nd.
});

test('different vehicles on the same dates are independent', async () => {
  await reset();
  const a = await req(mirage, D(20), D(22)); await approve(a.id);
  const b = await req(vios, D(20), D(22));
  assert.equal((await approve(b.id)).status, 'awaiting_payment');
});

test('cancel, reject and expiry release the dates', async () => {
  await reset();
  const a = await req(mirage, D(20), D(22)); await approve(a.id);
  await owner(c => call(c, 'admin_set_status', { p_id: a.id, p_status: 'cancelled', p_reason: 'audit' }));
  const b = await req(mirage, D(20), D(22));
  assert.equal((await approve(b.id)).status, 'awaiting_payment', 'cancelled hold released');
  await owner(c => call(c, 'admin_set_status', { p_id: b.id, p_status: 'cancelled', p_reason: 'audit' }));
  const c1 = await req(mirage, D(20), D(22));
  await owner(c => call(c, 'admin_set_status', { p_id: c1.id, p_status: 'rejected', p_reason: 'audit' }));
  const c2 = await req(mirage, D(20), D(22));
  assert.equal((await approve(c2.id)).status, 'awaiting_payment', 'rejected request never held anything');
  // expiry of the down payment hold
  await su.query(`update bookings set payment_deadline = now() - interval '1 minute' where id = $1`, [c2.id]);
  const fleet = await anon(c => call(c, 'get_fleet', { p_pickup: D(20), p_return: D(22) }));
  assert.equal(fleet.find(v => v.id === mirage).available_for_dates, true, 'an expired hold shows the car as free immediately, even before the 15-minute cleanup job');
  const c3 = await req(mirage, D(20), D(22));
  assert.equal((await approve(c3.id)).status, 'awaiting_payment', 'expired hold released');
});

test('RACE: 10 overlapping requests approved at the same moment -> exactly one hold', async () => {
  await reset();
  const reqs = [];
  for (let i = 0; i < 10; i++) reqs.push(await req(mirage, D(20 + (i % 3)), D(22)));
  const results = await Promise.all(reqs.map(r => code(approve(r.id))));
  assert.equal(results.filter(x => x === 'OK').length, 1, results.join(','));
  assert.ok(results.every(x => x === 'OK' || x === 'DATE_CONFLICT'), results.join(','));
  const held = (await su.query(`select count(*)::int n from bookings where vehicle_id=$1 and status in ('awaiting_payment','approved')`, [mirage])).rows[0].n;
  assert.equal(held, 1);
});

test('RACE: 10 customers submit at the same moment -> all are requests, none confirmed', async () => {
  await reset();
  const out = await Promise.all(Array.from({ length: 10 }, () => req(mirage, D(20), D(22)).then(r => r.status, e => e.hint)));
  assert.ok(out.every(s => s === 'pending'), out.join(','));
  assert.equal((await su.query(`select count(*)::int n from bookings where status <> 'pending'`)).rows[0].n, 0);
});

test('RACE: a customer submits while the owner approves an overlapping request', async () => {
  await reset();
  const a = await req(mirage, D(20), D(22));
  const [ap, sub] = await Promise.all([code(approve(a.id)), req(mirage, D(21), D(21)).then(r => r.status, e => e.hint)]);
  assert.equal(ap, 'OK');
  assert.ok(['pending', 'VEHICLE_UNAVAILABLE'].includes(sub), sub);
  const held = (await su.query(`select count(*)::int n from bookings where vehicle_id=$1 and status in ('awaiting_payment','approved')`, [mirage])).rows[0].n;
  assert.equal(held, 1, 'never two holds');
});

test('RACE: two "any available car" requests approved at once with two free cars -> both get a car', async () => {
  await reset();
  const x = await req(null, D(20), D(22), { p_any_category: 'car' });
  const y = await req(null, D(20), D(22), { p_any_category: 'car' });
  const r = await Promise.all([approve(x.id), approve(y.id)].map(p => p.then(v => v.vehicle.name, e => e.hint)));
  assert.deepEqual(r.sort(), ['Mitsubishi Mirage G4', 'Toyota Vios'], r.join(','));
});

test('DATABASE GUARD: even a direct table write by an admin cannot create an overlap', async () => {
  await reset();
  const a = await req(mirage, D(20), D(22));
  const b = await req(mirage, D(21), D(23));       // both are plain requests first
  await approve(a.id);                              // A holds the dates
  const viaTable = await errOf(owner(c => c.query(`update public.bookings set status='approved', vehicle_id=$1 where id=$2`, [mirage, b.id])));
  assert.equal(viaTable?.code, '23P01', 'exclusion constraint stops it');
  const viaSuper = await errOf(su.query(`update bookings set status='approved' where id=$1`, [b.id]));
  assert.equal(viaSuper?.code, '23P01', 'even the database superuser is stopped');
});

test('owner cannot approve a request whose pick-up date has already passed', async () => {
  await reset();
  const a = await req(mirage, D(20), D(22));
  await su.query(`update bookings set pickup_date = current_date - 2, return_date = current_date - 1, expires_at = now() + interval '1 hour' where id=$1`, [a.id]);
  assert.equal(await code(approve(a.id)), 'PAST_DATES');
});
