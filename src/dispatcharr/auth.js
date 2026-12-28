// Signing in to Dispatcharr as a viewer: their Xtream name and password are also their Dispatcharr web login.
// Dispatcharr allows only 3 logins a minute from one address, and every viewer's login comes from this server, so log in
// as rarely as possible: keep each viewer's tokens, reuse the access token (valid 30 min), renew it with the refresh
// token (valid 1 day, not rate-limited), and log in again only when both are gone. Tokens live in memory only.
const { config } = require('../config');

const origin = config.dispatcharr.url.origin;
const tokens = new Map();   // user name -> { p, access, at, refresh, rat }
const ACCESS_MS = 25 * 60e3;
const REFRESH_MS = 23 * 3600e3;
let throttledUntil = 0;   // after a 429: no login attempts until then

/** Dispatcharr is rate-limiting logins. */
const throttled = () => Date.now() < throttledUntil;

/** When a "Retry-After" (seconds, or a date) says to come back; 20 s when it says nothing that can be read. */
function comeBackAt(header) {
  const seconds = header ? +header : NaN;
  const at = Number.isFinite(seconds) ? Date.now() + seconds * 1000 : Date.parse(header);
  return Number.isFinite(at) ? Math.min(at, Date.now() + 3600e3) : Date.now() + 20e3;
}

// A refused login is asked about twice a minute at most: the 3 a minute are everybody's.
const refusals = new Map();   // user name + password -> when it was refused, the last times
const lately = (key) => (refusals.get(key) || []).filter((at) => Date.now() - at < 60e3);
const skipped = new Set();    // the logins it was too soon to ask about, the last time
function tooSoon(u, p) {
  const key = u + '\0' + p, yes = lately(key).length >= 2;
  if (yes) skipped.add(key); else skipped.delete(key);
  return yes;
}
/** Was this login not asked about just now, because it was refused twice in the last minute? */
const waiting = (u, p) => skipped.has(u + '\0' + p);
function refuse(u, p) {
  for (const key of refusals.keys()) if (!lately(key).length) refusals.delete(key);
  refusals.set(u + '\0' + p, [...lately(u + '\0' + p), Date.now()]);
}

const post = (path, body) => fetch(origin + path, {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(8000),
});

// Logins asked for at once share one request: each would count against the 3 a minute.
const pending = new Map();
function freshLogin(u, p) {
  const key = u + '\0' + p;
  if (!pending.has(key)) pending.set(key, askLogin(u, p).finally(() => pending.delete(key)));
  return pending.get(key);
}

async function askLogin(u, p) {
  if (tooSoon(u, p) || throttled()) return null;
  try {
    const r = await post('/api/accounts/token/', { username: u, password: p });
    if (r.status === 429) {
      throttledUntil = comeBackAt(r.headers.get('retry-after'));
      console.warn(`Dispatcharr login rate limit hit (as ${u}); waiting`);
      return null;
    }
    if (!r.ok) { if (r.status === 401) refuse(u, p); tokens.delete(u); return null; }
    const j = await r.json();
    const now = Date.now();
    tokens.set(u, { p, access: j.access, at: now, refresh: j.refresh, rat: now });
    return j.access;
  } catch { return null; }
}

async function refreshed(t) {
  try {
    const r = await post('/api/accounts/token/refresh/', { refresh: t.refresh });
    if (!r.ok) return null;
    const j = await r.json();
    t.access = j.access;
    t.at = Date.now();
    if (j.refresh) { t.refresh = j.refresh; t.rat = Date.now(); }
    return t.access;
  } catch { return null; }
}

/** A current access token for u/p, or null when Dispatcharr refuses (no web login, other password) or is rate-limiting.
 *  `force`: the access token was just refused (401), get another one. */
async function login(u, p, force = false) {
  const t = tokens.get(u);
  if (t && t.p === p) {
    if (!force && Date.now() - t.at < ACCESS_MS) return t.access;
    if (Date.now() - t.rat < REFRESH_MS) { const access = await refreshed(t); if (access) return access; }
  }
  return freshLogin(u, p);
}

/** Signed in already, with tokens that need no new login: for what is asked behind the viewer's back. */
const signedIn = (u, p) => { const t = tokens.get(u); return !!t && t.p === p && Date.now() - t.rat < REFRESH_MS; };

/** The access token for a viewer ({ u, p }). */
const bearer = (user) => login(user.u, user.p);

module.exports = { login, bearer, throttled, signedIn, waiting, comeBackAt };
