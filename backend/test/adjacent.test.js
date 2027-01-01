const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { adjacent } = require('../services/visitCalendar');
const travel = require('../services/travel');

test('tight transitions check previous to new and new to next, with no reverse trips', async t => {
  const make = (hour, customer) => ({
    customer, selectedDate: new Date('2027-06-01'), duration: 1,
    selectedTimeSlot: { startTime: hour + ':00' },
    visitRoute: { homeRevision: 1, baseRevision: 3 },
  });
  const rows = [make('13', 'next'), make('09', 'previous')];
  const calls = [];
  t.mock.method(mongoose, 'model', () => ({
    findById: id => ({ lean: async () => ({ _id: id, revision: 1, location: { point: id } }) }),
  }));
  t.mock.method(travel, 'evaluate', async (_, service, a, b, limits, route, result, directed) => {
    calls.push([a.point, b.point, directed]);
    result.outbound = b.point === 'next' ? 61 : 10;
    return 'within_limits';
  });
  const trip = { sources: [], snapshot: { baseRevision: 3, travelMinutes: 30 } };
  await assert.rejects(adjacent(make('11'), trip, rows, {}, { point: 'new' }), /between visits/);
  assert.deepEqual(calls, [['previous','new',true], ['new','next',true]]);
});
