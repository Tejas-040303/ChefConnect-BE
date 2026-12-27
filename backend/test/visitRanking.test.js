const test = require('node:test');
const assert = require('node:assert/strict');
const { rank } = require('../services/visitRanking');

const day = 86400000;
const now = 300 * day;
const chef = (id, specialties = [], ratings = []) => ({
  id, specialties, reviews: ratings.map(rating => ({ rating, createdAt: new Date(now) })),
});

test('saved cuisines personalize only supplied candidates without exposing scores', () => {
  const candidates = [chef('a', [], [5]), chef('b', ['Indian', 'Indian'])];
  assert.deepEqual(rank(candidates, [' indian '], now), {
    ids: ['b', 'a'], reasons: { b: ['Matches your cuisine preferences'], a: [] },
  });
  assert.deepEqual(rank(candidates, [], now).ids, ['a', 'b']);
  assert.deepEqual(rank([], ['Indian'], now), { ids: [], reasons: {} });
});

test('consistent ratings outweigh a single perfect rating and weak reviews affect ordering', () => {
  const result = rank([chef('a', [], [5]), chef('b', [], [5, 4, 5, 5]),
    chef('c', [], [1, 2]), chef('d')], [], now);
  assert.deepEqual(result.ids, ['b', 'a', 'd', 'c']);
  assert.deepEqual(result.reasons.b, ['Strong recent reviews']);
  assert.deepEqual(result.reasons.a, []);
});

test('new and tied chefs rotate equally while stale, future and malformed ratings are ignored', () => {
  const a = chef('a', [], [0, 9, 1.5]);
  a.reviews.push({ rating: 1, createdAt: new Date(now - 181 * day) },
    { rating: 1, createdAt: new Date(now + 10 * day) });
  const group = [a, chef('c'), chef('b')];
  const first = [0, 1, 2].map(i => rank(group, [], now + i * day).ids[0]);
  assert.deepEqual(first, ['a', 'b', 'c']);
  assert.deepEqual(rank(group, [], now), rank([...group].reverse(), [], now));
});
