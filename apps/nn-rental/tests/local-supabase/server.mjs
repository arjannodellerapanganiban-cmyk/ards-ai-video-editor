// LOCAL TESTING ONLY — a small stand-in for the parts of the Supabase API this app uses,
// backed by a real PostgreSQL database running the real migrations:
//   POST /rest/v1/rpc/:fn            (PostgREST-style RPC, role + JWT claims set per request, RLS applies)
//   POST /auth/v1/token, GET /auth/v1/user, POST /auth/v1/logout   (email + password admin login)
//   POST|PUT|DELETE /storage/v1/object/..., GET /storage/v1/object/public/...  (writes go through storage RLS)
//   POST /functions/v1/:name         (proxied to the notify Edge Function running in Deno)
// It also serves ./public on WEB_PORT. In production you use a real Supabase project instead.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import pg from 'pg';

const here = path.dirname(new URL(import.meta.url).pathname);
const root = path.resolve(here, '../..');
const API_PORT = +(process.env.API_PORT || 54321);
const WEB_PORT = +(process.env.WEB_PORT || 8080);
const FN_URL = process.env.FN_URL || 'http://127.0.0.1:54330';
const SECRET = process.env.JWT_SECRET || 'local-test-secret-not-for-production';
const DATA = path.join(root, 'tests/.data/storage');
const pool = new pg.Pool({ host: process.env.PGHOST || '/tmp', port: +(process.env.PGPORT || 54329), user: process.env.PGUSER || 'postgres', database: process.env.PGDATABASE || 'nn_local' });

const b64u = b => Buffer.from(b).toString('base64url');
export function sign(payload) {
  const h = b64u(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const p = b64u(JSON.stringify(payload));
  return `${h}.${p}.${crypto.createHmac('sha256', SECRET).update(`${h}.${p}`).digest('base64url')}`;
}
function verify(token) {
  const [h, p, s] = String(token || '').split('.');
  if (!s) return null;
  const good = crypto.createHmac('sha256', SECRET).update(`${h}.${p}`).digest('base64url');
  if (s.length !== good.length || !crypto.timingSafeEqual(Buffer.from(s), Buffer.from(good))) return null;
  const claims = JSON.parse(Buffer.from(p, 'base64url').toString());
  if (claims.exp && claims.exp < Date.now() / 1000) return null;
  return claims;
}
export const ANON_KEY = sign({ role: 'anon', iss: 'local' });
export const SERVICE_KEY = sign({ role: 'service_role', iss: 'local' });

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-upsert, prefer, accept-profile, content-profile, cache-control',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
};
const send = (res, status, body, headers = {}) => {
  res.writeHead(status, { ...cors, 'Content-Type': 'application/json', ...headers });
  res.end(body === undefined ? '' : JSON.stringify(body));
};
const readBody = req => new Promise((ok, bad) => { const c = []; req.on('data', d => c.push(d)); req.on('end', () => ok(Buffer.concat(c))); req.on('error', bad); });

function claimsOf(req) {
  const auth = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  return verify(auth) || verify(req.headers.apikey) || null;
}

async function withRole(claims, fn) {
  const c = await pool.connect();
  try {
    await c.query('begin');
    await c.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(claims)]);
    await c.query(`set local role ${claims.role === 'service_role' ? 'service_role' : claims.role === 'authenticated' ? 'authenticated' : 'anon'}`);
    const r = await fn(c);
    await c.query('commit');
    return r;
  } catch (e) { await c.query('rollback').catch(() => {}); throw e; }
  finally { c.release(); }
}

const argCache = new Map();
async function fnArgs(name) {
  if (argCache.has(name)) return argCache.get(name);
  const r = await pool.query(`select p.proargnames as names, array(select format_type(t, null) from unnest(p.proargtypes) t) as types
                                from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname='public' and p.proname=$1`, [name]);
  if (!r.rows.length) return null;
  const v = { names: r.rows[0].names || [], types: r.rows[0].types };
  argCache.set(name, v); return v;
}
const pgError = (e) => ({ code: e.code, message: e.message, details: e.detail || null, hint: e.hint || null });

