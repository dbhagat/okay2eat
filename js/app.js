import { ES } from './terms-es.js';
import { isSpanish, K, PRESETS, WHY, label, reasonFor, catches, analyse, highlight, resolveItem, validBarcode } from './rules.js';
import { mergeLabels } from './merge.js';
import { findListBox, trimList, readability, bestReading, hasHeading } from './labelocr.js';
import { createSetup, dietsIn, coverMap, ALLERGY_KEYS, EMOJI, short } from './setup.js';
import { native, canScanNatively, scanNatively, haptic } from './native.js';

// ================================================================ helpers
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const digits = s => String(s || '').replace(/\D/g, '');
const icon = (id, cls = 'ic') => `<svg class="${cls}" aria-hidden="true"><use href="#i-${id}"/></svg>`;
const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');

function toast(m) {
  const t = $('toast');
  // Keep the toast above an open sheet (sheets live in the browser's top layer).
  const host = document.querySelector('dialog[open]') || document.body;
  if (t.parentNode !== host) host.appendChild(t);
  t.textContent = m; t.classList.add('on');
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('on'), 2400);
}
// In the iOS app, buzzes become Taptic Engine taps: a pattern means a warning, 40 ms a barcode read, less a small tap.
const buzz = ms => {
  if (native && haptic(Array.isArray(ms) ? 'bad' : ms >= 40 ? 'hit' : 'tap')) return;
  if (navigator.vibrate) navigator.vibrate(ms);
};

const SAMPLE = 'Ingredients: Wheat flour, sugar, palm oil, whey powder (milk), dextrose, onion powder, salt, raising agents (E500), emulsifier (E471), natural flavouring, gelatine. May contain traces of sesame and nuts.';
const OFF = 'https://world.openfoodfacts.org';
const OFF_FIELDS = 'code,product_name,product_name_en,brands,lang,ingredients_text,ingredients_text_en,traces_tags,allergens_tags,ingredients_analysis_tags,image_front_small_url';
const TESSERACT = 'https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/dist/tesseract.min.js';

// ================================================================ state
const LS = 'okay2eat.v1';
let list = [];        // [{k:'onion'} | {c:'custom term'}]
let products = {};    // barcode -> {code,name,brand,img,text,traces,allergens,nonVeg,foreign,source:'off'|'usda'|'shared'|'you',at,seen}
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
  try { localStorage.setItem(LS, JSON.stringify({ list, products, account })); } catch (e) { toast('Could not save on this phone'); }
  queueListSync();
}
const has = it => list.some(x => (x.k && x.k === it.k) || (x.c && it.c && x.c === it.c));

// ================================================================ navigation
let currentTab = 'scan';
function tab(t) {
  currentTab = t;
  for (const v of ['scan', 'history', 'list']) {
    $('v-' + v).hidden = v !== t;
    $('t-' + v).setAttribute('aria-selected', v === t);
  }
  if (t !== 'scan') stopCamera();
  if (t === 'history') renderHistory();
  window.scrollTo(0, 0);
}

// ================================================================ sheets (native <dialog>)
function openSheet(d) {
  clearTimeout(d._closeT); // a sheet re-opened mid-close must stay open
  d.classList.remove('closing');
  if (!d.open) d.showModal();
  d.querySelector('.sheet-scroll').scrollTop = 0;
}
function closeSheet(d) {
  if (!d.open || d.classList.contains('closing')) return;
  if (d === $('result')) lookupRun++; // closed: a lookup still on its way must not pop back up over the next scan
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce) { d.close(); return; }
  d.classList.add('closing');
  d._closeT = setTimeout(() => { d.classList.remove('closing'); d.close(); }, 170);
}
for (const d of document.querySelectorAll('dialog.sheet')) {
  d.addEventListener('cancel', e => { e.preventDefault(); closeSheet(d); });        // Esc / back gesture
  d.addEventListener('click', e => {
    if (e.target === d || e.target.closest('[data-close]')) closeSheet(d);           // backdrop or close button
  });
  d.addEventListener('close', () => { const t = $('toast'); if (t.parentNode === d) document.body.appendChild(t); });
}
for (const id of ['result', 'enter']) $(id).addEventListener('close', readyForNext);

// ================================================================ block list screen
function render() {
  $('chips').innerHTML = list.map((it, i) => '<span class="chip' + (it.k ? '' : ' custom') + '">' +
    (it.k ? '<button class="chip-name" data-info="' + it.k + '">' + esc(label(it)) + '</button>' : esc(label(it))) +
    '<button aria-label="Remove ' + esc(label(it)) + '" data-i="' + i + '">' + icon('x') + '</button></span>').join('');
  $('empty').hidden = list.length > 0;
  $('count').textContent = list.length || '';
  $('sub').textContent = list.length
    ? 'Every scan is checked against your ' + plural(list.length, 'blocked item') + '.'
    : 'Nothing on your list yet. Run setup to start.';
  // Way of eating, allergies and the rest: the same pieces as the setup wizard.
  const diets = dietsIn(list), cov = coverMap(diets);
  $('my-diets').innerHTML = diets.length
    ? diets.map(id => { const p = PRESETS.find(x => x.id === id);
        return '<button class="w-card on" data-p="' + id + '"><span class="w-emo">' + EMOJI[id] + '</span><span class="w-txt"><b>' + esc(p.l) + '</b><small>' +
          plural(p.k.length, 'item') + ' · tap to see them all</small></span>' + icon('chev') + '</button>'; }).join('')
    : '<button class="w-card" id="b-diet-none"><span class="w-emo">🍽️</span><span class="w-txt"><b>None picked</b><small>Saatvik, Jain, Vegan and more</small></span>' + icon('chev') + '</button>';
  const al = ALLERGY_KEYS.filter(k => has({ k }) && !cov[k]).length;
  $('al-count').textContent = al ? al + ' on' : '';
  $('my-allergies').innerHTML = ALLERGY_KEYS.map(k => {
    const t = '<span class="w-tick" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M20 6 9 17l-5-5"/></svg></span>';
    if (cov[k]) return '<button class="w-al covered" data-info="' + k + '"><span class="w-emo">' + EMOJI[k] + '</span><span class="w-al-t">' + esc(short(k)) + '<small>In ' + esc(cov[k]) + '</small></span>' + t + '</button>';
    const on = has({ k });
    return '<button class="w-al' + (on ? ' on' : '') + '" data-al="' + k + '" aria-pressed="' + on + '"><span class="w-emo">' + EMOJI[k] + '</span><span class="w-al-t">' + esc(short(k)) + '</span>' + (on ? t : '') + '</button>';
  }).join('');
  const extras = list.map((it, i) => [it, i]).filter(([it]) => it.c || (!cov[it.k] && !ALLERGY_KEYS.includes(it.k)));
  $('my-extras').innerHTML = extras.length
    ? extras.map(([it, i]) => '<span class="chip' + (it.k ? '' : ' custom') + '">' +
        (it.k ? '<button class="chip-name" data-info="' + it.k + '">' + (EMOJI[it.k] || '') + ' ' + esc(short(it.k)) + '</button>' : esc(label(it))) +
        '<button aria-label="Remove ' + esc(label(it)) + '" data-i="' + i + '">' + icon('x') + '</button></span>').join('')
    : '<p class="note" style="margin:0 2px">Nothing else. Add anything below.</p>';
  // Scan screen status pill
  const pill = $('status-pill');
  pill.classList.toggle('off', !list.length);
  $('status-txt').textContent = list.length ? 'Checking against ' + plural(list.length, 'blocked item') : 'Your block list is empty. Tap to set it up';
  $('b-forget').hidden = !Object.keys(products).length;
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
  $('sugg').innerHTML = ks.filter(k => !has({ k })).slice(0, 6).map(k => '<button data-k="' + k + '">' + icon('plus') + esc(K[k].l) + '</button>').join('');
}

// ================================================================ camera scanning
const FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e'];
let detector = null, stream = null, scanning = false, busy = false, torchOn = false;
let camRun = 0, starting = false, hitTimer = 0;
let resumeAfter = null;        // barcode the camera just read: its sheet closing puts the camera back on
let skipCode = null, skipSeen = 0; // product just checked: ignored until it has left the frame
const SKIP_MS = 1500;
const HINT = 'Line up the barcode inside the frame';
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
  const lib = window.BarcodeDetectionAPI;
  if (!lib) throw new Error('Barcode reader failed to load');
  lib.prepareZXingModule({
    overrides: { locateFile: (path, prefix) => path.endsWith('.wasm') ? new URL('vendor/zxing/' + path, document.baseURI).href : prefix + path },
  });
  detector = new lib.BarcodeDetector({ formats: FORMATS });
  return detector;
}

function scanMsg(m) { $('scan-msg').textContent = m; }

