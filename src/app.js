// The server's routes: each feature brings its own, this puts them together.
const { createRouter } = require('./http/router');

const handler = createRouter([
  ...require('./features/about').routes,
  ...require('./features/session').routes,
  ...require('./features/profile').routes,
  ...require('./features/thumbnails').routes,
  ...require('./features/recordings').routes,
]);

module.exports = { handler };
