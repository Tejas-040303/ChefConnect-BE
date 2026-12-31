const mongoose = require('mongoose');
const Chef = require('../models/Chef/ChefSchema');
const Dish = require('../models/Chef/DishSchema');
const Order = require('../models/Chef/OrderSchema');

class BookingError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

const id = value => typeof value === 'string' && /^[a-f0-9]{24}$/i.test(value);
const positive = n => Number.isSafeInteger(n) && n > 0;
const { instant, zone } = require('./visitClock');
const calendarChecks = require('./visitCalendar');

const capacity = require('./capacity');
const requests = require('./bookingRequests');
const routes = require('./visitRoute');

function shift(chef, selectedTimeSlot, date, duration) {
  const { startTime, endTime } = selectedTimeSlot;
  const slot = chef.schedule.find(s => s.isWorking && s.day === selectedTimeSlot.day)
    ?.slots.find(s => s.startTime === startTime && s.endTime === endTime);
  if (!slot || !positive(slot.maxOrders)) throw new BookingError('Select an available shift.');
  const start = instant(date, startTime);
  if (!(start > Date.now()) || !(instant(date, endTime) - start >= duration * 3600000))
    throw new BookingError('Choose a future shift that fits the duration.');
  return { slot, start };
}

// Read one provisional group from a single snapshot. The full menu, price,
// identity and calendar are still rechecked on reservation.
async function previewGroup(query, page, size, { date, day, start, guests, hours }, signal) {
  return mongoose.connection.transaction(async session => {
    const chefs = await Chef.find(query).session(session).maxTimeMS(1500).sort('_id').limit(size + 1)
      .select('schedule dishes specialties').lean();
    if (page) {
      if (chefs.length !== page.ids.length) return null;
      chefs.sort((a, b) => page.ids.indexOf(String(a._id)) - page.ids.indexOf(String(b._id)));
    }
    const group = chefs.slice(0, size);
    const ids = group.map(c => c._id);
    if (!ids.length) return { chefs, plans: [] };
    signal.throwIfAborted();
    const people = await mongoose.model('Professional').find({ primary: { $in: ids }, suspended: false })
      .select('primary expiresAt').session(session).maxTimeMS(1500).lean();
    const menu = await Dish.find({ chef: { $in: ids }, _id: { $in: group.flatMap(c => c.dishes) }, price: { $gt: 0 } })
      .select('chef price').session(session).maxTimeMS(1500).lean();
    const selectedDate = new Date(date);
    const orders = await capacity.commitments({ $in: ids }, +selectedDate, session, null, 1500);
    const plans = [];
    for (const chef of group) {
      signal.throwIfAborted();
      const slot = chef.schedule.find(s => s.day === day && s.isWorking)?.slots.find(s => s.startTime === start);
      const person = people.find(p => p.primary.equals(chef._id));
      if (!slot || !(person?.expiresAt > instant(date, slot.endTime))) continue;
      const selectedTimeSlot = { day, startTime: start, endTime: slot.endTime };
      try { shift(chef, selectedTimeSlot, date, hours); }
      catch (error) {
        if (error instanceof BookingError) continue;
        throw error;
      }
      const dish = menu.find(d => d.chef.equals(chef._id) && chef.dishes.some(id => id.equals(d._id)) &&
        positive(Math.round(d.price * 100)) && positive(3000 * hours * guests + Math.round(d.price * 100)));
      if (!dish) continue;
      const nearby = orders.filter(o => o.chef.equals(chef._id));
      // Enforced single-chef capacity excludes every overlap, including exact starts.
      if (nearby.some(o => +o.selectedDate === +selectedDate && o.selectedTimeSlot.startTime === start)) continue;
      const candidate = { selectedDate, selectedTimeSlot, duration: hours,
        numberOfPeople: guests, dishes: [{ dish: dish._id, quantity: 1 }] };
      const plan = await capacity.check(candidate, session, nearby);
      if (!plan.error) plans.push({ chef, plan, candidate, nearby });
    }
    return { chefs, plans };
  }, { readConcern: { level: 'snapshot' } });
}

