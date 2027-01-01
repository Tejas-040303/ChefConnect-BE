const mongoose = require('mongoose');
const { ObjectId } = mongoose.Schema.Types;
const schema = new mongoose.Schema({
  customer: ObjectId, selectedDate: Date, selectedTimeSlot: { day: String, startTime: String, endTime: String },
  deliveryAddress: String, duration: Number, numberOfPeople: Number, timerExpiry: Date,
  cancellation: { actor: String, reason: String, at: Date, simulatedFee: Number, simulatedRefund: Number, releasedTotal: Number },
  status: String, key: String, roster: String, collaboration: ObjectId, teamName: String,
  members: [{ _id: false, chef: ObjectId, name: String, professional: ObjectId, accepted: Boolean,
    dispatch: { type: require('./dispatch').schema, default: undefined },
    capacity: { timeZone: String, travelMinutes: Number }, visitRoute: mongoose.Schema.Types.Mixed }],
}, { timestamps: true });
schema.index({ 'members.chef': 1, selectedDate: 1, status: 1 });
schema.index({ customer: 1, key: 1 }, { unique: true });
module.exports = mongoose.model('TeamVisit', schema);
