// Which address a request comes from. Behind a proxy every connection is the proxy's, and who it was made for is in
// X-Forwarded-For, which anybody can write: it counts only from this machine and from TRUSTED_PROXIES.
const net = require('net');
const { config } = require('../config');

const kind = (ip) => (net.isIPv6(ip) ? 'ipv6' : 'ipv4');
const trusted = new net.BlockList();
for (const entry of ['127.0.0.0/8', '::1', ...config.server.trustedProxies]) {
  const [address, bits] = entry.split('/');
  try {
    if (bits === undefined) trusted.addAddress(address, kind(address));
    else if (/^\d+$/.test(bits)) trusted.addSubnet(address, +bits, kind(address));
    else throw new Error('not a range');
  } catch { console.warn(`TRUSTED_PROXIES: "${entry}" is not an address or a range, and is left out`); }
}

const plain = (ip) => String(ip || '').trim().replace(/^::ffff:(?=\d+\.)/i, '');

/** The address of whoever sent `req`: read from the nearest proxy back, as far as they can be trusted. */
function addressOf(req) {
  let at = plain(req.socket.remoteAddress);
  const said = String(req.headers['x-forwarded-for'] || '').split(',').map(plain);
  while (said.length && net.isIP(at) && trusted.check(at, kind(at)) && net.isIP(said[said.length - 1])) at = said.pop();
  return at;
}

/** What an address counts as: an IPv6 connection can pick any of a /64, so those are one. */
function networkOf(ip) {
  if (!net.isIPv6(ip)) return ip;
  const [head, tail] = ip.split('%')[0].split('::').map((half) => half.split(':').filter(Boolean));
  const groups = tail ? [...head, ...Array(Math.max(0, 8 - head.length - tail.length)).fill('0'), ...tail] : head;
  return groups.slice(0, 4).map((g) => parseInt(g, 16).toString(16)).join(':') + '::/64';
}

module.exports = { addressOf, networkOf };
