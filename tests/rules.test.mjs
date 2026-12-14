import test from 'node:test';
import assert from 'node:assert/strict';
import { analyse, PRESETS, resolveItem, validBarcode, highlight } from '../js/rules.js';

const baps = PRESETS.find(p => p.id === 'baps').k.map(k => ({ k }));
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const names = r => r.map(x => x.it.k || x.it.c).sort();

test('Saatvik preset: clean snack is green', () => {
  const r = analyse('Potatoes, sunflower oil, salt, milk powder, sugar', baps);
  assert.equal(r.ok, true);
  assert.equal(r.red.length, 0);
});

test('dairy is allowed under Saatvik', () => {
  const r = analyse('Whey powder (milk), butter, cheese (milk, salt, microbial rennet)', baps);
  assert.equal(r.ok, true);
});

test('hidden onion and garlic powder are red', () => {
  const r = analyse('Corn, vegetable oil, seasoning (salt, onion powder, garlic powder, paprika)', baps);
  assert.equal(r.ok, false);
  assert.deepEqual(names(r.red), ['garlic', 'onion']);
});

test('gelatin as E441 / E-441 / E 441 is red', () => {
  for (const t of ['Sugar, glucose syrup, E441, citric acid', 'Sugar, E-441', 'Sugar, E 441']) {
    const r = analyse(t, baps);
    assert.equal(r.ok, false, t);
    assert.ok(names(r.red).includes('gelatin'), t);
  }
});

test('egg albumin, fish sauce and oyster sauce are red', () => {
  assert.deepEqual(names(analyse('Water, egg albumin, starch', baps).red), ['egg']);
  assert.deepEqual(names(analyse('Soy sauce, fish sauce, sugar', baps).red), ['fish']);
  assert.deepEqual(names(analyse('Oyster flavoured sauce (oyster extract), sugar', baps).red), ['shellfish']);
});

test('oyster mushroom and eggplant are not flagged', () => {
  const r = analyse('Oyster mushrooms, eggplant, coconut milk', baps);
  assert.equal(r.ok, true);
  assert.equal(r.care.length, 0);
});

test('may-contain traces and E471 stay green with extra care', () => {
  const r = analyse('Wheat flour, sugar, emulsifier (E471), natural flavouring. May contain traces of egg.', baps);
  assert.equal(r.ok, true);
  const care = names(r.care);
  assert.ok(care.includes('egg'));
  assert.ok(care.includes('pork'));
});

test('Open Food Facts traces tags give extra care, not red', () => {
  const r = analyse('Sugar, cocoa butter', baps, { traces: ['eggs'] });
  assert.equal(r.ok, true);
  assert.deepEqual(names(r.care), ['egg']);
});

test('Open Food Facts _underscore_ allergen markup still matches', () => {
  const r = analyse('Pasta (durum wheat), _egg_ 20%', baps);
  assert.equal(r.ok, false);
});

test('custom item', () => {
  const list = [resolveItem('kalonji')];
  assert.deepEqual(list, [{ c: 'kalonji' }]);
  assert.equal(analyse('Rice, kalonji, salt', list).ok, false);
});

test('typed synonyms resolve to groups', () => {
  assert.deepEqual(resolveItem('gelatine'), { k: 'gelatin' });
  assert.deepEqual(resolveItem('Onion'), { k: 'onion' });
});

test('barcode checksum', () => {
  assert.equal(validBarcode('3017620422003'), true);
  assert.equal(validBarcode('3017620422004'), false);
  assert.equal(validBarcode('012345678905'), true);
});

test('highlight marks red and care terms', () => {
  const text = 'Sugar, E 441, onion powder. May contain egg.';
  const r = analyse(text, baps);
  const h = highlight(text, r.res, esc);
  assert.match(h, /<mark>E 441<\/mark>/);
  assert.match(h, /<mark>onion powder<\/mark>/);
  assert.match(h, /<mark class="m">egg<\/mark>/);
});

test('asafoetida / hing is red under Saatvik, but not in a word like "thing"', () => {
  assert.deepEqual(names(analyse('Gram flour, salt, asafoetida', baps).red), ['asafoetida']);
  assert.deepEqual(names(analyse('Rice, hing (asafoetida), cumin', baps).red), ['asafoetida']);
  assert.equal(analyse('Something nothing anything', baps).ok, true);
});

test('Saatvik: hidden onion family, animal fats, fish and insect colours are red', () => {
  const red = t => names(analyse(t, baps).red);
  assert.deepEqual(red('Potatoes, oil, chives, salt'), ['onion']);
  assert.deepEqual(red('Flour, green onions, salt'), ['onion']);
  assert.deepEqual(red('Flour, beef dripping, salt'), ['beef', 'meat']);
  assert.ok(red('Pastry (wheat flour, lard)').includes('meat'));
  assert.deepEqual(red('Sauce (anchovy paste, vinegar)'), ['fish']);
  assert.deepEqual(red('Beer (isinglass)').sort(), ['alcohol', 'fish']);
  assert.deepEqual(red('Sugar, cochineal extract'), ['carmine']);
  assert.deepEqual(red('Sugar, glazing agent (lac resin)'), ['shellac']);
  assert.deepEqual(red('Flour, L-cysteine'), ['cysteine']);
  assert.deepEqual(red('Milk, salt, animal rennet'), ['rennet']);
});

test('Saatvik: maybe-animal additives and flavourings stay green with Extra care', () => {
  const r = analyse('Sugar, cocoa butter, stearic acid, vitamin D3, natural flavours, vanilla extract', baps);
  assert.equal(r.ok, true);
  const care = names(r.care);
  for (const k of ['meat', 'onion', 'garlic', 'alcohol']) assert.ok(care.includes(k), k);
});
