const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");

const AdminSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true,
  },
  email: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
  },
  password: {
    select: false,
    type: String,
    required: true,
  },
  role: {
    type: String,
    default: "Admin",
  },
  passkey: { type: String, select: false }, // Legacy cleanup on login only
  bootstrap: { type: Boolean, unique: true, sparse: true, select: false },
  sessionHash: { type: String, select: false, index: true },
  sessionExpires: { type: Date, select: false },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

// Hash password before saving
AdminSchema.pre("save", async function () {
  if (!this.isModified("password")) return;
  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);
});

// Compare password for login
AdminSchema.methods.comparePassword = async function (password) {
  return await bcrypt.compare(password, this.password);
};

module.exports = mongoose.model("Admin", AdminSchema);
