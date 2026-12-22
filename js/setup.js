// Okay2Eat setup wizard: way of eating -> allergies -> other names -> anything else -> summary.
// It only builds the same flat block list the app already uses ([{k}] and [{c}] items),
// so nothing about matching or syncing changes.
import { K, PRESETS, label, resolveItem } from './rules.js';

// ---------------------------------------------------------------- data
export const DIET_GROUPS = [
  { l: 'Faith & tradition', ids: ['baps', 'jain', 'kosher', 'hindu'] },
  { l: 'How you eat', ids: ['vegan', 'veg'] },
];
export const DIET_IDS = DIET_GROUPS.flatMap(g => g.ids);
export const ALLERGY_KEYS = ['milk', 'egg', 'peanut', 'treenut', 'wheat', 'gluten', 'soy', 'fish', 'shellfish', 'sesame', 'mustard', 'celery', 'lupin', 'sulphite'];
export const EXTRA_KEYS = ['onion', 'garlic', 'asafoetida', 'gelatin', 'alcohol', 'mushroom', 'honey', 'roots', 'pork', 'beef', 'meat', 'carmine', 'shellac', 'cysteine', 'rennet', 'bonechar'];

export const EMOJI = {
  baps: '🪔', jain: '✋', kosher: '✡️', hindu: '🐄', vegan: '🌱', veg: '🥦',
  milk: '🥛', egg: '🥚', peanut: '🥜', treenut: '🌰', wheat: '🌾', gluten: '🍞', soy: '🫘', fish: '🐟', shellfish: '🦐',
  sesame: '⚪', mustard: '🌭', celery: '🥬', lupin: '🫛', sulphite: '🍇',
  onion: '🧅', garlic: '🧄', asafoetida: '🫙', gelatin: '🍮', alcohol: '🍺', mushroom: '🍄', honey: '🍯', roots: '🥕',
  pork: '🐖', beef: '🐂', meat: '🍗', carmine: '🔴', shellac: '✨', cysteine: '🧪', rennet: '🧀', bonechar: '🦴',
};

// Short names for the allergy grid and chips (the full labels live in rules.js).
const SHORT = { milk: 'Milk / dairy', treenut: 'Tree nuts', shellfish: 'Shellfish', sulphite: 'Sulphites', roots: 'Root veg',
  meat: 'Meat & poultry', carmine: 'Carmine', cysteine: 'L-cysteine', rennet: 'Animal rennet', bonechar: 'Bone phosphate', honey: 'Honey', mushroom: 'Mushroom' };
export const short = k => SHORT[k] || K[k].l;

