const mongoose = require('mongoose');
const Team = require('../services/teamVisits');
const Chef = require('../models/Chef/ChefSchema');
const clock = require('../services/visitClock');
const collaborations = require('../services/collaborations');
const capacity = require('../services/capacity');
const calendar = require('../services/visitCalendar');
const routes = require('../services/visitRoute');
const { lockCalendar } = require('../services/professionals');
const fail = (message, status) => { throw new routes.RouteError(message, status); };
const id = /^[a-f0-9]{24}$/;
function roster() {
  if (!process.env.TEAM_CHEFS) return [];
  const ids = process.env.TEAM_CHEFS.split(',').map(x => x.trim()).sort();
  if (ids.length < 2 || ids.length > 5 || new Set(ids).size !== ids.length ||
      ids.some(x => !id.test(x)) || !routes.config()) throw Error('Invalid team or missing travel enforcement');
  return ids;
}
const current = row => row.status === 'Pending' && row.timerExpiry <= new Date() ? 'Expired' : row.status;
function view(row, actor) {
  const own = row.members.find(m => String(m.chef) === String(actor));
  const directions = String(row.customer) === String(actor) ||
    (own && !['review', 'accepted'].includes(own.dispatch?.state));
  return { id: row._id, teamName: row.teamName, date: row.selectedDate.toISOString().slice(0,10), ...row.selectedTimeSlot,
    timeZone: row.members[0].capacity.timeZone, guests: row.numberOfPeople,
    status: current(row), expires: row.timerExpiry,
    chefs: row.members.map(m => ({ name: m.name, dispatch: (String(actor) === String(row.customer) || String(actor) === String(m.chef)) ? m.dispatch : undefined, accepted: m.accepted, self: String(m.chef) === String(actor) })),
    ...(row.status === 'Confirmed' && directions && { address: row.deliveryAddress }) };
}
const visible = actor => actor.role === 'Customer' ? { customer: actor._id } : { 'members.chef': actor._id };
const eligible = { status: 'active', isVerified: true, isAvailable: true };

async function reserve(actor, data, key, ids, existing) {
  const customer = existing?.customer ?? actor._id;
  const token = existing?.roster ?? data.roster;
  const managed = typeof token === 'string' && token.includes(':');
  if (!existing && (typeof data.date !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(data.date)))
    fail('Choose a valid date for the visit.', 400);
  const date = existing?.selectedDate ?? new Date(data.date);
  if (!Number.isFinite(+date) || (!existing && date.toISOString().slice(0,10) !== data.date))
    fail('Choose a valid date for the visit.', 400);
  const day = date.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
  const slot = existing?.selectedTimeSlot ?? { day, startTime: data.startTime, endTime: data.endTime };
  const guests = existing?.numberOfPeople ?? data.guests;
  const address = existing?.deliveryAddress ?? data.address;
  const revision = existing?.members[0].visitRoute.homeRevision ?? data.revision;
  if (!existing && (![slot.startTime, slot.endTime].every(v =>
        typeof v === 'string' && /^\d\d:\d\d$/.test(v)) || !Number.isInteger(guests) || guests < 1 || guests > 8 ||
      typeof key !== 'string' || !/^[\w-]{16,128}$/.test(key) || (!managed && (!ids.length || token !== ids.join(',')))))
    fail('Check the team, date, shift and guest count.', 400);
  const start = clock.instant(date, slot.startTime), end = clock.instant(date, slot.endTime);
  const replay = async session => {
    const row = await Team.findOne({ customer, key }).session(session).lean();
    if (row && (+row.selectedDate !== +date || row.selectedTimeSlot.startTime !== slot.startTime ||
        row.selectedTimeSlot.endTime !== slot.endTime || row.roster !== token ||
        row.deliveryAddress !== address || row.numberOfPeople !== guests || row.members[0].visitRoute.homeRevision !== revision))
      fail('Request key already used for another visit.');
    return row;
  };
  if (!existing) {
    const saved = await replay(null);
    if (saved) return saved;
  }
  // A pending visit belongs to its original chefs, even after a team is paused or dissolved.
  if (managed) {
    const source = existing || await collaborations.resolve(token);
    ids = source.members.map(m => String(m.chef)).sort();
  }
  if (!(start > Date.now() && end - start >= 7200000) || (existing && !managed && existing.roster !== ids.join(',')))
    fail('Choose a future shared shift of at least two hours.');
  const trips = [];
  for (const chef of ids) {
    const prior = existing?.members.find(m => String(m.chef) === chef);
    const trip = await routes.check(customer, chef, revision, address, prior?.visitRoute);
    if (!trip || (prior && (trip.snapshot.travelMinutes > prior.capacity.travelMinutes ||
        prior.capacity.timeZone !== clock.zone()))) fail('Travel changed. Request a new team visit.');
    const order = { _id: existing?._id, chef, selectedDate: date, selectedTimeSlot: slot, duration: 2,
      numberOfPeople: guests, dishes: [{ quantity: 1 }],
      capacity: prior?.capacity ?? { timeZone: clock.zone(), travelMinutes: Math.max(30, trip.snapshot.travelMinutes) } };
    await calendar.prepare(order, trip);
    trips.push({ order, trip, prior });
  }
  return mongoose.connection.transaction(async session => {
    if (!existing) {
      const saved = await replay(session);
      if (saved) return saved;
    }
    const group = managed && !existing ? await collaborations.resolve(token, session) : null;
    const row = existing && await Team.findOne({ _id: existing._id, status: 'Pending' }).session(session);
    if (existing && (!row || current(row) !== 'Pending')) fail('This hold is closed.');
    const members = [], professionals = new Set();
    let deadline = Date.now() + 300000;
    for (const { order, trip, prior } of trips) {
      // Stable order serializes overlapping teams and single reservations.
      const chef = await Chef.findOneAndUpdate({ _id: order.chef, ...eligible,
        schedule: { $elemMatch: { day, isWorking: true, slots: { $elemMatch: {
          startTime: slot.startTime, endTime: slot.endTime, maxOrders: { $gt: 0 } } } } } },
        { $inc: { bookingRevision: 1 } }, { session, timestamps: false });
      const person = chef && await lockCalendar(order.chef, session, end);
      const invited = group?.members.find(m => String(m.chef) === order.chef);
      if (!person?._id || professionals.has(String(person._id)) || (prior && !person._id.equals(prior.professional)) ||
          (group && !person._id.equals(invited?.professional)))
        fail('A required team member is unavailable.');
      professionals.add(String(person._id));
      const result = await capacity.check(order, session);
      if (result.error) fail(result.error);
      await calendar.verify(order, trip, session, chef);
      await routes.validate(trip, session);
      deadline = Math.min(deadline, result.departure);
      members.push({ chef: chef._id, name: chef.name, professional: person._id, accepted: false,
        dispatch: require('../services/dispatch').initial(date, slot, 2, order.capacity),
        capacity: order.capacity, visitRoute: trip.snapshot });
    }
    if (row) {
      const member = row.members.find(m => m.chef.equals(actor._id));
      if (!member || current(row) !== 'Pending') fail('This hold is closed.');
      member.accepted = true;
      if (row.members.every(m => m.accepted)) row.status = 'Confirmed';
      return row.save({ session });
    }
    if (deadline <= Date.now()) fail('Departure time has passed.');
    return new Team({ customer, key, roster: token, members, deliveryAddress: address,
      collaboration: group?._id, teamName: group?.name,
      selectedDate: date, selectedTimeSlot: slot, numberOfPeople: guests, duration: 2,
      timerExpiry: new Date(deadline), status: 'Pending' }).save({ session });
  });
}

