// Rule-based help for reading an ingredient label from a photo (no AI service).
//
// Packs often print the list in several languages, plus nutrition tables and barcodes, side by side.
// Reading the whole photo mixes all of that together line by line. So after a first read we find the
// English "INGREDIENTS" heading, work out the column it sits in, and read just that box again.

const STOP = /\b(keep (cool|refrigerated|frozen|in|away|out)|store (in|at|below|refrigerated)|storage|made in|manufactured|distributed|packed (by|in|for)|produced (by|in|for)|imported by|best before|use by|nutrition|net w(t|eight)|serving size)\b/i;
const HEAD = /^ingredients?\b/i;

// lines: Tesseract lines ({ bbox, words: [{ text, bbox, confidence }] }) in image pixels.
// Returns { left, top, width, height } around the English ingredient list, or null.
export function findListBox(lines, imgW, imgH) {
  const all = lines.filter(l => l.words && l.words.length).slice().sort((a, b) => a.bbox.y0 - b.bbox.y0);
  let anchor = null, aLine = null;
  for (const l of all) for (const w of l.words) {
    if (HEAD.test(w.text) && w.confidence >= 50 && (!anchor || w.confidence > anchor.confidence)) { anchor = w; aLine = l; }
  }
  if (!anchor) return null;
  const h = Math.max(8, anchor.bbox.y1 - anchor.bbox.y0);
  const gap = 2.2 * h;
  // The run of words around the heading, split where a wide gap (another column) starts.
  const words = aLine.words.slice().sort((a, b) => a.bbox.x0 - b.bbox.x0);
  let i = words.indexOf(anchor), a = i, b = i;
  while (a > 0 && words[a].bbox.x0 - words[a - 1].bbox.x1 < gap && words[a - 1].confidence >= 50) a--;
  while (b < words.length - 1 && words[b + 1].bbox.x0 - words[b].bbox.x1 < gap) b++;
  let left = words[a].bbox.x0, right = words[b].bbox.x1, top = aLine.bbox.y0, bottom = Math.max(...words.slice(a, b + 1).map(w => w.bbox.y1));
  // Following lines that start in the same column and follow on closely.
  for (const l of all) {
    if (l === aLine || l.bbox.y0 <= top) continue;
    const inCol = l.words.filter(w => w.bbox.x0 >= left - 1.2 * h && w.bbox.x0 < right && w.text.trim())
      .sort((p, q) => p.bbox.x0 - q.bbox.x0);
    if (!inCol.length) continue;
    const y0 = Math.min(...inCol.map(w => w.bbox.y0));
    if (y0 - bottom > 1.6 * h) break;              // a gap: the list has ended
    if (Math.abs(inCol[0].bbox.x0 - left) > 3 * h) continue; // a stray word, not a line of the list
    let r = 0;
    for (let k = 0; k < inCol.length; k++) { if (k && inCol[k].bbox.x0 - inCol[k - 1].bbox.x1 > gap) break; r = inCol[k].bbox.x1; }
    right = Math.max(right, r);
    bottom = Math.max(bottom, ...inCol.map(w => w.bbox.y1));
    const text = inCol.map(w => w.text).join(' ');
    if (STOP.test(text) || bottom - top > 30 * h) break;
  }
  const pad = Math.round(h * 0.6);
  const x = Math.max(0, left - pad), y = Math.max(0, top - pad);
  return { left: x, top: y, width: Math.min(imgW, right + pad) - x, height: Math.min(imgH, bottom + pad) - y };
}

// Keep the list itself: from the English heading to where storage/maker details start.
export function trimList(text) {
  let t = String(text || '').replace(/[ \t]+/g, ' ').replace(/\n{2,}/g, '\n').trim();
  const m = t.match(/\bingredients?\b/i);
  if (m && m.index > 0) t = t.slice(m.index);
  const s = t.slice(12).search(STOP);
  if (s >= 0) t = t.slice(0, 12 + s);
  return t.replace(/[\s,;:]+$/, '').trim();
}

