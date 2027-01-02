// POST /profile {u, p, set?, add?}: the viewer's saved profile, the same on every device they sign in on. The Xtream login is
// checked against Dispatcharr first (so every account works, streamers too). `set` merges those keys in; `add` puts
// channels or searches first in their history.
// Answers { profile }, 401, or 429 after too many wrong passwords.
const { checkLogin } = require('../../dispatcharr/xtream');
const { addressOf } = require('../../http/address');
const { TOO_MANY } = require('../../http/attempts');
const { json, readBody } = require('../../http/respond');
const thumbnails = require('../thumbnails/store');
const store = require('./store');

async function profile(req, res) {
  const { u, p, set, add } = await readBody(req, 1e6);
  const right = await checkLogin(u, p, addressOf(req));
  if (right === 'held') return json(res, 429, { error: TOO_MANY });
  if (right !== 'good') return json(res, 401, { error: 'login' });
  thumbnails.hello(u, p);
  return json(res, 200, { profile: store.update(u, set, add) });
}

module.exports = { routes: [['POST', '/profile', profile]] };
