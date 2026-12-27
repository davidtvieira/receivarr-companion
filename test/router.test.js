// The router: methods, :names, order, failures.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createRouter } = require('../src/http/router');

function call(router, method, url) {
  return new Promise((done) => {
    const res = { headersSent: false, writeHead(c) { this.code = c; this.headersSent = true; }, end(b) { done({ code: this.code, body: b }); } };
    router({ method, url, headers: {} }, res);
  });
}

test('matches method and path, with :names', async () => {
  const router = createRouter([
    ['GET', '/a/list', (q, res) => { res.writeHead(200); res.end('list'); }],
    ['GET', '/a/:id', (q, res, { params }) => { res.writeHead(200); res.end(params.id); }],
  ]);
  assert.equal((await call(router, 'GET', '/a/list')).body, 'list');
  assert.equal((await call(router, 'GET', '/a/7?x=1')).body, '7');
  assert.equal((await call(router, 'HEAD', '/a/7')).code, 200);
  assert.equal((await call(router, 'POST', '/a/7')).code, 404);
  assert.equal((await call(router, 'GET', '/b')).code, 404);
});

test('an address that cannot be read answers 400', async () => {
  assert.equal((await call(createRouter([]), 'GET', '//')).code, 400);
});

test('a failing handler answers 500', async () => {
  const router = createRouter([['GET', '/boom', () => { throw new Error('x'); }]]);
  const quiet = console.error; console.error = () => {};
  try { assert.equal((await call(router, 'GET', '/boom')).code, 500); } finally { console.error = quiet; }
});