// A finished check is done with: clear its number and, if the camera read it, carry on scanning.
// (In the iOS app the scanner covers the whole screen, so it waits for a tap instead.)
function readyForNext() {
  if (document.querySelector('dialog[open]')) return; // moved on to another sheet, e.g. Fix
  $('code').value = '';
  const last = resumeAfter; resumeAfter = null;
  if (last && currentTab === 'scan' && !document.hidden) startCamera(last);
}

// justChecked: barcode to ignore while it's still in front of the camera.
async function startCamera(justChecked = null) {
  if (starting) return;
  if (!list.length) { setup.open(); return; }
  if (canScanNatively()) { scanWithApp(); return; }
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
    scanMsg('The camera needs a secure (https) page. Type the barcode number below instead.'); return;
  }
  clearTimeout(hitTimer);
  if (stream) stopCamera();
  scanMsg('Starting camera…');
  const run = ++camRun;
  starting = true;
  try {
    const det = getDetector();
    const s = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
    });
    if (run !== camRun || document.hidden) { // left the scan screen while the camera was starting
      s.getTracks().forEach(t => t.stop());
      if (run === camRun) stopCamera();
      return;
    }
    stream = s;
    const v = $('video'); v.srcObject = stream; await v.play().catch(() => {});
    await det;
    if (run !== camRun) return;
  } catch (e) {
    if (run !== camRun) return;
    stopCamera();
    const n = e && e.name;
    scanMsg(n === 'NotAllowedError' ? 'Camera access is blocked. Allow the camera for this site in your browser settings, or type the barcode below.'
      : n === 'NotFoundError' || n === 'OverconstrainedError' ? 'No camera found. Type the barcode number below.'
      : 'Couldn’t start the camera. Type the barcode below.');
    return;
  } finally { if (run === camRun) starting = false; }
  const track = stream.getVideoTracks()[0];
  const caps = track && track.getCapabilities ? track.getCapabilities() : {};
  $('b-torch').hidden = !caps.torch; torchOn = false; $('b-torch').setAttribute('aria-pressed', 'false');
  $('scanner').classList.add('live'); $('scanner').classList.remove('hit'); $('scan-live').hidden = false;
  skipCode = justChecked; skipSeen = Date.now(); $('scan-hint').textContent = HINT;
  scanning = true; tick();
}

// iOS app: Apple's barcode reader opens full screen over the app, then hands back the number.
let nativeOpen = false;
async function scanWithApp() {
  if (nativeOpen) return;
  nativeOpen = true;
  try {
    const raw = await scanNatively();
    if (!raw) return; // cancelled
    const code = digits(raw);
    if (!validBarcode(code)) { scanMsg('That wasn’t a food barcode. Try again, or type the number below.'); return; }
    buzz(40);
    $('code').value = code;
    lookup(code);
  } catch (e) {
    scanMsg(e && e.denied ? 'Camera access is off for Okay2Eat. Turn it on in Settings › Okay2Eat › Camera, or type the barcode below.'
      : 'Couldn’t start the camera. Type the barcode below.');
  } finally { nativeOpen = false; }
}

function stopCamera() {
  scanning = false; starting = false; camRun++;
  clearTimeout(hitTimer);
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
      // Read only the middle of the frame (where the guide is) at a modest size: faster and fewer false reads.
      const vw = v.videoWidth, vh = v.videoHeight;
      const cw = Math.round(vw * 0.9), ch = Math.round(vh * 0.6);
      const scale = Math.min(1, 960 / cw);
      grab.width = Math.round(cw * scale); grab.height = Math.round(ch * scale);
      grab.getContext('2d', { willReadFrequently: true }).drawImage(v, (vw - cw) / 2, (vh - ch) / 2, cw, ch, 0, 0, grab.width, grab.height);
      const found = await detector.detect(grab);
      const codes = found.map(b => digits(b.rawValue)).filter(validBarcode);
      if (skipCode) {
        if (codes.includes(skipCode)) { skipSeen = Date.now(); $('scan-hint').textContent = 'Already checked. Point at the next product'; }
        else if (Date.now() - skipSeen > SKIP_MS) { skipCode = null; $('scan-hint').textContent = HINT; }
      }
      const hit = codes.find(c => c !== skipCode);
      if (hit && scanning) {
        $('scanner').classList.add('hit');
        buzz(40);
        scanning = false;
        $('code').value = hit;
        resumeAfter = hit;
        hitTimer = setTimeout(stopCamera, 150); // a brief green frame confirms the read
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
  $('b-torch').setAttribute('aria-pressed', String(torchOn));
}
document.addEventListener('visibilitychange', () => { if (document.hidden && stream) stopCamera(); });

// ================================================================ Open Food Facts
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
    return {
      found: true,
      product: {
        code, source: 'off', at: Date.now(),
        name: p.product_name_en || p.product_name || '',
        brand: (p.brands || '').split(',')[0].trim(),
        img: p.image_front_small_url || '',
        text: (p.ingredients_text_en || p.ingredients_text || '').trim(),
        traces: tagsToText(p.traces_tags),
        allergens: tagsToText(p.allergens_tags),
        nonVeg: (p.ingredients_analysis_tags || []).includes('en:non-vegetarian'),
        foreign: !p.ingredients_text_en && !!p.ingredients_text && p.lang && p.lang !== 'en',
      },
    };
  } finally { clearTimeout(to); }
}

// USDA FoodData Central, through our server (it holds the API key): the maker's ingredient list for many US products.
// Returns null when USDA doesn't have it or can't be reached.
async function fetchUSDA(code) {
  const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), 12000);
  try {
    const r = await fetch('/api/usda/' + code, { credentials: 'same-origin', signal: ctl.signal });
    if (!r.ok) return null;
    const { product: u } = await r.json();
    if (!u || !u.text) return null;
    return { code, name: u.name || '', brand: u.brand || '', img: '', text: u.text, traces: [], allergens: [], nonVeg: false, foreign: false,
      source: 'usda', fdcId: u.fdcId || null, updated: Date.parse(u.updated) || null, at: Date.now() };
  } catch (e) { return null; } finally { clearTimeout(to); }
}

// Okay2Eat's own shared database: products people added for barcodes Open Food Facts doesn't have.
async function fetchShared(code) {
  try {
    const r = await fetch('/api/shared/' + code, { credentials: 'same-origin' });
    if (!r.ok) return null;
    const { product: s } = await r.json();
    if (!s || !s.text) return null;
    return { code, name: s.name || '', brand: s.brand || '', img: '', text: s.text, traces: [], allergens: [], nonVeg: false, foreign: false,
      source: 'shared', photo: !!s.from_photo, at: Date.parse(s.updated_at) || Date.now(), added: Date.parse(s.created_at) || Date.now() };
  } catch (e) { return null; }
}

let lookupRun = 0; // goes up with each lookup and each closed result, so a slow answer can tell it's out of date
// thenRead: a photo that held the barcode; if the barcode isn't known yet, read its ingredients straight away.
async function lookup(code, thenRead) {
  code = digits(code);
  if (code.length < 8) { toast('Enter the full barcode number'); return; }
  if (!list.length) { setup.open(); return; }
  current = code;
  const run = ++lookupRun;
  showBusy('Looking up ' + code + '…');
  const saved = products[code];
  // Seen it before: answer straight away from this phone's copy, then refresh from the database quietly.
  if (saved && saved.text) {
    saved.instant = (saved.instant || 0) + 1;
    showProduct(saved, null, true);
    if (saved.source !== 'you') refresh(code);
    return;
  }
  let res, offError = false;
  try { res = await fetchOFF(code); } catch (e) { offError = true; res = { found: false }; }
  if (run !== lookupRun) return;
  if (res.found && res.product.text) {
    products[code] = { ...res.product, seen: Date.now() }; save(); render();
    showProduct(products[code]);
    return;
  }
  // Open Food Facts has nothing usable: try USDA FoodData Central (US products), then the products other Okay2Eat users added.
  const usda = await fetchUSDA(code);
  if (run !== lookupRun) return;
  if (usda) {
    products[code] = { ...usda, name: usda.name || (res.found && res.product.name) || '', brand: usda.brand || (res.found && res.product.brand) || '',
      img: (res.found && res.product.img) || '', seen: Date.now() };
    save(); render();
    showProduct(products[code]);
    return;
  }
  const shared = await fetchShared(code);
  if (run !== lookupRun) return;
  if (shared) {
    products[code] = { ...shared, name: shared.name || (res.found && res.product.name) || '', brand: shared.brand || (res.found && res.product.brand) || '',
      img: (res.found && res.product.img) || '', seen: Date.now() };
    save(); render();
    showProduct(products[code]);
    return;
  }
  if (saved) { showProduct(saved, 'Couldn’t reach the database, so this uses the copy saved on ' + new Date(saved.at).toLocaleDateString() + '.'); return; }
  closeSheet($('result'));
  const shareHint = accountsOn ? ' Once you add them, everyone who scans this barcode will see them too.' : '';
  if (offError) {
    openEnter(code, 'Can’t reach the database', 'Check your connection, or enter the ingredients from the pack. They’ll be remembered for barcode ' + code + '.' + shareHint, null, true);
    if (thenRead) thenRead();
    return;
  }
  const name = res.found && res.product.name ? '“' + res.product.name + '” is in Open Food Facts but has no ingredient list yet.' : 'Barcode ' + code + ' isn’t in Open Food Facts or the USDA database yet.';
  openEnter(code, 'Not found yet', name + (thenRead ? ' Reading the ingredients from your photo.' : ' Snap the ingredients or type them in.') + shareHint, res.found ? res.product : null, true);
  if (thenRead) thenRead();
}

