const mongoose = require('mongoose');
const { ObjectId, Mixed } = mongoose.Schema.Types;
const schema = new mongoose.Schema({
  original: { type: ObjectId, ref: 'Order' }, customer: ObjectId, chef: { type: ObjectId, ref: 'User' }, professional: ObjectId,
  selectedDate: Date, selectedTimeSlot: Mixed, duration: Number, capacity: Mixed, visitRoute: Mixed,
  dishes: [Mixed], status: String, timerExpiry: Date, revision: Number, replacedBy: ObjectId,
}, { timestamps: true });
schema.index({ chef: 1, selectedDate: 1, status: 1 });
schema.index({ original: 1, status: 1 });
module.exports = mongoose.model('ChangeHold', schema);
