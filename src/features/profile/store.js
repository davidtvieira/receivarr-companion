// A viewer's saved profile: one JSON file per user in DATA_DIR/profiles, shaped { schema, rev, updated, data }.
// Only what is about the viewer is kept, the same on every app: favourites, look, language, rewind step, what they
// watched and searched for. What depends on the device (buffer, decoder, local rewind, PIN…) stays on it.
// Versioning: SCHEMA is the file format (raise it and add a step to migrate() when the shape changes);
// rev counts the saves (+1 each), updated is the last save time.
const fs = require('fs');
const path = require('path');
const { config } = require('../../config');

const DIR = path.join(config.dataDir, 'profiles');
const SCHEMA = 3;
const MAX = { recents: 12, searches: 8 };   // these two are histories: newest first, no repeats

const oneOf = (...all) => (v) => (all.includes(v) ? v : undefined);
const bool = (v) => (typeof v === 'boolean' ? v : undefined);
const list = (v) => (Array.isArray(v) ? v.filter((x) => ['string', 'number'].includes(typeof x)).map((x) => String(x).slice(0, 200)) : undefined);
/** Newest first, each once (searches whatever their capitals), no longer than the apps show. */
const history = (k) => (v) => {
  const seen = new Set();
  return list(v)?.filter((x) => { const id = k === 'searches' ? x.toLowerCase() : x; return x && !seen.has(id) && seen.add(id); }).slice(0, MAX[k]);
};
/** What is kept, and how each value must look: anything else is ignored. */
const KEYS = {
  favs: list,
  favCats: list,
  theme: oneOf('system', 'dark', 'light'),
  accent: oneOf('green', 'blue', 'purple', 'orange', 'mono'),
  lang: oneOf('auto', 'en', 'pt'),
  rewindStep: (v) => (Number.isInteger(v) && v > 0 && v <= 3600 ? v : undefined),   // seconds
  stretch: bool,
  recents: history('recents'),
  searches: history('searches'),
  // The programme last watched: { id: channel, start }; {} when the history was cleared.
  lastWatched: (v) => (!v || typeof v !== 'object' ? undefined : v.id == null ? {} : { id: String(v.id).slice(0, 200), ...(Number.isFinite(v.start) && { start: v.start }) }),
};

const file = (u) => path.join(DIR, encodeURIComponent(u).replace(/\./g, '%2E') + '.json');

/** Older files are brought up to SCHEMA here, one step per version. */
function migrate(f) {
  if (!f || typeof f !== 'object') return { schema: SCHEMA, rev: 0, updated: null, data: {} };
  if (!f.schema) f = { schema: 1, rev: 1, updated: null, data: f };   // before versioning: the bare key map
  if (f.schema < 2) {   // 2: only favs and favCats (the rest became per app)
    f = { ...f, schema: 2, data: Object.fromEntries(Object.entries(f.data || {}).filter(([k]) => ['favs', 'favCats'].includes(k))) };
  }
  if (f.schema < 3) f = { ...f, schema: 3 };   // 3: more keys, the old ones as they were
  return f;
}

const load = (u) => { try { return migrate(JSON.parse(fs.readFileSync(file(u), 'utf8'))); } catch { return migrate(null); } };

/**
 * Merges `set` into the viewer's profile (null deletes a key) and puts what is in `add` first in a history, so two devices
 * don't lose each other's. Keys and values that don't fit KEYS are ignored. Returns what is kept.
 */
function update(u, set, add) {
  const f = load(u);
  const next = {};
  for (const [k, clean] of Object.entries(KEYS)) {
    if (set && typeof set === 'object' && k in set) next[k] = set[k] === null ? null : clean(set[k]);
    if (add && typeof add === 'object' && k in add && k in MAX && list(add[k])) next[k] = clean([...list(add[k]), ...(next[k] || f.data[k] || [])]);
    if (next[k] === undefined) delete next[k];
  }
  if (!Object.keys(next).length) return f.data;
  for (const [k, v] of Object.entries(next)) { if (v === null) delete f.data[k]; else f.data[k] = v; }
  f.schema = SCHEMA; f.rev += 1; f.updated = new Date().toISOString();
  fs.mkdirSync(DIR, { recursive: true });
  const name = file(u);
  fs.writeFileSync(name + '.tmp', JSON.stringify(f));
  fs.renameSync(name + '.tmp', name);
  return f.data;
}

module.exports = { load, update };
