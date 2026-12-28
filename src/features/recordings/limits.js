// MAX_CONCURRENT_RECORDINGS: 'account' counts a viewer's own recordings against their connection limit; a number counts
// everyone's together.
const { config } = require('../../config');
const { api, rows } = require('../../dispatcharr/api');
const { ownedBy } = require('./ownership');
const { shape } = require('./shape');

/** The most this viewer may have at once: 0 = no limit. */
const personal = config.recordings.maxAtOnce === 'account';
const maxFor = (user) => (personal ? user.streamLimit : config.recordings.maxAtOnce);

/** The recordings (running or scheduled) that overlap [from, end) and count for this viewer, on Dispatcharr's list for them (an admin's is complete; a
 *  standard user's covers the channels they may watch); null when Dispatcharr doesn't answer. Series rules are left to Dispatcharr. */
async function overlapping(user, from, end) {
  const all = await api(user, '/api/channels/recordings/');
  return all && rows(all).filter((r) => !personal || ownedBy(r, user)).map((r) => shape(r))
    .filter((r) => (r.status === 'recording' || r.status === 'scheduled') && r.start < end && r.end > from);
}

/** { status, body } to refuse recording from `from` to `end` with, when it would go over the limit (or nobody can tell), or null. */
async function overLimit(user, from, end) {
  const max = maxFor(user);
  if (!max) return null;
  const busy = await overlapping(user, from, end);
  if (!busy) return { status: 502, body: { error: 'The server did not answer' } };
  if (busy.length < max) return null;
  return { status: 409, body: { max, error: max === 1
    ? `Only one recording at a time: "${busy[0].title}" is already recording then.`
    : `Only ${max} recordings at a time, and that many already overlap this programme.` } };
}

// name ('' when the limit is everyone's together) -> the last one asked for
const queues = new Map();
/** Runs `work` once what was asked for before it, and counts against the same limit, is done. */
function inTurn(user, work) {
  const key = personal ? user.u : '';
  const mine = (queues.get(key) || Promise.resolve()).then(work, work);
  queues.set(key, mine);
  const over = () => { if (queues.get(key) === mine) queues.delete(key); };
  mine.then(over, over);
  return mine;
}

module.exports = { overLimit, inTurn };
