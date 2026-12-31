const mongoose = require("mongoose");

const OrderSchema = new mongoose.Schema({
  customer: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true
  },
  chef: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true
  },
  dishes: [{
    dishName: String,
    unitPrice: Number,
    dish: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Dish",
      required: true
    },
    quantity: {
      type: Number,
      required: true,
      min: 1,
      default: 1
    },
  }],
  dispatch: { type: require('../../services/dispatch').schema, default: undefined },
  changeHold: mongoose.Schema.Types.ObjectId,
  changedFrom: mongoose.Schema.Types.ObjectId,
  cancellation: { actor: String, reason: String, at: Date, simulatedFee: Number, simulatedRefund: Number, releasedTotal: Number,
    replacement: mongoose.Schema.Types.ObjectId },
  duration: Number,
  occurrence: { type: new mongoose.Schema({
    series: mongoose.Schema.Types.ObjectId, position: Number, count: Number, revision: Number,
    replacedBy: mongoose.Schema.Types.ObjectId,
  }, { _id: false }) },
  visitRoute: { type: new mongoose.Schema({
    homeRevision: Number, baseRevision: Number, region: String, version: Number,
    outbound: Number, inbound: Number, travelMinutes: Number,
  }, { _id: false }), select: false },
  capacity: { timeZone: String, requiredMinutes: Number, travelMinutes: Number },
  numberOfPeople: {
    type: Number,
    required: true,
    min: 1
  },
  dietaryAcknowledgedAt: Date,
  diet: {
    type: String,
    enum: ["None", "Vegan", "Vegetarian", "Non-Vegetarian"],
    default: "None",
  },
  allergies: [{
    type: String,
    trim: true
  }],
  selectedDate: {
    type: Date,
    required: true
  },
  selectedTimeSlot: {
    day: {
      type: String,
      enum: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
      required: true,
    },
    startTime: {
      type: String,
      match: /^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/,
      required: true
    },
    endTime: {
      type: String,
      match: /^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/,
      required: true
    },
  },
  specialInstructions: {
    type: String,
    trim: true,
    maxlength: 500
  },
  total: {
    type: Number,
    required: true,
    min: 0
  },
  status: {
    type: String,
    enum: ["Pending", "Confirmed", "Rejected", "Cancelled", "Completed", "Expired"],
    default: "Pending",
  },
  isPaid: {
    type: Boolean,
    default: false
  },
  deliveryAddress: {
    type: String,
    required: true,
    trim: true
  },
  orderDate: {
    type: Date,
    default: Date.now
  },
  paymentMethod: {
    type: String,
    enum: ["Cash", "QR Code", "UPI"],
    required: true,
  },
  expiredEmailSent: {
    type: Boolean,
    default: false
  },
  paymentAttempt: String,
  paymentHistory: [{ _id: false, attempt: String, method: String, action: String, at: Date }],
  receipt: { type: new mongoose.Schema({
    number: String, at: Date, amount: Number, method: String
  }, { _id: false }) },
  paymentStatus: {
    type: String,
    enum: ["Pending", "Completed", 'Awaiting Verification', "Failed", "Refunded"],
    default: "Pending",
  },
  timerExpiry: {
    type: Date
  },
}, {
  timestamps: true
});

OrderSchema.index({ customer: 1, chef: 1, orderDate: -1 });
OrderSchema.index({ 'occurrence.series': 1, 'occurrence.position': 1, 'occurrence.revision': 1 },
  { unique: true, partialFilterExpression: { 'occurrence.series': { $exists: true } } });
OrderSchema.index({ chef: 1, selectedDate: 1, status: 1 });
// Bound recent recommendation reads to paid completions for a customer or chef.
for (const field of ['customer', 'chef']) {
  OrderSchema.index({ [field]: 1, orderDate: -1, _id: -1 }, {
    partialFilterExpression: { status: 'Completed', isPaid: true, paymentStatus: 'Completed' },
  });
}
OrderSchema.index({ status: 1 });
OrderSchema.index({ selectedDate: 1, "selectedTimeSlot.startTime": 1 });

module.exports = mongoose.model("Order", OrderSchema);