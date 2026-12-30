const Order = require("../../models/Chef/OrderSchema");
const Dish = require("../../models/Chef/DishSchema");

// Get all orders with optional filters
const getAllOrders = async (req, res) => {
  try {
    const { status, chefId, customerId, date } = req.query;
    
    if ((status && !Order.schema.path('status').enumValues.includes(status)) ||
        [chefId, customerId].some(id => id && (typeof id !== 'string' || !/^[a-f0-9]{24}$/i.test(id))) ||
        (date && (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
          !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date))) {
      return res.status(400).json({ message: 'Invalid order filter' });
    }
    await require('../../services/booking').expireDue();
    const filters = {};
    if (status) filters.status = status;
    if (chefId) filters.chef = chefId;
    if (customerId) filters.customer = customerId;
    if (date) filters.selectedDate = new Date(date);

    const orders = await Order.find(filters)
      .populate({
        path: "customer",
        select: "name email"
      })
      .populate({
        path: "chef",
        select: "name email"
      })
      .populate({
        path: "dishes.dish",
        model: "Dish",
        select: "name price description category subCategory"
      })
      .sort({ createdAt: -1 });

    res.status(200).json(orders);
  } catch (error) {
    res.status(500).json({ message: "Could not process the order." });
  }
};

// Update order status
const updateOrderStatus = async (req, res) => {
  try {
    const { orderId } = req.params;
    const { status } = req.body;

    const pending = { status: 'Pending', timerExpiry: { $gt: new Date() } };
    const allowed = new Map([
      ['Confirmed', pending], ['Rejected', pending], ['Completed', { status: 'Confirmed', ...require('../../services/dispatch').completion }],
      ['Expired', { status: 'Pending', timerExpiry: { $lte: new Date() } }]
    ]);
    if (!allowed.has(status)) return res.status(400).json({ message: 'Invalid status.' });
    const filter = { _id: orderId, ...allowed.get(status) };
    const update = session => Order.findOneAndUpdate(
      status === 'Confirmed' ? { ...filter, timerExpiry: { $gt: new Date() } } : filter,
      { status }, { returnDocument: 'after', runValidators: true, session });
    const order = status === 'Confirmed'
      ? await require('../../services/professionals').confirm(filter, update)
      : await update(null);
    if (order) await order.populate([{
        path: "customer",
        select: "name email"
      }, {
        path: "chef",
        select: "name email"
      }, {
        path: "dishes.dish",
        model: "Dish",
        select: "name price description category subCategory"
      }]);

    if (!order) {
      return res.status(404).json({ message: "Order not found" });
    }

    for (const person of [order.chef, order.customer]) {
      if (person) req.app.locals.connections?.get(String(person._id))?.send(JSON.stringify({
        type: 'ORDER_UPDATE', order: { _id: order._id, status: order.status }
      }));
    }
    res.status(200).json(order);
  } catch (error) {
    if (error instanceof require('../../services/visitRoute').RouteError)
      return res.status(error.status).json({ message: error.message });
    res.status(500).json({ message: "Could not process the order." });
  }
};

module.exports = { getAllOrders, updateOrderStatus };