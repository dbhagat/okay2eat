import { ES, ES_TRACE } from './terms-es.js';
// Okay2Eat ingredient knowledge and matching.
// Ported from the "Ingredient check" prototype.
//
// Each group has:
//   l: label shown to the user
//   t: terms that definitely mean the item is present (-> red)
//   m: "maybe" terms that can come from the item (-> green with an Extra care note)
//   x: look-alike phrases that must NOT match (e.g. "coconut milk" for milk)

export const K = {
  milk: { l: 'Milk / dairy',
    t: ['milk','milk powder','milk solids','skimmed milk','skim milk','whole milk','whey','whey powder','whey protein','casein','caseinate','caseinates','sodium caseinate','lactose','lactalbumin','lactoglobulin','butter','butterfat','butter oil','buttermilk','cream','sour cream','cheese','ghee','yogurt','yoghurt','curd','curds','paneer','khoa','kefir','custard','milk fat','dairy'],
    m: ['e966','lactitol','natural flavour','natural flavor'],
    x: ['coconut milk','almond milk','oat milk','soy milk','soya milk','rice milk','cashew milk','cocoa butter','peanut butter','shea butter','nut butter','cream of tartar','coconut cream','dairy free','dairy-free','milk free','non-dairy','non dairy'] },
  egg: { l: 'Egg',
    t: ['egg','eggs','whole egg','egg white','egg whites','egg yolk','egg yolks','egg powder','dried egg','egg albumin','egg albumen','albumin','albumen','ovalbumin','ovomucoid','ovovitellin','lysozyme','e1105','mayonnaise','mayo','meringue'],
    x: ['eggplant','egg free','egg-free','eggless','egg replacer'] },
  peanut: { l: 'Peanut',
    t: ['peanut','peanuts','groundnut','groundnuts','arachis oil','monkey nut','monkey nuts'], x: [] },
  treenut: { l: 'Tree nuts',
    t: ['almond','almonds','cashew','cashews','walnut','walnuts','pecan','pecans','pistachio','pistachios','hazelnut','hazelnuts','macadamia','brazil nut','brazil nuts','pine nut','pine nuts','praline','marzipan','gianduja','nut','nuts'],
    x: ['nutmeg','coconut','butternut','doughnut','donut','nut free','nut-free','peanut','peanuts','monkey nut','monkey nuts'] },
  wheat: { l: 'Wheat',
    t: ['wheat','wheat flour','semolina','durum','spelt','farina','couscous','bulgur','seitan','kamut','einkorn','emmer','triticale','atta','maida','sooji','suji'],
    x: ['buckwheat','wheat free','wheat-free'] },
  gluten: { l: 'Gluten',
    t: ['gluten','wheat','barley','rye','spelt','malt','malt extract','triticale','semolina','durum','couscous','bulgur','seitan','farro','kamut','einkorn','emmer','atta','maida','sooji','suji'],
    m: ['oats','oat',"brewer's yeast"], x: ['buckwheat','gluten free','gluten-free'] },
  soy: { l: 'Soy',
    t: ['soy','soya','soybean','soybeans','soy protein','tofu','edamame','miso','tempeh','tamari','shoyu'],
    m: ['lecithin','e322','e426'], x: ['sunflower lecithin','soy free','soy-free'] },
  fish: { l: 'Fish',
    t: ['fish','fish sauce','fish oil','fish extract','fish gelatin','fish gelatine','anchovy','anchovies','cod','salmon','tuna','sardine','sardines','mackerel','haddock','pollock','tilapia','surimi','bonito','dashi','isinglass','omega-3 (fish)','nam pla','cod liver oil','fish collagen','anchovy paste','fish paste'],
    m: ['worcestershire','worcestershire sauce','e631','e635','omega-3','omega 3','dha','caesar dressing'], x: ['fish free','shellfish'] },
  shellfish: { l: 'Shellfish & oysters',
    t: ['shellfish','shrimp','shrimps','prawn','prawns','crab','lobster','crayfish','krill','scallop','scallops','oyster','oysters','oyster sauce','oyster extract','oyster flavoured sauce','oyster flavored sauce','mussel','mussels','clam','clams','squid','calamari','octopus','cuttlefish','abalone','snail','snails','escargot','shrimp paste','belacan','crustacean','crustaceans','mollusc','molluscs','mollusk','mollusks'],
    x: ['oyster mushroom','oyster mushrooms'] },
  sesame: { l: 'Sesame',
    t: ['sesame','sesame oil','sesame seed','sesame seeds','tahini','tahina','gingelly','benne','til','halva','halvah'], x: [] },
  mustard: { l: 'Mustard', t: ['mustard','mustard seed','mustard oil','mustard flour'], x: [] },
  celery: { l: 'Celery', t: ['celery','celeriac','celery salt','celery seed'], x: [] },
  lupin: { l: 'Lupin', t: ['lupin','lupine','lupin flour'], x: [] },
  sulphite: { l: 'Sulphites',
    t: ['sulphite','sulphites','sulfite','sulfites','sulphur dioxide','sulfur dioxide','metabisulphite','metabisulfite','bisulphite','bisulfite','e220','e221','e222','e223','e224','e225','e226','e227','e228'], x: [] },
  gelatin: { l: 'Gelatin',
    t: ['gelatin','gelatine','beef gelatin','pork gelatin','e441','collagen','collagen peptides','hydrolysed collagen','hydrolyzed collagen','aspic'],
    x: ['vegetarian gelatin','vegan gelatin','agar'] },
  pork: { l: 'Pork',
    t: ['pork','pig','pigs','swine','lard','bacon','ham','gammon','prosciutto','pancetta','chorizo','pork fat','pork gelatin','porcine','salami','pepperoni','speck','crackling'],
    m: ['gelatin','gelatine','e441','e471','e472','e472a','e472b','e472c','e472e','mono- and diglycerides','mono and diglycerides','monoglycerides','diglycerides','e920','l-cysteine','e631','e635','sausage','sausages','stearic acid','e570'],
    x: ['hamburger bun','graham','champagne','shame'] },
  beef: { l: 'Beef',
    t: ['beef','veal','beef fat','beef extract','beef stock','beef tallow','tallow','suet','bovine','beef gelatin','oxtail'],
    m: ['gelatin','gelatine','e441','e471','e472','mono- and diglycerides','mono and diglycerides','e542','stearic acid','e570'], x: [] },
  meat: { l: 'Meat & poultry',
    t: ['meat','meats','chicken','chicken fat','chicken stock','chicken broth','chicken extract','chicken powder','turkey','duck','goose','lamb','mutton','goat','venison','rabbit','meat extract','meat stock','bone broth','beef','pork','veal','bacon','ham','lard','tallow','suet','animal fat','gravy','pepperoni','salami','dripping','beef dripping','schmaltz','pork lard'],
    m: ['stock','broth','natural flavour','natural flavor','e631','e635','e542','e471','e472','mono- and diglycerides','mono and diglycerides','stearic acid','e570','vitamin d3','cholecalciferol','glycerol','glycerin','glycerine','e422'],
    x: ['vegetable stock','vegetable broth','meat free','meat-free','coconut meat','sweetmeat','mince pie','mincemeat','meatless'] },
  rennet: { l: 'Animal rennet',
    t: ['animal rennet','rennet','calf rennet','pepsin','lipase'],
    m: ['cheese','enzymes','parmesan','parmigiano','gruyere','pecorino'],
    x: ['microbial rennet','vegetable rennet','vegetarian rennet','non-animal rennet'] },
  carmine: { l: 'Carmine (insect red)', t: ['carmine','cochineal','carminic acid','e120','crimson lake','cochineal extract','natural red 4'], x: [] },
  shellac: { l: 'Shellac', t: ['shellac','e904',"confectioner's glaze",'confectioners glaze','lac resin'], m: ['glazing agent','glaze'], x: [] },
  cysteine: { l: 'L-cysteine (E920)', t: ['l-cysteine','e920','cysteine'], x: [] },
  bonechar: { l: 'Bone phosphate', t: ['e542','bone phosphate','bone char','bone meal'], x: [] },
  honey: { l: 'Honey & bee products', t: ['honey','royal jelly','propolis','beeswax','bee pollen','e901'], x: ['honeydew'] },
  alcohol: { l: 'Alcohol',
    t: ['alcohol','ethanol','ethyl alcohol','wine','beer','rum','brandy','whisky','whiskey','vodka','liqueur','sherry','port wine','mirin','sake','cider','cooking wine','gin','bourbon','cognac','kirsch','marsala'],
    m: ['vanilla extract','wine vinegar','flavouring','flavoring','flavourings','flavorings','natural flavour','natural flavor','natural flavours','natural flavors','artificial flavour','artificial flavor','artificial flavours','artificial flavors','e1510','vanilla essence','rum flavour','rum flavor','brandy flavour','wine extract'],
    x: ['sugar alcohol','sugar alcohols','alcohol free','alcohol-free','non-alcoholic','cetyl alcohol','cetearyl alcohol','wine vinegar','ginger','ginseng','cider vinegar','apple cider vinegar'] },
  onion: { l: 'Onion',
    t: ['onion','onions','onion powder','onion salt','onion extract','onion flakes','dried onion','dehydrated onion','fried onion','shallot','shallots','leek','leeks','chives','spring onion','scallion','scallions','green onion','green onions','onion paste','onion juice','spring onions','chive'],
    m: ['dehydrated vegetables','vegetable powder','spices','spice','seasoning','natural flavour','natural flavor','flavouring','flavoring','natural flavours','natural flavors','natural flavouring','natural flavoring','natural flavourings','natural flavorings','spice extract','spice extracts','herbs and spices'], x: [] },
  garlic: { l: 'Garlic',
    t: ['garlic','garlic powder','garlic salt','garlic extract','garlic oil','garlic flakes','dried garlic','dehydrated garlic','ramson','wild garlic','garlic paste','garlic puree','garlic purée','garlic juice'],
    m: ['dehydrated vegetables','vegetable powder','spices','spice','seasoning','natural flavour','natural flavor','flavouring','flavoring','natural flavours','natural flavors','natural flavouring','natural flavoring','natural flavourings','natural flavorings','spice extract','spice extracts','herbs and spices'], x: [] },
  asafoetida: { l: 'Asafoetida (hing)',
    t: ['asafoetida','asafetida','asafoetida powder','compounded asafoetida','hing','heeng','hingu','ferula','ferula asafoetida','ferula assa-foetida','devil\'s dung'],
    m: ['spices','spice','mixed spices','spices and condiments','spices & condiments','seasoning','masala'], x: [] },
  roots: { l: 'Root vegetables',
    t: ['potato','potatoes','potato starch','potato flakes','carrot','carrots','beetroot','beet','radish','turnip','sweet potato','yam','cassava','tapioca','ginger','fresh turmeric','onion','garlic'],
    x: ['sugar beet','beet sugar'] },
  mushroom: { l: 'Mushroom & fungi',
    t: ['mushroom','mushrooms','mushroom extract','shiitake','porcini','truffle','mycoprotein','quorn'], m: ['yeast extract'], x: [] },
};

