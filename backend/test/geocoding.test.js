const test = require('node:test');
const assert = require('node:assert/strict');
const { geocoder } = require('../services/geocoding');

test('location search requires HTTPS and preserves multiple valid choices', async () => {
  for (const url of [undefined, 'http://example.org', 'https://me@example.org', 'bad']) {
    assert.equal(geocoder(url), null);
  }
  const feature = (name, coordinates) => ({ properties: { name, secret: 'omit' }, geometry: { type: 'Point', coordinates } });
  const search = geocoder('https://maps.example.org/api', async (url, options) => {
    assert.equal(url.searchParams.get('q'), '駅 & park');
    assert.equal(options.redirect, 'error');
    return Response.json({ features: [feature('invalid', [300, 10]), feature('A', [0, 0]), feature('B', [-30, 20])] });
  });
  assert.deepEqual(await search('駅 & park'), [
    { label: 'A', longitude: 0, latitude: 0 }, { label: 'B', longitude: -30, latitude: 20 },
  ]);
});

test('provider failures and malformed results do not invent a pin', async () => {
  for (const response of [new Response('', { status: 503 }), Response.json({}), new Response('x'.repeat(262145))]) {
    await assert.rejects(geocoder('https://maps.example.org/api', async () => response)('test'));
  }
});

test('search sends only the requested query and disabled mode accepts no writes', async t => {
  const express = require('express');
  const routes = require('../routes/locations');
  const app = express();
  const client = global.fetch;
  const calls = [];
  t.mock.method(global, 'fetch', async (url, opts) => {
    calls.push({ url, opts });
    return Response.json({ features: [{
      geometry: { type: 'Point', coordinates: [10, 20] }, properties: { name: 'Park', district: 'North' },
    }] });
  });
  app.use(express.json(), (req, res, next) => { req.user = { _id: 'fixture' }; next(); });
  app.use('/off', routes({}));
  app.use('/on', routes({ PRIVATE_LOCATIONS: 'true', PHOTON_SEARCH_URL: 'https://maps.example.org/api' }));
  const server = app.listen(0, '127.0.0.1');
  t.after(() => new Promise(resolve => server.close(resolve)));
  await require('node:events').once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  assert.deepEqual(await (await client(base + '/off')).json(), { enabled: false });
  assert.equal((await client(base + '/off', { method: 'PUT' })).status, 404);
  const res = await client(base + '/on/search', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer fixture' },
    body: JSON.stringify({ query: 'Park', entrance: 'Private', endpoint: 'https://other.example.org' }),
  });
  assert.deepEqual(await res.json(), { candidates: [{ label: 'Park, North', longitude: 10, latitude: 20 }] });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url.href, 'https://maps.example.org/api?q=Park&limit=5');
  assert.deepEqual(calls[0].opts.headers, { Accept: 'application/json' });
});
