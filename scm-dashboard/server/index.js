import express from 'express';
import cookieParser from 'cookie-parser';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import XLSX from 'xlsx';
import { db, nowUtc, audit, hashPassword, verifyPassword, tx } from './db.js';
import { ENTITIES, ENTITY_KEYS, ROLES, can, fieldOf } from '../shared/schema.js';
import { HttpError, listRecords, createRecord, updateRecord, archiveRecord, restoreRecord, recordHistory, getRecord, auditRow } from './records.js';
import { seedUsers, seedDemoData } from './seed.js';
import { isUsadropExport, adaptUsadrop } from './usadrop.js';
import { sizeChartRouter, seedDemoSupplierChart, startScheduler } from './sizecharts.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3001);
const SESSION_HOURS = 12;
const COOKIE = 'vn_session';

seedUsers();
seedDemoData();
seedDemoSupplierChart(db.prepare("SELECT * FROM users WHERE role = 'admin' ORDER BY id LIMIT 1").get() || { username: 'system' });

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '10mb' }));
app.use(cookieParser());

const wrap = (fn) => (req, res, next) => { try { const r = fn(req, res, next); if (r && r.catch) r.catch(next); } catch (e) { next(e); } };
const publicUser = (u) => u && { id: u.id, username: u.username, display_name: u.display_name, role: u.role, active: !!u.active, is_demo: !!u.is_demo, created_at: u.created_at, updated_at: u.updated_at, created_by: u.created_by, updated_by: u.updated_by };

// ---------- Auth ----------
app.use((req, _res, next) => {
  const token = req.cookies[COOKIE];
  if (token) {
    const s = db.prepare('SELECT * FROM sessions WHERE token = ?').get(token);
    if (s && s.expires_at > nowUtc()) {
      const u = db.prepare('SELECT * FROM users WHERE id = ? AND active = 1').get(s.user_id);
      if (u) req.user = u;
    }
  }
  next();
});
const need = (action) => (req, _res, next) => {
  if (!req.user) return next(new HttpError(401, 'Please sign in'));
  if (!can(req.user, action)) return next(new HttpError(403, 'Your role does not allow this action'));
  next();
};
const entityParam = (req, _res, next) => (ENTITIES[req.params.entity] ? next() : next(new HttpError(404, 'Unknown module')));

const attempts = new Map();
app.post('/api/auth/login', wrap((req, res) => {
  const { username = '', password = '' } = req.body || {};
  const key = `${req.ip}:${String(username).toLowerCase()}`;
  const a = attempts.get(key) || { n: 0, until: 0 };
  if (a.until > Date.now()) throw new HttpError(429, 'Too many attempts. Try again in a few minutes.');
  const u = db.prepare('SELECT * FROM users WHERE username = ? AND active = 1').get(String(username));
  if (!u || !verifyPassword(String(password), u.password_hash)) {
    a.n += 1; if (a.n >= 5) { a.until = Date.now() + 5 * 60000; a.n = 0; }
    attempts.set(key, a);
    throw new HttpError(401, 'Invalid username or password');
  }
  attempts.delete(key);
  const token = randomBytes(32).toString('hex');
  const now = nowUtc();
  db.prepare('INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?,?,?,?)').run(token, u.id, now, new Date(Date.now() + SESSION_HOURS * 3600000).toISOString());
  audit({ user: u, action: 'login' });
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: process.env.SECURE_COOKIE === 'true', maxAge: SESSION_HOURS * 3600000 });
  res.json({ user: publicUser(u) });
}));

app.post('/api/auth/logout', wrap((req, res) => {
  if (req.cookies[COOKIE]) db.prepare('DELETE FROM sessions WHERE token = ?').run(req.cookies[COOKIE]);
  if (req.user) audit({ user: req.user, action: 'logout' });
  res.clearCookie(COOKIE);
  res.json({ ok: true });
}));

app.get('/api/auth/me', (req, res) => {
  const demoUsers = db.prepare('SELECT username, role FROM users WHERE is_demo = 1 AND active = 1').all();
  res.json({ user: publicUser(req.user) || null, demoLogins: demoUsers, demoPasswordHint: process.env.DEMO_PASSWORD ? null : 'demo1234' });
});

