const payments = require('../../services/payments');
const Order = require('../../models/Chef/OrderSchema');
const asyncHandler = require('express-async-handler');

const createOrder = (req, res) => res.status(501).json({ message: 'Online checkout is unavailable.' });

// Customers can submit a payment, but only the assigned chef can confirm it.
const verifyPayment = (req, res) => res.status(403).json({ message: 'Chef confirmation required' });

const getPaymentDetails = asyncHandler(async (req, res) => {
  const orderId = req.params.id;
  try {
    const order = await Order.findById(orderId)
      .select('customer chef paymentStatus isPaid total paymentHistory receipt')
      .populate('chef', 'name');
    
    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }
    
    if (order.customer.toString() !== req.user._id.toString()) {
      return res.status(403).json({ 
        success: false, 
        message: 'You are not authorized to access this order' 
      });
    }
    
    res.status(200).json({
      success: true,
      payment: {
        status: order.paymentStatus,
        isPaid: order.isPaid,
        history: order.paymentHistory, receipt: order.receipt,
        amount: order.total
      }
    });
  } catch (error) {
    console.error('Error getting payment details:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Failed to get payment details', 
      error: error.message 
    });
  }
});

// New direct payment flow controllers
const directPayment = asyncHandler(async (req, res) => {
  const { orderId, paymentMethod } = req.body;
  try {
    const order = await Order.findById(orderId);
    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }
    
    if (order.customer.toString() !== req.user._id.toString()) {
      return res.status(403).json({ 
        success: false, 
        message: 'You are not authorized to make payment for this order' 
      });
    }
    
    const method = paymentMethod ?? order.paymentMethod;
    if (!(await payments.methods(order.chef)).includes(method))
      return res.status(400).json({ message: 'Payment method unavailable. Review the booking.' });
    const updated = await payments.submit(order, method);
    if (!updated) return res.status(409).json({ message: 'Payment is not due.' });
    // Only the successful atomic submission emits the alert.
    req.app.locals.connections.get(String(updated.chef))?.send(JSON.stringify({
      type: 'PAYMENT_NOTIFICATION',
      order: {
        _id: updated._id, paymentAttempt: updated.paymentAttempt, customerName: req.user.name,
        total: updated.total, paymentMethod: updated.paymentMethod, orderDate: updated.orderDate,
        selectedDate: updated.selectedDate, selectedTimeSlot: updated.selectedTimeSlot,
        numberOfPeople: updated.numberOfPeople
      }
    }));

    res.status(200).json({
      success: true,
      message: 'Payment initiated, waiting for chef verification',
      paymentAttempt: updated.paymentAttempt,
      orderId: order._id
    });
  } catch (error) {
    console.error('Error processing direct payment:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Failed to process payment', 
      error: error.message 
    });
  }
});

const notifyChefPayment = asyncHandler(async (req, res) => {
  const { orderId } = req.body;
  try {
    const order = await Order.findById(orderId)
      .populate('customer', 'name')
      .populate('chef', 'name');
    
    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }
    
    if (order.customer._id.toString() !== req.user._id.toString()) {
      return res.status(403).json({ 
        success: false, 
        message: 'You are not authorized to notify for this order' 
      });
    }
    
    if (order.status !== 'Completed' || order.paymentStatus !== 'Awaiting Verification')
      return res.status(409).json({ message: 'No payment awaiting verification.' });
    // Compatibility for older clients that still call this after direct_payment.
    res.json({ success: true, message: 'Payment is in the chef verification queue.' });
  } catch (error) {
    console.error('Error notifying chef:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Failed to notify chef', 
      error: error.message 
    });
  }
});

const verifyChefPayment = asyncHandler(async (req, res) => {
  const { orderId, verified } = req.body;
  
  try {
    if (typeof verified !== 'boolean') return res.status(400).json({ message: 'Verification decision required.' });
    const order = await payments.decide(orderId, req.user._id, req.body.paymentAttempt, verified, req.body.paymentMethod);
    if (!order) return res.status(409).json({ message: 'No pending payment to verify.' });

    const connections = req.app.locals.connections;
    connections.get(String(order.chef._id))?.send(JSON.stringify({ type: 'ORDER_UPDATE', order }));

    // Notify the customer via their personal WebSocket
    const customerWs = connections.get(order.customer._id.toString());
    if (customerWs && customerWs.readyState === 1) { // 1 = WebSocket.OPEN
      customerWs.send(JSON.stringify({
        type: 'PAYMENT_VERIFICATION',
        verified,
        orderId: order._id,
        message: verified 
          ? 'Your payment has been verified by the chef' 
          : 'Your payment claim was rejected by the chef. Please contact them directly.'
      }));
    }
    
    res.status(200).json({
      success: true,
      message: verified ? 'Payment verified successfully' : 'Payment verification rejected',
      order: {
        _id: order._id,
        paymentStatus: order.paymentStatus,
        isPaid: order.isPaid
      }
    });
  } catch (error) {
    console.error('Error verifying chef payment:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to verify payment',
      error: error.message
    });
  }
});

module.exports = {
  createOrder,
  verifyPayment,
  getPaymentDetails,
  directPayment,
  notifyChefPayment,
  verifyChefPayment
};