// Background refresh of a product shown from the phone's copy. Keeps your star and counts;
// if the ingredients changed and the sheet is still showing it, the result updates in place.
function instantNote(code, text) {
  const el = $('instant-line');
  if (el && current === code) el.querySelector('span').textContent = text;
}
async function refresh(code) {
  const old = products[code];
  let fresh = null;
  try {
    const res = await fetchOFF(code);
    if (res.found && res.product.text) fresh = res.product;
  } catch (e) { instantNote(code, 'Shown from this phone’s copy. Couldn’t check for changes, so look at the pack if it matters.'); return; }
  if (!fresh && old.source === 'usda') {
    const us = await fetchUSDA(code);
    if (us) fresh = { ...us, name: us.name || old.name, brand: us.brand || old.brand, img: old.img };
  }
  if (!fresh && old.source === 'shared') {
    const sh = await fetchShared(code);
    if (sh) fresh = { ...sh, name: sh.name || old.name, brand: sh.brand || old.brand, img: old.img };
  }
  if (!fresh || !products[code]) { instantNote(code, 'Shown instantly from this phone’s copy.'); return; }
  const cur = products[code];
  const changed = fresh.text !== cur.text || JSON.stringify(fresh.allergens || []) !== JSON.stringify(cur.allergens || []) || JSON.stringify(fresh.traces || []) !== JSON.stringify(cur.traces || []);
  products[code] = { ...cur, ...fresh, seen: cur.seen, star: cur.star, instant: cur.instant };
  save();
  if (cur.star) pushProduct(products[code], true);
  if (changed && current === code && $('result').open) { showProduct(products[code], 'Updated just now: the ingredients changed since you last scanned this.'); toast('Ingredients updated'); }
  else instantNote(code, 'Shown instantly from this phone’s copy. Still up to date.');
  if (currentTab === 'history') renderHistory();
}

// ================================================================ result sheet
function check(p) {
  const text = p.text + (p.allergens && p.allergens.length ? '\nAllergens: ' + p.allergens.join(', ') : '');
  const r = analyse(text, list, { traces: p.traces || [], nonVeg: !!p.nonVeg });
  // Okay2Eat checks English and Spanish. Garbled text, or a language it can't check, is never called safe.
  const es = isSpanish(p.text);
  if (p.foreign && !es) r.notes.push('the ingredients aren’t in English, so some items may be missed');
  if (p.unread && p.unread.length) r.notes.push(unreadNote(p.unread));
  const fromDb = p.source === 'off' || p.source === 'usda';
  if (r.ok && (!fromDb || (p.foreign && !es)) && !clearEnough(p.text, 0.4)) r.unclear = true;
  // A photo that missed the start of the list can't show that something isn't in it.
  if (r.ok && !fromDb && p.photo && !hasHeading(p.text)) r.unclear = r.partial = true;
  return { text, r };
}

const quoted = a => a.map(w => '“' + w + '”').join(', ');
const unreadNote = a => 'the photo had words Okay2Eat couldn’t read (' + quoted(a) + '), so check the pack';

// Words we know: common label words plus every term the block lists look for and the user's own items.
const knownTerms = () => [...[...Object.values(K), ...Object.values(ES)].flatMap(k => [...(k.t || []), ...(k.m || []), ...(k.x || [])]), ...list.map(it => it.c || '')];
// Names that turn a result red. A photo read one letter away from one of these is corrected to it.
const redTerms = es => [...Object.values(K), ...(es ? Object.values(ES) : [])].flatMap(k => k.t || []).concat(list.map(it => it.c || ''));
function clearEnough(text, min) {
  const q = readability(text, knownTerms());
  return q.words >= 2 && q.score >= min;
}

function showBusy(msg) {
  const v = $('verdict'); v.className = 'verdict busy';
  $('v-icon').innerHTML = '<use href="#i-scan"/>';
  $('v-title').textContent = msg; $('v-why').textContent = '';
  $('care').hidden = true; $('srcnote').hidden = true; $('product').innerHTML = ''; $('detail').innerHTML = ''; $('b-fix').hidden = true;
  openSheet($('result'));
}

function thumb(p) {
  return '<span class="thumb">' + (p.img ? '<img src="' + esc(p.img) + '" alt="" loading="lazy" referrerpolicy="no-referrer">' : esc((p.name || '?').trim().charAt(0).toUpperCase())) + '</span>';
}

function showProduct(p, notice, instant) {
  const { text, r } = check(p);
  if (p.code && products[p.code]) { products[p.code].seen = Date.now(); save(); }
  renderVerdict(r);
  const day = t => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  const src = p.source === 'off'
    ? 'From <a href="' + OFF + '/product/' + encodeURIComponent(p.code) + '" target="_blank" rel="noopener">Open Food Facts</a>'
    : p.source === 'usda' ? 'From <a href="https://fdc.nal.usda.gov/' + (p.fdcId ? 'food-details/' + encodeURIComponent(p.fdcId) + '/nutrients' : '') + '" target="_blank" rel="noopener">USDA FoodData Central</a>'
    : p.source === 'shared' ? 'From the Okay2Eat community database' : 'Ingredients you entered, ' + day(p.at);
  // Say clearly when a result didn't come from the barcode database.
  const banner = p.source === 'usda'
    ? 'Not found in Open Food Facts. This result uses the ingredient list the maker gave the USDA' + (p.updated ? ', last updated ' + day(p.updated) : '') + '.'
    : p.source === 'shared'
    ? 'Not found in the barcode database (Open Food Facts). This result uses Okay2Eat’s own database, from ingredients another user added on ' + day(p.added || p.at) + '.'
    : p.source === 'you' && p.share ? 'Not found in the barcode database (Open Food Facts). This uses the ingredients you added' + (p.sharedOk ? ', which are shared with everyone who scans this barcode.' : '.') : '';
  const known = p.code && products[p.code];
  const nameHtml = p.source === 'off' || p.source === 'usda' ? '<b>' + esc(p.name || 'Unnamed product') + '</b>'
    : '<button class="name-edit" id="b-rename" aria-label="Edit product name"><b>' + esc(p.name || 'Add a product name') + '</b>' + icon('edit') + '</button>';
  $('product').innerHTML = thumb(p) + '<div class="grow">' + nameHtml + '<small>' +
    esc([p.brand, p.code].filter(Boolean).join(' · ')) + '<br>' + src + (notice ? '<br>' + esc(notice) : '') + '</small></div>' +
    (known ? starBtn(!!products[p.code].star) : '') +
    (instant ? '<p class="instant" id="instant-line">' + icon('flash') + '<span>Shown instantly from this phone’s copy. Checking for changes…</span></p>' : '');
  $('srcnote').hidden = !banner;
  $('srcnote-txt').textContent = banner;
  renderDetail(text, r, p.traces);
  photoNote(p.photo);
  $('b-fix').hidden = false;
  current = p.code;
  openSheet($('result'));
}

// Lists read from a photo get a clear marker: the app's reading, which can miss ingredients.
function photoNote(on) {
  const d = $('detail'); if (!on || !d) return;
  d.insertAdjacentHTML('afterbegin', '<p class="photo-note">' + icon('camera') + '<span><b>Read from a photo.</b> This is the list as Okay2Eat recognised it, with unreadable bits left out. It may miss some ingredients, so check the pack too.</span></p>');
}

function starBtn(on) {
  return '<button class="star-btn' + (on ? ' on' : '') + '" id="b-star" aria-pressed="' + on + '">' + icon('star') + (on ? 'Saved' : 'Save') + '</button>';
}
function toggleStar() {
  const p = products[current];
  if (!p) return;
  p.star = !p.star;
  save();
  pushProduct(p, true);
  $('b-star').outerHTML = starBtn(p.star);
  toast(p.star ? 'Saved. Find it under History › Saved' : 'Removed from Saved');
  if (currentTab === 'history') renderHistory();
}

function showText(text, photo, skipped = []) {
  const r = analyse(text, list);
  if (skipped.length) r.notes.push(unreadNote(skipped));
  if (r.ok && !clearEnough(text, 0.4)) r.unclear = true;
  renderVerdict(r);
  $('product').innerHTML = ''; $('srcnote').hidden = true;
  renderDetail(text, r, []);
  photoNote(photo);
  $('b-fix').hidden = true;
  openSheet($('result'));
}

