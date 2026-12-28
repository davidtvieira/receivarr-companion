// Whose "every episode" rules are whose. Dispatcharr keeps rules without a name on them, so who asked for which is
// remembered here (DATA_DIR/series.json). A rule nobody here asked for (made in Dispatcharr, or before this was kept) has
// no owner: only admins see it. Dispatcharr tells rules apart by the channel's guide id, the title and the guide source.
const fs = require('fs');
const path = require('path');
const { config } = require('../../config');

const FILE = path.join(config.dataDir, 'series.json');
const load = () => { try { return JSON.parse(fs.readFileSync(FILE, 'utf8')) || {}; } catch { return {}; } };
function save(all) {
  fs.mkdirSync(config.dataDir, { recursive: true });
  fs.writeFileSync(FILE + '.tmp', JSON.stringify(all));
  fs.renameSync(FILE + '.tmp', FILE);
}

const key = (...parts) => JSON.stringify(parts.map((x) => String(x ?? '')));

/** The names of who asked for a rule; [] when nobody here did. */
function ownersOf(tvgId, title, source) {
  const all = load();
  return all[key(tvgId, title, source)] || all[key(tvgId, title)] || [];   // the second: kept before the source was
}

function setOwners(tvgId, title, source, names) {
  const all = load(), k = key(tvgId, title, source);
  if (names.length || all[key(tvgId, title)]) all[k] = names; else delete all[k];   // none, said: or the older entry would count
  save(all);
}

module.exports = { ownersOf, setOwners };
