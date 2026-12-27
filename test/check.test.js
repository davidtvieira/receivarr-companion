// The startup check: a Dispatcharr, or a reason.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { fakeDispatcharr } = require('./fake-dispatcharr');
const { dispatcharrVersion } = require('../src/dispatcharr/check');

test('finds Dispatcharr, and says so when there is none', async () => {
  const fake = fakeDispatcharr();
  const origin = await fake.start();
  assert.equal(await dispatcharrVersion(origin), '0.35.2');
  await assert.rejects(dispatcharrVersion(origin + '/elsewhere'), /not as Dispatcharr/);
  fake.stop();
  await assert.rejects(dispatcharrVersion('http://127.0.0.1:1'));
});