function renderVerdict(r) {
  const v = $('verdict');
  // Restart the icon animation on every new result.
  v.className = 'verdict'; void v.offsetWidth;
  if (!r.ok) {
    v.className = 'verdict no';
    $('v-icon').innerHTML = '<use href="#i-ban"/>';
    $('v-title').textContent = 'Not okay to eat';
    $('v-why').textContent = 'Contains ' + joinNames(r.red.map(x => label(x.it))) + '.';
    $('care').hidden = true;
    buzz([30, 60, 30]);
    return;
  }
  if (r.unclear) {
    // Still only green or red: unreadable text is never shown as okay.
    v.className = 'verdict no';
    $('v-icon').innerHTML = '<use href="#i-ban"/>';
    $('v-title').textContent = 'Can’t confirm it’s okay';
    $('v-why').textContent = r.partial ? 'The photo missed the start of the ingredient list, so some ingredients may not be here. Tap Fix to retake the photo or type the list.'
      : 'The ingredient text is unclear, or in a language Okay2Eat can’t check yet (it checks English and Spanish). Tap Fix to retake the photo or type the list.';
    $('care').hidden = true;
    buzz([30, 60, 30]);
    return;
  }
  v.className = 'verdict ok';
  $('v-icon').innerHTML = '<use href="#i-ok"/>';
  $('v-title').textContent = 'Okay to eat';
  $('v-why').textContent = 'None of your ' + plural(list.length, 'blocked item') + ' found.';
  // Uncertain findings never change the colour; they show as one short Extra care note.
  const groups = new Map();
  const put = (why, name) => { if (!groups.has(why)) groups.set(why, []); if (!groups.get(why).includes(name)) groups.get(why).push(name); };
  for (const x of r.care) {
    if (x.traces && x.traces.length) put('trace warning on the pack', label(x.it));
    if (x.maybe && x.maybe.length) put('can come from ' + x.maybe.join(', '), label(x.it));
  }
  const parts = [...groups].map(([why, names]) => joinNames(names) + ' (' + why + ')');
  const notes = r.notes.map(n => n.charAt(0).toUpperCase() + n.slice(1));
  const msg = (parts.length ? 'Might contain ' + parts.join('; ') + '.' : '') + (notes.length ? ' ' + notes.join('. ') + '.' : '');
  $('care').hidden = !msg.trim();
  $('care-txt').textContent = msg.trim();
}
const joinNames = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];

function renderDetail(text, r, traces) {
  let h = '';
  // On a red result, "might come from" rows add noise (e.g. Pork via the gelatine that already made it red).
  const rows = r.ok ? r.res : r.res.filter(x => x.lvl === 'red' || (x.traces && x.traces.length));
  if (rows.length) {
    h += '<ul class="why">' + rows.map(x => {
      const parts = [];
      if (x.lvl === 'red') parts.push('Found: ' + x.terms.join(', '));
      if (x.traces && x.traces.length) parts.push('“May contain” warning: ' + x.traces.join(', '));
      if (x.maybe && x.maybe.length) parts.push('Can come from it: ' + x.maybe.join(', '));
      return '<li><span class="tag ' + (x.lvl === 'red' ? 't-red">Contains' : 't-care">Care') + '</span><div><b>' + esc(label(x.it)) +
        '</b><small>' + esc(parts.join(' · ')) + '</small></div></li>';
    }).join('') + '</ul>';
  } else {
    h += '<p class="clean">' + icon('check') + 'Nothing from your list in the ingredients.</p>';
  }
  h += '<details class="ing"' + (r.ok ? '' : ' open') + '><summary>Ingredients' + icon('chev') + '</summary><div class="body">' + highlight(text, r.res, esc) + '</div></details>';
  if (traces && traces.length) h += '<p class="src">Trace warnings on the pack: ' + esc(traces.join(', ')) + '</p>';
  $('detail').innerHTML = h;
}

// ================================================================ history screen
let histSeg = 'all', histQ = '';
const startOfDay = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
// "Today", "Yesterday", a weekday within the last week, else "8 Dec" (with the year if it isn't this year).
function dayLabel(t) {
  const days = Math.round((startOfDay(Date.now()) - startOfDay(t)) / 864e5);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  const d = new Date(t);
  if (days < 7) return d.toLocaleDateString(undefined, { weekday: 'long' });
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', ...(d.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) });
}
const timeOf = t => new Date(t).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
// Wraps the first match of q in <mark>, escaping everything.
function markMatch(text, q) {
  const i = q ? text.toLowerCase().indexOf(q) : -1;
  if (i < 0) return esc(text);
  return esc(text.slice(0, i)) + '<mark>' + esc(text.slice(i, i + q.length)) + '</mark>' + esc(text.slice(i + q.length));
}
function histRow(p, sub) {
  const { r } = check(p);
  const state = !list.length ? '' : r.ok ? 'ok' : 'no';
  const pill = !state ? '' : r.ok
    ? '<span class="pill ok">' + icon('check') + 'Okay' + (r.care.length ? '<span class="cd" title="Extra care"></span>' : '') + '</span>'
    : '<span class="pill no">' + icon('x') + 'Not okay</span>';
  const name = p.name || 'Barcode ' + p.code;
  return '<li><button class="hist-row" data-code="' + esc(p.code) + '">' +
    '<span class="thumb-wrap ' + state + '">' + thumb(p) + (state ? '<span class="sdot">' + icon(r.ok ? 'check' : 'x') + '</span>' : '') + '</span>' +
    '<span class="txt"><b><span class="nm">' + markMatch(name, histQ) + '</span>' + (p.star ? icon('star', 'ic star') : '') + '</b>' +
    '<small>' + sub + '</small>' + (pill ? '<span class="pl">' + pill + '</span>' : '') + '</span>' + icon('chev', 'ic chev') + '</button></li>';
}
function renderHistory() {
  const when = p => p.seen || p.at || 0;
  const all = Object.values(products).filter(p => p && p.code && p.text).sort((a, b) => when(b) - when(a));
  const starred = all.filter(p => p.star);
  $('hist-empty').hidden = all.length > 0;
  $('hist-tools').hidden = !all.length;
  $('b-forget').hidden = !all.length;
  $('hist-foot').hidden = !all.length;
  $('saved-n').hidden = !starred.length;
  $('saved-n').textContent = starred.length;
  for (const b of document.querySelectorAll('[data-seg]')) b.setAttribute('aria-selected', b.dataset.seg === histSeg);
  $('hist-clear').hidden = !histQ;

  const caught = list.length ? all.filter(p => !check(p).r.ok).length : 0;
  const instant = all.reduce((n, p) => n + (p.instant || 0), 0);
  $('hist-stats').innerHTML =
    '<div class="st ok">' + icon('shield') + '<b>' + all.length + '</b><small>checked</small></div>' +
    '<div class="st no">' + icon('ban') + '<b>' + caught + '</b><small>caught</small></div>' +
    '<div class="st in">' + icon('flash') + '<b>' + instant + '</b><small>instant</small></div>';
  $('hist-stats').hidden = histSeg !== 'all' || !!histQ;

  let items = histSeg === 'saved' ? [...starred].sort((a, b) => (a.name || '').localeCompare(b.name || '')) : all;
  if (histQ) items = items.filter(p => [p.name, p.brand, p.code].some(v => v && String(v).toLowerCase().includes(histQ)));
  const meta = p => [p.brand ? markMatch(p.brand, histQ) : '', histQ && p.code.includes(histQ) ? markMatch(p.code, histQ) : ''].filter(Boolean);
  const bolt = p => p.instant ? ' <span class="bolt" title="Shown instantly last time">' + icon('flash') + '</span>' : '';

  let h = '';
  if (histQ || histSeg === 'saved') {
    const head = histQ ? items.length + (items.length === 1 ? ' match' : ' matches') : 'Your regulars';
    if (items.length) h = '<div class="g"><span>' + head + '</span>' + (histSeg === 'saved' && !histQ ? '<span>A–Z</span>' : '') + '</div><ul class="list">' +
      items.map(p => histRow(p, [...meta(p), (histSeg === 'saved' ? 'checked ' : '') + dayLabel(when(p)).replace(/^(Today|Yesterday)$/, s => s.toLowerCase())].join(' · ') + bolt(p))).join('') + '</ul>';
  } else {
    let day = null;
    for (const p of items) {
      const d = dayLabel(when(p));
      if (d !== day) { h += (day ? '</ul>' : '') + '<div class="g"><span>' + esc(d) + '</span></div><ul class="list">'; day = d; }
      h += histRow(p, [...meta(p), timeOf(when(p))].join(' · ') + bolt(p));
    }
    if (day) h += '</ul>';
  }
  $('hist').innerHTML = h;
  const none = all.length && !items.length;
  $('hist-none').hidden = !none;
  $('hist-none').textContent = !none ? '' : histQ ? 'Nothing in ' + (histSeg === 'saved' ? 'Saved' : 'your history') + ' matches “' + histQ + '”.'
    : 'Nothing saved yet. Tap the star on any result to keep it here.';
}

