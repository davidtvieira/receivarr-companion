// POST /session {u, p}: an app hands over the viewer's Xtream login. The server signs in to Dispatcharr's web API with it
// (the same name and password) and answers what this person may use:
//   { token, level: 0 streamer | 1 standard | 10 admin, dvr: 'none' | 'view' | 'manage', account }
// or { token: null } (no web login; `retry` when Dispatcharr is rate-limiting logins). The token then identifies the
// viewer on the other routes.
const { api } = require('../dispatcharr/api');
const { login, throttled } = require('../dispatcharr/auth');
const { validLogin } = require('../dispatcharr/xtream');
const { json, readBody } = require('../http/respond');
const { accountOf } = require('../viewers/account');
const { dvrOf } = require('../viewers/access');
const sessions = require('../viewers/sessions');

async function start(req, res) {
  const { u, p } = await readBody(req);
  // The XC password is what signs in: a login still open here must not outlive it.
  if (!u || !p || !(await validLogin(u, p))) return json(res, 200, { token: null, retry: throttled() });
  if (!(await login(u, p))) return json(res, 200, { token: null, retry: throttled() });
  const me = await api({ u, p }, '/api/accounts/users/me/');
  if (!me) return json(res, 200, { token: null });
  const level = +me.user_level || 0;
  const dvr = dvrOf(me);
  const token = sessions.open({ u, p, level, dvr, streamLimit: +me.stream_limit || 0 });
  return json(res, 200, { token, level, dvr, account: await accountOf({ u, p }, me) });
}

module.exports = { routes: [['POST', '/session', start]] };
