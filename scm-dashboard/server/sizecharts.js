// Size chart monitor: read-only sync of the public storefronts, supplier charts, reviews.
// Nothing here ever writes to Shopify. Only public GET requests are made:
//   https://<store>/products.json?limit=250&page=N   (catalogue + variants)
//   https://<store>/products/<handle>                (rendered size guide)
import express from 'express';
import XLSX from 'xlsx';
import { db, nowUtc, audit, tx } from './db.js';
import { HttpError, createRecord } from './records.js';
import {
  STORE_SITES, storeName, categorize, categoryLabel, normSize, isSizeOption, chartFromTable, parseRange,
  DEFAULT_SETTINGS, evaluate, RECS, MEASURES, suggestedRows, fmtRange, SOURCE_LABEL, GROUPS,
} from '../shared/sizecharts.js';

db.exec(`
CREATE TABLE IF NOT EXISTS sc_products (
  store        TEXT NOT NULL,
  product_id   TEXT NOT NULL,
  handle       TEXT NOT NULL,
  data         TEXT NOT NULL,           -- title, url, type, tags, sizes, skus, category …
  charts       TEXT,                    -- normalised charts found on the product page
  page_status  TEXT,                    -- ok | error:<msg> | skipped
  shop_updated TEXT,                    -- Shopify updated_at (to detect changes)
  first_seen   TEXT NOT NULL,
  last_seen    TEXT NOT NULL,
  page_checked TEXT,
  removed_at   TEXT,
  PRIMARY KEY (store, product_id)
);
CREATE INDEX IF NOT EXISTS idx_sc_handle ON sc_products(handle);
CREATE TABLE IF NOT EXISTS sc_supplier_charts (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  data        TEXT NOT NULL,            -- name, supplier, basis, links[], rows[], notes
  is_demo     INTEGER NOT NULL DEFAULT 0,
  version     INTEGER NOT NULL DEFAULT 1,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL,
  created_by  TEXT NOT NULL,
  updated_by  TEXT NOT NULL,
  archived_at TEXT,
  archived_by TEXT
);
CREATE TABLE IF NOT EXISTS sc_reviews (
  product_key TEXT PRIMARY KEY,         -- <store>:<product_id>
  status      TEXT NOT NULL,            -- Approved | Dismissed
  note        TEXT,
  recommendation TEXT,
  listing_id  INTEGER,
  decided_at  TEXT NOT NULL,
  decided_by  TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sc_settings (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  updated_by TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sc_sync_runs (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  started_at  TEXT NOT NULL,
  finished_at TEXT,
  started_by  TEXT NOT NULL,
  mode        TEXT NOT NULL,
  status      TEXT NOT NULL,
  summary     TEXT
);
`);

// ---------- Settings ----------
export function getSettings() {
  const row = db.prepare("SELECT value FROM sc_settings WHERE key = 'rules'").get();
  const saved = row ? JSON.parse(row.value) : {};
  return { ...DEFAULT_SETTINGS, ...saved, ease: { ...DEFAULT_SETTINGS.ease, ...(saved.ease || {}) } };
}
function saveSettings(input, user) {
  const prev = getSettings();
  const next = { ...prev };
  if (input.tolerance_cm !== undefined) {
    const t = Number(input.tolerance_cm);
    if (!Number.isFinite(t) || t < 0 || t > 10) throw new HttpError(400, 'Tolerance must be between 0 and 10 cm');
    next.tolerance_cm = t;
  }
  if (input.primary_source !== undefined) {
    if (!['theme', 'app', 'description'].includes(input.primary_source)) throw new HttpError(400, 'Unknown chart source');
    next.primary_source = input.primary_source;
  }
  if (input.sync_interval_hours !== undefined) {
    const h = Number(input.sync_interval_hours);
    if (![0, 6, 12, 24, 48, 168].includes(h)) throw new HttpError(400, 'Choose a sync interval from the list');
    next.sync_interval_hours = h;
  }
  if (input.ease) {
    const ease = {};
    for (const [g, ms] of Object.entries(input.ease)) {
      if (!DEFAULT_SETTINGS.ease[g]) continue;
      ease[g] = {};
      for (const [m, v] of Object.entries(ms || {})) {
        const n = Number(v);
        if (!MEASURES[m] || !Number.isFinite(n) || n < -10 || n > 40) throw new HttpError(400, `Ease for ${GROUPS[g]} / ${m} must be a number between -10 and 40`);
        ease[g][m] = n;
      }
    }
    next.ease = { ...prev.ease, ...ease };
  }
  db.prepare(`INSERT INTO sc_settings (key, value, updated_at, updated_by) VALUES ('rules', ?, ?, ?)
              ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, updated_by = excluded.updated_by`)
    .run(JSON.stringify(next), nowUtc(), user.username);
  audit({ user, action: 'update', entity: 'size_chart_rules', label: 'Size chart rules', previous: prev, next });
  return next;
}

