const User = require('../../models/Comman/UserSchema');
const Chef = require('../../models/Chef/ChefSchema');
const { closeSessions } = require('../../middleware/validate');

exports.getAllUsers = async (req, res, next) => {
  try {
    const { search = '' } = req.query;
    if (typeof search !== 'string' || search.length > 120) return res.sendStatus(400);
    const filter = { status: { $in: ['active', 'suspended'] } };
    if (search.trim()) {
      const match = new RegExp(search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = ['name', 'email', 'role', 'address'].map(field => ({ [field]: match }));
    }
    const users = await User.find(filter).select('name email role status isAvailable isVerified experience specialties bio address').lean();
    const identity = require('../../services/professionals');
    if (identity.mode() !== 'off') {
      const chefs = users.filter(user => user.role === 'Chef');
      const reviews = await identity.summaries(chefs.map(user => user._id));
      for (const chef of chefs) {
        chef.identity = reviews.get(String(chef._id)) || { state: 'pending', revision: 0 };
        chef.identity.mode = identity.mode();
      }
    }
    res.json(users);
  } catch (error) { next(error); }
};

exports.setStatus = async (req, res, next) => {
  try {
    const { status } = req.body;
    if (!['active', 'suspended'].includes(status)) return res.sendStatus(400);
    const update = { $set: { status } };
    if (status === 'suspended') update.$unset = { sessionHash: 1 };
    const user = await User.findOneAndUpdate(
      { _id: req.params.id, status: { $in: ['active', 'suspended'] } },
      update, { returnDocument: 'after', select: 'status' }
    );
    if (!user) return res.sendStatus(404);
    if (status === 'suspended') closeSessions(user.id);
    res.json({ status: user.status });
  } catch (error) { next(error); }
};

function changeFlag(field, verify = false) {
  return async (req, res, next) => {
    try {
      const desired = verify ? true : req.body?.[field];
      if (desired !== undefined && typeof desired !== 'boolean') return res.sendStatus(400);
      const update = desired === undefined
        ? [{ $set: { [field]: { $not: ['$' + field] } } }]
        : { $set: { [field]: desired } };
      const chef = await Chef.findOneAndUpdate({ _id: req.params.chefId, status: 'active' },
        update, { updatePipeline: true, returnDocument: 'after', select: field });
      if (!chef) return res.sendStatus(404);
      res.json({ [field]: chef[field] });
    } catch (error) { next(error); }
  };
}
exports.toggleChefAvailability = changeFlag('isAvailable');
exports.toggleVerification = changeFlag('isVerified');
exports.verifyChef = changeFlag('isVerified', true);