// Names like "constructor" exist on every plain object; without this they'd pass as ingredient groups.
Object.setPrototypeOf(K, null);

export const PRESETS = [
  { id: 'top9', l: 'Top allergens', d: 'US top 9', k: ['milk','egg','peanut','treenut','wheat','soy','fish','shellfish','sesame'] },
  { id: 'eu14', l: 'EU 14 allergens', d: 'Adds gluten, celery, mustard, lupin, sulphites',
    k: ['milk','egg','peanut','treenut','gluten','soy','fish','shellfish','sesame','celery','mustard','lupin','sulphite'] },
  { id: 'baps', l: 'Saatvik', d: 'No onion, garlic, asafoetida (hing), egg, gelatin, meat, fish, shellfish/oysters, alcohol. Dairy OK.',
    k: ['onion','garlic','asafoetida','egg','gelatin','meat','pork','beef','fish','shellfish','rennet','carmine','shellac','cysteine','bonechar','alcohol'] },
  { id: 'jain', l: 'Jain', d: 'Vegetarian, no egg, honey, roots, onion, garlic',
    k: ['meat','pork','beef','fish','shellfish','egg','gelatin','rennet','carmine','shellac','cysteine','bonechar','honey','alcohol','onion','garlic','roots','mushroom'] },
  { id: 'vegan', l: 'Vegan', d: 'Vegetarian plus dairy, egg, honey',
    k: ['meat','pork','beef','fish','shellfish','gelatin','rennet','carmine','shellac','cysteine','bonechar','milk','egg','honey'] },
  { id: 'veg', l: 'Vegetarian', d: 'Meat, fish, gelatin, rennet, carmine',
    k: ['meat','pork','beef','fish','shellfish','gelatin','rennet','carmine','shellac','cysteine','bonechar'] },
  { id: 'kosher', l: 'Kosher (basic)', d: 'Pork, shellfish, gelatin, carmine', k: ['pork','shellfish','gelatin','carmine','rennet'] },
  { id: 'hindu', l: 'No beef', d: 'Beef, veal, tallow, gelatin', k: ['beef','gelatin','bonechar'] },
];