app.post('/api/auth/password', need('read'), wrap((req, res) => {
  const { current, next } = req.body || {};
  if (!verifyPassword(String(current || ''), req.user.password_hash)) throw new HttpError(400, 'Current password is incorrect');
  if (String(next || '').length < 8) throw new HttpError(400, 'New password must be at least 8 characters');
  db.prepare('UPDATE users SET password_hash = ?, updated_at = ?, updated_by = ? WHERE id = ?').run(hashPassword(next), nowUtc(), req.user.username, req.user.id);
  audit({ user: req.user, action: 'password_change', entity: 'users', recordId: req.user.id, label: req.user.username });
  res.json({ ok: true });
}));

// ---------- Users (admin) ----------
app.get('/api/users', need('read'), (req, res) => {
  const rows = db.prepare('SELECT * FROM users ORDER BY id').all();
  res.json(can(req.user, 'manage_users') ? rows.map(publicUser) : rows.map((u) => ({ username: u.username, display_name: u.display_name })));
});
app.post('/api/users', need('manage_users'), wrap((req, res) => {
  const { username, display_name, role, password } = req.body || {};
  if (!/^[a-z0-9._-]{3,40}$/i.test(username || '')) throw new HttpError(422, 'Username: 3–40 letters, digits, . _ -');
  if (!ROLES.includes(role)) throw new HttpError(422, 'Invalid role');
  if (String(password || '').length < 8) throw new HttpError(422, 'Password must be at least 8 characters');
  if (db.prepare('SELECT 1 FROM users WHERE username = ?').get(username)) throw new HttpError(409, 'Username already exists');
  const now = nowUtc();
  const r = db.prepare(`INSERT INTO users (username, display_name, role, password_hash, created_at, updated_at, created_by, updated_by) VALUES (?,?,?,?,?,?,?,?)`)
    .run(username, display_name || username, role, hashPassword(password), now, now, req.user.username, req.user.username);
  audit({ user: req.user, action: 'user_create', entity: 'users', recordId: Number(r.lastInsertRowid), label: username, next: { username, display_name, role } });
  res.json(publicUser(db.prepare('SELECT * FROM users WHERE id = ?').get(r.lastInsertRowid)));
}));
app.patch('/api/users/:id', need('manage_users'), wrap((req, res) => {
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(req.params.id));
  if (!u) throw new HttpError(404, 'User not found');
  const { display_name, role, active, password } = req.body || {};
  const prev = {}, next = {};
  const set = (k, v) => { if (v !== undefined && v !== u[k]) { prev[k] = u[k]; next[k] = v; } };
  set('display_name', display_name);
  if (role !== undefined) { if (!ROLES.includes(role)) throw new HttpError(422, 'Invalid role'); set('role', role); }
  if (active !== undefined) set('active', active ? 1 : 0);
  if (u.id === req.user.id && (next.role && next.role !== 'admin' || next.active === 0)) throw new HttpError(400, 'You cannot demote or deactivate your own account');
  if (password) { if (String(password).length < 8) throw new HttpError(422, 'Password must be at least 8 characters'); next.password_hash = hashPassword(password); }
  if (!Object.keys(next).length) return res.json(publicUser(u));
  const cols = Object.keys(next);
  db.prepare(`UPDATE users SET ${cols.map((c) => `${c} = ?`).join(', ')}, updated_at = ?, updated_by = ? WHERE id = ?`).run(...cols.map((c) => next[c]), nowUtc(), req.user.username, u.id);
  if (next.active === 0) db.prepare('DELETE FROM sessions WHERE user_id = ?').run(u.id);
  const loggedNext = { ...next }; if (loggedNext.password_hash) { delete loggedNext.password_hash; loggedNext.password = '(reset)'; }
  audit({ user: req.user, action: 'user_update', entity: 'users', recordId: u.id, label: u.username, previous: prev, next: loggedNext });
  res.json(publicUser(db.prepare('SELECT * FROM users WHERE id = ?').get(u.id)));
}));

