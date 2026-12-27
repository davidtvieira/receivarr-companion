// Whose "every episode" rules are whose. Dispatcharr keeps rules without a name on them, so who asked for which is
// remembered here (DATA_DIR/series.json). A rule nobody here asked for (made in Dispatcharr, or before this was kept) has
// no owner: only admins see it.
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

const key = (tvgId, title) => JSON.stringify([tvgId || '', title || '']);

/** The names of who asked for a rule; [] when nobody here did. */
const ownersOf = (tvgId, title) => load()[key(tvgId, title)] || [];

function setOwners(tvgId, title, names) {
  const all = load();
  if (names.length) all[key(tvgId, title)] = names; else delete all[key(tvgId, title)];
  save(all);
}

module.exports = { ownersOf, setOwners };
