import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { readState, writeState, safeStore, safeList, productFromOFF, fetchJson } from '../js/safe.js';
import { analyse, K } from '../js/rules.js';
import { repair } from '../js/labelocr.js';

test('damaged saved data keeps whatever is still usable', () => {
  const s = readState(JSON.stringify({ list: [null, 5, { k: 'milk' }, { k: 'constructor' }, { c: 7 }, { c: 'kiwi' }],
    products: { 1: null, 2: { code: '2' }, 3: { code: '3', text: 'milk', name: 9, traces: 'nuts', at: 'never', seen: 1e99 } }, account: { email: 3 } }));
  assert.deepEqual(s.list, [{ k: 'milk' }, { c: 'kiwi' }]);
  assert.deepEqual(Object.keys(s.products), ['3']);
  assert.equal(s.products[3].name, '9');
  assert.deepEqual(s.products[3].traces, []);
  assert.ok(Number.isFinite(s.products[3].at) && s.products[3].seen === undefined);
  assert.equal(s.account, null);
});

test('unreadable saved data starts clean', () => {
  for (const t of [null, '', '{"list":[{"k":"mi', '7', '[]', '"x"', '{"list":"abc","products":4}'])
    assert.deepEqual(readState(t), { list: [], products: {}, account: null });
});

test('built-in object names are not ingredient groups', () => {
  assert.equal(K.constructor, undefined);
  assert.deepEqual(safeList([{ k: '__proto__' }, { k: 'toString' }]), []);
  assert.ok(analyse('sugar', [{ k: 'constructor' }]).ok);
});

const fakeStorage = max => { const m = new Map(); return { m, getItem: k => m.get(k) ?? null, removeItem: k => m.delete(k),
  setItem(k, v) { if (v.length > max) throw new Error('QuotaExceededError'); m.set(k, v); } }; };

test('blocked storage falls back to memory', () => {
  const s = safeStore(() => { throw new Error('SecurityError'); });
  assert.equal(s.set('a', '1'), false);
  assert.equal(s.get('a'), '1');
  s.remove('a'); assert.equal(s.get('a'), null);
});

test('full storage drops old lookups, never the list, stars or typed-in products', () => {
  const products = {};
  for (let i = 0; i < 40; i++) products[i] = { code: String(i), text: 'x'.repeat(100), source: 'off', seen: i + 1 };
  products[0].star = true; products[1].source = 'you';
  const st = fakeStorage(3000), store = safeStore(() => st), state = { list: [{ k: 'milk' }], products, account: null };
  assert.equal(writeState(store, 'x', state), true);
  const kept = JSON.parse(st.m.get('x'));
  assert.ok(kept.products[0] && kept.products[1] && kept.products[39] && !kept.products[2]);
  assert.deepEqual(kept.list, state.list);
  assert.equal(Object.keys(state.products).length, 40); // still all there while the app is open
});

test('Open Food Facts fields of the wrong type are ignored', () => {
  const p = productFromOFF('1', { product_name: {}, brands: ['Acme'], ingredients_text_en: {}, ingredients_text: ' leche ', traces_tags: 'en:nuts', allergens_tags: ['en:tree-nuts', 4], lang: 'es' });
  assert.deepEqual([p.name, p.brand, p.text, p.traces, p.allergens, p.foreign], ['', 'Acme', 'leche', [], ['tree nuts'], true]);
});

test('a request that never answers is given up on, headers or body', async () => {
  const real = globalThis.fetch;
  const hang = signal => new Promise((ok, no) => signal.addEventListener('abort', () => no(new Error('aborted'))));
  try {
    globalThis.fetch = (u, o) => hang(o.signal);
    await assert.rejects(fetchJson('/x', {}, 20));
    globalThis.fetch = async (u, o) => ({ ok: true, status: 200, json: () => hang(o.signal) });
    await assert.rejects(fetchJson('/x', {}, 20));
    globalThis.fetch = async () => ({ ok: false, status: 502, json: async () => JSON.parse('<html>') });
    assert.deepEqual(await fetchJson('/x', {}, 20), { ok: false, status: 502, json: null });
  } finally { globalThis.fetch = real; }
});

test('no regex lookbehind in app code: iPhones before iOS 16.4 fail to load the file', () => {
  for (const f of readdirSync(new URL('../js/', import.meta.url)))
    assert.ok(!/\(\?<[!=]/.test(readFileSync(new URL('../js/' + f, import.meta.url), 'utf8')), f);
  assert.equal(repair('ON ION, salt', ['onion']), 'ONION, salt');
});

test('every app file is saved for offline use', () => {
  const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  for (const f of readdirSync(new URL('../js/', import.meta.url))) assert.ok(sw.includes(`'js/${f}'`), f);
});
