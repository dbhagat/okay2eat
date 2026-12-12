import { K, PRESETS, label, analyse, highlight, resolveItem, validBarcode } from './rules.js';

// ---------------------------------------------------------------- helpers
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const digits = s => String(s || '').replace(/\D/g, '');
function toast(m) { const t = $('toast'); t.textContent = m; t.classList.add('on'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('on'), 2400); }

const SAMPLE = 'Ingredients: Wheat flour, sugar, palm oil, whey powder (milk), dextrose, onion powder, salt, raising agents (E500), emulsifier (E471), natural flavouring, gelatine. May contain traces of sesame and nuts.';
const OFF = 'https://world.openfoodfacts.org';
const OFF_FIELDS = 'code,product_name,product_name_en,brands,lang,ingredients_text,ingredients_text_en,traces_tags,allergens_tags,ingredients_analysis_tags,image_front_small_url';
const TESSERACT = 'https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/dist/tesseract.min.js';

// ---------------------------------------------------------------- state
const LS = 'okay2eat.v1';
let list = [];        // [{k:'onion'} | {c:'custom term'}]
let products = {};    // barcode -> {code,name,brand,img,text,traces,allergens,nonVeg,foreign,source:'off'|'you',at}
let prev = null;      // undo snapshot of list
let current = null;   // barcode being checked or entered (null = no barcode)
let account = null;   // {email} when signed in

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(LS) || 'null');
    if (s) { list = (s.list || []).filter(it => (it.k && K[it.k]) || it.c); products = s.products || {}; account = s.account || null; }
  } catch (e) { /* ignore corrupt storage */ }
}
function save() {
  try { localStorage.setItem(LS, JSON.stringify({ list, products, account })); } catch (e) { toast('Could not save on this device'); }
  queueListSync();
}
const has = it => list.some(x => (x.k && x.k === it.k) || (x.c && it.c && x.c === it.c));

// ---------------------------------------------------------------- tabs & list UI
function tab(t) {
  $('v-scan').hidden = t !== 'scan'; $('v-list').hidden = t !== 'list';
  $('tab-scan').setAttribute('aria-selected', t === 'scan'); $('tab-list').setAttribute('aria-selected', t === 'list');
  if (t !== 'scan') stopCamera();
}
function render() {
  $('chips').innerHTML = list.map((it, i) => '<span class="chip' + (it.k ? '' : ' custom') + '">' + esc(label(it)) +
    '<button aria-label="Remove ' + esc(label(it)) + '" data-i="' + i + '">×</button></span>').join('');
  $('empty').hidden = list.length > 0;
  $('sub').textContent = list.length
    ? 'Checking against ' + list.length + ' blocked item' + (list.length > 1 ? 's' : '') + '.'
    : 'Your block list is empty. Add what you never eat.';
  $('presets').innerHTML = PRESETS.map(p => {
    const n = p.k.filter(k => !has({ k })).length;
    return '<button class="preset' + (p.mine ? ' mine' : '') + '" data-p="' + p.id + '"><b>' + esc(p.l) + (n ? '' : ' ✓') + '</b><span class="small">' +
      esc(p.d) + (n ? ' · adds ' + n : ' · all added') + '</span></button>';
  }).join('');
  const n = Object.keys(products).length;
  $('saved-count').textContent = n ? n + ' product' + (n > 1 ? 's' : '') + ' remembered on this phone.' : 'None yet. Products you scan are remembered here.';
  $('b-forget').hidden = !n;
}
function snapshot() { prev = JSON.stringify(list); $('b-undo').hidden = false; }
function addItem(raw) {
  const it = resolveItem(raw); if (!it) return;
  if (has(it)) { toast(label(it) + ' is already on your list'); return; }
  const q = String(raw).trim().toLowerCase();
  snapshot(); list.push(it); save(); render();
  toast('Added ' + label(it) + (it.k && K[it.k].l.toLowerCase() !== q ? ' (catches ' + q + ' and more)' : ''));
}
function sugg() {
  const q = $('add').value.trim().toLowerCase();
  const ks = q ? Object.keys(K).filter(k => K[k].l.toLowerCase().includes(q) || K[k].t.some(t => t.startsWith(q))) : [];
  $('sugg').innerHTML = ks.filter(k => !has({ k })).slice(0, 6).map(k => '<button data-k="' + k + '">' + esc(K[k].l) + '</button>').join('');
}

