const express = require("express");
const { getAllOrders, updateOrderStatus } = require("../../controllers/Admin/adminTrackOrderController");

const router = express.Router();
router.param('orderId', require('./validateId'));

router.get("/", getAllOrders);

router.patch("/update-status/:orderId", updateOrderStatus);

module.exports = router;