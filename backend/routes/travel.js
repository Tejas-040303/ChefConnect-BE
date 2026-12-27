const { Router } = require('express');
const { rateLimit } = require('express-rate-limit');
const mongoose = require('mongoose');
const Chef = require('../models/Chef/ChefSchema');
const { discoveryFilter } = require('../services/professionals');
const { policy, routing, services, evaluate } = require('../services/travel');

module.exports = function travel(env) {
  const router = Router();
  const zones = policy(env);
  if (!zones) return router;
  const route = routing(env.OSRM_URL);
  const Location = mongoose.model('PrivateLocation');
  router.post('/', rateLimit({ windowMs: 60000, limit: 12, keyGenerator: req => String(req.user._id),
    standardHeaders: true, legacyHeaders: false }), async (req,res) => {
    const { chefId, service } = req.body || {};
    if (typeof chefId !== 'string' || !/^[a-f\d]{24}$/i.test(chefId) || !services.includes(service) ||
        Object.keys(req.body).some(k => !['chefId','service'].includes(k))) return res.sendStatus(400);
    const reply = code => res.json({ code, bookingEnabled: false });
    try {
      const chef = await Chef.exists({ _id: chefId, status: 'active', isVerified: true,
        isAvailable: true, $and: [await discoveryFilter()] });
      if (!chef) return reply('unavailable');
      const get = id => Location.findById(id).select('revision location.point location.source location.accuracyMeters location.confirmedAt location.travel').lean();
      const [base, destination] = await Promise.all([get(chefId), get(req.user._id)]);
      const code = await evaluate(zones, service, base?.location?.point ? base.location : null,
        destination?.location?.point ? destination.location : null, base?.location?.travel, route);
      if (code === 'within_limits') {
        const current = await Location.countDocuments({ $or: [base, destination].map(({ _id, revision }) => ({ _id, revision })) });
        if (current !== 2) return reply('retry');
      }
      return reply(code);
    } catch { return res.status(503).json({ code: 'routing_unavailable' }); }
  });
  return router;
};