// ---------------------------------------------------------------- camera scanning
const FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e'];
let detector = null, stream = null, scanning = false, busy = false, torchOn = false;
const grab = document.createElement('canvas');

async function getDetector() {
  if (detector) return detector;
  if ('BarcodeDetector' in window) {
    try {
      const sup = await window.BarcodeDetector.getSupportedFormats();
      const f = FORMATS.filter(x => sup.includes(x));
      if (f.length) { detector = new window.BarcodeDetector({ formats: f }); return detector; }
    } catch (e) { /* fall through to ZXing */ }
  }
  // iPhone Safari and others: ZXing (WebAssembly), served from this site.
  const api = window.BarcodeDetectionAPI;
  if (!api) throw new Error('Barcode reader failed to load');
  api.prepareZXingModule({
    overrides: { locateFile: (path, prefix) => path.endsWith('.wasm') ? new URL('vendor/zxing/' + path, document.baseURI).href : prefix + path },
  });
  detector = new api.BarcodeDetector({ formats: FORMATS });
  return detector;
}

function scanMsg(m) { $('scan-msg').textContent = m; }

async function startCamera() {
  if (!list.length) { toast('Add your block list first'); tab('list'); return; }
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
    scanMsg('The camera needs a secure (https) page. Type the barcode number below instead.'); return;
  }
  hideResult(); $('enter').hidden = true;
  scanMsg('Starting camera…');
  try {
    const det = getDetector();
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
    });
    const v = $('video'); v.srcObject = stream; await v.play().catch(() => {});
    await det;
  } catch (e) {
    stopCamera();
    const n = e && e.name;
    scanMsg(n === 'NotAllowedError' ? 'Camera access was blocked. Allow the camera for this site in your browser settings, or type the barcode below.'
      : n === 'NotFoundError' || n === 'OverconstrainedError' ? 'No camera found. Type the barcode number below.'
      : 'Couldn’t start the camera (' + (e && e.message || n || 'unknown') + '). Type the barcode below.');
    return;
  }
  const track = stream.getVideoTracks()[0];
  const caps = track && track.getCapabilities ? track.getCapabilities() : {};
  $('b-torch').hidden = !caps.torch; torchOn = false;
  $('scanner').classList.add('live'); $('scan-live').hidden = false; $('scanner').classList.remove('hit');
  $('scan-hint').textContent = 'Hold the barcode inside the box';
  scanning = true; tick();
}

function stopCamera() {
  scanning = false;
  if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; }
  const v = $('video'); if (v) v.srcObject = null;
  $('scanner').classList.remove('live'); $('scan-live').hidden = true;
  scanMsg('Point your camera at the barcode on the pack.');
}

async function tick() {
  if (!scanning) return;
  const v = $('video');
  if (!busy && v.readyState >= 2 && v.videoWidth) {
    busy = true;
    try {
      // Read only the middle of the frame (where the guide box is) at a modest size: faster and fewer false reads.
      const vw = v.videoWidth, vh = v.videoHeight;
      const cw = Math.round(vw * 0.9), ch = Math.round(vh * 0.6);
      const scale = Math.min(1, 960 / cw);
      grab.width = Math.round(cw * scale); grab.height = Math.round(ch * scale);
      grab.getContext('2d', { willReadFrequently: true }).drawImage(v, (vw - cw) / 2, (vh - ch) / 2, cw, ch, 0, 0, grab.width, grab.height);
      const found = await detector.detect(grab);
      const hit = found.map(b => digits(b.rawValue)).find(validBarcode);
      if (hit && scanning) {
        $('scanner').classList.add('hit');
        if (navigator.vibrate) navigator.vibrate(60);
        stopCamera();
        $('code').value = hit;
        lookup(hit);
        busy = false; return;
      }
    } catch (e) { /* a bad frame; keep going */ }
    busy = false;
  }
  setTimeout(tick, 150);
}

async function toggleTorch() {
  const track = stream && stream.getVideoTracks()[0]; if (!track) return;
  torchOn = !torchOn;
  try { await track.applyConstraints({ advanced: [{ torch: torchOn }] }); } catch (e) { torchOn = false; toast('Light not available'); }
  $('b-torch').textContent = torchOn ? 'Light off' : 'Light';
}

