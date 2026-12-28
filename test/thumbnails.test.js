// Programme pictures: named by a viewer's guide, downloaded, kept, served, and gone when old.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { Readable } = require('node:stream');

const HOUR = 3600e3, asked = [];
const stamp = (ms) => new Date(ms).toISOString().replace(/[-:T]/g, '').slice(0, 14) + ' +0000';
const at = (h, src) => `<programme start="${stamp(Date.now() + h * HOUR)}" stop="${stamp(Date.now() + (h + 1) * HOUR)}" channel="c"><title>é</title><icon src="${src}" /></programme>`;
const listen = (server) => new Promise((ok) => server.listen(0, '127.0.0.1', () => ok(server.address().port)));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'thumbs-'));
const PIC = 'http://pics.example.com';
let dispatcharr, server, base, home, store, webDown = false, over = false, reads = 0, logins = 0, guideDown = false;
const source = { id: 1, is_active: true, status: 'success', updated_at: '1' };

before(async () => {
  dispatcharr = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x'), right = url.searchParams.get('password') === 'secret';
    if (url.pathname === '/player_api.php') return res.end(JSON.stringify({ user_info: { auth: right ? 1 : 0 } }));
    if (url.pathname === '/api/accounts/token/') { logins += 1; return res.end('{"access":"a","refresh":"r"}'); }
    if (url.pathname === '/api/accounts/token/refresh/') return res.end('{"access":"b"}');
    if (url.pathname === '/api/epg/sources/') return res.end(JSON.stringify([source]));
    if (url.pathname === '/home.png') { asked.push('home'); res.writeHead(200, { 'content-type': 'image/png' }); return res.end('HOME'); }
    if (guideDown && url.pathname === '/xmltv.php') { res.writeHead(500); return res.end(); }
    if (url.pathname !== '/xmltv.php' || !right) { res.writeHead(403); return res.end(); }
    reads += 1;
    if (over) return res.end('<tv></tv>');
    return res.end(`<tv>${at(0, `${PIC}/now.jpg?a=1&amp;b=2`)}${at(5, `${PIC}/it&#x27;s.jpg`)}${at(5, `${PIC}/later.jpg`)}${at(48, `${PIC}/far.jpg`)}${at(-30, `${PIC}/old.jpg`)}${at(1, `${PIC}/page.html`)}${at(1, 'http://192.168.1.1/admin.png')}${at(1, `${PIC}/away.jpg`)}${at(2, `${home}/home.png`)}</tv>`);
  });
  home = `http://127.0.0.1:${await listen(dispatcharr)}`;
  // Stands in for the rest of the web: only what is on this machine is really asked.
  const outside = require('../src/http/outside'), real = outside.get;
  outside.get = async (to, options) => {
    const url = new URL(to);
    if (url.hostname === '127.0.0.1') return real(to, options);
    if (webDown) throw new Error('no answer');
    asked.push(url.pathname);
    if (url.pathname === '/away.jpg') return { status: 302, headers: { location: 'http://192.168.1.1/x.jpg' }, body: Readable.from([]) };
    return { status: 200, headers: { 'content-type': url.pathname.endsWith('.html') ? 'text/html' : 'image/jpeg' }, body: Readable.from([Buffer.from('PIC ' + url.pathname)]) };
  };
  Object.assign(process.env, { DISPATCHARR_URL: home, DATA_DIR: dir, THUMBNAILS: 'true', THUMBNAILS_ONLY: 'true' });
  server = http.createServer(require('../src/app').handler);
  base = `http://127.0.0.1:${await listen(server)}`;
  store = require('../src/features/thumbnails/store');
});
after(() => { for (const s of [server, dispatcharr]) { s.closeAllConnections(); s.close(); } fs.rmSync(dir, { recursive: true, force: true }); });

const thumb = (n) => fetch(`${base}/thumbnail?u=${encodeURIComponent(n.startsWith('http') ? n : `${PIC}/${n}`)}`);
const hello = (p) => fetch(`${base}/profile`, { method: 'POST', body: JSON.stringify({ u: 'ana', p }) });