// Other names a label may use. Every term here is also a rule term in rules.js (a test checks this).
export const NOTES = {
  milk: [['whey', 'left over from cheese-making'], ['casein', 'milk protein'], ['ghee', 'clarified butter'], ['paneer', 'Indian fresh cheese'], ['lactose', 'milk sugar']],
  egg: [['albumin', 'egg white protein'], ['lysozyme', 'enzyme from egg white'], ['e1105', 'lysozyme as an E number'], ['mayonnaise', 'made with egg yolk'], ['meringue', 'whipped egg white']],
  peanut: [['groundnut', 'another word for peanut'], ['arachis oil', 'peanut oil'], ['monkey nut', 'peanut in its shell']],
  treenut: [['praline', 'nuts cooked in sugar'], ['marzipan', 'almond paste'], ['gianduja', 'hazelnut chocolate']],
  wheat: [['atta', 'whole-wheat flour'], ['maida', 'refined wheat flour'], ['semolina', 'coarse durum wheat'], ['sooji', 'semolina'], ['bulgur', 'cracked wheat']],
  gluten: [['malt', 'usually made from barley'], ['barley', 'contains gluten'], ['rye', 'contains gluten'], ['seitan', 'pure wheat gluten'], ['spelt', 'an old type of wheat']],
  soy: [['tofu', 'soybean curd'], ['edamame', 'young soybeans'], ['miso', 'fermented soy paste'], ['tamari', 'a soy sauce'], ['tempeh', 'fermented soybeans']],
  fish: [['anchovy', 'small fish, common in sauces'], ['isinglass', 'from fish bladders, clears drinks'], ['surimi', 'fish paste, as in crab sticks'], ['dashi', 'Japanese fish stock'], ['bonito', 'dried tuna flakes']],
  shellfish: [['oyster sauce', 'made from oysters'], ['krill', 'tiny shrimp-like animals'], ['calamari', 'squid'], ['shrimp paste', 'fermented shrimp'], ['belacan', 'Malaysian shrimp paste']],
  sesame: [['tahini', 'sesame paste'], ['til', 'Hindi for sesame'], ['gingelly', 'sesame oil'], ['benne', 'sesame seeds'], ['halva', 'sweet made from sesame']],
  mustard: [['mustard oil', 'common in Indian cooking'], ['mustard flour', 'ground mustard seed']],
  celery: [['celeriac', 'celery root'], ['celery salt', 'salt with ground celery seed']],
  lupin: [['lupine', 'other spelling'], ['lupin flour', 'used in some breads']],
  sulphite: [['e220', 'sulphur dioxide'], ['metabisulphite', 'common in dried fruit'], ['e223', 'sodium metabisulphite']],
  gelatin: [['e441', 'gelatin as an E number'], ['collagen', 'the protein gelatin is made from'], ['aspic', 'savoury meat jelly']],
  onion: [['shallot', 'small mild onion'], ['leek', 'onion family'], ['chives', 'onion family'], ['scallion', 'spring onion']],
  garlic: [['ramson', 'wild garlic'], ['garlic salt', 'salt with garlic']],
  asafoetida: [['hing', 'Hindi name'], ['ferula', 'the plant it comes from'], ['compounded asafoetida', 'hing mixed with flour']],
  alcohol: [['mirin', 'sweet rice wine'], ['marsala', 'fortified wine'], ['kirsch', 'cherry brandy']],
  mushroom: [['shiitake', 'a mushroom'], ['mycoprotein', 'fungus protein, as in Quorn'], ['porcini', 'a mushroom']],
  honey: [['propolis', 'bee resin'], ['royal jelly', 'made by bees'], ['e901', 'beeswax']],
  meat: [['gravy', 'usually made from meat juices'], ['tallow', 'beef or mutton fat'], ['schmaltz', 'chicken fat']],
  pork: [['lard', 'pork fat'], ['gammon', 'cured pork leg'], ['pancetta', 'Italian bacon'], ['porcine', 'from pigs']],
  beef: [['tallow', 'beef fat'], ['suet', 'hard beef fat'], ['bovine', 'from cattle']],
  carmine: [['cochineal', 'the insect it comes from'], ['e120', 'carmine as an E number']],
  rennet: [['pepsin', 'stomach enzyme'], ['lipase', 'often from animals']],
  shellac: [['e904', 'shellac as an E number'], ["confectioner's glaze", 'makes sweets shiny']],
  cysteine: [['e920', 'L-cysteine as an E number']],
  bonechar: [['e542', 'bone phosphate']],
};
const term = t => /^e\d/.test(t) ? t.toUpperCase() : t.charAt(0).toUpperCase() + t.slice(1);
// Names from NOTES that the short name doesn't already show ("Asafoetida (hing)" shows hing).
export const otherNames = k => NOTES[k].map(([t]) => t).filter(t => !short(k).toLowerCase().includes(t));

// ---------------------------------------------------------------- list <-> selection
const preset = id => PRESETS.find(p => p.id === id);

/** Ways of eating that are fully on the list. One that sits wholly inside another
 *  (Kosher inside Saatvik, Vegetarian inside Jain) adds nothing, so it isn't reported. */
