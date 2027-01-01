const mongoose = require('mongoose');
const router = require('express').Router();
const handle = require('express-async-handler');
const Order = require('../models/Chef/OrderSchema');
const Chef = require('../models/Chef/ChefSchema');
const Dish = require('../models/Chef/DishSchema');
const Team = require('../services/teamVisits');
const Hold = require('../services/changeHold');
const dispatch = require('../services/dispatch');
const { BookingError, prepareChange } = require('../services/booking');
const { RouteError } = require('../services/visitRoute');
const { zone } = require('../services/visitClock');
const fail = (message = 'Visit changed. Refresh and retry.', status = 409) => { throw new BookingError(message, status); };
const valid = id => typeof id === 'string' && /^[a-f0-9]{24}$/.test(id);
const active = () => ({ status: 'Pending', timerExpiry: { $gt: new Date() } });
const beforeTrip = d => d?.serviceVersion === 1 && ['scheduled','ready'].includes(d.state) && d.start > new Date();
const simulate = row => ({ simulatedFee: 0, simulatedRefund: 0, releasedTotal: row.total ?? 0 });
function notify(req, ids) {
  for (const id of new Set(ids.filter(Boolean).map(String))) {
    const socket = req.app.locals.connections?.get(id);
    if (socket?.readyState === 1) socket.send(JSON.stringify({ type: 'BOOKING_CHANGE' }));
  }
}
router.use((req, res, next) => { res.set('Cache-Control','no-store'); next(); });

router.get('/', handle(async (req, res) => {
  const rows = await Hold.find({ ...active(), [req.user.role === 'Chef' ? 'chef' : 'customer']: req.user._id })
    .populate('chef', 'name').populate('original', 'status dispatch total numberOfPeople changeHold chef diet allergies').lean();
  res.json(rows.filter(h => h.original?.status === 'Confirmed' && beforeTrip(h.original.dispatch) &&
    h._id.equals(h.original.changeHold)).map(h => ({
      id: h._id, date: h.selectedDate, start: h.selectedTimeSlot.startTime, zone: h.capacity.timeZone,
      guests: h.original.numberOfPeople, duration: h.duration, total: h.original.total, chef: h.chef?.name,
      ...(h.chef?._id.equals(h.original.chef) && req.user.role === 'Chef' &&
        { diet: h.original.diet, allergies: h.original.allergies }),
      dishes: h.dishes.map(d => d.quantity + ' × ' + d.dishName), expires: h.timerExpiry,
    })));
}));

