const test = require('node:test');
const assert = require('node:assert/strict');
const { instant } = require('../services/visitClock');

test('local day labels use service time, including quarter-hour offsets', () => {
  assert.equal(instant('2027-01-01', '00:10', 'Asia/Kathmandu'), Date.parse('2026-12-31T18:25Z'));
  assert.equal(instant('2027-01-01', '9:00', 'Asia/Kolkata'), Date.parse('2027-01-01T03:30Z'));
});
test('reject skipped or repeated wall times across DST', () => {
  assert.ok(Number.isNaN(instant('2027-03-14', '02:30', 'America/New_York')));
  assert.ok(Number.isNaN(instant('2027-11-07', '01:30', 'America/New_York')));
  assert.equal(instant('2027-03-14', '03:30', 'America/New_York'), Date.parse('2027-03-14T07:30Z'));
});