// ================================================================ enter ingredients sheet
let enterProduct = null, enterShare = false;
function openEnter(code, title, msg, base, share) {
  current = code || null; enterProduct = base || null; enterShare = !!share;
  $('enter-title').textContent = title;
  $('enter-msg').textContent = msg;
  $('enter-msg').hidden = !msg;
  $('ocr').hidden = true;
  photosRead = 0; photoTexts = []; lastMerged = ''; unread = []; photoButtons();
  $('b-sample').hidden = !!code;
  $('txt').value = code && products[code] && products[code].text ? products[code].text : '';
  // For a barcode nobody has named yet, let people add a name (it's shared along with the ingredients).
  const known = (products[code] && products[code].name) || (base && base.name) || '';
  $('pname').value = known;
  // The name can be edited for anything added by hand or photo; Open Food Facts and USDA names come from there.
  const fromDb = p => p && (p.source === 'off' || p.source === 'usda') && p.text;
  const fromOff = fromDb(products[code]) || fromDb(base);
  $('pname-wrap').hidden = !code || !!fromOff;
  $('pname').placeholder = known ? 'Product name' : 'Product name (optional)';
  openSheet($('enter'));
}

async function submitEnter() {
  let text = $('txt').value.trim();
  if (!text) { toast('Type or photograph the ingredients first'); return; }
  if (!list.length) { closeSheet($('enter')); toast('Set up your block list first'); tab('list'); return; }
  // Text from a photo must read as an English ingredient list before it's checked or shared.
  if (photosRead > 0 && !clearEnough(text, 0.6)) {
    const m = $('ocr-msg'); $('ocr').hidden = false;
    m.textContent = 'This doesn’t read as a clear ingredient list in English or Spanish, so Okay2Eat can’t say it’s safe. Retake a close, sharp photo of just the ingredients, or correct the text, then tap Check.';
    m.classList.add('warn'); buzz([30, 60, 30]);
    return;
  }
  // Words the photo reading had to leave out, unless the text was corrected by hand since.
  const skipped = photosRead > 0 && text === lastMerged.trim() ? unread : [];
  if (photosRead > 0 && !hasHeading(text)) {
    // Typed in the missing part by hand: take the list as complete.
    if (text !== lastMerged.trim()) text = 'Ingredients: ' + text;
    else if (analyse(text, list).ok) {
      const m = $('ocr-msg'); $('ocr').hidden = false;
      m.textContent = 'The photo is missing the start of the list (the word “Ingredients”), so Okay2Eat can’t say it’s safe. Add another photo that shows the start, or type the missing ingredients, then tap Check.';
      m.classList.add('warn'); buzz([30, 60, 30]);
      return;
    }
  }
  $('enter').close();
  if (current) {
    const old = products[current] || enterProduct || {};
    const p = { code: current, name: ($('pname-wrap').hidden ? old.name : $('pname').value.trim().slice(0, 120)) || old.name || '', brand: old.brand || '', img: old.img || '', text, traces: [], allergens: [], nonVeg: false, foreign: false,
      source: 'you', share: enterShare, photo: photosRead > 0, unread: skipped, at: Date.now(), seen: Date.now() };
    products[current] = p; save(); render();
    pushProduct(p);
    const shared = p.share ? await shareProduct(p) : null;
    showProduct(products[p.code]);
    toast(shared === 'ok' ? 'Saved and shared with everyone'
      : shared === 'exists' ? 'Saved on this phone. Sign in to change the shared version.'
      : p.share && accountsOn ? 'Saved on this phone. It’ll be shared when you’re back online.' : 'Saved for barcode ' + current);
  } else {
    showText(text, photosRead > 0, skipped);
  }
}

// OCR with Tesseract.js, loaded only when someone first uses a label photo. Runs on the phone.
let tessLoad = null;
function loadTesseract() {
  if (window.Tesseract) return Promise.resolve();
  if (!tessLoad) tessLoad = new Promise((ok, no) => {
    const s = document.createElement('script'); s.src = TESSERACT; s.onload = ok;
    s.onerror = () => { tessLoad = null; no(new Error('Couldn’t load the text reader. Are you online?')); };
    document.head.appendChild(s);
  });
  return tessLoad;
}
function shrink(file, max = 2000) {
  return new Promise((ok, no) => {
    const img = new Image(); const u = URL.createObjectURL(file);
    img.onload = () => {
      // Small photos are enlarged (up to 2.5x): the text reader needs letters of a decent size.
      const s = Math.min(2.5, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(u); ok(c);
    };
    img.onerror = () => { URL.revokeObjectURL(u); no(new Error('Couldn’t open that photo')); };
    img.src = u;
  });
}
// Text read from each photo in this sheet so far. Several photos (sides of a round pack) are joined into one list
// by js/merge.js, which drops the overlap between neighbouring photos.
let photosRead = 0, photoTexts = [], lastMerged = '', unread = [];
const ROUND_TIP = 'Round or curved pack? Take one photo per side, or pick several at once, with a little overlap. Okay2Eat joins them into one list.';
function photoButtons() {
  const more = photosRead > 0;
  $('b-enter-photo').querySelector('b').textContent = more ? 'Add another photo' : 'Take a photo';
  $('b-enter-upload').querySelector('b').textContent = more ? 'Upload more' : 'Upload photos';
  $('pair-note').textContent = more ? 'Got the whole list? Check the text against the pack, then tap Check.' : ROUND_TIP;
}

// Pictures uploaded from the scan screen: one picture with a barcode goes straight to lookup, otherwise read the label text.
async function uploadPhotos(files) {
  stopCamera();
  toast(files.length > 1 ? 'Reading ' + files.length + ' photos…' : 'Reading the photo…');
  if (files.length === 1) {
    let canvas;
    try { canvas = await shrink(files[0]); } catch (e) { toast((e && e.message) || 'Couldn’t open that photo'); return; }
    try {
      const det = await getDetector();
      const c = (await det.detect(canvas)).map(b => digits(b.rawValue)).find(validBarcode);
      if (c) { buzz(40); $('code').value = c; lookup(c, () => readLabel([files[0]], [canvas])); return; }
    } catch (e) { /* no barcode reader or no barcode: read the text instead */ }
    openEnter(null, 'Check a label photo', '');
    return readLabel([files[0]], [canvas]);
  }
  openEnter(null, 'Check a label photo', '');
  readLabel(files);
}

// Read one photo. First pass finds the English "INGREDIENTS" heading; the second reads just that column,
// enlarged, so other languages, nutrition tables and barcodes printed alongside don't get mixed in.
async function readOne(worker, canvas) {
  await worker.setParameters({ tessedit_pageseg_mode: '3' });
  const { data } = await worker.recognize(canvas, {}, { blocks: true, text: true });
  const lines = [];
  for (const b of data.blocks || []) for (const p of b.paragraphs || []) for (const l of p.lines || []) lines.push(l);
  const whole = trimList(data.text);
  const box = findListBox(lines, canvas.width, canvas.height);
  // A Spanish list is read again with the Spanish text reader (accents, ñ). The first pass is English.
  const spanish = box ? box.lang === 'es' : isSpanish(whole);
  if (spanish) await worker.reinitialize('spa');
  try {
    if (!box) {
      if (!spanish) return bestReading('', whole, redTerms(), knownTerms());
      const again = trimList((await worker.recognize(canvas)).data.text);
      return bestReading(again, whole, redTerms(true), knownTerms());
    }
    return await readBox(worker, canvas, box, whole, spanish);
  } finally {
    if (spanish) await worker.reinitialize('eng');
  }
}
async function readBox(worker, canvas, box, whole, spanish) {
  const s = Math.min(2, 2400 / box.width);
  const crop = document.createElement('canvas');
  crop.width = Math.round(box.width * s); crop.height = Math.round(box.height * s);
  const g = crop.getContext('2d'); g.imageSmoothingQuality = 'high';
  g.drawImage(canvas, box.left, box.top, box.width, box.height, 0, 0, crop.width, crop.height);
  await worker.setParameters({ tessedit_pageseg_mode: '4' }); // one column of text
  const second = trimList((await worker.recognize(crop)).data.text);
  return bestReading(second, whole, redTerms(spanish), knownTerms());
}

async function readLabel(files, pre = []) {
  const m = $('ocr-msg'), bar = $('ocr-bar'), n = files.length;
  $('ocr').hidden = false; bar.style.width = '4%'; m.classList.remove('warn');
  m.textContent = 'Reading the label… the first time takes a little longer.';
  $('b-enter-photo').disabled = $('b-enter-upload').disabled = true;
  let worker, got = 0, step = 0;
  const label = () => n > 1 ? 'Reading photo ' + (step + 1) + ' of ' + n + '… ' : 'Reading the label… ';
  try {
    await loadTesseract();
    bar.style.width = '10%';
    worker = await window.Tesseract.createWorker('eng', 1, {
      logger: x => { if (x.status === 'recognizing text') { const pct = Math.round(x.progress * 100); bar.style.width = (10 + (step + x.progress) / n * 90) + '%'; m.textContent = label() + pct + '%'; } },
    });
    for (; step < n; step++) {
      let canvas;
      try { canvas = pre[step] || await shrink(files[step]); } catch (e) { continue; }
      // A barcode in the photo is a bonus: use it if we don't have one yet.
      if (!current) {
        try { const det = await getDetector(); const f = await det.detect(canvas); const c = f.map(b => digits(b.rawValue)).find(validBarcode); if (c) { current = c; enterShare = true; } } catch (e) { /* no barcode, fine */ }
      }
      const { text, unread: missed } = await readOne(worker, canvas);
      if (!text) continue;
      // If the text was edited since the last photo, keep the edited version as the base.
      if (photosRead > 0 && $('txt').value !== lastMerged) { photoTexts = [$('txt').value]; unread = []; }
      photoTexts.push(text);
      unread = [...new Set([...unread, ...missed])].slice(0, 12);
      $('txt').value = lastMerged = photoTexts.length > 1 ? mergeLabels(photoTexts) : text;
      photosRead++; got++;
    }
    bar.style.width = '100%';
    if (!got) { m.textContent = 'Couldn’t find an ingredient list in this photo. Try a close, sharp photo of just the ingredients, or type them.'; m.classList.add('warn'); return; }
    m.textContent = (got < n ? 'Read ' + got + ' of ' + n + ' photos. ' : photosRead > 1 ? '' : 'Done. ') +
      (photosRead > 1 ? 'Joined ' + photosRead + ' photos into one list and removed the overlap. ' : '') +
      (unread.length ? 'Couldn’t read: ' + quoted(unread) + '. If any of these is an ingredient, type it in. ' : '') +
      'Photo reading isn’t perfect: compare the text with the pack, fix any mistakes, then tap Check.' +
      (current ? ' It’ll be saved for barcode ' + current + '.' : '');
  } catch (e) {
    m.textContent = (e && e.message) || 'Couldn’t read the photo. Type the ingredients instead.';
  } finally {
    $('b-enter-photo').disabled = $('b-enter-upload').disabled = false;
    photoButtons();
    if (worker) worker.terminate().catch(() => {});
  }
}

// ================================================================ accounts (optional, magic link)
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
  $('account').hidden = !account;
  const av = $('b-avatar');
  av.classList.toggle('in', !!account);
  $('avatar-txt').textContent = account ? account.email.charAt(0).toUpperCase() : '';
  if (account) {
    $('acct-email').textContent = account.email;
    $('acct-initial').textContent = account.email.charAt(0).toUpperCase();
  }
  $('privacy').textContent = account
    ? 'Your list and the ingredients you type in are saved to your account, with a copy on this phone for offline use. Only the barcode number goes to Open Food Facts and the USDA, and label photos are read on the phone itself.'
    : 'Your list and history stay on this phone. Only the barcode number goes to Open Food Facts and the USDA, and label photos are read on the phone itself.';
}
function syncNote(m) { $('acct-sync').textContent = m; }

