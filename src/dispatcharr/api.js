// Dispatcharr's REST API (/api/...) as a signed-in viewer, so Dispatcharr itself decides what each person may see and do.
const { config } = require('../config');
const { login } = require('./auth');

const origin = config.dispatcharr.url.origin;

/** One API call as `user` ({ u, p }): GET unless opts.method; opts.body is sent as JSON. The parsed JSON (true for an
 *  empty answer such as a DELETE), or null when it fails or is not allowed. */
async function api(user, path, opts = {}) {
  try {
    let token = await login(user.u, user.p);
    if (!token) return null;
    const go = () => fetch(origin + path, {
      method: opts.method || 'GET', signal: AbortSignal.timeout(8000),
      headers: { authorization: 'Bearer ' + token, ...(opts.body ? { 'content-type': 'application/json' } : {}) },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
    let r = await go();
    if (r.status === 401 && (token = await login(user.u, user.p, true))) r = await go();
    if (!r.ok) {
      if (r.status !== 403) console.warn(`Dispatcharr API ${opts.method || 'GET'} ${path} as ${user.u} answered ${r.status}`);
      return null;
    }
    const text = await r.text();
    return text ? JSON.parse(text) : true;
  } catch (e) {
    console.warn(`Dispatcharr API ${path}: ${e.message}`);
    return null;
  }
}

/** The rows of a list answer, whether or not Dispatcharr pages it. */
const rows = (data) => (Array.isArray(data) ? data : data?.results || []);

module.exports = { api, rows };
