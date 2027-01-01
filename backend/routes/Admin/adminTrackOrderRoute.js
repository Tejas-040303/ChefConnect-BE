const express = require("express");
const { getAllOrders, updateOrderStatus } = require("../../controllers/Admin/adminTrackOrderController");

const router = express.Router();
router.param('orderId', require('./validateId'));

router.get("/", getAllOrders);
// Only authenticated admins reach this router. No coordinates or session data.
router.get('/dispatch', require('express-async-handler')(async (req, res) => {
  const now = new Date();
  const needsHelp = { $or: [{ state: 'review', reviewClosedAt: { $exists: false } },
    { state: { $in: ['scheduled','ready','travelling'] }, $or: [
      { delayMinutes: { $gt: 0 } }, { start: { $lt: now } }, { $expr: { $gt: ['$eta', '$start'] } }] },
    { state: { $in: ['arrived','verified'] }, start: { $lt: now } },
    { state: 'working', $expr: { $gt: ['$startedAt', '$start'] } },
    { state: { $in: ['working','handover'] }, closes: { $lt: now } }] };
  const cases = [];
  for (const team of [false, true]) {
    const Model = team ? require('../../services/teamVisits') : require('../../models/Chef/OrderSchema');
    const rows = await Model.aggregate([
      { $match: { status: 'Confirmed' } },
      ...(team ? [{ $unwind: { path: '$members', includeArrayIndex: 'member' } }] : []),
      { $project: { member: 1, customer: 1, chef: team ? '$members.chef' : '$chef',
        travelMinutes: team ? '$members.capacity.travelMinutes' : '$capacity.travelMinutes',
        dispatch: team ? '$members.dispatch' : '$dispatch' } },
      { $replaceWith: { $mergeObjects: ['$dispatch', { order: '$_id', member: '$member', chef: '$chef', customer: '$customer', travelMinutes: '$travelMinutes' }] } },
      { $match: needsHelp }, { $sort: { start: 1 } }, { $limit: 100 },
    ]);
    const stops = rows.filter(row => row.state === 'review');
    const linked = stops.length ? await require('../../services/recovery').Case.find({
      visit: { $in: stops.map(row => row.order) }
    }).select('visit chef').lean() : [];
    const references = new Map(linked.map(c => [c.visit + '/' + c.chef, c._id]));
    cases.push(...rows.map(row => ({ ...row, team, caseId: references.get(row.order + '/' + row.chef) })));
  }
  await require('../../services/visitOverruns').flagNextVisit(cases, now);
  // A late start alone needs no action when work still fits and the next trip is safe.
  res.set('Cache-Control','no-store').json(cases.filter(row =>
    !['arrived', 'verified', 'working'].includes(row.state) || row.closes < now || row.atRisk));
}));

router.patch("/update-status/:orderId", updateOrderStatus);

module.exports = router;