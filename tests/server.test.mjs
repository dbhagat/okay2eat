// Starts the real server and sends it things that used to bring it down.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { request } from 'node:http';
import { createServer } from 'node:net';

const freePort = () => new Promise(ok => { const s = createServer().listen(0, () => { const { port } = s.address(); s.close(() => ok(port)); }); });
async function start(env) {
  const port = await freePort();
  const { DATABASE_URL, ...rest } = process.env;
  const child = spawn(process.execPath, ['server/index.js'], { cwd: new URL('..', import.meta.url), env: { ...rest, PORT: port, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  await new Promise((ok, no) => { child.stdout.on('data', d => /listening/.test(d) && ok()); child.on('exit', c => no(new Error('exited ' + c))); });
  child.stderr.resume();
  // Raw paths: fetch() would tidy them up first.
  const get = (path, opts = {}) => new Promise((ok, no) => { const r = request({ port, path, ...opts }, res => { let b = ''; res.on('data', d => b += d); res.on('end', () => ok({ status: res.statusCode, body: b })); }); r.on('error', no); r.end(opts.body); });
  return { child, get };
}

test('odd requests get an answer and the server keeps running', async () => {
  const { child, get } = await start({});
  try {
    assert.equal((await get('/%E0%A4%A')).status, 400);
    assert.equal((await get('/js/%00')).status, 400);
    assert.equal((await get('//')).status, 404);
    assert.equal((await get('/js/../package.json')).status, 404);
    assert.equal((await get('/?login=%E0')).status, 200);
    assert.equal((await get('/api/me')).status, 503);
    assert.equal((await get('/healthz')).body, 'ok');
  } finally { child.kill(); }
});

test('with the database down the app is still served, and accounts say to wait', async () => {
  const { child, get } = await start({ DATABASE_URL: 'postgres://x@127.0.0.1:1/x' });
  try {
    assert.equal((await get('/')).status, 200);
    const me = await get('/api/me', { headers: { cookie: 'x=%E0%A4%A' } });
    assert.deepEqual([me.status, JSON.parse(me.body).error], [503, 'starting']);
    assert.equal((await get('/healthz')).status, 200);
  } finally { child.kill(); }
});

test('text is made safe for the database', async () => {
  const { storable } = await import('../server/api.js');
  assert.equal(storable('a\0b'), 'ab');
  assert.equal(storable('ok 🥛'.slice(0, 4)), 'ok ');
  assert.equal(storable('ok 🥛'), 'ok 🥛');
});
