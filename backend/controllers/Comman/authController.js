// controllers/Comman/authController.js
const User = require('../../models/Comman/UserSchema');
const Chef = require('../../models/Chef/ChefSchema');
const Customer = require('../../models/Customer/CustomerSchema');
const bcrypt = require('bcrypt');
const { issueSession, closeSessions, digest, validEmail, validRole, validPassword, passwordMessage } = require('../../middleware/validate');
const crypto = require('crypto');
const nodemailer = require('nodemailer');
const dotenv = require("dotenv");
dotenv.config();
// Create a transporter for sending emails - configure with your SMTP details
const transporter = nodemailer.createTransport({
  host: process.env.EMAIL_HOST || 'smtp.gmail.com',
  port: process.env.EMAIL_PORT || 587,
  secure: process.env.EMAIL_SECURE === 'true',
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASS,
  },
});

const signup = async (req, res) => {
  try {
    const { name, email, password, role, location } = req.body;
    // Check if user already exists
    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res.status(400).json({ success: false, message: 'Email already in use' });
    }

    let newUser;
    if (role === 'Chef') {
      if (!location) {
        return res.status(400).json({ success: false, message: 'Location is required for Chef' });
      }
      newUser = new Chef({ name, email, password, role, location });
    } else if (role === 'Customer') {
      newUser = new Customer({ name, email, password, role });
    } else {
      return res.status(400).json({ success: false, message: 'Invalid role' });
    }

    await newUser.save();

    const token = await issueSession(newUser);
    const redirectUrl = role === 'Chef' ? '/chef/profile' : '/customer/profile';

    return res.status(201).json({
      success: true,
      message: 'User registered successfully',
      user: { id: newUser._id, name: newUser.name, email: newUser.email, role: newUser.role },
      redirectUrl,
      jwtToken: token,
    });
  } catch (error) {
    console.error('Signup Error:', error.name, error.code);
    return res.status(500).json({ success: false, message: 'Server error'});
  }
};

const login = async (req, res) => {
  try {
    const { email, password, role } = req.body;
    const user = await User.findOne({ email, role, status: 'active' }).select('+password');
    const matches = await bcrypt.compare(password, user?.password || dummyHash);
    if (!user || !matches) return res.status(401).json({ message: 'Invalid email, password or role' });
    const token = await issueSession(user);
    const redirectUrl = role === "Chef" ? "/chef/profile" : "/customer/profile";
    return res.status(200).json({
      success: true,
      message: "Logged in successfully",
      user: { _id: user._id, id: user._id, name: user.name, email: user.email, role: user.role },
      redirectUrl,
      jwtToken: token,
    });
  } catch (error) {
    console.error("Login Error:", error.name, error.code);
    return res.status(500).json({ success: false, message: "Server error"});
  }
};

const dummyHash = bcrypt.hashSync(crypto.randomBytes(32).toString('hex'), 10);
const getCurrentUser = (req, res) => res.json(req.user);

