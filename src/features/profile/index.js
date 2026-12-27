// POST /profile {u, p, set?, add?}: the viewer's saved profile, the same on every device they sign in on. The Xtream login is
// checked against Dispatcharr first (so every account works, streamers too). `set` merges those keys in; `add` puts
// channels or searches first in their history.
// Answers { profile } or 401.
const { validLogin } = require('../../dispatcharr/xtream');
const { json, readBody } = require('../../http/respond');
const thumbnails = require('../thumbnails/store');
const store = require('./store');

async function profile(req, res) {
  const { u, p, set, add } = await readBody(req, 1e6);
  if (!(await validLogin(u, p))) return json(res, 401, { error: 'login' });
  thumbnails.hello(u, p);
  return json(res, 200, { profile: store.update(u, set, add) });
}

module.exports = { routes: [['POST', '/profile', profile]] };
