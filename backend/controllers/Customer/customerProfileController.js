const Customer = require('../../models/Customer/CustomerSchema');

const editable = [
  'name', 'phone', 'address', 'preference', 'notificationPreferences',
  'allergies', 'dietaryRestrictions', 'deliveryInstructions', 'specialtiesPreferences',
];
const publicFields = [...editable, '_id', 'img', 'email', 'role', 'loyaltyPoints', 'orderHistory', 'favorites'];
const profile = customer => Object.fromEntries(publicFields.map(key => [key, customer[key]]));

exports.getCustomerProfile = async (req, res) => {
  try {
    const userId = req.user._id || req.user.id;
    const customer = await Customer.findById(userId).populate('orderHistory').populate('favorites', 'name img');

    if (!customer) {
      return res.status(404).json({ message: 'Customer not found' });
    }

    res.json({ customer: profile(customer) });
  } catch (error) {
    console.error("Profile fetch error:", error);
    res.status(500).json({ message: 'Error fetching profile' });
  }
};

const { common, text, strings, image, cleanup, failure, ProfileError } = require('../../services/profile');

async function saveProfile(req, res, mode) {
  const obsolete = [];
  try {
    const customer = await Customer.findById(req.user._id, '+imgPublicId');
    if (!customer) throw new ProfileError('Customer not found', 404);
    const body = mode === 'edit' ? req.body || {} : {};
    common(customer, body);
    for (const key of ['preference', 'notificationPreferences', 'deliveryInstructions']) {
      if (body[key] !== undefined) customer[key] = text(body[key], key, 200);
    }
    for (const key of ['allergies', 'dietaryRestrictions', 'specialtiesPreferences']) {
      if (body[key] !== undefined) customer[key] = strings(body[key], key, key === 'specialtiesPreferences' ? 3 : 50);
    }
    if (mode === 'upload' && !req.file) throw new ProfileError('Choose an image');
    const remove = mode === 'delete' || body.removeImage === true || body.removeImage === 'true';
    if (remove || req.file) customer.$where = { img: customer.img || { $in: ['', null] } };
    image(customer, 'img', req.file, remove, obsolete);
    await customer.save();
    await cleanup(obsolete);
    res.json({ message: 'Profile updated successfully', customer: profile(customer), imageUrl: customer.img });
  } catch (error) {
    return failure(req, res, error);
  }
}

exports.updateCustomerProfile = (req, res) => saveProfile(req, res, 'edit');
exports.uploadProfileImage = (req, res) => saveProfile(req, res, 'upload');
exports.removeProfileImage = (req, res) => saveProfile(req, res, 'delete');