router.post('/:id/:action', handle(async (req, res) => {
  const { id, action } = req.params;
  const { _id: actor, role } = req.user;
  const customer = role === 'Customer';
  const body = req.body || {};
  if (!valid(id)) return res.sendStatus(404);
  if (['withdraw','decline','accept'].includes(action)) {
    if (customer !== (action === 'withdraw')) return res.sendStatus(403);
    const hold = await Hold.findOne({ _id: id, [customer ? 'customer' : 'chef']: actor, ...active() }).lean();
    if (!hold) fail();
    if (action !== 'accept') {
      const result = await Hold.updateOne({ _id: id, ...active() }, { status: customer ? 'Withdrawn' : 'Declined' });
      if (!result.modifiedCount) fail();
      notify(req, [hold.customer, hold.chef]);
      return res.json({ released: true });
    }
    const old = await Order.findOne({ _id: hold.original, changeHold: id, status: 'Confirmed' }).select('+visitRoute').lean();
    if (!old || !beforeTrip(old.dispatch) || old.dispatch.revision !== hold.revision) fail();
    const decision = require('../services/professionals').dietaryDecision(old, body.dietaryAcknowledged);
    if (decision.dietaryAcknowledgedAt && !old.chef.equals(actor)) fail();
    const check = await prepare(old, hold, id);
    const replacement = await mongoose.connection.transaction(async session => {
      const next = await check(session);
      if (next.visitRoute.baseRevision !== hold.visitRoute.baseRevision ||
          next.visitRoute.version !== hold.visitRoute.version || next.visitRoute.region !== hold.visitRoute.region ||
          next.capacity.travelMinutes > hold.capacity.travelMinutes) fail('Travel changed. Request a fresh offer.');
      const swapped = await Order.updateOne({ _id: old._id, changeHold: id, status: 'Confirmed',
        'dispatch.revision': hold.revision, 'dispatch.start': { $gt: new Date() } },
      { status: 'Cancelled', cancellation: { actor: 'Customer', reason: 'changed', at: new Date(),
        ...simulate(old), replacement: next._id } }, { session });
      const claimed = await Hold.updateOne({ _id: id, ...active() },
        { status: 'Accepted', replacedBy: next._id }, { session });
      if (!swapped.modifiedCount || !claimed.modifiedCount) fail();
      Object.assign(next, decision);
      next.status = 'Confirmed';
      next.changedFrom = old._id;
      await next.save({ session });
      return next._id;
    });
    notify(req, [old.customer, old.chef, actor]);
    return res.json({ replacement });
  }

  const team = body.team === true;
  const Model = team ? Team : Order;
  const scope = { _id: id, status: 'Confirmed', [customer ? 'customer' : team ? 'members.chef' : 'chef']: actor };
  const row = await Model.findOne(scope).select(team ? '' : '+visitRoute').lean();
  if (!row) return res.sendStatus(404);
  const members = team ? row.members : [row];
  if (!members.every(m => beforeTrip(m.dispatch)) || row.isPaid) fail('Contact support for a visit already underway.');
  const version = members.map(m => m.dispatch.revision).join('-');
  if (action === 'preview') {
    const options = customer && !team ? await candidates(row) : [];
    return res.json({ version, ...simulate(row), date: row.selectedDate, start: row.selectedTimeSlot.startTime,
      zone: members[0].capacity.timeZone, options: options.map(({ id, name }) => ({ id, name })) });
  }
  if (version !== body.version) fail();
  const guard = { ...scope };
  members.forEach((m,i) => {
    const path = (team ? 'members.' + i + '.' : '') + 'dispatch.';
    guard[path + 'revision'] = m.dispatch.revision;
    guard[path + 'start'] = { $gt: new Date() };
  });
  if (action === 'cancel') {
    if (!['plans','unavailable','emergency'].includes(body.reason)) fail('Choose a cancellation reason.', 400);
    await mongoose.connection.transaction(async session => {
      const cancelled = await Model.updateOne(guard, { status: 'Cancelled',
        cancellation: { actor: role, reason: body.reason, at: new Date(), ...simulate(row) } }, { session });
      if (!cancelled.modifiedCount) fail();
      await Hold.updateMany({ original: id, status: 'Pending' }, { status: 'Withdrawn' }, { session });
    });
    notify(req, [row.customer, ...members.map(m => m.chef)]);
    return res.json({ status: 'Cancelled', ...simulate(row) });
  }
  if (action !== 'propose' || !customer || team) return res.sendStatus(403);
  const chosen = (await candidates(row)).find(c => String(c.id) === body.chef);
  if (!chosen || body.consent !== true || typeof body.date !== 'string' ||
      !/^\d{4}-\d\d-\d\d$/.test(body.date) || !Number.isFinite(Date.parse(body.date))) fail('Review the proposed chef and date.');
  const selectedDate = new Date(body.date);
  if (selectedDate.toISOString().slice(0,10) !== body.date ||
      (+selectedDate === +row.selectedDate && row.chef.equals(chosen.id))) fail('Choose a different date or chef.');
  const target = { selectedDate, chef: chosen.id, dishes: chosen.dishes, professional: chosen.professional };
  const check = await prepare(row, target);
  const result = await mongoose.connection.transaction(async session => {
    if (await Hold.exists({ original: id, ...active() }).session(session)) fail('Withdraw the open request first.');
    const proposal = await check(session);
    const timerExpiry = new Date(Math.min(+proposal.timerExpiry, +row.dispatch.start));
    const hold = new Hold({ ...target, original: id, customer: actor, status: 'Pending', timerExpiry,
      selectedTimeSlot: proposal.selectedTimeSlot, duration: proposal.duration, capacity: proposal.capacity,
      visitRoute: proposal.visitRoute.toObject(), revision: row.dispatch.revision });
    const linked = await Order.updateOne(guard, { changeHold: hold._id }, { session });
    if (!linked.modifiedCount) fail();
    await hold.save({ session });
    return hold._id;
  });
  notify(req, [actor, chosen.id]);
  res.status(201).json({ id: result });
}));

async function prepare(row, target, exclude) {
  if (!dispatch.enabled() || row.capacity.timeZone !== zone()) fail('Changes are unavailable.');
  const occurrence = row.occurrence && { ...row.occurrence, revision: row.occurrence.revision + 1 };
  return prepareChange(row.customer, { ...row, chefId: String(target.chef),
    selectedDate: target.selectedDate.toISOString().slice(0,10), entranceRevision: row.visitRoute.homeRevision,
    selectedTimeSlot: { ...row.selectedTimeSlot, day: target.selectedDate.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' }) },
    dishes: target.dishes.map(d => ({ dish: String(d.dish), quantity: d.quantity })) },
  occurrence, { exclude, professional: target.professional, lines: target.dishes });
}

async function candidates(row) {
  const chefs = await Chef.find({ status: 'active', isAvailable: true, isVerified: true,
    $and: [await require('../services/professionals').discoveryFilter()] }).select('name dishes').limit(100).lean();
  const people = await mongoose.model('Professional').find({ primary: { $in: chefs.map(c => c._id) },
    suspended: false, expiresAt: { $gt: new Date() } }).lean();
  const menu = await Dish.find({ chef: { $in: chefs.map(c => c._id) }, name: { $in: row.dishes.map(d => d.dishName) } }).lean();
  const choices = [];
  for (const c of chefs) {
    const professional = people.find(p => p.primary.equals(c._id));
    if (!professional || (!row.chef.equals(c._id) && (row.allergies?.length || row.diet !== 'None' || row.specialInstructions))) continue;
    const dishes = row.dishes.map(line => {
      const item = menu.find(d => d.chef.equals(c._id) && c.dishes.some(x => x.equals(d._id)) &&
        d.name === line.dishName && d.price === line.unitPrice);
      return item && { dish: item._id, dishName: item.name, unitPrice: item.price, quantity: line.quantity };
    });
    if (dishes.every(Boolean)) choices.push({ id: c._id, name: c.name, professional: professional._id, dishes });
  }
  return choices;
}
router.use((error, req, res, next) => {
  if (error instanceof BookingError || error instanceof RouteError) return res.status(error.status).json({ message: error.message });
  res.status(500).json({ message: 'Unable to change this visit. Refresh and retry.' });
});
module.exports = router;
