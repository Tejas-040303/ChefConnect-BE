const { createHash } = require('node:crypto');
const { parse } = require('cookie');
const Admin = require('../models/Admin/AdminSchema');

const cookieName = 'chefconnect_admin';
const cookieOptions = {
  httpOnly: true, secure: process.env.NODE_ENV === 'production',
  sameSite: 'strict', path: '/admin',
};
const digest = value => createHash('sha256').update(value).digest('hex');

async function requireAdmin(req, res, next) {
  const session = parse(req.headers.cookie || '')[cookieName];
  const denied = () => res.status(401).json({ message: 'Admin sign-in required' });
  if (!session || !/^[a-f0-9]{64}$/.test(session)) return denied();
  try {
    req.sessionHash = digest(session);
    req.admin = await Admin.findOne({
      role: 'Admin', sessionHash: req.sessionHash, sessionExpires: { $gt: new Date() },
    }).select('_id name email role').lean();
    if (!req.admin) return denied();
  } catch {
    return res.status(503).json({ message: 'Admin session check unavailable' });
  }
  next();
}

module.exports = { requireAdmin, cookieName, cookieOptions, digest };
