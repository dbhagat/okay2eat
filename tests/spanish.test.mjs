import test from 'node:test';
import assert from 'node:assert/strict';
import { analyse, isSpanish, highlight } from '../js/rules.js';

const names = r => r.red.map(x => x.it.k || x.it.c).sort();
const list = ['onion', 'garlic', 'egg', 'gelatin', 'milk', 'pork', 'treenut', 'peanut'].map(k => ({ k }));
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

test('Spanish label: blocked items in Spanish are caught', () => {
  const r = analyse('Ingredientes: harina de trigo, azúcar, ajo en polvo, cebolla, huevo, gelatina, sal.', list);
  assert.deepEqual(names(r), ['egg', 'garlic', 'gelatin', 'onion']);
});

test('accents do not matter', () => {
  assert.deepEqual(names(analyse('Ingredientes: jamon cocido, azucar y sal de la casa', list)), ['pork']);
  assert.deepEqual(names(analyse('Ingredientes: jamón cocido, azúcar y sal de la casa', list)), ['pork']);
});

test('manteca de cacao is cocoa butter: not dairy, not lard', () => {
  const r = analyse('INGREDIENTES: CHOCOLATE 65% (PASTA DE CACAO, AZÚCAR, MANTECA DE CACAO) Y NIBS DE CACAO NACIONAL ARRIBA.', list);
  assert.equal(r.ok, true);
  assert.equal(r.care.length, 0);
});

test('manteca alone is a maybe for lard and butter, never silently fine', () => {
  const r = analyse('Ingredientes: harina de trigo, manteca, sal y agua', list);
  assert.equal(r.ok, true);
  assert.deepEqual(r.care.map(x => x.it.k).sort(), ['milk', 'pork']);
});

test('nuez moscada is nutmeg, not a tree nut; leche de coco is not milk', () => {
  const r = analyse('Ingredientes: arroz, leche de coco, nuez moscada, sal y azúcar', list);
  assert.equal(r.ok, true);
});

test('puede contener: traces stay green with a note', () => {
  const r = analyse('Ingredientes: azúcar, cacao, leche en polvo. Puede contener trazas de cacahuete y avellanas.', [{ k: 'peanut' }, { k: 'treenut' }]);
  assert.equal(r.ok, true);
  assert.deepEqual(r.care.map(x => x.it.k).sort(), ['peanut', 'treenut']);
});

test('Spanish words never fire inside an English label', () => {
  assert.equal(isSpanish('Ingredients: wheat flour, sugar, salt, product name, res'), false);
  assert.equal(analyse('Ingredients: rice, sugar, salt. Product name: Ajo Crisps', [{ k: 'garlic' }]).ok, true);
});

test('highlight marks accented Spanish words', () => {
  const t = 'Ingredientes: jamón, azúcar y sal';
  const r = analyse(t, list);
  assert.match(highlight(t, r.res, esc), /<mark>jamón<\/mark>/);
});