async function plan(customer, body, preview, request, occurrence, change) {
  const mode = capacity.mode();
  if (preview && mode === 'off') throw new BookingError('Availability disabled.', 404);
  const { chefId, dishes, numberOfPeople, duration, selectedDate, selectedTimeSlot,
    deliveryAddress, diet, allergies, specialInstructions, total } = body;
  if (!id(chefId) || !positive(numberOfPeople) || !positive(duration) || duration > 6 ||
      !preview && (typeof deliveryAddress !== 'string' || !deliveryAddress.trim()) ||
      !Array.isArray(dishes) || !dishes.length ||
      !dishes.every(item => id(item?.dish) && positive(item.quantity)) ||
      new Set(dishes.map(item => item.dish.toLowerCase())).size !== dishes.length)
    throw new BookingError('Check your dishes, quantities, guests, duration and address.');

  if ((diet !== undefined && !['None', 'Vegan', 'Vegetarian', 'Non-Vegetarian'].includes(diet)) ||
      (allergies !== undefined && (!Array.isArray(allergies) ||
        allergies.some(a => typeof a !== 'string' || !a.trim()))))
    throw new BookingError('Check the diet and enter allergies as a list of names.');

  if (typeof selectedDate !== 'string' || !/^\d{4}-\d\d-\d\d(?:T00:00:00\.000Z)?$/.test(selectedDate))
    throw new BookingError('Invalid booking date.');
  const date = selectedDate.slice(0, 10);
  const day = new Date(date);
  if (!Number.isFinite(+day) || day.toISOString().slice(0, 10) !== date ||
      day.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' }) !== selectedTimeSlot?.day)
    throw new BookingError('Check the date and day of the week.');

  if (request) {
    const previous = await requests.replay(request, null, BookingError);
    if (previous) return previous;
  }
  const trip = await routes.check(customer, chefId, body.entranceRevision, deliveryAddress);
  if (occurrence && !trip?.policy.zones.some(z => z.region === trip.snapshot.region && z.services.includes('recurring_home')))
    throw new BookingError('Recurring visits are unavailable in this region.', 409);
  const candidate = { _id: change?.exclude, chef: chefId, selectedDate: day, selectedTimeSlot, duration, capacity: { timeZone: zone() } };
  await calendarChecks.prepare(candidate, trip);
  // A series prepares every road check before opening one shared transaction.
  const execute = async session => {
    if (request) {
      const previous = await requests.replay(request, session, BookingError);
      if (previous) return previous;
    }
    // A write on the same chef serializes concurrent reservations across API instances.
    const filter = { _id: chefId, status: 'active', isAvailable: true, isVerified: true };
    const chef = preview ? await Chef.findOne(filter).session(session) : await Chef.findOneAndUpdate(filter,
      { $inc: { bookingRevision: 1 } }, { session, timestamps: false });
    if (!chef) throw new BookingError('Chef unavailable.', 409);
    const { startTime, endTime } = selectedTimeSlot;
    const { slot, start } = shift(chef, selectedTimeSlot, date, duration);

    const calendar = await require('./professionals').lockCalendar(chefId, session, instant(date, endTime), preview);
    if (!calendar) throw new BookingError('Chef unavailable.', 409);

    const menu = await Dish.find({ chef: chefId, _id: { $in: dishes.map(d => d.dish) } }).session(session);
    let paise = 3000 * duration * numberOfPeople;
    const lines = dishes.map(({ dish, quantity }) => {
      const item = menu.find(d => d._id.equals(dish));
      if (!item || !chef.dishes.includes(item._id) || !positive(Math.round(item.price * 100)))
        throw new BookingError('Dish unavailable. Refresh the menu.');
      paise += Math.round(item.price * 100) * quantity;
      return { dish, quantity, unitPrice: item.price, dishName: item.name };
    });
    if (!positive(paise) || !preview && (typeof total !== 'number' || Math.round(total * 100) !== paise))
      throw new BookingError('Price changed. Refresh and review the total.', 409);

    const occupied = await Order.find({
      chef: chefId, selectedDate: day, 'selectedTimeSlot.startTime': startTime,
      $or: [{ status: 'Pending', timerExpiry: { $gt: new Date() } },
        { status: { $in: ['Confirmed', 'Completed'] } }]
    }).select('customer').session(session);
    if (occupied.some(o => o.customer.equals(customer))) throw new BookingError('Already booked this shift.', 409);
    if (occupied.length >= slot.maxOrders) throw new BookingError('This shift is full.', 409);
    let deadline = start;
    // Preserve the service zone even when advanced capacity enforcement is off.
    let snapshot = { timeZone: zone() };
    // Legacy maxOrders cannot represent a protected visit or a proposed move.
    // Check the neighbouring service days under the same chef write lock.
    if (!preview && mode !== 'enforce' && await capacity.protectedDates(chefId, +day, session))
      throw new BookingError('Existing commitments require enforced scheduling.', 409);
    if (preview || mode === 'enforce') {
      const result = await capacity.check({ _id: change?.exclude, chef: chefId, selectedDate: day, selectedTimeSlot,
        numberOfPeople, duration, dishes: lines, capacity: trip?.snapshot }, session);
      if (result.error) throw new BookingError(result.error, 409);
      const calendarVersion = await calendarChecks.verify(candidate, trip, session, chef,
        preview ? undefined : body.calendarVersion);
      snapshot = { timeZone: zone(), requiredMinutes: result.requiredMinutes, travelMinutes: result.travelMinutes };
      await routes.validate(trip, session, preview);
      if (preview) return { ...snapshot, calendarVersion };
      deadline = result.departure;
    }
    const order = new Order({
      occurrence,
      dispatch: require('./dispatch').initial(day, selectedTimeSlot, duration, snapshot),
      capacity: snapshot, visitRoute: trip?.snapshot,
      customer, chef: chefId, dishes: lines, numberOfPeople, duration, selectedDate: day,
      selectedTimeSlot: { day: selectedTimeSlot.day, startTime, endTime }, deliveryAddress,
      diet, allergies, specialInstructions, total: paise / 100, paymentMethod: 'Cash',
      timerExpiry: new Date(Math.min(deadline, Date.now() + 300000))
    });
    if (change) {
      if (!order.dispatch || !trip || String(calendar._id) !== String(change.professional) ||
          lines.some((line, i) => line.dishName !== change.lines[i].dishName ||
            line.unitPrice !== change.lines[i].unitPrice))
        throw new BookingError('The menu or professional changed. Review again.', 409);
      return order;
    }
    await order.save({ session });
    if (request) await requests.remember(request, order._id, session);
    return { _id: order._id, replayed: false };
  };
  return occurrence || change ? execute : mongoose.connection.transaction(execute);
}

async function reserve(customer, body, key) {
  const request = requests.identify(customer, body, key, BookingError);
  try {
    return await plan(customer, body, false, request);
  } catch (error) {
    // Different chefs can race for one key without sharing a calendar lock.
    // The losing transaction rolls back before reading the winner.
    if (request && error.code === 11000) {
      const winner = await requests.replay(request, null, BookingError);
      if (winner) return winner;
    }
    throw error;
  }
}

function expireDue(scope = {}) {
  return Order.updateMany({ ...scope, status: 'Pending', timerExpiry: { $lte: new Date() } },
    { status: 'Expired' });
}

module.exports = {
  reserve,
  preview: (customer, body) => plan(customer, body, true),
  prepareChange: (customer, body, occurrence, change) => plan(customer, body, false, null, occurrence, change),
  prepareOccurrence: (customer, body, preview, occurrence) => plan(customer, body, preview, null, occurrence),
  previewGroup, BookingError, expireDue
};