function queueListSync() {
  if (!account) return;
  if (JSON.stringify(list) === lastSynced) return;
  localStorage.setItem(DIRTY, '1');
  clearTimeout(syncTimer);
  syncTimer = setTimeout(pushList, 600);
}
async function pushList() {
  if (!account) return;
  try {
    await api('/api/list', { method: 'PUT', body: { items: list } });
    lastSynced = JSON.stringify(list); localStorage.removeItem(DIRTY);
    syncNote('Synced to your account');
  } catch (e) {
    if (e.status === 401) return signedOutByServer();
    syncNote('Not synced yet. It’ll sync when you’re back online.');
  }
}
// Personal copy, for signed-in users (follows them to other phones).
// force: also send products from a database (done when the star changes, so it follows you to other phones).
async function pushProduct(p, force) {
  if (!account || (p.source !== 'you' && !force)) return;
  try { await api('/api/products/' + p.code, { method: 'PUT', body: p }); } catch (e) { if (e.status === 401) signedOutByServer(); }
}
// Shared copy, for everyone who scans this barcode. Works signed in or not.
// Returns 'ok', 'exists' (someone already added it and you're signed out) or null (failed, retried later).
async function shareProduct(p) {
  if (!p || p.source !== 'you' || !p.share || !accountsOn) return null;
  try {
    const r = await api('/api/shared/' + p.code, { method: 'POST', body: { name: p.name, brand: p.brand, text: p.text, photo: !!p.photo } });
    const out = r.shared ? 'ok' : r.exists ? 'exists' : null;
    if (out && products[p.code]) { products[p.code].sharedOk = true; save(); }
    return out;
  } catch (e) { return null; }
}
// Retry anything added while offline (or before sharing existed).
function shareMissing() {
  // Entries saved by older versions have no share flag: share those too (Open Food Facts still wins on lookup).
  Object.values(products).filter(p => p.source === 'you' && p.share !== false && !p.sharedOk)
    .forEach(p => { p.share = true; shareProduct(p); });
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
  for (const p of data.products || []) if (p && p.code) products[p.code] = { ...products[p.code], ...p };
  if (mergeLocal) {
    Object.values(products).filter(p => (p.source === 'you' || p.star) && !(data.products || []).some(x => x.code === p.code)).forEach(p => pushProduct(p, p.star));
  }
  lastSynced = JSON.stringify(server);
  save(); render();
  if (JSON.stringify(list) !== lastSynced) await pushList();
}

async function signedOutByServer() {
  if (signedOutByServer.busy) return;
  // Try the backup key once per app open, so a server that keeps saying no can't cause a loop.
  if (!signedOutByServer.tried) {
    signedOutByServer.busy = signedOutByServer.tried = true;
    const r = await resumeSession();
    signedOutByServer.busy = false;
    if (r) { pushList(); return; } // got a fresh cookie; carry on
  }
  account = null; save(); renderAccount();
  showGate(true);
  gateMsg('login-msg', 'You were signed out. Enter your email to sign in again.');
}

// ---------------------------------------------------------------- sign-in gate
// Signing in is required. The gate stays up until the server confirms the session,
// except when this host has no accounts at all (local development), where the app runs on the phone alone.
let gateEmail = '';
function showGate(on) {
  $('gate').hidden = !on;
  document.documentElement.classList.toggle('gate-open', on);
  if (on) { stopCamera(); setup.close(); }
}
function gateStep(code) {
  $('g-email').hidden = code; $('g-code').hidden = !code;
  if (code) { $('g-email-txt').textContent = gateEmail; $('otp').value = ''; drawOtp(); $('code-msg').hidden = true; setTimeout(() => $('otp').focus(), 50); }
}
function gateMsg(id, m) { const el = $(id); el.hidden = !m; el.textContent = m || ''; }
function drawOtp() {
  const v = $('otp').value;
  [...$('otp-boxes').children].forEach((b, i) => { b.textContent = v[i] || ''; b.classList.toggle('on', i === Math.min(v.length, 5) && document.activeElement === $('otp')); });
}

// After a successful sign-in (code or link).
// Backup sign-in key kept in the app's own storage (see /api/auth/resume on the server).
const DEVICE = 'okay2eat.device';
async function resumeSession() {
  const device = localStorage.getItem(DEVICE);
  if (!device) return null;
  try { return await api('/api/auth/resume', { method: 'POST', body: { device } }); }
  catch (e) { if (e.status === 401) localStorage.removeItem(DEVICE); return null; }
}

async function signedIn(r) {
  if (r.device) localStorage.setItem(DEVICE, r.device);
  account = { email: r.user.email };
  await applyServerData(r, true); // keeps anything that was on the phone
  renderAccount(); showGate(false);
  afterReady();
}
// Decide where to land once we know who this is.
function afterReady() {
  if (!list.length) { setup.open(); return; }
  if (currentTab === 'list') tab('scan');
}

