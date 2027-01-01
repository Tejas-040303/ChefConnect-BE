const mongoose = require('mongoose');
const Team = require('../services/teamVisits');
const Chef = require('../models/Chef/ChefSchema');
const clock = require('../services/visitClock');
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
  return { id: row._id, date: row.selectedDate.toISOString().slice(0,10), ...row.selectedTimeSlot,
    timeZone: row.members[0].capacity.timeZone, guests: row.numberOfPeople,
    status: current(row), expires: row.timerExpiry,
    chefs: row.members.map(m => ({ name: m.name, dispatch: (String(actor) === String(row.customer) || String(actor) === String(m.chef)) ? m.dispatch : undefined, accepted: m.accepted, self: String(m.chef) === String(actor) })),
    ...(row.status === 'Confirmed' && directions && { address: row.deliveryAddress }) };
}
const visible = actor => actor.role === 'Customer' ? { customer: actor._id } : { 'members.chef': actor._id };
const eligible = { status: 'active', isVerified: true, isAvailable: true };

async function reserve(actor, data, key, ids, existing) {
  const customer = existing?.customer ?? actor._id;
  const date = existing?.selectedDate ?? new Date(data.date);
  const day = date.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
  const slot = existing?.selectedTimeSlot ?? { day, startTime: data.startTime, endTime: data.endTime };
  const guests = existing?.numberOfPeople ?? data.guests;
  const address = existing?.deliveryAddress ?? data.address;
  const revision = existing?.members[0].visitRoute.homeRevision ?? data.revision;
  const start = clock.instant(date, slot.startTime), end = clock.instant(date, slot.endTime);
  if (!existing && (!/^\d{4}-\d\d-\d\d$/.test(data.date) || !Number.isFinite(+date) ||
      date.toISOString().slice(0,10) !== data.date || ![slot.startTime, slot.endTime].every(v =>
        typeof v === 'string' && /^\d\d:\d\d$/.test(v)) || !Number.isInteger(guests) || guests < 1 || guests > 8 ||
      typeof key !== 'string' || !/^[\w-]{16,128}$/.test(key) || data.roster !== ids.join(',')))
    fail('Check the team, date, shift and guest count.', 400);
  const replay = async session => {
    const row = await Team.findOne({ customer, key }).session(session).lean();
    if (row && (+row.selectedDate !== +date || row.selectedTimeSlot.startTime !== slot.startTime ||
        row.selectedTimeSlot.endTime !== slot.endTime || row.roster !== ids.join(',') ||
        row.deliveryAddress !== address || row.numberOfPeople !== guests || row.members[0].visitRoute.homeRevision !== revision))
      fail('Request key already used for another visit.');
    return row;
  };
  if (!existing) {
    const saved = await replay(null);
    if (saved) return saved;
  }
  if (!(start > Date.now() && end - start >= 7200000) || (existing && existing.roster !== ids.join(',')))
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
      if (!person?._id || professionals.has(String(person._id)) || (prior && !person._id.equals(prior.professional)))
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
    return new Team({ customer, key, roster: ids.join(','), members, deliveryAddress: address,
      selectedDate: date, selectedTimeSlot: slot, numberOfPeople: guests, duration: 2,
      timerExpiry: new Date(deadline), status: 'Pending' }).save({ session });
  });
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
  const slots = [];
  const minutes = time => Number(time.split(':')[0]) * 60 + Number(time.split(':')[1]);
  if (chefs.length && chefs.length === ids.length) {
    for (const day of chefs[0].schedule.filter(d => d.isWorking))
      for (const { startTime, endTime } of day.slots)
        if (chefs.every(c => c.schedule.some(d => d.isWorking && d.day === day.day &&
          d.slots.some(s => s.startTime === startTime && s.endTime === endTime && s.maxOrders > 0))) &&
          minutes(endTime) - minutes(startTime) >= 120)
          slots.push({ day: day.day, startTime, endTime });
  }
  res.json({ enabled: !!ids.length, timeZone: clock.zone(), visits: rows.map(r => view(r, req.user._id)),
    ...(slots.length && { roster: ids.join(','), names: chefs.map(c => c.name), slots }) });
}));
router.post('/', handle(async (req, res) => {
  const ids = roster();
  if (!ids.length || req.user.role !== 'Customer') return res.sendStatus(404);
  const row = await reserve(req.user, req.body || {}, req.get('Idempotency-Key'), ids);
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
    if (!existing || !roster().length) return res.sendStatus(409);
    const saved = await reserve(req.user, {}, null, roster(), existing);
    return res.json(view(saved.toObject(), req.user._id));
  }
  const row = await Team.findOneAndUpdate(filter, { $set: { status: customer ? 'Cancelled' : 'Declined' } },
    { returnDocument: 'after' }).lean();
  if (!row) return res.sendStatus(409);
  res.json(view(row, req.user._id));
}));
router.use((error, req, res, next) => {
  if (error instanceof routes.RouteError) return res.status(error.status).json({ message: error.message });
  res.status(error.code === 11000 ? 409 : 500).json({ message: 'Unable to reserve this team. Refresh and retry.' });
});
roster();
module.exports = router;
