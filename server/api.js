// JSON API: magic-link sign-in, 30-day sessions, and each user's block list + saved products.
import { createHash, randomBytes } from 'node:crypto';
import { enabled, q } from './db.js';
import { mailReady, sendLoginLink } from './mailer.js';
import { K } from '../js/rules.js';

const SESSION_DAYS = 30;
const TOKEN_MINUTES = 15;
const COOKIE = 'o2e_session';
const MAX_BODY = 64 * 1024;
const MAX_ITEMS = 300;
const MAX_PRODUCTS = 2000;

const sha256 = s => createHash('sha256').update(s).digest('hex');
const newSecret = () => randomBytes(32).toString('base64url');
const EMAIL_RE = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[a-z]{2,}$/i;

// ------------------------------------------------------------------ helpers
function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  res.end(body === undefined ? '' : JSON.stringify(body));
}

async function readJson(req) {
  const type = req.headers['content-type'] || '';
  if (!type.startsWith('application/json')) throw httpError(415, 'Send JSON');
  let size = 0; const chunks = [];
  for await (const c of req) { size += c.length; if (size > MAX_BODY) throw httpError(413, 'Too large'); chunks.push(c); }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch { throw httpError(400, 'Bad JSON'); }
}

function httpError(status, message) { const e = new Error(message); e.status = status; return e; }