// ---------- Page parsing ----------
const decode = (s) => String(s)
  .replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&#39;|&#x27;|&rsquo;/g, "'").replace(/&ndash;/g, '–').replace(/&mdash;/g, '—')
  .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
  .replace(/\s+/g, ' ').trim();
function tableRows(block) {
  const rows = [];
  for (const tr of block.match(/<tr[\s\S]*?<\/tr>/gi) || []) {
    const cells = [...tr.matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/gi)].map((m) => decode(m[1]));
    if (cells.length) rows.push(cells);
  }
  return rows;
}

const mk = (rows, meta) => ({ ...chartFromTable(rows, meta), raw: rows });
export const renormalise = (c) => (c.raw ? mk(c.raw, { source: c.source, provider: c.provider, title: c.title, basis: c.source === 'description' ? 'garment' : 'body' }) : c);

export function extractCharts(html, bodyHtml = '') {
  const charts = [];
  const notes = [];
  // Maison Vance theme ("Guide des tailles" dialog)
  let m = /class="mv-sc__dialog"[\s\S]*?<\/dialog>/.exec(html);
  if (m) {
    const t = /<h2[^>]*>([\s\S]*?)<\/h2>/.exec(m[0]);
    charts.push(mk(tableRows(m[0]), { source: 'theme', provider: 'Theme size guide', title: t ? decode(t[1]) : '', basis: 'body' }));
  }
  // Lily Rose theme (<vn-size-chart>)
  m = /<vn-size-chart[\s\S]*?<\/vn-size-chart>/.exec(html);
  if (m) {
    const t = /Size Guide[^<]*/.exec(m[0]);
    charts.push(mk(tableRows(m[0]), { source: 'theme', provider: 'Theme size guide', title: t ? decode(t[0]) : '', basis: 'body' }));
  }
  // Size Charts Relentless app. The page shows the first chart of the list.
  m = /sizeChartsRelentless\.metafield\.charts = (\[[\s\S]*?\]);\s/.exec(html);
  if (m) {
    try {
      const list = JSON.parse(m[1]);
      if (list.length) {
        const c = list[0];
        charts.push(mk((c.values || []).map((r) => r.map((x) => decode(x ?? ''))), { source: 'app', provider: 'Size Charts Relentless app', title: c.title || '', basis: 'body' }));
        if (list.length > 1) notes.push(`App has ${list.length} charts configured (${list.map((x) => x.title).join(', ')}); the page shows “${c.title}”.`);
      }
    } catch { notes.push('Size chart app data could not be read.'); }
  }
  if (/kiwisizing/i.test(html) && !charts.some((c) => c.source === 'app')) notes.push('Kiwi Sizing app script loads but no Kiwi chart was found in the page.');
  // Tables inside the product description
  for (const t of (bodyHtml.match(/<table[\s\S]*?<\/table>/gi) || []).slice(0, 2)) {
    const rows = tableRows(t);
    if (rows.length > 1 && rows[0].length > 1) charts.push(mk(rows, { source: 'description', provider: 'Product description', title: 'Table in description', basis: 'garment' }));
  }
  return { charts, notes };
}

// ---------- Public fetching ----------
const UA = 'Mozilla/5.0 (compatible; VitaNostraSizeChartMonitor/1.0; read-only)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function get(url, { json = false, tries = 6 } = {}) {
  let last;
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: json ? 'application/json' : 'text/html' }, signal: AbortSignal.timeout(30000) });
      if (res.status === 429 || res.status >= 500) {
        // The store asks us to slow down. Wait as long as it says (or longer), then try again.
        const asked = Number(res.headers.get('retry-after'));
        last = new Error(res.status === 429 ? 'The store is limiting requests (HTTP 429). Wait a few minutes and scan again' : `HTTP ${res.status}`);
        await sleep(Math.min(120000, Math.max(Number.isFinite(asked) ? asked * 1000 : 0, 20000 * (i + 1))));
        continue;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return json ? await res.json() : await res.text();
    } catch (e) { last = e; await sleep(1500 * (i + 1)); }
  }
  throw last;
}

