// Reads .env (see .env.example) into process.env; real environment variables win. Exports small typed readers.
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');   // the project folder: .env lives here

try {
  for (const line of fs.readFileSync(path.join(ROOT, '.env'), 'utf8').split('\n')) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (m && !line.trim().startsWith('#') && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
} catch { /* no .env: defaults */ }

const env = (k, d) => (process.env[k] === undefined || process.env[k] === '' ? d : process.env[k]);
const bool = (k, d) => !/^(false|0|no|off)$/i.test(env(k, String(d)));
const num = (k, d) => (Number.isFinite(+env(k, d)) ? +env(k, d) : d);
const isSet = (k) => process.env[k] !== undefined && process.env[k] !== '';

module.exports = { ROOT, env, bool, num, isSet };
