const express = require("express");
const router = express.Router();

const {cancelOrder, createOrder, customerBooking, orderHistory, getOrderDetails, expireOrder, paymentStatus} = require("../../controllers/Customer/orderedChefController");
const { protect } = require("../../middleware/validate");


const { preview, BookingError } = require('../../services/booking');
router.post('/availability', protect, async (req, res) => {
  try {
    res.json(await preview(req.user._id, req.body || {}));
  } catch (error) {
    if (error instanceof BookingError || error instanceof require('../../services/visitRoute').RouteError) return res.status(error.status).json({ message: error.message });
    res.status(500).json({ message: 'Could not check availability.' });
  }
});

router.use('/series', protect, require('../weeklyVisits'));
router.post("/", protect, createOrder);

router.get("/bookings", protect, customerBooking);

router.get("/history", protect, orderHistory);

router.get("/:id", protect, getOrderDetails);

router.put("/:id/cancel", protect, cancelOrder);

router.put("/:id/expire", protect, expireOrder);

router.put("/:id/payment", protect, paymentStatus);

router.post("/create_order", protect, createOrder);

module.exports = router;