export function dietsIn(list) {
  const ks = new Set(list.filter(it => it.k).map(it => it.k));
  const full = DIET_IDS.filter(id => preset(id).k.every(k => ks.has(k)));
  const inside = (a, b) => a !== b && preset(a).k.every(k => preset(b).k.includes(k)) && preset(b).k.length > preset(a).k.length;
  return full.filter(a => !full.some(b => inside(a, b)));
}
/** key -> name of the first chosen way of eating that already covers it. */
export function coverMap(diets) {
  const m = {};
  for (const id of diets) for (const k of preset(id).k) if (!m[k]) m[k] = preset(id).l;
  return m;
}
/** Split a flat list into wizard choices. */
export function fromList(list) {
  const diets = dietsIn(list), cov = coverMap(diets);
  const keys = list.filter(it => it.k && !cov[it.k]).map(it => it.k);
  return {
    diets: new Set(diets),
    allergens: new Set(keys.filter(k => ALLERGY_KEYS.includes(k))),
    extras: new Set(keys.filter(k => !ALLERGY_KEYS.includes(k))),
    custom: list.filter(it => it.c).map(it => it.c),
  };
}
/** Turn wizard choices back into a flat list, without duplicates. */
export function toList(sel) {
  const out = [], seen = new Set();
  const add = k => { if (K[k] && !seen.has(k)) { seen.add(k); out.push({ k }); } };
  for (const id of DIET_IDS) if (sel.diets.has(id)) preset(id).k.forEach(add);
  ALLERGY_KEYS.forEach(k => sel.allergens.has(k) && add(k));
  for (const k of sel.extras) add(k);
  for (const c of sel.custom) if (!out.some(x => x.c === c)) out.push({ c });
  return out;
}

// ---------------------------------------------------------------- UI
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const tick = '<span class="w-tick" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M20 6 9 17l-5-5"/></svg></span>';
const STEPS = ['diet', 'allergy', 'names', 'extra', 'done'];

/**
 * @param {{ getList: () => Array, setList: (list: Array) => void, savedTo: () => string, onDone: () => void }} app
 */
