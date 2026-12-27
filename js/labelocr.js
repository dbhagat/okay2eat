// Rule-based help for reading an ingredient label from a photo (no AI service).
//
// Packs often print the list in several languages, plus nutrition tables and barcodes, side by side.
// Reading the whole photo mixes all of that together line by line. So after a first read we find the
// English "INGREDIENTS" heading, work out the column it sits in, and read just that box again.

const STOP = /\b(tabla nutricional|informaci[oó]n nutricional|valor(es)? nutricional(es)?|cons[eé]rv(ar|ese)|mant[eé]n(gase|er) en|(fabricado|elaborado|envasado|distribuido|importado|producido) por|consumir preferentemente|fecha de (caducidad|vencimiento|elaboraci[oó]n)|peso neto|contenido neto|hecho en|registro sanitario|keep (cool|refrigerated|frozen|in|away|out)|store (in|at|below|refrigerated)|storage|made in|manufactured|distributed|packed (by|in|for)|produced (by|in|for)|imported by|best before|use by|nutrition|net w(t|eight)|serving size)\b/i;
// English or Spanish heading. On bilingual packs the English one wins (most block-list names are English).
const HEAD = /^(ingredients?|ingredientes?)\b/i;
const HEAD_EN = /^ingredients?\b/i;

// lines: Tesseract lines ({ bbox, words: [{ text, bbox, confidence }] }) in image pixels.
// Returns { left, top, width, height } around the English ingredient list, or null.
export function findListBox(lines, imgW, imgH) {
  const all = lines.filter(l => l.words && l.words.length).slice().sort((a, b) => a.bbox.y0 - b.bbox.y0);
  let anchor = null, aLine = null;
  for (const l of all) for (const w of l.words) {
    if (!HEAD.test(w.text) || w.confidence < 50) continue;
    const score = w.confidence + (HEAD_EN.test(w.text) ? 100 : 0);
    if (!anchor || score > anchor.score) { anchor = { ...w, score }; aLine = l; anchor.ref = w; }
  }
  if (!anchor) return null;
  const h = Math.max(8, anchor.bbox.y1 - anchor.bbox.y0);
  const gap = 2.2 * h;
  // The run of words around the heading, split where a wide gap (another column) starts.
  const words = aLine.words.slice().sort((a, b) => a.bbox.x0 - b.bbox.x0);
  let i = words.indexOf(anchor.ref), a = i, b = i;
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
  return { left: x, top: y, width: Math.min(imgW, right + pad) - x, height: Math.min(imgH, bottom + pad) - y,
    lang: HEAD_EN.test(anchor.text) ? 'en' : 'es' };
}

