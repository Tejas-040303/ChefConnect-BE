const test = require('node:test');
const assert = require('node:assert/strict');
const { createCatalog } = require('../services/marketplace');
const home = { region: 'north', services: ['home_visit', 'recurring_home'] };
const delivery = { region: 'south', services: ['meal_delivery'] };
const enabled = rows => ({ MARKETPLACE_PREVIEW: 'true', MARKETPLACE_REGIONS: JSON.stringify(rows) });

test('marketplace requires explicit enablement and valid regional policies', () => {
  for (const flag of [undefined, 'TRUE', '1', 'false']) {
    assert.equal(createCatalog({ ...enabled([home]), MARKETPLACE_PREVIEW: flag }), null);
  }
  assert.equal(createCatalog({ MARKETPLACE_PREVIEW: 'true', MARKETPLACE_REGIONS: '{' }), null);
  for (const rows of [null, {}, [null], [home, home], [{ ...home, ingredientPickup: true }],
    [{ ...home, services: ['teams'] }], [{ ...delivery, ingredientPickup: 'false' }],
    [{ ...home, region: '../north' }], [{ ...home, bookingEnabled: true }]]) {
    assert.equal(createCatalog(enabled(rows)), null);
  }
});

test('catalog isolates regions, fixed series and delivery pickup permissions', () => {
  const catalog = createCatalog(enabled([home, delivery, { ...delivery, region: 'east', ingredientPickup: true }]));
  assert.equal(catalog('unknown'), null);
  assert.deepEqual(catalog('north').services.map(s => s.schedule), ['single', 'fixed_series']);
  assert.deepEqual(catalog('south').services[0].ingredientSources, ['chef']);
  assert.deepEqual(catalog('east').services[0].ingredientSources, ['customer', 'chef']);
  catalog('north').services.pop();
  assert.equal(catalog('north').services.length, 2);
  assert.equal(catalog('east').bookingEnabled, false);
});

test('disabled preview exposes no services endpoint', async t => {
  const app = require('express')();
  app.use('/api/v2', require('../routes/marketplace')({}));
  const server = app.listen(0, '127.0.0.1');
  t.after(() => new Promise(resolve => server.close(resolve)));
  await require('node:events').once(server, 'listening');
  const res = await fetch('http://127.0.0.1:' + server.address().port + '/api/v2/services?region=north');
  assert.equal(res.status, 404);
});