// Groups that make a product "not vegetarian" in Open Food Facts' own analysis.
export const NON_VEG_GROUPS = ['meat','pork','beef','fish','shellfish','gelatin','rennet','carmine','cysteine','bonechar'];

export const label = it => (it.k ? K[it.k].l : it.c);

// ---------- matching ----------
const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Accents are ignored everywhere in matching: "azúcar" = "azucar", "jamón" = "jamon".
const deacc = s => String(s).normalize('NFKD').replace(/[\u0300-\u036f]/g, '');

export const norm = s => ' ' + deacc(String(s).toLowerCase())
  .replace(/_/g, ' ')                                   // Open Food Facts marks allergens as _milk_
  .replace(/\be[\s\-–]?(\d{3,4}[a-z]?)\b/g, 'e$1')       // "E 441" / "E-441" -> "e441"
  .replace(/[‘’]/g, "'")
  .replace(/\s+/g, ' ') + ' ';

// Built once per term: History checks every saved product, and rebuilding these each time froze long lists.
const rxCache = new Map();
function rx(t) {
  let r = rxCache.get(t);
  if (!r) {
    if (rxCache.size > 5000) rxCache.clear();
    r = new RegExp('(^|[^a-z0-9])(' + escRe(deacc(t.toLowerCase())) + ')(?=[^a-z0-9]|$)', 'gi');
    rxCache.set(t, r);
  }
  r.lastIndex = 0;
  return r;
}

