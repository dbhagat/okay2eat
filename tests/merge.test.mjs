import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeLabels, items } from '../js/merge.js';

test('two overlapping photos become one list', () => {
  const a = 'INGREDIENTS: Wheat flour, sugar, palm oil,\nonion powder, salt';
  const b = 'onion powder, salt, garlic powder, paprika extract, gelatin.';
  assert.equal(mergeLabels([a, b]), 'Ingredients: Wheat flour, sugar, palm oil, onion powder, salt, garlic powder, paprika extract, gelatin.');
});

test('photos in the wrong order still join', () => {
  const a = 'Ingredients: rice, water, sugar, soy sauce';
  const b = 'sugar, soy sauce, sesame oil, garlic';
  assert.equal(mergeLabels([b, a]), 'Ingredients: rice, water, sugar, soy sauce, sesame oil, garlic.');
});

test('a word cut at the photo edge takes the full reading', () => {
  const a = 'Ingredients: potatoes, sunflower oil, onion pow';
  const b = 'sunflower oil, onion powder, salt, yeast extract';
  assert.equal(mergeLabels([a, b]), 'Ingredients: potatoes, sunflower oil, onion powder, salt, yeast extract.');
});

test('small OCR differences in the overlap are tolerated', () => {
  const a = 'Ingredients: oats, sugar, glucose syrup, vegetable oil';
  const b = 'glucose syrnp, vegetab1e oil, honey, salt';
  assert.equal(mergeLabels([a, b]), 'Ingredients: oats, sugar, glucose syrup, vegetable oil, honey, salt.');
});

test('three photos around a can', () => {
  const p1 = 'Ingredients: tomatoes, water, carrots, peas';
  const p2 = 'carrots, peas, onions, celery, salt';
  const p3 = 'celery, salt, beef extract, garlic';
  assert.equal(mergeLabels([p1, p3, p2]), 'Ingredients: tomatoes, water, carrots, peas, onions, celery, salt, beef extract, garlic.');
});

test('no overlap: nothing is dropped, exact repeats are', () => {
  const r = mergeLabels(['Ingredients: milk, salt', 'salted butter, eggs, salt']);
  assert.equal(r, 'Ingredients: milk, salt, salted butter, eggs.');
});

test('brackets keep sub-ingredients together', () => {
  assert.deepEqual(items('Ingredients: chocolate (sugar, cocoa butter, milk), nuts').list, ['chocolate (sugar, cocoa butter, milk)', 'nuts']);
});

test('one photo is just cleaned up', () => {
  assert.equal(mergeLabels(['INGREDIENTS: Wheat flour, sugar,\npalm oil, onion pow-\nder, salt.']), 'Ingredients: Wheat flour, sugar, palm oil, onion powder, salt.');
});
