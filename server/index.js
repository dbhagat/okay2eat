// Okay2Eat server: serves the app's static files and, when DATABASE_URL is set, the accounts API.
// Railway sets PORT; locally it defaults to 8080.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { enabled, migrate, cleanup, pool } from './db.js';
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
    let path;
    try { path = decodeURIComponent(req.url.split(/[?#]/)[0]); } catch { path = '\0'; }
    if (path.includes('\0')) { res.writeHead(400, { 'Content-Type': 'text/plain' }); res.end('Bad request'); return; }
    if (path === '/healthz') { res.writeHead(200, { 'Content-Type': 'text/plain' }); res.end('ok'); return; }
    if (path.startsWith('/api/')) return await handleApi(req, res, path);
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
    const body = await readFile(file); // read first: a failure can still be answered properly
    res.writeHead(200, { ...headers, 'Content-Length': body.length });
    res.end(body);
  } catch (e) {
    console.error(e);
    if (res.headersSent) { res.destroy(); return; }
    res.writeHead(500, { 'Content-Type': 'text/plain' });
    res.end('Server error');
  }
});

function notFound(res) {
  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Not found');
}

// One bad request must never take the app down for everyone. Requests don't share state, so after logging
// the error it's safe to keep serving.
process.on('uncaughtException', e => console.error('Uncaught error (still running):', e));
process.on('unhandledRejection', e => console.error('Unhandled rejection (still running):', e));

// If the database isn't up yet, keep trying in the background. Barcode checks work without it.
async function prepareDatabase(wait = 1000) {
  try {
    await migrate();
    console.log('Database ready');
  } catch (e) {
    console.error(`Database not ready, trying again in ${wait / 1000}s:`, e.message);
    setTimeout(prepareDatabase, wait, Math.min(wait * 2, 30000));
    return;
  }
  const tidy = () => cleanup().catch(e => console.error('cleanup', e.message));
  tidy();
  setInterval(tidy, 60 * 60 * 1000).unref();
}

server.on('error', e => { console.error('Could not start:', e.message); process.exit(1); });
server.listen(PORT, () => console.log(`Okay2Eat listening on port ${PORT}` + (enabled ? ' (accounts on)' : ' (accounts off: no DATABASE_URL)')));
if (enabled) prepareDatabase();

// A deploy stops the old copy: finish the requests in progress first.
process.on('SIGTERM', () => {
  setTimeout(() => process.exit(0), 8000).unref();
  server.close(async () => { if (pool) await pool.end().catch(() => {}); process.exit(0); });
  server.closeIdleConnections?.();
});
