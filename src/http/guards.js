// Wrappers for handlers: who may reach them. A guarded handler gets the viewer as ctx.user.
const sessions = require('../viewers/sessions');
const { json } = require('./respond');

/** Only for a signed-in viewer. */
const viewer = (handler) => (req, res, ctx) => {
  const user = sessions.find(req);
  return user ? handler(req, res, { ...ctx, user }) : json(res, 401, { error: 'Not signed in' });
};

module.exports = { viewer };