export function createSetup(app) {
  const root = document.getElementById('setup');
  let sel = null, step = 0;

  const covered = () => coverMap([...sel.diets]);
  // Items to show on the "other names" step: allergies first, then the extras, then what the diets cover.
  const nameKeys = () => {
    const picked = [...ALLERGY_KEYS.filter(k => sel.allergens.has(k)), ...sel.extras].filter(k => NOTES[k]);
    if (picked.length) return picked;
    return [...new Set([...sel.diets].flatMap(id => preset(id).k))].filter(k => NOTES[k] && NOTES[k].length >= 2);
  };
  const skipStep = i => STEPS[i] === 'names' && !nameKeys().length;

  function open(at = 'diet') {
    sel = fromList(app.getList());
    drawn = -1;
    step = Math.max(0, STEPS.indexOf(at));
    root.hidden = false;
    document.documentElement.classList.add('setup-open');
    draw();
  }
  function close() {
    root.hidden = true;
    document.documentElement.classList.remove('setup-open');
  }
  function go(d) {
    let i = step + d;
    while (i > 0 && i < STEPS.length - 1 && skipStep(i)) i += d;
    if (i < 0) return;
    if (i >= STEPS.length) return finish();
    step = i; draw();
  }
  function finish() {
    app.setList(toList(sel));
    close();
    app.onDone();
  }

  function head() {
    const bars = STEPS.map((s, i) => '<i' + (i <= step ? ' class="on"' : '') + '></i>').join('');
    const canSkip = ['diet', 'allergy', 'extra'].includes(STEPS[step]);
    return '<div class="w-top">' +
      (step ? '<button class="round" data-w="back" aria-label="Back"><svg class="ic"><use href="#i-back"/></svg></button>' : '') +
      '<div class="w-prog" role="progressbar" aria-label="Setup progress" aria-valuemin="1" aria-valuemax="' + STEPS.length + '" aria-valuenow="' + (step + 1) + '">' + bars + '</div>' +
      (canSkip ? '<button class="link plain" data-w="skip">Skip</button>' : '') + '</div>';
  }

  function dietStep() {
    return '<p class="w-kick"><svg class="ic"><use href="#i-shield"/></svg>Set up your list. About a minute.</p>' +
      '<h1 id="w-title" tabindex="-1">Do you follow a <em>way of eating</em>?</h1><p class="w-lead">Optional. Pick any that fit.</p>' +
      DIET_GROUPS.map(g => '<h2 class="w-gh">' + esc(g.l) + '</h2>' + g.ids.map(id => {
        const p = preset(id), on = sel.diets.has(id);
        return '<div class="w-card-wrap"><button class="w-card' + (on ? ' on' : '') + '" data-diet="' + id + '" aria-pressed="' + on + '"><span class="w-emo">' + EMOJI[id] + '</span>' +
          '<span class="w-txt"><b>' + esc(p.l) + '</b><small>' + esc(p.d) + '</small></span><span class="w-radio">' + (on ? tick : '') + '</span></button>' +
          '<button class="w-why" data-why="' + id + '">See the ' + p.k.length + ' items and why ›</button></div>';
      }).join('')).join('');
  }

  function allergyGrid(cov) {
    return '<div class="w-grid">' + ALLERGY_KEYS.map(k => {
      if (cov[k]) return '<button class="w-al covered" data-info="' + k + '" aria-label="' + esc(short(k)) + ', covered by ' + esc(cov[k]) + '. See why"><span class="w-emo">' + EMOJI[k] + '</span><span class="w-al-t">' + esc(short(k)) + '<small>In ' + esc(cov[k]) + '</small></span>' + tick + '</button>';
      const on = sel.allergens.has(k);
      return '<button class="w-al' + (on ? ' on' : '') + '" data-al="' + k + '" aria-pressed="' + on + '"><span class="w-emo">' + EMOJI[k] + '</span><span class="w-al-t">' + esc(short(k)) + '</span>' + (on ? tick : '') + '</button>';
    }).join('') + '</div>';
  }
  function allergyStep() {
    const cov = covered();
    const quick = ['top9', 'eu14'].map(id => {
      const p = preset(id), keys = p.k.filter(k => !cov[k]);
      const on = keys.length > 0 && keys.every(k => sel.allergens.has(k));
      return '<button class="w-quick' + (on ? ' on' : '') + '" data-quick="' + id + '" aria-pressed="' + on + '"><b>' + esc(p.l) + '</b><small>' + (id === 'top9' ? 'US top 9' : 'Adds gluten, celery, mustard…') + '</small></button>';
    }).join('');
    return '<h1 id="w-title" tabindex="-1">Any food <em>allergies</em>?</h1><p class="w-lead">Tap all that apply. We catch their other names too, like tahini for sesame.</p>' +
      '<div class="w-quicks">' + quick + '</div>' +
      '<div class="w-own-top">' + addBox('Add your own, e.g. kiwi', true) + '</div>' +
      allergyGrid(cov) +
      (Object.keys(cov).some(k => ALLERGY_KEYS.includes(k)) ? '<p class="w-note">Greyed ones are already in your way of eating. Tap one to see why.</p>' : '');
  }

  function namesStep() {
    const ks = nameKeys(), k = ks[0];
    const rows = NOTES[k].slice(0, 5).map(([t, d]) => '<li><b>' + esc(term(t)) + '</b><span>' + esc(d) + '</span></li>').join('');
    const more = ks.slice(1, 3).map(x => short(x) + ' (' + otherNames(x).slice(0, 2).map(term).join(', ') + '…)');
    const rest = ks.length - 1 - more.length;
    return '<div class="w-center"><div class="w-badge">' + EMOJI[k] + '</div>' +
      '<h1 id="w-title" tabindex="-1">Other names<br>for <em>' + esc(short(k)) + '</em></h1>' +
      '<p class="w-lead">Labels use all of these. You don’t need to remember them. We do.</p></div>' +
      '<ul class="w-names">' + rows + '</ul>' +
      '<p class="w-plus">' + (more.length ? 'Plus ' + esc(more.join(' and ')) + (rest > 0 ? ' and ' + rest + ' more' : '') + '.<br>' : '') + 'All checked on every scan.</p>';
  }

  function extraStep() {
    const cov = covered();
    const chips = EXTRA_KEYS.map(k => {
      if (cov[k]) return '<button class="w-chip covered" data-info="' + k + '">' + tick + esc(short(k)) + '</button>';
      const on = sel.extras.has(k);
      return '<button class="w-chip' + (on ? ' on' : '') + '" data-ex="' + k + '" aria-pressed="' + on + '">' + EMOJI[k] + ' ' + esc(short(k)) + '</button>';
    }).join('');
    const names = [...sel.diets].map(id => preset(id).l);
    return '<h1 id="w-title" tabindex="-1">Anything else you <em>skip</em>?</h1><p class="w-lead">Single items, on top of what you picked.</p>' +
      '<div class="w-chips">' + chips + '</div>' +
      (names.length ? '<p class="w-note">Ticked ones are already covered by ' + esc(names.join(' and ')) + '. Tap one to see why.</p>' : '') +
      addBox('Something else, e.g. palm oil', false);
  }

  // Type-your-own box. withExtras: also list single items picked here that aren't in the grid above.
  function addBox(ph, withExtras) {
    const ex = withExtras ? [...sel.extras].map(k => '<span class="w-chip on">' + EMOJI[k] + ' ' + esc(short(k)) + '<button data-ex="' + k + '" aria-label="Remove ' + esc(short(k)) + '">✕</button></span>') : [];
    const own = ex.concat(sel.custom.map((c, i) => '<span class="w-chip on">' + esc(c) + '<button data-rm="' + i + '" aria-label="Remove ' + esc(c) + '">✕</button></span>')).join('');
    return '<form class="field big" id="w-add" autocomplete="off"><svg class="ic lead" aria-hidden="true"><use href="#i-search"/></svg>' +
      '<label class="sr" for="w-add-in">Add your own</label><input type="search" id="w-add-in" placeholder="' + esc(ph) + '" enterkeyhint="done">' +
      '<button class="round brand" aria-label="Add"><svg class="ic"><use href="#i-plus"/></svg></button></form>' +
      '<div class="w-sugg" id="w-sugg"></div>' +
      (own ? '<div class="w-chips own">' + own + '</div>' : '');
  }

  function doneStep() {
    const list = toList(sel);
    const diets = [...sel.diets].map(id => preset(id));
    const singles = [...ALLERGY_KEYS.filter(k => sel.allergens.has(k)), ...sel.extras].map(short).concat(sel.custom);
    const what = singles.slice(0, 4).join(', ') + (singles.length > 4 ? ' and ' + (singles.length - 4) + ' more' : '');
    const dietTxt = diets.map(p => p.l + '’s ' + p.k.length).join(', ');
    const sub = [what, dietTxt].filter(Boolean).join(singles.length ? ' and ' : '');
    const ex = [...new Set([...ALLERGY_KEYS.filter(k => sel.allergens.has(k)), ...sel.extras, ...[...sel.diets].flatMap(id => preset(id).k)])]
      .filter(k => NOTES[k]).slice(0, 2).map(k => term(otherNames(k)[0]) + ' for ' + short(k).toLowerCase());
    const row = (cls, title, small) => '<li class="' + cls + '">' + tick + '<div>' + esc(title) + (small ? '<small>' + esc(small) + '</small>' : '') + '</div></li>';
    if (!list.length) {
      return '<div class="w-center"><div class="w-ring"><svg class="ic"><use href="#i-shield"/></svg></div><h1 id="w-title" tabindex="-1">Nothing picked yet</h1>' +
        '<p class="w-lead">Okay2Eat checks labels against your list, so it needs at least one thing to look for. Go back and pick a way of eating, an allergy, or anything else you skip.</p></div>';
    }
    return '<div class="w-center"><div class="w-ring"><svg class="ic"><use href="#i-shield"/></svg></div><h1 id="w-title" tabindex="-1">Your list is <em>ready</em></h1></div>' +
      '<ul class="w-sum">' +
      row('', 'Blocking ' + list.length + ' item' + (list.length === 1 ? '' : 's'), sub) +
      row('', 'Catching hidden names too', ex.length ? 'Like ' + ex.join(' and ') : 'Including E numbers and other spellings') +
      row('w-care', '“May contain” and maybe-sources', 'Still green, with an Extra care note') +
      row('', app.savedTo(), app.savedTo().startsWith('Saved to') ? 'Same list on every phone you sign in on' : 'Kept on this phone') +
      '</ul>';
  }

  let drawn = -1; // step on screen; redrawing the same step keeps the scroll position
  function draw() {
    const s = STEPS[step], same = drawn === step;
    const top = same ? root.querySelector('#w-body').scrollTop : 0;
    drawn = step;
    const body = s === 'diet' ? dietStep() : s === 'allergy' ? allergyStep() : s === 'names' ? namesStep() : s === 'extra' ? extraStep() : doneStep();
    const empty = s === 'done' && !toList(sel).length;
    const cta = s === 'done' ? (empty ? 'Go back' : 'Start scanning') : 'Continue';
    root.innerHTML = '<div class="w-in">' + head() + '<div class="w-body" id="w-body">' + body + '</div>' +
      '<div class="w-foot"><button class="btn wide-btn" data-w="' + (empty ? 'back' : 'next') + '">' + cta + '</button>' +
      (s === 'done' && !empty ? '<p class="fine center">A helper, not medical advice. For a severe allergy, always read the pack.</p>' : '') + '</div></div>';
    root.querySelector('#w-body').scrollTop = top;
    if (!same) { const t = root.querySelector('#w-title'); if (t) t.focus({ preventScroll: true }); }
    if (s === 'extra' || s === 'allergy') wireAdd();
  }

  function sugg() {
    const inp = root.querySelector('#w-add-in'), box = root.querySelector('#w-sugg');
    const q = inp.value.trim().toLowerCase();
    if (!q) { box.innerHTML = ''; return; }
    const cov = covered();
    const ks = Object.keys(K).filter(k => !cov[k] && !sel.allergens.has(k) && !sel.extras.has(k) &&
      (K[k].l.toLowerCase().includes(q) || K[k].t.some(t => t.startsWith(q)))).slice(0, 4);
    const exact = ks.some(k => K[k].l.toLowerCase() === q || K[k].t.includes(q));
    box.innerHTML = (exact ? '' : '<button data-own="1"><b>' + esc(inp.value.trim()) + '</b><small>add as your own word</small></button>') +
      ks.map(k => { const hit = K[k].t.find(t => t.startsWith(q)); return '<button data-k="' + k + '"><b>' + esc(hit && !K[k].l.toLowerCase().includes(q) ? term(hit) : short(k)) + '</b><small>' + (hit && !K[k].l.toLowerCase().includes(q) ? 'part of ' + esc(short(k)) : 'catches its other names too') + '</small></button>'; }).join('');
  }
  function addRaw(raw) {
    const it = resolveItem(raw); if (!it) return;
    if (it.k) {
      if (covered()[it.k]) { /* already covered */ }
      else if (ALLERGY_KEYS.includes(it.k)) sel.allergens.add(it.k);
      else sel.extras.add(it.k);
    } else if (!sel.custom.includes(it.c)) sel.custom.push(it.c);
    draw();
    const inp = root.querySelector('#w-add-in'); if (inp) inp.focus({ preventScroll: true });
  }
  function wireAdd() {
    const f = root.querySelector('#w-add'), inp = root.querySelector('#w-add-in');
    f.onsubmit = e => { e.preventDefault(); if (inp.value.trim()) addRaw(inp.value); };
    inp.oninput = sugg;
  }

  root.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || !root.contains(b)) return;
    const d = b.dataset;
    if (d.w === 'back') return go(-1);
    if (d.w === 'next') return go(1);
    if (d.w === 'skip') {
      if (STEPS[step] === 'diet') sel.diets.clear();
      if (STEPS[step] === 'allergy') sel.allergens.clear();
      return go(1);
    }
    if (d.why) return app.showPreset(d.why);
    if (d.info) { const by = [...sel.diets].find(id => preset(id).k.includes(d.info)); return app.showItem(d.info, by); }
    if (d.diet) { sel.diets.has(d.diet) ? sel.diets.delete(d.diet) : sel.diets.add(d.diet); return draw(); }
    if (d.al) { sel.allergens.has(d.al) ? sel.allergens.delete(d.al) : sel.allergens.add(d.al); return draw(); }
    if (d.quick) {
      const cov = covered(), keys = preset(d.quick).k.filter(k => !cov[k]);
      const all = keys.every(k => sel.allergens.has(k));
      keys.forEach(k => all ? sel.allergens.delete(k) : sel.allergens.add(k));
      return draw();
    }
    if (d.ex) { sel.extras.has(d.ex) ? sel.extras.delete(d.ex) : sel.extras.add(d.ex); return draw(); }
    if (d.rm) { sel.custom.splice(+d.rm, 1); return draw(); }
    if (d.k) return addRaw(K[d.k].l);
    if (d.own) return addRaw(root.querySelector('#w-add-in').value);
  });

  return { open, close, isOpen: () => !root.hidden };
}

export { label };
