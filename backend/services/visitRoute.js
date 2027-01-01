const mongoose = require('mongoose');
const travel = require('./travel');
const capacity = require('./capacity');

class RouteError extends Error {
  constructor(message, status = 409) {
    super(message);
    this.status = status;
  }
}

function config() {
  const mode = process.env.BOOKING_TRAVEL ?? 'off';
  if (mode === 'off') return null;
  const zones = travel.policy(process.env);
  const route = travel.routing(process.env.OSRM_URL);
  if (mode !== 'enforce' || capacity.mode() !== 'enforce' || !route ||
      !zones?.some(zone => zone.services.includes('home_visit')))
    throw Error('BOOKING_TRAVEL requires enforce, enforced capacity and configured home visit routing');
  return { zones, route };
}

const changed = () => new RouteError('An entrance changed. Review the saved address and request a new booking.');

async function check(customer, chef, revision, address, prior) {
  const policy = config();
  if (!policy) {
    if (prior || revision !== undefined) throw new RouteError('Booking travel checks are disabled.', 503);
    return null;
  }
  if (!Number.isSafeInteger(revision) || revision < 1)
    throw new RouteError('Confirm your saved entrance before booking.');
  const Chef = require('../models/Chef/ChefSchema');
  if (!await Chef.exists({ _id: chef, status: 'active', isVerified: true, isAvailable: true }))
    throw new RouteError('Chef unavailable.');
  const Location = mongoose.model('PrivateLocation');
  const [home, base] = await Promise.all([Location.findById(customer).lean(), Location.findById(chef).lean()]);
  if (home?.revision !== revision || home.location?.purpose !== 'service_address' ||
      !home.location?.point || home.location.address !== address) throw changed();
  if (base?.location?.purpose !== 'operating_base' || !base.location.point ||
      (prior && prior.baseRevision !== base.revision)) throw changed();
  const measurement = {};
  const result = await travel.evaluate(policy.zones, 'home_visit', base.location,
    home.location, base.location.travel, policy.route, measurement);
  if (result === 'routing_unavailable') throw new RouteError('Road travel could not be verified. Please retry.', 503);
  if (result !== 'within_limits') throw new RouteError('This visit is outside the current travel limits.');
  if (prior && (prior.region !== measurement.region || prior.version !== measurement.version))
    throw new RouteError('Service rules changed. Request a new booking.');
  return {
    snapshot: { ...measurement, homeRevision: revision, baseRevision: base.revision },
    checkedAt: Date.now(), policy, home: home.location, limits: base.location.travel,
    sources: [home, base].map(({ _id, revision }) => ({ _id, revision })),
  };
}

// Lock both source revisions in the same transaction as the order. External
// routing happens before the transaction and is never repeated by a DB retry.
async function validate(trip, session, readOnly = false) {
  if (!trip) return;
  const Location = mongoose.model('PrivateLocation');
  for (const filter of trip.sources) {
    if (readOnly) {
      if (!await Location.exists(filter).session(session)) throw changed();
    } else {
      const write = await Location.updateOne(filter, { $inc: { bookingRevision: 1 } }, { session });
      if (write.matchedCount !== 1) throw changed();
    }
  }
  if (Date.now() - trip.checkedAt > 30000) throw new RouteError('Travel check expired. Please retry.');
}

module.exports = { config, check, validate, RouteError };
