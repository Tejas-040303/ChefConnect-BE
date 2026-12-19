const cloudinary = require('cloudinary').v2;

class ProfileError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

function check(condition, message) {
  if (!condition) throw new ProfileError(message);
}

function text(value, field, limit = 100) {
  check(typeof value === 'string', 'Enter text for ' + field);
  const trimmed = value.trim();
  check(trimmed.length <= limit, field + ' must be at most ' + limit + ' characters');
  return trimmed;
}

function list(value, field) {
  if (typeof value === 'string') {
    try { value = JSON.parse(value); } catch { throw new ProfileError('Invalid ' + field); }
  }
  check(Array.isArray(value), 'Invalid ' + field);
  return value;
}

function strings(value, field, max = 50) {
  const values = list(value, field).map(item => text(item, field));
  check(values.length <= max, 'Select at most ' + max + ' entries for ' + field);
  check(values.every(Boolean) && new Set(values).size === values.length,
    'Remove blank or duplicate entries from ' + field);
  return values;
}

function common(doc, body) {
  if (body.name !== undefined) {
    const name = text(body.name, 'Name');
    check(name.length >= 3, 'Enter a name between 3 and 100 characters');
    doc.name = name;
  }
  if (body.address !== undefined) doc.address = text(body.address, 'Address', 300);
  for (const field of ['phone', 'paymentPhoneNumber']) {
    if (body[field] === undefined || (field === 'paymentPhoneNumber' && doc.role !== 'Chef')) continue;
    const phone = text(body[field], 'Phone');
    check(!phone || /^\d{10}$/.test(phone), 'Enter a 10-digit phone number or leave it blank.');
    doc[field] = phone || undefined;
  }
}

function image(doc, field, file, remove, obsolete) {
  if (!file && !remove) return;
  check(!(file && remove), 'Choose replacement or removal for each image');
  const id = field + 'PublicId';
  if (doc[id]) obsolete.push(doc[id]);
  // Only trust IDs supplied by the upload adapter. Legacy URLs may be shared.
  doc[field] = file?.path || '';
  doc[id] = file?.filename;
  if (!file) doc.markModified(field);
}

async function cleanup(ids) {
  for (const id of ids) {
    try {
      await cloudinary.uploader.destroy(id, { invalidate: true });
    } catch {
      console.warn('Cloudinary cleanup needs retry for asset', id);
    }
  }
}

async function failure(req, res, error) {
  const files = req.file ? [req.file] : Object.values(req.files || {}).flat();
  // Retain uploads when the write outcome is unknown, e.g. a lost MongoDB response.
  const validation = error.name === 'ValidationError' || error.name === 'CastError';
  const conflict = ['DocumentNotFoundError', 'VersionError'].includes(error.name);
  if (validation || conflict || error instanceof ProfileError) {
    await cleanup(files.map(file => file.filename).filter(Boolean));
  }
  if (error instanceof ProfileError) return res.status(error.status).json({ message: error.message });
  if (conflict) return res.status(409).json({ message: 'Profile changed. Reload and try again.' });
  if (validation) {
    const field = Object.keys(error.errors || {})[0]?.split('.')[0] || error.path || 'profile';
    const message = field === 'deliveryInstructions' ? 'Delivery instructions must be 200 characters or fewer.'
      : 'Check the value for ' + field;
    return res.status(400).json({ message });
  }
  console.error('Profile save failed', error.name, error.code);
  return res.status(500).json({ message: 'Could not save profile. Reload and try again.' });
}

module.exports = { ProfileError, check, text, list, strings, common, image, cleanup, failure };