// Keep the list itself: from the English heading to where storage/maker details start.
export function trimList(text) {
  let t = String(text || '').replace(/[ \t]+/g, ' ').replace(/\n{2,}/g, '\n').trim();
  const m = t.match(/\bingredients?\b/i) || t.match(/\bingredientes?\b/i);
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
  'jalapeno jalapenos habanero serrano poblano chipotle chile chiles tomatillo tomatillos avocado mango papaya cherry cherries berry berries blueberry ' +
  'raspberry cranberry blackberry pumpkin squash zucchini cucumber cucumbers lettuce broccoli cauliflower kale radish turnip parsnip cilantro ' +
  'horseradish capers pickle pickles pickled relish salsa ketchup distilled diced crushed sliced roasted peeled strips fresh pure raw unsweetened ' +
  'sweetened filtered purified hominy masa tapioca cassava quinoa millet sorghum psyllium arrowroot erythritol allulose monk lime limes batter ' +
  'dill sage tarragon marjoram anise allspice cayenne ancho guajillo saffron sumac fenugreek lemongrass chicory peach peaches pear pears plum plums ' +
  'prune prunes grape grapes apricot apricots pineapple banana mince minced chopped grated tamarind crumb sulfates sulphates ' +
  'source sources contains milk facility produced processed handles same equipment also traces ' +
  // Spanish (written without accents; matching ignores them)
  'ingredientes ingrediente contiene contener puede pueden trazas traza de del y e o con sin la el los las en para por un una ' +
  'harina trigo arroz maiz avena cebada centeno almidon modificado azucar azucares panela jarabe glucosa fructosa dextrosa maltodextrina ' +
  'malta miel melaza sal marina agua aceite aceites girasol palma palmiste oliva colza canola soja soya coco vegetal vegetales margarina ' +
  'grasa grasas hidrogenada hidrogenado parcialmente mantequilla manteca leche suero nata crema queso desnatada entera polvo deshidratada ' +
  'deshidratado natural naturales artificial artificiales aroma aromas saborizante saborizantes sabor extracto extractos especia especias ' +
  'hierbas pimenton pimienta negra blanca colorante colorantes caramelo curcuma achiote carotenos acido citrico lactico ascorbico acetico ' +
  'malico sodio potasio calcio magnesio hierro zinc bicarbonato carbonato fosfato fosfatos difosfato cloruro sulfato nitrito benzoato ' +
  'sorbato lecitina lecitinas emulsionante emulsionantes emulgente emulgentes estabilizante estabilizantes espesante espesantes goma gomas ' +
  'xantana guar garrofin pectina agar carragenano gelatina gasificante gasificantes impulsor levadura levaduras conservante conservantes ' +
  'conservador conservadores antioxidante antioxidantes tocoferoles vitamina vitaminas niacina tiamina riboflavina folico mononitrato ' +
  'enriquecida enriquecido fortificada integral integrales grano granos cacao chocolate pasta nibs vainilla vainillina canela nuez moscada ' +
  'jengibre ajo cebolla pimiento tomate tomates patata patatas papa papas guisantes judias frijoles lentejas garbanzos frutos secos ' +
  'cascara almendra almendras avellana avellanas nueces cacahuete cacahuetes mani anacardo anacardos pistacho pistachos sesamo semillas ' +
  'semilla mostaza apio altramuz huevo huevos clara yema pescado marisco mariscos crustaceos moluscos gluten organico organica ' +
  'concentrado zumo jugo fruta frutas manzana limon naranja fresa uva pasas cafe te proteina proteinas aislado fibra inulina sucralosa ' +
  'aspartamo acesulfamo estevia sorbitol glicerol glicerina mono digliceridos acidos grasos esteres cultivos enzimas cuajo carne cerdo ' +
  'pollo ternera vacuno res jamon tocino atun vinagre vino alcohol champinon champinones setas hongos zanahoria espinaca remolacha ' +
  'cilantro comino oregano perejil romero tomillo laurel hoja hojas salsa pure pulpa trozos copos tostado tostada frito frita horneado ' +
  'salado ahumado fermentado hidrolizada hidrolizado texturizada anadido anadida incluye nacional arriba elaborado procesa planta misma ' +
  'mismo equipo tambien').split(/\s+/);
const deacc = s => String(s).normalize('NFKD').replace(/[\u0300-\u036f]/g, '');

