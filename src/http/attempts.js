// Wrong passwords, counted for a few minutes, so nobody can go on guessing. Always by address, also those for one name:
// counted by name alone, anyone could lock somebody else out. A login that was right before is never held up by them (dispatcharr/xtream.js): several people can come from one address, such as the web app's server.
const { networkOf } = require('./address');

const WINDOW_MS = 5 * 60e3, PER_ADDRESS = 20, PER_NAME = 10, MOST = 10000;
const wrong = new Map();   // 'ip …' or 'name … ip …' -> { count, since }

const keys = (ip, name) => { const from = 'ip ' + networkOf(ip); return [[from, PER_ADDRESS], [`name ${String(name).slice(0, 200)} ${from}`, PER_NAME]]; };

/** Too many wrong passwords from this address, or from it for this name? */
const held = (ip, name) => keys(ip, name).some(([key, most]) => {
  const w = wrong.get(key);
  return !!w && Date.now() - w.since < WINDOW_MS && w.count >= most;
});

function failed(ip, name) {
  if (wrong.size > MOST) for (const [key, w] of wrong) if (Date.now() - w.since >= WINDOW_MS || wrong.size > MOST) wrong.delete(key);
  for (const [key] of keys(ip, name)) {
    const w = wrong.get(key);
    if (w && Date.now() - w.since < WINDOW_MS) w.count += 1; else wrong.set(key, { count: 1, since: Date.now() });
  }
}

const TOO_MANY = 'Too many wrong passwords. Try again in a few minutes.';

module.exports = { held, failed, TOO_MANY };
