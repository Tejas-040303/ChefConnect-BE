const express = require('express');
const router = express.Router();
const { protect } = require('../../middleware/validate');
const customerSettingsController = require('../../controllers/Customer/customerSettingsController');

const auth = require('../../controllers/Comman/authController');
const { passwordLimit } = require('../../middleware/validate');
router.patch('/password', protect, passwordLimit, auth.changePassword);
router.post('/delete-request', protect, auth.requestAccountDeletion);

// Submit Complaint
router.post('/complaint', protect, customerSettingsController.submitComplaint);

// Contact Admin
router.post('/contact-admin', protect, customerSettingsController.contactAdmin);

module.exports = router;