// Send email with OTP and reset link
const sendPasswordResetEmail = async (email, otp, resetToken) => {
  // Create frontend reset URL
  const resetUrl = `${process.env.FRONTEND_URL || 'http://localhost:3000'}/reset-password/${resetToken}`;

  // Email content
  const mailOptions = {
    from: process.env.EMAIL_FROM || 'noreply@yourdomain.com',
    to: email,
    subject: 'Password Reset Request',
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e4e4e4; border-radius: 5px;">
        <h2 style="color: #f97316;">Password Reset Request</h2>
        <p>We received a request to reset your password. Please use the following OTP to verify your identity:</p>
        <div style="background-color: #f3f4f6; padding: 10px; text-align: center; font-size: 24px; font-weight: bold; letter-spacing: 5px; margin: 20px 0;">
          ${otp}
        </div>
        <p>Alternatively, you can click the button below to reset your password:</p>
        <div style="text-align: center; margin: 25px 0;">
          <a href="${resetUrl}" style="background-color: #f97316; color: white; padding: 10px 20px; text-decoration: none; border-radius: 5px; font-weight: bold;">Reset Password</a>
        </div>
        <p style="color: #6b7280; font-size: 14px;">This OTP and link will expire in 10 minutes for security reasons.</p>
        <p style="color: #6b7280; font-size: 14px;">If you didn't request this password reset, please ignore this email.</p>
      </div>
    `
  };

  await transporter.sendMail(mailOptions);
};

const clearRecovery = { resetPasswordToken: 1, resetPasswordOTP: 1, resetPasswordExpires: 1, resetAttempts: 1 };
const otpHash = (email, otp) => crypto.createHmac('sha256', process.env.JWT_SECRET)
  .update(email + ':' + otp).digest('hex');
const secret = () => crypto.randomBytes(32).toString('hex');

async function forgotPassword(req, res) {
  const { email, role } = req.body || {};
  if (!validEmail(email) || !validRole(role)) return res.sendStatus(400);
  const address = email.trim().toLowerCase();
  const otp = crypto.randomInt(100000, 1000000).toString();
  const link = secret();
  const user = await User.findOneAndUpdate({ email: address, role, status: 'active' }, {
    $set: { resetPasswordToken: digest(link), resetPasswordOTP: otpHash(address, otp),
      resetPasswordExpires: new Date(Date.now() + 600000), resetAttempts: 0 },
  });
  if (user) {
    sendPasswordResetEmail(user.email, otp, link).catch(() => console.error('Recovery email delivery failed'));
  }
  res.json({ success: true, message: 'If your account is eligible, check your email.' });
}

async function verifyOTP(req, res) {
  const { email, otp } = req.body || {};
  if (!validEmail(email) || typeof otp !== 'string' || !/^\d{6}$/.test(otp)) return res.sendStatus(400);
  const address = email.trim().toLowerCase();
  const filter = { email: address, status: 'active', resetPasswordExpires: { $gt: new Date() },
    resetAttempts: { $lt: 5 }, resetPasswordOTP: { $exists: true } };
  const tempToken = secret();
  const user = await User.findOneAndUpdate({ ...filter, resetPasswordOTP: otpHash(address, otp) }, {
    $set: { resetPasswordToken: digest(tempToken) }, $unset: { resetPasswordOTP: 1 },
  });
  if (!user) {
    await User.updateOne(filter, { $inc: { resetAttempts: 1 } });
    return res.status(400).json({ message: 'Invalid or expired OTP' });
  }
  res.json({ success: true, tempToken });
}

async function replacePassword(filter, password) {
  const hash = await bcrypt.hash(password, 10);
  const user = await User.findOneAndUpdate({ ...filter, status: 'active' }, {
    $set: { password: hash }, $unset: { ...clearRecovery, sessionHash: 1 },
  });
  if (user) closeSessions(user.id);
  return user;
}

async function resetPassword(req, res) {
  const { token, password } = req.body || {};
  if (!validPassword(password)) return res.status(400).json({ message: passwordMessage });
  if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token) ||
      !await replacePassword({ resetPasswordToken: digest(token), resetPasswordExpires: { $gt: new Date() } }, password)) {
    return res.status(400).json({ message: 'Invalid or expired reset link' });
  }
  res.json({ success: true, message: 'Password updated. Please sign in again.' });
}

async function changePassword(req, res) {
  const { currentPassword, newPassword } = req.body || {};
  if (!validPassword(newPassword)) return res.status(400).json({ message: passwordMessage });
  const filter = { _id: req.user._id, sessionHash: req.sessionHash };
  const user = await User.findOne(filter).select('+password');
  if (!user || typeof currentPassword !== 'string' || !await user.comparePassword(currentPassword) ||
      !await replacePassword(filter, newPassword)) {
    return res.status(400).json({ message: 'Unable to verify current password' });
  }
  res.json({ message: 'Password updated. Please sign in again.' });
}

async function requestAccountDeletion(req, res) {
  const result = await User.updateOne({ _id: req.user._id, sessionHash: req.sessionHash }, {
    $set: { status: 'deleted' }, $unset: { ...clearRecovery, sessionHash: 1 },
  });
  if (!result.matchedCount) return res.sendStatus(401);
  closeSessions(req.user.id);
  res.json({ message: 'Account deletion request submitted' });
}

async function logout(req, res) {
  await User.updateOne({ _id: req.user._id, sessionHash: req.sessionHash }, { $unset: { sessionHash: 1 } });
  closeSessions(req.user.id, req.sessionHash);
  res.sendStatus(204);
}

const handle = fn => (req, res) => fn(req, res).catch(() =>
  res.status(503).json({ message: 'Authentication service unavailable' }));
module.exports = { signup, login, getCurrentUser, forgotPassword: handle(forgotPassword),
  verifyOTP: handle(verifyOTP), resetPassword: handle(resetPassword),
  requestAccountDeletion: handle(requestAccountDeletion), changePassword: handle(changePassword), logout: handle(logout) };
