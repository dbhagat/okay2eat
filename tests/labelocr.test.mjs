import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { findListBox, trimList, readability, cleanList, cleanParts, repair, bestReading, hasHeading } from '../js/labelocr.js';
import { analyse, K } from '../js/rules.js';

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

// ---- a blocked item must not vanish between the photo and the check (the salsa that showed green) ----
const terms = Object.values(K).flatMap(k => k.t);
const others = Object.values(K).flatMap(k => [...(k.m || []), ...(k.x || [])]);
const salsa = o => `INGREDIENTS: TOMATOES (TOMATOES, TOMATO JUICE), ${o}, JALAPENO PEPPERS, CILANTRO, SALT, LIME JUICE, SPICE.`;
const onionOk = t => analyse(t, [{ k: 'onion' }]).ok;

test('a misread onion still turns the result red', () => {
  for (const o of ['ONIONS', '0nion', 'Oni0n', 'ONlON', 'Onlon', 'onlons', 'Onian', '0NIONS', 'On1on', 'Orion', 'ON ION', 'on-ion', 'diced onlons', 'OnionJalapeno', 'On|on']) {
    const { text } = bestReading(salsa(o), '', terms, others);
    assert.equal(onionOk(text), false, o + ' -> ' + text);
  }
});

test('real words that look like a blocked name are left alone', () => {
  const t = 'zinc sulfates, button mushrooms, green chiles, shallow, penne, silver, small, batter, bitter orange, creamy, buttery, union, lime, casing, mint, honeydew, chicory, peach, grated coconut, wheel, malted, turnip, plum, 100% juice, 1000 mg';
  assert.equal(repair(t, terms, others), t);
  const clean = 'Ingredients: tomatoes, water, jalapeno peppers, cilantro, distilled vinegar, salt, lime juice, sea salt, citric acid, cucumber, chicory root, tapioca starch.';
  assert.equal(repair(clean, terms, others), clean);
});

test('a second reading that stops half way does not replace the full one', () => {
  const whole = 'INGREDIENTS: TOMATOES (TOMATOES,\nTOMATO JUICE, CITRIC ACID), WATER,\nONIONS, JALAPENO PEPPERS, CILANTRO,\nDISTILLED VINEGAR, SALT, GARLIC, LIME\nJUICE, ONION, SPICE.';
  const { text } = bestReading('INGREDIENTS: TOMATOES (TOMATOES,\nTOMATO JUICE, CITRIC ACID), WATER', whole, terms, others);
  assert.match(text, /ONIONS/); assert.match(text, /GARLIC/); assert.match(text, /LIME JUICE/);
});

test('a blocked name seen in only one reading is carried over', () => {
  const { text } = bestReading(salsa('ONIONS').replace('ONIONS, ', ''), salsa('ONIONS').replace('CILANTRO, ', ''), terms, others);
  assert.equal(onionOk(text), false, text);
});

test('pieces left out as unreadable are reported, not dropped silently', () => {
  const r = cleanParts('INGREDIENTS: tomatoes, xqrvt, salt, ~~, water', terms);
  assert.equal(r.text, 'Ingredients: tomatoes, salt, water.');
  assert.deepEqual(r.unread, ['xqrvt']);
});

test('a photo that missed the start of the list is recognised as partial (the real salsa entry)', () => {
  const r = bestReading('RED WINE VINEGAR, SPICE, LEMON CONCENTRATE, POWDER.', '', terms, others);
  assert.equal(hasHeading(r.text), false);
  assert.deepEqual(r.unread, ['… POWDER']);
  assert.ok(hasHeading(bestReading('lNGREDlENTS: tomatoes, salt, water', '', terms, others).text), 'a misread heading still counts');
  const curved = readFileSync(new URL('./fixtures/curved-label-ocr.txt', import.meta.url), 'utf8');
  assert.ok(hasHeading(bestReading(trimList(curved), '', terms, others).text));
});
