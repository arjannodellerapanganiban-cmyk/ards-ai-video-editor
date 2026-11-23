import { db, nowUtc, audit, tx } from './db.js';
import { ENTITIES, sanitize, derive, businessRules, can } from '../shared/schema.js';

export class HttpError extends Error {
  constructor(status, message, details) { super(message); this.status = status; this.details = details; }
}

const parse = (row) => {
  if (!row) return null;
  const data = JSON.parse(row.data);
  return {
    id: row.id,
    ...data,
    computed: derive(row.entity, data),
    is_demo: !!row.is_demo,
    created_at: row.created_at,
    updated_at: row.updated_at,
    created_by: row.created_by,
    updated_by: row.updated_by,
    archived_at: row.archived_at,
    archived_by: row.archived_by,
  };
};

const labelOf = (entity, data) => String(data[ENTITIES[entity].titleField] ?? '').slice(0, 120);

export function listRecords(entity, { archived = false } = {}) {
  const rows = db.prepare(`SELECT * FROM records WHERE entity = ? ${archived ? '' : 'AND archived_at IS NULL'} ORDER BY id DESC`).all(entity);
  return rows.map(parse);
}

export function getRecord(entity, id) {
  const row = db.prepare('SELECT * FROM records WHERE entity = ? AND id = ?').get(entity, id);
  if (!row) throw new HttpError(404, 'Record not found');
  return row;
}

// Apply business-date automation. Dates already set are never overwritten.
function stampDates(entity, data, now) {
  for (const rule of ENTITIES[entity].autoDates || []) {
    if (!data[rule.field] && rule.when(data)) data[rule.field] = now;
  }
}

// Checklist items record the UTC time they were ticked; previously ticked items keep their original time.
function stampChecklists(entity, data, prev, now) {
  for (const f of ENTITIES[entity].fields.filter((x) => x.type === 'checklist')) {
    if (!data[f.key]) continue;
    const out = {};
    for (const i of f.items) {
      if (!data[f.key][i.key]) continue;
      const before = prev?.[f.key]?.[i.key];
      out[i.key] = typeof before === 'string' ? before : typeof data[f.key][i.key] === 'string' ? data[f.key][i.key] : now;
    }
    data[f.key] = out;
  }
}

export function createRecord(entity, input, user, { isDemo = false, importing = false, note = null } = {}) {
  if (!can(user, 'create')) throw new HttpError(403, 'Your role cannot create records');
  const { data, errors } = sanitize(entity, input);
  const changed = new Set(Object.keys(input));
  errors.push(...businessRules(entity, data, { user, changed, importing }));
  if (errors.length) throw new HttpError(422, errors[0], errors);
  const now = nowUtc();
  stampChecklists(entity, data, null, now);
  stampDates(entity, data, now);
  const r = db.prepare(`INSERT INTO records (entity, data, is_demo, created_at, updated_at, created_by, updated_by)
                        VALUES (?,?,?,?,?,?,?)`).run(entity, JSON.stringify(data), isDemo ? 1 : 0, now, now, user.username, user.username);
  const id = Number(r.lastInsertRowid);
  audit({ user, action: importing ? 'import' : 'create', entity, recordId: id, label: labelOf(entity, data), next: data, note });
  return parse(getRecord(entity, id));
}

export function updateRecord(entity, id, input, user) {
  if (!can(user, 'update')) throw new HttpError(403, 'Your role cannot edit records');
  const row = getRecord(entity, id);
  if (row.archived_at) throw new HttpError(409, 'Archived records are read-only. Restore it first.');
  const prev = JSON.parse(row.data);
  const { data: patch, errors } = sanitize(entity, input, { partial: true });
  if (errors.length) throw new HttpError(422, errors[0], errors);

  // Business dates are write-once. Only admins may correct one, and corrections are logged separately.
  const corrections = [];
  for (const f of ENTITIES[entity].fields.filter((x) => x.businessDate)) {
    if (!(f.key in patch)) continue;
    if (prev[f.key] && patch[f.key] !== prev[f.key]) {
      if (!can(user, 'correct_date')) throw new HttpError(403, `${f.label} is a locked historical date. Only an admin can correct it.`);
      corrections.push(f.key);
    }
  }

  const merged = { ...prev, ...patch };
  const changedKeys = new Set(Object.keys(patch).filter((k) => JSON.stringify(patch[k]) !== JSON.stringify(prev[k])));
  const ruleErrors = businessRules(entity, merged, { user, changed: changedKeys });
  if (ruleErrors.length) throw new HttpError(422, ruleErrors[0], ruleErrors);

  const now = nowUtc();
  stampChecklists(entity, merged, prev, now);
  stampDates(entity, merged, now);

  const before = {}, after = {};
  for (const k of new Set([...Object.keys(prev), ...Object.keys(merged)])) {
    if (JSON.stringify(prev[k] ?? null) !== JSON.stringify(merged[k] ?? null)) { before[k] = prev[k] ?? null; after[k] = merged[k] ?? null; }
  }
  if (!Object.keys(after).length) return parse(row);

  tx(() => {
    db.prepare('UPDATE records SET data = ?, updated_at = ?, updated_by = ? WHERE id = ?').run(JSON.stringify(merged), now, user.username, id);
    const label = labelOf(entity, merged);
    const plain = Object.keys(after).filter((k) => !corrections.includes(k));
    if (plain.length) {
      audit({ user, action: 'update', entity, recordId: id, label,
        previous: Object.fromEntries(plain.map((k) => [k, before[k]])), next: Object.fromEntries(plain.map((k) => [k, after[k]])) });
    }
    for (const k of corrections) {
      audit({ user, action: 'correct_date', entity, recordId: id, label, previous: { [k]: before[k] }, next: { [k]: after[k] }, note: input._correction_reason || null });
    }
  });
  return parse(getRecord(entity, id));
}

export function archiveRecord(entity, id, user, note = null) {
  if (!can(user, 'archive')) throw new HttpError(403, 'Only admins can archive (delete) records');
  const row = getRecord(entity, id);
  if (row.archived_at) return parse(row);
  const now = nowUtc();
  db.prepare('UPDATE records SET archived_at = ?, archived_by = ?, updated_at = ?, updated_by = ? WHERE id = ?').run(now, user.username, now, user.username, id);
  audit({ user, action: 'archive', entity, recordId: id, label: labelOf(entity, JSON.parse(row.data)), previous: { archived: false }, next: { archived: true }, note });
  return parse(getRecord(entity, id));
}

export function restoreRecord(entity, id, user) {
  if (!can(user, 'restore')) throw new HttpError(403, 'Only admins can restore records');
  const row = getRecord(entity, id);
  if (!row.archived_at) return parse(row);
  const now = nowUtc();
  db.prepare('UPDATE records SET archived_at = NULL, archived_by = NULL, updated_at = ?, updated_by = ? WHERE id = ?').run(now, user.username, id);
  audit({ user, action: 'restore', entity, recordId: id, label: labelOf(entity, JSON.parse(row.data)), previous: { archived: true }, next: { archived: false } });
  return parse(getRecord(entity, id));
}

export function recordHistory(entity, id) {
  return db.prepare('SELECT * FROM audit_log WHERE entity = ? AND record_id = ? ORDER BY id DESC').all(entity, id).map(auditRow);
}

export const auditRow = (r) => ({ ...r, previous: r.previous ? JSON.parse(r.previous) : null, next: r.next ? JSON.parse(r.next) : null });