// Spanish labels: Spanish names for every group are checked too (js/terms-es.js). Only when the text
// reads as Spanish, so a short Spanish word can't misfire inside an English label.
const ES_WORDS = new Set('de del y con sin la el los las en para ingredientes ingrediente azucar harina aceite leche sal agua contiene puede trazas grasa vegetal natural naturales colorante emulsionante emulsionantes conservante acido'.split(' '));
const ES_ONLY = new Set('de del y con sin los las ingredientes azucar harina aceite leche contiene puede trazas'.split(' '));
export function isSpanish(text) {
  const w = norm(text).split(/[^a-z]+/).filter(Boolean);
  const only = w.filter(x => ES_ONLY.has(x)).length;
  return only >= 2 && w.filter(x => ES_WORDS.has(x)).length / Math.max(1, w.length) >= 0.12;
}
const ES_TRACE_RE = new RegExp(ES_TRACE);
const merge = (k, es) => {
  const d = K[k]; if (!es || !ES[k]) return d;
  const e = ES[k];
  return { t: [...d.t, ...(e.t || [])], m: [...(d.m || []), ...(e.m || [])], x: [...(d.x || []), ...(e.x || [])] };
};

function blank(s, phrases) {
  for (const p of phrases || []) s = s.replace(rx(p), (m, a, b) => a + ' '.repeat(b.length));
  return s;
}

