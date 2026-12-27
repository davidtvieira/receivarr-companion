// Storage: the size of RECORDINGS_DIR (every viewer's recordings together), measured at most every 15 s (the folder may be
// a network mount). { used: bytes or null when unknown, limit: bytes, 0 = none }.
const fsp = require('fs').promises;
const path = require('path');
const { config } = require('../../config');

const { dir, storageBytes } = config.recordings;
let measured = { at: 0, used: null };
let measuring = null;

async function dirSize(folder) {
  let total = 0;
  for (const e of await fsp.readdir(folder, { withFileTypes: true })) {
    const p = path.join(folder, e.name);
    if (e.isDirectory()) total += await dirSize(p);
    else if (e.isFile()) total += (await fsp.stat(p)).size;
  }
  return total;
}

async function storage() {
  if (!dir) return { used: null, limit: storageBytes };
  if (Date.now() - measured.at > 15e3) {
    measuring = measuring || dirSize(dir)
      .then((used) => { measured = { at: Date.now(), used }; })
      .catch((e) => { console.warn(`REC storage: ${e.message}`); measured = { at: Date.now(), used: null }; })
      .finally(() => { measuring = null; });
    await measuring;
  }
  return { used: measured.used, limit: storageBytes };
}

/** Space was freed: measure again on the next ask. */
const forget = () => { measured.at = 0; };

/** An error message when no more recordings may be made, or ''. */
async function fullMessage() {
  const { used, limit } = await storage();
  if (!limit || used == null || used < limit) return '';
  const gb = (b) => (b / 1024 ** 3).toFixed(1);
  return `Recordings storage is full (${gb(used)} of ${gb(limit)} GB). Delete some recordings first.`;
}

module.exports = { storage, forget, fullMessage };