// ---------- Records ----------
app.get('/api/records', need('read'), (req, res) => {
  const out = {};
  for (const e of ENTITY_KEYS) out[e] = listRecords(e, { archived: req.query.archived === '1' });
  res.json(out);
});
app.get('/api/records/:entity', need('read'), entityParam, (req, res) => res.json(listRecords(req.params.entity, { archived: req.query.archived === '1' })));
app.post('/api/records/:entity', need('create'), entityParam, wrap((req, res) => res.status(201).json(createRecord(req.params.entity, req.body || {}, req.user))));
app.patch('/api/records/:entity/:id', need('update'), entityParam, wrap((req, res) => res.json(updateRecord(req.params.entity, Number(req.params.id), req.body || {}, req.user))));
app.delete('/api/records/:entity/:id', need('archive'), entityParam, wrap((req, res) => res.json(archiveRecord(req.params.entity, Number(req.params.id), req.user, req.body?.reason || null))));
app.post('/api/records/:entity/:id/restore', need('restore'), entityParam, wrap((req, res) => res.json(restoreRecord(req.params.entity, Number(req.params.id), req.user))));
app.get('/api/records/:entity/:id/history', need('read'), entityParam, wrap((req, res) => { getRecord(req.params.entity, Number(req.params.id)); res.json(recordHistory(req.params.entity, Number(req.params.id))); }));

// ---------- Import ----------
const norm = (s) => String(s).toLowerCase().replace(/\(.*?\)/g, '').replace(/[^a-z0-9]/g, '');
function mapRow(entity, row) {
  const def = ENTITIES[entity];
  const lookup = new Map();
  for (const f of def.fields) { lookup.set(norm(f.key), f.key); lookup.set(norm(f.label), f.key); }
  const out = {};
  for (const [h, v] of Object.entries(row)) {
    const k = lookup.get(norm(h));
    if (k && v !== '' && v !== null && v !== undefined) out[k] = v;
  }
  return out;
}
app.post('/api/records/:entity/import', need('import'), entityParam, wrap((req, res) => {
  const body = req.body || {};
  const { dryRun = false, fileName = null } = body;
  if (!Array.isArray(body.rows || []) || (body.rows || []).length > 5000) throw new HttpError(422, 'Provide up to 5000 rows');
  const entity = req.params.entity;
  const def = ENTITIES[entity];
  let rows = body.rows || [];
  const headers = rows.length ? Object.keys(rows[0]) : [];
  // USAdrop order exports are recognised and converted; rows already in an app record are skipped.
  let format = null, ignoredBlank = 0, duplicates = 0, matchedLabels = null;
  if (entity === 'quotations' && isUsadropExport(headers)) {
    const a = adaptUsadrop(rows);
    ignoredBlank = a.blank;
    const have = new Set(db.prepare("SELECT data FROM records WHERE entity = 'quotations'").all().map((x) => { const d = JSON.parse(x.data); return `${d.order_number}|${d.product_name}|${d.sku || ''}`; }));
    rows = a.rows.filter((r) => { const k = `${r.order_number}|${r.product_name}|${r.sku || ''}`; if (have.has(k)) { duplicates++; return false; } have.add(k); return true; });
    format = 'USAdrop order export';
    matchedLabels = ['Supplier (set to USAdrop)', 'Product name', 'Shopify order #', 'Store (from order prefix L / M / B)', 'SKU', 'Quoted cost', 'Approval status'];
  }
  const mapped = new Set(rows.map((r) => Object.keys(mapRow(entity, r))).flat());
  const unmatched = format ? headers.filter((h) => !['Store', 'Order Number', 'Order Time', 'ProductName', 'ProductRealSku', 'QuotedPrice', 'Num'].includes(h)) : headers.filter((h) => !Object.keys(mapRow(entity, { [h]: 'x' })).length);
  const results = [];
  const run = () => rows.forEach((raw, i) => {
    const data = mapRow(entity, raw);
    if (!Object.keys(data).length) { results.push({ row: i + 2, ok: false, error: 'Empty row / no matching columns', skipped: true }); return; }
    try {
      const r = createRecord(entity, data, req.user, { importing: true, note: fileName ? `Imported from ${fileName}` : 'Imported' });
      results.push({ row: i + 2, ok: true, id: r.id });
    } catch (e) { results.push({ row: i + 2, ok: false, error: e.message }); }
  });
  if (dryRun) {
    // Validate inside a transaction that is always rolled back.
    db.exec('BEGIN');
    try { run(); } finally { db.exec('ROLLBACK'); }
  } else tx(run);
  res.json({
    dryRun, total: rows.length, created: dryRun ? 0 : results.filter((r) => r.ok).length,
    valid: results.filter((r) => r.ok).length, errors: results.filter((r) => !r.ok && !r.skipped),
    skipped: results.filter((r) => r.skipped).length,
    matchedColumns: matchedLabels || [...mapped].map((k) => def.fields.find((f) => f.key === k)?.label), unmatchedColumns: unmatched,
    format, duplicatesSkipped: duplicates, blankSkipped: ignoredBlank,
  });
}));

