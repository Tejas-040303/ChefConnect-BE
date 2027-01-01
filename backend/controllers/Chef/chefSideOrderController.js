const { expireDue } = require('../../services/booking');
const chefOrderView = require('../../services/chefOrderView');
const { orderEvent } = chefOrderView;
const Order = require("../../models/Chef/OrderSchema");
const { sendOrderStatusEmail } = require("../../services/emailService");
const { generateOrderStatusEmail } = require("../../utils/emailTemplates");

const chefSideOrderController = {
  getChefOrders: async (req, res) => {
    try {
      const chefId = req.user.id || req.user.user_id;
      
      await expireDue({ chef: chefId });
      const orders = await Order.find({
        chef: chefId,
        $or: [
          { status: { $in: ["Pending", "Confirmed"] }},
          { 
            status: "Completed", 
            paymentStatus: { $ne: "Completed" }
          }
        ]
      })
      .populate("customer", "name email")
      .populate("dishes.dish")
      .sort({ orderDate: -1 });
      
      return res.status(200).json({
        success: true,
        orders: orders.map(chefOrderView)
      });
    } catch (error) {
      console.error("Error getting chef orders:", error.name);
      return res.status(500).json({
        success: false,
        message: "Server error"
      });
    }
  },
  
  getChefOrderHistory: async (req, res) => {
    try {
      const chefId = req.user.id || req.user.user_id;
      
      await expireDue({ chef: chefId });
      const orders = await Order.find({
        chef: chefId,
        $or: [
          { status: { $in: ["Rejected", "Expired", "Cancelled"] }},
          { status: "Completed", paymentStatus: "Completed" }
        ]
      })
      .populate("customer", "name email")
      .populate("dishes.dish")
      .sort({ orderDate: -1 });
      
      return res.status(200).json({
        success: true,
        orders: orders.map(chefOrderView)
      });
    } catch (error) {
      console.error("Error getting chef order history:", error.name);
      return res.status(500).json({
        success: false,
        message: "Server error"
      });
    }
  },
  
  markPaymentReceived: async (req, res) => {
    try {
      const { orderId } = req.params;
      const { paymentMethod } = req.body;
      
      const validPaymentMethods = ['Cash', 'QR Code', 'UPI'];
      if (!validPaymentMethods.includes(paymentMethod)) {
        return res.status(400).json({
          success: false,
          message: "Invalid payment method"
        });
      }
      
      const chefId = req.user.id || req.user.user_id;
      
      const order = await require('../../services/payments').decide(
        orderId, chefId, req.body.paymentAttempt, true, paymentMethod);

      if (!order) {
        return res.status(404).json({
          success: false,
          message: "Order not found or cannot be updated"
        });
      }
      
      req.app.locals.connections.get(String(order.chef._id))?.send(JSON.stringify(orderEvent(order)));
      // Send email to customer about payment confirmation
      try {
        const emailContent = generateOrderStatusEmail({
          customerName: order.customer.name,
          chefName: order.chef.name,
          orderDetails: order.dishes,
          status: "Payment Completed",
          orderId: order._id,
          paymentMethod: paymentMethod
        });
        
        await sendOrderStatusEmail(
          order.customer.email,
          "Payment Confirmed for Your ChefConnect Order",
          emailContent
        );
        
      } catch (emailError) {
        console.error("Error sending payment confirmation email:", emailError.name);
      }
      
      // Notify customer through WebSocket if available
      const customerWs = req.app.locals.connections?.get(order.customer._id.toString());
      if (customerWs) {
        customerWs.send(JSON.stringify(orderEvent(order)));
      }
      
      return res.status(200).json({
        success: true,
        message: "Payment marked as received successfully",
        order: chefOrderView(order)
      });
    } catch (error) {
      console.error("Error marking payment received:", error.name);
      return res.status(500).json({
        success: false,
        message: "Server error"
      });
    }
  },
  
  markOrderCompleted: async (req, res) => {
    try {
      const { orderId } = req.params;
      const chefId = req.user.id || req.user.user_id;
      
      const order = await Order.findOneAndUpdate({
        _id: orderId, chef: chefId, status: "Confirmed", ...require('../../services/dispatch').completion
      }, { status: "Completed" }, { returnDocument: 'after' });
      
      if (!order) {
        return res.status(404).json({
          success: false,
          message: "Order not found or cannot be completed"
        });
      }
      

      
      const populatedOrder = await Order.findById(order._id)
        .populate("customer", "name email")
        .populate("chef", "name")
        .populate("dishes.dish", "name price");
      
      // Send completion email to customer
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
        console.error("Error sending completion email:", emailError.name);
      }
      
      // Notify customer through WebSocket if available
      const customerWs = req.app.locals.connections?.get(order.customer.toString());
      if (customerWs) {
        customerWs.send(JSON.stringify(orderEvent(populatedOrder)));
      }
      
      return res.status(200).json({
        success: true,
        message: "Order marked as completed successfully"
      });
    } catch (error) {
      console.error("Error completing order:", error.name);
      return res.status(500).json({
        success: false,
        message: "Server error"
      });
    }
  },

};

module.exports = chefSideOrderController;