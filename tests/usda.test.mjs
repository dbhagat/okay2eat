import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sameGtin, queryForms, tidy, pickFood, lookupUsda, _clearCache } from '../server/usda.js';
import { analyse } from '../js/rules.js';

// Shaped like a real FDC /foods/search response for branded foods.
const food = (o) => ({ fdcId: 1, dataType: 'Branded', gtinUpc: '016000275287', description: 'HONEY NUT CHEERIOS',
  brandOwner: 'General Mills Sales Inc.', brandName: 'CHEERIOS', ingredients: 'WHOLE GRAIN OATS, SUGAR, OAT BRAN, HONEY, BROWN SUGAR SYRUP.',
  publishedDate: '2023-05-01', modifiedDate: '2023-04-20', ...o });

test('barcodes match whatever their leading zeros', () => {
  assert.ok(sameGtin('0016000275287', '016000275287'));
  assert.ok(sameGtin('00016000275287', '016000275287'));
  assert.ok(!sameGtin('016000275288', '016000275287'));
  assert.ok(!sameGtin('', '0000'));
});

test('searches the 12-digit UPC first for a scanned EAN-13', () => {
  assert.deepEqual(queryForms('0016000275287'), ['016000275287', '0016000275287']);
  assert.deepEqual(queryForms('016000275287'), ['016000275287']);
  assert.deepEqual(queryForms('5000159484695'), ['5000159484695']);
});

test('ALL CAPS text becomes normal case, mixed case is left alone', () => {
  assert.equal(tidy('WHOLE GRAIN OATS,  SUGAR'), 'Whole grain oats, sugar');
  assert.equal(tidy('Wheat flour, E471'), 'Wheat flour, E471');
});

test('picks the matching, current, newest entry with ingredients', () => {
  const foods = [
    food({ fdcId: 2, gtinUpc: '016000275288' }),                       // other product
    food({ fdcId: 3, ingredients: '' }),                               // no ingredients
    food({ fdcId: 4, modifiedDate: '2020-01-01', ingredients: 'OLD' }),
    food({ fdcId: 5, modifiedDate: '2024-01-01', discontinuedDate: '2024-06-01', ingredients: 'DISCONTINUED' }),
    food({ fdcId: 6, modifiedDate: '2023-04-20' }),
  ];
  const p = pickFood(foods, '0016000275287');
  assert.equal(p.fdcId, 6);
  assert.equal(p.name, 'Honey Nut Cheerios');
  assert.equal(p.brand, 'Cheerios');
  assert.match(p.text, /^Whole grain oats/);
  assert.equal(pickFood([food({ gtinUpc: '999' })], '016000275287'), null);
});

test('USDA text works with the block-list rules', () => {
  const p = pickFood([food({ ingredients: 'ENRICHED FLOUR, ONION POWDER, GARLIC, GELATIN.' })], '016000275287');
  const r = analyse(p.text, [{ c: 'onion' }, { c: 'gelatin' }], {});
  assert.equal(r.ok, false);
});

test('lookup tries the other barcode form, caches hits and misses, and throws when USDA is down', async () => {
  _clearCache();
  const calls = [];
  const fake = async (url) => { calls.push(new URL(url).searchParams.get('query'));
    const q = new URL(url).searchParams.get('query');
    return { ok: true, json: async () => ({ foods: q === '0016000275287' ? [food()] : [] }) }; };
  const a = await lookupUsda('0016000275287', fake);
  assert.equal(a.product.fdcId, 1);
  assert.deepEqual(calls, ['016000275287', '0016000275287']);
  const b = await lookupUsda('0016000275287', fake);
  assert.ok(b.cached); assert.equal(calls.length, 2);
  const miss = await lookupUsda('12345678', fake);
  assert.equal(miss.product, null);
  await lookupUsda('12345678', fake); assert.equal(calls.length, 3);
  await assert.rejects(lookupUsda('87654321', async () => ({ ok: false, status: 503 })));
});
