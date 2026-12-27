// Guards against the things that crash an app on a real phone: storage that is full, blocked or
// corrupted, answers that aren't the shape we expect, and requests that never finish.
// No page access in here, so it can all be tested with `npm test`.
import { K } from './rules.js';

const str = v => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '');
const strs = v => (Array.isArray(v) ? v.filter(x => typeof x === 'string') : []);
const obj = v => !!v && typeof v === 'object' && !Array.isArray(v);
// A time we can show: anything else (NaN, a date out of range) becomes the fallback.
const time = (v, fallback) => { const n = Number(v); return n > 0 && n < 8.64e15 ? n : fallback; };

// ---------------------------------------------------------------- saved data
/** Keep only block list items the app understands. */
export function safeList(raw) {
  const out = [];
  for (const it of Array.isArray(raw) ? raw : []) {
    if (!obj(it)) continue;
    if (typeof it.k === 'string' && K[it.k]) out.push({ k: it.k });
    else if (typeof it.c === 'string' && it.c.trim()) out.push({ c: it.c });
  }
  return out;
}

/** One saved product with every field the screens use in the right shape, or null if it's unusable. */
export function safeProduct(p) {
  if (!obj(p) || !str(p.code) || !str(p.text).trim()) return null;
  const at = time(p.at, Date.now());
  return { ...p, code: str(p.code), text: str(p.text), name: str(p.name), brand: str(p.brand), img: str(p.img),
    source: ['off', 'usda', 'shared'].includes(p.source) ? p.source : 'you',
    traces: strs(p.traces), allergens: strs(p.allergens), unread: strs(p.unread),
    at, seen: time(p.seen, undefined), added: time(p.added, undefined), updated: time(p.updated, null),
    instant: Number(p.instant) > 0 ? Number(p.instant) : 0 };
}

/** Saved products keyed by barcode. One bad entry is dropped instead of taking the rest down with it. */
export function safeProducts(raw) {
  const out = {};
  for (const p of obj(raw) || Array.isArray(raw) ? Object.values(raw) : []) { const s = safeProduct(p); if (s) out[s.code] = s; }
  return out;
}

export const safeAccount = a => (obj(a) && typeof a.email === 'string' && a.email ? { email: a.email } : null);

/** Read the app's saved state from its stored text, whatever state that text is in. */
export function readState(text) {
  let s = null;
  try { s = JSON.parse(text || 'null'); } catch (e) { /* cut off or corrupted: start clean */ }
  if (!obj(s)) s = {};
  return { list: safeList(s.list), products: safeProducts(s.products), account: safeAccount(s.account) };
}

/**
 * localStorage that never throws. Browsers block it in some private modes and refuse writes when full;
 * values then live in memory until the app closes. set() says whether the value was really stored.
 */
export function safeStore(getStorage) {
  const mem = new Map();
  let s = null; try { s = getStorage(); } catch (e) { /* storage blocked */ }
  return {
    get(k) { if (mem.has(k)) return mem.get(k); try { return s ? s.getItem(k) : null; } catch (e) { return null; } },
    set(k, v) { try { if (!s) throw new Error('no storage'); s.setItem(k, v); mem.delete(k); return true; } catch (e) { mem.set(k, String(v)); return false; } },
    remove(k) { mem.delete(k); try { if (s) s.removeItem(k); } catch (e) { /* nothing stored */ } },
  };
}

/**
 * Save the state, making room when the phone's storage is full: the oldest database lookups go first,
 * since they can be fetched again. The list, starred products and typed-in ingredients are never dropped.
 */
export function writeState(store, key, state) {
  if (store.set(key, JSON.stringify(state))) return true;
  const when = p => p.seen || p.at || 0;
  const spare = Object.values(state.products).filter(p => !p.star && p.source !== 'you').sort((a, b) => when(a) - when(b));
  const products = { ...state.products };
  while (spare.length) {
    for (const p of spare.splice(0, Math.ceil(spare.length / 2))) delete products[p.code];
    if (store.set(key, JSON.stringify({ ...state, products }))) return true;
  }
  store.set(key, JSON.stringify(state)); // nothing fits: keep the full copy in memory
  return false;
}

// ---------------------------------------------------------------- answers from other services
const tagsToText = tags => strs(tags).map(t => t.replace(/^[a-z]{2}:/, '').replace(/-/g, ' '));

/** Open Food Facts answer -> product. Anyone can edit that database, so no field is taken on trust. */
export function productFromOFF(code, p) {
  const en = str(p.ingredients_text_en).trim(), any = str(p.ingredients_text).trim();
  return {
    code, source: 'off', at: Date.now(),
    name: str(p.product_name_en) || str(p.product_name),
    brand: (Array.isArray(p.brands) ? str(p.brands[0]) : str(p.brands)).split(',')[0].trim(),
    img: str(p.image_front_small_url),
    text: en || any,
    traces: tagsToText(p.traces_tags),
    allergens: tagsToText(p.allergens_tags),
    nonVeg: strs(p.ingredients_analysis_tags).includes('en:non-vegetarian'),
    foreign: !en && !!any && !!p.lang && p.lang !== 'en',
  };
}

/** fetch + JSON with one time limit over both. A bad signal can otherwise leave a request open for ever. */
export async function fetchJson(url, opts = {}, ms = 12000) {
  const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { ...opts, signal: ctl.signal });
    let json = null;
    try { json = await r.json(); } catch (e) { if (ctl.signal.aborted || (r.ok && r.status !== 204)) throw e; }
    return { ok: r.ok, status: r.status, json };
  } finally { clearTimeout(to); }
}
