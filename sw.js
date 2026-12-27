// Okay2Eat service worker: keeps the app working offline.
// Bump VERSION whenever app files change so phones pick up the new version.
const VERSION = 'okay2eat-v34';
const SHELL = [
  './', 'index.html', 'manifest.webmanifest',
  'css/app.css', 'fonts/mona-sans-latin.woff2', 'fonts/mona-sans-latin-ext.woff2', 'js/guard.js', 'js/app.js', 'js/safe.js', 'js/rules.js', 'js/setup.js', 'js/merge.js', 'js/terms-es.js', 'js/labelocr.js', 'js/native.js',
  'vendor/barcode-detector/ponyfill.js', 'vendor/zxing/zxing_reader.wasm',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // Open Food Facts, CDN: straight to network
  if (url.pathname.startsWith('/api/')) return; // account data: never cached
  e.respondWith(answer(e.request));
});

// Network first for app files so updates show up. The saved copy is used when the network fails, when the
// server is having trouble (5xx, e.g. mid-deploy), or when a weak signal gives no answer in 6 seconds.
async function answer(req) {
  const network = fetch(req).then(r => {
    if (r.ok) { const copy = r.clone(); caches.open(VERSION).then(c => c.put(req, copy)).catch(() => {}); } // phone full: carry on uncached
    return r;
  });
  network.catch(() => {});
  let first = null;
  try { first = await Promise.race([network, new Promise(ok => setTimeout(ok, 6000))]); } catch (err) { /* offline */ }
  if (first && first.status < 500) return first;
  const saved = await caches.match(req, { ignoreSearch: true }).catch(() => null)
    || (req.mode === 'navigate' ? await caches.match('index.html').catch(() => null) : null);
  return saved || first || network.catch(() => Response.error());
}
