// The server describing itself: /config.json and /about.json.
const { config, clientConfig } = require('../config');
const { json } = require('../http/respond');

/** What the apps may use (nothing secret). */
function settings(req, res) {
  res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(clientConfig);
}

/** Dispatcharr's version (public on Dispatcharr too) and the one this build supports. */
async function about(req, res) {
  const v = await fetch(config.dispatcharr.url.origin + '/api/core/version/', { signal: AbortSignal.timeout(4000) }).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
  json(res, 200, { dispatcharr: v.version || '', supported: config.dispatcharr.supported });
}

module.exports = {
  routes: [
    ['GET', '/config.json', settings],
    ['GET', '/about.json', about],
  ],
};