function find(s, terms) {
  const out = new Set();
  for (const t of terms) { const r = rx(t); while (r.exec(s)) out.add(t); }
  // drop shorter terms covered by a longer one that was also found ("milk" inside "milk powder")
  return [...out].filter(a => ![...out].some(b => b !== a && b.includes(a) && b.length > a.length));
}

const TRACE_RE = /may contain|may also contain|traces? of|produced in a (factory|facility)|made in a (factory|facility)|manufactured (in|on)|processed in|packed in a (factory|facility)/;

/**
 * Check ingredient text against a block list.
 * Only two outcomes: red (blocked item definitely listed) or green.
 * "care" findings (maybe-sources, may-contain traces) never turn a result red.
 *
 * @param {string} text  ingredient text
 * @param {Array<{k?:string,c?:string}>} list  block list
 * @param {{traces?: string[], nonVeg?: boolean}} extra  extra signals (e.g. from Open Food Facts)
 */
export function analyse(text, list, extra = {}) {
  const all = norm(text);
  const es = isSpanish(text);
  const cuts = [all.search(TRACE_RE), es ? all.search(ES_TRACE_RE) : -1].filter(i => i >= 0);
  const cut = cuts.length ? Math.min(...cuts) : -1;
  const main = cut >= 0 ? all.slice(0, cut) : all;
  const trace = (cut >= 0 ? all.slice(cut) : '') + norm((extra.traces || []).join(', '));
  const res = [];
  for (const it of list) {
    if (it.k) {
      if (!K[it.k]) continue;
      const d = merge(it.k, es);
      const a = blank(main, d.x), b = blank(trace, d.x);
      const def = find(a, d.t);
      const mb = find(a, d.m || []).filter(t => !def.includes(t));
      const tr = find(b, d.t);
      if (def.length) res.push({ it, lvl: 'red', terms: def });
      else if (tr.length || mb.length) res.push({ it, lvl: 'care', terms: [], traces: tr, maybe: mb });
    } else {
      const t = String(it.c).toLowerCase().trim(); if (!t) continue;
      if (find(main, [t]).length) res.push({ it, lvl: 'red', terms: [t] });
      else if (find(trace, [t]).length) res.push({ it, lvl: 'care', terms: [], traces: [t], maybe: [] });
    }
  }
  const red = res.filter(r => r.lvl === 'red');
  const care = res.filter(r => r.lvl === 'care');
  const notes = [];
  if (!red.length && extra.nonVeg && list.some(it => it.k && NON_VEG_GROUPS.includes(it.k))) {
    notes.push('Open Food Facts lists this product as non-vegetarian');
  }
  return { ok: red.length === 0, red, care, notes, res };
}

/** Wrap matched terms in <mark>. `escape` must HTML-escape a string. */
const ACC = { a: '[aáà]', e: '[eéè]', i: '[iíï]', o: '[oóò]', u: '[uúü]', n: '[nñ]' };
export function highlight(text, res, escape) {
  const red = new Set(), mb = new Set();
  for (const r of res) {
    if (r.lvl === 'red') r.terms.forEach(t => red.add(t));
    (r.maybe || []).forEach(t => mb.add(t));
    (r.traces || []).forEach(t => mb.add(t));
  }
  let h = escape(text);
  const terms = [...red].map(t => [t, ''])
    .concat([...mb].filter(t => !red.has(t)).map(t => [t, 'm']))
    .sort((a, b) => b[0].length - a[0].length);
  if (!terms.length) return h;
  const big = new RegExp('(^|[^a-z0-9])(' + terms.map(([t]) =>
    escRe(escape(t)).replace(/ /g, '[\\s_]+').replace(/^e(\d)/, 'e[\\s\\-–]?$1').replace(/[aeioun]/g, c => ACC[c])).join('|') + ')(?=[^a-z0-9áéíóúüñ]|$)', 'gi');
  return h.replace(big, (m, a, b) => {
    const lo = deacc(b.toLowerCase()).replace(/[\s\-–_]/g, '');
    const hit = terms.find(([t]) => deacc(escape(t)).replace(/[\s\-–]/g, '') === lo);
    return a + '<mark' + (hit && hit[1] ? ' class="m"' : '') + '>' + b + '</mark>';
  });
}

