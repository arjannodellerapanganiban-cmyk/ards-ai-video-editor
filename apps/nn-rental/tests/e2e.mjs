// End-to-end test of the customer -> admin workflow in a real browser,
// against the local stack started by tests/local-up.sh.
//   node tests/e2e.mjs [--shots DIR]
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright'); // pre-installed globally, or: npm i -D playwright
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const WEB = process.env.WEB || 'http://localhost:8080';
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'owner@local.test';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'local-pass-123';
const shotsIdx = process.argv.indexOf('--shots');
const SHOTS = shotsIdx > 0 ? process.argv[shotsIdx + 1] : null;
const PHOTOS = process.env.PHOTOS ? process.env.PHOTOS.split(',') : [];
const log = (...a) => console.log('✓', ...a);
const errors = [];

const manila = (off) => { const d = new Date(Date.now() + 8 * 3600e3); d.setUTCDate(d.getUTCDate() + off); return d.toISOString().slice(0, 10); };

async function shot(page, name, full = true) { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: full }); }
function watch(page, label) {
  page.on('pageerror', e => errors.push(`${label} pageerror: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error' && !/fonts\.(googleapis|gstatic)/.test(m.text()) && !/ERR_TUNNEL|ERR_CONNECTION|net::ERR/.test(m.text()) && !/status of 40[01] \((Bad Request|Unauthorized)\)/.test(m.text())) errors.push(`${label} console: ${m.text()}`); });
}

const browser = await chromium.launch();
try {
  // ---------- admin: sign in, add vehicles ----------
  const actx = await browser.newContext({ viewport: { width: 1360, height: 900 } });
  const admin = await actx.newPage(); watch(admin, 'admin');
  await admin.goto(WEB + '/admin.html');
  await admin.fill('#loginEmail', ADMIN_EMAIL);
  await admin.fill('#loginPassword', 'wrong-password');
  await admin.click('#loginBtn');
  await admin.waitForSelector('#loginError:not([hidden])');
  assert.match(await admin.textContent('#loginError'), /Wrong email or password/);
  errors.length = 0; // the refused login logs an expected 400 in the console
  await admin.fill('#loginPassword', ADMIN_PASSWORD);
  await admin.click('#loginBtn');
  await admin.waitForSelector('#appView:not([hidden])');
  await admin.waitForSelector('#noVehicles');
  log('admin login (wrong password refused, correct password accepted)');

  async function addVehicle(v, photo) {
    await admin.click('#nav [data-view="vehicles"]');
    await admin.click('#addVehicle');
    await admin.fill('#vehicleForm [name=name]', v.name);
    await admin.fill('#vehicleForm [name=model]', v.model);
    await admin.selectOption('#vehicleForm [name=category]', v.category);
    await admin.fill('#vehicleForm [name=seats]', String(v.seats));
    await admin.selectOption('#vehicleForm [name=transmission]', v.transmission);
    await admin.fill('#vehicleForm [name=daily_rate]', String(v.rate));
    await admin.fill('#vehicleForm [name=description]', v.desc);
    if (photo) await admin.setInputFiles('#vPhoto', photo);
    await admin.click('#vSave');
    await admin.waitForSelector('#vehicleModal', { state: 'hidden' });
    await admin.waitForSelector(`.vcard h3:text-is("${v.name}")`);
  }
  // Test-only fleet (removed again at the end of the test run's database reset).
  await addVehicle({ name: 'E2E Test Van', model: 'Test 2024', category: 'van', seats: 7, transmission: 'manual', rate: 2500, desc: 'Test vehicle' }, PHOTOS[0]);
  await addVehicle({ name: 'E2E Test SUV', model: 'Test 2023', category: 'car', seats: 7, transmission: 'automatic', rate: 3000, desc: 'Test vehicle' }, PHOTOS[0]);
  await addVehicle({ name: 'E2E Test Scooter', model: 'Test 2024', category: 'motorcycle', seats: 2, transmission: 'automatic', rate: 500, desc: 'Test vehicle' }, PHOTOS[1]);
  if (PHOTOS.length) assert.equal(await admin.locator('.vcard .ph img').count(), 3, 'photos uploaded and shown');
  log('admin added 3 vehicles' + (PHOTOS.length ? ' with photo uploads' : ''));
  await shot(admin, '01-admin-vehicles', false);

  // ---------- customer: browse + book ----------
  const cctx = await browser.newContext({ viewport: { width: 1360, height: 900 } });
  const site = await cctx.newPage(); watch(site, 'site');
  await site.goto(WEB + '/');
  await site.waitForSelector('.card h3');
  assert.equal(await site.locator('.card').count(), 3);
  await shot(site, '02-site-desktop');
  const P1 = manila(5), R1 = manila(7);

  async function book(page, { vehicle, any, pickup, ret, name, phone, email, loc }) {
    if (vehicle) await page.click(`.card:has(h3:text-is("${vehicle}")) [data-book]`);
    await page.fill('#pickup', pickup); await page.dispatchEvent('#pickup', 'change');
    await page.fill('#return', ret); await page.dispatchEvent('#return', 'change');
    await page.waitForTimeout(400);
    if (any !== undefined) await page.selectOption('#vehicle', any);
    else assert.match(await page.$eval('#vehicle', s => s.options[s.selectedIndex].text), new RegExp(vehicle), 'Book button preselects the vehicle');
    await page.fill('#fullName', name); await page.fill('#phone', phone);
    if (email) await page.fill('#email', email);
    await page.fill('#location', loc);
    const t0 = Date.now();
    await page.click('#submitBtn');
    await page.waitForSelector('#success:not([hidden]), #formError:not([hidden])');
    if (await page.isVisible('#formError')) throw new Error('booking form error: ' + await page.textContent('#formError') + ' [phone=' + await page.inputValue('#phone') + ', name=' + name + ']');
    const ref = (await page.textContent('#refNo')).trim();
    return { ref, ms: Date.now() - t0 };
  }

  // validation shows a clear message
  await site.click('#submitBtn');
  assert.match(await site.textContent('#formError'), /Choose a vehicle/);
  log('form validation message shown for empty form');

  const b1 = await book(site, { vehicle: 'E2E Test SUV', pickup: P1, ret: R1, name: 'Maria Test', phone: '0917 555 0001', email: 'maria@example.test', loc: 'Pob. Mabinay' });
  assert.match(b1.ref, /^NN-\d{6}-[A-Z2-9]{5}$/);
  assert.match(await site.textContent('#success'), /Pending/);
  assert.match(await site.textContent('#summary'), /₱6,000/);
  log(`customer 1 booked SUV -> ${b1.ref} (Pending, estimate ₱6,000, server ${b1.ms} ms)`);
  await shot(site, '03-site-success', false);

  // a second customer requests the same SUV on overlapping dates (allowed while pending)
  const c2 = await (await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })).newPage(); watch(c2, 'mobile');
  await c2.goto(WEB + '/');
  await c2.waitForSelector('.card h3');
  await shot(c2, '04-site-mobile');
  const b2 = await book(c2, { vehicle: 'E2E Test SUV', pickup: manila(6), ret: manila(8), name: 'Jose Test', phone: '09175550002', loc: 'Bais City' });
  log(`customer 2 (phone layout) requested SUV on overlapping dates -> ${b2.ref} (Pending)`);
  await c2.click('#newRequest');
  const b3 = await book(c2, { any: 'any:motorcycle', pickup: manila(5), ret: manila(5), name: 'Ana Test', phone: '09175550003', loc: 'Mabinay public market' });
  log(`customer 3 chose "Any available motorcycle" -> ${b3.ref}`);

  // ---------- admin: payment details for the down payment ----------
  await admin.click('#nav [data-view="settings"]');
  await admin.waitForSelector('#settingsForm:not([aria-busy])');
  assert.equal(await admin.inputValue('#settingsForm [name=downpayment_percent]'), '30');
  assert.equal(await admin.inputValue('#settingsForm [name=payment_deadline_hours]'), '12');
  await admin.fill('#settingsForm [name=gcash_name]', 'E2E Test Name');
  await admin.fill('#settingsForm [name=gcash_number]', '0916 000 0000');
  await admin.fill('#settingsForm [name=bank_name]', 'E2E Test Bank');
  await admin.fill('#settingsForm [name=bank_account_number]', '0000-1111-2222');
  await admin.fill('#settingsForm [name=refund_policy]', 'E2E test policy text.');
  await admin.click('#settingsForm button[type=submit]');
  await admin.waitForSelector('#toast.show:has-text("Settings saved"), #settingsError:not([hidden])');
  if (await admin.isVisible('#settingsError')) throw new Error('settings error: ' + await admin.textContent('#settingsError'));
  log('down payment settings: 30% within 12 hours by default; GCash and bank details saved');

  // ---------- admin: review + approve (asks for 30% down payment) ----------
  await admin.click('#nav [data-view="dashboard"]');
  await admin.waitForSelector(`#pendingList .row:has-text("${b1.ref}")`);
  assert.equal((await admin.textContent('.stat.pending b')).trim(), '3');
  assert.equal(await admin.locator('#noVehicles').count(), 0, '"add vehicles" notice gone once vehicles exist');
  await shot(admin, '05-admin-dashboard', false);
  await admin.click(`#pendingList .row:has-text("${b1.ref}")`);
  await admin.waitForSelector('#approveBtn');
  assert.match(await admin.textContent('#dpPreview'), /₱1,800 \(30% of ₱6,000\) within 12 hours/);
  await shot(admin, '06-admin-booking', false);
  await admin.click('#approveBtn');
  await admin.waitForSelector('#drawerBody .alert:has-text("Down payment of ₱1,800 requested")');
  const notice = await admin.textContent('#drawerBody .alert');
  log('admin approved ' + b1.ref + ' — notice: "' + notice.trim().replace(/\s+/g, ' ') + '"');
  assert.match(notice, /not set up|Customer notified|failed/);
  await admin.click('#drawer [data-close]');

  // ---------- customer: sees what to pay, sends the receipt ----------
  await site.fill('#trackRef', b1.ref); await site.fill('#trackPhone', '09175550001');
  await site.click('#track button[type=submit]');
  await site.waitForSelector('#trackResult .dp');
  const dpText = await site.textContent('#trackResult');
  assert.match(dpText, /down payment needed/); assert.match(dpText, /₱1,800/); assert.match(dpText, /0916 000 0000/); assert.match(dpText, /0000-1111-2222/);
  await shot(site, '07a-customer-pay', false);
  await site.fill('#proofRef', '5012345678901');
  if (PHOTOS.length) await site.setInputFiles('#proofFile', PHOTOS[0]);
  await site.click('#proofBtn');
  await site.waitForSelector('#trackResult .dp-sent, #proofErr:not([hidden])');
  if (await site.isVisible('#proofErr')) throw new Error('receipt error: ' + await site.textContent('#proofErr'));
  log('customer sees ₱1,800 down payment + GCash/bank details and sends the receipt' + (PHOTOS.length ? ' (screenshot + reference no.)' : ''));

  // ---------- admin: checks receipt, confirms ----------
  await admin.click('#nav [data-view="dashboard"]');
  await admin.waitForSelector(`#pendingList .row:has-text("${b1.ref}") .ok-chip`);
  await admin.click(`#pendingList .row:has-text("${b1.ref}")`);
  await admin.waitForSelector('#confirmPayBtn');
  assert.match(await admin.textContent('#drawerBody'), /5012345678901/);
  if (PHOTOS.length) { await admin.click('#viewProof'); await admin.waitForSelector('#proofImg img'); await admin.waitForFunction(() => document.querySelector('#proofImg img').naturalWidth > 0); }
  await shot(admin, '06b-admin-receipt', false);
  await admin.click('#confirmPayBtn');
  await admin.waitForSelector('#drawerBody .alert:has-text("Down payment recorded")');
  assert.match(await admin.textContent('#drawerBody'), /Balance: ₱4,200/);
  log('admin viewed the receipt' + (PHOTOS.length ? ' image' : '') + ' and confirmed ₱1,800; booking confirmed, balance ₱4,200');
  await admin.click('#drawer [data-close]');

  // b2 now clashes with the confirmed booking: requested SUV must be disabled
  await admin.click('#nav [data-view="bookings"]');
  await admin.click('#statusTabs [data-s="pending"]');
  await admin.click(`#bookingList .row:has-text("${b2.ref}")`);
  await admin.waitForSelector('#drawerBody .alert.bad:has-text("already has a booking")');
  const suvOpt = admin.locator('#assignVehicle option', { hasText: 'E2E Test SUV' });
  assert.equal(await suvOpt.getAttribute('disabled'), '', 'SUV option disabled because of the clash');
  const chosen = await admin.$eval('#assignVehicle', s => s.options[s.selectedIndex].text);
  assert.match(chosen, /E2E Test Van/);
  await admin.click('#approveBtn');
  await admin.waitForSelector('#drawerBody .alert:has-text("Down payment of ₱1,500 requested")');
  assert.match(await admin.textContent('#drawerBody'), /asked for E2E Test SUV/);
  log(`clash detected for ${b2.ref}; admin approved it on the free van instead (₱1,500 down payment requested)`);
  // customer paid the down payment in person: owner confirms without a receipt
  await admin.fill('#dpAmount', '1500');
  await admin.click('#confirmPayBtn');
  await admin.waitForSelector('#drawerBody .alert:has-text("Down payment recorded")');
  await admin.fill('#payAmount', '2000');
  await admin.click('#paySave');
  await admin.waitForSelector('#drawerBody .alert:has-text("Payment saved")');
  assert.match(await admin.textContent('#drawerBody'), /Balance: ₱3,000/);
  log('payment recorded: ₱2,000 paid, balance ₱3,000 (van ₱2,500 × 2 days)');
  await admin.click('#drawer [data-close]');

  // reject b3
  await admin.click(`#bookingList .row:has-text("${b3.ref}")`);
  await admin.waitForSelector('#rejectBtn');
  await admin.click('#rejectBtn');
  await admin.fill('#cReason', 'Scooter is being serviced that day');
  await admin.click('#cOk');
  await admin.waitForSelector('#drawerBody .alert:has-text("Request rejected")');
  log(`admin rejected ${b3.ref} with a reason`);
  await admin.click('#drawer [data-close]');

  // ---------- customer: availability now blocks the SUV ----------
  await site.click('#newRequest');
  await site.fill('#pickup', manila(6)); await site.dispatchEvent('#pickup', 'change');
  await site.fill('#return', manila(6)); await site.dispatchEvent('#return', 'change');
  await site.waitForSelector('.card:has(h3:text-is("E2E Test SUV")) .badge.busy');
  const opt = site.locator('#vehicle option', { hasText: 'E2E Test SUV' });
  assert.match(await opt.textContent(), /booked on these dates/);
  assert.equal(await opt.getAttribute('disabled'), '');
  log('customer can no longer pick the SUV for the approved dates (card + dropdown show "booked")');

  // status check
  await site.fill('#trackRef', b1.ref); await site.fill('#trackPhone', '09175550001');
  await site.click('#track button[type=submit]');
  await site.waitForSelector('#trackResult .box');
  assert.match(await site.textContent('#trackResult'), /Confirmed/);
  await site.fill('#trackPhone', '09170000000');
  await site.click('#track button[type=submit]');
  await site.waitForSelector('#trackResult .err');
  log('customer status check: confirmed with the right phone, refused with the wrong phone');

  // ---------- admin: calendar, customers, availability switch, settings ----------
  await admin.click('#nav [data-view="calendar"]');
  await admin.waitForSelector('.cal .bar.approved');
  assert.equal(await admin.locator('.cal .bar.approved').count(), 2);
  await shot(admin, '07-admin-calendar', false);
  log('calendar shows the 2 approved bookings');

  await admin.click('#nav [data-view="customers"]');
  await admin.waitForSelector('#customerList .row:has-text("Maria Test")');
  log('customer list shows customers');

  await admin.click('#nav [data-view="vehicles"]');
  await admin.click('.vcard:has(h3:text-is("E2E Test Scooter")) [data-toggle]');
  await site.reload(); await site.waitForSelector('.card h3');
  await site.waitForSelector('.card:has(h3:text-is("E2E Test Scooter")) .badge.off');
  log('vehicle switched off in admin shows "Not available" on the website');

  await admin.click('#nav [data-view="settings"]');
  await admin.waitForSelector('#settingsForm:not([aria-busy])');
  await admin.fill('#settingsForm [name=facebook_url]', 'https://www.facebook.com/e2e-test-page');
  await admin.click('#settingsForm button[type=submit]');
  await admin.waitForSelector('#toast.show:has-text("Settings saved"), #settingsError:not([hidden])');
  if (await admin.isVisible('#settingsError')) throw new Error('settings error: ' + await admin.textContent('#settingsError'));
  await site.reload(); await site.waitForSelector('.card h3');
  await site.waitForFunction(() => document.querySelector('#fbLink').href === 'https://www.facebook.com/e2e-test-page', null, { timeout: 5000 });
  log('settings change (Facebook link) appears on the website');

  // cancel frees dates
  await admin.click('#nav [data-view="bookings"]');
  await admin.click('#statusTabs [data-s="approved"]');
  await admin.click(`#bookingList .row:has-text("${b1.ref}")`);
  await admin.click('#cancelBtn');
  await admin.click('#cOk');
  await admin.waitForSelector('#drawerBody .alert:has-text("Booking cancelled")');
  await site.click('#newRequest').catch(() => {});
  await site.fill('#pickup', manila(6)); await site.dispatchEvent('#pickup', 'change');
  await site.fill('#return', manila(6)); await site.dispatchEvent('#return', 'change');
  await site.waitForSelector('.card:has(h3:text-is("E2E Test SUV")) .badge:not(.busy):not(.off)');
  log('cancelling the approved booking makes the SUV available again');

  // logout
  await admin.click('#drawer [data-close]');
  await admin.click('#logoutBtn');
  await admin.waitForSelector('#authView:not([hidden])');
  log('admin sign out');

  // non-admin direct API access is refused (anon key only)
  const res = await site.evaluate(async () => (await window.App.sb.rpc('admin_list_bookings', {})).error?.code);
  assert.equal(res, '42501');
  log('website visitors cannot call admin functions (permission denied)');

  // mobile admin screenshot
  const m = await (await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })).newPage(); watch(m, 'admin-mobile');
  await m.goto(WEB + '/admin.html');
  await m.fill('#loginEmail', ADMIN_EMAIL); await m.fill('#loginPassword', ADMIN_PASSWORD); await m.click('#loginBtn');
  await m.waitForSelector('.stat');
  await shot(m, '08-admin-mobile', false);
  const sw = await m.evaluate(() => document.documentElement.scrollWidth);
  assert.ok(sw <= 390, 'admin has no horizontal scroll on phones, got ' + sw);
  const sw2 = await c2.evaluate(() => document.documentElement.scrollWidth);
  assert.ok(sw2 <= 390, 'site has no horizontal scroll on phones, got ' + sw2);
  log('no horizontal scrolling on phone width (site and admin)');

  assert.deepEqual(errors, [], 'no browser errors');
  log('no JavaScript errors in any page');
  console.log('\nE2E PASSED');
} catch (e) {
  console.error('\nE2E FAILED:', e.message);
  if (errors.length) console.error(errors.join('\n'));
  process.exitCode = 1;
} finally { await browser.close(); }