async function rpc(req, res, name) {
  const claims = claimsOf(req);
  if (!claims) return send(res, 401, { message: 'Invalid API key' });
  const meta = await fnArgs(name);
  if (!meta) return send(res, 404, { code: 'PGRST202', message: `Could not find the function public.${name}` });
  const body = (await readBody(req)).toString() || '{}';
  const args = JSON.parse(body);
  const keys = Object.keys(args);
  const parts = keys.map((k, i) => {
    const idx = meta.names.indexOf(k);
    if (idx < 0) throw Object.assign(new Error(`unknown argument ${k}`), { code: 'PGRST202' });
    return `${k} => $${i + 1}::${meta.types[idx]}`;
  });
  const vals = keys.map(k => (args[k] !== null && typeof args[k] === 'object') ? JSON.stringify(args[k]) : args[k]);
  try {
    const out = await withRole(claims, c => c.query(`select public.${name}(${parts.join(', ')}) as r`, vals));
    const r = out.rows[0].r;
    return r === null || r === undefined ? send(res, 200, null) : send(res, 200, r);
  } catch (e) {
    const status = e.code === '42501' ? (claims.role === 'anon' ? 401 : 403) : 400;
    return send(res, status, pgError(e));
  }
}

function session(user) {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const access = sign({ sub: user.id, email: user.email, role: 'authenticated', aud: 'authenticated', exp });
  const u = { id: user.id, email: user.email, aud: 'authenticated', role: 'authenticated', app_metadata: { provider: 'email' }, user_metadata: {}, created_at: user.created_at };
  return { access_token: access, token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: b64u(JSON.stringify({ sub: user.id, n: crypto.randomUUID() })), user: u };
}

async function auth(req, res, url) {
  if (url.pathname === '/auth/v1/token') {
    const body = JSON.parse((await readBody(req)).toString() || '{}');
    const grant = url.searchParams.get('grant_type');
    let user;
    if (grant === 'password') {
      const r = await pool.query(`select id, email, created_at from auth.users where lower(email)=lower($1) and encrypted_password = crypt($2, encrypted_password)`, [body.email || '', body.password || '']);
      user = r.rows[0];
      if (!user) return send(res, 400, { error: 'invalid_grant', error_description: 'Invalid login credentials', code: 400, msg: 'Invalid login credentials' });
    } else if (grant === 'refresh_token') {
      try { const sub = JSON.parse(Buffer.from(body.refresh_token, 'base64url').toString()).sub; user = (await pool.query(`select id,email,created_at from auth.users where id=$1`, [sub])).rows[0]; } catch { /* bad token */ }
      if (!user) return send(res, 400, { error: 'invalid_grant', error_description: 'Invalid Refresh Token' });
    } else return send(res, 400, { error: 'unsupported_grant_type' });
    return send(res, 200, session(user));
  }
  if (url.pathname === '/auth/v1/user') {
    const c = claimsOf(req);
    if (!c?.sub) return send(res, 401, { msg: 'invalid JWT' });
    const u = (await pool.query(`select id,email,created_at from auth.users where id=$1`, [c.sub])).rows[0];
    return u ? send(res, 200, session(u).user) : send(res, 401, { msg: 'user not found' });
  }
  if (url.pathname === '/auth/v1/logout') { res.writeHead(204, cors); return res.end(); }
  return send(res, 404, { msg: 'not found' });
}

