import test from 'node:test';
import assert from 'node:assert/strict';
import { K, PRESETS } from '../js/rules.js';
import { NOTES, EMOJI, ALLERGY_KEYS, EXTRA_KEYS, DIET_IDS, fromList, toList, dietsIn, short, otherNames } from '../js/setup.js';

test('every "other name" shown in setup is a real rule term', () => {
  for (const [k, rows] of Object.entries(NOTES)) {
    assert.ok(K[k], 'unknown group ' + k);
    for (const [t] of rows) assert.ok(K[k].t.includes(t), `${t} is not a rule term for ${k}`);
  }
});

test('setup covers every group and preset exactly once', () => {
  const all = [...ALLERGY_KEYS, ...EXTRA_KEYS].sort();
  assert.deepEqual(all, Object.keys(K).sort());
  for (const id of DIET_IDS) assert.ok(PRESETS.some(p => p.id === id), id);
  for (const k of [...all, ...DIET_IDS]) assert.ok(EMOJI[k], 'missing emoji for ' + k);
  assert.ok(!DIET_IDS.includes('top9') && !DIET_IDS.includes('eu14'));
});

test('list -> choices -> list keeps everything', () => {
  const saatvik = PRESETS.find(p => p.id === 'baps').k.map(k => ({ k }));
  const list = [...saatvik, { k: 'peanut' }, { k: 'mushroom' }, { c: 'palm oil' }];
  const sel = fromList(list);
  assert.deepEqual([...sel.diets], ['baps']);
  assert.deepEqual([...sel.allergens], ['peanut']);
  assert.deepEqual([...sel.extras], ['mushroom']);
  assert.deepEqual(sel.custom, ['palm oil']);
  const back = toList(sel);
  const key = it => it.k || 'c:' + it.c;
  assert.deepEqual(back.map(key).sort(), list.map(key).sort());
});

test('dropping a way of eating drops the items only it added', () => {
  const sel = fromList([...PRESETS.find(p => p.id === 'baps').k.map(k => ({ k })), { k: 'peanut' }]);
  sel.diets.delete('baps');
  assert.deepEqual(toList(sel), [{ k: 'peanut' }]);
});

test('Jain list shows as Jain only, not also Vegetarian', () => {
  const jain = PRESETS.find(p => p.id === 'jain').k.map(k => ({ k }));
  assert.deepEqual(dietsIn(jain), ['jain']);
});

test('asafoetida is shown with both its English and Hindi names', () => {
  assert.equal(short('asafoetida'), 'Asafoetida (hing)');
});

test('every group with notes still has a name to show beyond its own label', () => {
  for (const k of Object.keys(NOTES)) assert.ok(otherNames(k).length, k);
  assert.equal(otherNames('asafoetida')[0], 'ferula');
});
