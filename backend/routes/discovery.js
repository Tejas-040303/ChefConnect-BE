const { Router } = require('express');
const { rateLimit } = require('express-rate-limit');
const mongoose = require('mongoose');
const Chef = require('../models/Chef/ChefSchema');
const travel = require('../services/travel');
const capacity = require('../services/capacity');
const { preview, BookingError } = require('../services/booking');

const { windowFor, pageSize, maxPool, cursor } = require('../services/visitExposure');
const fields = ['date', 'start', 'guests', 'hours', 'after'];
function valid(input) {
  return input && Object.keys(input).every(key => fields.includes(key)) &&
    typeof input.date === 'string' && /^\d{4}-\d\d-\d\d$/.test(input.date) &&
    Number.isFinite(Date.parse(input.date)) && new Date(input.date).toISOString().startsWith(input.date) &&
    typeof input.start === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(input.start) &&
    Number.isSafeInteger(input.guests) && input.guests > 0 &&
    Number.isInteger(input.hours) && input.hours >= 1 && input.hours <= 6 &&
    (input.after === undefined || (typeof input.after === 'string' && (/^[a-f0-9]{24}$/.test(input.after) || cursor.test(input.after))));
}

module.exports = function discovery(env) {
  const router = Router();
  const zones = travel.policy(env);
  const route = travel.routing(env.OSRM_URL);
  const enabled = () => env.DISCOVERY_PREVIEW === 'true' && !!zones && !!route &&
    capacity.mode() === 'enforce';
  router.get('/', (req, res) => res.json({ enabled: enabled() }));
  router.post('/', rateLimit({ windowMs: 60000, limit: 10, keyGenerator: req => String(req.user._id),
    standardHeaders: true, legacyHeaders: false }), async (req, res) => {
    if (!enabled()) return res.sendStatus(404);
    if (!valid(req.body)) return res.sendStatus(400);
    const { date, start, guests, hours, after } = req.body;
    const day = new Date(date).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
    const customer = req.user._id;
    const reply = (code, ids = [], next = null) => res.json({ code, ids, next, bookingEnabled: false });
    try {
      const Location = mongoose.model('PrivateLocation');
      const get = id => Location.findById(id).select('revision location.point location.source location.accuracyMeters location.confirmedAt location.travel').lean();
      const destination = await get(customer);
      if (!destination?.location?.point) return reply('address_required');
      const query = { status: 'active', isVerified: true, isAvailable: true,
        schedule: { $elemMatch: { day, isWorking: true, 'slots.startTime': start } } };
      const balanced = env.VISIT_RANKING === 'true' && env.VISIT_BALANCING === 'true';
      const now = Date.now();
      let page;
      if (balanced) {
        const pool = await Chef.find(query).select('_id').sort('_id').limit(maxPool + 1).maxTimeMS(1500).lean();
        if (pool.length > maxPool) return res.status(503).json({ code: 'discovery_unavailable' });
        page = windowFor(pool.map(c => String(c._id)), String(customer), Math.floor(now / 86400000),
          [date, start, guests, hours, destination.revision], after);
        if (!page) return reply('restart');
        query._id = { $in: page.ids };
      } else if (after) {
        if (cursor.test(after)) return reply('restart');
        query._id = { $gt: after };
      }
      const chefs = await Chef.find(query).sort('_id').limit(pageSize + 1)
        .select('schedule dishes specialties').populate({ path: 'dishes', match: { price: { $gt: 0 } }, select: '_id' }).lean();
      if (balanced) {
        if (chefs.length !== page.ids.length) return reply('restart');
        chefs.sort((a, b) => page.ids.indexOf(String(a._id)) - page.ids.indexOf(String(b._id)));
      }
      const matches = await Promise.all(chefs.slice(0, pageSize).map(async chef => {
        const slot = chef.schedule.find(s => s.day === day && s.isWorking)?.slots.find(s => s.startTime === start);
        if (!slot || !chef.dishes.length) return null;
        let plan;
        try {
          plan = await preview(customer, { chefId: String(chef._id), selectedDate: date,
            selectedTimeSlot: { day, startTime: start, endTime: slot.endTime },
            dishes: [{ dish: String(chef.dishes[0]._id), quantity: 1 }], duration: hours, numberOfPeople: guests });
        } catch (error) {
          if (error instanceof BookingError) return null;
          throw error;
        }
        const base = await get(chef._id);
        const limits = base?.location?.travel;
        if (!base?.location?.point || !travel.validLimits(limits)) return null;
        const code = await travel.evaluate(zones, 'home_visit', base.location, destination.location,
          { ...limits, maxMinutes: Math.min(plan.travelMinutes, limits.maxMinutes) }, route);
        if (code === 'routing_unavailable') throw Error('Routing unavailable');
        if (code !== 'within_limits') return null;
        return { _id: base._id, revision: base.revision };
      }));
      const eligible = matches.filter(Boolean);
      let ranked;
      if (env.VISIT_RANKING === 'true' && eligible.length) {
        const ids = new Set(eligible.map(item => String(item._id)));
        try {
          ranked = await require('../services/visitRanking').recommend(customer,
            chefs.filter(chef => ids.has(String(chef._id))), balanced, now);
        } catch {
          // A ranking outage must never widen the eligible set.
          console.warn('Visit ranking unavailable. Returning checked matches.');
        }
      }
      const versions = [...eligible, { _id: destination._id, revision: destination.revision }];
      if (await Location.countDocuments({ $or: versions }) !== versions.length) return reply('retry');
      const next = balanced ? page.next : chefs.length > pageSize ? chefs[pageSize - 1]._id : null;
      if (ranked) return res.json({ code: 'checked', ids: ranked.ids, reasons: ranked.reasons, ...(balanced && { balanced: true }),
        next, bookingEnabled: false });
      return reply('checked', eligible.map(item => item._id), next);
    } catch {
      return res.status(503).json({ code: 'discovery_unavailable' });
    }
  });
  return router;
};