export function readability(text, extra = []) {
  const known = new Set(COMMON);
  for (const t of extra) for (const w of deacc(String(t).toLowerCase()).split(/[^a-z]+/)) if (w.length > 2) known.add(w);
  const toks = deacc(String(text || '').toLowerCase()).replace(/\be\s?(\d{3,4}[a-z]?)\b/g, ' ').split(/[^a-z]+/).filter(w => w.length >= 3);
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
const NOISE = new Set(('calories calorie daily value values nutrient nutrients serving servings diet general advice amount per total container percent dv ' +
  'calorias kcal porcion porciones racion raciones nutricional nutricionales tabla carbohidratos diario diaria').split(' '));
const EDGE = new Set('to for of the a an in and or with from is as by at de del y e o con en la el los las por para un una'.split(' '));
const plain = w => deacc(String(w).toLowerCase()).replace(/[^a-z]/g, '');
function vocabulary(extra) {
  const known = new Set(COMMON);
  for (const t of extra) for (const w of deacc(String(t).toLowerCase()).split(/[^a-z]+/)) if (w.length > 2) known.add(w);
  return w => { w = plain(w); return w.length > 1 && (known.has(w) || known.has(w.replace(/s$/, '')) || known.has(w.replace(/es$/, ''))); };
}

// ---------- misread words ----------
// A photo read often gets one letter wrong: "0nion", "ONlON", "Onian". Left alone, such a word matches
// nothing and the blocked item is missed. So a word we don't know that is one slip away from a blocked
// ingredient's name is corrected to that name. Words we do know ("batter", next to "butter") are left alone.
const LOOKALIKE = { 0: 'o', 1: 'i', l: 'i', '|': 'i', '!': 'i', 5: 's', $: 's', 8: 'b' };
const fold = w => deacc(String(w).toLowerCase()).replace(/[01l|!5$8]/g, c => LOOKALIKE[c]).replace(/rn/g, 'm').replace(/vv/g, 'w').replace(/[^a-z]/g, '');
// Everyday words one letter away from a blocked name. They are real words, not misreads.
const REAL = new Set(('batter batters buttered butters better bitter bitters buster cutter gutter putter utter creamy creamed cram dream scream ' +
  'milky malted cheesy cheesed eggy meaty fishy salty beefy money honey homey phone wheel wheels what cheat union unions wider rider side cinder older colder ' +
  'river liver silver sliver deliver live lived lives liter litre liver lever over allow hallow shallow callow animal aluminum brand brands branded brandy ' +
  'button buttons cards curbs curls cured cures custody chile chiles chime chimes chine hive hives calves chides drawn brawn pawn grill grilled drill thrill frill ' +
  'both froth booth class classes claims clamp clamps clans clean clear claws loose moose noose gross casing casings case cashed clamour small nail nails snack snacks ' +
  'shine spine twine swing shall penne bonne thicken thickens sulfate sulfates sulphate sulphates sulfide sulfides sulphide sulphides bisulfate bisulfide ' +
  'spec specs peck speak speaks spent split spell smelt spilt pelt salon saloon cherry sherry berry merry ferry dash dashes dashy gray grave grape grapes grab halve halved halves ' +
  'barely parley barley bailey carton cartons baron beacon bason weeks leaks leads seeks shoot sextant sultan shimmed temper tempered tamarind lactase lactone ' +
  'buttery nutter damson daily daisy fairy hairy drum dipping dropping ripping cracking honed holey stallion scullion sail stall squad tulip mutter truffled mustardy heat beats eats seats meets means mats tailor zinger dinger winger glutes kill trill proline methanol ovine whisk whisks turnkey pander panther mallow fallow gamut carbine balers ' +
  'lipase ligase collage collages caseic cassia cooling mobster equip quid quit poller pollen parrot parrots carat carats garrot thinner ringer finger singer linger ' +
  'glued glute aider hider alder adder elder').split(' '));

function oneSlip(a, b) {
  if (a === b) return true;
  const d = a.length - b.length;
  if (Math.abs(d) > 1) return false;
  let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return d === 0 ? a.slice(i + 1) === b.slice(i + 1) : d > 0 ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
}

// terms: the names that turn a result red. extra: other words we know.
export function repair(text, terms = [], extra = []) {
  const isKnown = vocabulary([...extra, ...terms]);
  const real = w => isKnown(w) || REAL.has(plain(w));
  const names = [...new Set(terms.map(t => deacc(String(t).toLowerCase())).filter(t => /^[a-z]{4,}$/.test(t)))];
  const byFold = new Map(names.map(n => [fold(n), n]));
  const fix = w => {
    if (/^\d+$/.test(w)) return null;
    const f = fold(w);
    if (byFold.has(f)) return byFold.get(f);
    if (plain(w).length < 4) return null;
    return names.find(n => n.length >= 5 && oneSlip(f, fold(n))) || null;
  };
  const cased = (w, n) => { const l = w.replace(/[^\p{L}]/gu, ''); return /^\p{Lu}*l?\p{Lu}+$/u.test(l) && /\p{Lu}{2}/u.test(l) ? n.toUpperCase() : /^\p{Lu}/u.test(l) ? n[0].toUpperCase() + n.slice(1) : n; };
  // A name split in two ("ON ION"): neither half means anything alone.
  // (No regex lookbehind anywhere: iPhones before iOS 16.4 can't parse it and the whole app wouldn't start.)
  let t = String(text || '').replace(/(\p{L}{2,})[ \n-]+(?=(\p{L}{2,})(?![\p{L}\d]))/gu, (m, a, b, at, s) =>
    !(at && /[\p{L}\d]/u.test(s[at - 1])) && !(real(a) && a.length > 2) && !(real(b) && b.length > 2) && names.includes(plain(a + b)) && a.length + b.length >= 5 ? a : m);
  t = t.replace(/[\p{L}\d|!$]+/gu, w => {
    const core = w.replace(/^[|!$]+|[|!$]+$/g, '');
    if (core.length < 4 || (!/[\d|!$]/.test(core) && real(core))) return w;
    const n = fix(core);
    if (n) return w.replace(core, () => cased(core, n));
    // Two names run together ("OnionJalapeno").
    const low = plain(core);
    if (low.length === core.length) for (const k of names) {
      if (k.length < 5) continue;
      if (low.startsWith(k) && low.length - k.length >= 4 && real(low.slice(k.length))) return core.slice(0, k.length) + ', ' + core.slice(k.length);
      if (low.endsWith(k) && low.length - k.length >= 4 && real(low.slice(0, -k.length))) return core.slice(0, -k.length) + ', ' + core.slice(-k.length);
    }
    return w;
  });
  return t;
}

// Returns the readable list, plus the pieces that were left out but could have been an ingredient.
export function cleanParts(text, extra = []) {
  const isKnown = vocabulary(extra);
  const { header, list } = items(text);
  const keep = [], unread = [];
  const lost = s => { for (const w of String(s).match(/\p{L}[\p{L}\d]{2,}/gu) || []) if (!isKnown(w) && !NOISE.has(plain(w)) && !EDGE.has(plain(w)) && !unread.includes(w)) unread.push(w); };
  for (let it of list) {
    // Drop junk tokens: short unknown letter-groups and symbol runs. Keep numbers, %, E-numbers and brackets.
    const toks = it.split(/\s+/).map(t => t.replace(/^[^\p{L}0-9(]+/u, '').replace(/[^\p{L}0-9)%.:,]+$/u, '')).filter(t => {
      const core = t.replace(/^[^\p{L}0-9(]+|[^\p{L}0-9)%]+$/gu, '').replace(/^\(|\)$/g, '');
      if (!core) return /[()[\]]/.test(t);
      if (NOISE.has(deacc(core.toLowerCase()))) return false;
      if (isKnown(core)) return true;
      if (/^e\s?\d{3,4}[a-z]?$/i.test(core) || /^\d+([.,]\d+)?%$/.test(core)) return true;
      // An unknown but plausible word (5+ letters, normal casing, has vowels) is kept: labels use words we don't list.
      if (/^\p{L}[\p{L}-]{4,}$/u.test(core) && /[aeiouy]/i.test(deacc(core)) && /^(\p{Lu}?[\p{Ll}-]+|[\p{Lu}-]+)$/u.test(core)) return true;
      lost(core);
      return false;
    });
    // Words like "to", "for" or a stray bracket at either end are leftovers from neighbouring text.
    const edge = t => /^[^\p{L}]*$/u.test(t) || EDGE.has(deacc(t.toLowerCase()).replace(/[^a-z]/g, ''));
    while (toks.length && edge(toks[0]) && !/^\(/.test(toks[0])) toks.shift();
    while (toks.length && edge(toks[toks.length - 1]) && !/\)[.,:]*$/.test(toks[toks.length - 1]) && !/%/.test(toks[toks.length - 1])) toks.pop();
    it = toks.join(' ').replace(/\(\s*\)/g, '').replace(/\s+([,.)])/g, '$1').trim();
    const words = deacc(it.toLowerCase()).split(/[^a-z]+/).filter(w => w.length >= 3);
    if (!words.length) continue;
    const hits = words.filter(isKnown).length;
    if (hits && hits / words.length >= 0.5) {
      keep.push(it);
      // "Powder" on its own means the word in front of it (onion? garlic?) was lost.
      if (/^(powder|powdered|extract|concentrate|flakes|paste|puree)$/.test(deacc(it.toLowerCase()).replace(/[^a-z ]/g, '').trim())) unread.push('… ' + it);
    }
    else lost(it);
  }
  return { text: keep.length ? header + keep.join(', ') + '.' : '', unread };
}
export const cleanList = (text, extra = []) => cleanParts(text, extra).text;

