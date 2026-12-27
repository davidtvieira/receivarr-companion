// A small router: a table of [method, path, handler]. A path may have :names (`/rec/:id/stop`); the handler gets
// (req, res, { url, params }). Routes are tried in order, so a fixed path goes before a :name one. HEAD is answered by GET.
const { json } = require('./respond');

const compile = (path) => new RegExp('^' + path.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '/?$');

function createRouter(routes) {
  const table = routes.map(([method, path, handler]) => ({ method, pattern: compile(path), handler }));
  return (req, res) => {
    if (!URL.canParse(req.url, 'http://x')) return json(res, 400, { error: 'Bad address' });
    const url = new URL(req.url, 'http://x');
    for (const route of table) {
      if (route.method !== req.method && !(route.method === 'GET' && req.method === 'HEAD')) continue;
      const hit = route.pattern.exec(url.pathname);
      if (!hit) continue;
      // A handler that fails answers 500, rather than taking the server down.
      return (async () => route.handler(req, res, { url, params: hit.groups || {} }))().catch((e) => {
        console.error(`${req.method} ${url.pathname}: ${e.stack || e}`);
        if (!res.headersSent) json(res, 500, { error: 'Something went wrong' });
        else res.end();
      });
    }
    return json(res, 404, { error: 'Not found' });
  };
}

module.exports = { createRouter };