function productData(site, p) {
  const sizeOpt = (p.options || []).find((o) => isSizeOption(o.name));
  const pos = sizeOpt ? sizeOpt.position : null;
  const sizes = sizeOpt ? [...new Set(p.variants.map((v) => v[`option${pos}`]).filter(Boolean))] : [];
  const tags = Array.isArray(p.tags) ? p.tags : String(p.tags || '').split(',').map((t) => t.trim()).filter(Boolean);
  const cat = categorize(tags, p.product_type, p.title);
  return {
    title: p.title,
    url: `https://${site.domain}/products/${p.handle}`,
    product_type: p.product_type || '',
    vendor: p.vendor || '',
    tags: tags.filter((t) => /^[A-Z0-9]+$/.test(t)).slice(0, 12),
    group: cat.group, gender: cat.gender, category_source: cat.source,
    size_option: sizeOpt?.name || null,
    sizes,
    available_sizes: sizeOpt ? [...new Set(p.variants.filter((v) => v.available).map((v) => v[`option${pos}`]))] : [],
    skus: [...new Set(p.variants.map((v) => v.sku).filter(Boolean))],
    variant_count: p.variants.length,
    image: p.images?.[0]?.src || null,
    body_tables: (p.body_html || '').includes('<table'),
  };
}

// ---------- Sync job ----------
let job = null; // in-memory progress of the running sync
export const syncStatus = () => job;

export async function runSync({ user, mode = 'changed', stores = STORE_SITES.map((s) => s.key), delayMs = 1500 } = {}) {
  if (job?.running) throw new HttpError(409, 'A sync is already running');
  const runId = Number(db.prepare('INSERT INTO sc_sync_runs (started_at, started_by, mode, status) VALUES (?,?,?,?)').run(nowUtc(), user?.username || 'system', mode, 'running').lastInsertRowid);
  job = { id: runId, running: true, mode, started_at: nowUtc(), stores: {} };
  const started = nowUtc();
  const doStore = async (site) => {
    const st = (job.stores[site.key] = { name: site.name, phase: 'catalogue', products: 0, pages_total: 0, pages_done: 0, errors: 0 });
    try {
      const all = [];
      for (let page = 1; page < 40; page++) {
        const r = await get(`https://${site.domain}/products.json?limit=250&page=${page}`, { json: true });
        if (!r.products?.length) break;
        all.push(...r.products);
        st.products = all.length;
        await sleep(delayMs);
      }
      const now = nowUtc();
      const existing = new Map(db.prepare('SELECT product_id, shop_updated, page_checked, page_status, removed_at FROM sc_products WHERE store = ?').all(site.key).map((r) => [r.product_id, r]));
      const toPage = [];
      tx(() => {
        for (const p of all) {
          const id = String(p.id);
          const data = productData(site, p);
          const prev = existing.get(id);
          db.prepare(`INSERT INTO sc_products (store, product_id, handle, data, shop_updated, first_seen, last_seen) VALUES (?,?,?,?,?,?,?)
                      ON CONFLICT(store, product_id) DO UPDATE SET handle = excluded.handle, data = excluded.data, shop_updated = excluded.shop_updated, last_seen = excluded.last_seen, removed_at = NULL`)
            .run(site.key, id, p.handle, JSON.stringify(data), p.updated_at, now, now);
          const needsPage = data.sizes.length && (mode === 'full' || !prev || !prev.page_checked || String(prev.page_status).startsWith('error') || prev.shop_updated !== p.updated_at || prev.removed_at);
          if (needsPage) toPage.push(p);
          else if (!data.sizes.length) db.prepare("UPDATE sc_products SET charts = '[]', page_status = 'skipped' WHERE store = ? AND product_id = ?").run(site.key, id);
        }
        const seen = new Set(all.map((p) => String(p.id)));
        for (const id of existing.keys()) if (!seen.has(id)) db.prepare('UPDATE sc_products SET removed_at = ? WHERE store = ? AND product_id = ? AND removed_at IS NULL').run(now, site.key, id);
      });
      st.phase = 'pages';
      st.pages_total = toPage.length;
      for (const p of toPage) {
        try {
          const html = await get(`https://${site.domain}/products/${p.handle}`);
          const { charts, notes } = extractCharts(html, p.body_html || '');
          db.prepare("UPDATE sc_products SET charts = ?, page_status = 'ok', page_checked = ? WHERE store = ? AND product_id = ?")
            .run(JSON.stringify({ charts, notes }), nowUtc(), site.key, String(p.id));
        } catch (e) {
          // Keep the last good result; the next sync retries this page.
          st.errors++;
          db.prepare('UPDATE sc_products SET page_status = ? WHERE store = ? AND product_id = ?').run(`error: ${e.cause?.message || e.message}`.slice(0, 200), site.key, String(p.id));
        }
        st.pages_done++;
        await sleep(delayMs);
      }
      st.phase = 'done';
    } catch (e) {
      st.phase = 'failed';
      st.error = `${e.cause?.code || e.cause?.message || e.message}`.slice(0, 200);
      console.error(`Size chart sync failed for ${site.domain}:`, e.cause || e);
    }
  };
  const work = Promise.all(STORE_SITES.filter((s) => stores.includes(s.key)).map(doStore)).then(() => {
    const failed = Object.values(job.stores).filter((s) => s.phase === 'failed');
    const summary = Object.fromEntries(Object.entries(job.stores).map(([k, s]) => [k, { products: s.products, pages: s.pages_done, errors: s.errors, error: s.error }]));
    db.prepare('UPDATE sc_sync_runs SET finished_at = ?, status = ?, summary = ? WHERE id = ?').run(nowUtc(), failed.length ? 'partial' : 'done', JSON.stringify(summary), runId);
    audit({ user, action: 'sync', entity: 'size_charts', label: `Storefront sync (${mode})`, next: summary, note: `Started ${started}. Read-only public data.` });
    job = { ...job, running: false, finished_at: nowUtc(), status: failed.length ? 'partial' : 'done' };
  }).catch((e) => {
    console.error('Size chart sync failed:', e);
    db.prepare('UPDATE sc_sync_runs SET finished_at = ?, status = ? WHERE id = ?').run(nowUtc(), 'failed', runId);
    job = { ...job, running: false, finished_at: nowUtc(), status: 'failed', error: e.message };
  });
  return { id: runId, work };
}