// Two readings of one label (the whole photo, then just the list, enlarged) become one list.
// The clearer reading wins, but a reading that stops half way is also "clear": the fuller one is used
// unless it is much rougher, and a blocked name seen in only one of them is always carried over.
export function bestReading(second, whole, terms = [], extra = []) {
  const known = [...extra, ...terms];
  const read = t => { const fixed = repair(t, terms, extra), q = readability(fixed, known); return { t: fixed, q, hits: Math.round(q.score * q.words) }; };
  const a = read(second), b = read(whole);
  const fuller = (x, y) => x.hits > y.hits * 1.15 && x.q.score >= y.q.score - 0.25 && x.q.score >= 0.6;
  let [pick, other] = a.q.score >= b.q.score ? [a, b] : [b, a];
  if (fuller(other, pick)) [pick, other] = [other, pick];
  const out = cleanParts(pick.t, known);
  if (out.text && other.q.score >= 0.6) {
    const has = (t, w) => new RegExp('(^|[^a-z])' + w + '(es|s)?([^a-z]|$)').test(deacc(t.toLowerCase()));
    const names = [...new Set(terms.map(t => deacc(String(t).toLowerCase())).filter(t => /^[a-z]{4,}$/.test(t)))];
    // Put before any "may contain" sentence would be guesswork, so they go first in the list.
    const missed = names.filter(n => has(other.t, n) && !has(out.text, n) && !has(out.text, n.replace(/(es|s)$/, '')));
    const add = missed.filter(n => !missed.some(m => m !== n && n.replace(/(es|s)$/, '') === m));
    if (add.length) out.text = out.text.replace(/^(Ingredient(e)?s: )?/, m => m + add.join(', ') + ', ');
  }
  // The heading shows the start of the list was in the photo, even when a letter of it was misread.
  if (out.text && !hasHeading(out.text) && [second, whole].some(t => /[il1|]?ngred[il1|]?en|red[il1|]?en[tl]/i.test(t))) out.text = 'Ingredients: ' + out.text;
  return out;
}
// A photo list without its "Ingredients" heading may have lost its beginning.
export const hasHeading = text => /^\s*ingred/i.test(String(text || ''));