document.addEventListener('visibilitychange', () => { if (document.hidden) stopCamera(); });

// ---------------------------------------------------------------- Open Food Facts
const tagsToText = tags => (tags || []).map(t => String(t).replace(/^[a-z]{2}:/, '').replace(/-/g, ' '));

async function fetchOFF(code) {
  const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), 12000);
  try {
    const r = await fetch(OFF + '/api/v2/product/' + encodeURIComponent(code) + '.json?fields=' + OFF_FIELDS, { signal: ctl.signal });
    if (r.status === 404) return { found: false };
    if (!r.ok) throw new Error('Open Food Facts returned ' + r.status);
    const j = await r.json();
    if (!j || j.status !== 1 || !j.product) return { found: false };
    const p = j.product;
    const text = (p.ingredients_text_en || p.ingredients_text || '').trim();
    return {
      found: true,
      product: {
        code, source: 'off', at: Date.now(),
        name: p.product_name_en || p.product_name || '',
        brand: (p.brands || '').split(',')[0].trim(),
        img: p.image_front_small_url || '',
        text,
        traces: tagsToText(p.traces_tags),
        allergens: tagsToText(p.allergens_tags),
        nonVeg: (p.ingredients_analysis_tags || []).includes('en:non-vegetarian'),
        foreign: !p.ingredients_text_en && !!p.ingredients_text && p.lang && p.lang !== 'en',
      },
    };
  } finally { clearTimeout(to); }
}

async function lookup(code) {
  code = digits(code);
  if (code.length < 8) { toast('Enter the full barcode number'); return; }
  if (!list.length) { toast('Add your block list first'); tab('list'); return; }
  current = code;
  $('enter').hidden = true;
  showBusy('Looking up ' + code + '…');
  const saved = products[code];
  if (saved && saved.source === 'you') { showProduct(saved); return; }
  let res;
  try { res = await fetchOFF(code); }
  catch (e) {
    if (saved) { showProduct(saved, 'You’re offline, so this uses the copy saved on ' + new Date(saved.at).toLocaleDateString() + '.'); return; }
    hideResult();
    openEnter(code, 'Couldn’t reach Open Food Facts', 'Check your connection, or enter the ingredients from the pack. They’ll be remembered for barcode ' + code + '.');
    return;
  }
  if (res.found && res.product.text) {
    products[code] = res.product; save(); render();
    showProduct(res.product);
  } else {
    hideResult();
    const name = res.found && res.product.name ? '“' + res.product.name + '” is in Open Food Facts but has no ingredient list yet.' : 'Barcode ' + code + ' isn’t in Open Food Facts yet.';
    openEnter(code, 'Not found. Add the ingredients', name + ' Take a photo of the ingredients or type them in. This phone will remember them for next time.',
      res.found ? res.product : null);
  }
}

// ---------------------------------------------------------------- results
function hideResult() { $('result').hidden = true; }

function showBusy(msg) {
  $('result').hidden = false;
  const v = $('verdict'); v.className = 'verdict busy'; v.innerHTML = '<h2></h2>'; v.querySelector('h2').textContent = msg;
  $('product').hidden = true; $('detail').innerHTML = ''; $('b-fix').hidden = true;
}

