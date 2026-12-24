const Complaint = require('../../models/Admin/Complaint');
const Message = require('../../models/Admin/Message');
const { validText, escapeHtml } = require('../../utils/supportText');
const { sendComplaintStatusEmail } = require('../../services/emailService');
const { generateComplaintStatusEmail } = require('../../utils/emailTemplateComplaints');

async function notify(complaint, content) {
  if (!complaint.user?.email) return false;
  const html = generateComplaintStatusEmail({
    _id: complaint._id, status: complaint.status, complaint: escapeHtml(complaint.complaint),
    user: { name: escapeHtml(complaint.user.name) }
  }, escapeHtml(content));
  try {
    await sendComplaintStatusEmail(complaint.user.email, 'Complaint update #' + complaint.id.slice(-6), html);
  } catch {
    return false;
  }
  if (complaint.status === 'Resolved') {
    await Complaint.updateOne({ _id: complaint.id, status: 'Resolved' }, { isResolvedAndEmailed: true });
    complaint.isResolvedAndEmailed = true;
  }
  return true;
}

exports.getAllComplaints = async (req, res) => {
  try {
    const complaints = await Complaint.find()
      .populate('user', 'name email role')
      .sort({ createdAt: -1 });
    res.status(200).json(complaints);
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

exports.getComplaintById = async (req, res) => {
  try {
    const complaint = await Complaint.findById(req.params.id)
      .populate('user', 'name email role');
    
    if (!complaint) {
      return res.status(404).json({ message: 'Complaint not found' });
    }
    
    res.status(200).json(complaint);
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

exports.updateComplaintStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;
    
    if (!id || !status) {
      return res.status(400).json({ message: 'Missing required fields' });
    }
    
    const validStatuses = ['Pending', 'In Progress', 'Resolved'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ message: 'Invalid status value' });
    }

    const complaint = await Complaint.findByIdAndUpdate(
      id,
      { status, isResolvedAndEmailed: false },
      { returnDocument: 'after' }
    ).populate('user', 'name email');
    
    if (!complaint) {
      return res.status(404).json({ message: 'Complaint not found' });
    }

    const sent = status === 'Pending' ? null : await notify(complaint, 'Complaint status updated to ' + status);
    res.json({ ...complaint.toObject(), notificationSent: sent });
  } catch (error) {
    console.error('Error updating complaint status:', error);
    res.status(500).json({ 
      message: 'Server error while updating complaint status', 
      error: error.message 
    });
  }
};

exports.sendComplaintEmail = async (req, res) => {
  try {
    const { emailContent } = req.body;
    
    if (!validText(emailContent)) {
      return res.status(400).json({ message: 'Email content is required' });
    }
    
    const complaint = await Complaint.findById(req.params.id)
      .populate('user', 'name email');
    
    if (!complaint) {
      return res.status(404).json({ message: 'Complaint not found' });
    }
    
    if (!await notify(complaint, emailContent)) {
      return res.status(502).json({ message: 'Email could not be sent. Check the recipient and mail configuration.' });
    }
    res.status(200).json({ message: 'Email sent successfully' });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

exports.getAllMessages = async (req, res) => {
  try {
    const messages = await Message.find()
      .populate('user', 'name email role')
      .sort({ createdAt: -1 });
    res.status(200).json(messages);
  } catch (error) {
    res.status(500).json({ message: 'Failed to fetch messages', error: error.message });
  }
};

exports.getMessageById = async (req, res) => {
  try {
    const message = await Message.findById(req.params.id)
      .populate('user', 'name email role');
    
    if (!message) {
      return res.status(404).json({ message: 'Message not found' });
    }
    
    res.status(200).json(message);
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

exports.replyToMessage = async (req, res) => {
  try {
    const { reply } = req.body;
    const message = await Message.findById(req.params.id).populate('user', 'name email');
    
    if (!message) {
      return res.status(404).json({ message: 'Message not found' });
    }
    
    if (!validText(reply) || !message.user?.email) return res.sendStatus(400);
    // Claim delivery before SMTP. Allow retry after an interrupted process.
    const started = new Date();
    const claim = await Message.updateOne({
      _id: message.id, isReply: { $ne: true },
      $or: [{ replyStartedAt: null }, { replyStartedAt: { $lt: new Date(Date.now() - 300000) } }]
    }, { $set: { replyStartedAt: started } });
    if (!claim.modifiedCount) return res.status(409).json({ message: 'Already replied or sending' });
    try {
      await sendComplaintStatusEmail(message.user.email, 'Response to your message',
        '<p>' + escapeHtml(reply) + '</p><blockquote>' + escapeHtml(message.message) + '</blockquote>');
    } catch {
      await Message.updateOne({ _id: message.id, replyStartedAt: started }, { $unset: { replyStartedAt: 1 } });
      return res.status(502).json({ message: 'Reply could not be sent. Check mail configuration and retry.' });
    }
    await Message.updateOne({ _id: message.id, replyStartedAt: started }, {
      $set: { status: 'View', replyMessage: reply.trim(), isReply: true, isRead: true },
      $unset: { replyStartedAt: 1 }
    });
    res.status(200).json({ message: 'Reply sent successfully' });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};