function cookies(req) {
  const out = {};
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('='); if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

const isSecure = req => (req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https' || process.env.NODE_ENV === 'production';

function sessionCookie(req, value, maxAge) {
  return `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}` + (isSecure(req) ? '; Secure' : '');
}

function appUrl(req) {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/$/, '');
  const proto = (req.headers['x-forwarded-proto'] || 'http').split(',')[0].trim();
  return `${proto}://${req.headers.host}`;
}

function clientIp(req) {
  return (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress || '';
}

// Cross-site form posts can't send JSON without a CORS preflight, and we also check Origin.
function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try { return new URL(origin).host === req.headers.host; } catch { return false; }
}

// Simple in-memory limiter for requests per IP (the per-email limit lives in the database).
const hits = new Map();
function limited(key, max, windowMs) {
  const now = Date.now();
  const arr = (hits.get(key) || []).filter(t => now - t < windowMs);
  arr.push(now); hits.set(key, arr);
  if (hits.size > 10000) hits.clear();
  return arr.length > max;
}

// ------------------------------------------------------------------ validation
function cleanItems(items) {
  if (!Array.isArray(items)) throw httpError(400, 'items must be a list');
  const out = []; const seen = new Set();
  for (const it of items.slice(0, MAX_ITEMS)) {
    let v = null;
    if (it && typeof it.k === 'string' && K[it.k]) v = { k: it.k };
    else if (it && typeof it.c === 'string') {
      const c = it.c.trim().toLowerCase().slice(0, 60);
      if (c) v = { c };
    }
    if (!v) continue;
    const key = v.k ? 'k:' + v.k : 'c:' + v.c;
    if (!seen.has(key)) { seen.add(key); out.push(v); }
  }
  return out;
}

const str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
function cleanProduct(code, p) {
  if (!/^\d{8,14}$/.test(code)) throw httpError(400, 'Bad barcode');
  if (!p || typeof p.text !== 'string' || !p.text.trim()) throw httpError(400, 'Missing ingredients');
  return { code, name: str(p.name, 200), brand: str(p.brand, 120), img: /^https:\/\//.test(p.img || '') ? str(p.img, 500) : '', text: str(p.text, 8000), source: 'you', at: Number(p.at) || Date.now() };
}

// ------------------------------------------------------------------ sessions
async function currentUser(req) {
  const sid = cookies(req)[COOKIE];
  if (!sid) return null;
  const { rows } = await q(
    `update sessions set last_seen_at = now() where id_hash = $1 and expires_at > now()
     returning user_id, expires_at`, [sha256(sid)]);
  if (!rows[0]) return null;
  const u = await q('select id, email from users where id = $1', [rows[0].user_id]);
  return u.rows[0] ? { ...u.rows[0], sessionExpires: rows[0].expires_at } : null;
}

async function loadData(userId) {
  const [l, p] = await Promise.all([
    q('select items, updated_at from block_lists where user_id = $1', [userId]),
    q('select data from saved_products where user_id = $1 order by updated_at desc limit $2', [userId, MAX_PRODUCTS]),
  ]);
  return { list: l.rows[0] ? l.rows[0].items : null, products: p.rows.map(r => r.data) };
}

// ------------------------------------------------------------------ routes
export async function handleApi(req, res, path) {
  try {
    if (!enabled) return send(res, 503, { error: 'accounts_disabled' });
    if (req.method !== 'GET' && !sameOrigin(req)) return send(res, 403, { error: 'bad_origin' });

    // Ask for a magic link.
    if (path === '/api/auth/request' && req.method === 'POST') {
      const body = await readJson(req);
      const email = String(body.email || '').trim().toLowerCase();
      if (email.length > 254 || !EMAIL_RE.test(email)) return send(res, 400, { error: 'bad_email' });
      if (!mailReady()) return send(res, 503, { error: 'mail_disabled' });
      const ip = clientIp(req);
      if (limited('ip:' + ip, 20, 60 * 60 * 1000)) return send(res, 429, { error: 'slow_down' });
      const recent = await q(`select count(*)::int as n from login_tokens where email = $1 and created_at > now() - interval '1 hour'`, [email]);
      if (recent.rows[0].n >= 5) return send(res, 429, { error: 'slow_down' });

      const token = newSecret();
      await q(`insert into login_tokens (token_hash, email, expires_at, ip) values ($1, $2, now() + ($3 || ' minutes')::interval, $4)`,
        [sha256(token), email, String(TOKEN_MINUTES), ip]);
      // The link opens the app, which then POSTs the token. Link scanners that only GET won't use it up.
      try { await sendLoginLink(email, `${appUrl(req)}/?login=${token}`); }
      catch (e) { console.error('Mail error', e.message); return send(res, 502, { error: 'mail_failed' }); }
      return send(res, 200, { ok: true });
    }

    // Exchange a magic-link token for a 30-day session.
    if (path === '/api/auth/verify' && req.method === 'POST') {
      const body = await readJson(req);
      const token = String(body.token || '');
      if (!token || token.length > 100) return send(res, 400, { error: 'bad_link' });
      const { rows } = await q(
        `update login_tokens set used_at = now()
         where token_hash = $1 and used_at is null and expires_at > now()
         returning email`, [sha256(token)]);
      if (!rows[0]) return send(res, 400, { error: 'bad_link' });
      const email = rows[0].email;
      const u = await q(
        `insert into users (email, last_login_at) values ($1, now())
         on conflict (email) do update set last_login_at = now() returning id, email`, [email]);
      const user = u.rows[0];
      const sid = newSecret();
      await q(`insert into sessions (id_hash, user_id, expires_at, user_agent) values ($1, $2, now() + interval '${SESSION_DAYS} days', $3)`,
        [sha256(sid), user.id, str(req.headers['user-agent'], 300)]);
      const data = await loadData(user.id);
      return send(res, 200, { user: { email: user.email }, ...data },
        { 'Set-Cookie': sessionCookie(req, sid, SESSION_DAYS * 24 * 3600) });
    }

    if (path === '/api/auth/logout' && req.method === 'POST') {
      const sid = cookies(req)[COOKIE];
      if (sid) await q('delete from sessions where id_hash = $1', [sha256(sid)]);
      return send(res, 200, { ok: true }, { 'Set-Cookie': sessionCookie(req, '', 0) });
    }

    // Shared products: anyone can read (no sign-in needed).
    const sm = path.match(/^\/api\/shared\/(\d{8,14})$/);
    if (sm && req.method === 'GET') {
      if (limited('shared:' + clientIp(req), 300, 60 * 60 * 1000)) return send(res, 429, { error: 'slow_down' });
      const { rows } = await q('select code, name, brand, text, created_at, updated_at, edits from shared_products where code = $1', [sm[1]]);
      if (!rows[0]) return send(res, 404, { error: 'not_found' });
      return send(res, 200, { product: rows[0] });
    }

    // Add to the shared database. Anyone can add a barcode that isn't there yet;
    // changing an existing entry needs a signed-in user (that's how Fix works).
    if (sm && req.method === 'POST') {
      const user = await currentUser(req);
      const key = user ? 'share:u' + user.id : 'share:ip' + clientIp(req);
      if (limited(key, user ? 60 : 20, 60 * 60 * 1000)) return send(res, 429, { error: 'slow_down' });
      const p = cleanProduct(sm[1], await readJson(req));
      if (user) {
        await q(`insert into shared_products (code, name, brand, text, created_by, updated_by) values ($1, $2, $3, $4, $5, $5)
                 on conflict (code) do update set
                   name = coalesce(nullif(excluded.name, ''), shared_products.name),
                   brand = coalesce(nullif(excluded.brand, ''), shared_products.brand),
                   text = excluded.text, updated_by = excluded.updated_by, updated_at = now(),
                   edits = shared_products.edits + 1`, [p.code, p.name, p.brand, p.text, user.id]);
        return send(res, 200, { shared: true });
      }
      const r = await q(`insert into shared_products (code, name, brand, text) values ($1, $2, $3, $4)
                         on conflict (code) do nothing returning code`, [p.code, p.name, p.brand, p.text]);
      return send(res, 200, { shared: r.rowCount > 0, exists: r.rowCount === 0 });
    }

    // Everything below needs a signed-in user.
    const user = await currentUser(req);

    if (path === '/api/me' && req.method === 'GET') {
      if (!user) return send(res, 200, { user: null, mail: mailReady() });
      return send(res, 200, { user: { email: user.email, sessionExpires: user.sessionExpires } });
    }
    if (!user) return send(res, 401, { error: 'signed_out' });

    if (path === '/api/data' && req.method === 'GET') {
      return send(res, 200, await loadData(user.id));
    }

    if (path === '/api/list' && req.method === 'PUT') {
      const body = await readJson(req);
      const items = cleanItems(body.items);
      await q(`insert into block_lists (user_id, items, updated_at) values ($1, $2, now())
               on conflict (user_id) do update set items = excluded.items, updated_at = now()`, [user.id, JSON.stringify(items)]);
      return send(res, 200, { list: items });
    }

    const pm = path.match(/^\/api\/products\/(\d{8,14})$/);
    if (pm && req.method === 'PUT') {
      const body = await readJson(req);
      const p = cleanProduct(pm[1], body);
      await q(`insert into saved_products (user_id, code, data, updated_at) values ($1, $2, $3, now())
               on conflict (user_id, code) do update set data = excluded.data, updated_at = now()`, [user.id, p.code, JSON.stringify({ ...p, share: !!body.share })]);
      return send(res, 200, { ok: true });
    }
    if (path === '/api/products' && req.method === 'DELETE') {
      await q('delete from saved_products where user_id = $1', [user.id]);
      return send(res, 200, { ok: true });
    }

    return send(res, 404, { error: 'not_found' });
  } catch (e) {
    if (e.status) return send(res, e.status, { error: e.message });
    console.error('API error', path, e);
    return send(res, 500, { error: 'server_error' });
  }
}
