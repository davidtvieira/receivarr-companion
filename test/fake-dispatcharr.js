// Just enough of Dispatcharr to run the server against. Change the fields to set a case up.
const http = require('node:http');

function fakeDispatcharr() {
  const fake = {
    password: 'secret', level: 10, dvr: undefined, streamLimit: 0, recordings: [], rules: [], down: false, requests: [],
  };
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      const url = new URL(req.url, 'http://x');
      fake.requests.push({ method: req.method, path: url.pathname, query: url.search, body, auth: req.headers.authorization });
      const send = (code, data, type = 'application/json') => { res.writeHead(code, { 'content-type': type }); res.end(typeof data === 'string' ? data : JSON.stringify(data)); };
      const p = url.pathname;
      if (fake.down) return send(503, '');
      if (p === '/api/core/version/') return send(200, { version: '0.35.2' });
      if (p === '/player_api.php') return url.searchParams.get('password') === fake.password ? send(200, { user_info: { auth: 1 } }) : send(401, '');
      if (p === '/api/accounts/token/') return JSON.parse(body).password === fake.password ? send(200, { access: 'token', refresh: 'refresh' }) : send(401, {});
      if (p === '/api/accounts/users/me/') return send(200, { first_name: 'Ana', user_level: fake.level, stream_limit: fake.streamLimit, custom_properties: { dvr_access: fake.dvr } });
      if (p === '/api/m3u/accounts/') return send(200, [{ id: 7, name: 'Secret Provider', profiles: [{ exp_date: '2027-06-01T00:00:00Z', max_streams: 2 }] }]);
      if (p === '/api/channels/channels/') return send(200, [{ id: 1, streams: [{ m3u_account: 7 }] }]);
      if (p === '/api/channels/series-rules/') {
        const q = url.searchParams;
        if (req.method === 'POST') fake.rules.push(JSON.parse(body));
        if (req.method === 'DELETE') fake.rules = fake.rules.filter((r) => r.tvg_id !== q.get('tvg_id') || r.title !== q.get('title'));
        return send(200, { rules: fake.rules });
      }
      if (p === '/api/channels/recordings/') return req.method === 'GET' ? send(200, fake.recordings) : send(200, { id: 9, channel: 1, ...JSON.parse(body) });
      if (/^\/api\/channels\/channels\/\d+\/$/.test(p)) return send(200, { id: 1, epg_data_id: 5 });
      if (p === '/api/epg/epgdata/5/') return send(200, { tvg_id: 'one' });
      const one = /^\/api\/channels\/recordings\/(\d+)\/$/.exec(p);
      if (one) return send(200, fake.recordings.find((r) => r.id === +one[1]) || {});
      if (p.startsWith('/live/')) return send(200, 'TS', 'video/mp2t');
      send(404, { detail: 'not found' });
    });
  });
  fake.start = () => new Promise((ok) => server.listen(0, '127.0.0.1', () => ok(`http://127.0.0.1:${server.address().port}`)));
  fake.stop = () => { server.closeAllConnections(); server.close(); };
  return fake;
}

module.exports = { fakeDispatcharr };