async function storage(req, res, url) {
  const sm = url.pathname.match(/^\/storage\/v1\/object\/sign\/([^/]+)\/(.+)$/);
  if (sm) { // signed URLs for private buckets (admin receipt viewing)
    const [, bucket, objPath] = sm; const name = decodeURIComponent(objPath);
    const file = path.join(DATA, bucket, name);
    if (req.method === 'GET') {
      const c = verify(url.searchParams.get('token'));
      if (!c || c.bucket !== bucket || c.name !== name || !fs.existsSync(file)) return send(res, 400, { message: 'Invalid signature' });
      res.writeHead(200, { ...cors, 'Content-Type': 'image/' + (path.extname(file).slice(1) === 'jpg' ? 'jpeg' : path.extname(file).slice(1)) });
      return fs.createReadStream(file).pipe(res);
    }
    const claims = claimsOf(req);
    const { expiresIn = 60 } = JSON.parse((await readBody(req)).toString() || '{}');
    const seen = await withRole(claims || { role: 'anon' }, c => c.query(`select 1 from storage.objects where bucket_id=$1 and name=$2`, [bucket, name]));
    if (!seen.rows.length) return send(res, 400, { statusCode: '404', error: 'not_found', message: 'Object not found' });
    const token = sign({ bucket, name, exp: Math.floor(Date.now() / 1000) + expiresIn });
    return send(res, 200, { signedURL: `/object/sign/${bucket}/${encodeURIComponent(name).replace(/%2F/g, '/')}?token=${token}` });
  }
  const m = url.pathname.match(/^\/storage\/v1\/object\/(public\/)?([^/]+)\/?(.*)$/);
  if (!m) return send(res, 404, { message: 'not found' });
  const [, isPublic, bucket, rawPath] = m;
  const objPath = decodeURIComponent(rawPath);
  if (objPath.includes('..')) return send(res, 400, { message: 'bad path' });
  const file = path.join(DATA, bucket, objPath);
  if (req.method === 'GET' && isPublic) {
    const b = (await pool.query(`select public from storage.buckets where id=$1`, [bucket])).rows[0];
    if (!b?.public || !fs.existsSync(file)) return send(res, 404, { message: 'Object not found' });
    const type = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' }[path.extname(file).toLowerCase()] || 'application/octet-stream';
    res.writeHead(200, { ...cors, 'Content-Type': type, 'Cache-Control': 'public, max-age=60' });
    return fs.createReadStream(file).pipe(res);
  }
  const claims = claimsOf(req);
  if (!claims) return send(res, 401, { message: 'Invalid JWT' });
  if (req.method === 'POST' || req.method === 'PUT') {
    const raw = await readBody(req);
    let data = raw, type = req.headers['content-type'] || '';
    if (type.startsWith('multipart/form-data')) {
      const fd = await new Request('http://x', { method: 'POST', headers: { 'content-type': type }, body: raw }).formData();
      const f = [...fd.values()].find(v => typeof v === 'object');
      data = Buffer.from(await f.arrayBuffer()); type = f.type;
    }
    const bk = (await pool.query(`select * from storage.buckets where id=$1`, [bucket])).rows[0];
    if (!bk) return send(res, 404, { message: 'Bucket not found' });
    if (bk.file_size_limit && data.length > bk.file_size_limit) return send(res, 413, { statusCode: '413', error: 'Payload too large', message: 'The object exceeded the maximum allowed size' });
    if (bk.allowed_mime_types?.length && !bk.allowed_mime_types.includes(type)) return send(res, 415, { statusCode: '415', error: 'invalid_mime_type', message: `mime type ${type} is not supported` });
    try {
      await withRole(claims, c => c.query(
        req.headers['x-upsert'] === 'true'
          ? `insert into storage.objects(bucket_id,name,metadata) values ($1,$2,$3) on conflict (bucket_id,name) do update set updated_at=now(), metadata=excluded.metadata`
          : `insert into storage.objects(bucket_id,name,metadata) values ($1,$2,$3)`, [bucket, objPath, JSON.stringify({ mimetype: type, size: data.length })]));
    } catch (e) { return send(res, e.code === '42501' ? 403 : 400, { statusCode: '403', error: 'Unauthorized', message: e.code === '42501' ? 'new row violates row-level security policy' : e.message }); }
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, data);
    return send(res, 200, { Key: `${bucket}/${objPath}`, Id: crypto.randomUUID() });
  }
  if (req.method === 'DELETE') {
    const { prefixes = [] } = JSON.parse((await readBody(req)).toString() || '{}');
    try {
      const del = await withRole(claims, c => c.query(`delete from storage.objects where bucket_id=$1 and name = any($2) returning name`, [bucket, prefixes]));
      for (const r of del.rows) fs.rmSync(path.join(DATA, bucket, r.name), { force: true });
      return send(res, 200, del.rows.map(r => ({ name: r.name })));
    } catch (e) { return send(res, 400, { message: e.message }); }
  }
  return send(res, 405, { message: 'method not allowed' });
}

