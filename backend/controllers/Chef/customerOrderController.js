const { expireDue } = require('../../services/booking');
// controllers/Chef/customerOrderController.js
const chefOrderView = require('../../services/chefOrderView');
const { orderEvent } = chefOrderView;
const Order = require("../../models/Chef/OrderSchema");
const { sendOrderStatusEmail } = require("../../services/emailService");
const { generateOrderStatusEmail } = require("../../utils/emailTemplates");

const getChefOrders = async (req, res) => {
  try {
    await expireDue({ chef: req.user._id });
    const orders = await Order.find({
      chef: req.user._id,
      status: "Pending",
      timerExpiry: { $gt: new Date() },
    })
      .populate("customer", "name email")
      .populate("dishes.dish", "name price")
      .sort({ createdAt: -1 });

    res.set('Cache-Control', 'no-store').json({ orders: orders.map(chefOrderView) });
  } catch (error) {
    res.status(500).json({ message: 'Could not process the order.' });
  }
};

const orderHistory = async (req, res) => {
  try {
    await expireDue({ chef: req.user._id });
    const orders = await Order.find({
      chef: req.user._id,
      $or: [
        { status: "Completed", paymentStatus: "Completed" },
        { status: "Rejected" },
        { status: "Expired" }, { status: "Cancelled" }
      ]
    })
      .populate("customer", "name")
      .sort({ orderDate: -1 });

    res.json(orders.map(chefOrderView));
  } catch (error) {
    res.status(500).json({ message: 'Could not process the order.' });
  }
};

const getOrderDetails = async (req, res) => {
  try {
    await expireDue({ chef: req.user._id, _id: req.params.id });
    const order = await Order.findById(req.params.id)
      .populate("customer", "name email")
      .populate("chef", "name")
      .populate("dishes.dish", "name price");

    if (!order) {
      return res.status(404).json({ message: "Order not found" });
    }

    if (
      order.customer._id.toString() !== req.user._id.toString() &&
      order.chef._id.toString() !== req.user._id.toString()
    ) {
      return res.status(403).json({
        message: "Not authorized to view this order"
      });
    }

    res.json(chefOrderView(order));
  } catch (error) {
    console.error("Error in order detail route:", error.name);
    res.status(500).json({ message: 'Could not process the order.' });
  }
};

const acceptOrder = async (req, res) => {
  try {
    const filter = { _id: req.params.id, chef: req.user._id, status: "Pending" };
    const order = await require('../../services/professionals').confirm(filter, (session, decision) =>
      Order.findOneAndUpdate({ ...filter, timerExpiry: { $gt: new Date() } },
        { status: "Confirmed", ...decision }, { returnDocument: "after", session }), req.body?.dietaryAcknowledged);
    if (order) await order.populate([
      { path: 'customer', select: 'name email' },
      { path: 'chef', select: 'name' },
      { path: 'dishes.dish', select: 'name price' },
    ]);

    if (!order) return res.status(404).json({ message: "Order not found" });

    req.app.locals.connections.get(String(req.user._id))?.send(JSON.stringify(orderEvent(order)));
    // Send email to customer
    try {
      const emailContent = generateOrderStatusEmail({
        customerName: order.customer.name,
        chefName: order.chef.name,
        orderDetails: order.dishes,
        status: "Confirmed",
        orderId: order._id
      });

      await sendOrderStatusEmail(
        order.customer.email,
        "Your ChefConnect Order Has Been Accepted",
        emailContent
      );
    } catch (emailError) {
      console.error("Error sending email:", emailError.name);
      // Continue with the process even if email fails
    }

    // Notify customer via WebSocket
    const customerWs = req.app.locals.connections.get(order.customer._id.toString());
    if (customerWs) {
      customerWs.send(JSON.stringify(orderEvent(order)));
    }

    res.json(chefOrderView(order));
  } catch (error) {
    if (error instanceof require('../../services/visitRoute').RouteError)
      return res.status(error.status).json({ message: error.message });
    res.status(400).json({ message: 'Could not process the order.' });
  }
};

