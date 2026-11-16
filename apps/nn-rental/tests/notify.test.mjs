// Tests the notify Edge Function logic against the local stack, with a local
// FAKE email/SMS provider that only records requests (no real messages are sent).
// This checks message routing, logging and "send once" behaviour, not delivery
// through the real Resend or Semaphore services.
import http from 'node:http';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const API = 'http://localhost:54321';
const log = fs.readFileSync(new URL('./.data/server.log', import.meta.url), 'utf8');
const SERVICE = log.match(/SERVICE_KEY=(\S+)/)[1];
const { ANON_KEY } = await import('./local-supabase/server.mjs');
const calls = [];
const fake = http.createServer((req, res) => { let b = ''; req.on('data', d => b += d); req.on('end', () => { calls.push({ url: req.url, body: b }); res.writeHead(200, { 'content-type': 'application/json' }); res.end(req.url.includes('sms') ? '[{"message_id":1}]' : '{"id":"fake"}'); }); }).listen(54399);
const fn = spawn(process.env.DENO || 'deno', ['run', '--allow-net', '--allow-env', 'supabase/functions/notify/index.ts'], {
  env: { ...process.env, PORT: '8001', SUPABASE_URL: API, SUPABASE_SERVICE_ROLE_KEY: SERVICE, RESEND_API_KEY: 'fake', NOTIFY_FROM_EMAIL: 'N&N <bookings@example.test>',
    ADMIN_NOTIFY_EMAIL: 'owner@example.test', SEMAPHORE_API_KEY: 'fake', ADMIN_NOTIFY_PHONE: '09165065410',
    RESEND_API_URL: 'http://127.0.0.1:54399/email', SEMAPHORE_API_URL: 'http://127.0.0.1:54399/sms' }, stdio: 'ignore' });
await new Promise(r => setTimeout(r, 2500));
const post = (path, body, key = ANON_KEY) => fetch(API + path, { method: 'POST', headers: { apikey: ANON_KEY, authorization: 'Bearer ' + key, 'content-type': 'application/json' }, body: JSON.stringify(body) }).then(r => r.json());
const callFn = id => fetch('http://127.0.0.1:8001', { method: 'POST', body: JSON.stringify({ booking_id: id }) }).then(r => r.json());
try {
  const d = n => { const x = new Date(Date.now() + 8 * 3600e3); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const login = await fetch(API + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { apikey: ANON_KEY, 'content-type': 'application/json' }, body: JSON.stringify({ email: process.env.ADMIN_EMAIL || 'owner@local.test', password: process.env.ADMIN_PASSWORD || 'local-pass-123' }) }).then(r => r.json());
  const car = await post('/rest/v1/rpc/admin_save_vehicle', { p: { name: 'Notify Test Car', category: 'car', seats: 5, daily_rate: 1500 } }, login.access_token);
  const b = await post('/rest/v1/rpc/submit_booking', { p_full_name: 'Notify Test', p_phone: '09175559999', p_email: 'cust@example.test', p_vehicle_id: null, p_any_category: null, p_pickup: d(100), p_return: d(101), p_location: 'Mabinay', p_message: null });
  assert.ok(b.id, JSON.stringify(b));
  let r = await callFn(b.id);
  assert.deepEqual(r.sent.sort(), ['submitted|email|admin', 'submitted|sms|admin']);
  assert.equal(calls.length, 2);
  assert.match(calls.find(c => c.url === '/email').body, /New booking request/);
  r = await callFn(b.id);
  assert.equal(r.sent.length, 0, 'second call sends nothing');
  assert.equal(calls.length, 2);
  console.log('✓ new request: owner gets 1 email + 1 SMS; calling again sends nothing (no duplicates)');
  console.log('✓ calling with a booking id cannot trigger customer messages before a decision');
  const dec = t => decodeURIComponent(t.replace(/\+/g, ' '));
  await post('/rest/v1/rpc/admin_save_settings', { p: { business_name: 'N&N Car and Motorcycle Rental Services', gcash_name: 'Test Name', gcash_number: '09160000000' } }, login.access_token);
  const ok = await post('/rest/v1/rpc/admin_approve_booking', { p_id: b.id, p_vehicle_id: car.id }, login.access_token);
  assert.equal(ok.status, 'awaiting_payment', JSON.stringify(ok));
  r = await callFn(b.id);
  assert.deepEqual(r.sent.sort(), ['awaiting_payment|email|customer', 'awaiting_payment|sms|customer']);
  let sms = calls.filter(c => c.url === '/sms').pop();
  assert.match(dec(sms.body), /APPROVED\. Pay ₱450 down payment/); assert.match(dec(sms.body), /GCash: 09160000000/);
  assert.match(sms.body, /number=09175559999/);
  console.log('✓ after approval: customer gets email + SMS with the ₱450 down payment (30% of ₱1,500) and the GCash number');
  const proofRes = await post('/rest/v1/rpc/submit_payment_proof', { p_ref: ok.ref, p_phone: '09175559999', p_reference: '5012345', p_proof_path: null });
  assert.equal(proofRes.id, b.id);
  r = await callFn(b.id);
  assert.deepEqual(r.sent.sort(), ['payment_proof|email|admin', 'payment_proof|sms|admin']);
  assert.match(dec(calls.filter(c => c.url === '/sms').pop().body), /sent a payment receipt.*ref 5012345/);
  console.log('✓ customer sends a receipt: owner gets email + SMS');
  const conf = await post('/rest/v1/rpc/admin_confirm_payment', { p_id: b.id, p_amount: 450 }, login.access_token);
  assert.equal(conf.status, 'approved', JSON.stringify(conf));
  r = await callFn(b.id);
  assert.deepEqual(r.sent.sort(), ['approved|email|customer', 'approved|sms|customer']);
  sms = calls.filter(c => c.url === '/sms').pop();
  assert.match(dec(sms.body), /CONFIRMED/);
  r = await callFn(b.id);
  assert.equal(r.sent.length, 0);
  console.log('✓ owner confirms the down payment: customer gets CONFIRMED by email + SMS, each sent once');
  const detail = await post('/rest/v1/rpc/admin_get_booking', { p_id: b.id }, login.access_token);
  assert.equal(detail.notifications.filter(n => n.status === 'sent').length, 8);
  console.log('✓ all 8 sends are recorded in the booking\'s notification log');
  console.log('NOTIFY TEST PASSED (fake provider)');
} catch (e) { console.error('NOTIFY TEST FAILED', e); process.exitCode = 1; }
finally { fn.kill(); fake.close(); }
