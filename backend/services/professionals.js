const mongoose = require('mongoose');
const Chef = require('../models/Chef/ChefSchema');
const Order = require('../models/Chef/OrderSchema');
const { ObjectId } = mongoose.Schema.Types;

// Keep evidence references out of User, its discriminators and public projections.
const Professional = mongoose.model('Professional', new mongoose.Schema({
  reference: { type: String, required: true, unique: true, select: false },
  primary: { type: ObjectId, required: true, unique: true },
  suspended: { type: Boolean, default: false },
  calendarVersion: { type: Number, default: 0 },
  eligibilityVersion: { type: Number, default: 1 },
  expiresAt: { type: Date, required: true, index: true },
}, { timestamps: true }));
// Account ID is the unique link key. A collision is a review lead only.
const Review = mongoose.model('IdentityReview', new mongoose.Schema({
  _id: ObjectId, professional: ObjectId, candidate: ObjectId,
  appealed: Boolean, state: { type: String, enum: ['approved', 'duplicate', 'rejected', 'pending'] },
  revision: Number,
}, { timestamps: true }));
const Decision = mongoose.model('IdentityDecision', new mongoose.Schema({
  account: { type: ObjectId, index: true }, actor: ObjectId, action: String,
  professional: ObjectId, revision: Number, reason: String, expiresAt: Date,
}, { timestamps: true }));

function mode() {
  const value = process.env.PROFESSIONAL_IDENTITY;
  if (value === undefined || value === 'off') return 'off';
  if (value === 'review' || value === 'enforce') return value;
  throw Error('Invalid PROFESSIONAL_IDENTITY setting');
}

const conflict = () => Object.assign(new Error('Refresh and review this account again.'), { status: 409 });
const invalid = () => Object.assign(new Error('Invalid review action, reference or expiry.'), { status: 400 });
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;

async function decide(account, actor, input) {
  const { action, revision, reference, expiresAt, reason } = input || {};
  if (!Number.isSafeInteger(revision) || revision < 0 ||
      !['approve','reject','reopen','suspend','restore','renew'].includes(action) ||
      !['checked','mismatch','safety','appeal','expired'].includes(reason)) throw invalid();
  const expiry = new Date(expiresAt);
  if (['approve','renew'].includes(action) &&
      (typeof reference !== 'string' || !uuid.test(reference) ||
       typeof expiresAt !== 'string' || !(expiry > new Date()))) throw invalid();

  await Promise.all([Professional.init(), Review.init(), Decision.init()]);
  // Concurrent first approvals can race on the unique subject index. Re-read
  // after the winning commit so the second account gets a review case.
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return await mongoose.connection.transaction(async session => {
        const chef = await Chef.findById(account).select('status').session(session);
        if (!chef) throw conflict();
        const current = await Review.findById(account).session(session);
        if ((current?.revision ?? 0) !== revision) throw conflict();
        const next = { revision: revision + 1, appealed: false };
        let person;
        if (current?.professional) {
          if (!['suspend','restore','renew'].includes(action)) throw conflict();
          person = await Professional.findById(current.professional).select('+reference').session(session);
          if (!person || !person.primary.equals(account)) throw conflict();
          if (action === 'renew') {
            if (person.reference !== reference.toLowerCase()) throw conflict();
            person.expiresAt = expiry;
          } else {
            if (person.suspended === (action === 'suspend')) throw conflict();
            person.suspended = action === 'suspend';
          }
          person.eligibilityVersion++;
          await person.save({ session });
          next.state = 'approved';
        } else if (action === 'approve' && (!current || current.state === 'pending')) {
          if (chef.status !== 'active') throw conflict();
          const key = reference.toLowerCase();
          person = await Professional.findOne({ reference: key }).session(session);
          if (person) {
            next.state = 'duplicate';
            next.candidate = person._id;
          } else {
            person = new Professional({ reference: key, primary: account, expiresAt: expiry });
            await person.save({ session });
            next.state = 'approved';
            next.professional = person._id;
          }
        } else if (action === 'reject' && current?.state !== 'rejected') {
          next.state = 'rejected';
        } else if (action === 'reopen' && ['rejected','duplicate'].includes(current?.state)) {
          next.state = 'pending';
        } else throw conflict();

        await Review.updateOne({ _id: account }, { $set: next }, { upsert: true, session });
        await new Decision({ account, actor, revision: next.revision, reason,
          action: next.state === 'duplicate' ? 'duplicate' : action,
          professional: person?._id, expiresAt: person?.expiresAt }).save({ session });
        return next.state;
      });
    } catch (err) {
      if (err.code !== 11000) throw err;
      if (attempt) throw conflict();
    }
  }
}

