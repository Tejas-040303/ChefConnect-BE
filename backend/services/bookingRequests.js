const { createHash } = require('node:crypto');
const mongoose = require('mongoose');

// The built-in unique _id binds a successful create to one customer and key.
// Keep request metadata separate from order reads, admin exports and socket events.
const Request = mongoose.model('BookingRequest', new mongoose.Schema({
  _id: String,
  fingerprint: { type: String, required: true },
  order: { type: mongoose.Schema.Types.ObjectId, required: true },
}));

function digest(value) {
  return createHash('sha256').update(value).digest('hex');
}

function canonical(value, depth = 0) {
  if (depth > 12) throw new RangeError('Booking input too deeply nested');
  if (Array.isArray(value)) return value.map(item => canonical(item, depth + 1));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key], depth + 1)]));
  }
  return value;
}

function identify(customer, body, key, BookingError) {
  if (key === undefined) return null; // Existing clients during rollout.
  if (typeof key !== 'string' || !/^[a-zA-Z0-9_-]{16,128}$/.test(key))
    throw new BookingError('Invalid booking request key.');
  let fingerprint;
  try { fingerprint = digest(JSON.stringify(canonical(body))); }
  catch { throw new BookingError('Invalid booking input.'); }
  return { _id: digest(String(customer) + ':' + key), fingerprint };
}

async function replay(request, session, BookingError) {
  const saved = await Request.findById(request._id).session(session).lean();
  if (!saved) return null;
  if (saved.fingerprint !== request.fingerprint)
    throw new BookingError('This request key was already used for different booking details.', 409);
  return { _id: saved.order, replayed: true };
}

async function remember(request, order, session) {
  await new Request({ ...request, order }).save({ session });
}

module.exports = { identify, replay, remember };
