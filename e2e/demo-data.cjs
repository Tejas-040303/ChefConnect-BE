// Only called by the disposable demo launcher. No external database option.
const load = require('node:module').createRequire(require.resolve('../backend/package.json'));
const { randomUUID } = require('node:crypto');
const db = load('mongoose');
const model = path => load('./models/' + path);
const Chef = model('Chef/ChefSchema');
const Customer = model('Customer/CustomerSchema');
const Admin = model('Admin/AdminSchema');
const Dish = model('Chef/DishSchema');
const Order = model('Chef/OrderSchema');
const Review = model('Chef/ReviewSchema');
const Chat = model('Comman/chatSchema');
load('./services/professionals');
load('./routes/locations');

const days = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const names = ['Anaya','Kabir','Meera','Arjun','Nisha','Dev','Tara','Rohan','Isha','Kunal','Aditi','Neil','Zoya','Aditya','Maya'];
const cuisines = ['Indian','Italian','Chinese','Mexican','Thai'];
const areas = ['Kothrud','Baner','Aundh','Koregaon Park','Viman Nagar'];
const mains = [
  ['Paneer tikka masala','Veges','Paneer','Paneer, tomato, ginger'],
  ['Basil pesto pasta','FastFoods','Pasta','Pasta, basil, cashews'],
  ['Ginger fried rice','Rice','Fried Rice','Rice, ginger, carrots'],
  ['Black bean tacos','FastFoods','Tacos','Beans, tortillas, lime'],
  ['Thai mushroom curry','Veges','Mushroom','Mushroom, coconut, lemongrass'],
];
const slots = [{ startTime: '09:00', endTime: '12:00', maxOrders: 1 },
  { startTime: '17:00', endTime: '20:00', maxOrders: 1 }];
const number = i => String(i + 1).padStart(2, '0');
const email = (role, i) => role + number(i) + '@example.test';
const dayMs = 86400000;

