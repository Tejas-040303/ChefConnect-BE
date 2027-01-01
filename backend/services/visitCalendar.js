const { createHash } = require('node:crypto');
const mongoose = require('mongoose');
const capacity = require('./capacity');
const clock = require('./visitClock');
const travel = require('./travel');
const routes = require('./visitRoute');
const stale = () => new routes.RouteError('Calendar changed. Check availability again.');
const start = row => clock.instant(row.selectedDate, row.selectedTimeSlot.startTime,
  row.capacity?.timeZone ?? clock.legacyZone);
const end = row => start(row) + row.duration * 3600000;

function version(rows) {
  return createHash('sha256').update(JSON.stringify(rows.map(r => [
    String(r._id), start(r), r.duration, r.capacity?.travelMinutes, r.visitRoute?.homeRevision,
  ]).sort())).digest('hex');
}

async function adjacent(order, trip, rows, policy, home, limits) {
  const from = start(order), to = end(order);
  if (!Number.isFinite(to)) throw new routes.RouteError('Choose an unambiguous local time.');
  const prior = rows.filter(r => end(r) <= from).sort((a,b) => end(b)-end(a))[0];
  const next = rows.filter(r => start(r) >= to).sort((a,b) => start(a)-start(b))[0];
  for (const row of [prior, next]) {
    if (!row) continue;
    const before = row === prior;
    const gap = (before ? from - end(row) : start(row) - to) / 60000;
    // After a full return, break and new departure, the base routes suffice.
    const reserved = Math.max(30, row.capacity?.travelMinutes || 0) +
      Math.max(30, trip.snapshot.travelMinutes);
    if (gap >= reserved + 30) continue;
    const point = await mongoose.model('PrivateLocation').findById(row.customer).lean();
    if (!point?.location?.point || point.revision !== row.visitRoute?.homeRevision ||
        row.visitRoute.baseRevision !== trip.snapshot.baseRevision) throw stale();
    const measured = {};
    const result = await travel.evaluate(policy.zones, 'home_visit',
      before ? point.location : home, before ? home : point.location, limits, policy.route, measured, true);
    if (result === 'routing_unavailable') throw new routes.RouteError('Adjacent drive unavailable. Retry.', 503);
    if (result !== 'within_limits' || measured.outbound > Math.min(gap, reserved))
      throw new routes.RouteError('Travel between visits does not fit. Choose another shift.');
    trip.sources.push({ _id: point._id, revision: point.revision });
  }
}

async function prepare(order, trip) {
  if (!trip) return;
  const rows = await capacity.commitments(order.chef, +order.selectedDate, null, order._id);
  trip.version = version(rows);
  await adjacent(order, trip, rows, trip.policy, trip.home, trip.limits);
}

async function verify(order, trip, session, chef, expected) {
  if (!trip) return;
  const rows = await capacity.commitments(order.chef, +order.selectedDate, session, order._id);
  if (version(rows) !== trip.version) throw stale();
  const token = createHash('sha256').update(JSON.stringify([trip.version, chef._id,
    chef.schedule, clock.zone(), trip.snapshot.baseRevision, trip.snapshot.homeRevision,
    trip.snapshot.region, trip.snapshot.version, start(order), order.duration])).digest('hex');
  if (expected !== undefined && expected !== token) throw stale();
  return token;
}
module.exports = { prepare, verify, adjacent };
