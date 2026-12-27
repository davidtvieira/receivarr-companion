// Signed-in viewers. A session holds the viewer's Xtream login (to sign in to Dispatcharr as them) and what Dispatcharr
// says they may do. In memory for 12 h: a restart ends them and the apps simply sign in again. The password is looked at again
// while a session is used, so one that was changed ends it.
const crypto = require('crypto');
const { validLogin } = require('../dispatcharr/xtream');

const SESSION_MS = 12 * 3600e3, CHECK_MS = 10 * 60e3;
const sessions = new Map();   // token -> { u, p, level, dvr, streamLimit, exp, checked }

/** Opens a session and returns its token. */
function open(viewer) {
  for (const [t, s] of sessions) if (s.exp < Date.now()) sessions.delete(t);
  const token = crypto.randomBytes(24).toString('base64url');
  sessions.set(token, { ...viewer, exp: Date.now() + SESSION_MS, checked: Date.now() });
  return token;
}

/** The session behind a request ("Authorization: Bearer <token>", or ?t=<token>), or null. */
function find(req) {
  const t = (req.headers.authorization || '').replace(/^Bearer /, '') || new URL(req.url, 'http://x').searchParams.get('t') || '';
  const s = sessions.get(t);
  if (!s) return null;
  if (s.exp < Date.now()) { sessions.delete(t); return null; }
  if (Date.now() - s.checked > CHECK_MS) {   // behind the request, which doesn't wait for it
    s.checked = Date.now();
    validLogin(s.u, s.p).then((good) => { if (!good) sessions.delete(t); });
  }
  return s;
}

module.exports = { open, find };
