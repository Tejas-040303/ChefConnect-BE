const Order = require('../models/Chef/OrderSchema');

// Pilot estimates for single-chef visits. All values except yield are minutes.
const policy = Object.freeze({ setup: 10, cleanup: 14, perGuest: 1, batch: 20, yield: 4,
  travel: 30, break: 30, continuous: 360, rolling: 600 });

function mode() {
  const value = process.env.CAPACITY_MODE ?? 'off';
  if (!['off', 'preview', 'enforce'].includes(value)) throw new Error('Invalid CAPACITY_MODE');
  if (value === 'enforce' && require('./professionals').mode() !== 'enforce')
    throw new Error('Capacity enforcement requires PROFESSIONAL_IDENTITY=enforce');
  return value;
}

function workload({ numberOfPeople, dishes }) {
  return policy.setup + policy.cleanup + policy.perGuest * numberOfPeople +
    dishes.reduce((sum, line) => sum + policy.batch *
      Math.ceil(Math.max(numberOfPeople, line.quantity) / policy.yield), 0);
}

function interval(order) {
  const clock = require('./visitClock');
  const zone = order.capacity?.timeZone ?? (order._id ? clock.legacyZone : clock.zone());
  const start = clock.instant(order.selectedDate, order.selectedTimeSlot.startTime, zone) / 60000;
  const buffer = Math.max(policy.travel, order.capacity?.travelMinutes ?? 0);
  return { from: start - buffer, to: start + order.duration * 60 + buffer };
}

function conflict(candidate, others) {
  const all = [...others, candidate].sort((a, b) => a.from - b.from);
  if (all.some(i => !Number.isFinite(i.from) || !Number.isFinite(i.to) || i.from >= i.to))
    return 'Schedule needs review.';
  if (others.some(i => i.from < candidate.to && candidate.from < i.to))
    return 'Another visit or travel buffer overlaps this time.';
  let { from, to } = candidate;
  for (const i of [...all].reverse())
    if (i.from < from && from - i.to < policy.break) from = i.from;
  for (const i of all)
    if (i.from >= candidate.to && i.from - to < policy.break) to = Math.max(to, i.to);
  if (to - from > policy.continuous) return 'The chef needs a longer break between visits.';

  // A maximum occurs at a duty start or a duty end minus 24 hours.
  for (const start of all.flatMap(i => [i.from, i.to - 1440])) {
    if (start >= candidate.to || start + 1440 <= candidate.from) continue;
    const minutes = all.reduce((sum, i) => sum +
      Math.max(0, Math.min(i.to, start + 1440) - Math.max(i.from, start)), 0);
    if (minutes > policy.rolling) return 'This exceeds the chef’s 24-hour workload limit.';
  }
  return null;
}

async function protectedDates(chef, day, session) {
  const scope = {
    selectedDate: { $gte: new Date(day - 86400000), $lte: new Date(day + 86400000) },
    $or: [{ status: { $in: ['Confirmed', 'Completed'] } },
      { status: 'Pending', timerExpiry: { $gt: new Date() } }],
  };
  return await Order.exists({ chef, ...scope, 'capacity.travelMinutes': { $exists: true } }).session(session) ||
    await require('./changeHold').exists({ chef, ...scope }).session(session) ||
    await require('./teamVisits').exists({ 'members.chef': chef, ...scope }).session(session);
}

async function commitments(chef, day, session, exclude, timeout = 5000) {
  const scope = { ...(exclude && { _id: { $ne: exclude } }),
    selectedDate: { $gte: new Date(day - 2 * 86400000), $lte: new Date(day + 2 * 86400000) },
    $or: [{ status: 'Pending', timerExpiry: { $gt: new Date() } },
      { status: { $in: ['Confirmed', 'Completed'] } }]
  };
  const singles = await Order.find({ chef, ...scope })
    .select('chef customer selectedDate selectedTimeSlot duration capacity +visitRoute').session(session).maxTimeMS(timeout).lean();
  // Always count existing reservations, including during a feature rollback.
  const changes = await require('./changeHold').find({ chef, ...scope })
    .select('chef customer selectedDate selectedTimeSlot duration capacity visitRoute').session(session).maxTimeMS(timeout).lean();
  singles.push(...changes);
  const teams = await require('./teamVisits').find({ 'members.chef': chef, ...scope })
    .select('customer selectedDate selectedTimeSlot duration members').session(session).maxTimeMS(timeout).lean();
  const ids = new Set((chef.$in ?? [chef]).map(String));
  for (const { members, ...visit } of teams)
    for (const member of members)
      if (ids.has(String(member.chef))) singles.push({ ...visit, ...member });
  return singles;
}

async function check(order, session, loaded) {
  const requiredMinutes = workload(order);
  const travelMinutes = Math.max(policy.travel, order.capacity?.travelMinutes ?? 0);
  if (requiredMinutes > 360) return { error: 'This menu needs more than six hours. Reduce dishes or guests.' };
  if (requiredMinutes > order.duration * 60)
    return { error: 'Allow at least ' + Math.ceil(requiredMinutes / 60) + ' hours for this menu.' };
  const candidate = interval(order);
  // Current booking dates are local day labels stored at UTC midnight.
  const departure = candidate.from * 60000;
  if (departure <= Date.now()) return { error: 'Choose a later shift to allow travel.' };
  const others = loaded ?? await commitments(order.chef, +order.selectedDate, session, order._id);
  return { error: conflict(candidate, others.map(interval)), departure, requiredMinutes, travelMinutes };
}

module.exports = { mode, workload, conflict, check, commitments, protectedDates };
