// JSON API: email sign-in (6-digit code or magic link), 1-year rolling sessions, and each user's block list + saved products.
import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { enabled, ready, q } from './db.js';
import { mailReady, sendLoginEmail } from './mailer.js';
import { K } from '../js/rules.js';
import { lookupUsda } from './usda.js';

// Sessions last a year and renew whenever the app is opened, so people rarely sign in again.
const SESSION_DAYS = 365;
const RENEW_AFTER_DAYS = 7;   // push the expiry forward at most once a week
const MAX_CODE_TRIES = 5;     // wrong codes allowed per emailed code
const TOKEN_MINUTES = 15;
const COOKIE = 'o2e_session';
const MAX_BODY = 64 * 1024;
const MAX_ITEMS = 300;
const MAX_PRODUCTS = 2000;

const sha256 = s => createHash('sha256').update(s).digest('hex');
const newSecret = () => randomBytes(32).toString('base64url');
const newCode = () => String(randomInt(0, 1000000)).padStart(6, '0');
const codeHash = (email, code) => sha256(email + ':' + code);
const sameHash = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const EMAIL_RE = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[a-z]{2,}$/i;

// App Store review account: Apple's reviewer can't read our sign-in emails, so one fixed address
// signs in with a fixed 6-digit code instead. Off unless both REVIEW_EMAIL and REVIEW_CODE are set
// on the server (the code never lives in the repo). It's an ordinary account otherwise.
const REVIEW_EMAIL = String(process.env.REVIEW_EMAIL || '').trim().toLowerCase();
const REVIEW_CODE = String(process.env.REVIEW_CODE || '').trim();
const reviewOn = EMAIL_RE.test(REVIEW_EMAIL) && /^\d{6}$/.test(REVIEW_CODE);
if ((REVIEW_EMAIL || REVIEW_CODE) && !reviewOn) console.warn('[auth] review login off: REVIEW_EMAIL must be an email and REVIEW_CODE exactly 6 digits');
const isReviewer = email => reviewOn && email === REVIEW_EMAIL;

// ------------------------------------------------------------------ helpers
function send(res, status, body, headers = {}) {
  if (res.headersSent || res.destroyed) return; // already answered, or the phone hung up
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  res.end(body === undefined ? '' : JSON.stringify(body));
}

