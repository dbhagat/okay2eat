// Okay2Eat service worker: keeps the app working offline.
// Bump VERSION whenever app files change so phones pick up the new version.
const VERSION = 'okay2eat-v30';
const SHELL = [
  './', 'index.html', 'manifest.webmanifest',
  'css/app.css', 'fonts/mona-sans-latin.woff2', 'fonts/mona-sans-latin-ext.woff2', 'js/app.js', 'js/rules.js', 'js/setup.js', 'js/merge.js', 'js/terms-es.js', 'js/labelocr.js', 'js/native.js',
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
  // Network first for app files so updates show up; fall back to cache when offline.
  e.respondWith(
    fetch(e.request).then(r => {
      if (r.ok) { const copy = r.clone(); caches.open(VERSION).then(c => c.put(e.request, copy)); }
      return r;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('index.html')))
  );
});
