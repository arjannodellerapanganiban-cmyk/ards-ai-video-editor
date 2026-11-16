// Read-only checks against the real Supabase project (no bookings are created).
//   node tests/check-live.mjs
// Reads the project URL and public key from public/js/config.js.
import fs from 'node:fs';

const cfgText = fs.readFileSync(new URL('../public/js/config.js', import.meta.url), 'utf8');
const URL_ = cfgText.match(/supabaseUrl:\s*'([^']+)'/)[1];
const KEY = cfgText.match(/supabaseAnonKey:\s*'([^']+)'/)[1];
const headers = { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' };
let failures = 0;
const ok = (cond, label, extra = '') => { console.log(`${cond ? '✓' : '✗'} ${label}${extra ? ' — ' + extra : ''}`); if (!cond) failures++; };
const rpc = async (fn, body = {}) => { const r = await fetch(`${URL_}/rest/v1/rpc/${fn}`, { method: 'POST', headers, body: JSON.stringify(body) }); const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { status: r.status, body: j }; };
const get = async (path) => { const r = await fetch(`${URL_}${path}`, { headers }); return { status: r.status, body: await r.text() }; };
const later = n => { const d = new Date(Date.now() + 8 * 3600e3); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

const site = await rpc('get_site');
ok(site.status === 200 && site.body.business_name, 'Business details load', `${site.body.business_name} · ${site.body.phone_primary} / ${site.body.phone_secondary}`);
ok(site.body.facebook_url === 'https://www.facebook.com/profile.php?id=61574849875026', 'Facebook link is set');

ok(site.body.downpayment_percent === 30 && site.body.payment_deadline_hours === 12, 'Down payment update applied (30% within 12 hours)',
   site.body.downpayment_percent === undefined ? 'not yet: run supabase/update-down-payment.sql' : `${site.body.downpayment_percent}% / ${site.body.payment_deadline_hours} h`);
ok(site.body.gcash_number === undefined && site.body.bank_account_number === undefined, 'GCash/bank details are not exposed to every visitor');

const fleet = await rpc('get_fleet');
ok(fleet.status === 200 && fleet.body.length === 15, 'Fleet loads (15 vehicles)', `${fleet.body.length} found; rates set on ${fleet.body.filter(v => v.daily_rate != null).length}`);
ok(fleet.body.every(v => v.photo_path?.startsWith('assets/fleet/')), 'Each vehicle has its bundled photo');

const dated = await rpc('get_fleet', { p_pickup: later(5), p_return: later(7) });
ok(dated.status === 200 && dated.body.every(v => 'available_for_dates' in v), 'Availability check for dates works');

for (const t of ['bookings', 'customers', 'admins', 'booking_events', 'notification_log', 'vehicles', 'site_settings']) {
  const r = await get(`/rest/v1/${t}?select=*&limit=1`);
  ok(r.status === 401 || r.status === 403 || r.status === 404 || r.body === '[]', `Visitors cannot read the "${t}" table directly`, `HTTP ${r.status}`);
}
const adm = await rpc('admin_list_bookings');
ok(adm.status === 401 || adm.status === 403 || adm.status === 404, 'Visitors cannot call admin functions', `HTTP ${adm.status}`);
const svc = await rpc('service_pending_notifications', { p_booking: '00000000-0000-0000-0000-000000000000' });
ok(svc.status === 401 || svc.status === 403 || svc.status === 404, 'Visitors cannot call notification service functions', `HTTP ${svc.status}`);

const bad = await rpc('submit_booking', { p_full_name: 'Check Only', p_phone: '123', p_email: null, p_vehicle_id: null, p_any_category: null, p_pickup: later(5), p_return: later(6), p_location: 'Mabinay', p_message: null });
ok(bad.status === 400 && bad.body.hint === 'INVALID_PHONE', 'Booking form validation runs on the server (bad phone refused, nothing saved)', bad.body.message);

const chk = await rpc('check_booking', { p_ref: 'NN-000000-AAAAA', p_phone: '09170000000' });
ok(chk.status === 400 && chk.body.hint === 'NOT_FOUND', 'Booking status lookup works', chk.body.message);

const su = await fetch(`${URL_}/auth/v1/signup`, { method: 'POST', headers, body: JSON.stringify({ email: 'signup-test@example.invalid', password: 'SomethingLong-123!' }) });
const suBody = await su.text();
ok(su.status >= 400 && /signup|disabled|not allowed/i.test(suBody), 'Public sign-up is turned off', `HTTP ${su.status}: ${suBody.slice(0, 90)}`);

const bucket = await fetch(`${URL_}/storage/v1/object/public/vehicle-photos/does-not-exist.webp`);
ok(bucket.status === 400 || bucket.status === 404, 'Photo storage folder is reachable (public read)', `HTTP ${bucket.status}`);
const up = await fetch(`${URL_}/storage/v1/object/vehicle-photos/check/visitor-upload.txt`, { method: 'POST', headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'image/png' }, body: 'x' });
ok(up.status >= 400, 'Visitors cannot upload photos', `HTTP ${up.status}`);

console.log(failures ? `\n${failures} CHECK(S) FAILED` : '\nALL LIVE CHECKS PASSED');
process.exitCode = failures ? 1 : 0;
