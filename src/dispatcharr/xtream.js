// Is this a real Xtream login? Asked of Dispatcharr's player_api.php, which works for every account (streamers too); a
// good check holds for 10 min, so a changed password soon stops working; while Dispatcharr doesn't answer, for 12 h.
const crypto = require('crypto');
const { config } = require('../config');
const { held, failed } = require('../http/attempts');

const OK_MS = 10 * 60e3, DOWN_MS = 12 * 3600e3;
const ok = new Map();   // sha256(u, p) -> when it was last found right

/** 'good', 'bad', 'unknown' (Dispatcharr doesn't answer) or 'held' (too many wrong passwords from the address `ip`, or for
 *  this name; a login that was right before is asked about all the same). */
async function checkLogin(u, p, ip = '') {
  if (typeof u !== 'string' || typeof p !== 'string' || !u) return 'bad';
  const h = crypto.createHash('sha256').update(u + '\0' + p).digest('hex');
  const age = Date.now() - (ok.get(h) || 0);
  if (age < OK_MS) return 'good';
  if (!ok.has(h) && held(ip, u)) return 'held';
  const away = age < DOWN_MS ? 'good' : 'unknown';   // no answer: what it last said
  try {
    const r = await fetch(`${config.dispatcharr.url.origin}/player_api.php?username=${encodeURIComponent(u)}&password=${encodeURIComponent(p)}`, { signal: AbortSignal.timeout(8000) });
    if (r.status >= 500 || r.status === 429) return away;
    const j = r.ok ? await r.json() : null;
    if (+j?.user_info?.auth === 1) { ok.set(h, Date.now()); return 'good'; }
  } catch { return away; }
  ok.delete(h);
  failed(ip, u);
  return 'bad';
}
const validLogin = async (u, p, ip) => (await checkLogin(u, p, ip)) === 'good';

module.exports = { checkLogin, validLogin };
