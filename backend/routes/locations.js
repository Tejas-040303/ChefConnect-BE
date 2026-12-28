const mongoose = require('mongoose');
const { Router } = require('express');
const { rateLimit } = require('express-rate-limit');
const { geocoder, coordinatesValid } = require('../services/geocoding');

const schema = new mongoose.Schema({
  // One private entrance per account. The account key never leaves this API.
  _id: mongoose.Schema.Types.ObjectId,
  revision: Number,
  bookingRevision: { type: Number, select: false },
  location: { type: new mongoose.Schema({
    travel: { type: new mongoose.Schema({ maxKm: Number, maxMinutes: Number }, { _id: false }), default: undefined },
    purpose: String, address: String, country: String, entrance: String,
    point: { type: { type: String, enum: ['Point'] }, coordinates: [Number] },
    source: String, accuracyMeters: Number, confirmedAt: Date,
  }, { _id: false }), default: undefined },
}, { versionKey: false });
schema.index({ 'location.point': '2dsphere' });
const Location = mongoose.model('PrivateLocation', schema);

const validText = (value, max) => typeof value === 'string' && value.trim().length > 0 && value.length <= max;
const fields = ['revision', 'latitude', 'longitude', 'address', 'country', 'entrance', 'source', 'accuracyMeters', 'confirmed', 'travel'];

function parse(body, role, enabled) {
  if (body.travel !== undefined && (!enabled || role !== 'Chef' ||
      !require('../services/travel').validLimits(body.travel))) return null;
  const { latitude, longitude, address, country, entrance = '', source, accuracyMeters, confirmed } = body;
  if (Object.keys(body).some(k => !fields.includes(k)) || confirmed !== true ||
      !coordinatesValid(longitude, latitude) || !validText(address, 300) || !validText(country, 100) ||
      typeof entrance !== 'string' || entrance.length > 180 ||
      !['manual', 'device', 'search'].includes(source)) return null;
  if (source === 'device' ? !(Number.isFinite(accuracyMeters) && accuracyMeters >= 0) :
      accuracyMeters !== undefined) return null;
  return {
    purpose: role === 'Chef' ? 'operating_base' : 'service_address',
    country: country.trim(), address: address.trim(), entrance: entrance.trim(),
    point: { type: 'Point', coordinates: [longitude, latitude] },
    travel: body.travel, source, accuracyMeters, confirmedAt: new Date(),
  };
}

module.exports = function locations(env) {
  const router = Router();
  if (env.PRIVATE_LOCATIONS !== 'true') {
    router.get('/', (_, res) => res.json({ enabled: false }));
    return router;
  }
  const travelEnabled = !!require('../services/travel').policy(env);
  const search = geocoder(env.PHOTON_SEARCH_URL);
  const view = doc => ({ enabled: true, travelEnabled, searchEnabled: !!search,
    revision: doc?.revision ?? 0, location: doc?.location ?? null });

  router.get('/', async (req, res) => {
    try { res.json(view(await Location.findById(req.user._id).lean())); }
    catch { res.status(503).json({ code: 'LOCATION_UNAVAILABLE' }); }
  });

  router.post('/search', rateLimit({
    windowMs: 60000, limit: 12, keyGenerator: req => String(req.user._id),
    standardHeaders: true, legacyHeaders: false,
  }), async (req, res) => {
    if (!search) return res.status(503).json({ code: 'SEARCH_DISABLED' });
    const query = req.body?.query;
    if (!validText(query, 160) || query.trim().length < 3) return res.sendStatus(400);
    try { res.json({ candidates: await search(query.trim()) }); }
    catch { res.status(503).json({ code: 'SEARCH_UNAVAILABLE' }); }
  });

  async function write(req, res) {
    const body = req.body || {};
    const { revision } = body;
    const remove = req.method === 'DELETE';
    if (!Number.isSafeInteger(revision) || revision < 0 ||
        (remove && (!revision || Object.keys(body).length !== 1))) return res.sendStatus(400);
    const location = remove ? null : parse(body, req.user.role, travelEnabled);
    if (!remove && !location) return res.status(400).json({ code: 'INVALID_LOCATION' });
    const conflict = () => res.status(409).json({ code: 'STALE_LOCATION' });
    try {
      // Keep only the version after deletion to reject delayed writes from other tabs.
      const doc = await Location.findOneAndUpdate(
        { _id: req.user._id, revision, ...(remove ? { location: { $exists: true } } : {}) },
        { $inc: { revision: 1 }, ...(remove ? { $unset: { location: 1 } } : { $set: { location } }) },
        { upsert: revision === 0, returnDocument: 'after', runValidators: true }).lean();
      if (!doc) return conflict();
      res.json(view(doc));
    } catch (err) {
      if (err.code === 11000) return conflict();
      res.status(503).json({ code: 'LOCATION_UNAVAILABLE' });
    }
  }
  router.put('/', write);
  router.delete('/', write);
  return router;
};