test('nothing is fetched before a viewer is known, whatever is asked for', async () => {
  const config = await (await fetch(base + '/config.json')).json();
  assert.deepEqual([config.thumbnails, config.thumbnailsOnly], [true, true]);
  assert.equal((await hello('wrong')).status, 401);
  await store.update();
  assert.equal((await thumb('now.jpg?a=1&b=2')).status, 404);
  assert.deepEqual(asked, []);
});

test('the pictures of the last and next day are saved, and then served from here', async () => {
  await hello('secret');
  assert.equal((await thumb('now.jpg?a=1&b=2')).status, 200);   // straight after: it waits for the guide
  await store.update();
  assert.deepEqual([...new Set(asked)].sort(), ['/away.jpg', "/it's.jpg", '/later.jpg', '/now.jpg', '/page.html', 'home']);
  const r = await thumb('now.jpg?a=1&b=2');
  assert.equal(r.headers.get('content-type'), 'image/jpeg');
  assert.equal(await r.text(), 'PIC /now.jpg');
  assert.equal(await (await thumb(`${home}/home.png`)).text(), 'HOME');
  assert.equal((await thumb("it's.jpg")).status, 200);
  assert.equal(asked.filter((x) => x === '/now.jpg').length, 1);
});

test('what is no picture, leads into the home network or is in no guide is not answered', async () => {
  for (const n of ['page.html', 'away.jpg', 'old.jpg', 'other.jpg', 'http://192.168.1.1/admin.png']) assert.equal((await thumb(n)).status, 404, n);
  assert.equal(asked.includes('/other.jpg'), false);
});

test('with the site down, what is kept still shows', async () => {
  webDown = true;
  assert.equal((await thumb('far.jpg')).status, 404);
  assert.equal((await thumb('later.jpg')).status, 200);
  webDown = false;
});

test('an app can have the guide read again and what failed asked again, but not all the time', async (t) => {
  const refresh = (p) => fetch(`${base}/refresh`, { method: 'POST', body: JSON.stringify({ u: 'ana', p }) });
  const pages = () => asked.filter((x) => x === '/page.html').length;
  assert.equal((await refresh('wrong')).status, 401);
  const [read, before] = [reads, pages()];
  assert.equal((await refresh('secret')).status, 202);   // read a moment ago
  await store.update();
  assert.deepEqual([reads, pages()], [read, before + 1]);
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() + 2 * 60e3 });
  await hello('secret');
  await store.update();
  assert.equal(reads, read);
  await refresh('secret');
  await store.update();
  assert.equal(reads, read + 1);
});

test('a picture goes a day after its programme', async (t) => {
  const files = () => fs.readdirSync(path.join(dir, 'thumbnails')).filter((n) => n !== 'index.json').length;
  assert.equal(files(), 4);
  over = true;
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() + 28 * HOUR });
  await store.update();
  assert.equal((await thumb('now.jpg?a=1&b=2')).status, 404);
  assert.equal((await thumb('later.jpg')).status, 200);
});

test('the guide is read again when Dispatcharr has a new one, and only then', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() + 40 * HOUR });
  await hello('secret');
  await store.update();
  assert.equal(logins, 0);   // looking for a new guide never signs in by itself
  await require('../src/dispatcharr/auth').login('ana', 'secret');   // as opening a session does
  const read = reads;
  await store.update();
  t.mock.timers.tick(5 * HOUR);
  await store.update();
  assert.equal(reads, read);
  source.updated_at = '2'; source.status = 'parsing';
  await store.update();
  assert.equal(reads, read);   // not half of it
  source.status = 'success';
  await store.update();
  await store.update();
  assert.deepEqual([reads, logins], [read + 1, 1]);
  guideDown = true; source.updated_at = '3';
  await store.update();
  guideDown = false;
  await store.update();
  assert.equal(reads, read + 1);   // failed: not at once
  t.mock.timers.tick(11 * 60e3);
  await store.update();
  assert.equal(reads, read + 2);
});
