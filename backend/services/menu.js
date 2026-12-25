const Chef = require('../models/Chef/ChefSchema');
const Dish = require('../models/Chef/DishSchema');
const { ProfileError, check, text, list, strings } = require('./profile');

function number(value, field) {
  check(typeof value === 'number' || (typeof value === 'string' && /^\d+(\.\d+)?$/.test(value.trim())),
    'Enter a number for ' + field);
  const result = Number(value);
  check(Number.isFinite(result) && result >= 0, field + ' cannot be negative');
  return result;
}

async function menu(chef, input, session) {
  const seen = new Set();
  const result = [];
  for (const item of list(input, 'dishes')) {
    check(item && typeof item === 'object' && !Array.isArray(item), 'Check each dish');
    let dish;
    if (item._id !== undefined) {
      check(typeof item._id === 'string' && /^[a-f0-9]{24}$/.test(item._id) && !seen.has(item._id), 'Invalid or duplicate dish');
      seen.add(item._id);
      dish = await Dish.findOne({ _id: item._id, chef: chef._id }).session(session);
      if (!dish) throw new ProfileError('Dish not found', 404);
    } else {
      dish = new Dish({ chef: chef._id });
    }
    for (const field of ['name', 'category', 'subCategory', 'description']) {
      if (item[field] !== undefined) dish[field] = text(item[field], field, field === 'description' ? 1000 : 100);
    }
    if (item.price !== undefined) dish.price = number(item.price, 'Dish price');
    if (item.ingredients !== undefined) dish.ingredients = strings(item.ingredients, 'ingredients');
    check(dish.price > 0, 'Enter a positive price for each dish');
    await dish.validate();
    result.push(dish);
  }
  return result;
}

// Atlas and replica sets support transactions. Local standalone MongoDB does not.
async function withMenuSession(write) {
  const hello = await Chef.db.db.command({ hello: 1 });
  return hello.setName || hello.msg === 'isdbgrid' ? Chef.db.transaction(write) : write(null);
}

module.exports = { number, menu, withMenuSession };
