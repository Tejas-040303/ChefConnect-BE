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
const instant = (date, time) => Date.parse(date + 'T' + time.padStart(5, '0') + ':00+05:30');

async function reserve(customer, body) {
  const { chefId, dishes, numberOfPeople, duration, selectedDate, selectedTimeSlot,
    deliveryAddress, diet, allergies, specialInstructions, total } = body;
  if (!id(chefId) || !positive(numberOfPeople) || !positive(duration) || duration > 6 ||
      typeof deliveryAddress !== 'string' || !deliveryAddress.trim() ||
      !Array.isArray(dishes) || !dishes.length ||
      !dishes.every(item => id(item?.dish) && positive(item.quantity)) ||
      new Set(dishes.map(item => item.dish.toLowerCase())).size !== dishes.length)
    throw new BookingError('Check your dishes, quantities, guests, duration and address.');

  if (typeof selectedDate !== 'string' || !/^\d{4}-\d\d-\d\d(?:T00:00:00\.000Z)?$/.test(selectedDate))
    throw new BookingError('Invalid booking date.');
  const date = selectedDate.slice(0, 10);
  const day = new Date(date);
  if (!Number.isFinite(+day) || day.toISOString().slice(0, 10) !== date ||
      day.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' }) !== selectedTimeSlot?.day)
    throw new BookingError('Check the date and day of the week.');

  return mongoose.connection.transaction(async session => {
    // A write on the same chef serializes concurrent reservations across API instances.
    const chef = await Chef.findOneAndUpdate(
      { _id: chefId, status: 'active', isAvailable: true, isVerified: true },
      { $inc: { bookingRevision: 1 } }, { session, timestamps: false });
    if (!chef) throw new BookingError('Chef unavailable.', 409);
    const { startTime, endTime } = selectedTimeSlot;
    const slot = chef.schedule.find(s => s.isWorking && s.day === selectedTimeSlot.day)
      ?.slots.find(s => s.startTime === startTime && s.endTime === endTime);
    if (!slot || !positive(slot.maxOrders)) throw new BookingError('Select an available shift.');
    const start = instant(date, startTime);
    if (!(start > Date.now()) || !(instant(date, endTime) - start >= duration * 3600000))
      throw new BookingError('Choose a future shift that fits the duration.');

    const calendar = await require('./professionals').lockCalendar(chefId, session, instant(date, endTime));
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
    if (!positive(paise) || typeof total !== 'number' || Math.round(total * 100) !== paise)
      throw new BookingError('Price changed. Refresh and review the total.', 409);

    const occupied = await Order.find({
      chef: chefId, selectedDate: day, 'selectedTimeSlot.startTime': startTime,
      $or: [{ status: 'Pending', timerExpiry: { $gt: new Date() } },
        { status: { $in: ['Confirmed', 'Completed'] } }]
    }).select('customer').session(session);
    if (occupied.some(o => o.customer.equals(customer))) throw new BookingError('Already booked this shift.', 409);
    if (occupied.length >= slot.maxOrders) throw new BookingError('This shift is full.', 409);
    const order = new Order({
      customer, chef: chefId, dishes: lines, numberOfPeople, duration, selectedDate: day,
      selectedTimeSlot: { day: selectedTimeSlot.day, startTime, endTime }, deliveryAddress,
      diet, allergies, specialInstructions, total: paise / 100, paymentMethod: 'Cash',
      timerExpiry: new Date(Math.min(start, Date.now() + 300000))
    });
    await order.save({ session });
    return order;
  });
}

function expireDue(scope = {}) {
  return Order.updateMany({ ...scope, status: 'Pending', timerExpiry: { $lte: new Date() } },
    { status: 'Expired' });
}

module.exports = { reserve, BookingError, expireDue };
