// What an address from a guide may reach.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const dns = require('node:dns');
const http = require('node:http');
const { get, isPrivate } = require('../src/http/outside');

test('knows the addresses of a home, of this machine and of Tailscale', () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '192.168.1.1', '172.20.0.1', '169.254.169.254', '100.64.0.1', '100.127.9.9', '0.0.0.0', '::1', '::', 'fd00::1', 'fe80::1', '::ffff:192.168.1.1', '64:ff9b::c0a8:101', 'not an address']) assert.equal(isPrivate(ip), true, ip);
  for (const ip of ['1.1.1.1', '172.32.0.1', '100.128.0.1', '2606:4700:4700::1111']) assert.equal(isPrivate(ip), false, ip);
});

test('a public name that leads home is refused, whatever it is called; an address from the settings is not', async (t) => {
  const server = http.createServer((req, res) => res.end('HOME'));
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  t.after(() => { server.closeAllConnections(); server.close(); });
  t.mock.method(dns, 'lookup', (name, options, done) => done(null, [{ address: '127.0.0.1', family: 4 }]));
  const { port } = server.address();
  for (const host of ['pics.example.com', '127.0.0.1', '2130706433', '[::ffff:7f00:1]']) await assert.rejects(get(`http://${host}:${port}/`), { code: 'EPRIVATE' }, host);
  const r = await get(`http://127.0.0.1:${port}/`, { trusted: true });
  assert.equal(r.status, 200);
  r.body.destroy();
});
