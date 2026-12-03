// Size chart monitor tests. Uses fixed HTML snippets; no network access.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

process.env.DB_PATH = ':memory:';
process.env.NO_LISTEN = 'true';
const { default: app } = await import('../index.js');
const { db } = await import('../db.js');
const { extractCharts } = await import('../sizecharts.js');
const { categorize, normSize, evaluate } = await import('../../shared/sizecharts.js');

let server, base;
before(() => new Promise((r) => { server = app.listen(0, () => { base = `http://localhost:${server.address().port}`; r(); }); }));
after(() => server.close());
async function login(username) {
  const res = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username, password: 'demo1234' }) });
  const cookie = res.headers.get('set-cookie').split(';')[0];
  return async (method, path, body) => {
    const r = await fetch(base + path, { method, headers: { cookie, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, body: await r.json().catch(() => null) };
  };
}

const THEME = `<dialog class="mv-sc__dialog"><h2>Guide des tailles – Robes Femme</h2><table>
<tr><th>Taille</th><th>Tour de poitrine (cm)</th><th>Tour de taille (cm)</th><th>Tour de hanches (cm)</th></tr>
<tr><td>S</td><td>84 – 87</td><td>65 – 67</td><td>90 – 93</td></tr>
<tr><td>M</td><td>88 – 91</td><td>68 – 71</td><td>94 – 97</td></tr></table></dialog>`;
const APP = `<script>sizeChartsRelentless.metafield.charts = [{"title":"Dresses","values":[["Size","Chest","Waist","Hip"],["S","84","70","90"],["M","92","76","96"]]},{"title":"Tops","values":[["Size","Chest"]]}];
</script>`;

test('parses theme and app charts from product HTML', () => {
  const { charts, notes } = extractCharts(THEME + APP);
  assert.equal(charts.length, 2);
  assert.deepEqual(charts[0].measures, ['chest', 'waist', 'hips']);
  assert.deepEqual(charts[0].rows[0].chest, [84, 87]);
  assert.equal(charts[1].source, 'app');
  assert.match(notes[0], /2 charts configured/);
});

test('categorises by tag codes and normalises sizes', () => {
  assert.equal(categorize(['VK', 'VDMIDI']).group, 'dresses');
  assert.equal(categorize(['VK', 'VDMIDI']).gender, 'women');
  assert.equal(categorize(['HK', 'HPDENIM']).group, 'bottoms');
  assert.equal(categorize(['VK', 'VTOPS']).group, 'tops');
  assert.equal(categorize([], '', 'Robe longue en satin').source, 'keywords');
  assert.equal(normSize('XXL'), '2XL');
  assert.equal(normSize('W30'), '30');
});

test('flags missing chart, missing sizes, conflicts and US/EU mismatch', () => {
  const { charts } = extractCharts(THEME + APP);
  assert.equal(evaluate({ sizes: ['S', 'M'], group: 'dresses', charts: [] }, null).recommendation, 'add_chart');
  assert.equal(evaluate({ sizes: ['S', 'M', 'L'], group: 'dresses', charts: [charts[0]] }, null).recommendation, 'fix_rows');
  assert.equal(evaluate({ sizes: ['S', 'M'], group: 'dresses', charts }, null).recommendation, 'remove_duplicate');
  assert.equal(evaluate({ sizes: ['S', 'M'], group: 'dresses', charts: [charts[0]] }, null).recommendation, 'request_supplier');
  const shoe = extractCharts('<dialog class="mv-sc__dialog"><table><tr><th>EU</th><th>Longueur du pied (cm)</th></tr><tr><td>37</td><td>23.5</td></tr><tr><td>38</td><td>24</td></tr></table></dialog>').charts;
  assert.equal(evaluate({ sizes: ['6', '7'], group: 'shoes', charts: shoe }, null).recommendation, 'add_conversion');
});

test('compares supplier garment chart using ease and tolerance', () => {
  const { charts } = extractCharts(THEME);
  const p = { sizes: ['S', 'M'], group: 'dresses', charts };
  // Laid-flat 45 → 90 circumference − 6 ease = 84 body: inside S 84–87.
  const good = { basis: 'garment_flat', rows: [{ size: 'S', chest: [45, 45] }, { size: 'M', chest: [47.5, 47.5] }] };
  assert.equal(evaluate(p, good).recommendation, 'ok');
  // 50 flat → 100 − 6 = 94 body vs S 84–87: 7 cm off.
  const bad = { basis: 'garment_flat', rows: [{ size: 'S', chest: [50, 50] }, { size: 'M', chest: [47.5, 47.5] }] };
  const r = evaluate(p, bad);
  assert.equal(r.recommendation, 'adjust');
  const cell = r.comparison.find((x) => x.size === 'S').cells.find((c) => c.measure === 'chest');
  assert.equal(cell.diff, 7);
  assert.equal(cell.status, 'out');
});

test('supplier charts: validation, versioned audit, links matched to products', async () => {
  const editor = await login('editor');
  assert.equal((await editor('POST', '/api/sc/supplier-charts', { name: 'X', basis: 'garment', rows: [{ size: 'S', chest: 'abc' }] })).status, 400);
  const c = await editor('POST', '/api/sc/supplier-charts', { name: 'Test chart', basis: 'garment_flat', links: 'https://www.maison-vance.fr/products/test-dress?variant=1', rows: [{ size: 'S', chest: '50' }, { size: 'M', chest: '47.5' }] });
  assert.equal(c.status, 201);
  assert.deepEqual(c.body.links, ['test-dress']);
  const u = await editor('PATCH', `/api/sc/supplier-charts/${c.body.id}`, { notes: 'checked' });
  assert.equal(u.body.version, 2);
  const h = await editor('GET', `/api/sc/supplier-charts/${c.body.id}/history`);
  assert.deepEqual(h.body.map((x) => x.action), ['update', 'create']);

  // Insert a synced product directly (no network in tests).
  const now = new Date().toISOString();
  const { charts } = extractCharts(THEME);
  db.prepare('INSERT INTO sc_products (store, product_id, handle, data, charts, page_status, shop_updated, first_seen, last_seen, page_checked) VALUES (?,?,?,?,?,?,?,?,?,?)')
    .run('maison-vance', '1', 'test-dress', JSON.stringify({ title: 'Test dress', url: 'https://www.maison-vance.fr/products/test-dress', product_type: '', tags: ['VK', 'VDMIDI'], group: 'dresses', gender: 'women', category_source: 'tag', size_option: 'Taille', sizes: ['S', 'M'], available_sizes: ['S'], skus: [], variant_count: 2, image: null }), JSON.stringify({ charts, notes: [] }), 'ok', now, now, now, now);
  const list = await editor('GET', '/api/sc/products');
  const row = list.body.find((x) => x.key === 'maison-vance:1');
  assert.equal(row.recommendation, 'adjust');
  assert.equal(row.supplier_chart.name, 'Test chart');

  // Editors cannot decide; managers approve and a Listings task is created.
  assert.equal((await editor('POST', '/api/sc/products/maison-vance:1/decision', { status: 'Approved' })).status, 403);
  const manager = await login('manager');
  assert.equal((await manager('POST', '/api/sc/products/maison-vance:1/decision', { status: 'Dismissed' })).status, 400, 'dismiss needs a note');
  const d = await manager('POST', '/api/sc/products/maison-vance:1/decision', { status: 'Approved', note: 'ok' });
  assert.equal(d.status, 200);
  const listing = await manager('GET', '/api/records/listings');
  const task = listing.body.find((x) => x.id === d.body.review.listing_id);
  assert.equal(task.change_type, 'Size chart');
  assert.equal(task.store, 'Maison Vance');
  assert.match(task.required_changes, /Adjust chart/);
});

test('rules: only managers can change them, values are validated', async () => {
  const editor = await login('editor');
  assert.equal((await editor('PUT', '/api/sc/settings', { tolerance_cm: 3 })).status, 403);
  const manager = await login('manager');
  assert.equal((await manager('PUT', '/api/sc/settings', { tolerance_cm: 99 })).status, 400);
  const r = await manager('PUT', '/api/sc/settings', { tolerance_cm: 3, ease: { dresses: { chest: 5 } } });
  assert.equal(r.body.tolerance_cm, 3);
  assert.equal(r.body.ease.dresses.chest, 5);
  assert.equal(r.body.ease.tops.chest, 8, 'other groups keep their values');
});

test('converts inch charts to cm and flags them', () => {
  const html = '<dialog class="mv-sc__dialog"><table><tr><th>Size</th><th>Bust (in)</th></tr><tr><td>S</td><td>34 – 35.5</td></tr></table></dialog>';
  const { charts } = extractCharts(html);
  assert.equal(charts[0].unit, 'in');
  assert.deepEqual(charts[0].rows[0].chest, [86.5, 90]);
  assert.equal(evaluate({ sizes: ['S'], group: 'dresses', charts }, null).recommendation, 'show_cm');
});

test('matches EU sizes sold against a US chart with an EU column', () => {
  const html = '<dialog class="mv-sc__dialog"><table><tr><th>US size</th><th>EU</th><th>Foot length (in)</th></tr><tr><td>6</td><td>37</td><td>9.25</td></tr><tr><td>7</td><td>38</td><td>9.5</td></tr></table></dialog>';
  const { charts } = extractCharts(html);
  const r1 = evaluate({ sizes: ['37', '38'], group: 'shoes', charts }, null);
  assert.ok(!r1.issues.some((i) => i.code === 'coverage_missing'));
  const r2 = evaluate({ sizes: ['EU 37 / US 6', 'EU 38 / US 7'], group: 'shoes', charts }, null);
  assert.ok(!r2.issues.some((i) => i.code === 'coverage_missing'));
  assert.equal(evaluate({ sizes: ['S'], group: 'dresses', charts: [{ source: 'theme', rows: [], measures: [] }] }, null).recommendation, 'fix_rows');
});
