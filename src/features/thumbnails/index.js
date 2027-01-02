// GET /thumbnail?u=<address>: a programme's picture, kept here. Only addresses a viewer's guide names are answered (404
// for any other), so this is no way to the rest of the web. No sign-in: an <img> can't send one.
//
// POST /refresh {u, p}: "Refresh now" in an app's settings. The viewer's guide is read again and what is missing is
// downloaded, behind the answer (202, or 401).
const { checkLogin } = require('../../dispatcharr/xtream');
const { addressOf } = require('../../http/address');
const { TOO_MANY } = require('../../http/attempts');
const { json, readBody } = require('../../http/respond');
const store = require('./store');

async function thumbnail(req, res, { url }) {
  const picture = await store.find(url.searchParams.get('u') || '');
  if (!picture) return json(res, 404, { error: 'No picture' });
  res.writeHead(200, {
    'content-type': picture.type, 'content-length': picture.body.length, 'cache-control': 'public, max-age=86400',
    'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'",
  });
  return res.end(req.method === 'HEAD' ? undefined : picture.body);
}

async function refresh(req, res) {
  const { u, p } = await readBody(req, 1e4);
  const right = await checkLogin(u, p, addressOf(req));
  if (right === 'held') return json(res, 429, { error: TOO_MANY });
  if (right !== 'good') return json(res, 401, { error: 'login' });
  store.hello(u, p, true);
  return json(res, 202, {});
}

module.exports = { routes: [['GET', '/thumbnail', thumbnail], ['POST', '/refresh', refresh]] };
