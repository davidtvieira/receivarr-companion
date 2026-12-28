// Pictures kept on disk: the ones the guides name, from the last and the next day. Two are downloaded at a time, what is
// on now first; one whose programmes are over a day old goes.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { config } = require('../../config');
const { allowed, download } = require('./download');
const guide = require('./guide');

const DAY = 86400e3, ROUND_MS = 15 * 60e3, RETRY_MS = 30 * 60e3, SOON_MS = 5 * 60e3, AT_ONCE = 2, WAIT_MS = 15000;
const MOST = 200000, WAITING = 200;   // addresses kept in mind, requests that may wait for a guide at once
const DIR = path.join(config.dataDir, 'thumbnails'), INDEX = path.join(DIR, 'index.json');
const { enabled, maxBytes } = config.thumbnails;

/** address -> { s: first start, e: last end, and once saved: type, size } */
let known = new Map();
let total = 0;
const failed = new Map();    // address -> when it may be asked again
const running = new Map();   // address -> Promise of the picture, or null
const file = (url) => path.join(DIR, crypto.createHash('sha256').update(url).digest('hex'));

function open() {
  fs.mkdirSync(DIR, { recursive: true });
  try { known = new Map(Object.entries(JSON.parse(fs.readFileSync(INDEX, 'utf8')))); } catch { /* the first start */ }
  const kept = new Set(['index.json']);
  for (const [url, p] of known) {
    if (!p.type) continue;
    if (fs.existsSync(file(url))) { kept.add(path.basename(file(url))); total += p.size; } else { delete p.type; delete p.size; }
  }
  for (const name of fs.readdirSync(DIR)) if (!kept.has(name)) fs.rmSync(path.join(DIR, name), { force: true });
  setInterval(() => update(), ROUND_MS).unref();
}

function saveIndex() {
  fs.writeFileSync(INDEX + '.part', JSON.stringify(Object.fromEntries(known)));
  fs.renameSync(INDEX + '.part', INDEX);
}

function note(url, s, e) {
  if (!(e > Date.now() - DAY) || !allowed(url)) return;
  const p = known.get(url);
  if (p) { p.s = Math.min(p.s, s); p.e = Math.max(p.e, e); } else if (known.size < MOST) known.set(url, { s, e });
}

/** Downloads and saves one known picture; null when it can't be had (not asked again for a while) or there is no room. */
function fetchOne(url) {
  if (running.has(url)) return running.get(url);
  if (total >= maxBytes || Date.now() < (failed.get(url) || 0)) return Promise.resolve(null);
  const job = download(url).then((picture) => {
    if (!picture) { failed.set(url, Date.now() + RETRY_MS); return null; }
    const p = known.get(url);
    if (!p || total + picture.body.length > maxBytes) return picture;
    fs.writeFileSync(file(url), picture.body);
    p.type = picture.type; p.size = picture.body.length;
    total += p.size;
    return picture;
  }).catch(() => { failed.set(url, Date.now() + SOON_MS); return null; }).finally(() => running.delete(url));
  running.set(url, job);
  return job;
}

function dropOld(now) {
  for (const [url, p] of known) {
    if (p.e > now - DAY) continue;
    if (p.type) { fs.rmSync(file(url), { force: true }); total -= p.size; }
    known.delete(url);
  }
  for (const [url, at] of failed) if (now > at) failed.delete(url);
}

async function downloadMissing(now) {
  const missing = [...known].filter(([, p]) => !p.type && p.s < now + DAY).sort((a, b) => Math.abs(a[1].s - now) - Math.abs(b[1].s - now)).map(([url]) => url);
  let saved = 0;
  await Promise.all(Array.from({ length: AT_ONCE }, async () => { while (missing.length) if (await fetchOne(missing.shift())) saved += 1; }));
  if (saved) console.log(`Thumbnails: ${saved} saved, ${Math.round(total / 1e6)} MB in all`);
}

let reading = null, downloading = null;
/** Reads the guides that are due, drops what is old and downloads what is missing. Resolves when it is all done. */
async function update() {
  if (!enabled) return;
  try {
    reading ||= guide.readDue(note).finally(() => { reading = null; });
    await reading;
    const now = Date.now();
    dropOld(now);
    saveIndex();
    // One already on its way does not know the pictures just read: another goes after it.
    downloading = Promise.resolve(downloading).then(() => downloadMissing(Date.now()));
    await downloading;
    saveIndex();
  } catch (e) { console.error(`Thumbnails: ${e.message}`); }
}

let newcomer = 0, waiting = 0;   // when somebody new last said hello, and how many wait for their guide
/** A viewer's app said hello, with a login known to be right. `again`: it asked for everything to be looked at again. */
function hello(u, p, again) {
  if (!enabled) return;
  if (again) failed.clear();
  if (guide.seen(u, p, again)) newcomer = Date.now();
  update();
}

/** The picture at that address: { type, body }, or null when no guide names it or it can't be had. */
async function find(url) {
  if (!enabled) return null;
  // Just after somebody new signed in, their guide may still be on its way. No other request waits: no sign-in is asked for here.
  if (!known.has(url) && reading && Date.now() - newcomer < WAIT_MS && waiting < WAITING) {
    waiting += 1;
    await Promise.race([reading, new Promise((ok) => { setTimeout(ok, WAIT_MS).unref(); })]).finally(() => { waiting -= 1; });
  }
  const p = known.get(url);
  if (!p) return null;
  if (!p.type) return fetchOne(url);
  const body = await fs.promises.readFile(file(url)).catch(() => null);
  return body && { type: p.type, body };
}

if (enabled) open();

module.exports = { hello, find, update };
