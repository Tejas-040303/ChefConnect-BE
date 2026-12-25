const { randomBytes, timingSafeEqual } = require('node:crypto');
const bcrypt = require('bcryptjs');
const Admin = require('../../models/Admin/AdminSchema');
const { cookieName, cookieOptions, digest } = require('../../middleware/authAdminMiddleware');

const lifetime = 60 * 60 * 1000;
const dummyHash = bcrypt.hashSync(randomBytes(32).toString('hex'), 10);
const unavailable = res => res.status(503).json({ message: 'Admin service unavailable' });
const closed = res => res.status(403).json({ message: 'Admin registration is closed' });

exports.registerAdmin = async (req, res) => {
  const key = process.env.ADMIN_PASSKEY;
  const { name, email, password, passkey } = req.body || {};
  if (!key || key.trim().length < 32 || typeof passkey !== 'string' ||
      !timingSafeEqual(Buffer.from(digest(key)), Buffer.from(digest(passkey)))) return closed(res);
  try {
    await Admin.init();
    if (await Admin.exists({})) return closed(res);
    if (typeof name !== 'string' || !name.trim() || typeof email !== 'string' ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
        typeof password !== 'string' || password.length < 12 || Buffer.byteLength(password) > 72) {
      return res.status(400).json({ message: 'Provide a name, valid email and password of at least 12 characters (maximum 72 bytes).' });
    }
    // A unique bootstrap marker prevents concurrent first registrations.
    await Admin.create({ name, email: email.trim(), password, bootstrap: true });
    res.status(201).json({ success: true });
  } catch (error) {
    if (error.code === 11000) return closed(res);
    return unavailable(res);
  }
};

exports.loginAdmin = async (req, res) => {
  const { email, password } = req.body || {};
  const denied = () => res.status(401).json({ message: 'Invalid email or password' });
  if (typeof email !== 'string' || typeof password !== 'string' || !password) return denied();
  try {
    const admin = await Admin.findOne({ email: email.trim().toLowerCase(), role: 'Admin' }).select('+password');
    const matches = await bcrypt.compare(password, admin?.password || dummyHash);
    if (!admin || !matches) return denied();
    const session = randomBytes(32).toString('hex');
    // Rotate on login and remove the old plaintext registration key for this account.
    const result = await Admin.updateOne({ _id: admin._id, role: 'Admin' }, {
      $set: { sessionHash: digest(session), sessionExpires: new Date(Date.now() + lifetime) },
      $unset: { passkey: 1 },
    });
    if (!result.matchedCount) return denied();
    res.cookie(cookieName, session, { ...cookieOptions, maxAge: lifetime });
    res.json({ success: true });
  } catch {
    return unavailable(res);
  }
};

exports.logoutAdmin = async (req, res) => {
  try {
    await Admin.updateOne({ _id: req.admin._id, sessionHash: req.sessionHash },
      { $unset: { sessionHash: 1, sessionExpires: 1 } });
    res.clearCookie(cookieName, cookieOptions);
    res.sendStatus(204);
  } catch {
    return unavailable(res);
  }
};
