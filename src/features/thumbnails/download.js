// One picture from the web.
const { config } = require('../../config');

const LARGEST = 5e6, TIMEOUT_MS = 15000;
// No SVG: it can carry scripts.
const TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'];
const PRIVATE = /^(localhost|127\.|0\.|10\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[|[^.]+$)|\.(local|lan|home|internal)$/i;
const AGENT = 'Mozilla/5.0';

const own = (u) => u.host === config.dispatcharr.url.host;

/** May this server ask that address? The guide is somebody else's text: it must not reach into the home network. */
function allowed(url) {
  if (!URL.canParse(url)) return false;
  const u = new URL(url);
  return /^https?:$/.test(u.protocol) && (own(u) || !PRIVATE.test(u.hostname));
}

/** { type, body }, or null when what is there is no picture (or may not be asked). Throws when nobody answers. */
async function download(url) {
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  let at = url;
  for (let hops = 0; hops < 4; hops++) {
    if (!allowed(at)) return null;
    const res = await fetch(at, { headers: { 'user-agent': AGENT, accept: TYPES.join(', ') }, redirect: 'manual', signal });
    const next = res.status >= 300 && res.status < 400 && res.headers.get('location');
    if (next) {
      await res.body?.cancel();
      if (!URL.canParse(next, at)) return null;
      at = new URL(next, at).href;
      continue;
    }
    const type = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (res.status !== 200 || !TYPES.includes(type)) { await res.body?.cancel(); return null; }
    const parts = [];
    let size = 0;
    for await (const part of res.body) { size += part.length; if (size > LARGEST) return null; parts.push(part); }
    return size ? { type, body: Buffer.concat(parts) } : null;
  }
  return null;
}

module.exports = { allowed, download };