// ---------- Export ----------
function exportRows(entity, records) {
  const def = ENTITIES[entity];
  return records.map((r) => {
    const o = { ID: r.id };
    for (const f of def.fields) {
      let v = r[f.key];
      if (f.type === 'checklist') v = f.items.map((it, i) => (v && v[it.key] ? i + 1 : null)).filter(Boolean).join(',');
      o[f.label] = v ?? '';
    }
    for (const c of def.computed) {
      let v = r.computed[c.key];
      if (c.type === 'progress' && v) v = `${v.done}/${v.total}`;
      if (c.type === 'flag') v = v ? 'Yes' : 'No';
      o[`${c.label} (calculated${c.type === 'duration' ? ', days' : ''})`] = v ?? '';
    }
    if (entity === 'quotations') o['COGS above 30%? (calculated)'] = r.computed.cogs_exceeded ? 'YES' : 'No';
    Object.assign(o, { 'Demo record': r.is_demo ? 'DEMO' : '', 'Created at (UTC)': r.created_at, 'Created by': r.created_by, 'Updated at (UTC)': r.updated_at, 'Updated by': r.updated_by, 'Archived at (UTC)': r.archived_at || '', 'Archived by': r.archived_by || '' });
    return o;
  });
}
function templateRow(entity) {
  const o = {};
  for (const f of ENTITIES[entity].fields) {
    o[f.label] = f.type === 'select' ? f.options.map((x) => x.value).join(' | ') : f.type === 'checklist' ? `item numbers, e.g. 1,2 (${f.items.length} items)` : f.type === 'datetime' ? 'YYYY-MM-DD or ISO date-time' : f.required ? '(required)' : '';
  }
  return o;
}
function send(res, wb, name, format) {
  const stamp = nowUtc().slice(0, 10);
  if (format === 'csv') {
    const csv = XLSX.utils.sheet_to_csv(wb.Sheets[wb.SheetNames[0]]);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${name}-${stamp}.csv"`);
    return res.send('﻿' + csv);
  }
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${name}-${stamp}.xlsx"`);
  res.send(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));
}
const sheet = (rows, header) => { const ws = XLSX.utils.json_to_sheet(rows, header ? { header } : undefined); ws['!cols'] = Object.keys(rows[0] || {}).map(() => ({ wch: 20 })); return ws; };

app.get('/api/export/:entity', need('read'), entityParam, wrap((req, res) => {
  const { entity } = req.params;
  const wb = XLSX.utils.book_new();
  if (req.query.template === '1') {
    XLSX.utils.book_append_sheet(wb, sheet([templateRow(entity)]), 'Template');
  } else {
    const rows = exportRows(entity, listRecords(entity, { archived: req.query.archived === '1' }));
    XLSX.utils.book_append_sheet(wb, rows.length ? sheet(rows) : XLSX.utils.aoa_to_sheet([['No records']]), ENTITIES[entity].short.slice(0, 31));
  }
  audit({ user: req.user, action: 'export', entity, note: `${req.query.template === '1' ? 'Template' : 'Data'} as ${req.query.format || 'xlsx'}` });
  send(res, wb, `vita-nostra-${entity}${req.query.template === '1' ? '-template' : ''}`, req.query.format === 'csv' ? 'csv' : 'xlsx');
}));

app.get('/api/export-all', need('read'), wrap((req, res) => {
  const wb = XLSX.utils.book_new();
  for (const e of ENTITY_KEYS) {
    const rows = exportRows(e, listRecords(e, { archived: true }));
    XLSX.utils.book_append_sheet(wb, rows.length ? sheet(rows) : XLSX.utils.aoa_to_sheet([['No records']]), ENTITIES[e].short.slice(0, 31));
  }
  const logs = db.prepare('SELECT * FROM audit_log ORDER BY id').all();
  XLSX.utils.book_append_sheet(wb, sheet(logs.map((l) => ({ ID: l.id, 'Timestamp (UTC)': l.ts, User: l.username, Action: l.action, Module: l.entity || '', 'Record ID': l.record_id ?? '', Record: l.record_label || '', 'Previous value': l.previous || '', 'New value': l.next || '', Note: l.note || '' }))), 'Activity Log');
  audit({ user: req.user, action: 'export', note: 'Full workbook' });
  send(res, wb, 'vita-nostra-scm-workbook', 'xlsx');
}));

