const { orderEvent } = require('../../services/chefOrderView');
const Review = require('../../models/Chef/ReviewSchema');
const payments = require('../../services/payments');
const Order = require("../../models/Chef/OrderSchema");

const { reserve, BookingError, expireDue } = require('../../services/booking');

function populate(query) {
  return query.populate('customer', 'name email').populate('chef', 'name').populate('dishes.dish', 'name price');
}

function notify(req, chef, order, type = 'ORDER_UPDATE') {
  const socket = req.app.locals.connections?.get(String(chef));
  if (socket?.readyState === 1) socket.send(JSON.stringify(orderEvent(order, type)));
}

const createOrder = async (req, res) => {
  try {
    const order = await reserve(req.user._id, req.body || {}, req.get('Idempotency-Key'));
    const result = await populate(Order.findOne({ _id: order._id, customer: req.user._id }));
    if (!result) return res.status(404).json({ message: 'Booking no longer available.' });
    if (order.replayed) res.set('Idempotency-Replayed', 'true');
    else notify(req, result.chef._id, result, 'NEW_ORDER');
    res.status(order.replayed ? 200 : 201).json(result);
  } catch (error) {
    if (error instanceof require('../../services/visitRoute').RouteError)
      return res.status(error.status).json({ message: error.message });
    if (error instanceof BookingError) return res.status(error.status).json({ message: error.message });
    if (error.name === 'ValidationError') return res.status(400).json({ message: 'Invalid booking details.' });
    console.error('Booking failed', error.name);
    res.status(500).json({ message: 'Could not create booking.' });
  }
};

const customerBooking = async (req, res) => {
  try {
    await expireDue({ customer: req.user._id });
    const orders = await Order.find({
      customer: req.user._id,
      $or: [
        // Include pending and confirmed orders
        { status: { $in: ["Pending", "Confirmed"] } },
        // Include completed orders that haven't been fully paid yet
        { status: "Completed", paymentStatus: { $ne: "Completed" } }
      ]
    })
      .populate("chef", "name")
      .populate("dishes.dish", "name price")
      .sort({ createdAt: -1 });
      
    res.status(200).json(orders);
  } catch (error) {
    console.error("Error fetching customer bookings:", error.name);
    res.status(500).json({
      message: "Failed to fetch bookings",
    });
  }
};

const orderHistory = async (req, res) => {
  try {
    if (!req.user || !req.user._id) {
      return res.status(401).json({ message: "Authentication required" });
    }
    
    await expireDue({ customer: req.user._id });
    const orders = await Order.find({
      customer: req.user._id,
      $or: [
        // Only include Completed orders that are also fully paid
        { status: "Completed", paymentStatus: "Completed" },
        // Include rejected and expired orders regardless of payment
        { status: "Rejected" },
        { status: "Expired" }, { status: "Cancelled" }
      ]
    })
      .populate("chef", "name")
      .sort({ orderDate: -1 });
      
    res.json(orders);
  } catch (error) {
    console.error("Error in order history route:", error.name);
    res.status(500).json({ message: "Failed to fetch order history" });
  }
};

const getOrderDetails = async (req, res) => {
  try {
    await expireDue({ _id: req.params.id, customer: req.user._id });
    const order = await Order.findById(req.params.id).populate("customer", "name email").populate("chef", "name").populate("dishes.dish", "name price");

    if (!order) {
      return res.status(404).json({ message: "Order not found" });
    }

    if (!order.customer?._id.equals(req.user._id)) {
      return res.status(403).json({ message: "Not authorized to view this order" });
    }

    const myReview = await Review.findOne({ order: order._id, customer: req.user._id }).select('rating review');
    const payable = order.status === 'Completed' && !order.isPaid &&
      ['Pending', 'Failed'].includes(order.paymentStatus);
    const options = payable && order.chef ? await payments.options(order.chef._id) : { availableMethods: [] };
    res.set('Cache-Control', 'private, no-store');
    res.json({ ...order.toObject(), myReview, ...options });
  } catch (error) {
    console.error("Error in order detail route:", error.name);
    res.status(500).json({ message: "Failed to fetch order details" });
  }
};

const closePending = status => async (req, res) => {
  try {
    const now = new Date();
    const order = await populate(Order.findOneAndUpdate({
      _id: req.params.id, customer: req.user._id, status: 'Pending',
      timerExpiry: status === 'Cancelled' ? { $gt: now } : { $lte: now }
    }, { status }, { returnDocument: 'after' }));
    if (!order) return res.status(409).json({ message: 'Booking changed. Refresh to see its current status.' });
    notify(req, order.chef._id, order);
    res.json({ ...order.toObject(), availableMethods: await payments.methods(order.chef._id) });
  } catch {
    res.status(400).json({ message: 'Could not update booking.' });
  }
};
const expireOrder = closePending('Expired');
const cancelOrder = closePending('Cancelled');

const paymentStatus = async (req, res) => {
  try {
    const { paymentMethod, paymentStatus, isPaid } = req.body;
    if (isPaid !== undefined || paymentStatus !== undefined) {
      return res.status(403).json({ message: "Chef confirmation required" });
    }
    const current = await Order.findOne({ _id: req.params.id, customer: req.user._id });
    if (!current) return res.status(404).json({ message: 'Booking unavailable.' });
    if (!(await payments.methods(current.chef)).includes(paymentMethod))
      return res.status(400).json({ message: 'Invalid payment method.' });
    const order = await Order.findOneAndUpdate({
      _id: req.params.id, customer: req.user._id, status: 'Completed', isPaid: false,
      paymentStatus: { $in: ['Pending', 'Failed'] }
    }, { paymentMethod }, { returnDocument: 'after' });
    if (!order) return res.status(409).json({ message: 'Payment method cannot be changed.' });
    const populatedOrder = await Order.findById(order._id)
      .populate("customer", "name email")
      .populate("chef", "name")
      .populate("dishes.dish", "name price");
      
    const chefWs = req.app.locals.connections.get(order.chef.toString());
    if (chefWs) {
      chefWs.send(JSON.stringify(orderEvent(populatedOrder)));
    }
    
    res.json(populatedOrder);
  } catch (error) {
    res.status(400).json({ message: 'Could not change the payment method.' });
  }
};

module.exports = { cancelOrder, createOrder, customerBooking, orderHistory, getOrderDetails, expireOrder, paymentStatus };