async function functions(req, res, url) {
  const body = await readBody(req);
  try {
    const r = await fetch(FN_URL + '/' + url.pathname.split('/').pop(), { method: 'POST', headers: { 'content-type': 'application/json', authorization: req.headers.authorization || '' }, body });
    res.writeHead(r.status, { ...cors, 'Content-Type': 'application/json' });
    return res.end(await r.text());
  } catch { return send(res, 503, { error: 'function not running' }); }
}

const api = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (req.method === 'OPTIONS') { res.writeHead(204, { ...cors, 'Access-Control-Allow-Headers': req.headers['access-control-request-headers'] || cors['Access-Control-Allow-Headers'] }); return res.end(); }
    if (url.pathname.startsWith('/rest/v1/rpc/') && req.method === 'POST') return await rpc(req, res, url.pathname.split('/').pop());
    if (url.pathname.startsWith('/auth/v1/')) return await auth(req, res, url);
    if (url.pathname.startsWith('/storage/v1/')) return await storage(req, res, url);
    if (url.pathname.startsWith('/functions/v1/')) return await functions(req, res, url);
    return send(res, 404, { message: 'not found' });
  } catch (e) { console.error(e); send(res, 500, { message: String(e.message || e) }); }
});

const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.json': 'application/json', '.ico': 'image/x-icon' };
const web = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/js/config.js') { // point the site at this local API
    res.writeHead(200, { 'Content-Type': 'text/javascript', 'Cache-Control': 'no-store' });
    return res.end(`window.APP_CONFIG = ${JSON.stringify({ supabaseUrl: `http://localhost:${API_PORT}`, supabaseAnonKey: ANON_KEY, theme: process.env.THEME || 'brand' })};`);
  }
  let p = path.join(root, 'public', decodeURIComponent(url.pathname));
  if (!p.startsWith(path.join(root, 'public'))) { res.writeHead(403); return res.end(); }
  if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, 'index.html');
  if (!fs.existsSync(p)) { res.writeHead(404); return res.end('not found'); }
  const sec = {};
  if (path.extname(p) === '.html') { // same security headers as public/_headers, pointed at the local API
    const hdr = fs.readFileSync(path.join(root, 'public/_headers'), 'utf8');
    const csp = (hdr.match(/Content-Security-Policy: (.*)/) || [])[1];
    if (csp) sec['Content-Security-Policy'] = csp.replace(/https:\/\/[a-z0-9]+\.supabase\.co/g, `http://localhost:${API_PORT}`);
    sec['X-Frame-Options'] = 'DENY'; sec['X-Content-Type-Options'] = 'nosniff';
  }
  res.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'application/octet-stream', 'Cache-Control': 'no-store', ...sec });
  fs.createReadStream(p).pipe(res);
});

if (process.argv[1] === new URL(import.meta.url).pathname) {
  api.listen(API_PORT, () => console.log(`local API  http://localhost:${API_PORT}`));
  web.listen(WEB_PORT, () => console.log(`website    http://localhost:${WEB_PORT}  (admin: /admin.html)`));
  console.log('SERVICE_KEY=' + SERVICE_KEY);
}
