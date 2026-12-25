// backend/controllers/Customer/customerSettingsController.js
const Complaint = require('../../models/Admin/Complaint');
const Message = require('../../models/Admin/Message');

// Submit Complaint
exports.submitComplaint = async (req, res) => {
  try {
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
  } catch (error) {
    res.status(500).json({ message: 'Something went wrong', error: error.message });
  }
};

// Contact Admin
exports.contactAdmin = async (req, res) => {
  try {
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
  } catch (error) {
    res.status(500).json({ message: 'Something went wrong', error: error.message });
  }
};
