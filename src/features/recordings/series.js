// Series rules ("every episode"): a Dispatcharr rule that records this title, exactly, on this channel.
const { api, rows } = require('../../dispatcharr/api');
const { json, readBody } = require('../../http/respond');
const { isAdmin } = require('../../viewers/access');
const { ownersOf, setOwners } = require('./ruleowners');
const { done } = require('./dvr');

/** The rules this viewer may see and stop: an admin, all; anyone else, only the ones they asked for, on channels they can
 *  see (as with recordings). null when Dispatcharr doesn't answer. */
async function rulesOf(user) {
  const [rules, channels] = await Promise.all([api(user, '/api/channels/series-rules/'), api(user, '/api/channels/channels/?page_size=10000')]);
  if (!rules) return null;
  const visible = new Set(rows(channels).map((c) => c.id));
  return (rules.rules || []).filter((r) => {
    if (isAdmin(user)) return true;
    return (!r.channel_id || visible.has(r.channel_id)) && ownersOf(r.tvg_id, r.title, r.epg_source_id).includes(user.u);
  });
}

/** The rules for the Recordings page. */
async function list(req, res, { user }) {
  const rules = await rulesOf(user);
  if (!rules) return json(res, 502, { error: 'The server did not answer' });
  return json(res, 200, rules
    .map((r) => ({ title: r.title || r.description || '', channelId: r.channel_id ? String(r.channel_id) : '', tvgId: r.tvg_id || '', epgSourceId: r.epg_source_id ?? null, mode: r.mode })));
}

/** POST {channelId, title}: the rule matches on the channel's EPG id as Dispatcharr knows it (not the Xtream epg_channel_id, which differs). */
async function add(req, res, { user }) {
  const b = await readBody(req);
  const title = String(b.title || '').trim().slice(0, 300);
  if (!/^\d+$/.test(String(b.channelId)) || !title) return json(res, 400, { error: 'Bad programme' });
  const channel = await api(user, `/api/channels/channels/${+b.channelId}/`);
  const epg = channel?.epg_data_id ? await api(user, `/api/epg/epgdata/${channel.epg_data_id}/`) : null;
  if (!epg?.tvg_id) return json(res, 400, { error: 'This channel has no guide data to follow' });
  // Someone else may have asked for the same one already: then it is theirs too, and not recorded twice.
  const known = (await api(user, '/api/channels/series-rules/'))?.rules?.some((r) => r.tvg_id === epg.tvg_id && r.title === title && r.channel_id === +b.channelId && r.mode === 'all' && r.title_mode === 'exact');
  const rule = known || await api(user, '/api/channels/series-rules/', { method: 'POST', body: {
    title, title_mode: 'exact', mode: 'all', channel_id: +b.channelId, tvg_id: epg.tvg_id, ...(epg.epg_source ? { epg_source_id: epg.epg_source } : {}) } });
  const source = epg.epg_source || null;
  if (rule) setOwners(epg.tvg_id, title, source, [...new Set([...ownersOf(epg.tvg_id, title, source), user.u])]);
  return done(res, rule, 'The server refused the series recording');
}

/** Stops a rule: Dispatcharr removes it and its upcoming recordings (finished ones stay). One that others asked for too
 *  goes on for them. */
async function remove(req, res, { user, url }) {
  const tvgId = url.searchParams.get('tvg_id') || '', title = url.searchParams.get('title') || '', source = url.searchParams.get('epg_source_id');
  const rules = await rulesOf(user);
  if (!rules) return json(res, 502, { error: 'The server did not answer' });
  const same = rules.filter((r) => (r.tvg_id || '') === tvgId && (r.title || r.description || '') === title);
  // The same title from another guide source is another rule. An app that names none means the only one there is.
  const rule = same.find((r) => String(r.epg_source_id ?? '') === (source || '')) || (same.length === 1 && (!source || same[0].epg_source_id == null) ? same[0] : null);
  if (!rule) return json(res, 404, { error: 'Not found' });
  const from = rule.epg_source_id ?? null;
  const others = isAdmin(user) ? [] : ownersOf(tvgId, title, from).filter((name) => name !== user.u);
  if (others.length) { setOwners(tvgId, title, from, others); return json(res, 200, { ok: true }); }
  const q = new URLSearchParams({ tvg_id: tvgId, title });
  if (from != null) q.set('epg_source_id', from);
  const gone = await api(user, '/api/channels/series-rules/?' + q, { method: 'DELETE' });
  if (gone) setOwners(tvgId, title, from, []);
  return done(res, gone, 'The server refused');
}

module.exports = { list, add, remove };
