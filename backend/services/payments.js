const Chef = require('../models/Chef/ChefSchema');
const Order = require('../models/Chef/OrderSchema');
const { randomUUID } = require('node:crypto');

async function options(chefId) {
  const chef = await Chef.findOne({ _id: chefId, status: 'active', isVerified: true }).select('paymentMethods qrCodeImage upiId paymentPhoneNumber');
  if (!chef) return { availableMethods: [], paymentInstructions: {} };
  const enabled = chef.paymentMethods.length ? chef.paymentMethods : ['Cash'];
  const availableMethods = enabled.filter(method => method === 'Cash' ||
    (method === 'QR Code' && chef.qrCodeImage) ||
    (method === 'UPI' && (chef.upiId || chef.paymentPhoneNumber)));
  const paymentInstructions = {};
  if (availableMethods.includes('QR Code')) paymentInstructions.qrCodeUrl = chef.qrCodeImage;
  if (availableMethods.includes('UPI')) {
    paymentInstructions.upiId = chef.upiId;
    paymentInstructions.paymentPhoneNumber = chef.paymentPhoneNumber;
  }
  return { availableMethods, paymentInstructions };
}

async function methods(chefId) {
  return (await options(chefId)).availableMethods;
}

function submit(order, method) {
  const attempt = randomUUID();
  return Order.findOneAndUpdate({
    _id: order._id, customer: order.customer, status: 'Completed', isPaid: false,
    paymentAttempt: order.paymentAttempt ?? null, paymentStatus: { $in: ['Pending', 'Failed'] }
  }, {
    paymentAttempt: attempt, paymentStatus: 'Awaiting Verification', paymentMethod: method,
    $push: { paymentHistory: { attempt, method, action: 'Submitted', at: new Date() } }
  }, { returnDocument: 'after' });
}

async function decide(orderId, chef, attempt, verified, method) {
  if (typeof orderId !== 'string' || !/^[a-f\d]{24}$/i.test(orderId) ||
      (attempt != null && typeof attempt !== 'string')) return null;
  const filter = { _id: orderId, chef, status: 'Completed', isPaid: false,
    paymentStatus: 'Awaiting Verification', paymentAttempt: attempt ?? null };
  const current = await Order.findOne(filter).select('paymentMethod total');
  if (!current || (method !== undefined && method !== current.paymentMethod)) return null;
  const at = new Date();
  const update = {
    paymentStatus: verified ? 'Completed' : 'Failed', isPaid: verified,
    $push: { paymentHistory: { attempt: attempt ?? 'legacy', method: current.paymentMethod,
      action: verified ? 'Verified' : 'Rejected', at } }
  };
  if (verified) update.receipt = { number: 'CC-' + current._id, at, amount: current.total, method: current.paymentMethod };
  return Order.findOneAndUpdate(filter, update, { returnDocument: 'after' })
    .populate('customer', 'name email').populate('chef', 'name').populate('dishes.dish', 'name price');
}

module.exports = { options, methods, submit, decide };
