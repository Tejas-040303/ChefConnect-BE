const express = require("express");
const { setStatus, getAllUsers, toggleChefAvailability, verifyChef, toggleVerification} = require("../../controllers/Admin/adminTrackUserController");

const router = express.Router();
router.param('chefId', require('./validateId'));
router.param('id', require('./validateId'));

router.patch("/:id/status", setStatus);
router.get("/", getAllUsers);
router.patch("/toggle-availability/:chefId", toggleChefAvailability);
router.patch("/verify-chef/:chefId", verifyChef);
router.patch("/toggle-verification/:chefId", toggleVerification);
module.exports = router;