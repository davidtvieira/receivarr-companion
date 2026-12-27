// Is there a Dispatcharr at the address? Asked once at startup: without one the companion has nothing to work with.
/** Dispatcharr's version (public, no sign-in). Throws, saying why, when there is none at `origin`. */
async function dispatcharrVersion(origin) {
  const r = await fetch(origin + '/api/core/version/', { signal: AbortSignal.timeout(8000) })
    .catch((e) => { throw new Error(e.cause?.code || e.message); });
  const version = r.ok ? (await r.json().catch(() => ({}))).version : '';
  if (!version) throw new Error(`it answered ${r.status}, but not as Dispatcharr does`);
  return version;
}

module.exports = { dispatcharrVersion };
