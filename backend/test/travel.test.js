const test = require('node:test');
const assert = require('node:assert/strict');
const { policy, area, routing, evaluate } = require('../services/travel');
const { zone, config, matrix } = require('../../e2e/travel-fixture.cjs');
const zones = policy(config);
const home = 'home_visit';
const point = (x,y) => ({ confirmedAt: new Date(), point: { coordinates: [x,y] } });
const check = (route, limits = { maxKm: 20, maxMinutes: 60 }) =>
  evaluate(zones, home, point(139.7,35.62), point(139.7,35.6), limits, route);

test('travel preview requires an active catalog and a complete bounded policy', () => {
  assert.equal(policy({ ...config, TRAVEL_PREVIEW: 'false' }), null);
  for (const change of [{ priority: 0 }, { areas: [[20,80,20,10]] }, { maxKm: null }, { typo: true }]) {
    assert.equal(policy({ ...config, TRAVEL_ZONES: JSON.stringify([{ ...zone, ...change }]) }), null);
  }
});

test('zone edges, exclusions, closures, priorities and the date line', () => {
  const z = zones[0];
  assert.equal(area(zones,[139,35],home),z);
  assert.equal(area(zones,[139.2,35.3],home),null);
  assert.equal(area(zones,[139,35],'meal_delivery'),null);
  const higher = { ...z, priority: 2 };
  assert.equal(area([z,higher],[139,35],home),higher);
  assert.equal(area([z,z],[139,35],home),null);
  assert.equal(area([higher,{ ...z, closed: true }],[139,35],home),null);
  const wrapped = { ...z, areas: [[175,-20,-175,20]] };
  for (const x of [179,-179,180,-180]) assert.equal(area([wrapped],[x,0],home),wrapped);
  assert.equal(area([wrapped],[0,0],home),null);
});

test('round trip uses directed road measurements and per-leg buffers', async () => {
  const route = routing('https://routes.example.org', async (url, opts) => {
    assert.equal(url.pathname, '/table/v1/driving/139.7,35.62;139.7,35.6');
    assert.equal(opts.redirect, 'error');
    return Response.json(matrix());
  });
  assert.equal(await check(route, { maxKm: 5, maxMinutes: 20 }), 'within_limits');
  assert.equal(await check(route, { maxKm: 5, maxMinutes: 19 }), 'travel_limit');
  const slow = matrix();
  slow.durations[1][0] = 2401;
  assert.equal(await check(() => slow), 'travel_limit');
  const long = matrix();
  long.distances[0][1] = 15001;
  assert.equal(await check(() => long), 'travel_limit');
});

test('missing routes, unsafe snapping and provider failures cannot approve travel', async () => {
  const snapped = matrix();
  snapped.destinations[0].distance = 101;
  assert.equal(await check(() => snapped), 'check_entrance');
  const missing = matrix();
  missing.durations[0][1] = null;
  for (const route of [null, () => missing, () => { throw Error(); }, () => ({}),
    routing('https://routes.example.org', async () => Response.json({ ...matrix(), fallback_speed_cells: [[1,0]] }))]) {
    assert.equal(await check(route), 'routing_unavailable');
  }
});