// Does this read like an English ingredient list? Garbled photo reads and other languages don't.
// Counts the share of words that are common English label words or terms from the block lists.
const COMMON = ('ingredient ingredients contains contain may traces trace of and or with less than from in the for to a an each ' +
  'wheat flour rice corn maize oat oats barley rye starch modified sugar sugars cane brown icing dextrose glucose fructose syrup ' +
  'maltodextrin malt maltose honey molasses salt sea water oil oils palm sunflower rapeseed canola olive soybean soy soya coconut ' +
  'vegetable vegetables margarine fat fats shortening hydrogenated partially butter milk cream whey cheese skimmed powder powdered ' +
  'dried natural artificial flavour flavours flavor flavors flavoring flavorings flavouring flavourings extract extracts spice spices ' +
  'herbs herb colour color colours colors caramel paprika turmeric annatto beta carotene acid citric lactic ascorbic acetic malic ' +
  'sodium potassium calcium magnesium iron zinc bicarbonate carbonate phosphate phosphates chloride sulphate sulfate nitrite benzoate ' +
  'sorbate lecithin lecithins emulsifier emulsifiers stabiliser stabilizer stabilisers stabilizers thickener thickeners gum gums xanthan ' +
  'guar locust bean pectin agar carrageenan gelatin gelatine raising agent agents leavening yeast baking soda preservative preservatives ' +
  'antioxidant antioxidants tocopherol tocopherols vitamin vitamins niacin thiamin thiamine riboflavin folic mononitrate reduced enriched ' +
  'bleached unbleached whole grain grains wholegrain wholemeal cocoa chocolate mass vanilla vanillin cinnamon nutmeg ginger garlic onion ' +
  'onions pepper black white red green yellow chilli chili tomato tomatoes potato potatoes peas beans lentils chickpea chickpeas nuts nut ' +
  'peanut peanuts almond almonds hazelnut hazelnuts cashew cashews walnut walnuts pistachio pistachios pecan pecans macadamia sesame ' +
  'seeds seed mustard celery lupin egg eggs yolk albumen fish shellfish crustaceans molluscs gluten lactose free range organic ' +
  'concentrate concentrated juice fruit fruits apple lemon orange strawberry raisins dates coffee tea protein isolate fibre fiber inulin ' +
  'sucralose aspartame acesulfame stevia sorbitol glycerol glycerine mono diglycerides fatty acids esters cultures culture enzyme enzymes ' +
  'rennet beef pork chicken meat bacon ham anchovy tuna shrimp vinegar wine alcohol cider spirit mushroom mushrooms carrot carrots ' +
  'spinach cabbage beet beetroot coriander cumin cardamom clove cloves fennel mint basil oregano parsley rosemary thyme bay leaf leaves ' +
  'asafoetida hing curry masala gram besan semolina noodles pasta durum bread crumbs rusk biscuit cereal puffed roasted toasted fried ' +
  'baked cooked salted smoked fermented hydrolysed hydrolyzed hydrolysed textured yeast added including sauce paste puree pulp ' +
  'pieces flakes chips crisps oleoresin regulator regulators acidity firming anticaking anti caking humectant glazing sweetener sweeteners ' +
  'source sources contains milk facility produced processed handles same equipment also traces').split(/\s+/);

export function readability(text, extra = []) {
  const known = new Set(COMMON);
  for (const t of extra) for (const w of String(t).toLowerCase().split(/[^a-z]+/)) if (w.length > 2) known.add(w);
  const toks = String(text || '').toLowerCase().replace(/\be\s?(\d{3,4}[a-z]?)\b/g, ' ').split(/[^a-z]+/).filter(w => w.length >= 3);
  if (!toks.length) return { score: 0, words: 0 };
  const stem = w => w.replace(/(es|s)$/, '');
  const hit = toks.filter(w => known.has(w) || known.has(stem(w))).length;
  return { score: hit / toks.length, words: toks.length };
}
// Good enough to trust a green result.
export const readable = (text, extra) => { const r = readability(text, extra); return r.words >= 2 && r.score >= 0.6; };

// Keep only what reads as ingredients. A photo read picks up stray marks, bits of other languages and
// the edges of nearby print; those pieces are dropped, and junk fragments inside an item are trimmed.
// Anything containing a word the block lists look for is always kept, so no checked term is lost.
import { items } from './merge.js';
// Words from nutrition panels and footnotes that sit next to ingredient lists; never part of the list.
const NOISE = new Set('calories calorie daily value values nutrient nutrients serving servings diet general advice amount per total container percent dv'.split(' '));
const EDGE = new Set('to for of the a an in and or with from is as by at'.split(' '));
export function cleanList(text, extra = []) {
  const known = new Set(COMMON);
  for (const t of extra) for (const w of String(t).toLowerCase().split(/[^a-z]+/)) if (w.length > 2) known.add(w);
  const isKnown = w => { w = w.toLowerCase().replace(/[^a-z]/g, ''); return w.length > 1 && (known.has(w) || known.has(w.replace(/(es|s)$/, ''))); };
  const { header, list } = items(text);
  const keep = [];
  for (let it of list) {
    // Drop junk tokens: short unknown letter-groups and symbol runs. Keep numbers, %, E-numbers and brackets.
    const toks = it.split(/\s+/).map(t => t.replace(/^[^a-z0-9(]+/i, '').replace(/[^a-z0-9)%.:,]+$/i, '')).filter(t => {
      const core = t.replace(/^[^a-z0-9(]+|[^a-z0-9)%]+$/gi, '').replace(/^\(|\)$/g, '');
      if (!core) return /[()[\]]/.test(t);
      if (NOISE.has(core.toLowerCase())) return false;
      if (isKnown(core)) return true;
      if (/^e\s?\d{3,4}[a-z]?$/i.test(core) || /^\d+([.,]\d+)?%$/.test(core)) return true;
      // An unknown but plausible word (5+ letters, normal casing, has vowels) is kept: labels use words we don't list.
      if (/^[a-z][a-z-]{4,}$/i.test(core) && /[aeiouy]/i.test(core) && /^([A-Z]?[a-z-]+|[A-Z-]+)$/.test(core)) return true;
      return false;
    });
    // Words like "to", "for" or a stray bracket at either end are leftovers from neighbouring text.
    const edge = t => /^[^a-z]*$/i.test(t) || EDGE.has(t.toLowerCase().replace(/[^a-z]/g, ''));
    while (toks.length && edge(toks[0]) && !/^\(/.test(toks[0])) toks.shift();
    while (toks.length && edge(toks[toks.length - 1]) && !/\)[.,:]*$/.test(toks[toks.length - 1]) && !/%/.test(toks[toks.length - 1])) toks.pop();
    it = toks.join(' ').replace(/\(\s*\)/g, '').replace(/\s+([,.)])/g, '$1').trim();
    const words = it.toLowerCase().split(/[^a-z]+/).filter(w => w.length >= 3);
    if (!words.length) continue;
    const hits = words.filter(isKnown).length;
    if (hits && hits / words.length >= 0.5) keep.push(it);
  }
  if (!keep.length) return '';
  return (header ? 'Ingredients: ' : '') + keep.join(', ') + '.';
}
