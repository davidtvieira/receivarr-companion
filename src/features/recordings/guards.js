// Who may reach a recordings route, by Dispatcharr's own rules: streamers have no access, standard users view (and change
// recordings only with DVR "manage"), admins manage. Handlers get the viewer as ctx.user.
const { viewer } = require('../../http/guards');
const { json } = require('../../http/respond');
const { canSee } = require('./ownership');

/** A viewer whose account has recordings at all. */
const withDvr = (handler) => viewer((req, res, ctx) => (
  ctx.user.dvr === 'none' ? json(res, 403, { error: 'Your account has no access to recordings' }) : handler(req, res, ctx)
));

/** Only with DVR "manage"; `message` says what they may not do. */
const managing = (message, handler) => (req, res, ctx) => (
  ctx.user.dvr === 'manage' ? handler(req, res, ctx) : json(res, 403, { error: message })
);

/** Only a recording this viewer may see (:id); someone else's is as if it weren't there. */
const ownRecording = (handler) => async (req, res, ctx) => {
  const id = ctx.params.id;
  if (!/^\d+$/.test(id) || !(await canSee(ctx.user, id))) return json(res, 404, { error: 'Not found' });
  return handler(req, res, ctx);
};

/** Apps up to 0.1.2 open the file with their token in the address (?t=). Only there, and only until they are gone. */
const fromOldApps = (handler) => (req, res, ctx) => {
  const t = ctx.url.searchParams.get('t');
  if (t && !req.headers.authorization) req.headers.authorization = 'Bearer ' + t;
  return handler(req, res, ctx);
};

const NOT_MAKING = 'Your account can watch recordings but not make them';

module.exports = { withDvr, managing, ownRecording, fromOldApps, NOT_MAKING };
