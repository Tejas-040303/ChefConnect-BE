const { rateLimit } = require('express-rate-limit');
const jwt = require('jsonwebtoken');
const crypto = require('node:crypto');
const User = require('../models/Comman/UserSchema');

const digest = text => crypto.createHash('sha256').update(text).digest('hex');
const validEmail = value => typeof value === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
const validRole = role => ['Chef', 'Customer'].includes(role);
const validPassword = value => typeof value === 'string' && value.length >= 8 &&
  Buffer.byteLength(value) <= 72 && /[a-z]/.test(value) && /[A-Z]/.test(value) && /[^A-Za-z0-9\s]/.test(value);
const passwordMessage = 'Use at least 8 characters with uppercase, lowercase and a special character (72 bytes maximum).';

function validateLogin(req, res, next) {
  const { email, password, role } = req.body || {};
  if (!validEmail(email) || !validRole(role) || typeof password !== 'string' || !password) {
    return res.status(400).json({ message: 'Valid email, password and role required' });
  }
  req.body.email = email.trim().toLowerCase();
  next();
}

function validateSignUp(req, res, next) {
  const { name, password, location, role } = req.body || {};
  if (typeof name !== 'string' || name.trim().length < 3 || name.trim().length > 100 ||
      (role === 'Chef' && (typeof location !== 'string' || !location.trim()))) {
    return res.status(400).json({ message: 'Provide a valid name and a location for chefs' });
  }
  if (!validPassword(password)) return res.status(400).json({ message: passwordMessage });
  validateLogin(req, res, next);
}

const audience = 'chefconnect-user';
async function issueSession(user) {
  const token = jwt.sign({ _id: user.id, role: user.role }, process.env.JWT_SECRET, {
    algorithm: 'HS256', audience, expiresIn: '1d', jwtid: crypto.randomUUID(),
  });
  // A password change or suspension racing this login must win.
  const result = await User.updateOne({
    _id: user._id, password: user.password, status: 'active', role: user.role,
  }, { $set: { sessionHash: digest(token), lastLogin: new Date() } });
  if (!result.matchedCount) throw new Error('Account changed during login');
  closeSessions(user.id);
  return token;
}

async function verifySession(token) {
  if (typeof token !== 'string') return null;
  let claims;
  try {
    claims = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'], audience });
  } catch { return null; }
  if (!validRole(claims.role) || !claims.exp || !/^[a-f0-9]{24}$/.test(claims._id)) return null;
  const sessionHash = digest(token);
  const user = await User.findOne({ _id: claims._id, role: claims.role, status: 'active', sessionHash });
  return user && { user, sessionHash, expires: claims.exp * 1000 };
}

const sockets = new Set();
function closeSessions(id, hash) {
  for (const socket of sockets) {
    if (socket.userId === String(id) && (!hash || socket.sessionHash === hash)) socket.close(1008);
  }
}

async function protect(req, res, next) {
  if (req.sessionHash) return next();
  try {
    const session = await verifySession(/^Bearer (\S+)$/i.exec(req.get('Authorization'))?.[1]);
    if (!session) return res.status(401).json({ message: 'Please sign in again' });
    req.user = session.user;
    req.sessionHash = session.sessionHash;
    res.set('Cache-Control', 'no-store');
    next();
  } catch {
    res.status(503).json({ message: 'Session check unavailable' });
  }
}

const authorizeRole = roles => (req, res, next) => {
  if (!req.user) return res.sendStatus(401);
  if (![roles].flat().includes(req.user.role)) return res.sendStatus(403);
  next();
};

const passwordLimit = rateLimit({
  windowMs: 15 * 60 * 1000, limit: 10, keyGenerator: req => req.user.id,
  skipSuccessfulRequests: true, standardHeaders: true, legacyHeaders: false,
  message: { message: 'Too many attempts. Try again in 15 minutes.' },
});

module.exports = { passwordLimit, validateSignUp, validateLogin, protect, authenticateUser: protect, authorizeRole,
  digest, validPassword, passwordMessage, validEmail, validRole, issueSession, verifySession, sockets, closeSessions };
