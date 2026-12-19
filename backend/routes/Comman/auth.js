const router = require('express').Router();
const { rateLimit } = require('express-rate-limit');
const auth = require('../../controllers/Comman/authController');
const { validateSignUp, validateLogin, protect } = require('../../middleware/validate');

const limit = (count, skipSuccessfulRequests = false) => rateLimit({
  windowMs: 15 * 60 * 1000, limit: count, skipSuccessfulRequests,
  standardHeaders: true, legacyHeaders: false,
  message: { message: 'Too many attempts. Try again in 15 minutes.' },
});
router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});
router.get('/me', protect, auth.getCurrentUser);
router.post('/logout', protect, auth.logout);
router.post('/signup', limit(10), validateSignUp, auth.signup);
router.post('/login', limit(10, true), validateLogin, auth.login);
router.post('/forgot-password', limit(5), auth.forgotPassword);
router.post('/verify-otp', limit(10), auth.verifyOTP);
router.post('/reset-password', limit(10), auth.resetPassword);

module.exports = router;
