// What the account page shows about a viewer, read from their own Dispatcharr user. Nothing secret: no password, no API key.
const { api, rows } = require('../dispatcharr/api');

/** The IPTV subscriptions behind this viewer's own channels, and when each runs out (exp_date on each active M3U account
 *  profile, from the provider's own answer). Dispatcharr scopes the channel list to the viewer's channel profiles, so
 *  asking as them with include_streams gives the providers their channels play from. Only a number (Provider 1, 2…, by
 *  expiry), the expiry and the stream count leave here, never provider names, logins or stream URLs.
 *  null when not allowed (streamers). */
async function providersOf(user) {
  const [accounts, channels] = await Promise.all([api(user, '/api/m3u/accounts/'), api(user, '/api/channels/channels/?page_size=10000&include_streams=true')]);
  if (!Array.isArray(accounts)) return null;
  const list = rows(channels);
  const mine = list.length ? new Set(list.flatMap((c) => (c.streams || []).map((s) => s?.m3u_account)).filter((x) => x != null)) : null;
  return accounts.filter((a) => a.is_active !== false && (!mine || mine.has(a.id)))
    .flatMap((a) => (a.profiles || []).filter((p) => p.is_active !== false && p.exp_date).map((p) => ({ expires: p.exp_date, streams: +p.max_streams || 0 })))
    .sort((x, y) => Date.parse(x.expires) - Date.parse(y.expires))
    .map((x, i) => ({ name: `Provider ${i + 1}`, ...x }));
}

/** The account page's details: `me` is the viewer's Dispatcharr user. */
async function accountOf(user, me) {
  const cp = me.custom_properties || {};
  return {
    providers: await providersOf(user),
    name: [me.first_name, me.last_name].filter(Boolean).join(' ') || null,
    email: me.email || null,
    level: +me.user_level || 0,
    streamLimit: +me.stream_limit || 0,
    catchup: cp.catchup_enabled !== false,
    movies: !!cp.vod_movies_enabled,
    series: !!cp.vod_series_enabled,
    hideAdult: !!cp.hide_adult_content,
  };
}

module.exports = { accountOf };
