// Asking the rest of the web for something whose address somebody else wrote (a guide): never the home network. The name is
// looked up and the address behind it is checked as the connection is made, so a public name that leads home doesn't help.
const dns = require('dns');
const http = require('http');
const https = require('https');
const net = require('net');

const home = new net.BlockList();
for (const [address, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 4], ['240.0.0.0', 4]]) home.addSubnet(address, bits, 'ipv4');
// 64:ff9b:: and 2002:: carry an IPv4 address inside, which could be any of the above.
for (const [address, bits] of [['::', 127], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8], ['64:ff9b::', 96], ['64:ff9b:1::', 48], ['2002::', 16]]) home.addSubnet(address, bits, 'ipv6');

/** Is this IP address one of the home network, this machine or a private network such as Tailscale's? */
const isPrivate = (ip) => !net.isIP(ip) || home.check(ip, net.isIPv6(ip) ? 'ipv6' : 'ipv4');

const refusal = () => Object.assign(new Error('The address is on a private network'), { code: 'EPRIVATE' });

function lookup(name, options, done) {
  dns.lookup(name, { ...options, all: true }, (err, found) => {
    if (err) return done(err);
    if (!found.length || found.some((a) => isPrivate(a.address))) return done(refusal());
    return options.all ? done(null, found) : done(null, found[0].address, found[0].family);
  });
}

/** GET `url`: { status, headers, body }, `body` a stream, redirects left to the caller. Fails with EPRIVATE when it leads to a
 *  private network, unless `trusted` (an address from this server's own settings). */
function get(url, { headers, signal, trusted = false } = {}) {
  return new Promise((ok, fail) => {
    const u = new URL(url), literal = u.hostname.replace(/^\[|\]$/g, '');
    if (!trusted && net.isIP(literal) && isPrivate(literal)) return fail(refusal());
    const req = (u.protocol === 'https:' ? https : http).get(u, { headers, signal, agent: false, ...(trusted ? {} : { lookup }) },
      (res) => ok({ status: res.statusCode, headers: res.headers, body: res }));
    return req.on('error', fail);
  });
}

module.exports = { get, isPrivate };
