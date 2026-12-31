const express = require('express');
const cors = require('cors');
const { rateLimit } = require('express-rate-limit');
const { registerAdmin, loginAdmin, logoutAdmin } = require('../../controllers/Admin/adminController');
const { requireAdmin } = require('../../middleware/authAdminMiddleware');
const router = express.Router();
const origin = new URL(process.env.FRONTEND_URL || 'http://localhost:3000').origin;

router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  if (req.headers.origin && req.headers.origin !== origin) {
    return res.status(403).json({ message: 'Untrusted admin origin' });
  }
  next();
});
router.use(cors({ origin, credentials: true, allowedHeaders: ['Content-Type', 'X-Admin-Request'] }));
router.use((req, res, next) => {
  // A cross-origin HTML form cannot supply this header. Browsers preflight it.
  if (req.get('X-Admin-Request') !== '1') return res.sendStatus(403);
  next();
});
const limit = rateLimit({
  windowMs: 15 * 60 * 1000, limit: 10, skipSuccessfulRequests: true,
  standardHeaders: true, legacyHeaders: false,
  message: { message: 'Too many attempts. Try again in 15 minutes.' },
});
router.post('/signup', limit, registerAdmin);
router.post('/login', limit, loginAdmin);

router.use(requireAdmin);
router.use('/recovery', require('../recovery'));
router.use('/identity', require('./identity'));
router.get('/stats', require('../../controllers/Admin/stats'));
router.post('/logout', logoutAdmin);
router.get('/dashboard', (req, res) => res.json({ admin: req.admin }));
router.use('/track-user', require('./adminTrackUserRoute'));
router.use('/track-order', require('./adminTrackOrderRoute'));
router.use('/expense-sheet', require('./adminExpenseSheetRoute'));
router.use('/cheftraining', require('./chefTrainingRequestRoute'));
router.use('/queries', require('./queriesRoutes'));
router.use('/complaints', require('./complaintRoutes'));
router.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  const code = ['CastError', 'ValidationError'].includes(err.name) ? 400 : res.statusCode;
  if (code >= 400 && code < 500) return res.status(code).json({ message: err.message });
  res.status(500).json({ message: 'Admin operation failed' });
});
router.use((req, res) => res.sendStatus(404));
module.exports = router;
