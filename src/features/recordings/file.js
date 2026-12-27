// GET /rec/:id/file: the recording as Dispatcharr saved it, with seeking (add ?download=1 to save it).
const http = require('http');
const https = require('https');
const { config } = require('../../config');
const { bearer } = require('../../dispatcharr/auth');
const { json } = require('../../http/respond');

const KEPT = ['content-type', 'content-length', 'content-range', 'accept-ranges', 'content-disposition'];

async function file(req, res, { user, params, url }) {
  const token = await bearer(user);
  if (!token) return json(res, 502, { error: 'Sign-in to the server failed' });
  const upstream = config.dispatcharr.url;
  const headers = { authorization: 'Bearer ' + token };
  if (req.headers.range) headers.range = req.headers.range;
  const up = (upstream.protocol === 'https:' ? https : http).request(
    { host: upstream.hostname, port: upstream.port, method: req.method, path: `/api/channels/recordings/${params.id}/file/`, headers },
    (r) => {
      const h = {};
      for (const k of KEPT) if (r.headers[k]) h[k] = r.headers[k];
      if (url.searchParams.get('download')) h['content-disposition'] = (h['content-disposition'] || 'inline').replace(/^inline/, 'attachment');
      res.writeHead(r.statusCode, h);
      r.pipe(res);
    },
  );
  up.on('error', () => { if (!res.headersSent) json(res, 502, { error: 'Server unreachable' }); else res.end(); });
  res.on('close', () => up.destroy());
  up.end();
}

module.exports = { file };
