const Chef = require('../../models/Chef/ChefSchema');
const { number, menu, withMenuSession } = require('../../services/menu');
const { ProfileError, check, common, text, list, strings, image, cleanup, failure } = require('../../services/profile');

function schedule(value) {
  const seen = new Set();
  return list(value, 'schedule').map(entry => {
    check(entry && typeof entry.day === 'string' && typeof entry.isWorking === 'boolean', 'Check each working day');
    const { day, isWorking } = entry;
    check(!seen.has(day), 'Choose each day only once');
    seen.add(day);
    const slots = list(entry.slots ?? [], 'time slots').map(slot => {
      const time = value => {
        check(typeof value === 'string' && /^([01]?\d|2[0-3]):[0-5]\d$/.test(value), 'Use valid times on ' + day);
        return value.padStart(5, '0');
      };
      const startTime = time(slot?.startTime);
      const endTime = time(slot.endTime);
      check(startTime < endTime, 'End time must follow start time on ' + day);
      const maxOrders = number(slot.maxOrders, 'Maximum orders');
      check(Number.isSafeInteger(maxOrders) && maxOrders > 0, 'Use a positive whole order capacity on ' + day);
      return { startTime, endTime, maxOrders };
    }).sort((a, b) => a.startTime.localeCompare(b.startTime));
    check(!isWorking || slots.length, 'Add a time slot on ' + day + ' or mark it closed');
    check(slots.every((slot, i) => !i || slots[i - 1].endTime <= slot.startTime), 'Time slots overlap on ' + day);
    return { day, isWorking, slots };
  });
}

const fields = ['_id', 'name', 'email', 'location', 'phone', 'address', 'specialties', 'schedule',
  'experience', 'bio', 'isAvailable', 'deliveryRadius', 'minimumOrder', 'paymentMethods',
  'profileImage', 'qrCodeImage', 'paymentPhoneNumber', 'upiId', 'dishes', 'isVerified', 'averageRating', 'reviewCount'];
const profile = doc => Object.fromEntries(fields.map(key => [key, doc[key]]));

function applyChanges(chef, body, files, obsolete) {
  common(chef, body);
  for (const key of ['location', 'bio', 'upiId']) {
    if (body[key] !== undefined) chef[key] = text(body[key], key, key === 'bio' ? 500 : 100);
  }
  for (const key of ['experience', 'deliveryRadius', 'minimumOrder']) {
    if (body[key] !== undefined) chef[key] = body[key] === '' ? undefined : number(body[key], key);
  }
  if (body.isAvailable !== undefined) {
    check([true, false, 'true', 'false'].includes(body.isAvailable), 'Choose an availability status');
    chef.isAvailable = String(body.isAvailable) === 'true';
  }
  for (const key of ['specialties', 'paymentMethods']) {
    if (body[key] !== undefined) chef[key] = strings(body[key], key);
  }
  if (body.schedule !== undefined) chef.schedule = schedule(body.schedule);
  chef.$where = {};
  for (const [key, flag] of [['profileImage', 'removeProfileImage'], ['qrCodeImage', 'removeQRCodeImage']]) {
    const file = files?.[key]?.[0];
    const remove = [true, 'true'].includes(body[flag]);
    if (file || remove) chef.$where[key] = chef[key] || { $in: ['', null] };
    image(chef, key, file, remove, obsolete);
  }
}

async function save(req, session) {
  const chef = await Chef.findById(req.user._id, '+profileImagePublicId +qrCodeImagePublicId').session(session);
  if (!chef) throw new ProfileError('Chef profile not found', 404);
  const body = req.body || {};
  const obsolete = [];
  applyChanges(chef, body, req.files, obsolete);
  const dishes = body.dishes === undefined ? null : await menu(chef, body.dishes, session);
  if (dishes) chef.dishes = dishes.map(dish => dish._id);
  await chef.validate();
  // Validate the entire submission before writing. Removed dishes stay available to historical orders.
  if (dishes) {
    for (const dish of dishes) await dish.save({ session });
  }
  await chef.save({ session });
  await chef.populate({ path: 'dishes', match: { chef: chef._id }, options: { session } });
  return { chef: profile(chef), obsolete };
}

exports.profile = async (req, res) => {
  try {
    if (req.method === 'GET') {
      const chef = await Chef.findById(req.user._id).populate({ path: 'dishes', match: { chef: req.user._id } });
      if (!chef) throw new ProfileError('Chef profile not found', 404);
      const result = profile(chef);
      result.bookingTimeZone = require('../../services/visitClock').zone();
      const identity = require('../../services/professionals');
      if (identity.mode() !== 'off') result.identity = await identity.selfStatus(chef._id);
      return res.json({ chef: result });
    }
    const result = req.body?.dishes === undefined
      ? await save(req, null)
      : await withMenuSession(session => save(req, session));
    await cleanup(result.obsolete);
    res.status(req.method === 'POST' ? 201 : 200).json({ chef: result.chef, message: 'Chef profile saved' });
  } catch (error) {
    return failure(req, res, error);
  }
};
