const mongoose = require('mongoose');
const router = require('express').Router();
const handle = require('express-async-handler');
const { BookingError, prepareOccurrence } = require('../services/booking');
const { orderEvent } = require('../services/chefOrderView');
const requests = require('../services/bookingRequests');
const routes = require('../services/visitRoute');
const Order = require('../models/Chef/OrderSchema');
const { zone } = require('../services/visitClock');
const week = 7 * 86400000;

function enabled() {
  const mode = process.env.RECURRING_VISITS ?? 'off';
  if (mode === 'off') return false;
  if (mode !== 'enforce' || !routes.config()?.zones.some(z =>
    z.services.includes('recurring_home') && z.services.includes('home_visit')))
    throw Error('Recurring visits require enforced travel and a shared home_visit / recurring_home zone');
  return true;
}
enabled();
router.use((req, res, next) => enabled() ? next() : res.sendStatus(404));

function validateDates(dates) {
  if (!Array.isArray(dates) || dates.length < 2 || dates.length > 8)
    throw new BookingError('Select two to eight visits.');
  dates.forEach((date, i) => {
    const ms = typeof date === 'string' ? Date.parse(date) : NaN;
    if (typeof date !== 'string' || !Number.isFinite(ms) || new Date(ms).toISOString().slice(0, 10) !== date ||
        (i && date <= dates[i-1]) || (ms - Date.parse(dates[0])) % week || ms - Date.parse(dates[0]) > 7 * week)
      throw new BookingError('Use distinct dates in the same eight-week window on the same weekday.');
  });
}

async function dated(date, work) {
  try { return await work(); }
  catch (error) {
    if (error instanceof BookingError || error instanceof routes.RouteError)
      error.message = date + ' · ' + error.message;
    throw error;
  }
}

router.post('/preview', handle(async (req, res) => {
  const { dates } = req.body;
  validateDates(dates);
  const visits = [];
  for (const selectedDate of dates) {
    const check = await dated(selectedDate, () => prepareOccurrence(req.user._id,
      { ...req.body, selectedDate }, true, {}));
    visits.push(await dated(selectedDate, () => mongoose.connection.transaction(check)));
  }
  res.json({ visits });
}));

async function finish(req, res, result) {
  const order = await Order.findById(result._id).select('occurrence').lean();
  const rows = await Order.find({ customer: req.user._id, ...(result.move ? { _id: result._id } :
    { 'occurrence.series': order.occurrence.series, 'occurrence.revision': 1 }) })
    .populate('customer', 'name').populate('dishes.dish', 'name price').sort('selectedDate');
  if (!result.replayed) {
    for (const row of rows) {
      const socket = req.app.locals.connections?.get(String(row.chef));
      if (socket?.readyState !== 1) continue;
      if (result.move) socket.send(JSON.stringify({
        type: 'ORDER_UPDATE', order: { _id: result.move, status: 'Cancelled' },
      }));
      socket.send(JSON.stringify(orderEvent(row, 'NEW_ORDER')));
    }
  }
  res.status(result.replayed ? 200 : 201).json({ visits: rows.map(r => r._id) });
}

router.post(['/', '/:id/move'], handle(async (req, res) => {
  const customer = req.user._id;
  const move = req.params.id;
  const request = requests.identify(customer, { weeklyVisits: req.body, move: move || null },
    req.get('Idempotency-Key'), BookingError);
  if (!request) throw new BookingError('A request key is required.');
  const replay = session => requests.replay(request, session, BookingError);
  const saved = await replay(null);
  if (saved) return finish(req, res, { ...saved, move });

  const jobs = [];
  if (move) {
    if (!mongoose.isObjectIdOrHexString(move)) throw new BookingError('Invalid visit.');
    const prior = await Order.findOne({ _id: move, customer, status: 'Pending',
      'occurrence.series': { $exists: true }, timerExpiry: { $gt: new Date() } }).select('+visitRoute').lean();
    if (!prior || prior.capacity.timeZone !== zone()) throw new BookingError('Visit changed. Refresh bookings.', 409);
    if (prior.dispatch && !require('../services/dispatch').enabled())
      throw new BookingError('A tracked visit cannot move while dispatch enrollment is off.', 409);
    const selectedDate = req.body.date;
    const delta = typeof selectedDate === 'string' && Math.abs(Date.parse(selectedDate) - +prior.selectedDate);
    if (typeof selectedDate !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(selectedDate) ||
        !delta || delta % week || delta > 7 * week) throw new BookingError('Choose another matching weekday within seven weeks.');
    jobs.push({ selectedDate, check: await prepareOccurrence(customer, {
      ...prior, selectedDate, chefId: String(prior.chef), entranceRevision: prior.visitRoute.homeRevision,
      dishes: prior.dishes.map(d => ({ dish: String(d.dish), quantity: d.quantity })),
    }, false, { ...prior.occurrence, revision: prior.occurrence.revision + 1 }) });
  } else {
    const { dates, versions } = req.body;
    validateDates(dates);
    if (!Array.isArray(versions) || versions.length !== dates.length || versions.some(v => typeof v !== 'string'))
      throw new BookingError('Check all dates first.');
    const series = new mongoose.Types.ObjectId();
    for (const [i, selectedDate] of dates.entries()) {
      const check = await dated(selectedDate, () => prepareOccurrence(customer,
        { ...req.body, selectedDate, calendarVersion: versions[i] }, false,
        { series, position: i + 1, count: dates.length, revision: 1 }));
      jobs.push({ selectedDate, check });
    }
  }

  const result = await mongoose.connection.transaction(async session => {
    const existing = await replay(session);
    if (existing) return existing;
    const ids = [];
    for (const job of jobs) {
      const row = await dated(job.selectedDate, () => job.check(session));
      ids.push(row._id);
    }
    if (move) {
      const changed = await Order.updateOne({ _id: move, customer, status: 'Pending', timerExpiry: { $gt: new Date() } },
        { $set: { status: 'Cancelled', 'occurrence.replacedBy': ids[0] } }, { session });
      if (!changed.matchedCount) throw new BookingError('Original visit changed.', 409);
    }
    const earliest = await Order.findOne({ _id: { $in: ids } }).sort('timerExpiry').session(session);
    if (earliest.timerExpiry <= new Date()) throw new BookingError('Hold expired. Check again.', 409);
    await requests.remember(request, ids[0], session);
    return { _id: ids[0] };
  });
  return finish(req, res, { ...result, move });
}));

router.use((error, req, res, next) => {
  if (error instanceof BookingError || error instanceof routes.RouteError)
    return res.status(error.status).json({ message: error.message });
  if (error.code === 11000) return res.status(409).json({ message: 'Visit changed. Refresh bookings.' });
  res.status(500).json({ message: 'Could not save the weekly visits. Check bookings before retrying.' });
});
module.exports = router;
