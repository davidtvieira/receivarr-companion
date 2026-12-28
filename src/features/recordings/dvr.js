// Dispatcharr's recordings as the signed-in viewer: the list, scheduling, stop and delete.
const { api, rows } = require('../../dispatcharr/api');
const { json, readBody } = require('../../http/respond');
const { overLimit, inTurn } = require('./limits');
const { mayHave, forgetSeen } = require('./ownership');
const { shape } = require('./shape');
const { storage, forget, fullMessage } = require('./storage');

/** Answers {ok} when Dispatcharr accepted the change, else 502 saying `failed`. */
const done = (res, result, failed) => (result ? json(res, 200, { ok: true }) : json(res, 502, { error: failed }));

async function list(req, res, { user }) {
  const all = await api(user, '/api/channels/recordings/');
  if (!all) return json(res, 502, { error: 'The server did not answer' });
  return json(res, 200, rows(all).filter((r) => mayHave(r, user)).map((r) => shape(r, user)).sort((a, b) => b.start - a.start));
}

const storageInfo = async (req, res) => json(res, 200, await storage());

/** POST {channelId, start, end, from?, title, description}: `from` records only from that time (e.g. the second hour);
 *  the programme keeps its own times in custom_properties. */
async function schedule(req, res, { user }) {
  const full = await fullMessage();
  if (full) return json(res, 507, { error: full });
  const b = await readBody(req);
  const start = +b.start, end = +b.end;
  if (!/^\d+$/.test(String(b.channelId)) || !(end > start) || end < Date.now()) {
    console.warn(`REC schedule refused: ${JSON.stringify({ channelId: b.channelId, start: b.start, end: b.end, from: b.from })}`);
    return json(res, 400, { error: 'Bad programme' });
  }
  const from = +b.from > start && +b.from < end ? +b.from : start;
  // One after another: two asked for at once would both find the last place free.
  const { over, made } = await inTurn(user, async () => {
    const no = await overLimit(user, from, end);
    return no ? { over: no } : { made: await book(user, b, { start, end, from }) };
  });
  if (over) return json(res, over.status, over.body);
  return made ? json(res, 200, shape(made, user)) : json(res, 502, { error: 'The server refused the recording' });
}

function book(user, b, { start, end, from }) {
  const iso = (t) => new Date(t).toISOString();
  return api(user, '/api/channels/recordings/', { method: 'POST', body: {
    channel: +b.channelId, start_time: iso(from), end_time: iso(end),
    custom_properties: { started_by: user.u, program: { title: String(b.title || '').slice(0, 300), description: String(b.description || '').slice(0, 4000), start_time: iso(start), end_time: iso(end) } },
  } });
}

async function stop(req, res, { user, params }) {
  return done(res, await api(user, `/api/channels/recordings/${params.id}/stop/`, { method: 'POST', body: {} }), 'Could not stop it');
}

async function remove(req, res, { user, params }) {
  const result = await api(user, `/api/channels/recordings/${params.id}/`, { method: 'DELETE' });
  forget();
  if (result) forgetSeen(params.id);
  return done(res, result, 'Could not delete it');
}

module.exports = { list, storageInfo, schedule, stop, remove, done };