let timer = null;
export function startScheduler() {
  if (timer || process.env.SC_AUTO_SYNC === 'false') return;
  timer = setInterval(() => {
    const h = getSettings().sync_interval_hours;
    if (!h || job?.running) return;
    const last = db.prepare("SELECT started_at FROM sc_sync_runs ORDER BY id DESC LIMIT 1").get();
    if (!last || Date.now() - Date.parse(last.started_at) > h * 3600e3) {
      runSync({ user: null, mode: 'full' }).catch((e) => console.error('Scheduled size chart sync failed:', e.message));
    }
  }, 10 * 60e3);
  timer.unref?.();
}

// ---------- Supplier charts ----------
const BASES = ['body', 'garment', 'garment_flat'];
export const BASIS_LABEL = { body: 'Body measurements', garment: 'Garment, full circumference', garment_flat: 'Garment, laid flat (×2)' };
const parseSupplier = (r) => r && ({ id: r.id, ...JSON.parse(r.data), version: r.version, is_demo: !!r.is_demo, created_at: r.created_at, updated_at: r.updated_at, created_by: r.created_by, updated_by: r.updated_by, archived_at: r.archived_at });
export const listSupplierCharts = (archived = false) => db.prepare(`SELECT * FROM sc_supplier_charts ${archived ? '' : 'WHERE archived_at IS NULL'} ORDER BY id DESC`).all().map(parseSupplier);

