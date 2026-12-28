const test = require('node:test');
const assert = require('node:assert/strict');
const { evaluate, report } = require('./visit-exposure.cjs');
const { windowFor } = require('../backend/services/visitExposure');
const { rank } = require('../backend/services/visitRanking');

test('balanced search covers every candidate once across pages including wraparound', () => {
  for (const size of [0, 1, 5, 6, 13, 25]) {
    const ids = Array.from({ length: size }, (_, i) => String(i));
    for (let day = 0; day < 20; day++) {
      const seen = [];
      let after;
      do {
        const page = windowFor(ids, 'demo', day, ['visit'], after);
        assert.ok(page.ids.length <= 5);
        seen.push(...page.ids);
        assert.ok(seen.length <= size);
        after = page.next;
      } while (after);
      assert.deepEqual(seen.sort(), [...ids].sort());
    }
  }
});

test('cursor rejects changed pool, customer, search, day and offset', () => {
  const ids = Array.from('abcdefghijk');
  const { next } = windowFor(ids, 'a', 7, ['Monday']);
  for (const args of [[ids.slice(1), 'a', 7, ['Monday']], [ids, 'b', 7, ['Monday']],
    [ids, 'a', 8, ['Monday']], [ids, 'a', 7, ['Tuesday']]])
    assert.equal(windowFor(...args, next), null);
  assert.equal(windowFor(ids, 'a', 7, ['Monday'], next.replace('.5.', '.10.')), null);
});

test('near ties respect rotated order without chaining across wider score gaps', () => {
  const chef = (id, count) => ({ id, specialties: [], reviews: Array.from({ length: count },
    () => ({ rating: 5, createdAt: new Date(0) })) });
  // Scores 4.17, 4.29, 4.38. Only the top two may change places.
  const rows = [chef('a', 1), chef('b', 2), chef('c', 3)];
  assert.deepEqual(rank(rows, [], 0, true).ids, ['b', 'c', 'a']);
  assert.deepEqual(rank(rows, [], 0, false).ids, ['c', 'b', 'a']);
  assert.deepEqual(rank([], [], 0, true).ids, []);
});

test('30-day simulation spreads first placements and preserves strong cuisine matches', () => {
  report();
  assert.equal(evaluate(false).firstGroup.reached, 5);
  assert.deepEqual(evaluate(true).firstGroup, { reached: 15, min: 10, max: 10 });
  assert.deepEqual(evaluate(true).firstPlace, { reached: 15, min: 2, max: 2 });
  assert.equal(evaluate(true, true).missedPreferences, 0);
});