const rejectOrder = async (req, res) => {
  try {
    const order = await Order.findOneAndUpdate(
      { _id: req.params.id, chef: req.user._id, status: "Pending", timerExpiry: { $gt: new Date() } },
      { status: "Rejected" },
      { returnDocument: "after" }
    )
      .populate("customer", "name email")
      .populate("chef", "name")
      .populate("dishes.dish", "name price");

    if (!order) return res.status(404).json({ message: "Order not found" });

    req.app.locals.connections.get(String(req.user._id))?.send(JSON.stringify(orderEvent(order)));
    // Send email to customer
    try {
      const emailContent = generateOrderStatusEmail({
        customerName: order.customer.name,
        chefName: order.chef.name,
        orderDetails: order.dishes,
        status: "Rejected",
        orderId: order._id
      });

      await sendOrderStatusEmail(
        order.customer.email,
        "Your ChefConnect Order Has Been Rejected",
        emailContent
      );
    } catch (emailError) {
      console.error("Error sending email:", emailError.name);
      // Continue with the process even if email fails
    }

    // Notify customer via WebSocket
    const customerWs = req.app.locals.connections.get(order.customer._id.toString());
    if (customerWs) {
      customerWs.send(JSON.stringify(orderEvent(order)));
    }

    res.json(chefOrderView(order));
  } catch (error) {
    res.status(400).json({ message: 'Could not process the order.' });
  }
};

const completeOrder = async (req, res) => {
  try {
    const order = await Order.findOneAndUpdate(
      { _id: req.params.id, chef: req.user._id, status: 'Confirmed', ...require('../../services/dispatch').completion },
      { status: 'Completed' }, { returnDocument: 'after' });
    if (!order) return res.status(404).json({ message: 'Confirmed booking not found.' });

    const populatedOrder = await Order.findById(order._id)
      .populate("customer", "name email")
      .populate("chef", "name")
      .populate("dishes.dish", "name price");

    req.app.locals.connections.get(String(req.user._id))?.send(JSON.stringify(orderEvent(order)));
    // Send email to customer
    try {
      const emailContent = generateOrderStatusEmail({
        customerName: populatedOrder.customer.name,
        chefName: populatedOrder.chef.name,
        orderDetails: populatedOrder.dishes,
        status: "Completed",
        orderId: populatedOrder._id
      });

      await sendOrderStatusEmail(
        populatedOrder.customer.email,
        "Your ChefConnect Order Has Been Completed",
        emailContent
      );
    } catch (emailError) {
      console.error("Error sending email:", emailError.name);
      // Continue with the process even if email fails
    }

    // Notify customer via WebSocket
    const customerWs = req.app.locals.connections.get(order.customer.toString());
    if (customerWs) {
      customerWs.send(JSON.stringify(orderEvent(populatedOrder)));
    }

    res.json(chefOrderView(populatedOrder));
  } catch (error) {
    res.status(400).json({ message: 'Could not process the order.' });
  }
};

// Function to handle expired orders
const handleExpiredOrders = async (app) => {
  try {
    // Claim pending requests atomically. Never send mail for historical expired orders.
    const due = await Order.find({ status: 'Pending', timerExpiry: { $lte: new Date() } }).select('_id');
    for (const { _id } of due) {
      const order = await Order.findOneAndUpdate(
        { _id, status: 'Pending', timerExpiry: { $lte: new Date() } },
        { status: 'Expired' }, { returnDocument: 'after' })
      .populate("customer", "name email")
      .populate("chef", "name")
      .populate("dishes.dish", "name price");

      if (!order) continue;
      // Send email to customer about expired order
      try {
        const emailContent = generateOrderStatusEmail({
          customerName: order.customer.name,
          chefName: order.chef.name,
          orderDetails: order.dishes,
          status: "Expired",
          orderId: order._id
        });

        await sendOrderStatusEmail(
          order.customer.email,
          "Your ChefConnect Order Has Expired",
          emailContent
        );

        // Mark that we've sent an expired notification
        await Order.updateOne({ _id }, { expiredEmailSent: true });

        // Notify customer via WebSocket
        const customerWs = app.locals.connections.get(order.customer._id.toString());
        if (customerWs) {
          customerWs.send(JSON.stringify(orderEvent(order)));
        }
      } catch (emailError) {
        console.error("Error sending expired order email:", emailError.name);
      }
    }
  } catch (error) {
    console.error("Error handling expired orders:", error.name);
  }
};

module.exports = {
  getChefOrders,
  orderHistory,
  getOrderDetails,
  acceptOrder,
  rejectOrder,
  completeOrder,
  handleExpiredOrders
};