function cleanSupplier(input) {
  const errors = [];
  const name = String(input.name || '').trim();
  if (!name) errors.push('Give the chart a name.');
  const basis = BASES.includes(input.basis) ? input.basis : null;
  if (!basis) errors.push('Choose what the supplier measured (body, garment or garment laid flat).');
  const links = [...new Set((Array.isArray(input.links) ? input.links : String(input.links || '').split(/[\n,;]+/))
    .map((s) => String(s).trim()).filter(Boolean)
    .map((s) => s.replace(/^https?:\/\/[^/]+\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?products\//i, '').replace(/[?#].*$/, '')))];
  const rows = [];
  for (const r of input.rows || []) {
    const size = String(r.size ?? '').trim();
    if (!size) continue;
    const row = { size: normSize(size) };
    for (const m of Object.keys(MEASURES)) {
      if (r[m] === undefined || r[m] === null || r[m] === '') continue;
      const p = parseRange(r[m]);
      if (!p) errors.push(`Size ${size}: “${r[m]}” is not a number for ${MEASURES[m].toLowerCase()}.`);
      else if (p[1] > 400) errors.push(`Size ${size}: ${MEASURES[m].toLowerCase()} ${r[m]} looks too large. Use centimetres.`);
      else row[m] = p;
    }
    rows.push(row);
  }
  if (!rows.length) errors.push('Add at least one size row.');
  if (new Set(rows.map((r) => r.size)).size !== rows.length) errors.push('Each size may appear only once.');
  if (errors.length) throw new HttpError(400, errors[0], errors);
  return { name, supplier: String(input.supplier || '').trim(), basis, links, rows, notes: String(input.notes || '').trim(), unit: 'cm' };
}

function createSupplier(input, user, { isDemo = false, note = null } = {}) {
  const data = cleanSupplier(input);
  const now = nowUtc();
  const id = Number(db.prepare('INSERT INTO sc_supplier_charts (data, is_demo, created_at, updated_at, created_by, updated_by) VALUES (?,?,?,?,?,?)')
    .run(JSON.stringify(data), isDemo ? 1 : 0, now, now, user.username, user.username).lastInsertRowid);
  audit({ user, action: 'create', entity: 'supplier_charts', recordId: id, label: data.name, next: data, note });
  return parseSupplier(db.prepare('SELECT * FROM sc_supplier_charts WHERE id = ?').get(id));
}
function updateSupplier(id, input, user) {
  const row = db.prepare('SELECT * FROM sc_supplier_charts WHERE id = ?').get(id);
  if (!row) throw new HttpError(404, 'Supplier chart not found');
  const prev = JSON.parse(row.data);
  const data = cleanSupplier({ ...prev, ...input });
  db.prepare('UPDATE sc_supplier_charts SET data = ?, version = version + 1, updated_at = ?, updated_by = ? WHERE id = ?').run(JSON.stringify(data), nowUtc(), user.username, id);
  const changedPrev = {}, changedNext = {};
  for (const k of Object.keys(data)) if (JSON.stringify(prev[k]) !== JSON.stringify(data[k])) { changedPrev[k] = prev[k]; changedNext[k] = data[k]; }
  audit({ user, action: 'update', entity: 'supplier_charts', recordId: id, label: data.name, previous: changedPrev, next: changedNext, note: `Version ${row.version} → ${row.version + 1}` });
  return parseSupplier(db.prepare('SELECT * FROM sc_supplier_charts WHERE id = ?').get(id));
}

// ---------- Products + evaluation ----------
const parseProduct = (r) => {
  const d = JSON.parse(r.data);
  const pc = r.charts ? JSON.parse(r.charts) : null;
  return {
    key: `${r.store}:${r.product_id}`, store: r.store, store_name: storeName(r.store), product_id: r.product_id, handle: r.handle,
    ...d, category: categoryLabel(d.group, d.gender),
    charts: (Array.isArray(pc) ? pc : pc?.charts || []).map(renormalise), page_notes: Array.isArray(pc) ? [] : pc?.notes || [],
    page_status: r.page_status, page_checked: r.page_checked, first_seen: r.first_seen, last_seen: r.last_seen, removed_at: r.removed_at,
  };
};

function supplierIndex() {
  const idx = new Map();
  for (const c of listSupplierCharts()) for (const l of c.links) idx.set(l.toLowerCase(), c);
  return idx;
}
const findSupplier = (p, idx) => idx.get(p.handle.toLowerCase()) || p.skus.map((s) => idx.get(String(s).toLowerCase())).find(Boolean) || null;

function reviewsMap() {
  return new Map(db.prepare('SELECT * FROM sc_reviews').all().map((r) => [r.product_key, r]));
}

export function evaluatedProducts({ includeRemoved = false } = {}) {
  const settings = getSettings();
  const idx = supplierIndex();
  const reviews = reviewsMap();
  const rows = db.prepare(`SELECT * FROM sc_products ${includeRemoved ? '' : 'WHERE removed_at IS NULL'}`).all();
  return rows.map((r) => {
    const p = parseProduct(r);
    const sup = findSupplier(p, idx);
    const res = p.page_checked || !p.sizes.length ? evaluate(p, sup, settings) : { issues: [], recommendation: 'not_checked', primary: null, comparison: [] };
    const rev = reviews.get(p.key);
    // A decision stays valid only while the recommendation it was made on is unchanged.
    const review = rev && rev.recommendation === res.recommendation ? rev : null;
    return { p, sup, res, review };
  });
}

const summaryRow = ({ p, sup, res, review }) => ({
  key: p.key, store: p.store, store_name: p.store_name, title: p.title, url: p.url, handle: p.handle, image: p.image,
  category: p.category, group: p.group, gender: p.gender, category_source: p.category_source, product_type: p.product_type,
  sizes: p.sizes, size_count: p.sizes.length, skus: p.skus.slice(0, 5),
  chart_sources: [...new Set(p.charts.filter((c) => c.rows?.length).map((c) => c.source))],
  chart_title: res.primary?.title || null,
  supplier_chart: sup ? { id: sup.id, name: sup.name } : null,
  recommendation: res.recommendation, issue_codes: res.issues.map((i) => i.code), top_issue: res.issues.find((i) => i.severity !== 'info')?.message || res.issues[0]?.message || null,
  review_status: review?.status || 'Open', listing_id: review?.listing_id || null,
  page_checked: p.page_checked, page_status: p.page_status, removed_at: p.removed_at,
});

function overview() {
  const all = evaluatedProducts();
  const stores = STORE_SITES.map((s) => {
    const list = all.filter((x) => x.p.store === s.key);
    const sized = list.filter((x) => x.p.sizes.length && x.res.recommendation !== 'not_applicable');
    const checked = sized.filter((x) => x.p.page_checked);
    const withChart = checked.filter((x) => x.p.charts.some((c) => c.rows?.length));
    const recs = {};
    for (const x of sized) recs[x.res.recommendation] = (recs[x.res.recommendation] || 0) + 1;
    return {
      key: s.key, name: s.name, domain: s.domain, products: list.length, sized: sized.length, with_chart: withChart.length,
      checked: checked.length, page_errors: sized.filter((x) => String(x.p.page_status).startsWith('error')).length,
      with_supplier: sized.filter((x) => x.sup).length,
      sources: { theme: sized.filter((x) => x.p.charts.some((c) => c.source === 'theme' && c.rows?.length)).length, app: sized.filter((x) => x.p.charts.some((c) => c.source === 'app' && c.rows?.length)).length, description: sized.filter((x) => x.p.charts.some((c) => c.source === 'description')).length },
      recommendations: recs,
      open_actions: sized.filter((x) => RECS[x.res.recommendation]?.rank >= 3 && !x.review).length,
      last_seen: list.reduce((m, x) => (x.p.last_seen > m ? x.p.last_seen : m), ''),
    };
  });
  // Chart templates: distinct theme charts per store (by title) and how many products use them.
  const templates = new Map();
  for (const x of all) {
    for (const c of x.p.charts.filter((c) => c.rows?.length && c.source !== 'description')) {
      const k = `${x.p.store}|${c.source}|${c.title}`;
      const t = templates.get(k) || { store: x.p.store, store_name: x.p.store_name, source: c.source, source_label: SOURCE_LABEL[c.source], title: c.title, measures: c.measures, sizes: c.rows.map((r) => r.size), rows: c.rows, products: 0, groups: {} };
      t.products++;
      t.groups[x.p.category] = (t.groups[x.p.category] || 0) + 1;
      templates.set(k, t);
    }
  }
  const issues = {};
  for (const x of all) for (const i of x.res.issues) issues[i.code] = (issues[i.code] || 0) + 1;
  const lastRun = db.prepare('SELECT * FROM sc_sync_runs ORDER BY id DESC LIMIT 1').get();
  return { stores, templates: [...templates.values()].sort((a, b) => b.products - a.products), issues, last_run: lastRun ? { ...lastRun, summary: lastRun.summary ? JSON.parse(lastRun.summary) : null } : null, sync: job, settings: getSettings() };
}

function productDetail(key) {
  const x = evaluatedProducts({ includeRemoved: true }).find((y) => y.p.key === key);
  if (!x) throw new HttpError(404, 'Product not found. Run a sync first.');
  const { p, sup, res, review } = x;
  const others = db.prepare('SELECT * FROM sc_products WHERE handle = ? AND store != ? AND removed_at IS NULL').all(p.handle, p.store).map(parseProduct).map((o) => ({ store: o.store, store_name: o.store_name, url: o.url, sizes: o.sizes, key: o.key }));
  const history = db.prepare("SELECT * FROM audit_log WHERE entity = 'size_chart_reviews' AND record_label = ? ORDER BY id DESC LIMIT 20").all(p.key);
  return { product: p, supplier: sup, result: res, suggested: suggestedRows(res), review, other_stores: others, history, settings: getSettings() };
}

function decide(key, { status, note }, user) {
  if (!['Approved', 'Dismissed', 'Open'].includes(status)) throw new HttpError(400, 'Unknown decision');
  const d = productDetail(key);
  const prev = db.prepare('SELECT * FROM sc_reviews WHERE product_key = ?').get(key) || null;
  if (status === 'Open') {
    if (prev) db.prepare('DELETE FROM sc_reviews WHERE product_key = ?').run(key);
    audit({ user, action: 'update', entity: 'size_chart_reviews', label: key, previous: prev && { status: prev.status }, next: { status: 'Open' }, note: note || 'Decision reopened' });
    return productDetail(key);
  }
  if (status === 'Dismissed' && !String(note || '').trim()) throw new HttpError(400, 'Say why the recommendation is dismissed.');
  return tx(() => {
    let listingId = null;
    if (status === 'Approved') {
      const { product: p, result: r, supplier: s } = d;
      const changes = [
        `Recommendation: ${RECS[r.recommendation]?.label}.`,
        ...r.issues.map((i) => `• ${i.message}`),
        d.suggested.some((row) => Object.keys(row).length > 1) ? `Suggested body ranges from supplier chart “${s?.name}”: ${d.suggested.map((row) => `${row.size} ${Object.entries(row).filter(([k]) => k !== 'size').map(([k, v]) => `${MEASURES[k].toLowerCase()} ${fmtRange(v)}`).join(', ')}`).join(' | ')}` : null,
      ].filter(Boolean).join('\n');
      const rec = createRecord('listings', {
        product_name: p.title, sku: p.skus[0] || '', store: p.store_name, change_type: 'Size chart', status: 'To do',
        required_changes: changes,
        reason: `Size chart monitor, ${p.url}${note ? `\nNote: ${note}` : ''}`,
      }, user, { note: 'Created from Size chart monitor' });
      listingId = rec.id;
    }
    db.prepare(`INSERT INTO sc_reviews (product_key, status, note, recommendation, listing_id, decided_at, decided_by) VALUES (?,?,?,?,?,?,?)
                ON CONFLICT(product_key) DO UPDATE SET status = excluded.status, note = excluded.note, recommendation = excluded.recommendation, listing_id = excluded.listing_id, decided_at = excluded.decided_at, decided_by = excluded.decided_by`)
      .run(key, status, note || null, d.result.recommendation, listingId, nowUtc(), user.username);
    audit({ user, action: status === 'Approved' ? 'approve' : 'dismiss', entity: 'size_chart_reviews', label: key, previous: prev && { status: prev.status, recommendation: prev.recommendation }, next: { status, recommendation: d.result.recommendation, listing_id: listingId }, note: note || null });
    return productDetail(key);
  });
}

// ---------- Excel ----------
const TEMPLATE_HEAD = ['Size', 'Bust / chest', 'Waist', 'Hips', 'Length', 'Sleeve', 'Shoulder', 'Inseam', 'Foot length'];
const HEAD_KEY = { size: 'size', 'bust / chest': 'chest', bust: 'chest', chest: 'chest', waist: 'waist', hips: 'hips', hip: 'hips', length: 'length', sleeve: 'sleeve', shoulder: 'shoulder', inseam: 'inseam', 'foot length': 'foot', foot: 'foot' };
function templateBook() {
  const wb = XLSX.utils.book_new();
  const info = [
    ['Supplier size chart template'],
    ['Fill one sheet per supplier chart. All measurements in centimetres. A range like 84-87 is allowed.'],
    [],
    ['Chart name', 'Example: Supplier X – women dresses'],
    ['Supplier', ''],
    ['Measured on', 'body | garment | garment_flat'],
    ['Product links', 'Product handles, product URLs or SKUs, separated by commas'],
    ['Notes', ''],
    [],
    TEMPLATE_HEAD,
    ['S', '', '', '', '', '', '', '', ''],
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(info), 'Chart 1');
  return wb;
}
export function parseSupplierBook(buf) {
  const wb = XLSX.read(buf, { type: 'buffer' });
  const charts = [];
  for (const name of wb.SheetNames) {
    const aoa = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: '', raw: false });
    const meta = {};
    let head = -1;
    aoa.forEach((r, i) => {
      const k = String(r[0] || '').trim().toLowerCase();
      if (head < 0 && k === 'size') head = i;
      else if (head < 0 && ['chart name', 'supplier', 'measured on', 'product links', 'notes'].includes(k)) meta[k] = String(r[1] || '').trim();
    });
    if (head < 0) continue;
    const keys = aoa[head].map((h) => HEAD_KEY[String(h).trim().toLowerCase().replace(/\s*\(cm\)/, '')] || null);
    const rows = aoa.slice(head + 1).filter((r) => String(r[0] || '').trim()).map((r) => Object.fromEntries(keys.map((k, i) => [k, r[i]]).filter(([k, v]) => k && v !== '')));
    const basis = String(meta['measured on'] || '').toLowerCase().replace(/[^a-z_]/g, '');
    charts.push({ name: meta['chart name'] || name, supplier: meta.supplier || '', basis: BASES.includes(basis) ? basis : '', links: meta['product links'] || '', notes: meta.notes || '', rows, sheet: name });
  }
  return charts;
}

function exportBook(list) {
  const wb = XLSX.utils.book_new();
  const head = ['Store', 'Product', 'URL', 'Category', 'Sizes sold', 'Chart sources', 'Chart', 'Supplier chart', 'Recommendation', 'Main issue', 'Decision', 'Last page check (UTC)'];
  const rows = list.map((r) => [r.store_name, r.title, r.url, r.category, r.sizes.join(', '), r.chart_sources.map((s) => SOURCE_LABEL[s]).join(', '), r.chart_title || '', r.supplier_chart?.name || '', RECS[r.recommendation]?.label || 'Not checked yet', r.top_issue || '', r.review_status, r.page_checked || '']);
  const ws = XLSX.utils.aoa_to_sheet([head, ...rows]);
  ws['!cols'] = head.map((_, i) => ({ wch: [14, 40, 50, 22, 24, 22, 30, 24, 22, 70, 10, 22][i] }));
  XLSX.utils.book_append_sheet(wb, ws, 'Size chart monitor');
  return wb;
}

// ---------- Demo ----------
export function seedDemoSupplierChart(user) {
  if (process.env.SEED_DEMO === 'false') return;
  if (db.prepare('SELECT 1 FROM sc_supplier_charts LIMIT 1').get()) return;
  createSupplier({
    name: '[DEMO] Example supplier chart – women dresses', supplier: '[DEMO] Example supplier', basis: 'garment_flat', links: [],
    notes: 'Fictitious example to show the format. Not linked to any product. Add a product handle under “Product links” to try the comparison.',
    rows: [
      { size: 'S', chest: 46, waist: 36, hips: 49, length: 120 },
      { size: 'M', chest: 48, waist: 38, hips: 51, length: 121 },
      { size: 'L', chest: 50, waist: 40, hips: 53, length: 122 },
      { size: 'XL', chest: 53, waist: 43, hips: 56, length: 123 },
    ],
  }, user, { isDemo: true, note: 'Demo seed' });
}

// ---------- Routes ----------
export function sizeChartRouter({ need, wrap }) {
  const r = express.Router();
  r.get('/overview', need('read'), (_req, res) => res.json(overview()));
  r.get('/products', need('read'), (req, res) => res.json(evaluatedProducts({ includeRemoved: req.query.removed === '1' }).map(summaryRow)));
  r.get('/products/export', need('read'), wrap((req, res) => {
    const keys = req.query.keys ? new Set(String(req.query.keys).split(',')) : null;
    const list = evaluatedProducts().map(summaryRow).filter((x) => !keys || keys.has(x.key));
    const buf = XLSX.write(exportBook(list), { type: 'buffer', bookType: 'xlsx' });
    res.setHeader('Content-Disposition', `attachment; filename="size-chart-monitor-${nowUtc().slice(0, 10)}.xlsx"`);
    res.type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').send(buf);
  }));
  r.get('/products/:key', need('read'), wrap((req, res) => res.json(productDetail(req.params.key))));
  r.post('/products/:key/decision', need('approve'), wrap((req, res) => res.json(decide(req.params.key, req.body || {}, req.user))));

  r.get('/supplier-charts', need('read'), (req, res) => res.json(listSupplierCharts(req.query.archived === '1')));
  r.post('/supplier-charts', need('create'), wrap((req, res) => res.status(201).json(createSupplier(req.body || {}, req.user))));
  r.patch('/supplier-charts/:id', need('update'), wrap((req, res) => res.json(updateSupplier(Number(req.params.id), req.body || {}, req.user))));
  r.delete('/supplier-charts/:id', need('archive'), wrap((req, res) => {
    const row = db.prepare('SELECT * FROM sc_supplier_charts WHERE id = ? AND archived_at IS NULL').get(Number(req.params.id));
    if (!row) throw new HttpError(404, 'Supplier chart not found');
    db.prepare('UPDATE sc_supplier_charts SET archived_at = ?, archived_by = ? WHERE id = ?').run(nowUtc(), req.user.username, row.id);
    audit({ user: req.user, action: 'archive', entity: 'supplier_charts', recordId: row.id, label: JSON.parse(row.data).name, note: req.body?.reason || null });
    res.json({ ok: true });
  }));
  r.get('/supplier-charts/:id/history', need('read'), (req, res) => res.json(db.prepare("SELECT * FROM audit_log WHERE entity = 'supplier_charts' AND record_id = ? ORDER BY id DESC").all(Number(req.params.id))));
  r.get('/supplier-template', need('read'), (_req, res) => {
    res.setHeader('Content-Disposition', 'attachment; filename="supplier-size-chart-template.xlsx"');
    res.type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').send(XLSX.write(templateBook(), { type: 'buffer', bookType: 'xlsx' }));
  });
  // Upload: { fileBase64 } → parsed preview, nothing saved. The client then POSTs each chart.
  r.post('/supplier-charts/parse', need('create'), wrap((req, res) => {
    const b64 = String(req.body?.fileBase64 || '');
    if (!b64) throw new HttpError(400, 'No file received');
    res.json(parseSupplierBook(Buffer.from(b64, 'base64')));
  }));

  r.get('/settings', need('read'), (_req, res) => res.json(getSettings()));
  r.put('/settings', need('approve'), wrap((req, res) => res.json(saveSettings(req.body || {}, req.user))));

  r.get('/sync', need('read'), (_req, res) => res.json({ job, runs: db.prepare('SELECT * FROM sc_sync_runs ORDER BY id DESC LIMIT 10').all().map((x) => ({ ...x, summary: x.summary ? JSON.parse(x.summary) : null })) }));
  r.post('/sync', need('approve'), wrap(async (req, res) => {
    const { id } = await runSync({ user: req.user, mode: req.body?.mode === 'full' ? 'full' : 'changed' });
    res.status(202).json({ id, job });
  }));
  return r;
}