function showProduct(p, notice) {
  const extra = { traces: p.traces || [], nonVeg: !!p.nonVeg };
  // OFF's allergen tags count as part of the ingredients (they come from the "Contains" line).
  const text = p.text + (p.allergens && p.allergens.length ? '\nAllergens: ' + p.allergens.join(', ') : '');
  const r = analyse(text, list, extra);
  const notes = [...r.notes];
  if (p.foreign) notes.push('the ingredients are not in English, so some items may be missed');
  renderVerdict(r, notes);

  const src = p.source === 'you'
    ? 'Ingredients you entered on ' + new Date(p.at).toLocaleDateString()
    : 'From <a href="' + OFF + '/product/' + encodeURIComponent(p.code) + '" target="_blank" rel="noopener">Open Food Facts</a>';
  $('product').hidden = false;
  $('product').innerHTML = '<div class="prod">' + (p.img ? '<img src="' + esc(p.img) + '" alt="" loading="lazy" referrerpolicy="no-referrer">' : '') +
    '<div><b>' + esc(p.name || 'Unnamed product') + '</b><span class="small">' + esc([p.brand, 'barcode ' + p.code].filter(Boolean).join(' · ')) +
    '<br>' + src + '</span>' + (notice ? '<br><span class="small">' + esc(notice) + '</span>' : '') + '</div></div>';
  renderDetail(text, r, p.traces);
  $('b-fix').hidden = false;
  $('result').hidden = false;
  $('result').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function showText(text, source) {
  const r = analyse(text, list);
  renderVerdict(r, r.notes);
  $('product').hidden = false;
  $('product').innerHTML = '<span class="small">' + esc(source) + '</span>';
  renderDetail(text, r, []);
  $('b-fix').hidden = true;
  $('result').hidden = false;
  $('result').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function renderVerdict(r, notes) {
  const v = $('verdict');
  if (!r.ok) {
    v.className = 'verdict red';
    v.innerHTML = '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M8 8l8 8M16 8l-8 8"/></svg><h2>Don’t eat this</h2><p class="why"></p>';
    v.querySelector('.why').textContent = 'Contains ' + r.red.map(x => label(x.it) + ' (' + x.terms.join(', ') + ')').join('; ') + '.';
    return;
  }
  v.className = 'verdict green';
  v.innerHTML = '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M7 12.5l3.2 3.2L17 9"/></svg><h2>Good to eat</h2><p class="why"></p><p class="care" hidden></p>';
  v.querySelector('.why').textContent = 'None of your ' + list.length + ' blocked items found.';
  // Group by reason so the note stays short: "Onion, Garlic (from flavouring); Egg (trace warning)".
  const groups = new Map();
  const put = (why, name) => { if (!groups.has(why)) groups.set(why, []); if (!groups.get(why).includes(name)) groups.get(why).push(name); };
  for (const x of r.care) {
    if (x.traces && x.traces.length) put('trace warning on the pack', label(x.it));
    if (x.maybe && x.maybe.length) put('can come from ' + x.maybe.join(', '), label(x.it));
  }
  const care = [...groups].map(([why, names]) => names.join(', ') + ' (' + why + ')');
  if (care.length || notes.length) {
    const c = v.querySelector('.care'); c.hidden = false;
    c.innerHTML = '<b>Extra care:</b> ';
    const parts = [];
    if (care.length) parts.push('might contain ' + care.join('; '));
    parts.push(...notes);
    c.append(parts.join('. ') + '. Details below.');
  }
}

function renderDetail(text, r, traces) {
  let h = '<div class="panel">';
  if (r.res.length) {
    h += '<ul class="hits">' + r.res.map(x => {
      const parts = [];
      if (x.lvl === 'red') parts.push('found: ' + x.terms.join(', '));
      if (x.traces && x.traces.length) parts.push('“may contain” warning: ' + x.traces.join(', '));
      if (x.maybe && x.maybe.length) parts.push('can come from it: ' + x.maybe.join(', '));
      return '<li><span class="tag ' + (x.lvl === 'red' ? 't-red">Contains' : 't-care">Extra care') + '</span><b>' + esc(label(x.it)) +
        '</b><br><span class="small">' + esc(parts.join(' · ')) + '</span></li>';
    }).join('') + '</ul>';
  } else {
    h += '<p class="small" style="margin:0">Nothing from your list was found.</p>';
  }
  h += '<h2 class="h" style="margin-top:16px">Ingredients</h2><div class="ing">' + highlight(text, r.res, esc) + '</div>';
  if (traces && traces.length) h += '<p class="small">Open Food Facts trace warnings: ' + esc(traces.join(', ')) + '</p>';
  h += '</div>';
  $('detail').innerHTML = h;
}

// ---------------------------------------------------------------- entering ingredients (fallback)
let enterProduct = null;
function openEnter(code, title, msg, base) {
  current = code || null; enterProduct = base || null;
  $('enter-title').textContent = title;
  $('enter-msg').textContent = msg;
  $('ocr-msg').hidden = true;
  $('b-sample').hidden = !!code;
  if (!code || !(products[code] && products[code].text)) $('txt').value = '';
  $('enter').hidden = false;
  $('enter').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function submitEnter() {
  const text = $('txt').value.trim();
  if (!text) { toast('Type or photograph the ingredients first'); return; }
  if (!list.length) { toast('Add your block list first'); tab('list'); return; }
  $('enter').hidden = true;
  if (current) {
    const old = products[current] || enterProduct || {};
    const p = { code: current, name: old.name || '', brand: old.brand || '', img: old.img || '', text, traces: [], allergens: [], nonVeg: false, foreign: false, source: 'you', at: Date.now() };
    products[current] = p; save(); render(); pushProduct(p);
    toast('Saved for barcode ' + current);
    showProduct(p);
  } else {
    showText(text, 'Ingredients you entered');
  }
}

// OCR with Tesseract.js, loaded only when someone first uses a label photo.
let tessLoad = null;
function loadTesseract() {
  if (window.Tesseract) return Promise.resolve();
  if (!tessLoad) tessLoad = new Promise((ok, no) => {
    const s = document.createElement('script'); s.src = TESSERACT; s.onload = ok;
    s.onerror = () => { tessLoad = null; no(new Error('Could not load the text reader. Are you online?')); };
    document.head.appendChild(s);
  });
  return tessLoad;
}
function shrink(file, max = 2000) {
  return new Promise((ok, no) => {
    const img = new Image(); const u = URL.createObjectURL(file);
    img.onload = () => {
      const s = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(u); ok(c);
    };
    img.onerror = () => { URL.revokeObjectURL(u); no(new Error('Could not open that photo')); };
    img.src = u;
  });
}
async function readLabel(file) {
  const m = $('ocr-msg'); m.hidden = false; m.textContent = 'Reading the label… (the first time takes a little longer)';
  $('b-enter-photo').disabled = true;
  let worker;
  try {
    const canvas = await shrink(file);
    // A barcode in the photo is a bonus: use it if we don't have one yet.
    if (!current) {
      try { const det = await getDetector(); const f = await det.detect(canvas); const c = f.map(b => digits(b.rawValue)).find(validBarcode); if (c) current = c; } catch (e) { /* no barcode, fine */ }
    }
    await loadTesseract();
    worker = await window.Tesseract.createWorker('eng', 1, {
      logger: x => { if (x.status === 'recognizing text') m.textContent = 'Reading the label… ' + Math.round(x.progress * 100) + '%'; },
    });
    const { data } = await worker.recognize(canvas);
    let text = (data.text || '').replace(/[ \t]+/g, ' ').replace(/\n{2,}/g, '\n').trim();
    const i = text.toLowerCase().indexOf('ingredient');
    if (i > 0) text = text.slice(i);
    if (!text) { m.textContent = 'Couldn’t find any text. Try a closer, sharper photo in good light, or type the ingredients.'; return; }
    $('txt').value = text;
    m.textContent = 'Done. Photo reading isn’t perfect, so compare the text with the pack and fix any mistakes, then tap Check.' + (current ? ' It will be saved for barcode ' + current + '.' : '');
  } catch (e) {
    m.textContent = (e && e.message) || 'Couldn’t read the photo. Type the ingredients instead.';
  } finally {
    $('b-enter-photo').disabled = false;
    if (worker) worker.terminate().catch(() => {});
  }
}


// ---------------------------------------------------------------- accounts (optional, magic link)
// The server keeps each user's list. The phone keeps a copy so scanning works offline.
let accountsOn = false, syncTimer = null, lastSynced = null;
const DIRTY = 'okay2eat.dirty';

async function api(path, opts = {}) {
  const r = await fetch(path, {
    method: opts.method || 'GET', credentials: 'same-origin',
    headers: opts.body ? { 'Content-Type': 'application/json' } : {},
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  let j = null; try { j = await r.json(); } catch (e) { /* empty */ }
  if (!r.ok) { const e = new Error((j && j.error) || 'HTTP ' + r.status); e.status = r.status; e.code = j && j.error; throw e; }
  return j;
}

function renderAccount() {
  $('account').hidden = !accountsOn && !account;
  $('acct-out').hidden = !!account; $('acct-in').hidden = !account;
  if (account) $('acct-email').textContent = account.email;
  $('privacy').textContent = account
    ? 'Your list and the ingredients you type in are saved to your account and kept on this phone for offline use. Only the barcode number goes to Open Food Facts, and label photos are read on the phone itself.'
    : 'Your list and saved products stay on this phone. Only the barcode number goes to Open Food Facts for the lookup, and label photos are read on the phone itself.';
}
function syncNote(m) { $('acct-sync').textContent = m; }

function queueListSync() {
  if (!account) return;
  const now = JSON.stringify(list);
  if (now === lastSynced) return;
  localStorage.setItem(DIRTY, '1');
  clearTimeout(syncTimer);
  syncTimer = setTimeout(pushList, 600);
}
async function pushList() {
  if (!account) return;
  const body = { items: list };
  try {
    await api('/api/list', { method: 'PUT', body });
    lastSynced = JSON.stringify(list); localStorage.removeItem(DIRTY);
    syncNote('Your list is saved to your account.');
  } catch (e) {
    if (e.status === 401) return signedOutByServer();
    syncNote('Not synced yet (offline?). It will sync when you’re back online.');
  }
}
async function pushProduct(p) {
  if (!account || p.source !== 'you') return;
  try { await api('/api/products/' + p.code, { method: 'PUT', body: p }); } catch (e) { if (e.status === 401) signedOutByServer(); }
}
async function deleteProducts() {
  if (!account) return;
  try { await api('/api/products', { method: 'DELETE' }); } catch (e) { if (e.status === 401) signedOutByServer(); }
}

// Bring the server's copy onto the phone. mergeLocal: also keep what was on the phone (first sign-in).
async function applyServerData(data, mergeLocal) {
  const server = Array.isArray(data.list) ? data.list : [];
  const dirty = localStorage.getItem(DIRTY) === '1';
  if (mergeLocal || dirty || data.list == null) {
    const merged = [...server];
    for (const it of list) if (!merged.some(x => (x.k && x.k === it.k) || (x.c && it.c && x.c === it.c))) merged.push(it);
    list = merged;
  } else {
    list = server.filter(it => (it.k && K[it.k]) || it.c);
  }
  for (const p of data.products || []) if (p && p.code) products[p.code] = p;
  if (mergeLocal) {
    const mine = Object.values(products).filter(p => p.source === 'you' && !(data.products || []).some(x => x.code === p.code));
    mine.forEach(pushProduct);
  }
  lastSynced = JSON.stringify(server);
  save(); render();
  if (JSON.stringify(list) !== lastSynced) await pushList();
}

function signedOutByServer() {
  account = null; save(); renderAccount();
  toast('Your sign-in expired. Sign in again to sync.');
}

async function initAccount() {
  // Coming back from the email link?
  const params = new URLSearchParams(location.search);
  const token = params.get('login');
  if (token) {
    params.delete('login');
    history.replaceState(null, '', location.pathname + (params.toString() ? '?' + params : ''));
  }
  try {
    const me = await api('/api/me');
    accountsOn = true;
    if (token) {
      try {
        const r = await api('/api/auth/verify', { method: 'POST', body: { token } });
        account = { email: r.user.email };
        await applyServerData(r, true);
        toast('Signed in as ' + account.email);
        if (list.length) tab('scan');
      } catch (e) {
        tab('list');
        $('login-msg').hidden = false;
        $('login-msg').textContent = 'That sign-in link has expired or was already used. Enter your email to get a new one.';
      }
    } else if (me.user) {
      account = { email: me.user.email };
      const data = await api('/api/data');
      await applyServerData(data, false);
      if (list.length && !$('v-list').hidden) tab('scan');
    } else if (account) {
      // Phone thought it was signed in, server disagrees (expired or signed out elsewhere).
      signedOutByServer();
    }
    if (me.user === null && me.mail === false) $('acct-out').querySelector('p').textContent = 'Sign-in by email isn’t switched on yet.';
  } catch (e) {
    // Offline, or this server has no accounts (static hosting). Keep working from the phone's copy.
    accountsOn = !!account;
    if (account) syncNote('Offline. Using the copy on this phone.');
  }
  save(); renderAccount();
}

$('f-login').onsubmit = async e => {
  e.preventDefault();
  const email = $('email').value.trim();
  const m = $('login-msg'); m.hidden = false;
  $('b-login').disabled = true;
  try {
    await api('/api/auth/request', { method: 'POST', body: { email } });
    m.textContent = 'Check your email. We sent a sign-in link to ' + email + '. Open it on this phone. It works for 15 minutes.';
  } catch (err) {
    m.textContent = err.code === 'bad_email' ? 'That doesn’t look like an email address.'
      : err.code === 'slow_down' ? 'Too many links requested. Wait a few minutes and try again.'
      : err.code === 'mail_disabled' ? 'Sign-in by email isn’t switched on yet.'
      : 'Couldn’t send the link. Check your connection and try again.';
  } finally { $('b-login').disabled = false; }
};
$('b-logout').onclick = async () => {
  try { await api('/api/auth/logout', { method: 'POST', body: {} }); } catch (e) { /* signing out locally anyway */ }
  // Remove this person's data from the phone so the next person starts clean.
  account = null; list = []; products = {}; lastSynced = null; prev = null;
  localStorage.removeItem(DIRTY);
  $('b-undo').hidden = true; $('email').value = ''; $('login-msg').hidden = true;
  save(); render(); renderAccount(); hideResult();
  toast('Signed out');
};
window.addEventListener('online', () => { if (account && localStorage.getItem(DIRTY) === '1') pushList(); });

// ---------------------------------------------------------------- wiring
$('tab-scan').onclick = () => tab('scan');
$('tab-list').onclick = () => tab('list');
$('b-start').onclick = startCamera;
$('b-stop').onclick = stopCamera;
$('b-torch').onclick = toggleTorch;
$('b-code').onclick = () => { stopCamera(); lookup($('code').value); };
$('code').onkeydown = e => { if (e.key === 'Enter') { stopCamera(); lookup($('code').value); } };
$('b-again').onclick = () => { hideResult(); $('code').value = ''; window.scrollTo({ top: 0, behavior: 'smooth' }); startCamera(); };
$('b-fix').onclick = () => {
  const p = products[current];
  openEnter(current, 'Fix the ingredients', 'Edit the text to match the pack. Your version is kept on this phone for barcode ' + current + '.', p);
  if (p) $('txt').value = p.text;
};
$('b-photo').onclick = () => { stopCamera(); hideResult(); openEnter(null, 'Check from a label photo', 'Take a clear, close photo of the ingredients panel.'); $('f-photo').click(); };
$('b-paste').onclick = () => { stopCamera(); hideResult(); openEnter(null, 'Paste or type the ingredients', ''); $('txt').focus(); };
$('b-enter-photo').onclick = () => $('f-photo').click();
$('f-photo').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) readLabel(f); };
$('b-check').onclick = submitEnter;
$('b-cancel').onclick = () => { $('enter').hidden = true; };
$('b-sample').onclick = () => { $('txt').value = SAMPLE; };

$('b-add').onclick = () => { addItem($('add').value); $('add').value = ''; sugg(); };
$('add').onkeydown = e => { if (e.key === 'Enter') { addItem($('add').value); $('add').value = ''; sugg(); } };
$('add').oninput = sugg;
$('sugg').onclick = e => { const b = e.target.closest('button'); if (b) { addItem(K[b.dataset.k].l); $('add').value = ''; sugg(); $('add').focus(); } };
$('chips').onclick = e => { const b = e.target.closest('button'); if (!b) return; snapshot(); const it = list.splice(+b.dataset.i, 1)[0]; save(); render(); toast('Removed ' + label(it)); };
$('presets').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  const p = PRESETS.find(x => x.id === b.dataset.p); const add = p.k.filter(k => !has({ k }));
  if (!add.length) { toast('Already on your list'); return; }
  snapshot(); add.forEach(k => list.push({ k })); save(); render(); toast('Added ' + add.length + ' from ' + p.l);
};
$('b-undo').onclick = () => { if (prev == null) return; list = JSON.parse(prev); prev = null; $('b-undo').hidden = true; save(); render(); toast('Undone'); };
$('b-clear').onclick = () => { if (!list.length) return; snapshot(); list = []; save(); render(); toast('List cleared. Tap Undo to bring it back.'); };
$('b-forget').onclick = () => { products = {}; save(); render(); deleteProducts(); toast('Saved products forgotten'); };

load(); render(); renderAccount();
if (!list.length) tab('list');
initAccount();

// Allow deep links like ?code=3017620422003 (handy for testing on a laptop).
const qs = new URLSearchParams(location.search).get('code');
if (qs && list.length) { $('code').value = digits(qs); lookup(qs); }

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
