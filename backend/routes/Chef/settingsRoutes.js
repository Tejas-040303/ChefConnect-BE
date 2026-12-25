// backend/routes/settingsRoutes.js
const express = require('express');
const router = express.Router();
const {protect} = require('../../middleware/validate');
const Complaint = require('../../models/Admin/Complaint');
const Message = require('../../models/Admin/Message');

const auth = require('../../controllers/Comman/authController');
const { passwordLimit } = require('../../middleware/validate');
router.patch('/password', protect, passwordLimit, auth.changePassword);
router.post('/delete-request', protect, auth.requestAccountDeletion);

// Submit Complaint
router.post('/complaint', protect, async (req, res) => {
  const { complaint } = req.body;
  if (!complaint) {
    return res.status(400).json({ message: 'Complaint is required' });
  }
  const newComplaint = new Complaint({
    user: req.user._id,
    complaint,
  });
  await newComplaint.save();
  res.json({ message: 'Complaint submitted successfully' });
});

// Contact Admin
router.post('/contact-admin', protect, async (req, res) => {
  const { message } = req.body;
  if (!message) {
    return res.status(400).json({ message: 'Message is required' });
  }
  const newMessage = new Message({
    user: req.user._id,
    message,
  });
  await newMessage.save();
  res.json({ message: 'Message sent to admin' });
});

module.exports = router;