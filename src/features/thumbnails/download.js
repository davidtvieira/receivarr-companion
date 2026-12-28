// One picture from the web.
const { isIP } = require('net');
const { config } = require('../../config');
const outside = require('../../http/outside');

const LARGEST = 5e6, TIMEOUT_MS = 15000;
// No SVG: it can carry scripts.
const TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'];
const HOME = /^[^.]+$|\.(local|lan|home|internal)$/i;   // names of a home network
const AGENT = 'Mozilla/5.0';

const own = (u) => u.host === config.dispatcharr.url.host;

/** May this server ask that address, by its name? The guide is somebody else's text: it must not reach into the home network.
 *  Where the name leads is checked when it is asked (http/outside.js). */
function allowed(url) {
  if (!URL.canParse(url)) return false;
  const u = new URL(url), name = u.hostname.replace(/^\[|\]$/g, '');
  return /^https?:$/.test(u.protocol) && (own(u) || !(isIP(name) ? outside.isPrivate(name) : HOME.test(name)));
}

/** { type, body }, or null when what is there is no picture (or may not be asked). Throws when nobody answers. */
async function download(url) {
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  let at = url;
  for (let hops = 0; hops < 4; hops++) {
    if (!allowed(at)) return null;
    let res;
    try {
      res = await outside.get(at, { headers: { 'user-agent': AGENT, accept: TYPES.join(', ') }, signal, trusted: own(new URL(at)) });
    } catch (e) { if (e.code === 'EPRIVATE') return null; throw e; }
    const next = res.status >= 300 && res.status < 400 && res.headers.location;
    if (next) {
      res.body.destroy();
      if (!URL.canParse(next, at)) return null;
      at = new URL(next, at).href;
      continue;
    }
    const type = (res.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
    if (res.status !== 200 || !TYPES.includes(type)) { res.body.destroy(); return null; }
    const parts = [];
    let size = 0;
    for await (const part of res.body) { size += part.length; if (size > LARGEST) return null; parts.push(part); }
    return size ? { type, body: Buffer.concat(parts) } : null;
  }
  return null;
}

module.exports = { allowed, download };
