// Is this a real Xtream login? Asked of Dispatcharr's player_api.php, which works for every account (streamers too); a
// good check holds for 10 min, so a changed password soon stops working; while Dispatcharr doesn't answer, for 12 h.
const crypto = require('crypto');
const { config } = require('../config');

const OK_MS = 10 * 60e3, DOWN_MS = 12 * 3600e3;
const ok = new Map();   // sha256(u, p) -> when it was last found right

async function validLogin(u, p) {
  if (typeof u !== 'string' || typeof p !== 'string' || !u) return false;
  const h = crypto.createHash('sha256').update(u + '\0' + p).digest('hex');
  const age = Date.now() - (ok.get(h) || 0);
  if (age < OK_MS) return true;
  try {
    const r = await fetch(`${config.dispatcharr.url.origin}/player_api.php?username=${encodeURIComponent(u)}&password=${encodeURIComponent(p)}`, { signal: AbortSignal.timeout(8000) });
    if (r.status >= 500 || r.status === 429) return age < DOWN_MS;
    const j = r.ok ? await r.json() : null;
    if (+j?.user_info?.auth === 1) { ok.set(h, Date.now()); return true; }
  } catch { return age < DOWN_MS; }   // unreachable: what it last said
  ok.delete(h);
  return false;
}

module.exports = { validLogin };