module.exports = async function seed(password) {
  if (db.connection.name !== 'chefconnect_demo' || db.connection.host !== '127.0.0.1' ||
      await db.model('User').exists({}) || await Admin.exists({})) throw Error('Expected a new local demo database');
  const now = Date.now();
  const midnight = Math.floor((now + 330 * 60000) / dayMs) * dayMs;
  const date = offset => new Date(midnight + offset * dayMs);
  const admin = await Admin.create({ name: 'Demo Admin', email: 'admin@example.test', password, bootstrap: true });
  const chefs = [], customers = [], dishes = [], orders = [], reviews = [], locations = [];
  function entrance(account, i, cook) {
    locations.push({ _id: account._id, revision: 1, location: {
      purpose: cook ? 'operating_base' : 'service_address', address: account.address,
      country: 'India', entrance: 'Demo gate ' + number(i), source: 'manual', confirmedAt: new Date(),
      point: { type: 'Point', coordinates: [73.8 + (i % 10) * .008, 18.51 + (cook ? .01 : .02) + i * .001] },
      ...(cook && { travel: { maxKm: 12, maxMinutes: 30 } }),
    } });
  }
  for (let i = 0; i < 15; i++) {
    const specialty = cuisines[i % 5];
    const chef = new Chef({ name: names[i] + ' Kitchen', email: email('chef', i), password,
      location: areas[i % 5] + ', Pune', address: 'Demo Studio ' + number(i) + ', ' + areas[i % 5],
      phone: '00000010' + number(i), specialties: [specialty, cuisines[(i + 1) % 5]],
      isAvailable: i !== 13, isVerified: i !== 14, experience: i % 9 + 2,
      bio: 'I cook ' + specialty + ' meals for family gatherings. My signature dish is ' + mains[i % 5][0] + '.',
      deliveryRadius: 12, minimumOrder: 0, paymentMethods: ['Cash'],
      schedule: days.map(day => ({ day, isWorking: true, slots })) });
    const menu = [mains[i % 5], ['Mango pudding','Desserts','Pudding','Mango, milk'],
      ['Mint lime cooler','Beverages','Juice','Mint, lime']].map(([name, category, subCategory, ingredients], j) =>
      new Dish({ chef: chef._id, name, category, subCategory, price: [220,95,65][j] + i * 5,
        description: name + ' by ' + names[i], ingredients: ingredients.split(', ') }));
    dishes.push(...menu);
    chef.dishes = menu.map(row => row._id);
    chefs.push(chef);
    entrance(chef, i, true);
  }
  for (let i = 0; i < 45; i++) {
    const user = new Customer({ name: names[(i + 4) % 15] + ' ' + ['Rao','Shah','Bose'][Math.floor(i / 15)],
      email: email('customer', i), password, phone: '00000020' + number(i),
      address: 'Demo Home ' + number(i) + ', ' + areas[i % 5] + ', Pune',
      preference: ['Vegetarian','None','Non-Vegetarian'][i % 3],
      specialtiesPreferences: i >= 42 ? [] : [cuisines[i % 5], cuisines[(i + 2) % 5]],
      favorites: i >= 42 ? [] : [chefs[i % 12]._id], deliveryInstructions: 'Call from the demo gate.' });
    customers.push(user);
    entrance(user, i, false);
  }

  function book(i, ci, offset, status, paid = false) {
    const chef = chefs[i], customer = customers[ci], dish = dishes[3 * i];
    const selectedDate = date(offset);
    const guests = 2 + ci % 3;
    const total = dish.price + 60 * guests;
    const at = new Date(+selectedDate + 6 * 3600000);
    const attempt = randomUUID();
    const orderDate = offset < 0 ? date(offset - 1) : new Date(now);
    const order = new Order({ chef: chef._id, customer: customer._id, numberOfPeople: guests,
      dishes: [{ dish: dish._id, dishName: dish.name, unitPrice: dish.price, quantity: 1 }],
      selectedDate, selectedTimeSlot: { day: days[selectedDate.getUTCDay()], ...slots[0] },
      duration: 2, deliveryAddress: customer.address, diet: customer.preference, status, total,
      orderDate, createdAt: orderDate, paymentMethod: 'Cash', isPaid: paid,
      capacity: { travelMinutes: 30, requiredMinutes: 44 + guests },
      ...(status === 'Pending' && { timerExpiry: new Date(now + 300000) }),
      ...(paid && { paymentStatus: 'Completed', paymentAttempt: attempt,
        paymentHistory: ['Submitted','Verified'].map(action => ({ action, method: 'Cash', at, attempt })),
        receipt: { number: 'DEMO-' + number(orders.length), at, amount: total, method: 'Cash' } }) });
    customer.orderHistory.push(order._id);
    orders.push(order);
    return order;
  }
  for (let i = 0; i < 12; i++) {
    const scores = [];
    for (let j = 0; j < 7; j++) {
      const order = book(i, (i * 7 + j) % 42, -1 - j * 3 - Math.floor(i / 6), 'Completed', true);
      if (j > 5 - i % 5) continue;
      const rating = 5 - ((i + j) % 4 === 0 ? 1 : i % 4 === 3 ? 2 : 0);
      scores.push(rating);
      const at = new Date(+order.selectedDate + 8 * 3600000);
      reviews.push({ customer: order.customer, order: order._id, chef: order.chef, rating, date: at,
        createdAt: at, review: ['A little more seasoning next time.', 'Enjoyed the meal and tidy kitchen.',
          'Excellent timing and flavour.'][rating - 3] });
    }
    chefs[i].reviewCount = scores.length;
    chefs[i].averageRating = scores.reduce((a, b) => a + b, 0) / scores.length;
  }
  ['Pending','Confirmed','Rejected','Cancelled','Expired','Completed'].forEach((status, i) =>
    book(i, 0, i === 5 ? -24 : i + 1, status));

  // Run password hashing hooks with a separate salt per account.
  const accounts = [...chefs, ...customers];
  for (let i = 0; i < accounts.length; i += 6)
    await Promise.all(accounts.slice(i, i + 6).map(user => user.save()));
  await Dish.insertMany(dishes);
  await Order.insertMany(orders);
  await Review.insertMany(reviews);
  await db.model('PrivateLocation').insertMany(locations);
  for (const chef of chefs.slice(0, 14)) {
    const expiresAt = date(180);
    const person = await db.model('Professional').create({ primary: chef._id, reference: randomUUID(), expiresAt });
    await db.model('IdentityReview').create({ _id: chef._id, professional: person._id, state: 'approved', revision: 1 });
    await db.model('IdentityDecision').create({ account: chef._id, professional: person._id, actor: admin._id,
      revision: 1, action: 'approve', reason: 'checked', expiresAt });
  }
  await db.model('IdentityReview').create({ _id: chefs[14]._id, state: 'pending', revision: 0 });
  await Chat.create({ key: 'global', chatType: 'global', messages: [
    { sender: chefs[0]._id, content: 'What is your favourite weekend breakfast?' },
    { sender: customers[0]._id, content: 'Masala dosa with fresh chutney!' }] });
  for (let i = 0; i < 12; i++) {
    const users = [chefs[i]._id, customers[i]._id];
    await Chat.create({ users, key: users.map(String).sort().join(':'), messages: [
      { sender: users[1], content: 'Could you make a milder version?', read: true },
      { sender: users[0], content: 'Yes, I can serve the chilli on the side.' }] });
  }
  for (let i = 0; i < 6; i++) {
    const { name, email, phone, _id: user } = customers[i];
    const status = ['Pending','In Progress','Resolved'][i % 3];
    await model('Comman/QueriesSchema').create({ name, email, phone, status,
      subject: 'Home visit in ' + areas[i % 5], query: 'How do I change my saved entrance?' });
    await model('Comman/userReviewSchema').create({ name, email, rating: 4 + i % 2, review: 'Finding a local chef was easy.' });
    await model('Admin/Complaint').create({ user, status, complaint: 'The chef arrived late for my demo visit.' });
    await model('Admin/Message').create({ user, message: 'Can I reschedule my visit?', isRead: i > 2, status: i > 2 ? 'View' : 'Pending' });
    await model('Admin/ExpenseSchema').create({ expenseType: 'Other', totalAmount: 500 + i * 125,
      date: date(-i - 1), approvalStatus: ['Approved','Pending','Rejected'][i % 3], notes: 'Demo kitchen supplies' });
    await model('Chef/TrainingRequest').create({ chef: chefs[i]._id, chefEmail: chefs[i].email, chefName: chefs[i].name,
      preferredTimeSlot: 'Morning', trainingOptions: ['Food Hygiene and Safety'],
      status: ['pending','approved','completed'][i % 3],
      ...(i % 3 === 1 && { scheduledDate: date(7) }),
      ...(i % 3 === 2 && { scheduledDate: date(-5), completionDate: date(-5) }) });
  }
  return { date: date(8).toISOString().slice(0, 10), reviews: reviews.length };
};
