const mongoose = require('mongoose');

const messageSchema = new mongoose.Schema({
  clientId: String,
  sender: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  content: {
    type: String,
    required: true,
    trim: true
  },
  timestamp: {
    type: Date,
    default: Date.now
  },
  read: {
    type: Boolean,
    default: false
  }
});

// For private chats
const chatSchema = new mongoose.Schema({
  key: { type: String, unique: true, sparse: true },
  users: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  }],
  messages: [messageSchema],
  lastMessage: {
    type: Date,
    default: Date.now
  },
  chatType: {
    type: String,
    enum: ['private', 'global'],
    default: 'private'
  }
}, { timestamps: true });

chatSchema.index({ users: 1 });
chatSchema.index({ lastMessage: -1 });
chatSchema.index({ chatType: 1 });

module.exports = mongoose.model('Chat', chatSchema);