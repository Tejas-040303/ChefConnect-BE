const test = require('node:test');
const assert = require('node:assert/strict');
const { workload, conflict } = require('../services/capacity');

test('work includes setup, cleanup, guests and full batches per dish', () => {
  assert.equal(workload({ numberOfPeople: 5, dishes: [{ quantity: 1 }, { quantity: 9 }] }), 129);
});

test('travel counts as duty, exact boundaries fit and a full break resets continuous work', () => {
  const prior = [{ from: -180, to: 0 }];
  assert.match(conflict({ from: -1, to: 150 }, prior), /overlaps/);
  assert.equal(conflict({ from: 0, to: 180 }, prior), null);
  assert.match(conflict({ from: 29, to: 210 }, prior), /break/);
  assert.equal(conflict({ from: 30, to: 211 }, prior), null);
  assert.match(conflict({ from: -400, to: -200 }, prior), /break/);
});

test('rolling workload spans midnight and counts upcoming visits', () => {
  const others = [{ from: -300, to: -60 }, { from: 360, to: 540 }];
  assert.equal(conflict({ from: 0, to: 180 }, others), null);
  assert.match(conflict({ from: 0, to: 181 }, others), /24-hour/);
});

test('enforcement requires identity protection and rejects typos', t => {
  const { mode } = require('../services/capacity');
  const original = process.env;
  t.after(() => { process.env = original; });
  process.env = { ...original, PROFESSIONAL_IDENTITY: 'review', CAPACITY_MODE: 'enforce' };
  assert.throws(mode, /requires/);
  process.env.CAPACITY_MODE = 'enabled';
  assert.throws(mode, /Invalid/);
});
