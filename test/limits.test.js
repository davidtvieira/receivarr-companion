// Without MAX_CONCURRENT_RECORDINGS, each viewer's own recordings count against their own connection limit.
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { fakeDispatcharr } = require('./fake-dispatcharr');

const dispatcharr = fakeDispatcharr();
after(() => dispatcharr.stop());

test('a viewer is limited by their own recordings, not by other people\'s', async () => {
  process.env.DISPATCHARR_URL = await dispatcharr.start();
  process.env.MAX_CONCURRENT_RECORDINGS = '';
  const { overLimit } = require('../src/features/recordings/limits');
  const from = Date.parse('2099-01-01T10:00:00Z'), end = from + 3600e3;
  const booked = (id, who) => ({ id, channel: id, start_time: '2099-01-01T10:00:00Z', end_time: '2099-01-01T11:00:00Z', custom_properties: { started_by: who, program: { title: 'Cup' } } });
  const refused = async (more) => (await overLimit({ u: 'ana', p: 'secret', level: 10, streamLimit: 2, ...more }, from, end))?.status;

  dispatcharr.recordings = [booked(1, 'rui'), booked(2, 'rui'), booked(3, 'ana')];
  assert.equal(await refused(), undefined);
  dispatcharr.recordings.push(booked(4, 'ana'));
  assert.equal(await refused(), 409);
  assert.equal(await refused({ streamLimit: 0 }), undefined);
});
