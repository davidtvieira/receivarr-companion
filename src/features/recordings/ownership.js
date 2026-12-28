// Who sees which recording: admins see every recording; anyone else only the ones they started here
// (custom_properties.started_by). Dispatcharr itself also hides recordings on channels a viewer can't watch.
const { api } = require('../../dispatcharr/api');
const { isAdmin } = require('../../viewers/access');

const ownedBy = (recording, user) => (recording?.custom_properties || {}).started_by === user.u;
const mayHave = (recording, user) => isAdmin(user) || ownedBy(recording, user);

const SEEN_MS = 60e3;
const seen = new Map();   // `${user}:${id}` -> when it was allowed (remembered a minute: seeking in a recording asks again and again)

/** May this viewer open recording `id`? */
async function canSee(user, id) {
  const k = `${user.u}:${id}`;
  if (Date.now() - (seen.get(k) || 0) < SEEN_MS) return true;
  const recording = await api(user, `/api/channels/recordings/${id}/`);
  if (!recording || !mayHave(recording, user)) return false;
  for (const [old, at] of seen) if (Date.now() - at >= SEEN_MS) seen.delete(old);
  seen.set(k, Date.now());
  return true;
}

/** Recording `id` is gone, and Dispatcharr may give its number to another. */
const forgetSeen = (id) => { for (const k of seen.keys()) if (k.endsWith(':' + id)) seen.delete(k); };

module.exports = { ownedBy, mayHave, canSee, forgetSeen };
