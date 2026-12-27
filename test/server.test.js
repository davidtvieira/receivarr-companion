// The server end to end, against a fake Dispatcharr.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { fakeDispatcharr } = require('./fake-dispatcharr');

const dispatcharr = fakeDispatcharr();
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'companion-'));
let server, base;

before(async () => {
  fs.mkdirSync(path.join(dir, 'rec'));
  fs.writeFileSync(path.join(dir, 'rec', 'a.mkv'), 'x'.repeat(1000));
  // The settings are read when the code is first loaded.
  Object.assign(process.env, {
    DISPATCHARR_URL: await dispatcharr.start(), DATA_DIR: path.join(dir, 'data'),
    RECORDINGS_DIR: path.join(dir, 'rec'),
    MAX_CONCURRENT_RECORDINGS: '1',
  });
  server = http.createServer(require('../src/app').handler);
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => {
  server.closeAllConnections(); server.close(); dispatcharr.stop();
  fs.rmSync(dir, { recursive: true, force: true });
});

const post = (route, body, headers) => fetch(base + route, { method: 'POST', headers, body: JSON.stringify(body) });
const get = (route, token) => fetch(base + route, { headers: token ? { authorization: `Bearer ${token}` } : {} });
const signIn = async () => (await post('/session', { u: 'ana', p: 'secret' })).json();

test('describes itself', async () => {
  const about = await (await get('/about.json')).json();
  assert.equal(about.dispatcharr, '0.35.2');
  assert.equal(about.supported, require('../package.json').dispatcharr);
  const config = await (await get('/config.json')).json();
  assert.equal(config.maxRecordings, 1);
});

test('opens a session and names providers only by number', async () => {
  const s = await signIn();
  assert.equal(s.level, 10);
  assert.equal(s.dvr, 'manage');
  assert.deepEqual(s.account.providers.map((p) => p.name), ['Provider 1']);
  assert.equal(JSON.stringify(s).includes('Secret Provider'), false);
  assert.equal((await (await post('/session', { u: 'eve', p: 'wrong' })).json()).token, null);
});

test('keeps each viewer\'s favourites, only for the right password', async () => {
  const saved = await (await post('/profile', { u: 'ana', p: 'secret', set: { favs: ['1'], theme: 'x', pin: '1234' } })).json();
  assert.deepEqual(saved.profile, { favs: ['1'] });
  assert.deepEqual((await (await post('/profile', { u: 'ana', p: 'secret' })).json()).profile, { favs: ['1'] });
  assert.equal((await post('/profile', { u: 'ana', p: 'wrong' })).status, 401);
  assert.ok(fs.existsSync(path.join(dir, 'data', 'profiles', 'ana.json')));
});

test('settings and history follow the viewer, two devices adding to the same history', async () => {
  const send = async (body) => (await (await post('/profile', { u: 'ana', p: 'secret', ...body })).json()).profile;
  const look = { theme: 'light', accent: 'blue', lang: 'pt', rewindStep: 10, stretch: false };
  const kept = await send({ set: { ...look, recents: ['1', '2'], lastWatched: { id: 7, start: 100, title: 'x' } } });
  for (const [k, v] of Object.entries(look)) assert.deepEqual(kept[k], v);
  assert.deepEqual(kept.lastWatched, { id: '7', start: 100 });
  assert.deepEqual((await send({ add: { recents: ['3'] } })).recents, ['3', '1', '2']);
  assert.deepEqual((await send({ add: { recents: ['2'], favs: ['9'] } })).recents, ['2', '3', '1']);
  assert.deepEqual((await send({ add: { searches: ['Porto', 'porto', 'news'] } })).searches, ['Porto', 'news']);
  assert.equal((await send({ add: { recents: Array.from({ length: 30 }, (_, i) => 'c' + i) } })).recents.length, 12);
  const after = await send({ set: { recents: [], lastWatched: {}, rewindStep: 'x', lang: 'de' } });
  assert.deepEqual([after.recents, after.lastWatched, after.rewindStep, after.lang, after.favs], [[], {}, 10, 'pt', ['1']]);
});

test('recordings need a session, and keep to the limit', async () => {
  assert.equal((await get('/rec/list')).status, 401);
  const { token } = await signIn();
  dispatcharr.recordings = [{ id: 1, channel: 1, start_time: '2099-01-01T10:00:00Z', end_time: '2099-01-01T11:00:00Z', custom_properties: { started_by: 'ana', program: { title: 'Cup' } } }];
  const list = await (await get('/rec/list', token)).json();
  assert.equal(list[0].title, 'Cup');
  assert.equal(list[0].status, 'scheduled');
  assert.equal(list[0].mine, true);
  assert.deepEqual(await (await get('/rec/storage', token)).json(), { used: 1000, limit: 0 });
  const at = (h) => Date.parse(`2099-01-01T${h}:00:00Z`);
  const book = (start, end) => post('/rec/schedule', { channelId: '1', start, end, title: 'New' }, { authorization: `Bearer ${token}` });
  assert.equal((await book(at(10), at(11))).status, 409);
  assert.equal((await book(at(12), at(13))).status, 200);
  assert.equal((await book(at(13), at(12))).status, 400);
});

test('a standard user sees only their own recordings, and view-only changes nothing', async () => {
  dispatcharr.level = 1; dispatcharr.dvr = 'view';
  const { token } = await signIn();
  dispatcharr.recordings = [{ id: 2, channel: 1, start_time: '2099-01-01T10:00:00Z', end_time: '2099-01-01T11:00:00Z', custom_properties: { started_by: 'rui' } }];
  assert.deepEqual(await (await get('/rec/list', token)).json(), []);
  assert.equal((await fetch(`${base}/rec/2`, { method: 'DELETE', headers: { authorization: `Bearer ${token}` } })).status, 404);
  assert.equal((await post('/rec/schedule', {}, { authorization: `Bearer ${token}` })).status, 403);
  dispatcharr.level = 10; dispatcharr.dvr = undefined;
});

test('nothing is recorded while Dispatcharr cannot say what else is', async () => {
  dispatcharr.level = 10;
  const { token } = await signIn();
  const start = Date.parse('2099-02-01T10:00:00Z');
  dispatcharr.down = true;
  const r = await post('/rec/schedule', { channelId: '1', start, end: start + 3600e3, title: 'New' }, { authorization: `Bearer ${token}` });
  dispatcharr.down = false;
  assert.equal(r.status, 502);
});

test('"every episode" belongs to who asked for it, admins see all', async () => {
  const as = async (u, level) => {
    dispatcharr.level = level; dispatcharr.dvr = 'manage';
    const { token } = await (await post('/session', { u, p: 'secret' })).json();
    const headers = { authorization: `Bearer ${token}` };
    return {
      titles: async () => (await (await get('/rec/series', token)).json()).map((r) => r.title),
      add: async (title) => (await post('/rec/series', { channelId: '1', title }, headers)).status,
      stop: async (title) => (await fetch(`${base}/rec/series?${new URLSearchParams({ tvg_id: 'one', title })}`, { method: 'DELETE', headers })).status,
    };
  };
  dispatcharr.rules = [{ tvg_id: 'one', title: 'Made elsewhere', channel_id: 1 }];
  const ana = await as('ana', 1), rui = await as('rui', 1), admin = await as('chefe', 10);
  assert.equal(await ana.add('News'), 200);
  assert.deepEqual(await ana.titles(), ['News']);
  assert.deepEqual(await rui.titles(), []);
  assert.equal(await rui.stop('News'), 404);
  assert.deepEqual(await admin.titles(), ['Made elsewhere', 'News']);
  // Both want it: one stopping leaves it to the other.
  assert.equal(await rui.add('News'), 200);
  assert.equal(await ana.stop('News'), 200);
  assert.deepEqual([await ana.titles(), await rui.titles()], [[], ['News']]);
  assert.equal(await rui.stop('News'), 200);
  assert.deepEqual(await admin.titles(), ['Made elsewhere']);
  dispatcharr.level = 10; dispatcharr.dvr = undefined; dispatcharr.rules = [];
});

test('a changed password stops working within minutes, but not while Dispatcharr is away', async (t) => {
  const open = async (p) => (await post('/profile', { u: 'ana', p })).status;
  assert.equal(await open('secret'), 200);
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() + 11 * 60e3 });
  dispatcharr.down = true;
  assert.equal(await open('secret'), 200);
  dispatcharr.down = false;
  dispatcharr.password = 'other';
  assert.equal(await open('secret'), 401);
  dispatcharr.password = 'secret';
});

test('serves only its extras: no pages, nothing of Dispatcharr\'s', async () => {
  for (const route of ['/', '/index.html', '/live/ana/secret/1.ts', '/api/core/version/', '/player_api.php']) assert.equal((await get(route)).status, 404, route);
});
