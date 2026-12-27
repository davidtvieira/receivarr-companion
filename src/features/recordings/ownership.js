// Who sees which recording: admins see every recording; anyone else only the ones they started here
// (custom_properties.started_by). Dispatcharr itself also hides recordings on channels a viewer can't watch.
const { api } = require('../../dispatcharr/api');
const { isAdmin } = require('../../viewers/access');

const ownedBy = (recording, user) => (recording?.custom_properties || {}).started_by === user.u;
const mayHave = (recording, user) => isAdmin(user) || ownedBy(recording, user);

const seen = new Map();   // `${user}:${id}` -> when it was allowed (remembered 10 min)

/** May this viewer open recording `id`? */
async function canSee(user, id) {
  const k = `${user.u}:${id}`;
  if (Date.now() - (seen.get(k) || 0) < 600e3) return true;
  const recording = await api(user, `/api/channels/recordings/${id}/`);
  if (!recording || !mayHave(recording, user)) return false;
  seen.set(k, Date.now());
  return true;
}

module.exports = { ownedBy, mayHave, canSee };
