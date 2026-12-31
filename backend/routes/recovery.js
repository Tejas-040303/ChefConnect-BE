const mongoose = require('mongoose');
const handle = require('express-async-handler');
const router = require('express').Router();
const { RouteError } = require('../services/visitRoute');
const { Case, open, act, present, reasons, messageOf } = require('../services/recovery');
const Order = require('../models/Chef/OrderSchema');
const Team = require('../services/teamVisits');

const valid = id => typeof id === 'string' && /^[a-f0-9]{24}$/.test(id);
const scope = req => req.admin ? {} : { [req.user.role === 'Chef' ? 'chef' : 'customer']: req.user._id };
function notify(req, ids, orderId) {
  for (const id of ids) {
    const socket = req.app.locals.connections?.get(String(id));
    if (socket?.readyState === 1) socket.send(JSON.stringify({ type: orderId ? 'BOOKING_CHANGE' : 'CASE_UPDATE', orderId }));
  }
}
router.get('/', handle(async (req, res) => {
  const page = Number(req.query.page ?? 1);
  if (!Number.isSafeInteger(page) || page < 1 || page > 10000) return res.sendStatus(400);
  const query = scope(req);
  if (req.query.id !== undefined) {
    if (!valid(req.query.id)) return res.sendStatus(400);
    query._id = req.query.id;
  } else if (req.admin) {
    query.state = { $in: req.query.archive === 'true' ? ['Resolved', 'Closed'] : ['Open', 'Appealed'] };
  }
  const sort = req.admin && req.query.archive !== 'true'
    ? { safety: -1, escalated: -1, due: 1, _id: 1 } : { updatedAt: -1, _id: -1 };
  const rows = await Case.find(query).select('-events').sort(sort).skip((page - 1) * 20).limit(21).lean();
  res.json({ cases: rows.slice(0,20).map(row => present(row, req.admin || req.user)), more: rows.length > 20 });
}));

async function load(req, session) {
  if (!valid(req.params.id)) throw new RouteError('Case unavailable.', 404);
  const row = await Case.findOne({ _id: req.params.id, ...scope(req) }).session(session);
  if (!row) throw new RouteError('Case unavailable.', 404);
  return row;
}
router.get('/:id', handle(async (req, res) => {
  res.json(present(await load(req), req.admin || req.user, true));
}));

// Intake for historical stops and completed or cancelled bookings. Live stops use dispatch.
router.post('/', handle(async (req, res) => {
  const { visit: id, member, reason, message } = req.body || {};
  const team = member !== undefined;
  if (!valid(id) || (team && (!Number.isInteger(member) || member < 0 || member > 4))) return res.sendStatus(400);
  const filter = { _id: id };
  if (!req.admin) filter[req.user.role === 'Customer' ? 'customer' : team ? 'members.' + member + '.chef' : 'chef'] = req.user._id;
  const visit = await (team ? Team : Order).findOne(filter).lean();
  const target = team ? visit?.members[member] : visit;
  if (!target) return res.sendStatus(404);
  const d = target.dispatch;
  const stopped = visit.status === 'Confirmed' && d?.state === 'review' && !d.reviewClosedAt;
  if (!stopped && (req.admin || !['Completed','Cancelled'].includes(visit.status)))
    throw new RouteError('Use the visit controls to report an active problem.');
  if (!req.admin && !reasons.includes(reason)) throw new RouteError('Select a valid reason.', 400);
  await Case.init();
  const row = await open({ visit, member, dispatch: d, actor: req.admin || req.user,
    reason: stopped && reason !== 'safety' ? d.concern || 'other' : reason,
    message: req.admin ? undefined : messageOf(message) });
  notify(req, [row.customer, row.chef]);
  res.status(201).json(present(row, req.admin || req.user));
}));

router.post('/:id/:action', handle(async (req, res) => {
  const actor = req.admin || req.user;
  const { row, recipients } = await mongoose.connection.transaction(async session => {
    const row = await load(req, session);
    if (req.body?.revision !== row.revision) throw new RouteError('Case changed. Review the latest messages first.');
    const recipients = await act(row, actor, req.params.action, req.body, session);
    return { row, recipients };
  });
  notify(req, recipients, row.stopped && req.params.action === 'resolve' ? row.visit : undefined);
  res.json(present(row, actor, true));
}));
router.use((error, req, res, next) => {
  if (error instanceof RouteError) return res.status(error.status).json({ message: error.message });
  if (error.code === 11000) return res.status(409).json({ message: 'Case already exists. Open Visit support to follow up.' });
  if (error.name === 'VersionError') return res.status(409).json({ message: 'Case changed. Refresh before retrying.' });
  res.status(500).json({ message: 'Could not update visit support. Refresh and retry.' });
});
module.exports = router;
