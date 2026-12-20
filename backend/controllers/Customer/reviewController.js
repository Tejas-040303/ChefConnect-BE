const Review = require('../../models/Chef/ReviewSchema');
const Chef = require('../../models/Chef/ChefSchema');
const Order = require('../../models/Chef/OrderSchema');

const validId = value => typeof value === 'string' && /^[a-f0-9]{24}$/i.test(value);
const duplicate = { message: 'You already reviewed this booking.' };

async function submitReview(req, res) {
  const { chefId, orderId, rating, review = '' } = req.body || {};
  if (!validId(orderId) || !validId(chefId) || !Number.isInteger(rating) ||
      rating < 1 || rating > 5 || typeof review !== 'string' || review.length > 1000) {
    return res.status(400).json({ message: 'Select 1–5 stars and use up to 1,000 characters.' });
  }
  try {
    const result = await Review.db.transaction(async session => {
      const order = await Order.findOne({ _id: orderId, customer: req.user._id }).session(session);
      if (!order) return [404, { message: 'Booking not found.' }];
      if (!order.chef.equals(chefId)) return [403, { message: 'Chef does not match the booking.' }];
      if (order.status !== 'Completed' || !order.isPaid || order.paymentStatus !== 'Completed')
        return [409, { message: 'Complete the booking and payment before reviewing.' }];
      if (await Review.exists({ order: order._id }).session(session)) return [409, duplicate];

      const entry = new Review({ order: order._id, chef: order.chef, customer: order.customer, rating, review });
      await entry.save({ session });
      // Concurrent reviews write the same chef, so MongoDB retries with a fresh snapshot.
      const [stats] = await Review.aggregate([
        { $match: { chef: order.chef } },
        { $group: { _id: null, mean: { $avg: '$rating' }, count: { $sum: 1 } } }
      ]).session(session);
      const updated = await Chef.updateOne({ _id: order.chef }, {
        averageRating: Number(stats.mean.toFixed(1)), reviewCount: stats.count
      }, { session });
      if (!updated.matchedCount) throw new Error('Missing chef');
      return [201, entry];
    });
    return res.status(result[0]).json(result[1]);
  } catch (error) {
    if (error.code === 11000) return res.status(409).json(duplicate);
    return res.status(500).json({ message: 'Could not save your review. Please try again.' });
  }
}

async function getChefReviews(req, res) {
  if (!validId(req.params.chefId)) return res.status(400).json({ message: 'Invalid chef.' });
  try {
    const reviews = await Review.find({ chef: req.params.chefId })
      .select('customer rating review date createdAt')
      .populate('customer', 'name profileImage -_id')
      .sort({ createdAt: -1 });
    res.json(reviews);
  } catch {
    res.status(500).json({ message: 'Could not load reviews.' });
  }
}

module.exports = { submitReview, getChefReviews };
