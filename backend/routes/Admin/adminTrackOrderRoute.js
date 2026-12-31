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
      { delayMinutes: { $gt: 0 } }, { start: { $lt: now } }] },
    { state: { $in: ['arrived','verified','working','handover'] }, closes: { $lt: now } }] };
  const cases = [];
  for (const team of [false, true]) {
    const Model = team ? require('../../services/teamVisits') : require('../../models/Chef/OrderSchema');
    const rows = await Model.aggregate([
      { $match: { status: 'Confirmed' } },
      ...(team ? [{ $unwind: { path: '$members', includeArrayIndex: 'member' } }] : []),
      { $project: { member: 1, customer: 1, chef: team ? '$members.chef' : '$chef',
        dispatch: team ? '$members.dispatch' : '$dispatch' } },
      { $replaceWith: { $mergeObjects: ['$dispatch', { order: '$_id', member: '$member', chef: '$chef', customer: '$customer' }] } },
      { $match: needsHelp }, { $sort: { start: 1 } }, { $limit: 100 },
    ]);
    const stops = rows.filter(row => row.state === 'review');
    const linked = stops.length ? await require('../../services/recovery').Case.find({
      visit: { $in: stops.map(row => row.order) }
    }).select('visit chef').lean() : [];
    const references = new Map(linked.map(c => [c.visit + '/' + c.chef, c._id]));
    cases.push(...rows.map(row => ({ ...row, team, caseId: references.get(row.order + '/' + row.chef) })));
  }
  res.set('Cache-Control','no-store').json(cases);
}));

router.patch("/update-status/:orderId", updateOrderStatus);

module.exports = router;