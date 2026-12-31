const mongoose = require('mongoose');
const { ObjectId } = mongoose.Schema.Types;
const { RouteError } = require('./visitRoute');
const Order = require('../models/Chef/OrderSchema');
const Team = require('./teamVisits');

const schema = new mongoose.Schema({
  visit: { type: ObjectId, required: true }, member: Number,
  customer: { type: ObjectId, required: true }, chef: { type: ObjectId, required: true },
  reason: String, total: Number, stopped: Boolean, dispatchRevision: Number,
  state: { type: String, enum: ['Open', 'Resolved', 'Appealed', 'Closed'], default: 'Open' },
  safety: Boolean, escalated: Boolean, due: Date, owner: ObjectId, decidedBy: ObjectId, appealBy: Date,
  events: [{ _id: false, at: Date, actor: ObjectId, role: String, action: String,
    message: String, due: Date, previousOwner: ObjectId }],
}, { timestamps: true, versionKey: 'revision', optimisticConcurrency: true });
schema.index({ visit: 1, chef: 1 }, { unique: true });
schema.index({ customer: 1, updatedAt: -1 });
schema.index({ chef: 1, updatedAt: -1 });
schema.index({ safety: -1, escalated: -1, due: 1, _id: 1 });
schema.index({ state: 1, due: 1 });
const Case = mongoose.model('VisitCase', schema);
const hour = 3600000;
const reasons = ['safety', 'quality', 'conduct', 'incomplete', 'non-delivery', 'amount', 'repayment', 'other'];
const fail = (message, status) => { throw new RouteError(message, status); };
const same = (a, b) => a != null && String(a) === String(b);
function messageOf(value) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 1000)
    fail('Write a message of 1–1000 characters.', 400);
  return value.trim();
}
function deadline(row, at) {
  return new Date(+at + (row.safety ? hour / 4 : row.stopped || row.escalated ? hour : 24 * hour));
}
async function open({ visit, member, dispatch, reason, message, actor }, session) {
  const at = new Date();
  const safety = reason === 'safety';
  const row = new Case({
    visit: visit._id, customer: visit.customer, member, total: visit.total,
    chef: member === undefined ? visit.chef : visit.members[member].chef,
    stopped: visit.status === 'Confirmed' && dispatch?.state === 'review',
    dispatchRevision: dispatch?.revision, reason, safety, escalated: safety,
  });
  row.due = deadline(row, at);
  row.events.push({ at, actor: actor._id, role: actor.role, action: 'open', message, due: row.due });
  return row.save({ session });
}

function permissions(row, actor, at) {
  const admin = actor.role === 'Admin';
  const active = ['Open', 'Appealed'].includes(row.state);
  const overdue = active && row.due <= at;
  const mine = same(row.owner, actor._id);
  const independent = row.state !== 'Appealed' || !same(row.decidedBy, actor._id);
  return {
    overdue,
    claim: admin && active && independent && !mine && (!row.owner || overdue),
    manage: admin && active && independent && mine,
    reply: !admin && active,
    safety: active && !row.safety && (!admin || (mine && independent)),
    appeal: !admin && row.state === 'Resolved' && row.appealBy > at,
  };
}

// Only deliberately shared support messages and the viewer's own submissions leave support.
function present(row, actor, detail = false) {
  const admin = actor.role === 'Admin';
  const actions = permissions(row, actor, new Date());
  const result = { id: row._id, visit: row.visit, member: row.member, state: row.state,
    due: row.due, appealBy: row.appealBy, revision: row.revision, actions, assigned: !!row.owner };
  if (admin) Object.assign(result, { reason: row.reason, owner: row.owner, safety: row.safety,
    escalated: row.escalated || actions.overdue, stopped: row.stopped, total: row.total,
    customer: row.customer, chef: row.chef });
  if (detail) result.events = admin ? row.events : row.events
    .filter(e => same(e.actor, actor._id) || ['update', 'resolve'].includes(e.action))
    .map(({ at, action, message }) => ({ at, action, message }));
  return result;
}

// Resolve a stop explicitly. An active teammate must never lose a reservation.
// Every stopped member needs a decision and every other member must have an accepted handover.
async function endStoppedVisit(row, at, session) {
  const team = row.member !== undefined;
  const Model = team ? Team : Order;
  const visit = await Model.findOne({ _id: row.visit, customer: row.customer, status: 'Confirmed' }).session(session);
  const members = team ? visit?.members : [visit];
  const target = team ? members?.[row.member] : visit;
  const d = target?.dispatch;
  if (!same(target?.chef, row.chef) || d?.state !== 'review' || d.reviewClosedAt ||
      d.revision !== row.dispatchRevision || visit.isPaid || (visit.paymentStatus && visit.paymentStatus !== 'Pending'))
    fail('Visit or payment changed. Check the records before deciding.');
  if (members.some(m => !['review','accepted'].includes(m.dispatch?.state)))
    fail('Other team members are still active. Review their visits first.');
  d.reviewClosedAt = at;
  d.revision++;
  d.events.push({ action: 'endReview', at, role: 'Admin' });
  if (members.every(m => m.dispatch.state === 'accepted' || m.dispatch.reviewClosedAt)) {
    visit.status = 'Cancelled';
    visit.cancellation = { actor: 'Admin', reason: 'support', at, simulatedFee: 0,
      simulatedRefund: 0, releasedTotal: visit.total ?? 0 };
  }
  await visit.save({ session });
  return [visit.customer, ...members.map(m => m.chef)];
}

async function act(row, actor, action, body, session) {
  const at = new Date();
  const allowed = permissions(row, actor, at);
  const event = { at, actor: actor._id, role: actor.role, action, previousOwner: row.owner };
  let recipients = [row.customer, row.chef];
  if (action === 'claim' && allowed.claim) {
    row.owner = actor._id;
    if (allowed.overdue) {
      row.escalated = true;
      row.due = deadline(row, at);
    }
  } else if (action === 'appeal' && allowed.appeal) {
    event.message = messageOf(body.message);
    row.state = 'Appealed';
    row.owner = undefined;
    row.appealBy = undefined;
    row.escalated = true;
    row.due = deadline(row, at);
  } else if (action === 'safety' && allowed.safety) {
    event.message = messageOf(body.message);
    row.escalated = row.safety = true;
    row.due = new Date(Math.min(+row.due, +deadline(row, at)));
  } else if (action === 'reply' && allowed.reply) {
    event.message = messageOf(body.message);
    if (row.events.filter(e => e.action === 'reply' && same(e.actor, actor._id)).length >= 30) {
      fail('Contact support with your case reference for further submissions.', 429);
    }
  } else if (['note', 'update', 'escalate', 'resolve'].includes(action) && allowed.manage) {
    event.message = messageOf(body.message);
    if (action === 'escalate') {
      row.owner = undefined;
      row.escalated = true;
      row.due = new Date(Math.min(+row.due, +deadline(row, at)));
    }
    if (action === 'update') row.due = deadline(row, at);
    if (action === 'resolve') {
      if (row.state === 'Appealed') {
        row.state = 'Closed';
      } else {
        if (row.stopped) {
          if (body.endVisit !== true) fail('Confirm closure of the stopped visit.', 400);
          recipients = await endStoppedVisit(row, at, session);
        }
        row.state = 'Resolved';
        row.decidedBy = actor._id;
        row.appealBy = new Date(+at + 7 * 24 * hour);
      }
      row.due = undefined;
    }
  } else fail('This action is unavailable for your role or case status.', 403);
  row.events.push({ ...event, due: row.due });
  await row.save({ session });
  return recipients;
}
module.exports = { Case, open, act, present, reasons, messageOf };
