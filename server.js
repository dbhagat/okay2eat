// Tiny zero-dependency static file server for Railway (or any Node host).
// Railway sets PORT; locally it defaults to 8080.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('.', import.meta.url));
const PORT = Number(process.env.PORT) || 8080;

// Only these folders/files are served; nothing else in the repo is exposed.
const PUBLIC = ['index.html', 'manifest.webmanifest', 'sw.js', 'css', 'js', 'icons', 'vendor'];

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
  '.txt': 'text/plain; charset=utf-8',
};

const SECURITY = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(self), microphone=(), geolocation=()',
};

createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    let path = decodeURIComponent(url.pathname);
    if (path === '/' || path === '') path = '/index.html';
    if (path === '/healthz') { res.writeHead(200, { 'Content-Type': 'text/plain' }); res.end('ok'); return; }

    const rel = normalize(path).replace(/^([/\\])+/, '');
    const top = rel.split(/[/\\]/)[0];
    if (!PUBLIC.includes(top) || rel.split(sep).includes('..')) return notFound(res);

    const file = join(ROOT, rel);
    const info = await stat(file).catch(() => null);
    if (!info || !info.isFile()) return notFound(res);

    const ext = extname(file);
    const headers = {
      ...SECURITY,
      'Content-Type': TYPES[ext] || 'application/octet-stream',
      'Content-Length': info.size,
      // App code and the service worker must update promptly; vendored libraries rarely change.
      'Cache-Control': top === 'vendor' || top === 'icons' ? 'public, max-age=604800' : 'no-cache',
    };
    if (req.method === 'HEAD') { res.writeHead(200, headers); res.end(); return; }
    if (req.method !== 'GET') { res.writeHead(405, { Allow: 'GET, HEAD' }); res.end(); return; }
    res.writeHead(200, headers);
    res.end(await readFile(file));
  } catch (e) {
    res.writeHead(500, { 'Content-Type': 'text/plain' });
    res.end('Server error');
  }
}).listen(PORT, () => console.log(`Okay2Eat listening on port ${PORT}`));

function notFound(res) {
  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Not found');
}