async function initAccount() {
  // Coming back from the email link?
  const params = new URLSearchParams(location.search);
  const token = params.get('login');
  if (token) {
    params.delete('login');
    history.replaceState(null, '', location.pathname + (params.toString() ? '?' + params : ''));
  }
  let me;
  try { me = await api('/api/me'); }
  catch (e) {
    if (e.status === 503 && e.code === 'accounts_disabled') {
      // No accounts on this host: run on the phone alone.
      accountsOn = false; account = null; save(); renderAccount(); showGate(false); afterReady(); return;
    }
    // Offline: a phone that was signed in keeps working from its copy.
    accountsOn = !!account;
    if (account) { syncNote('Offline. Using the copy on this phone.'); showGate(false); if (!list.length) setup.open(); }
    else gateMsg('login-msg', 'You’re offline. Connect to the internet to sign in.');
    return;
  }
  accountsOn = true;
  if (me.user === null && me.mail === false && !account) {
    // Email isn't set up on this server, so nobody could sign in. Don't lock people out.
    accountsOn = false; showGate(false); afterReady(); return;
  }
  if (token) {
    try { await signedIn(await api('/api/auth/verify', { method: 'POST', body: { token } })); toast('Signed in as ' + account.email); }
    catch (e) {
      if (!me.user) { showGate(true); gateMsg('login-msg', 'That sign-in link has expired or was already used. Enter your email to get a new code.'); }
    }
    if (account) { shareMissing(); return; }
  }
  // Cookie gone (browser cleared it on close)? Use the backup key instead of asking for a new code.
  if (!me.user) { const r = await resumeSession(); if (r) me.user = r.user; }
  if (me.user) {
    account = { email: me.user.email };
    showGate(false);
    await applyServerData(await api('/api/data'), false);
    renderAccount();
    afterReady();
  } else {
    if (account) { account = null; save(); renderAccount(); gateMsg('login-msg', 'You were signed out. Enter your email to sign in again.'); }
    showGate(true);
  }
  shareMissing();
}

async function requestCode(email) {
  await api('/api/auth/request', { method: 'POST', body: { email } });
}
const reqError = err => err.code === 'bad_email' ? 'That doesn’t look like an email address.'
  : err.code === 'slow_down' ? 'Too many codes asked for. Wait a few minutes and try again.'
  : err.code === 'mail_disabled' ? 'Sign-in by email isn’t switched on yet.'
  : 'Couldn’t send the email. Check your connection and try again.';

$('f-login').onsubmit = async e => {
  e.preventDefault();
  const email = $('email').value.trim().toLowerCase();
  if (!email) return;
  $('b-login').disabled = true; gateMsg('login-msg', '');
  try { await requestCode(email); gateEmail = email; gateStep(true); }
  catch (err) { gateMsg('login-msg', reqError(err)); }
  finally { $('b-login').disabled = false; }
};
$('b-code-back').onclick = () => { gateStep(false); $('email').focus(); };
$('b-resend').onclick = async () => {
  $('b-resend').disabled = true;
  try { await requestCode(gateEmail); gateMsg('code-msg', 'New code sent. Use the newest one.'); $('otp').value = ''; drawOtp(); }
  catch (err) { gateMsg('code-msg', reqError(err)); }
  finally { $('b-resend').disabled = false; }
};
$('otp').addEventListener('input', () => {
  $('otp').value = digits($('otp').value).slice(0, 6); drawOtp();
  if ($('otp').value.length === 6) $('f-otp').requestSubmit();
});
$('otp').addEventListener('focus', drawOtp);
$('otp').addEventListener('blur', drawOtp);
$('otp-boxes').onclick = () => $('otp').focus();
$('f-otp').onsubmit = async e => {
  e.preventDefault();
  const code = digits($('otp').value);
  if (code.length !== 6) { gateMsg('code-msg', 'Enter all 6 digits.'); return; }
  $('b-otp').disabled = true; gateMsg('code-msg', '');
  try { await signedIn(await api('/api/auth/code', { method: 'POST', body: { email: gateEmail, code } })); }
  catch (err) {
    $('otp').value = ''; drawOtp();
    gateMsg('code-msg', err.code === 'bad_code' ? 'That code isn’t right. Check the email and try again.'
      : err.code === 'too_many_tries' ? 'Too many wrong tries. Tap “Send a new code”.'
      : err.code === 'code_expired' ? 'That code has expired. Tap “Send a new code”.'
      : err.code === 'slow_down' ? 'Too many tries. Wait a few minutes.'
      : 'Couldn’t sign in. Check your connection and try again.');
  } finally { $('b-otp').disabled = false; }
};
$('b-logout').onclick = async () => {
  try { await api('/api/auth/logout', { method: 'POST', body: { device: localStorage.getItem(DEVICE) || '' } }); } catch (e) { /* signing out locally anyway */ }
  localStorage.removeItem(DEVICE);
  // Remove this person's data from the phone so the next person starts clean.
  account = null; list = []; products = {}; lastSynced = null; prev = null;
  localStorage.removeItem(DIRTY);
  $('b-undo').hidden = true; $('email').value = ''; gateMsg('login-msg', '');
  save(); render(); renderAccount();
  gateStep(false); showGate(accountsOn);
  if (!accountsOn) setup.open();
};
window.addEventListener('online', () => { if (account && localStorage.getItem(DIRTY) === '1') pushList(); shareMissing(); });

// ================================================================ wiring
for (const b of document.querySelectorAll('.tabbar [data-tab]')) b.onclick = () => tab(b.dataset.tab);
document.addEventListener('click', e => { const g = e.target.closest('[data-go]'); if (g) tab(g.dataset.go); });
$('b-avatar').onclick = () => tab('list');
$('status-pill').onclick = () => tab('list');

$('b-start').onclick = () => startCamera();
$('b-stop').onclick = stopCamera;
$('b-torch').onclick = toggleTorch;
$('f-code').onsubmit = e => { e.preventDefault(); stopCamera(); $('code').blur(); lookup($('code').value); };
$('b-again').onclick = () => { const last = resumeAfter; resumeAfter = null; closeSheet($('result')); $('code').value = ''; tab('scan'); startCamera(last); };
$('product').addEventListener('click', e => {
  if (!e.target.closest('#b-rename')) return;
  $('b-fix').click();
  setTimeout(() => { $('pname').focus(); $('pname').select(); }, 250);
});
$('b-fix').onclick = () => {
  const p = products[current];
  const share = !!p && (p.source === 'shared' || !!p.share);
  $('result').close();
  openEnter(current, 'Fix the ingredients', 'Edit the text to match the pack. Your version is kept for barcode ' + current + '.' +
    (share && account ? ' Your fix also updates the shared database for everyone.' : share && accountsOn ? ' Sign in to update the shared version everyone sees.' : ''), p, share);
};
$('b-photo').onclick = () => { stopCamera(); openEnter(null, 'Check a label photo', 'Take a clear, close photo of the ingredients panel, in good light.'); $('f-photo').click(); };
$('b-paste').onclick = () => { stopCamera(); openEnter(null, 'Paste ingredients', ''); setTimeout(() => $('txt').focus(), 250); };
$('b-upload').onclick = () => { $('f-upload').dataset.from = 'scan'; $('f-upload').click(); };
$('b-enter-photo').onclick = () => $('f-photo').click();
$('b-enter-upload').onclick = () => { $('f-upload').dataset.from = 'enter'; $('f-upload').click(); };
$('f-photo').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) readLabel([f]); };
$('f-upload').onchange = e => {
  const files = [...e.target.files], fromEnter = e.target.dataset.from === 'enter';
  e.target.value = ''; delete e.target.dataset.from;
  if (!files.length) return;
  if (fromEnter) readLabel(files); else uploadPhotos(files);
};
$('b-check').onclick = submitEnter;
$('b-sample').onclick = () => { $('txt').value = SAMPLE; };

$('f-add').onsubmit = e => { e.preventDefault(); addItem($('add').value); $('add').value = ''; sugg(); };
$('add').oninput = sugg;
$('sugg').onclick = e => { const b = e.target.closest('button'); if (b) { addItem(K[b.dataset.k].l); $('add').value = ''; sugg(); $('add').focus(); } };
$('chips').onclick = e => { const b = e.target.closest('button[data-i]'); if (!b) return; snapshot(); const it = list.splice(+b.dataset.i, 1)[0]; save(); render(); toast('Removed ' + label(it)); };
$('my-diets').onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.p) openPreset(b.dataset.p); else setup.open('diet'); };
$('b-diet-change').onclick = () => setup.open('diet');
$('b-rerun').onclick = () => setup.open('diet');
$('my-allergies').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.info) { openItem(b.dataset.info); return; }
  const k = b.dataset.al; snapshot();
  if (has({ k })) { list = list.filter(x => x.k !== k); toast('Removed ' + K[k].l); } else { list.push({ k }); buzz(10); toast('Added ' + K[k].l); }
  save(); render();
};
$('my-extras').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.info) { openItem(b.dataset.info); return; }
  if (b.dataset.i == null) return;
  snapshot(); const it = list.splice(+b.dataset.i, 1)[0]; save(); render(); toast('Removed ' + label(it));
};
$('chips').addEventListener('click', e => { const b = e.target.closest('[data-info]'); if (b) openItem(b.dataset.info); });