async function readJson(req) {
  const type = req.headers['content-type'] || '';
  if (!type.startsWith('application/json')) throw httpError(415, 'Send JSON');
  let size = 0; const chunks = [];
  for await (const c of req) { size += c.length; if (size > MAX_BODY) throw httpError(413, 'Too large'); chunks.push(c); }
  let body;
  try { body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch { throw httpError(400, 'Bad JSON'); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw httpError(400, 'Send a JSON object');
  return body;
}

function httpError(status, message) { const e = new Error(message); e.status = status; return e; }

function cookies(req) {
  const out = {};
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('='); if (i > 0) {
      const v = part.slice(i + 1).trim();
      try { out[part.slice(0, i).trim()] = decodeURIComponent(v); } catch { out[part.slice(0, i).trim()] = v; } // not ours, or damaged
    }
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
// Postgres refuses NUL characters and half emoji (which cutting a text to length can leave behind).
export const storable = s => s.replace(/\0/g, '').replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '');
function cleanItems(items) {
  if (!Array.isArray(items)) throw httpError(400, 'items must be a list');
  const out = []; const seen = new Set();
  for (const it of items.slice(0, MAX_ITEMS)) {
    let v = null;
    if (it && typeof it.k === 'string' && K[it.k]) v = { k: it.k };
    else if (it && typeof it.c === 'string') {
      const c = storable(it.c.trim().toLowerCase().slice(0, 60)).trim();
      if (c) v = { c };
    }
    if (!v) continue;
    const key = v.k ? 'k:' + v.k : 'c:' + v.c;
    if (!seen.has(key)) { seen.add(key); out.push(v); }
  }
  return out;
}

const str = (v, n) => (typeof v === 'string' ? storable(v.slice(0, n)) : '');
const strList = v => Array.isArray(v) ? v.filter(x => typeof x === 'string').slice(0, 40).map(x => str(x, 80)) : [];
// Saved products: ones you typed in (source 'you') and ones you starred (any source, star: true).
function cleanProduct(code, p) {
  if (!/^\d{8,14}$/.test(code)) throw httpError(400, 'Bad barcode');
  if (!p || !str(p.text, 8000).trim()) throw httpError(400, 'Missing ingredients');
  return { code, name: str(p.name, 200), brand: str(p.brand, 120), img: /^https:\/\//.test(p.img || '') ? str(p.img, 500) : '', text: str(p.text, 8000),
    source: ['off', 'usda', 'shared'].includes(p.source) ? p.source : 'you', at: Number(p.at) || Date.now(), seen: Number(p.seen) || undefined, star: !!p.star,
    allergens: strList(p.allergens), traces: strList(p.traces), nonVeg: !!p.nonVeg, foreign: !!p.foreign, photo: !!p.photo, unread: strList(p.unread),
    fdcId: Number.isInteger(p.fdcId) ? p.fdcId : undefined, updated: Number(p.updated) || undefined };
}

// ------------------------------------------------------------------ sessions
// Looks up the signed-in user. With res, also renews the session (rolling expiry) and its cookie.
async function currentUser(req, res) {
  const sid = cookies(req)[COOKIE];
  if (!sid) return null;
  const { rows } = await q(
    `update sessions set last_seen_at = now(),
       expires_at = case when $2::boolean and expires_at < now() + ($3 || ' days')::interval
                         then now() + ($4 || ' days')::interval else expires_at end
     where id_hash = $1 and expires_at > now()
     returning user_id, expires_at`, [sha256(sid), !!res, String(SESSION_DAYS - RENEW_AFTER_DAYS), String(SESSION_DAYS)]);
  if (!rows[0]) {
    // Diagnostics: the browser sent a cookie but there's no live session for it (Railway logs).
    if (res) console.log('[auth] cookie sent but no live session; ua=' + str(req.headers['user-agent'], 160));
    return null;
  }
  const u = await q('select id, email from users where id = $1', [rows[0].user_id]);
  if (!u.rows[0]) return null;
  if (res) {
    const left = Math.max(0, Math.floor((new Date(rows[0].expires_at) - Date.now()) / 1000));
    res.setHeader('Set-Cookie', sessionCookie(req, sid, left));
  }
  return { ...u.rows[0], sessionExpires: rows[0].expires_at };
}

async function startSession(req, res, email) {
  const u = await q(
    `insert into users (email, last_login_at) values ($1, now())
     on conflict (email) do update set last_login_at = now() returning id, email`, [email]);
  const user = u.rows[0];
  const sid = newSecret();
  // device: a second key for the same session that the app keeps in its own storage. Some browsers
  // (private tabs, in-app browsers, some iPhone home-screen apps) throw cookies away when closed;
  // with this key the app can quietly get a new cookie instead of asking for a new code.
  const device = newSecret();
  await q(`insert into sessions (id_hash, user_id, expires_at, user_agent, device_hash) values ($1, $2, now() + ($3 || ' days')::interval, $4, $5)`,
    [sha256(sid), user.id, String(SESSION_DAYS), str(req.headers['user-agent'], 300), sha256(device)]);
  const data = await loadData(user.id);
  return send(res, 200, { user: { email: user.email }, device, ...data },
    { 'Set-Cookie': sessionCookie(req, sid, SESSION_DAYS * 24 * 3600) });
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
    // USDA FoodData Central lookup by barcode (public, works without accounts). The API key stays on the server.
    const um = path.match(/^\/api\/usda\/(\d{8,14})$/);
    if (um && req.method === 'GET') {
      if (limited('usda:' + clientIp(req), 300, 60 * 60 * 1000)) return send(res, 429, { error: 'slow_down' });
      try {
        const { product } = await lookupUsda(um[1]);
        return product ? send(res, 200, { product }) : send(res, 404, { error: 'not_found' });
      } catch (e) {
        console.error('usda lookup failed', um[1], e.message);
        return send(res, 502, { error: 'usda_unreachable' });
      }
    }

    if (!enabled) return send(res, 503, { error: 'accounts_disabled' });
    if (!ready) return send(res, 503, { error: 'starting' }, { 'Retry-After': '10' }); // database not reachable yet
    if (req.method !== 'GET' && !sameOrigin(req)) return send(res, 403, { error: 'bad_origin' });

    // Ask for a sign-in email: a 6-digit code plus a link. Also creates the account on first sign-in.
    if (path === '/api/auth/request' && req.method === 'POST') {
      const body = await readJson(req);
      const email = String(body.email || '').trim().toLowerCase();
      if (email.length > 254 || !EMAIL_RE.test(email)) return send(res, 400, { error: 'bad_email' });
      const ip = clientIp(req);
      if (isReviewer(email)) { // no email: the reviewer already has the code
        if (limited('ip:' + ip, 20, 60 * 60 * 1000)) return send(res, 429, { error: 'slow_down' });
        return send(res, 200, { ok: true });
      }
      if (!mailReady()) return send(res, 503, { error: 'mail_disabled' });
      if (limited('ip:' + ip, 20, 60 * 60 * 1000)) return send(res, 429, { error: 'slow_down' });
      const recent = await q(`select count(*)::int as n from login_tokens where email = $1 and created_at > now() - interval '1 hour'`, [email]);
      if (recent.rows[0].n >= 5) return send(res, 429, { error: 'slow_down' });

      const token = newSecret(), code = newCode();
      await q(`insert into login_tokens (token_hash, email, expires_at, ip, code_hash) values ($1, $2, now() + ($3 || ' minutes')::interval, $4, $5)`,
        [sha256(token), email, String(TOKEN_MINUTES), ip, codeHash(email, code)]);
      // The code is for the installed app (on iPhone it doesn't share cookies with Safari, where links open).
      // The link opens the app, which then POSTs the token. Link scanners that only GET won't use it up.
      try { await sendLoginEmail(email, code, `${appUrl(req)}/?login=${token}`, TOKEN_MINUTES); }
      catch (e) { console.error('Mail error', e.message); return send(res, 502, { error: 'mail_failed' }); }
      return send(res, 200, { ok: true });
    }

    // Exchange a 6-digit code for a session.
    if (path === '/api/auth/code' && req.method === 'POST') {
      const body = await readJson(req);
      const email = String(body.email || '').trim().toLowerCase();
      const code = String(body.code || '').replace(/\D/g, '');
      if (!EMAIL_RE.test(email) || code.length !== 6) return send(res, 400, { error: 'bad_code' });
      if (limited('code:' + clientIp(req), 30, 60 * 60 * 1000)) return send(res, 429, { error: 'slow_down' });
      if (isReviewer(email)) {
        // Fixed code, so cap wrong guesses for this account across all IPs.
        if (!sameHash(codeHash(email, code), codeHash(email, REVIEW_CODE))) {
          return send(res, limited('review-wrong', 20, 60 * 60 * 1000) ? 429 : 400, { error: 'bad_code' });
        }
        if ((hits.get('review-wrong') || []).filter(t => Date.now() - t < 60 * 60 * 1000).length > 20) return send(res, 429, { error: 'slow_down' });
        console.log('[auth] review account signed in');
        return startSession(req, res, email);
      }
      // Only the newest unused code counts, and each code allows a few wrong guesses.
      const { rows } = await q(
        `select token_hash, code_hash, attempts from login_tokens
         where email = $1 and used_at is null and expires_at > now() and code_hash is not null
         order by created_at desc limit 1`, [email]);
      const t = rows[0];
      if (!t) return send(res, 400, { error: 'code_expired' });
      if (t.attempts >= MAX_CODE_TRIES) return send(res, 400, { error: 'too_many_tries' });
      if (!sameHash(t.code_hash, codeHash(email, code))) {
        await q('update login_tokens set attempts = attempts + 1 where token_hash = $1', [t.token_hash]);
        return send(res, 400, { error: t.attempts + 1 >= MAX_CODE_TRIES ? 'too_many_tries' : 'bad_code' });
      }
      const used = await q('update login_tokens set used_at = now() where token_hash = $1 and used_at is null returning email', [t.token_hash]);
      if (!used.rows[0]) return send(res, 400, { error: 'code_expired' });
      return startSession(req, res, email);
    }

    // Exchange a magic-link token for a session.
    if (path === '/api/auth/verify' && req.method === 'POST') {
      const body = await readJson(req);
      const token = String(body.token || '');
      if (!token || token.length > 100) return send(res, 400, { error: 'bad_link' });
      const { rows } = await q(
        `update login_tokens set used_at = now()
         where token_hash = $1 and used_at is null and expires_at > now()
         returning email`, [sha256(token)]);
      if (!rows[0]) return send(res, 400, { error: 'bad_link' });
      return startSession(req, res, rows[0].email);
    }

    // The cookie is gone but the app still has its device key: give it a fresh cookie for the same session.
    if (path === '/api/auth/resume' && req.method === 'POST') {
      if (limited('resume:' + clientIp(req), 60, 60 * 60 * 1000)) return send(res, 429, { error: 'slow_down' });
      const body = await readJson(req);
      const device = String(body.device || '');
      if (!device || device.length > 100) return send(res, 401, { error: 'signed_out' });
      const sid = newSecret();
      const { rows } = await q(
        `update sessions set id_hash = $2, last_seen_at = now(), expires_at = now() + ($3 || ' days')::interval
         where device_hash = $1 and expires_at > now() returning user_id`, [sha256(device), sha256(sid), String(SESSION_DAYS)]);
      if (!rows[0]) return send(res, 401, { error: 'signed_out' });
      const u = await q('select email from users where id = $1', [rows[0].user_id]);
      if (!u.rows[0]) return send(res, 401, { error: 'signed_out' });
      return send(res, 200, { user: { email: u.rows[0].email } }, { 'Set-Cookie': sessionCookie(req, sid, SESSION_DAYS * 24 * 3600) });
    }

    if (path === '/api/auth/logout' && req.method === 'POST') {
      const sid = cookies(req)[COOKIE];
      if (sid) await q('delete from sessions where id_hash = $1', [sha256(sid)]);
      const body = await readJson(req).catch(() => ({}));
      if (typeof body.device === 'string' && body.device.length <= 100) await q('delete from sessions where device_hash = $1', [sha256(body.device)]);
      return send(res, 200, { ok: true }, { 'Set-Cookie': sessionCookie(req, '', 0) });
    }

    // Shared products: anyone can read (no sign-in needed).
    const sm = path.match(/^\/api\/shared\/(\d{8,14})$/);
    if (sm && req.method === 'GET') {
      if (limited('shared:' + clientIp(req), 300, 60 * 60 * 1000)) return send(res, 429, { error: 'slow_down' });
      const { rows } = await q('select code, name, brand, text, from_photo, created_at, updated_at, edits from shared_products where code = $1', [sm[1]]);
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
        await q(`insert into shared_products (code, name, brand, text, created_by, updated_by, from_photo) values ($1, $2, $3, $4, $5, $5, $6)
                 on conflict (code) do update set from_photo = excluded.from_photo,
                   name = coalesce(nullif(excluded.name, ''), shared_products.name),
                   brand = coalesce(nullif(excluded.brand, ''), shared_products.brand),
                   text = excluded.text, updated_by = excluded.updated_by, updated_at = now(),
                   edits = shared_products.edits + 1`, [p.code, p.name, p.brand, p.text, user.id, p.photo]);
        return send(res, 200, { shared: true });
      }
      const r = await q(`insert into shared_products (code, name, brand, text, from_photo) values ($1, $2, $3, $4, $5)
                         on conflict (code) do nothing returning code`, [p.code, p.name, p.brand, p.text, p.photo]);
      return send(res, 200, { shared: r.rowCount > 0, exists: r.rowCount === 0 });
    }

    // Everything below needs a signed-in user.
    // /api/me runs when the app opens, so it renews the session.
    const user = await currentUser(req, path === '/api/me' ? res : null);

    if (path === '/api/me' && req.method === 'GET') {
      if (!user && !cookies(req)[COOKIE]) console.log('[auth] app opened with no sign-in cookie; ua=' + str(req.headers['user-agent'], 160));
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