/** Resolve a typed item to a known group when possible. */
export function resolveItem(raw) {
  const q = String(raw || '').trim().toLowerCase();
  if (!q) return null;
  const key = Object.keys(K).find(k => K[k].l.toLowerCase() === q || k === q)
    || Object.keys(K).find(k => K[k].t.includes(q));
  return key ? { k: key } : { c: q };
}

/** Basic EAN/UPC checksum check, so a bad camera read is rejected. */
export function validBarcode(code) {
  code = String(code).replace(/\D/g, '');
  if (![8, 12, 13, 14].includes(code.length)) return false;
  if (code.length === 8) return true; // EAN-8 and UPC-E use different checksums; the decoder already verified it
  const d = code.split('').map(Number);
  const check = d.pop();
  let sum = 0;
  d.reverse().forEach((n, i) => { sum += n * (i % 2 === 0 ? 3 : 1); });
  return (10 - (sum % 10)) % 10 === check;
}

// ---------- explanations shown in the app ----------
// What each item is, in plain words.
export const WHY = {
  milk: 'Milk and anything made from it: whey, casein, butter, ghee, cheese, cream.',
  egg: 'Eggs and egg proteins such as albumin and lysozyme, including in mayonnaise and meringue.',
  peanut: 'Peanuts (groundnuts) and peanut oil.',
  treenut: 'Nuts that grow on trees: almonds, cashews, walnuts, pistachios, hazelnuts and more.',
  wheat: 'Wheat in any form, including atta, maida, semolina and spelt.',
  gluten: 'A protein in wheat, barley and rye. Oats are often contaminated with it.',
  soy: 'Soybeans and soy products. Soy lecithin is a common hidden source.',
  fish: 'Fish and fish products such as fish sauce, anchovies, fish oil and fish gelatin.',
  shellfish: 'Shellfish and molluscs: shrimp, crab, lobster, oysters, squid. Oyster sauce is common in Asian sauces.',
  sesame: 'Sesame seeds and oil, including tahini and til.',
  mustard: 'Mustard seeds, powder and oil, often in sauces and pickles.',
  celery: 'Celery, celeriac and celery salt, often in stocks and spice mixes.',
  lupin: 'A legume flour used in some breads and pastries in Europe.',
  sulphite: 'Preservatives (E220 to E228) used in dried fruit, wine and pickles. They can set off asthma.',
  gelatin: 'Made by boiling animal skin, bones and connective tissue, usually from pigs or cattle. Found in sweets, marshmallows, yogurt, desserts and capsules. Also listed as E441.',
  pork: 'Meat and fat from pigs, including lard, bacon and ham. Some additives (gelatin, E471) can come from pigs too.',
  beef: 'Meat and fat from cattle, including veal, tallow and suet.',
  meat: 'Meat and poultry, and the stocks, broths and fats made from them.',
  rennet: 'An enzyme from calves’ stomachs used to make many cheeses. Microbial or vegetarian rennet is fine.',
  carmine: 'A red colour (E120) made from crushed cochineal insects. Used in sweets, drinks and yogurts.',
  shellac: 'A glaze (E904) made from a resin that lac insects secrete. Makes sweets and fruit shiny.',
  cysteine: 'An amino acid (E920) added to bread dough. Often made from duck feathers or hair.',
  bonechar: 'Bone phosphate (E542), made from animal bones.',
  honey: 'Honey and other bee products such as beeswax, propolis and royal jelly.',
  alcohol: 'Alcoholic drinks and anything made or cooked with them, such as wine, rum, beer or mirin.',
  onion: 'Onion and its family: shallots, leeks, chives, spring onion. Often hidden in “seasoning” or “spices”.',
  garlic: 'Garlic in any form, often hidden in “seasoning” or “spices”.',
  asafoetida: 'Asafoetida, or hing in Hindi: a strong-smelling resin from the ferula plant, used in Indian cooking in place of onion and garlic. Often mixed with wheat flour.',
  roots: 'Vegetables that grow underground: potato, carrot, beetroot, radish, ginger.',
  mushroom: 'Mushrooms and other fungi, including mycoprotein (Quorn).',
};

