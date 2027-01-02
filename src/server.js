// Receivarr companion: the optional server beside Dispatcharr. No dependencies. Start with `npm start`.
const http = require('http');
const { config } = require('./config');
const { handler } = require('./app');
const { dispatcharrVersion } = require('./dispatcharr/check');

const server = http.createServer(handler);
const { origin } = config.dispatcharr.url;

// No Dispatcharr, no companion: stop with the reason (Docker's restart policy tries again).
dispatcharrVersion(origin).then((version) => {
  server.listen(config.server.port, config.server.host, () => {
    console.log(`receivarr-companion on ${config.server.host}:${config.server.port} -> Dispatcharr ${version} at ${origin}`);
    if (/^(127\.|localhost$|::1$)/.test(config.server.host)) console.log('Only this machine can reach it. For other devices, set HOST=0.0.0.0');
  });
}, (e) => {
  console.error(`No Dispatcharr at ${origin}: ${e.message}. Set DISPATCHARR_URL to your Dispatcharr's address.`);
  process.exit(1);
});

// As the container's first process, Node ignores these unless told: without them `docker stop` waits ten seconds.
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit(0));
