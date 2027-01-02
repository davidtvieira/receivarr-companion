// Every setting, read once, grouped by what it is for. The only place settings are documented is .env.example:
// to add one, read it here and describe it there.
const path = require('path');
const { ROOT, env, bool, num } = require('./env');

// Most recordings at the same time; 0 = no limit. 'account': each viewer's own, up to their connection limit in
// Dispatcharr (0 there = no limit). A number: everyone's together.
const maxAtOnce = /^account$/i.test(String(env('MAX_CONCURRENT_RECORDINGS', 'account')).trim())
  ? 'account' : Math.max(0, Math.round(num('MAX_CONCURRENT_RECORDINGS', 0)));

const config = Object.freeze({
  server: Object.freeze({
    port: num('PORT', 8998),
    /** Who can reach it: only this machine, unless told otherwise (the Docker image is: there the ports opened decide). */
    host: env('HOST', '127.0.0.1'),
    /** Proxies whose X-Forwarded-For is believed: addresses or ranges. */
    trustedProxies: Object.freeze(env('TRUSTED_PROXIES', '').split(/[\s,;]+/).filter(Boolean)),
  }),
  dispatcharr: Object.freeze({
    url: new URL(env('DISPATCHARR_URL', 'http://127.0.0.1:9191')),
    /** The Dispatcharr releases this build is made for. */
    supported: require('../package.json').dispatcharr || '',
  }),
  /** What the server writes: viewers' synced settings, and programme pictures. */
  dataDir: path.resolve(env('DATA_DIR', path.join(ROOT, 'data'))),
  thumbnails: Object.freeze({
    enabled: bool('THUMBNAILS', true),
    maxBytes: Math.max(0, num('THUMBNAILS_MAX_MB', 1024)) * 1e6,
    /** How often each viewer's guide is read again when Dispatcharr doesn't say when it was updated. */
    refreshMs: Math.max(1, num('THUMBNAILS_REFRESH_HOURS', 2)) * 3600e3,
    /** The apps show no picture this server doesn't have, instead of asking the guide's site themselves. */
    only: bool('THUMBNAILS_ONLY', false),
  }),
  recordings: Object.freeze({
    enabled: bool('RECORDINGS', true),
    maxAtOnce,
    /** The folder Dispatcharr writes recordings to, as seen from here: its size is the storage in use. */
    dir: env('RECORDINGS_DIR', ''),
    /** The most the folder may hold; 0 = no limit (the usage is still shown). */
    storageBytes: Math.round(Math.max(0, num('RECORDINGS_STORAGE_GB', 0)) * 1024 ** 3),
  }),
});

/** What the apps read at /config.json (nothing secret). */
const clientConfig = JSON.stringify({
  recordings: config.recordings.enabled,
  maxRecordings: config.recordings.maxAtOnce,
  thumbnails: config.thumbnails.enabled,
  thumbnailsOnly: config.thumbnails.enabled && config.thumbnails.only,
});

module.exports = { config, clientConfig };
