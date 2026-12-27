// What a viewer may do, by Dispatcharr's own rules.

/** Admins manage, streamers get nothing, standard users get their dvr_access setting (view when not set)
 *  (Dispatcharr's apps/channels/dvr_access.py). 'none' | 'view' | 'manage'. */
function dvrOf(me) {
  const level = +me.user_level || 0;
  if (level >= 10 || me.is_superuser) return 'manage';
  if (level < 1) return 'none';
  const v = me.custom_properties?.dvr_access;
  return ['none', 'view', 'manage'].includes(v) ? v : 'view';
}

const isAdmin = (user) => user.level >= 10;

module.exports = { dvrOf, isAdmin };
