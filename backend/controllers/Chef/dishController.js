const Chef = require('../../models/Chef/ChefSchema');
const Dish = require('../../models/Chef/DishSchema');
const { menu, withMenuSession } = require('../../services/menu');
const { check, failure, ProfileError } = require('../../services/profile');

exports.getDishes = async (req, res) => {
  try {
    const dishes = await Dish.find({ chef: req.user._id, _id: { $in: req.user.dishes } });
    res.json(dishes);
  } catch {
    res.status(500).json({ message: 'Could not load menu' });
  }
};

exports.addDish = async (req, res) => {
  try {
    check(req.body && req.body._id === undefined, 'Provide a new dish');
    const dish = await withMenuSession(async session => {
      const [item] = await menu(req.user, [req.body], session);
      await item.save({ session });
      const result = await Chef.updateOne({ _id: req.user._id }, { $addToSet: { dishes: item._id } }, { session });
      if (!result.matchedCount) throw new ProfileError('Chef not found', 404);
      return item;
    });
    res.status(201).json({ message: 'Dish added successfully', dish });
  } catch (error) {
    return failure(req, res, error);
  }
};
