const Order = require('../models/Chef/OrderSchema');
const Team = require('./teamVisits');
const { RouteError } = require('./visitRoute');

// Run after taking the professional lock. The household can acknowledge a
// completed handover later without tying up the chef's next appointment.
async function assertFree(chef, id, session) {
  const active = { $in: ['travelling', 'arrived', 'verified', 'working'] };
  const scope = { _id: { $ne: id }, status: 'Confirmed' };
  if (await Order.exists({ ...scope, chef, 'dispatch.state': active }).session(session) ||
      await Team.exists({ ...scope, members: { $elemMatch: { chef, 'dispatch.state': active } } }).session(session))
    throw new RouteError('Another visit is still active. Finish handover or contact support before leaving for the next visit.');
}

// Conservative estimate for support only. Preserve the booked duration and
// both reserved travel buffers. Never move a household or change a charge here.
function busyUntil(row, now) {
  if (!['scheduled', 'ready', 'travelling', 'arrived', 'verified', 'working'].includes(row.state)) return 0;
  const start = row.startedAt ? +row.startedAt : Math.max(+now, +row.eta || 0, +row.start);
  const finish = Math.max(+now, start + (+row.closes - +row.start));
  return finish > row.closes ? finish + row.travelMinutes * 60000 : 0;
}

async function flagNextVisit(cases, now) {
  const delayed = cases.filter(row => busyUntil(row, now));
  if (!delayed.length) return;
  const chef = { $in: delayed.map(r => r.chef) };
  const earliest = Math.min(...delayed.map(r => +r.start));
  const through = Math.max(...delayed.map(r => busyUntil(r, now)));
  // An upcoming departure is at risk if it falls inside the projected duty window.
  // The travel policy caps each chef's one-way limit at 24 hours.
  const match = { chef, 'dispatch.state': { $in: ['scheduled', 'ready'] },
    'dispatch.start': { $gt: new Date(earliest), $lt: new Date(through + 86400000) } };
  const fields = 'chef dispatch.start dispatch.state capacity.travelMinutes';
  const singles = await Order.find({ status: 'Confirmed', ...match }).select(fields).lean();
  const teams = await Team.find({ status: 'Confirmed', members: { $elemMatch: match } })
    .select('members.chef members.dispatch.start members.dispatch.state members.capacity.travelMinutes').lean();
  const upcoming = new Map();
  function add(id, row) {
    const start = row.dispatch?.start;
    if (!start || !['scheduled','ready'].includes(row.dispatch.state)) return;
    const departure = +start - row.capacity.travelMinutes * 60000;
    if (departure >= through) return;
    const key = String(row.chef);
    if (!upcoming.has(key)) upcoming.set(key, []);
    upcoming.get(key).push({ order: id, start, departure });
  }
  for (const row of singles) add(row._id, row);
  for (const team of teams) for (const member of team.members) add(team._id, member);
  for (const row of delayed) {
    const until = busyUntil(row, now);
    const next = upcoming.get(String(row.chef))?.filter(n => n.start > row.start && n.departure < until)
      .sort((a, b) => a.departure - b.departure)[0];
    if (next) row.atRisk = { order: next.order, start: next.start, departure: new Date(next.departure) };
  }
}

module.exports = { assertFree, flagNextVisit };
