// Okay2Eat server: serves the app's static files and, when DATABASE_URL is set, the accounts API.
// Railway sets PORT; locally it defaults to 8080.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { enabled, migrate, cleanup } from './db.js';
import { handleApi } from './api.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PORT = Number(process.env.PORT) || 8080;

// Only these folders/files are served; nothing else in the repo is exposed.
const PUBLIC = ['index.html', 'manifest.webmanifest', 'sw.js', 'css', 'js', 'icons', 'vendor', 'fonts'];

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

const SECURITY = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(self), microphone=(), geolocation=()',
  'X-Frame-Options': 'DENY',
};

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    let path = decodeURIComponent(url.pathname);
    if (path === '/healthz') { res.writeHead(200, { 'Content-Type': 'text/plain' }); res.end('ok'); return; }
    if (path.startsWith('/api/')) return handleApi(req, res, path);
    if (path === '/' || path === '') path = '/index.html';

    const rel = normalize(path).replace(/^([/\\])+/, '');
    const top = rel.split(/[/\\]/)[0];
    if (!PUBLIC.includes(top) || rel.split(sep).includes('..')) return notFound(res);

    const file = join(ROOT, rel);
    const info = await stat(file).catch(() => null);
    if (!info || !info.isFile()) return notFound(res);

    const headers = {
      ...SECURITY,
      'Content-Type': TYPES[extname(file)] || 'application/octet-stream',
      'Content-Length': info.size,
      // App code and the service worker must update promptly; vendored libraries rarely change.
      'Cache-Control': top === 'vendor' || top === 'icons' || top === 'fonts' ? 'public, max-age=604800' : 'no-cache',
    };
    if (req.method === 'HEAD') { res.writeHead(200, headers); res.end(); return; }
    if (req.method !== 'GET') { res.writeHead(405, { Allow: 'GET, HEAD' }); res.end(); return; }
    res.writeHead(200, headers);
    res.end(await readFile(file));
  } catch (e) {
    console.error(e);
    if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'text/plain' });
    res.end('Server error');
  }
});

function notFound(res) {
  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Not found');
}

try {
  await migrate();
  if (enabled) {
    await cleanup();
    setInterval(() => cleanup().catch(e => console.error('cleanup', e.message)), 60 * 60 * 1000).unref();
  }
} catch (e) {
  console.error('Database setup failed:', e.message);
  process.exit(1);
}
server.listen(PORT, () => console.log(`Okay2Eat listening on port ${PORT}` + (enabled ? ' (accounts on)' : ' (accounts off: no DATABASE_URL)')));
