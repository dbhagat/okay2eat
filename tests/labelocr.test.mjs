import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { findListBox, trimList, readability, cleanList } from '../js/labelocr.js';

// First-pass Tesseract lines from a real photo: an English sticker beside Italian, French and Greek print.
const lines = JSON.parse(readFileSync(new URL('./fixtures/vicenzi-lines.json', import.meta.url)));

test('finds the English ingredient column and stops before the maker details', () => {
  const b = findListBox(lines, 2576, 2191);
  assert.ok(b);
  assert.ok(b.left > 740 && b.left < 790, 'left ' + b.left);
  assert.ok(b.left + b.width > 1470 && b.left + b.width < 1560, 'right ' + (b.left + b.width));
  assert.ok(b.top > 250 && b.top < 300, 'top ' + b.top);
  assert.ok(b.top + b.height < 560, 'bottom ' + (b.top + b.height)); // not the nutrition table
});

test('no English heading: no box', () => {
  assert.equal(findListBox([{ bbox: { x0: 0, y0: 0, x1: 100, y1: 20 }, words: [{ text: 'Ingrédients:', confidence: 90, bbox: { x0: 0, y0: 0, x1: 100, y1: 20 } }] }], 500, 500), null);
});

test('trimList keeps the list, drops storage and maker lines', () => {
  const t = trimList('PUFF PASTRY. Cod 3228\nINGREDIENTS: wheat flour, butter. CONTAINS: MILK. KEEP COOL AND DRY. MADE IN ITALY.');
  assert.equal(t, 'INGREDIENTS: wheat flour, butter. CONTAINS: MILK.');
});

const garbage = 'Te Ct raid tH TROmMENITU, margarina vege io di fionte: Farina A. DIE = 0 oo sles beeRl oh pa, olio di girasole, acqua), BURRO 1 %, po il i lc Farine de BLE, margarine végétale (huile de a STA o rali. PUO CONTENERE FRUTTA A GUSCIO, SENAPE, SOIA';

test('garbled or foreign text scores low, a real list scores high', () => {
  assert.ok(readability(garbage).score < 0.2);
  assert.ok(readability('Ingredients: wheat flour, palm oil, sugar, salt, onion powder, natural flavouring').score > 0.9);
});

test('cleanList drops junk and keeps ingredients', () => {
  const t = cleanList('INGREDIENTS: wheat flour, vegetable margarine (palm oil, water), butter, ~nnv AAV, natural flavorings. CONTAINS: WHEAT rd k, MILK');
  assert.equal(t, 'Ingredients: wheat flour, vegetable margarine (palm oil, water), butter, natural flavorings. CONTAINS: WHEAT, MILK.');
  assert.equal(cleanList(garbage), '');
});

test('cleanList never drops a term the block list looks for', () => {
  assert.match(cleanList('Ingredients: rice, xqzt hing, zzkp', ['asafoetida', 'hing']), /hing/);
  assert.match(cleanList('Ingredients: rice, kalonji', ['kalonji']), /kalonji/);
});

test('a rough read of a curved label still gives a usable list, without the nutrition footnote', () => {
  const raw = readFileSync(new URL('./fixtures/curved-label-ocr.txt', import.meta.url), 'utf8');
  const t = cleanList(trimList(raw));
  assert.ok(t.length > 40, t);
  assert.match(t, /DEXTROSE/); assert.match(t, /MILK/); assert.match(t, /WHEAT/);
  assert.doesNotMatch(t, /calories|daily|serving/i);
  assert.ok(readability(t).score >= 0.6, 'passes the check gate: ' + t);
});

test('an unclosed bracket does not swallow the rest of the list', () => {
  assert.match(cleanList('Ingredients: sugar, wheat flour (wheat, niacin, palm oil, cocoa powder, salt'), /cocoa powder, salt/);
});

test('a Spanish list is kept, with its own heading, and the nutrition table is left out', () => {
  const raw = 'CHOCOLATE 65%\nINGREDIENTES: CHOCOLATE 65% (PASTA DE CACAO, AZÚCAR,\nMANTECA DE CACAO) Y NIBS DE CACAO NACIONAL ARRIBA.\nTABLA NUTRICIONAL:\nPESO TOTAL: 100,00 G 25,00 G\nCALORÍAS 413,90 KCAL';
  const t = cleanList(trimList(raw));
  assert.match(t, /^Ingredientes: CHOCOLATE 65% \(PASTA DE CACAO, AZÚCAR, MANTECA DE CACAO\)/);
  assert.doesNotMatch(t, /TABLA|CALOR|PESO/);
  assert.ok(readability(t).score >= 0.6, t);
});
