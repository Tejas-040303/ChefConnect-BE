const { expireDue } = require('../../services/booking');
const Order = require("../../models/Chef/OrderSchema");
const { sendOrderStatusEmail } = require("../../services/emailService");
const { generateOrderStatusEmail } = require("../../utils/emailTemplates");

const chefSideOrderController = {
  getChefOrders: async (req, res) => {
    try {
      const chefId = req.user.id || req.user.user_id;
      console.log("Chef ID from token:", chefId);
      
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
        orders
      });
    } catch (error) {
      console.error("Error getting chef orders:", error);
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
        orders
      });
    } catch (error) {
      console.error("Error getting chef order history:", error);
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
      
      const order = await Order.findOneAndUpdate(
        {
          _id: orderId,
          chef: chefId,
          status: "Completed",
          isPaid: false,
          paymentStatus: "Awaiting Verification"
        },
        { 
          isPaid: true,
          paymentStatus: "Completed",
          paymentMethod: paymentMethod
        },
        { returnDocument: 'after' }
      )
      .populate("customer", "name email")
      .populate("chef", "name")
      .populate("dishes.dish", "name price");
      
      if (!order) {
        return res.status(404).json({
          success: false,
          message: "Order not found or cannot be updated"
        });
      }
      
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
        
        console.log(`Payment confirmation email sent to ${order.customer.email}`);
      } catch (emailError) {
        console.error("Error sending payment confirmation email:", emailError);
      }
      
      // Notify customer through WebSocket if available
      const customerWs = req.app.locals.connections?.get(order.customer._id.toString());
      if (customerWs) {
        customerWs.send(JSON.stringify({
          type: "ORDER_UPDATE",
          order
        }));
      }
      
      return res.status(200).json({
        success: true,
        message: "Payment marked as received successfully",
        order
      });
    } catch (error) {
      console.error("Error marking payment received:", error);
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
        _id: orderId, chef: chefId, status: "Confirmed"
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
        
        console.log(`Completion email sent to ${populatedOrder.customer.email}`);
      } catch (emailError) {
        console.error("Error sending completion email:", emailError);
      }
      
      // Notify customer through WebSocket if available
      const customerWs = req.app.locals.connections?.get(order.customer.toString());
      if (customerWs) {
        customerWs.send(JSON.stringify({
          type: "ORDER_UPDATE",
          order: populatedOrder
        }));
      }
      
      return res.status(200).json({
        success: true,
        message: "Order marked as completed successfully"
      });
    } catch (error) {
      console.error("Error completing order:", error);
      return res.status(500).json({
        success: false,
        message: "Server error"
      });
    }
  },

};

module.exports = chefSideOrderController;