// Notify only the assigned accounts. Each fetches its own private projection.
function notify(req, row) {
  for (const actor of [row.customer, ...row.members.map(m => m.chef)]) {
    const socket = req.app.locals.connections?.get(String(actor));
    if (socket?.readyState === 1) socket.send(JSON.stringify({ type: 'BOOKING_CHANGE' }));
  }
}

const handle = require('express-async-handler');
const router = require('express').Router();
router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});
router.get('/', handle(async (req, res) => {
  const ids = roster();
  const rows = await Team.find(visible(req.user)).sort({ createdAt: -1 }).limit(50).lean();
  const chefs = req.user.role === 'Customer' && ids.length ?
    await Chef.find({ _id: { $in: ids }, ...eligible }).select('name schedule').lean() : [];
  const slots = chefs.length === ids.length ? collaborations.sharedSlots(chefs) : [];
  const teams = req.user.role === 'Customer' ? await collaborations.offers() : [];
  const fixed = slots.length ? { roster: ids.join(','), names: chefs.map(c => c.name), slots } : null;
  if (fixed) teams.push({ ...fixed, name: 'House team' });
  res.json({ enabled: !!ids.length || collaborations.mode() === 'enforce', timeZone: clock.zone(),
    visits: rows.map(r => view(r, req.user._id)), teams, ...fixed });
}));
router.post('/', handle(async (req, res) => {
  const ids = roster();
  if (req.user.role !== 'Customer' || (!ids.length && !(typeof req.body?.roster === 'string' && req.body.roster.includes(':')))) return res.sendStatus(404);
  const row = await reserve(req.user, req.body || {}, req.get('Idempotency-Key'), ids);
  if (row.toObject) notify(req, row);
  res.status(201).json(view(row.toObject?.() ?? row, req.user._id));
}));
router.post('/:id/:action', handle(async (req, res) => {
  const { action } = req.params;
  const customer = req.user.role === 'Customer';
  if (!id.test(req.params.id) || !(customer ? ['cancel'] : ['accept', 'decline']).includes(action))
    return res.sendStatus(404);
  const filter = { _id: req.params.id, ...visible(req.user), status: 'Pending', timerExpiry: { $gt: new Date() } };
  if (action === 'accept') {
    const existing = await Team.findOne(filter).lean();
    if (!existing || (!existing.collaboration && !roster().length)) return res.sendStatus(409);
    const saved = await reserve(req.user, {}, null, roster(), existing);
    notify(req, saved);
    return res.json(view(saved.toObject(), req.user._id));
  }
  const row = await Team.findOneAndUpdate(filter, { $set: { status: customer ? 'Cancelled' : 'Declined' } },
    { returnDocument: 'after' }).lean();
  if (!row) return res.sendStatus(409);
  notify(req, row);
  res.json(view(row, req.user._id));
}));
router.use((error, req, res, next) => {
  if (error instanceof routes.RouteError) return res.status(error.status).json({ message: error.message });
  res.status(error.code === 11000 ? 409 : 500).json({ message: 'Unable to reserve this team. Refresh and retry.' });
});
roster();
module.exports = router;