// ================================================================ preset / item explanations
// Tap a preset to see every item in it, why it's there, and which label words it catches.
let infoPreset = null, infoKeys = [], infoRO = false; // infoRO: just looking (from the setup wizard), no Add/Remove
function itemRow(k, presetId, single) {
  const c = catches(k), on = has({ k });
  const reason = presetId ? reasonFor(presetId, k) : '';
  const terms = (arr, cls) => '<div class="terms' + cls + '">' + arr.map(t => '<span>' + esc(t) + '</span>').join('') + '</div>';
  return '<li class="item"><details' + (single ? ' open' : '') + '><summary>' +
    '<span class="item-txt">' + (single ? '' : '<b>' + esc(K[k].l) + '</b>') + (reason ? '<small>' + esc(reason) + '</small>' : '') + '</span>' +
    (single || infoRO ? '' : '<button class="toggle' + (on ? ' on' : '') + '" data-k="' + k + '" aria-pressed="' + on + '">' + (on ? icon('check') + 'Added' : icon('plus') + 'Add') + '</button>') +
    icon('chev', 'ic chev') + '</summary><div class="item-body">' +
    '<p>' + esc(WHY[k] || '') + '</p>' +
    '<p class="cap">Marked <b class="r">not okay</b> when the label says</p>' + terms(c.red, '') +
    (c.care.length ? '<p class="cap">Gets an <b class="c">Extra care</b> note when it says</p>' + terms(c.care, ' care') : '') +
    '</div></details></li>';
}
function openPreset(id, ro = false) {
  infoRO = ro;
  const p = PRESETS.find(x => x.id === id); if (!p) return;
  infoPreset = p; infoKeys = p.k;
  $('info-title').textContent = p.l;
  $('info-sub').textContent = p.d.replace(/\.?$/, '.') + ' Tap an item to see why it’s here and which label words it catches.';
  $('info-items').innerHTML = p.k.map(k => itemRow(k, p.id, false)).join('');
  updateInfo();
  openSheet($('info'));
}
function openItem(k, ro = false, via = null) {
  infoRO = ro;
  if (!K[k]) return;
  infoPreset = null; infoKeys = [k];
  $('info-title').textContent = K[k].l;
  $('info-sub').textContent = '';
  // Show which presets include it, with their reasons.
  const ps = PRESETS.filter(p => p.k.includes(k) && has({ k }) && p.k.every(x => has({ k: x })));
  $('info-items').innerHTML = itemRow(k, via || (ps[0] ? ps[0].id : null), true);
  updateInfo();
  openSheet($('info'));
}
function updateInfo() {
  for (const b of $('info-items').querySelectorAll('.toggle')) {
    const on = has({ k: b.dataset.k });
    b.classList.toggle('on', on); b.setAttribute('aria-pressed', on);
    b.innerHTML = on ? icon('check') + 'Added' : icon('plus') + 'Add';
  }
  const main = $('b-info-main');
  if (infoRO) { main.dataset.act = 'done'; main.innerHTML = icon('check') + 'Done'; return; }
  if (infoPreset) {
    const n = infoKeys.filter(k => !has({ k })).length;
    main.dataset.act = n ? 'addall' : 'done';
    main.innerHTML = n ? icon('plus') + 'Add ' + (n === infoKeys.length ? 'all ' + plural(n, 'item') : n === 1 ? 'the last item' : 'the other ' + plural(n, 'item')) : icon('check') + 'All added. Done';
  } else {
    const on = has({ k: infoKeys[0] });
    main.dataset.act = on ? 'remove' : 'add';
    main.innerHTML = on ? icon('x') + 'Remove from my list' : icon('plus') + 'Add to my list';
  }
}
$('info-items').onclick = e => {
  const b = e.target.closest('.toggle'); if (!b) return;
  e.preventDefault(); // don't open/close the row
  const k = b.dataset.k; snapshot();
  if (has({ k })) { list = list.filter(x => x.k !== k); toast('Removed ' + K[k].l); }
  else { list.push({ k }); buzz(10); toast('Added ' + K[k].l); }
  save(); render(); updateInfo();
};
$('b-info-main').onclick = () => {
  const act = $('b-info-main').dataset.act, k = infoKeys[0];
  if (act === 'done') { closeSheet($('info')); return; }
  snapshot();
  if (act === 'addall') {
    const add = infoKeys.filter(x => !has({ k: x }));
    add.forEach(x => list.push({ k: x })); buzz(15); toast('Added ' + plural(add.length, 'item') + ' from ' + infoPreset.l);
    save(); render(); closeSheet($('info')); return;
  }
  if (act === 'remove') { list = list.filter(x => x.k !== k); toast('Removed ' + K[k].l); }
  if (act === 'add') { list.push({ k }); toast('Added ' + K[k].l); }
  save(); render(); closeSheet($('info'));
};
$('b-undo').onclick = () => { if (prev == null) return; list = JSON.parse(prev); prev = null; $('b-undo').hidden = true; save(); render(); toast('Undone'); };
$('b-clear').onclick = () => { if (!list.length) return; snapshot(); list = []; save(); render(); toast('List cleared. Tap Undo to bring it back.'); };
$('hist').onclick = e => { const b = e.target.closest('[data-code]'); if (b && products[b.dataset.code]) showProduct(products[b.dataset.code]); };
$('hist-q').oninput = e => { histQ = e.target.value.trim().toLowerCase(); renderHistory(); };
$('hist-clear').onclick = () => { $('hist-q').value = ''; histQ = ''; renderHistory(); $('hist-q').focus(); };
for (const b of document.querySelectorAll('[data-seg]')) b.onclick = () => { histSeg = b.dataset.seg; renderHistory(); };
$('product').onclick = e => { if (e.target.closest('#b-star')) toggleStar(); };
$('b-forget').onclick = () => { products = {}; save(); render(); renderHistory(); deleteProducts(); toast('History cleared'); };

// ---------------------------------------------------------------- in-app browsers
// Links tapped in WhatsApp, Instagram, Facebook and similar open in that app's own browser.
// On Android that's usually a WebView whose cookies and storage are thrown away when it closes,
// so people get signed out every time. Spot it and offer to reopen the page in the real browser.
function inAppBrowser() {
  const ua = navigator.userAgent || '';
  const android = /Android/i.test(ua), ios = /iPhone|iPad|iPod/i.test(ua);
  const name = /WhatsApp/i.test(ua) ? 'WhatsApp' : /Instagram/i.test(ua) ? 'Instagram' : /FBAN|FBAV|FB_IAB/i.test(ua) ? 'Facebook'
    : /Line\//i.test(ua) ? 'LINE' : /Snapchat/i.test(ua) ? 'Snapchat' : /LinkedInApp/i.test(ua) ? 'LinkedIn' : /GSA\//i.test(ua) ? 'the Google app' : '';
  const webview = android && /; wv\)/.test(ua); // Android WebView marker
  if (!name && !webview) return null;
  return { name: name || 'another app', android, ios };
}
function showInAppHelp() {
  const ia = inAppBrowser(); if (!ia) return;
  const url = location.href.replace(/[?&]login=[^&#]*/, '');
  const browser = ia.ios ? 'Safari' : 'Chrome';
  for (const el of document.querySelectorAll('[data-inapp]')) el.hidden = false;
  for (const el of document.querySelectorAll('[data-inapp-name]')) el.textContent = ia.name;
  for (const el of document.querySelectorAll('[data-inapp-browser]')) el.textContent = browser;
  for (const a of document.querySelectorAll('[data-inapp-open]')) {
    if (ia.android) {
      // Android: an intent link opens the same page in Chrome.
      const u = new URL(url);
      a.href = 'intent://' + u.host + u.pathname + u.search + '#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=' + encodeURIComponent(url) + ';end';
    } else {
      // iPhone in-app browsers can't hand off by link: copy it and say where to paste.
      a.href = url;
      a.onclick = async e => {
        e.preventDefault();
        try { await navigator.clipboard.writeText(url); toast('Link copied. Open Safari and paste it.'); } catch (err) { toast('Tap ••• or the share button, then “Open in Safari”.'); }
      };
    }
  }
  for (const el of document.querySelectorAll('[data-inapp-alt]')) {
    el.hidden = false;
    el.textContent = ia.ios ? 'Or tap ••• (or the share button) and choose “Open in Safari”.' : 'Or tap ⋮ at the top and choose “Open in Chrome”.';
  }
}
showInAppHelp();

const setup = createSetup({
  getList: () => list,
  setList: l => { snapshot(); list = l; save(); render(); },
  savedTo: () => account ? 'Saved to your account' : 'Saved on this phone',
  showPreset: id => openPreset(id, true),
  showItem: (k, via) => openItem(k, true, via),
  onDone: () => { tab('scan'); if (list.length) toast('Your list is ready'); },
});

load(); render(); renderAccount();
tab('scan');
// Signed-in phones open straight away from their copy; everyone else sees the sign-in screen first.
showGate(!account);
if (account && !list.length) setup.open();
initAccount();

// Deep links like ?code=3017620422003 (handy for testing on a laptop).
const qs = new URLSearchParams(location.search).get('code');
if (qs && list.length) { $('code').value = digits(qs); lookup(qs); }

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
