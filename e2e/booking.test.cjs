const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { randomBytes } = require('node:crypto');
const { MongoMemoryReplSet } = require('mongodb-memory-server-core');
const backend = require('node:module').createRequire(require.resolve('../backend/package.json'));
const mongoose = backend('mongoose');
const password = () => randomBytes(15).toString('hex') + 'Aa!';
test('booking lifecycle on transactional MongoDB', async t => {
  const mongo = await MongoMemoryReplSet.create({ binary: { version: '7.0.24' }, replSet: { count: 1 } });
  backend('dotenv').config = () => ({ parsed: {} });
  Object.assign(process.env, {
    NODE_ENV: 'test', PORT: '0', CHEF_BIND_HOST: '127.0.0.1',
    MONGO_CONN: mongo.getUri(), MONGO_DB_NAME: 'booking_test', JWT_SECRET: randomBytes(48).toString('hex'),
  });
  t.mock.method(backend('nodemailer'), 'createTransport', () => ({ sendMail: async () => ({}) }));
  const server = backend('./app');
  t.after(async () => {
    server.close();
    await mongoose.disconnect();
    await mongo.stop();
  });
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  const setup = '/chef/chefprofile/profile';
  async function call(path, token, body, status = 200, method = body ? 'PATCH' : 'GET') {
    const headers = {};
    if (token) headers.Authorization = 'Bearer ' + token;
    if (body && !(body instanceof FormData)) {
      body = JSON.stringify(body);
      headers['Content-Type'] = 'application/json';
    }
    const response = await fetch(base + path, { method, headers, body });
    const data = response.headers.get('content-type')?.includes('application/json')
      ? await response.json() : { message: await response.text() };
    assert.equal(response.status, status, path + ' ' + response.status + ' ' + data.message);
    return data;
  }
  const signup = async (role, name) => (await call('/comman/auth/signup', null, {
    name, role, email: name + '@example.test', location: 'Mumbai', password: password(),
  }, 201, 'POST')).jwtToken;
  const buyer = await signup('Customer', 'Buyer');
  const cook = await signup('Chef', 'Cook');
  const other = await signup('Chef', 'Other');
  const second = await signup('Customer', 'Second');
  const slot = { startTime: '09:00', endTime: '12:00', maxOrders: 1 };
  const { chef } = await call(setup, cook, {
    schedule: [{ day: 'Monday', isWorking: true, slots: [slot] }],
    isAvailable: true, dishes: [{ name: 'Curry', price: 200, category: 'Veges', subCategory: 'Paneer' }],
    phone: '9876543210', specialties: ['Indian'], experience: 4,
  }, 201, 'POST');
  const monday = new Date();
  monday.setUTCDate(monday.getUTCDate() + 15 - monday.getUTCDay());
  const body = {
    chefId: chef._id, numberOfPeople: 2, duration: 2, deliveryAddress: 'Test kitchen',
    selectedDate: monday.toISOString().slice(0, 10), selectedTimeSlot: { day: 'Monday', ...slot },
    dishes: [{ dish: chef.dishes[0]._id, quantity: 2 }], total: 520,
  };
  const path = '/customer/cheforder';
  const create = (changes = {}, status = 201, who = buyer) => call(path, who, { ...body, ...changes }, status, 'POST');
  const change = (id, action, status = 200, who = cook) =>
    call('/chef/customerorder/' + action + '/' + id, who, {}, status, 'PUT');
  const cancel = (id, who = buyer, status = 200) => call(path + '/' + id + '/cancel', who, {}, status, 'PUT');
  const Chef = mongoose.model('Chef');
  const Order = mongoose.model('Order');
  await t.test('verified and available chefs only', async () => {
    await create({}, 409);
    await Chef.updateOne({ _id: chef._id }, { isVerified: true, isAvailable: false });
    await create({}, 409);
    await Chef.updateOne({ _id: chef._id }, { isAvailable: true });
  });

  await t.test('reject changed totals, invalid quantities, foreign dishes and invalid shifts', async () => {
    await create({ total: 1 }, 409);
    for (const changes of [
      { dishes: [] }, { dishes: [{ dish: chef._id, quantity: 1 }] },
      { dishes: [{ ...body.dishes[0], quantity: 0.5 }] }, { numberOfPeople: -1 },
      { duration: 4 }, { selectedDate: '2020-01-06' }, { selectedDate: '2020-02-31' },
      { selectedTimeSlot: { ...body.selectedTimeSlot, day: 'Tuesday' } },
      { selectedTimeSlot: { ...body.selectedTimeSlot, endTime: '14:00' } }
    ]) await create(changes, 400);
    assert.equal(await Order.countDocuments(), 0);
  });

  await t.test('server quote, duplicate prevention, pending cancellation and released capacity', async () => {
    const order = await create();
    assert.equal(order.total, 520);
    assert.equal(order.dishes[0].unitPrice, 200);
    assert.match((await create({}, 409)).message, /Already booked/);
    await cancel(order._id, second, 409);
    await change(order._id, 'complete', 404);
    await change(order._id, 'accept', 404, other);
    await call('/customer/payment/direct_payment', buyer, { orderId: order._id }, 409, 'POST');
    assert.equal((await cancel(order._id)).status, 'Cancelled');
    await change(order._id, 'accept', 404);
    const next = await create();
    assert.equal((await change(next._id, 'reject')).status, 'Rejected');
  });

  await t.test('expired requests cannot be accepted and both histories agree', async () => {
    const order = await create();
    await call(path + '/' + order._id + '/expire', buyer, {}, 409, 'PUT');
    await Order.updateOne({ _id: order._id }, { timerExpiry: new Date(0) });
    await change(order._id, 'accept', 404);
    assert.deepEqual(await call(path + '/bookings', buyer), []);
    for (const history of [await call(path + '/history', buyer), await call('/chef/customerorder/history', cook),
      (await call('/chef/chefsideorder/history', cook)).orders]) {
      assert.deepEqual(history.map(o => o.status).sort(), ['Cancelled', 'Expired', 'Rejected']);
    }
  });

  await t.test('scheduled expiry persists once and leaves historical orders alone', async () => {
    const order = await create();
    await Order.updateOne({ _id: order._id }, { timerExpiry: new Date(0) });
    const { handleExpiredOrders } = backend('./controllers/Chef/customerOrderController');
    const app = { locals: { connections: new Map() } };
    await Promise.all([handleExpiredOrders(app), handleExpiredOrders(app)]);
    assert.equal((await Order.findById(order._id)).status, 'Expired');
    assert.equal(await Order.countDocuments({ expiredEmailSent: true }), 1);
  });

  await t.test('two customers race for one slot and only one can book', async () => {
    const responses = await Promise.all([buyer, second].map(token => fetch(base + path, {
      method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })));
    assert.deepEqual(responses.map(r => r.status).sort(), [201, 409]);
    const order = await responses.find(r => r.ok).json();
    assert.equal(await Order.countDocuments({ status: 'Pending' }), 1);
    assert.equal((await change(order._id, 'accept')).status, 'Confirmed');
    await cancel(order._id, responses[0].ok ? buyer : second, 409);
    await change(order._id, 'reject', 404);
    assert.equal((await change(order._id, 'complete')).status, 'Completed');
    await change(order._id, 'complete', 404);
    await create({}, 409);
    const receipt = '/chef/chefsideorder/payment-received/' + order._id;
    await call(receipt, cook, { paymentMethod: 'Cash' }, 404, 'PUT');
    const submit = status => call('/customer/payment/direct_payment', responses[0].ok ? buyer : second,
      { orderId: order._id, paymentMethod: 'Cash' }, status, 'POST');
    await submit(200);
    await submit(409);
    await call(receipt, cook, { paymentMethod: 'Cash' }, 200, 'PUT');
    await submit(409);
    await call(receipt, cook, { paymentMethod: 'Cash' }, 404, 'PUT');
    assert.equal((await Order.findById(order._id)).isPaid, true);
  });
});
