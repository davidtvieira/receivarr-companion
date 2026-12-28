// The viewers' guides, read for the addresses of their pictures. Each is asked of Dispatcharr as the viewer, when an app
// of theirs says hello, when they ask, and when Dispatcharr has updated its own (on the schedule set there). Logins are in
// memory only, and forgotten when nobody uses them.
const { StringDecoder } = require('string_decoder');
const { api, rows } = require('../../dispatcharr/api');
const { signedIn } = require('../../dispatcharr/auth');
const { config } = require('../../config');

const GUIDE_MS = config.thumbnails.refreshMs, ASKED_MS = 60e3, AGAIN_MS = 10 * 60e3, FORGET_MS = 48 * 3600e3, DAY = 24 * 3600e3;
const LARGEST = 1e6, WHOLE = 1e9;   // characters of one programme, bytes of a guide: more is no guide
const viewers = new Map();   // name -> { p, at: when the guide was read, seen, version: Dispatcharr's guide then,
                            // wait: after a failure, not before }

const time = (t) => {
  const m = /^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)\s*(?:([+-])(\d\d)(\d\d))?/.exec(t || '');
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) - (m[7] ? (m[7] === '-' ? -1 : 1) * (+m[8] * 60 + +m[9]) * 60000 : 0) : NaN;
};
const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const plain = (s) => s.replace(/&(?:#x([\da-f]{1,5})|#(\d{1,6})|(amp|lt|gt|quot|apos));/gi, (_, hex, dec, name) => (name ? NAMED[name.toLowerCase()] : String.fromCodePoint(hex ? parseInt(hex, 16) : +dec)));

/** One <programme>'s picture to note(url, start, end), when it has one. */
function programme(xml, note) {
  const src = /<icon\s[^>]*?src=(?:"([^"]*)"|'([^']*)')/.exec(xml);
  if (!src) return;
  const head = xml.slice(0, xml.indexOf('>'));
  const s = time(/\bstart=["']([^"']*)/.exec(head)?.[1]), e = time(/\bstop=["']([^"']*)/.exec(head)?.[1]);
  if (e > s) note(plain(src[1] ?? src[2]).trim(), s, e);
}

/** Reads one viewer's guide in pieces (it can be many MB). */
async function read(u, p, note) {
  const q = `username=${encodeURIComponent(u)}&password=${encodeURIComponent(p)}`;
  const r = await fetch(`${config.dispatcharr.url.origin}/xmltv.php?${q}`, { signal: AbortSignal.timeout(120000) });
  if (r.status === 401 || r.status === 403) { await r.body?.cancel(); viewers.delete(u); return; }
  if (!r.ok) throw new Error(`the guide answered ${r.status}`);
  const text = new StringDecoder('utf8');
  let rest = '', size = 0;
  for await (const part of r.body) {
    size += part.length;
    rest += text.write(Buffer.from(part));
    let from = 0;
    for (let to; (to = rest.indexOf('</programme>', from)) >= 0; from = to + 12) {
      const start = rest.indexOf('<programme', from);
      if (start >= 0 && start < to) programme(rest.slice(start, to), note);
    }
    // What comes before a programme (the channels, at the top) isn't needed; '<programme' itself may be cut in two.
    const next = rest.indexOf('<programme', from);
    rest = next >= 0 ? rest.slice(next) : rest.slice(Math.max(from, rest.length - 10));
    if (rest.length > LARGEST || size > WHOLE) throw new Error('the guide is too large');
  }
}

/** An app of this viewer's (whose login is right) said hello. `again`: its guide is read now, unless it was a minute ago.
 *  True when nobody has read their guide yet. */
function seen(u, p, again) {
  const v = viewers.get(u);
  if (v?.p === p) {
    v.seen = Date.now();
    if (again && Date.now() - v.at > ASKED_MS) { v.at = 0; v.wait = 0; }
  } else viewers.set(u, { p, at: 0, seen: Date.now() });
  return !viewers.get(u).at;
}

/** When Dispatcharr last updated its guides, as one text; null when it doesn't say, 'busy' while it is updating one. Only
 *  asked with a login that is already open: with a refused password it would be trying again and again. */
async function versionOf(u, p) {
  if (!signedIn(u, p)) return null;
  const list = rows(await api({ u, p }, '/api/epg/sources/')).filter((s) => s.is_active !== false && s.updated_at);
  if (list.some((s) => s.status === 'fetching' || s.status === 'parsing')) return 'busy';
  return list.map((s) => `${s.id} ${s.updated_at}`).sort().join('|') || null;
}

/** Reads the guides that are due, one after another. True when there was one. */
async function readDue(note) {
  let any = false;
  for (const [u, v] of [...viewers]) {
    if (Date.now() - v.seen > FORGET_MS) { viewers.delete(u); continue; }
    const now = await versionOf(u, v.p), age = Date.now() - v.at;
    if (!v.at) {
      if (Date.now() < (v.wait || 0)) continue;
    } else if (now && v.version) {
      // Once a day even when it is the same: channels may have been given another guide.
      if (now === 'busy' || (now === v.version && age < DAY)) continue;
    } else if (age < GUIDE_MS) {
      v.version = now || v.version;
      continue;
    }
    v.at = Date.now();
    v.version = now;
    any = true;
    // Not the address in the message: it holds the password.
    await read(u, v.p, note).catch((e) => { v.at = 0; v.wait = Date.now() + AGAIN_MS; console.warn(`Thumbnails: the guide could not be read (${e.name})`); });
  }
  return any;
}

module.exports = { seen, readDue };
