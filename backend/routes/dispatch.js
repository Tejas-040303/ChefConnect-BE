const mongoose = require('mongoose');
const handle = require('express-async-handler');
const router = require('express').Router();
const dispatch = require('../services/dispatch');
const Order = require('../models/Chef/OrderSchema');
const Team = require('../services/teamVisits');
const Chef = require('../models/Chef/ChefSchema');
const routes = require('../services/visitRoute');
const calendar = require('../services/visitCalendar');
const { lockCalendar } = require('../services/professionals');

dispatch.enabled();
router.get('/:id', handle(async (req, res) => {
  const { member } = req.query;
  const team = member !== undefined;
  if (!mongoose.isObjectIdOrHexString(req.params.id) ||
      (team && (typeof member !== 'string' || !/^[0-4]$/.test(member)))) return res.sendStatus(400);
  const prefix = team ? 'members.' + member + '.' : '';
  const row = await (team ? Team : Order).findOne({ _id: req.params.id, status: 'Confirmed',
    [req.user.role === 'Customer' ? 'customer' : prefix + 'chef']: req.user._id })
    .select(team ? 'members.dispatch' : 'dispatch').lean();
  const state = team ? row?.members[member]?.dispatch : row?.dispatch;
  if (!state) return res.sendStatus(404);
  res.set('Cache-Control', 'no-store').json(state);
}));
router.post('/:id/:action', handle(async (req, res) => {
  const { id, action } = req.params;
  const { role, _id } = req.user;
  const body = req.body || {};
  if (!mongoose.isObjectIdOrHexString(id) || !Object.hasOwn(dispatch.rules, action)) return res.sendStatus(404);
  if (role !== dispatch.rules[action][0]) return res.sendStatus(403);
  const team = body.member !== undefined;
  if (team && (!Number.isInteger(body.member) || body.member < 0 || body.member > 4)) return res.sendStatus(400);
  const model = team ? Team : Order;
  const prefix = team ? 'members.' + body.member + '.' : '';
  const scope = { _id: id, status: 'Confirmed', [role === 'Customer' ? 'customer' : prefix + 'chef']: _id };
  const visit = await model.findOne(scope).select('+visitRoute').lean();
  const member = team ? visit?.members[body.member] : visit;
  const d = member?.dispatch;
  if (!d) return res.sendStatus(404);
  if (d.revision !== body.revision) throw new routes.RouteError('Visit changed. Refresh to continue.');
  const order = { ...visit, ...member };
  let trip;
  if (action === 'depart') {
    if (d.state !== 'ready' || dispatch.now(d) < d.opens || dispatch.now(d) >= d.closes)
      throw new routes.RouteError('Check the departure window and household readiness.');
    trip = await routes.check(visit.customer, member.chef, member.visitRoute.homeRevision,
      visit.deliveryAddress, member.visitRoute);
    if (!trip || trip.snapshot.travelMinutes > member.capacity.travelMinutes ||
        (visit.occurrence && !trip.policy.zones.some(z => z.region === trip.snapshot.region && z.services.includes('recurring_home'))))
      throw new routes.RouteError('The trip no longer fits. Contact support.');
    await calendar.prepare(order, trip);
  }
  const { next, completed } = await mongoose.connection.transaction(async session => {
    if (trip) {
      const chef = await Chef.findOneAndUpdate({ _id: member.chef, isVerified: true, isAvailable: true, status: 'active' },
        { $inc: { bookingRevision: 1 } }, { session, timestamps: false });
      const person = chef && await lockCalendar(member.chef, session, +d.closes);
      if (!person?._id || (team && !person._id.equals(member.professional)))
        throw new routes.RouteError('Chef eligibility changed. Contact support.');
      await calendar.verify(order, trip, session, chef);
      await routes.validate(trip, session);
    }
    if (action === 'start') {
      const person = await lockCalendar(member.chef, session, +d.closes);
      if (!person?._id || (team && !person._id.equals(member.professional)) ||
          !await Chef.exists({ _id: member.chef, isVerified: true, status: 'active' }).session(session))
        throw new routes.RouteError('Eligibility changed. Contact support.');
    }
    if (action === 'depart' || action === 'start')
      await require('../services/visitOverruns').assertFree(member.chef, visit._id, session);
    const updated = dispatch.transition(structuredClone(d), role, action, body, dispatch.now(d), trip?.snapshot.outbound);
    const result = await model.updateOne({ ...scope, [prefix + 'dispatch.revision']: d.revision },
      { $set: { [prefix + 'dispatch']: updated } }, { session, runValidators: true });
    if (!result.matchedCount) throw new routes.RouteError('Visit changed. Refresh to continue.');
    if (!team) await require('../services/changeHold').updateMany({ original: id, status: 'Pending' },
      { status: 'Withdrawn' }, { session });
    if (updated.state === 'review') {
      await require('../services/recovery').open({ visit, member: body.member, dispatch: updated,
        actor: req.user, reason: body.concern === 'safety' ? 'safety' : updated.concern || 'other' }, session);
    }
    // A concurrent last acknowledgement retries against the current team document.
    let completed = false;
    if (updated.state === 'accepted') {
      const final = { ...scope };
      if (team) final.members = { $not: { $elemMatch: { 'dispatch.state': { $ne: 'accepted' } } } };
      const done = await model.updateOne(final, { $set: { status: 'Completed' } }, { session });
      completed = done.modifiedCount === 1;
    }
    return { next: updated, completed };
  });
  const recipients = team && completed ? visit.members.map(m => m.chef) : [member.chef];
  for (const participant of [visit.customer, ...recipients]) {
    const socket = req.app.locals.connections?.get(String(participant));
    if (socket?.readyState !== 1) continue;
    if (String(participant) === String(visit.customer) || String(participant) === String(member.chef))
      socket.send(JSON.stringify({ type: 'VISIT_UPDATE', id, member: body.member, dispatch: next }));
    if (completed) socket.send(JSON.stringify({ type: 'ORDER_UPDATE', orderId: id, order: { _id: id, status: 'Completed' } }));
  }
  res.json(next);
}));
router.use((error, req, res, next) => {
  if (error instanceof routes.RouteError) return res.status(error.status).json({ message: error.message });
  res.status(500).json({ message: 'Could not record the visit update. Refresh and retry.' });
});
module.exports = router;