const NONVEG_WHY = 'Comes from an animal’s body, so it isn’t vegetarian.';
const INSECT_WHY = 'Made from insects, so it isn’t vegetarian.';

// Why each item is on each preset. Falls back to the preset's general reason.
export const REASONS = {
  baps: {
    _: 'Saatvik food is pure vegetarian.',
    onion: 'Onion is considered tamasic (dulling) and rajasic (overstimulating), so it is left out of saatvik food and food offered to God.',
    garlic: 'Garlic is considered tamasic and rajasic, so it is left out of saatvik food and food offered to God.',
    asafoetida: 'Strictly saatvik kitchens leave out asafoetida (hing) along with onion and garlic.',
    egg: 'Eggs are not vegetarian in the saatvik tradition.',
    gelatin: 'Made from animal bones and skin, so it isn’t vegetarian.',
    meat: NONVEG_WHY, pork: NONVEG_WHY, beef: NONVEG_WHY, fish: NONVEG_WHY, shellfish: NONVEG_WHY,
    rennet: 'Cheese made with animal rennet isn’t vegetarian.',
    carmine: INSECT_WHY, shellac: INSECT_WHY,
    cysteine: 'Usually made from feathers or hair.',
    bonechar: 'Made from animal bones.',
    alcohol: 'Intoxicants are avoided.',
  },
  top9: { _: 'One of the 9 major food allergens that US labels must declare.' },
  eu14: { _: 'One of the 14 allergens that EU and UK labels must highlight.' },
  kosher: {
    _: 'Not kosher.',
    pork: 'Pigs are not a kosher animal.',
    shellfish: 'Only fish with fins and scales are kosher, so shellfish never are.',
    gelatin: 'Usually from non-kosher animals unless certified.',
    carmine: 'Made from insects, which are not kosher.',
    rennet: 'Animal rennet often comes from non-kosher slaughter, so cheese needs certification.',
  },
  hindu: {
    _: 'The cow is sacred in Hinduism.',
    beef: 'The cow is sacred in Hinduism, so beef and veal are avoided.',
    gelatin: 'Often made from cattle bones and skin.',
    bonechar: 'Often made from cattle bones.',
  },
  veg: { _: NONVEG_WHY, carmine: INSECT_WHY, shellac: INSECT_WHY, cysteine: 'Usually made from feathers or hair.', rennet: 'Cheese made with animal rennet isn’t vegetarian.' },
  vegan: {
    _: NONVEG_WHY, carmine: INSECT_WHY, shellac: INSECT_WHY, cysteine: 'Usually made from feathers or hair.', rennet: 'Comes from calves’ stomachs.',
    milk: 'An animal product. Vegans avoid all food from animals.',
    egg: 'An animal product. Vegans avoid all food from animals.',
    honey: 'Made by bees. Vegans avoid all food from animals.',
  },
  jain: {
    _: NONVEG_WHY, carmine: INSECT_WHY, shellac: INSECT_WHY, cysteine: 'Usually made from feathers or hair.', rennet: 'Comes from calves’ stomachs.',
    egg: 'Eggs hold life, so Jains avoid them.',
    honey: 'Collecting honey harms bees.',
    alcohol: 'Fermentation involves countless micro-organisms, and it is an intoxicant.',
    roots: 'Pulling up a root kills the whole plant and many tiny organisms in the soil.',
    onion: 'A root vegetable, and considered tamasic.',
    garlic: 'A root vegetable, and considered tamasic.',
    mushroom: 'Fungi grow in damp, dark places full of micro-organisms.',
  },
};

export const reasonFor = (presetId, k) => {
  const r = REASONS[presetId] || {};
  return r[k] || r._ || '';
};

/** Label words that will flag an item: definite (red) and possible (Extra care). */
export function catches(k) {
  const d = K[k]; if (!d) return { red: [], care: [] };
  const pretty = t => t.replace(/^e(\d)/, 'E$1');
  return { red: [...new Set(d.t)].map(pretty), care: [...new Set(d.m || [])].map(pretty) };
}
