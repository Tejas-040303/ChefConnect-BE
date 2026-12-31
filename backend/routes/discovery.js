const { Router } = require('express');
const { rateLimit } = require('express-rate-limit');
const mongoose = require('mongoose');
const Chef = require('../models/Chef/ChefSchema');
const travel = require('../services/travel');
const capacity = require('../services/capacity');
const { previewGroup } = require('../services/booking');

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
  const { shareRoutes, searchLimit } = require('../services/discoveryLimits');
  const route = shareRoutes(travel.routing(env.OSRM_URL));
  const run = searchLimit();
  const enabled = () => env.DISCOVERY_PREVIEW === 'true' && !!zones && !!route &&
    capacity.mode() === 'enforce';
  router.get('/', (req, res) => res.json({ enabled: enabled(), bookingTimeZone: require('../services/visitClock').zone() }));
  router.post('/', rateLimit({ windowMs: 60000, limit: 10, keyGenerator: req => String(req.user._id),
    standardHeaders: true, legacyHeaders: false }), async (req, res) => {
    if (!enabled()) return res.sendStatus(404);
    if (!valid(req.body)) return res.sendStatus(400);
    res.set('Cache-Control', 'no-store');
    try {
      const result = await run(signal => search(req.body, req.user._id, signal));
      return res.json(result);
    } catch {
      return res.set('Retry-After', '5').status(503).json({ code: 'discovery_unavailable' });
    }
  });

  async function search({ date, start, guests, hours, after }, customer, signal) {
    const day = new Date(date).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
    const reply = (code, ids = [], next = null) => ({ code, ids, next, bookingEnabled: false });
    const Location = mongoose.model('PrivateLocation');
    const projection = 'revision location.point location.source location.accuracyMeters location.confirmedAt location.travel';
    const destination = await Location.findById(customer).select(projection).maxTimeMS(1500).lean();
    signal.throwIfAborted();
    if (!destination?.location?.point) return reply('address_required');
    const query = { status: 'active', isVerified: true, isAvailable: true,
      schedule: { $elemMatch: { day, isWorking: true, 'slots.startTime': start } } };
    const balanced = env.VISIT_RANKING === 'true' && env.VISIT_BALANCING === 'true';
    const now = Date.now();
    let page;
    if (balanced) {
      const pool = await Chef.find(query).select('_id').sort('_id').limit(maxPool + 1).maxTimeMS(1500).lean();
      if (pool.length > maxPool) throw Error('Candidate limit');
      page = windowFor(pool.map(c => String(c._id)), String(customer), Math.floor(now / 86400000),
        [date, start, guests, hours, destination.revision], after);
      if (!page) return reply('restart');
      query._id = { $in: page.ids };
    } else if (after) {
      if (cursor.test(after)) return reply('restart');
      query._id = { $gt: after };
    }
    signal.throwIfAborted();
    const result = await previewGroup(query, page, pageSize, { date, day, start, guests, hours }, signal);
    if (!result) return reply('restart');
    const { chefs, plans } = result;
    signal.throwIfAborted();
    const bases = await Location.find({ _id: { $in: plans.map(({ chef }) => chef._id) } })
      .select(projection).maxTimeMS(1500).lean();
    const matches = await Promise.allSettled(plans.map(async ({ chef, plan, candidate, nearby }) => {
      signal.throwIfAborted();
      const base = bases.find(item => item._id.equals(chef._id));
      const limits = base?.location?.travel;
      if (!base?.location?.point || !travel.validLimits(limits)) return null;
      const bound = env.BOOKING_TRAVEL === 'enforce';
      const measurement = {};
      const code = await travel.evaluate(zones, 'home_visit', base.location, destination.location,
        bound ? limits : { ...limits, maxMinutes: Math.min(plan.travelMinutes, limits.maxMinutes) }, route, measurement);
      if (code === 'routing_unavailable') throw Error('Routing unavailable');
      if (code !== 'within_limits') return null;
      if (bound && measurement.travelMinutes > plan.travelMinutes &&
          (await capacity.check({ ...candidate, capacity: measurement }, null, nearby)).error) return null;
      if (bound) {
        try {
          await require('../services/visitCalendar').adjacent({ ...candidate, capacity: { timeZone: require('../services/visitClock').zone() } },
            { snapshot: { ...measurement, baseRevision: base.revision }, sources: [] }, nearby,
            { zones, route }, destination.location, limits);
        } catch (error) {
          if (error.status === 409) return null;
          throw error;
        }
      }
      return { _id: base._id, revision: base.revision };
    }));
    signal.throwIfAborted();
    if (matches.some(row => row.status === 'rejected')) throw Error('Incomplete search');
    const eligible = matches.map(row => row.value).filter(Boolean);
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
    signal.throwIfAborted();
    const versions = [...eligible, { _id: destination._id, revision: destination.revision }];
    if (await Location.countDocuments({ $or: versions }).maxTimeMS(1500) !== versions.length) return reply('retry');
    const next = balanced ? page.next : chefs.length > pageSize ? chefs[pageSize - 1]._id : null;
    if (ranked) return { code: 'checked', ids: ranked.ids, reasons: ranked.reasons, ...(balanced && { balanced: true }),
      next, bookingEnabled: false };
    return reply('checked', eligible.map(item => item._id), next);
  }
  return router;
};