// ---------- Audit log ----------
function auditQuery(q) {
  const where = [], args = [];
  if (q.entity) { where.push('entity = ?'); args.push(q.entity); }
  if (q.user) { where.push('username = ?'); args.push(q.user); }
  if (q.action) { where.push('action = ?'); args.push(q.action); }
  if (q.from) { where.push('ts >= ?'); args.push(q.from); }
  if (q.to) { where.push('ts <= ?'); args.push(q.to); }
  if (q.q) { where.push('(record_label LIKE ? OR previous LIKE ? OR next LIKE ? OR note LIKE ?)'); const s = `%${q.q}%`; args.push(s, s, s, s); }
  return { sql: where.length ? `WHERE ${where.join(' AND ')}` : '', args };
}
app.get('/api/audit', need('read'), (req, res) => {
  const { sql, args } = auditQuery(req.query);
  const limit = Math.min(Number(req.query.limit) || 100, 500);
  const offset = Number(req.query.offset) || 0;
  const total = db.prepare(`SELECT COUNT(*) c FROM audit_log ${sql}`).get(...args).c;
  const rows = db.prepare(`SELECT * FROM audit_log ${sql} ORDER BY id DESC LIMIT ? OFFSET ?`).all(...args, limit, offset).map(auditRow);
  const users = db.prepare('SELECT DISTINCT username FROM audit_log ORDER BY username').all().map((r) => r.username);
  const actions = db.prepare('SELECT DISTINCT action FROM audit_log ORDER BY action').all().map((r) => r.action);
  res.json({ total, rows, users, actions });
});
app.get('/api/audit/export', need('read'), wrap((req, res) => {
  const { sql, args } = auditQuery(req.query);
  const rows = db.prepare(`SELECT * FROM audit_log ${sql} ORDER BY id DESC`).all(...args);
  const label = (e, k) => (e && ENTITIES[e] ? fieldOf(e, k)?.label || k : k);
  const fmt = (e, j) => (j ? Object.entries(JSON.parse(j)).map(([k, v]) => `${label(e, k)}: ${typeof v === 'object' && v ? JSON.stringify(v) : v ?? '—'}`).join('; ') : '');
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, sheet(rows.length ? rows.map((l) => ({ 'Timestamp (UTC)': l.ts, User: l.username, Action: l.action, Module: l.entity ? (ENTITIES[l.entity]?.short || l.entity) : '', 'Record ID': l.record_id ?? '', Record: l.record_label || '', 'Previous value': fmt(l.entity, l.previous), 'New value': fmt(l.entity, l.next), Note: l.note || '' })) : [{ Info: 'No activity' }]), 'Activity Log');
  send(res, wb, 'vita-nostra-activity-log', req.query.format === 'csv' ? 'csv' : 'xlsx');
}));

// ---------- Admin ----------
app.post('/api/admin/archive-demo', need('clear_demo'), wrap((req, res) => {
  const rows = db.prepare('SELECT id, entity FROM records WHERE is_demo = 1 AND archived_at IS NULL').all();
  tx(() => rows.forEach((r) => archiveRecord(r.entity, r.id, req.user, 'Bulk archive of demo data')));
  res.json({ archived: rows.length });
}));

// ---------- Size chart monitor (read-only on Shopify) ----------
app.use('/api/sc', sizeChartRouter({ need, wrap }));

// ---------- Static client ----------
const dist = resolve(__dirname, '..', 'dist');
if (existsSync(dist)) {
  app.use(express.static(dist, { index: false, maxAge: '1h' }));
  app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(resolve(dist, 'index.html')));
}

app.use('/api', (_req, _res, next) => next(new HttpError(404, 'Not found')));
// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  const status = err.status || (err.type === 'entity.parse.failed' ? 400 : 500);
  if (status >= 500) console.error(err);
  res.status(status).json({ error: status >= 500 ? 'Internal server error' : err.message, details: err.details });
});

if (process.env.NO_LISTEN !== 'true') {
  app.listen(PORT, () => console.log(`Vita Nostra SCM API listening on http://localhost:${PORT}`));
  startScheduler();
}
export default app;
