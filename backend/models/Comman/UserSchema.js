const crypto = require('node:crypto');
const mongoose = require('mongoose');
const bcrypt = require('bcrypt');

const UserSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      minlength: 3,
      maxlength: 100,
      trim: true,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      validate: {
        validator: (v) => /\S+@\S+\.\S+/.test(v),
        message: 'Invalid email format',
      },
    },
    password: {
      type: String,
      required: true,
      minlength: 4,
      select: false,
    },
    role: {
      type: String,
      enum: ['Chef', 'Customer'],
      required: true,
    },
    location: {
      type: String,
      required: function () {
        return this.role === 'Chef';
      },
      trim: true,
    },
    isVerified: {
      type: Boolean,
      default: function() {
        // Automatically verify customers, leave chefs as unverified by default
        return this.role === 'Customer';
      },
    },
    status: {
      type: String,
      enum: ['active', 'suspended', 'deleted'],
      default: 'active',
    },
    lastLogin: {
      type: Date,
    },
    sessionHash: { type: String, select: false },
    resetAttempts: { type: Number, select: false },
    resetPasswordToken: {
      select: false,
      type: String,
    },
    resetPasswordOTP: {
      select: false,
      type: String,
    },
    resetPasswordExpires: {
      select: false,
      type: Date,
    },
  },
  { timestamps: true, discriminatorKey: 'role' }
);

UserSchema.pre('save', async function () {
  if (this.isModified('password')) {
    this.password = await bcrypt.hash(this.password, 10);
  }
});

UserSchema.methods.comparePassword = async function (candidatePassword) {
  try {
    return await bcrypt.compare(candidatePassword, this.password);
  } catch (error) {
    throw new Error(error);
  }
};

UserSchema.methods.generatePasswordResetToken = function () {
  const resetToken = crypto.randomBytes(32).toString('hex');
  this.resetPasswordToken = crypto
    .createHash('sha256')
    .update(resetToken)
    .digest('hex');
  this.resetPasswordExpires = Date.now() + 10 * 60 * 1000;
  return resetToken;
};

UserSchema.index({ role: 1 });

module.exports = mongoose.model('User', UserSchema);