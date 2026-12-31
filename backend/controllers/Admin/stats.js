const Review = require('../../models/Chef/ReviewSchema');
const User = require('../../models/Comman/UserSchema');
const Order = require('../../models/Chef/OrderSchema');
const Complaint = require('../../models/Admin/Complaint');
const Message = require('../../models/Admin/Message');
const Query = require('../../models/Comman/QueriesSchema');
const Training = require('../../models/Chef/TrainingRequest');
const Expense = require('../../models/Admin/ExpenseSchema');

module.exports = async function stats(req, res, next) {
  try {
    const open = { status: { $ne: 'Resolved' } };
    const { Case } = require('../../services/recovery');
    const active = { state: { $in: ['Open','Appealed'] } };
    const counts = {
      openVisitCases: Case.countDocuments(active),
      urgentVisitCases: Case.countDocuments({ ...active, safety: true }),
      overdueVisitCases: Case.countDocuments({ ...active, due: { $lte: new Date() } }),
      activeCustomers: User.countDocuments({ role: 'Customer', status: 'active' }),
      activeChefs: User.countDocuments({ role: 'Chef', status: 'active' }),
      awaitingVerification: User.countDocuments({ role: 'Chef', status: 'active', isVerified: false }),
      completedOrders: Order.countDocuments({ status: 'Completed' }),
      satisfaction: Review.aggregate([
        { $match: { rating: { $in: [1, 2, 3, 4, 5] } } },
        { $group: {
          _id: null,
          total: { $sum: 1 },
          positive: { $sum: { $cond: [{ $gte: ['$rating', 4] }, 1, 0] } }
        } }
      ]).then(([row]) => ({ total: row?.total ?? 0, positive: row?.positive ?? 0 })),
      confirmedOrders: Order.countDocuments({ status: 'Confirmed' }),
      openComplaints: Complaint.countDocuments(open),
      unansweredMessages: Message.countDocuments({ isReply: { $ne: true } }),
      openEnquiries: Query.countDocuments(open),
      pendingTraining: Training.countDocuments({ status: 'pending' }),
      pendingExpenses: Expense.countDocuments({ approvalStatus: 'Pending' }),
    };
    res.json(Object.fromEntries(await Promise.all(Object.entries(counts).map(async ([key, count]) => [key, await count]))));
  } catch (error) { next(error); }
};