async function summaries(ids) {
  const links = await Review.find({ _id: { $in: ids } }).lean();
  const people = await Professional.find({ primary: { $in: ids } }).lean();
  const byAccount = new Map(people.map(p => [String(p.primary), p]));
  return new Map(links.map(link => {
    const person = byAccount.get(String(link._id));
    const state = person?.suspended ? 'suspended' :
      person?.expiresAt <= new Date() ? 'expired' : link.state;
    return [String(link._id), { state, appealed: !!link.appealed, revision: link.revision, expiresAt: person?.expiresAt }];
  }));
}

async function discoveryFilter() {
  if (mode() !== 'enforce') return {};
  const ids = await Professional.distinct('primary', { suspended: false, expiresAt: { $gt: new Date() } });
  return { _id: { $in: ids } };
}

// Called inside the same transaction as reservation or confirmation.
async function lockCalendar(account, session, through, readOnly = false) {
  if (mode() !== 'enforce') return true;
  if (!Number.isFinite(through)) return false;
  const filter = {
    primary: account, suspended: false, expiresAt: { $gt: new Date(Math.max(Date.now(), through)) },
  };
  if (readOnly) return Professional.exists(filter).session(session);
  return Professional.findOneAndUpdate(filter, { $inc: { calendarVersion: 1 } }, { session, returnDocument: 'after' }).select('_id calendarVersion');
}

// A booking's requirements are immutable. Each new visit requires the assigned chef's own decision.
function dietaryDecision(order, acknowledged) {
  if (!order.allergies?.length && (!order.diet || order.diet === 'None')) return {};
  if (acknowledged !== true) {
    const { RouteError } = require('./visitRoute');
    throw new RouteError('The assigned chef must acknowledge the dietary requirements before accepting.');
  }
  return { dietaryAcknowledgedAt: new Date() };
}

async function confirm(filter, update, acknowledged) {
  const routes = require('./visitRoute');
  const pending = await Order.findOne(filter).select('customer chef deliveryAddress capacity occurrence diet allergies selectedDate selectedTimeSlot duration +visitRoute').lean();
  if (!pending) return null;
  const decision = dietaryDecision(pending, acknowledged);
  const capacity = require('./capacity');
  if (pending.capacity?.travelMinutes != null && capacity.mode() !== 'enforce')
    throw new routes.RouteError('Enforced scheduling is required for this hold.', 409);
  const prior = pending.visitRoute;
  const trip = await routes.check(pending.customer, pending.chef, prior?.homeRevision, pending.deliveryAddress, prior);
  if (pending.occurrence && !trip?.policy.zones.some(z =>
    z.region === trip.snapshot.region && z.services.includes('recurring_home')))
    throw new routes.RouteError('Recurring visits are unavailable in this region.');
  const checks = require('./visitCalendar');
  await checks.prepare(pending, trip);
  if (trip && !(trip.snapshot.travelMinutes <= pending.capacity?.travelMinutes))
    throw new routes.RouteError('The new travel time exceeds this hold. Request a new booking.');
  if (mode() !== 'enforce') return update(null, decision);
  return mongoose.connection.transaction(async session => {
    const order = await Order.findOne(filter).session(session);
    if (!order) return null;
    const clock = require('./visitClock');
    const end = clock.instant(order.selectedDate, order.selectedTimeSlot.endTime,
      order.capacity?.timeZone ?? clock.legacyZone);
    if (!Number.isFinite(end)) return null;
    const chef = await Chef.findOneAndUpdate({ _id: order.chef, status: 'active', isVerified: true },
      { $inc: { bookingRevision: 1 } }, { session, timestamps: false });
    if (!chef || !await lockCalendar(order.chef, session, end)) return null;
    if (capacity.mode() === 'enforce') {
      const slot = order.selectedTimeSlot;
      const active = chef.schedule.some(day => day.isWorking && day.day === slot.day &&
        day.slots.some(s => s.startTime === slot.startTime && s.endTime === slot.endTime && s.maxOrders > 0));
      if (!chef.isAvailable || !active || (await capacity.check(order, session)).error) return null;
    }
    await checks.verify(order, trip, session, chef);
    await routes.validate(trip, session);
    return update(session, decision);
  });
}

async function selfStatus(account) {
  const item = (await summaries([account])).get(String(account));
  const state = item?.state ?? 'pending';
  return { state: ['duplicate', 'rejected'].includes(state) ? 'review required' : state,
    appealed: !!item?.appealed, revision: item?.revision ?? 0 };
}

async function appeal(account, revision) {
  if (!Number.isSafeInteger(revision)) return false;
  return mongoose.connection.transaction(async session => {
    const review = await Review.findOneAndUpdate({
      _id: account, revision, appealed: { $ne: true },
    }, { $set: { appealed: true }, $inc: { revision: 1 } }, { session });
    if (!review) return false;
    await new Decision({ account, actor: account, action: 'appeal', reason: 'appeal',
      revision: revision + 1 }).save({ session });
    return true;
  });
}

module.exports = { dietaryDecision, selfStatus, appeal, mode, decide, summaries, discoveryFilter, lockCalendar, confirm };
